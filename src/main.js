import "./fonts.css";
import "./style.css";

import { SITE } from "./site.config.js";
import { createContext, estimateAnnouncement, renderEstimateSheet } from "./blocks.js";
import { computeEstimate, formatMoney, normalizeServiceIds, parseServicesParam, SERVICES_PARAM } from "./estimate.js";
import { formatPhone, validateLead } from "./lead.js";
import { buildOwnerMessage } from "./owner-message.js";
import { describeStatus, getOpenStatus } from "./hours.js";
import { getConsent, isConfigured, loadAnalytics, setConsent, track } from "./analytics.js";

/* ════════════════════════════════════════════════════════════════════
   Режимы отправки заявки (выбирается автоматически, по приоритету):
     1. SITE.leadEndpoint / VITE_LEAD_ENDPOINT → POST на ваш сервер (functions/api/lead.js).
        Токен бота остаётся на сервере. РЕКОМЕНДУЕМЫЙ режим.
     2. VITE_TELEGRAM_BOT_TOKEN + VITE_TELEGRAM_CHAT_ID → прямой вызов Bot API из браузера.
        Токен виден всем посетителям: только для тестов (см. README, «Безопасность»).
     3. Иначе демо-режим: 600 мс «отправка» и сообщение об успехе.
   ──────────────────────────────────────────────────────────────────── */
const LEAD_ENDPOINT = import.meta.env.VITE_LEAD_ENDPOINT || SITE.leadEndpoint || "";
const TELEGRAM_BOT_TOKEN = import.meta.env.VITE_TELEGRAM_BOT_TOKEN || "";
const TELEGRAM_CHAT_ID = import.meta.env.VITE_TELEGRAM_CHAT_ID || "";
const SIMULATED_DELAY_MS = 600;
const REQUEST_TIMEOUT_MS = 10000;
/** Тот же ключ читает корневая страница «/» при выборе языка (build/site-pages.js). */
const LANG_KEY = "lang";

/** @type {(selector: string, root?: ParentNode) => any} */
const $ = (selector, root = document) => root.querySelector(selector);
/** @type {(selector: string, root?: ParentNode) => any[]} */
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
/** Ближайший к цели события элемент по селектору (делегирование кликов). */
const closest = (event, selector) =>
  event.target instanceof Element ? /** @type {HTMLElement | null} */ (event.target.closest(selector)) : null;
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Язык страницы задан адресом (/kk/, /ru/) и атрибутом <html lang>; перерисовывать ничего не нужно. */
const ctx = createContext(document.documentElement.lang || SITE.defaultLocale);

/* ═════════════ Смета ═════════════ */

const estimate = { ids: /** @type {string[]} */ ([]) };

/** Адрес с текущей сметой: /ru/?services=exam,crowns — смета переживает смену языка, ей можно поделиться. */
function urlWithEstimate(href) {
  const url = new URL(href, window.location.href);
  if (estimate.ids.length) url.searchParams.set(SERVICES_PARAM, estimate.ids.join(","));
  else url.searchParams.delete(SERVICES_PARAM);
  return url.pathname + url.search + url.hash;
}

/**
 * Единая точка изменения сметы: флажки в смете и в форме, лист, итог в форме,
 * объявление для скринридера, адрес страницы и ссылки переключателя языка.
 */
function setEstimate(ids, { announce = true } = {}) {
  estimate.ids = normalizeServiceIds(ids, SITE.services);
  const selected = new Set(estimate.ids);

  $$("[data-estimate-option]").forEach((input) => {
    input.checked = selected.has(input.value);
  });

  const sheet = $("[data-estimate-sheet]");
  if (sheet) {
    sheet.innerHTML = renderEstimateSheet(ctx, estimate.ids);
    const total = $("[data-estimate-total]", sheet);
    if (announce && total && !prefersReducedMotion()) total.classList.add("is-updated");
  }
  const clear = $("[data-estimate-clear]");
  if (clear) clear.hidden = !estimate.ids.length;

  const formTotal = $("[data-form-total]");
  if (formTotal) {
    const { items, total } = computeEstimate(estimate.ids, SITE.services);
    formTotal.hidden = !items.length;
    formTotal.textContent = items.length
      ? `${ctx.tr("estimate.total")}: ${ctx.tr("estimate.fromPrice", { price: formatMoney(total, ctx.locale, SITE.currency) })}`
      : "";
  }

  const live = $("#estimate-live");
  if (live && announce) live.textContent = estimateAnnouncement(ctx, estimate.ids);

  try {
    history.replaceState(history.state, "", urlWithEstimate(window.location.href));
  } catch {
    /* file:// или песочница: адрес не обновляем */
  }
  $$("a[data-lang]").forEach((link) => {
    link.href = urlWithEstimate(`/${link.dataset.lang}/`);
  });
}

function initEstimate() {
  const fromUrl = parseServicesParam(new URLSearchParams(window.location.search).get(SERVICES_PARAM), SITE.services);
  // Браузер мог восстановить флажки при «Назад»: берём их, если в адресе ничего нет.
  const restored = $$('input[name="estimate"][data-estimate-option]:checked').map((i) => i.value);
  setEstimate(fromUrl.length ? fromUrl : restored, { announce: false });

  document.addEventListener("change", (event) => {
    const input = closest(event, "[data-estimate-option]");
    if (!input) return;
    // Источник правды — группа, в которой щёлкнули (смета или форма).
    const group = $$(`input[data-estimate-option][name="${input.getAttribute("name")}"]:checked`).map((i) => i.value);
    setEstimate(group);
  });

  document.addEventListener("click", (event) => {
    if (closest(event, "[data-estimate-clear]")) {
      setEstimate([]);
      $("[data-estimate-option]")?.focus();
    }
  });
}

/* ═════════════ Язык: ссылки на /<язык>/ ═════════════ */

function initLanguage() {
  document.addEventListener("click", (event) => {
    const link = closest(event, "a[data-lang]");
    if (!link) return;
    try {
      localStorage.setItem(LANG_KEY, link.dataset.lang);
    } catch {
      /* не критично: корень просто возьмёт язык браузера */
    }
  });
}

/* ═════════════ Статус «Открыто сейчас» ═════════════ */

function updateOpenStatus() {
  const badges = $$("[data-open-status]");
  if (!badges.length) return;
  let text = "";
  let open = false;
  try {
    const status = getOpenStatus(SITE.hours, new Date(), SITE.timezone);
    open = status.open;
    text = describeStatus(status, ctx.dict, ctx.locale);
  } catch {
    text = "";
  }
  badges.forEach((el) => {
    el.hidden = !text;
    el.dataset.state = open ? "open" : "closed";
    el.textContent = text;
  });
}

function initOpenStatus() {
  updateOpenStatus();
  setInterval(updateOpenStatus, 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateOpenStatus();
  });
}

/* ═════════════ Навигация ═════════════ */

/** Мобильное меню: aria-expanded, Esc, клик вне меню, закрытие по ссылке и при переходе на десктоп. */
function initMenu() {
  const button = $("#menu-toggle");
  const menu = $("#mobile-menu");
  if (!button || !menu) return;
  const iconOpen = $("[data-icon-open]", button);
  const iconClose = $("[data-icon-close]", button);

  const setOpen = (open) => {
    menu.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    button.setAttribute("aria-label", open ? button.dataset.labelClose : button.dataset.labelOpen);
    iconOpen?.classList.toggle("hidden", open);
    iconClose?.classList.toggle("hidden", !open);
  };

  button.addEventListener("click", () => setOpen(menu.hidden));
  menu.addEventListener("click", (event) => {
    if (closest(event, "a")) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      setOpen(false);
      button.focus();
    }
  });
  document.addEventListener("click", (event) => {
    if (!menu.hidden && !menu.contains(event.target) && !button.contains(event.target)) setOpen(false);
  });
  window.matchMedia("(min-width: 1024px)").addEventListener("change", (event) => {
    if (event.matches) setOpen(false);
  });
}

/** Плавная прокрутка к якорям с учётом sticky-шапки (scroll-padding) и переносом фокуса. */
function scrollToTarget(target, focusSelector) {
  const reduced = prefersReducedMotion();
  target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });

  const focusTarget = focusSelector ? $(focusSelector) : target;
  if (!focusTarget) return;
  if (!focusSelector) focusTarget.setAttribute("tabindex", "-1");
  // Фокус после прокрутки, чтобы экранная клавиатура не дёргала страницу посреди анимации.
  setTimeout(() => focusTarget.focus({ preventScroll: true }), reduced ? 0 : 450);
}

function initSmoothScroll() {
  document.addEventListener("click", (event) => {
    const link = closest(event, 'a[href^="#"]');
    if (!link) return;
    const hash = link.getAttribute("href");
    if (!hash || hash === "#") return;
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target) return;
    event.preventDefault();
    target.classList.add("is-visible"); // раздел мог ещё не «проявиться»
    scrollToTarget(target, link.dataset.focus);
    history.pushState(null, "", urlWithEstimate(hash));
  });
}

/** Появление разделов при прокрутке (150–300 мс, см. style.css). Без IntersectionObserver всё видно сразу. */
function initReveal() {
  const sections = $$(".reveal");
  if (!("IntersectionObserver" in window)) {
    sections.forEach((el) => el.classList.add("is-visible"));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }),
    { rootMargin: "0px 0px -8% 0px" },
  );
  sections.forEach((el) => observer.observe(el));
}

/** FAQ (делегирование). */
function initAccordion() {
  document.addEventListener("click", (event) => {
    const trigger = closest(event, ".faq-trigger");
    if (!trigger) return;
    const panel = document.getElementById(trigger.getAttribute("aria-controls"));
    if (!panel) return;
    const open = trigger.getAttribute("aria-expanded") !== "true";
    trigger.setAttribute("aria-expanded", String(open));
    panel.dataset.open = String(open);
  });

  document.addEventListener("keydown", (event) => {
    const trigger = closest(event, ".faq-trigger");
    if (!trigger) return;
    const triggers = $$(".faq-trigger", trigger.closest("[data-accordion]"));
    const index = triggers.indexOf(trigger);
    const keys = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: triggers.length - 1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    triggers[(keys[event.key] + triggers.length) % triggers.length].focus();
  });
}

function initPrivacyDialog() {
  const dialog = $("#privacy-dialog");
  if (!dialog) return;
  const root = document.documentElement;

  document.addEventListener("click", (event) => {
    if (closest(event, "[data-open-privacy]")) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      root.classList.add("modal-open");
    } else if (closest(event, "[data-close-privacy]")) {
      dialog.close();
    } else if (event.target === dialog) {
      dialog.close(); // клик по затемнению
    }
  });
  dialog.addEventListener("close", () => root.classList.remove("modal-open"));
}

/* ═════════════ Аналитика и согласие ═════════════ */

function initAnalytics() {
  const cfg = SITE.analytics;
  const banner = $("#consent");
  const reopen = $$("[data-open-consent]");
  if (!isConfigured(cfg)) return; // ничего не загружаем и баннер не показываем

  reopen.forEach((el) => (el.hidden = false));
  const showBanner = () => banner && (banner.hidden = false);
  const consent = getConsent();
  if (consent === "granted") loadAnalytics(cfg);
  else if (consent === null) showBanner();

  document.addEventListener("click", (event) => {
    const choice = closest(event, "[data-consent]");
    if (choice) {
      setConsent(choice.dataset.consent);
      if (banner) banner.hidden = true;
      if (choice.dataset.consent === "granted") loadAnalytics(cfg);
      return;
    }
    if (closest(event, "[data-open-consent]")) showBanner();

    const goal = closest(event, "[data-track]")?.dataset.track;
    if (goal) track(goal, cfg);
  });
}

/* ═════════════ Отправка заявки ═════════════ */

async function postJson(url, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** @returns {Promise<void>} бросает Error с полем code: "rate" | "send" */
async function sendLead(lead) {
  const payload = { ...lead, locale: ctx.locale, pageUrl: window.location.href };

  if (LEAD_ENDPOINT) {
    const response = await postJson(LEAD_ENDPOINT, payload);
    if (response.status === 429) throw Object.assign(new Error("rate limited"), { code: "rate" });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) throw Object.assign(new Error(`Lead endpoint status ${response.status}`), { code: "send" });
    return;
  }

  if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
    // Владельцу сообщение приходит на ownerLocale, а не на языке посетителя.
    const response = await postJson(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      chat_id: TELEGRAM_CHAT_ID,
      text: buildOwnerMessage(payload, SITE, { pageUrl: payload.pageUrl }),
      parse_mode: "HTML",
      disable_web_page_preview: true,
    });
    const data = await response.json().catch(() => null);
    // Только статус: URL содержит токен, в логи его не пускаем.
    if (!response.ok || !data || data.ok !== true) throw Object.assign(new Error(`Telegram API status ${response.status}`), { code: "send" });
    return;
  }

  // Демо-режим: секретов нет, данные формы остаются в консоли.
  console.info("[lead] Demo mode (no endpoint, no Telegram). Payload:", payload);
  await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));
}

/* ═════════════ Карта 2ГИС ═════════════ */

/** MapGL грузится, только когда раздел контактов подходит к экрану: первый экран остаётся лёгким. */
function initMap() {
  const container = /** @type {HTMLElement | null} */ (document.querySelector("[data-2gis-map]"));
  if (!container) return;
  const start = () => {
    const { lat, lon, key } = container.dataset;
    import("./map2gis.js").then(({ loadMap }) => loadMap(container, { lat: Number(lat), lon: Number(lon), key: key ?? "" }));
  };
  if (!("IntersectionObserver" in window)) return start();
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      start();
    },
    { rootMargin: "600px 0px" },
  );
  observer.observe(container);
}

/* ═════════════ Форма ═════════════ */

function initForm() {
  const form = $("#lead-form");
  if (!form) return;

  const country = form.dataset.country || SITE.phone.country;
  const serviceIds = SITE.services.map((s) => s.id);
  const status = $("#form-status", form);
  const submit = $("#lead-submit", form);
  const label = $("[data-submit-label]", form);
  const spinner = $("[data-spinner]", form);
  let busy = false;
  let fieldErrors = {};

  const fields = {
    name: { input: $("#lead-name", form), error: $("#lead-name-error", form), msg: "form.errorName" },
    phone: { input: $("#lead-phone", form), error: $("#lead-phone-error", form), msg: "form.errorPhone" },
    consent: { input: $("#lead-consent", form), error: $("#lead-consent-error", form), msg: "form.errorConsent" },
  };

  const renderErrors = () => {
    Object.entries(fields).forEach(([key, { input, error, msg }]) => {
      const message = fieldErrors[key] ? ctx.tr(msg) : "";
      input.setAttribute("aria-invalid", message ? "true" : "false");
      error.textContent = message;
      error.hidden = !message;
    });
  };

  const hideStatus = () => {
    status.hidden = true;
    status.replaceChildren();
    delete status.dataset.state;
  };

  const showStatus = (kind, message, { fallback = false } = {}) => {
    status.replaceChildren();
    status.dataset.state = kind;
    const text = document.createElement("p");
    text.textContent = message;
    status.append(text);

    if (fallback) {
      const links = document.createElement("p");
      links.className = "mt-1";
      const call = document.createElement("a");
      call.href = `tel:${SITE.phone.e164}`;
      call.textContent = SITE.phone.display;
      const wa = document.createElement("a");
      wa.href = `https://wa.me/${SITE.whatsapp}`;
      wa.target = "_blank";
      wa.rel = "noopener noreferrer";
      wa.textContent = "WhatsApp";
      links.append(call, document.createTextNode(" · "), wa);
      status.append(links);
    }
    status.hidden = false;
  };

  const setBusy = (value) => {
    busy = value;
    submit.disabled = value;
    submit.setAttribute("aria-busy", String(value));
    spinner.hidden = !value;
    label.textContent = value ? label.dataset.labelBusy : label.dataset.labelIdle;
  };

  /** Очищает контактные поля, но не смету: её человек собирал сам. */
  const clearContactFields = () => {
    ["#lead-name", "#lead-phone", "#lead-notes"].forEach((selector) => ($(selector, form).value = ""));
    /** @type {HTMLInputElement} */ (fields.consent.input).checked = false; // согласие даётся на каждую заявку
  };

  // Маска телефона по правилам страны из SITE.phone.country
  fields.phone.input.addEventListener("input", () => {
    fields.phone.input.value = formatPhone(fields.phone.input.value, country);
  });

  // Ошибка исчезает, когда человек начинает исправлять поле
  Object.entries(fields).forEach(([key, { input }]) =>
    input.addEventListener(input.type === "checkbox" ? "change" : "input", () => {
      delete fieldErrors[key];
      renderErrors();
    }),
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    hideStatus();
    const { tr } = ctx;

    const data = new FormData(form);
    const lead = {
      name: String(data.get("name") || ""),
      phone: String(data.get("phone") || ""),
      services: normalizeServiceIds(data.getAll("service").map(String), SITE.services),
      notes: String(data.get("notes") || ""),
      consent: /** @type {HTMLInputElement} */ (fields.consent.input).checked,
    };

    // Honeypot: бот заполнил скрытое поле. Имитируем успех и ничего не отправляем.
    if (String(data.get("website") || "").trim() !== "") {
      showStatus("success", tr("form.successAnon"));
      clearContactFields();
      return;
    }

    fieldErrors = validateLead(lead, { country, serviceIds });
    renderErrors();
    const firstInvalid = ["name", "phone", "consent"].map((key) => (fieldErrors[key] ? fields[key].input : null)).find(Boolean);
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    setBusy(true);
    try {
      await sendLead(lead);
      const firstName = lead.name.trim().split(/\s+/)[0];
      clearContactFields();
      showStatus("success", tr("form.success", { firstName }));
      status.focus();
      track("lead", SITE.analytics);
    } catch (error) {
      console.error("[lead] delivery failed:", error instanceof Error ? error.message : "unknown error");
      const key = !navigator.onLine ? "form.errorOffline" : error?.code === "rate" ? "form.errorRate" : "form.errorSend";
      showStatus("error", tr(key), { fallback: true });
    } finally {
      setBusy(false);
    }
  });
}

function init() {
  initMenu();
  initSmoothScroll();
  initEstimate();
  initAccordion();
  initPrivacyDialog();
  initForm();
  initMap();
  initOpenStatus();
  initAnalytics();
  initLanguage();
  initReveal();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
