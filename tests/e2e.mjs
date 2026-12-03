/**
 * e2e в реальном браузере (Playwright). Запускается через `npm run test:e2e`
 * (tests/run-e2e.mjs собирает сайт и поднимает preview) либо напрямую:
 *   BASE_URL=http://localhost:4173 E2E_MODE=main node tests/e2e.mjs
 * E2E_MODE=main: сборка с VITE_LEAD_ENDPOINT=/api/lead, без аналитики.
 * E2E_MODE=analytics: сборка с VITE_GA4_ID=G-TEST1234.
 * E2E_MODE=map: сборка с VITE_2GIS_KEY (скрипт MapGL подменяется заглушкой, сеть не нужна).
 * E2E_BROWSER=chromium | firefox | webkit (по умолчанию chromium).
 * PW_EXECUTABLE_PATH: путь к уже установленному браузеру (если версия Playwright с ним не совпадает).
 */
import { chromium, firefox, webkit } from "playwright";

const BASE = process.env.BASE_URL || "http://localhost:4173";
const MODE = process.env.E2E_MODE || "main";
const BROWSER = process.env.E2E_BROWSER || "chromium";
const KK = `${BASE}/kk/`;
const RU = `${BASE}/ru/`;
/** Пробелы (в т.ч. неразрывные в «135 000 ₸») → обычные. */
const nb = (t) => String(t ?? "").replace(/\s+/g, " ").trim();

let passed = 0;
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok   ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`  FAIL ${name}\n       ${String(error.message).split("\n")[0]}`);
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg || "assertion failed");
};
const eq = (a, b, msg) => assert(a === b, `${msg || "eq"}: ожидали ${JSON.stringify(b)}, получили ${JSON.stringify(a)}`);

const browserType = { chromium, firefox, webkit }[BROWSER];
if (!browserType) throw new Error(`Неизвестный E2E_BROWSER=${BROWSER}`);
const browser = await browserType.launch(process.env.PW_EXECUTABLE_PATH ? { executablePath: process.env.PW_EXECUTABLE_PATH } : {});
console.log(`e2e: ${BROWSER}, режим ${MODE}`);

/** @param {{time?: string, locale?: string, url?: string, width?: number, height?: number}} [opts] */
async function fresh({ time, locale = "kk-KZ", url = KK, width = 1280, height = 900 } = {}) {
  const context = await browser.newContext({ locale, viewport: { width, height }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  if (time) await page.clock.install({ time: new Date(time) });
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

async function fillValid(page, extra = {}) {
  await page.fill("#lead-name", extra.name ?? "Айгерим Сапарова");
  await page.fill("#lead-phone", extra.phone ?? "87011234567");
  if (extra.notes) await page.fill("#lead-notes", extra.notes);
  if (extra.consent !== false) await page.check("#lead-consent");
}

const okRoute = (page, sink) =>
  page.route("**/api/lead", async (route) => {
    sink.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
  });

if (MODE === "main") {
  await check("/kk/ грузится без JS-ошибок: заголовок, H1, lang, canonical, hreflang, демо-полоса", async () => {
    const { context, page, errors } = await fresh();
    assert((await page.title()).includes("«Жағалау» стоматологиясы"));
    assert(nb(await page.textContent("h1")).includes("Бағасы жазбаша"));
    eq(await page.getAttribute("html", "lang"), "kk");
    eq(await page.getAttribute('link[rel="canonical"]', "href"), "https://example.com/kk/");
    eq(await page.locator('link[rel="alternate"][hreflang]').count(), 3);
    assert(await page.locator(".demo-strip").isVisible(), "нет полосы демо-данных");
    eq(errors.length, 0, errors.join("; "));
    await context.close();
  });

  await check("шрифт Golos Text: казахские буквы и ₸ отрисовываются им, а не системным", async () => {
    const { context, page } = await fresh();
    await page.evaluate(() => document.fonts.ready);
    const ok = await page.evaluate(async () => {
      await document.fonts.load('700 32px "Golos Text Variable"', "ӘҒҚҢӨҰҮҺІ ₸");
      return document.fonts.check('700 32px "Golos Text Variable"', "ӘәҒғҚқҢңӨөҰұҮүҺһІі ₸");
    });
    assert(ok, "не все подмножества Golos загрузились");
    const families = await page.evaluate(() => [...new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family))]);
    assert(families.every((f) => /Golos/.test(f)), families.join(", "));
    eq(await page.evaluate(() => getComputedStyle(document.querySelector("h1")).fontWeight), "700");
    await context.close();
  });

  await check("корень «/» переводит на язык браузера (ru-RU → /ru/, иначе /kk/)", async () => {
    const ru = await fresh({ locale: "ru-RU", url: `${BASE}/` });
    await ru.page.waitForURL(/\/ru\/$/);
    eq(await ru.page.getAttribute("html", "lang"), "ru");
    await ru.context.close();
    for (const locale of ["kk-KZ", "en-US"]) {
      const other = await fresh({ locale, url: `${BASE}/` });
      await other.page.waitForURL(/\/kk\/$/);
      await other.context.close();
    }
  });

  await check("на страницах нет английского демо-текста, долларов и Google Maps", async () => {
    for (const url of [KK, RU]) {
      const { context, page } = await fresh({ url });
      const html = await page.content();
      assert(!/Harbor|Austin|Texas|\$\d|USD|google\.com\/maps|Exam &amp; Cleaning|Book a visit/i.test(html), url);
      await context.close();
    }
  });

  await check("первый экран: одно действие ведёт к смете и ставит фокус на первую процедуру", async () => {
    const { context, page } = await fresh();
    const cta = page.locator("#top a.btn");
    eq(await cta.count(), 1);
    await cta.click();
    await page.waitForFunction(() => document.activeElement?.id === "est-exam");
    await context.close();
  });

  await check("смета: строки и итог, объявление итога, синхронизация с формой и адресом", async () => {
    const { context, page } = await fresh();
    await page.check("#est-exam");
    await page.check("#est-crowns");
    eq(await page.locator("[data-estimate-sheet] .sheet-line").count(), 2);
    eq(nb(await page.textContent("[data-estimate-total]")), "135 000 ₸ бастап");
    eq(nb(await page.textContent("#estimate-live")), "2 емдеу түрі, барлығы 135 000 ₸ бастап");
    eq(await page.getAttribute("#estimate-live", "aria-live"), "polite");
    assert(await page.isChecked('#lead-form input[value="crowns"]'), "форма не получила процедуру");
    assert(nb(await page.textContent("[data-form-total]")).includes("135 000 ₸"));
    assert(/services=exam(%2C|,)crowns/.test(page.url()), page.url());
    // обратно: снятие флажка в форме убирает строку из сметы
    await page.uncheck('#lead-form input[value="exam"]');
    eq(await page.isChecked("#est-exam"), false);
    eq(nb(await page.textContent("[data-estimate-total]")), "120 000 ₸ бастап");
    await page.click("[data-estimate-clear]");
    eq(await page.textContent("#estimate-live"), "Емдеу түрі таңдалмаған");
    eq(await page.locator("[data-estimate-clear]").isVisible(), false);
    await context.close();
  });

  await check("смета с клавиатуры: пробел отмечает, Tab идёт к следующей процедуре", async () => {
    const { context, page } = await fresh();
    await page.focus("#est-whitening");
    await page.keyboard.press("Space");
    assert(await page.isChecked("#est-whitening"));
    eq(nb(await page.textContent("[data-estimate-total]")), "60 000 ₸ бастап");
    await page.keyboard.press("Tab");
    eq(await page.evaluate(() => document.activeElement.id), "est-fillings");
    await context.close();
  });

  await check("смета переживает смену языка (?services=) и открывается по ссылке", async () => {
    const { context, page } = await fresh();
    await page.check("#est-aligners");
    await page.click('.lang-btn[data-lang="ru"]');
    await page.waitForURL(/\/ru\/\?services=aligners/);
    eq(await page.getAttribute("html", "lang"), "ru");
    assert(await page.isChecked("#est-aligners"));
    eq(nb(await page.textContent("[data-estimate-total]")), "от 900 000 ₸");
    assert((await page.title()).includes("Стоматология «Жағалау»"));
    assert((await page.textContent(".hours-table")).includes("Пн–Пт"));
    await page.goto(`${KK}?services=exam,bogus,emergency`);
    eq(await page.locator("[data-estimate-sheet] .sheet-line").count(), 2);
    eq(nb(await page.textContent("[data-estimate-total]")), "25 000 ₸ бастап");
    await context.close();
  });

  await check("выбор языка запоминается: «/» после выбора RU ведёт на /ru/", async () => {
    const { context, page } = await fresh();
    await page.click('.lang-btn[data-lang="ru"]');
    await page.waitForURL(/\/ru\//);
    await page.goto(`${BASE}/`);
    await page.waitForURL(/\/ru\//);
    await context.close();
  });

  await check("«Записаться со сметой» ведёт к форме, процедуры уже отмечены", async () => {
    const { context, page } = await fresh();
    await page.check("#est-fillings");
    await page.click("[data-estimate-book]");
    await page.waitForFunction(() => document.activeElement?.id === "lead-name");
    assert(await page.isChecked('#lead-form input[value="fillings"]'));
    await context.close();
  });

  await check("FAQ: открытие/закрытие и стрелки клавиатуры", async () => {
    const { context, page } = await fresh();
    await page.click("#faq-q1");
    eq(await page.getAttribute("#faq-q1", "aria-expanded"), "true");
    await page.click("#faq-q1");
    eq(await page.getAttribute("#faq-q1", "aria-expanded"), "false");
    await page.focus("#faq-q1");
    await page.keyboard.press("ArrowDown");
    eq(await page.evaluate(() => document.activeElement.id), "faq-q2");
    await context.close();
  });

  await check("маска телефона KZ: 8 и +7 равнозначны", async () => {
    const { context, page } = await fresh();
    await page.locator("#lead-phone").pressSequentially("87011234567");
    eq(await page.inputValue("#lead-phone"), "+7 (701) 123-45-67");
    await context.close();
  });

  for (const [url, lang] of [[RU, "ru"], [KK, "kk"]]) {
    await check(`валидация (${lang}): ошибки, aria-invalid, фокус, согласие обязательно, без запроса`, async () => {
      const { context, page } = await fresh({ url });
      let requests = 0;
      await page.route("**/api/lead", (r) => (requests++, r.abort()));
      await page.click("#lead-submit");
      eq(await page.getAttribute("#lead-name", "aria-invalid"), "true");
      eq(await page.getAttribute("#lead-phone", "aria-invalid"), "true");
      eq(await page.getAttribute("#lead-consent", "aria-invalid"), "true");
      eq(await page.evaluate(() => document.activeElement.id), "lead-name");
      assert((await page.textContent("#lead-phone-error")).includes("+7 (700) 000-00-00"));
      const consentError = await page.textContent("#lead-consent-error");
      assert(lang === "ru" ? consentError.includes("согласия") : consentError.includes("келісім"), consentError);
      // имя и телефон верны, согласия нет → фокус на флажок, запроса нет
      await fillValid(page, { consent: false });
      await page.click("#lead-submit");
      eq(await page.evaluate(() => document.activeElement.id), "lead-consent");
      eq(requests, 0);
      await page.check("#lead-consent");
      eq(await page.getAttribute("#lead-consent", "aria-invalid"), "false");
      await context.close();
    });
  }

  await check("успех: POST с несколькими услугами и языком, без токенов; смета остаётся", async () => {
    const { context, page } = await fresh();
    const posted = [];
    await okRoute(page, posted);
    await page.check("#est-exam");
    await page.check("#est-whitening");
    await fillValid(page, { notes: "кешке қарай" });
    await page.click("#lead-submit");
    await page.waitForSelector('#form-status[data-state="success"]');
    assert((await page.textContent("#form-status")).includes("Айгерим"));
    eq(JSON.stringify(posted[0].services), '["exam","whitening"]');
    eq(posted[0].locale, "kk");
    eq(posted[0].phone, "+7 (701) 123-45-67");
    eq(posted[0].consent, true);
    eq(await page.isChecked("#lead-consent"), false, "согласие даётся на каждую заявку");
    assert(!JSON.stringify(posted[0]).toLowerCase().includes("token"));
    eq(await page.inputValue("#lead-name"), "");
    assert(await page.isChecked("#est-whitening"), "смета сбросилась");
    await context.close();
  });

  await check("429 → сообщение про лимит; 500 → ошибка со ссылками tel/WhatsApp", async () => {
    const { context, page } = await fresh();
    let status = 429;
    await page.route("**/api/lead", (route) => route.fulfill({ status, contentType: "application/json", body: '{"ok":false}' }));
    await fillValid(page);
    await page.click("#lead-submit");
    await page.waitForSelector('#form-status[data-state="error"]');
    assert((await page.textContent("#form-status")).includes("тым көп"));
    status = 500;
    await page.click("#lead-submit");
    await page.waitForFunction(() => document.querySelector("#form-status")?.textContent.includes("жіберілмеді"));
    eq(await page.locator('#form-status a[href^="tel:"]').count(), 1);
    eq(await page.locator('#form-status a[href^="https://wa.me/"]').count(), 1);
    eq(await page.inputValue("#lead-name"), "Айгерим Сапарова"); // данные не потеряны
    await context.close();
  });

  await check("офлайн → сообщение про соединение", async () => {
    const { context, page } = await fresh();
    await fillValid(page);
    await context.setOffline(true);
    await page.click("#lead-submit");
    await page.waitForSelector('#form-status[data-state="error"]');
    assert((await page.textContent("#form-status")).includes("Интернет"));
    await context.close();
  });

  await check("honeypot: запрос не уходит, пользователь видит «успех»", async () => {
    const { context, page } = await fresh();
    let requests = 0;
    await page.route("**/api/lead", (r) => (requests++, r.abort()));
    await fillValid(page);
    await page.evaluate(() => (/** @type {HTMLInputElement} */ (document.querySelector('input[name="website"]')).value = "http://spam"));
    await page.click("#lead-submit");
    await page.waitForSelector('#form-status[data-state="success"]');
    eq(requests, 0);
    await context.close();
  });

  await check("двойной клик по отправке даёт один запрос", async () => {
    const { context, page } = await fresh();
    let requests = 0;
    await page.route("**/api/lead", async (route) => {
      requests++;
      await new Promise((r) => setTimeout(r, 300));
      await route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
    });
    await fillValid(page);
    await page.dblclick("#lead-submit");
    await page.waitForSelector('#form-status[data-state="success"]');
    eq(requests, 1);
    await context.close();
  });

  await check("отправка на русском: locale=ru, сообщение на русском", async () => {
    const { context, page } = await fresh({ url: RU, locale: "ru-RU" });
    const posted = [];
    await okRoute(page, posted);
    await fillValid(page);
    await page.click("#lead-submit");
    await page.waitForSelector('#form-status[data-state="success"]');
    eq(posted[0].locale, "ru");
    assert((await page.textContent("#form-status")).includes("Спасибо"));
    await context.close();
  });

  await check("политика конфиденциальности: открывается и закрывается (Esc)", async () => {
    const { context, page } = await fresh();
    await page.click("footer [data-open-privacy]");
    assert(await page.evaluate(() => /** @type {HTMLDialogElement} */ (document.getElementById("privacy-dialog")).open));
    await page.keyboard.press("Escape");
    assert(!(await page.evaluate(() => /** @type {HTMLDialogElement} */ (document.getElementById("privacy-dialog")).open)));
    await context.close();
  });

  await check("статус: понедельник 11:00 в Актау → открыто до 20:00 (kk и ru)", async () => {
    for (const url of [KK, RU]) {
      const { context, page } = await fresh({ url, time: "2026-11-23T06:00:00Z" });
      const text = await page.textContent("[data-open-status] >> nth=0");
      assert(url === KK ? /Ашық · 20:00 дейін/.test(text) : /Открыто · до 20:00/.test(text), text);
      eq(await page.getAttribute("[data-open-status] >> nth=0", "data-state"), "open");
      await context.close();
    }
  });

  await check("статус: суббота 17:00 в Актау → закрыто, откроемся в понедельник", async () => {
    const { context, page } = await fresh({ url: RU, time: "2026-11-28T12:00:00Z" });
    const text = await page.textContent("[data-open-status] >> nth=0");
    assert(/Закрыто · откроемся: понедельник, 9:00/.test(text), text);
    await context.close();
  });

  await check("контакты: WhatsApp первым; 2ГИС — «Открыть» и «Маршрут» к входу; без ключа карта не грузится", async () => {
    const { context, page } = await fresh({ url: RU });
    const mapgl = [];
    page.on("request", (r) => r.url().includes("mapgl.2gis.com") && mapgl.push(r.url()));
    const hrefs = await page.locator(".contact-list a").evaluateAll((els) => els.map((a) => a.getAttribute("href")));
    assert(hrefs[0].startsWith("https://wa.me/"), hrefs[0]);
    assert(hrefs[1].startsWith("tel:+7"), hrefs[1]);
    eq(await page.getAttribute('a[data-track="route"]', "href"), "https://2gis.kz/aktau/directions/points/%7C51.1605%2C43.6532");
    assert((await page.getAttribute('a[data-track="map"]', "href")).startsWith("https://2gis.kz/aktau"));
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    eq(await page.locator("[data-2gis-map]").count(), 0);
    eq(mapgl.length, 0);
    eq(await page.locator("iframe").count(), 0);
    await context.close();
  });

  await check("медицинская реклама: предупреждение о противопоказаниях на обоих языках", async () => {
    for (const [url, text] of [[RU, "Имеются противопоказания"], [KK, "Қарсы көрсетілімдері бар"]]) {
      const { context, page } = await fresh({ url });
      assert((await page.textContent(".medical-warning")).includes(text), url);
      await context.close();
    }
  });

  await check("аналитика не настроена: баннера нет, сторонних запросов нет", async () => {
    const { context, page } = await fresh();
    const external = [];
    page.on("request", (r) => /googletagmanager|mc\.yandex|facebook/.test(r.url()) && external.push(r.url()));
    await page.reload();
    eq(await page.locator("#consent").isVisible(), false);
    eq(external.length, 0);
    await context.close();
  });

  for (const width of [360, 768, 1280, 1920]) {
    await check(`${width} px: нет горизонтального скролла, кнопка на первом экране, нижняя панель только на телефоне`, async () => {
      const height = width < 640 ? 740 : 900;
      for (const url of [KK, RU]) {
        const { context, page } = await fresh({ url, width, height });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert(overflow <= 0, `${url}: переполнение ${overflow}px`);
        const cta = await page.locator("#top a.btn").boundingBox();
        const bar = width < 640 ? 76 : 0;
        assert(cta && cta.y + cta.height <= height - bar, `${url}: кнопка ниже первого экрана (${cta?.y})`);
        eq(await page.locator(".action-bar").isVisible(), width < 640, "нижняя панель");
        await context.close();
      }
    });
  }

  await check("без reduced motion разделы проявляются при прокрутке", async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "no-preference" });
    const page = await context.newPage();
    await page.goto(KK);
    eq(await page.evaluate(() => getComputedStyle(document.getElementById("faq")).opacity), "0");
    await page.locator("#faq").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => getComputedStyle(document.getElementById("faq")).opacity === "1");
    await context.close();
  });

  await check("мобильное меню открывается и закрывается, aria-label меняется", async () => {
    const { context, page } = await fresh({ width: 375, height: 700 });
    await page.click("#menu-toggle");
    eq(await page.getAttribute("#menu-toggle", "aria-expanded"), "true");
    eq(await page.getAttribute("#menu-toggle", "aria-label"), "Мәзірді жабу");
    await page.keyboard.press("Escape");
    eq(await page.getAttribute("#menu-toggle", "aria-expanded"), "false");
    await context.close();
  });

  await check("robots.txt и sitemap.xml отдаются", async () => {
    const { context, page } = await fresh();
    const robots = await page.request.get(`${BASE}/robots.txt`);
    assert(robots.ok() && (await robots.text()).includes("Sitemap:"));
    const map = await page.request.get(`${BASE}/sitemap.xml`);
    assert(map.ok() && (await map.text()).includes("/ru/"));
    await context.close();
  });
}

if (MODE === "map") {
  /** Заглушка MapGL: запоминает центр, ключ и маркер, сети не требует. */
  const STUB = `window.mapgl = {
    Map: function (el, o) { window.__map = { el: el.dataset ? "container" : String(el), center: o.center, key: o.key }; el.dataset.stub = "1"; },
    Marker: function (map, o) { window.__marker = o.coordinates; },
  };`;

  await check("карта 2ГИС: скрипт грузится только у раздела контактов, маркер во входе", async () => {
    const { context, page } = await fresh({ url: RU });
    const loads = [];
    await page.route("https://mapgl.2gis.com/**", (route) => (loads.push(route.request().url()), route.fulfill({ status: 200, contentType: "text/javascript", body: STUB })));
    await page.reload();
    await page.waitForTimeout(300);
    eq(loads.length, 0, "MapGL не должен грузиться на первом экране");
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => /** @type {any} */ (window).__marker);
    eq(loads.length, 1);
    const map = await page.evaluate(() => /** @type {any} */ (window).__map);
    eq(JSON.stringify(map.center), "[51.1605,43.6532]");
    eq(JSON.stringify(await page.evaluate(() => /** @type {any} */ (window).__marker)), "[51.1605,43.6532]");
    eq(await page.getAttribute("[data-2gis-map]", "data-state"), "ready");
    await context.close();
  });

  await check("карта 2ГИС недоступна: контейнер скрыт, кнопки остаются", async () => {
    const { context, page } = await fresh();
    await page.route("https://mapgl.2gis.com/**", (route) => route.abort());
    await page.reload();
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => /** @type {HTMLElement} */ (document.querySelector("[data-2gis-map]")).hidden);
    assert(await page.locator('a[data-track="route"]').isVisible());
    await context.close();
  });
}

if (MODE === "analytics") {
  const gtm = (page, hits) =>
    page.route(/googletagmanager\.com/, (route) => (hits.push(route.request().url()), route.fulfill({ status: 200, contentType: "text/javascript", body: "" })));

  await check("без решения: баннер виден, скрипты не грузятся", async () => {
    const { context, page } = await fresh();
    const hits = [];
    await gtm(page, hits);
    await page.reload();
    assert(await page.locator("#consent").isVisible());
    await page.waitForTimeout(300);
    eq(hits.length, 0);
    await context.close();
  });

  await check("отказ: скрипты не грузятся, баннер скрыт и не возвращается после перезагрузки", async () => {
    const { context, page } = await fresh();
    const hits = [];
    await gtm(page, hits);
    await page.click('[data-consent="denied"]');
    eq(await page.locator("#consent").isHidden(), true);
    await page.reload();
    eq(await page.locator("#consent").isHidden(), true);
    await page.waitForTimeout(300);
    eq(hits.length, 0);
    await context.close();
  });

  await check("согласие: грузится gtag, решение сохраняется", async () => {
    const { context, page } = await fresh();
    const hits = [];
    await gtm(page, hits);
    await page.click('[data-consent="granted"]');
    await page.waitForFunction(() => Array.isArray(window.dataLayer));
    assert(hits.some((u) => u.includes("id=G-TEST1234")));
    const events = await page.evaluate(() => window.dataLayer.map((/** @type {any} */ a) => Array.from(a).join(":")));
    assert(events.some((e) => e.startsWith("config:G-TEST1234")), events.join(" | "));
    await page.reload();
    await page.waitForFunction(() => Array.isArray(window.dataLayer)); // загрузился сам, баннера нет
    eq(await page.locator("#consent").isHidden(), true);
    await context.close();
  });

  await check("«Cookie settings» в подвале возвращает баннер", async () => {
    const { context, page } = await fresh();
    await page.click('[data-consent="denied"]');
    await page.click("[data-open-consent]");
    eq(await page.locator("#consent").isHidden(), false);
    await context.close();
  });
}

await browser.close();
console.log(`\n${passed} прошли, ${failures.length} упали`);
process.exit(failures.length ? 1 : 0);
