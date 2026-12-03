/**
 * Общая логика заявки. Используется и в браузере (src/main.js), и на сервере
 * (functions/api/lead.js), поэтому здесь нет DOM и import.meta.env.
 */

/* ═════════════ Телефон: правила по странам ═════════════
   mask: «#» = цифра. Литералы выводятся, только пока есть, что за ними показывать.
   Чтобы добавить страну, добавьте запись и укажите её код в SITE.phone.country. */
export const PHONE_RULES = {
  KZ: {
    mask: "+7 (###) ###-##-##",
    cc: "7",
    length: 10,
    valid: /^7\d{9}$/, // номера Казахстана: +7 7XX XXX XX XX
    trunk: "8", // внутренний префикс: 8 700 123 45 67
    placeholder: "+7 (700) 000-00-00",
  },
};

export function getPhoneRule(country = "KZ") {
  return PHONE_RULES[country] ?? PHONE_RULES.KZ;
}

/** Национальные цифры номера без кода страны. */
export function getPhoneDigits(value, country = "KZ") {
  const rule = getPhoneRule(country);
  const raw = String(value ?? "").trim();
  let digits = raw.replace(/\D/g, "");

  if (raw.startsWith("+")) {
    // Явный код страны: +7…
    if (digits.startsWith(rule.cc)) digits = digits.slice(rule.cc.length);
  } else if (rule.trunk && digits.startsWith(rule.trunk)) {
    // 8 701…: внутренний префикс. Срезаем с первой цифры, чтобы маска работала и при наборе по одной
    // (национальные номера Казахстана с 8 не начинаются).
    digits = digits.slice(rule.trunk.length);
  } else if (digits.length === rule.length + 1 && digits.startsWith(rule.cc)) {
    digits = digits.slice(1); // 7 701… (11 цифр без «+»)
  }
  return digits.slice(0, rule.length);
}

function applyMask(mask, digits) {
  if (!digits) return "";
  let out = "";
  let i = 0;
  for (const ch of mask) {
    if (ch === "#") {
      if (i >= digits.length) break;
      out += digits[i++];
    } else if (i < digits.length) {
      out += ch; // литерал выводим, только если дальше есть цифры
    }
  }
  return out;
}

/** Маска, подстраивающаяся по мере ввода. */
export function formatPhone(value, country = "KZ") {
  const rule = getPhoneRule(country);
  const raw = String(value ?? "").trim();
  // Человек набирает «+», «+7» по одной клавише: не стираем начатый код страны.
  if (raw === "+" || (raw.startsWith("+") && raw.replace(/\D/g, "") === rule.cc)) return raw === "+" ? "+" : `+${rule.cc}`;
  return applyMask(rule.mask, getPhoneDigits(value, country));
}

export function isValidPhone(value, country = "KZ") {
  return getPhoneRule(country).valid.test(getPhoneDigits(value, country));
}

/* ═════════════ Валидация заявки ═════════════ */

export const LIMITS = { name: 80, notes: 800, bodyBytes: 8 * 1024 };

/**
 * @param {{name?: string, phone?: string, services?: unknown, notes?: string, consent?: unknown}} lead
 * @param {{country?: string, serviceIds?: string[]}} options
 * @returns {Record<string, string>} коды ошибок (name, phone, services, notes, consent); пустой объект = всё верно
 */
export function validateLead(lead, { country = "KZ", serviceIds } = {}) {
  /** @type {Record<string, string>} */
  const errors = {};
  const name = String(lead.name ?? "").trim();
  if (name.length < 2 || name.length > LIMITS.name) errors.name = "name";
  if (!isValidPhone(lead.phone ?? "", country)) errors.phone = "phone";
  if (!isValidServiceList(lead.services ?? [], serviceIds)) errors.services = "services";
  if (String(lead.notes ?? "").length > LIMITS.notes) errors.notes = "notes";
  // Закон РК «О персональных данных»: без явного согласия заявку не принимаем (проверяется и на сервере).
  if (lead.consent !== true) errors.consent = "consent";
  return errors;
}

/**
 * Список услуг заявки: массив строк, без повторов, каждая из прайса (если прайс передан).
 * Пустой список допустим: «пока не знаю».
 */
export function isValidServiceList(services, serviceIds) {
  if (!Array.isArray(services)) return false;
  if (!services.every((id) => typeof id === "string" && id.length > 0 && id.length <= 40)) return false;
  if (new Set(services).size !== services.length) return false;
  if (serviceIds) return services.length <= serviceIds.length && services.every((id) => serviceIds.includes(id));
  return services.length <= 50;
}

/* ═════════════ Сообщение в Telegram ═════════════ */

/** Экранирование под parse_mode=HTML. Управляющие символы удаляются. */
export function escapeHtml(value) {
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function safeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

/** Подписи сообщения владельцу. Берутся из словаря ownerLocale (dict.lead); здесь запасные русские. */
export const DEFAULT_LEAD_LABELS = {
  title: "Новая заявка с сайта",
  id: "Номер в базе",
  name: "Имя",
  phone: "Телефон",
  contactsStored: "Имя и телефон — в базе заявок",
  estimate: "Смета (предварительная)",
  fromPrice: "от {price}",
  total: "Итого",
  noServices: "Услуги: пока не выбраны",
  notes: "Комментарий",
  language: "Язык сайта",
};

/**
 * @param {{name: string, phone: string, notes?: string, locale?: string}} lead
 * @param {{
 *   siteName: string,
 *   estimate?: {lines: {title: string, price: string}[], total: string} | null,
 *   labels?: Partial<typeof DEFAULT_LEAD_LABELS>,
 *   pageUrl?: string, timezone?: string, now?: Date,
 *   leadId?: string, includeContacts?: boolean
 * }} ctx
 * includeContacts=false: имя, телефон и комментарий в сообщение не попадают (они в базе в РК),
 * владелец видит номер заявки и смету и открывает контакты в базе.
 */
export function buildTelegramText(
  lead,
  { siteName, estimate = null, labels = {}, pageUrl = "", timezone = "UTC", now = new Date(), leadId = "", includeContacts = true },
) {
  const l = { ...DEFAULT_LEAD_LABELS, ...labels };
  const lines = [`🔔 <b>${escapeHtml(l.title)}</b> · ${escapeHtml(siteName)}`, ""];
  if (leadId) lines.push(`🗂 <b>${escapeHtml(l.id)}:</b> ${escapeHtml(leadId)}`);
  if (includeContacts) {
    lines.push(`👤 <b>${escapeHtml(l.name)}:</b> ${escapeHtml(String(lead.name).trim())}`);
    lines.push(`📞 <b>${escapeHtml(l.phone)}:</b> ${escapeHtml(String(lead.phone).trim())}`);
  } else {
    lines.push(`🔒 ${escapeHtml(l.contactsStored)}`);
  }

  if (estimate?.lines?.length) {
    lines.push("", `🧾 <b>${escapeHtml(l.estimate)}:</b>`);
    const from = (price) => escapeHtml(l.fromPrice.replace("{price}", price));
    for (const item of estimate.lines) lines.push(`• ${escapeHtml(item.title)} — ${from(item.price)}`);
    lines.push(`<b>${escapeHtml(l.total)}:</b> ${from(estimate.total)}`, "");
  } else {
    lines.push(`🧾 ${escapeHtml(l.noServices)}`);
  }

  if (includeContacts && lead.notes && String(lead.notes).trim()) lines.push(`💬 <b>${escapeHtml(l.notes)}:</b>\n${escapeHtml(String(lead.notes).trim())}`);
  if (lead.locale) lines.push(`🌐 <b>${escapeHtml(l.language)}:</b> ${escapeHtml(lead.locale)}`);

  const page = safeHttpUrl(pageUrl);
  if (page) lines.push("", `🔗 ${escapeHtml(page)}`);

  let time;
  try {
    time = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: timezone }).format(now);
  } catch {
    time = now.toISOString();
  }
  lines.push(`🕒 ${escapeHtml(time)}`);
  return lines.join("\n").slice(0, 4096);
}
