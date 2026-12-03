import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { SITE } from "../src/site.config.js";
import { dictionaries, createTranslator } from "../src/i18n/index.js";
import { buildTelegramText, escapeHtml, formatPhone, getPhoneDigits, getPhoneRule, isValidPhone, isValidServiceList, validateLead } from "../src/lead.js";
import { computeEstimate, formatEstimate, formatMoney, normalizeServiceIds, parseServicesParam } from "../src/estimate.js";
import { buildOwnerMessage } from "../src/owner-message.js";
import { buildHoursRows, describeStatus, getOpenStatus } from "../src/hours.js";
import { activeProviders } from "../src/analytics.js";
import { renderTemplate } from "../build/render-template.js";
import { renderRobots, renderRootPage, renderSitemap } from "../build/site-pages.js";
import { htmlInputs, localeFromPath } from "../build/html-template.js";
import { createContext, estimateAnnouncement, renderEstimateSheet, plural } from "../src/blocks.js";
import { mapPoint, twoGisOpenUrl, twoGisRouteUrl } from "../src/map2gis.js";
import { pictureHtml, photoWidths } from "../src/photos.js";
import { existsSync } from "node:fs";
import { handleLead } from "../functions/api/lead.js";

const template = readFileSync(new URL("../src/template.html", import.meta.url), "utf8");

/* ───── телефон ───── */
test("KZ: маска, 8 и +7 равнозначны", () => {
  assert.equal(formatPhone("87001234567", "KZ"), "+7 (700) 123-45-67");
  assert.equal(formatPhone("+77001234567", "KZ"), "+7 (700) 123-45-67");
  assert.equal(formatPhone("7001234567", "KZ"), "+7 (700) 123-45-67");
  assert.ok(isValidPhone("+7 (700) 123-45-67", "KZ"));
  assert.ok(!isValidPhone("+7 (700) 123-45", "KZ"));
  assert.ok(!isValidPhone("+7 (600) 123-45-67", "KZ")); // не казахстанский код
  assert.ok(isValidPhone(SITE.phone.display, "KZ")); // номер клиники проходит собственную проверку
  assert.equal(getPhoneDigits("+7 (700) 123-45-67 99", "KZ"), "7001234567");
  assert.equal(formatPhone("", "KZ"), "");
  assert.equal(getPhoneRule("XX"), getPhoneRule("KZ")); // неизвестная страна → правила Казахстана
});

test("validateLead: коды ошибок", () => {
  const ok = { name: "Айгерим", phone: "+7 (701) 123-45-67", services: ["exam", "crowns"], notes: "", consent: true };
  const opts = { country: "KZ", serviceIds: SITE.services.map((s) => s.id) };
  assert.deepEqual(validateLead(ok, opts), {});
  assert.deepEqual(validateLead({ ...ok, services: [] }, opts), {}); // «пока не знаю»
  assert.equal(validateLead({ ...ok, name: "A" }, opts).name, "name");
  assert.equal(validateLead({ ...ok, name: "x".repeat(81) }, opts).name, "name");
  assert.equal(validateLead({ ...ok, phone: "123" }, opts).phone, "phone");
  assert.equal(validateLead({ ...ok, services: ["hack"] }, opts).services, "services");
  assert.equal(validateLead({ ...ok, notes: "x".repeat(801) }, opts).notes, "notes");
  // Согласие на обработку ПДн: только строго true
  assert.equal(validateLead({ ...ok, consent: false }, opts).consent, "consent");
  assert.equal(validateLead({ ...ok, consent: "yes" }, opts).consent, "consent");
  assert.equal(validateLead({ ...ok, consent: undefined }, opts).consent, "consent");
});

test("список услуг: массив строк из прайса, без повторов", () => {
  const ids = SITE.services.map((s) => s.id);
  assert.ok(isValidServiceList(["exam"], ids));
  assert.ok(isValidServiceList([], ids));
  assert.ok(!isValidServiceList("exam", ids));
  assert.ok(!isValidServiceList(["exam", "exam"], ids));
  assert.ok(!isValidServiceList([1], ids));
  assert.ok(!isValidServiceList([{ id: "exam" }], ids));
  assert.ok(!isValidServiceList(["exam", "__proto__"], ids));
});

test("Telegram-текст экранирует HTML и укладывается в лимит", () => {
  const text = buildTelegramText(
    { name: "<b>Eve</b>", phone: "+7 (701) 123-45-67", notes: "a & b <script>", locale: "ru" },
    { siteName: "S&S", estimate: { lines: [{ title: "<i>Коронки</i>", price: "120 000 ₸" }], total: "120 000 ₸" }, pageUrl: "javascript:alert(1)", timezone: "Asia/Aqtau" },
  );
  assert.ok(!text.includes("<script>") && !text.includes("<b>Eve") && !text.includes("<i>Коронки"));
  assert.ok(text.includes("&lt;b&gt;Eve"));
  assert.ok(!text.includes("javascript:"));
  assert.ok(buildTelegramText({ name: "x", phone: "y", notes: "z".repeat(9000) }, { siteName: "s" }).length <= 4096);
  assert.equal(escapeHtml("<&>"), "&lt;&amp;&gt;");
});

/* ───── смета ───── */
test("смета: порядок прайса, без повторов и неизвестных, итог", () => {
  assert.deepEqual(normalizeServiceIds(["crowns", "exam", "crowns", "nope", 5], SITE.services), ["exam", "crowns"]);
  assert.deepEqual(normalizeServiceIds("exam", SITE.services), []);
  const { items, total } = computeEstimate(["crowns", "exam"], SITE.services, dictionaries.ru.services.items);
  assert.deepEqual(items.map((i) => i.id), ["exam", "crowns"]);
  assert.equal(items[0].title, "Осмотр и чистка");
  assert.equal(total, 15000 + 120000);
  assert.deepEqual(computeEstimate([], SITE.services), { items: [], total: 0 });
});

test("смета: формат денег по языку и параметр ?services=", () => {
  // Тенге — знаком ₸ на обоих языках (в ru по умолчанию Intl пишет «KZT»)
  const norm = (v) => v.replace(/\s/g, " ");
  assert.equal(norm(formatMoney(135000, "ru", "KZT")), "135 000 ₸");
  assert.equal(norm(formatMoney(135000, "kk", "KZT")), "135 000 ₸");
  const est = formatEstimate(["exam", "crowns"], { services: SITE.services, titles: dictionaries.ru.services.items, locale: "ru", currency: "KZT" });
  assert.deepEqual(
    { lines: est.lines.map((l) => ({ ...l, price: norm(l.price) })), total: norm(est.total) },
    { lines: [{ title: "Осмотр и чистка", price: "15 000 ₸" }, { title: "Коронки", price: "120 000 ₸" }], total: "135 000 ₸" },
  );
  assert.equal(formatEstimate([], { services: SITE.services, titles: {}, locale: "ru", currency: "KZT" }), null);
  assert.deepEqual(parseServicesParam("crowns, exam,bogus", SITE.services), ["exam", "crowns"]);
  assert.deepEqual(parseServicesParam(null, SITE.services), []);
});

test("сообщение владельцу: все услуги с ценой «от» и итог на языке владельца", () => {
  const text = buildOwnerMessage({ name: "Айгерим", phone: "+7 (701) 123-45-67", services: ["exam", "whitening"], locale: "kk" }, SITE, { now: new Date(0) }).replace(/\s/g, " ");
  assert.match(text, /Стоматология «Жағалау»/); // название на языке владельца
  assert.match(text, /Осмотр и чистка — от 15 000 ₸/);
  assert.match(text, /Отбеливание зубов — от 60 000 ₸/);
  assert.match(text, /Итого:<\/b> от 75 000 ₸/);
  assert.match(text, /Смета \(предварительная\)/);
  const kk = buildOwnerMessage({ name: "A", phone: "1", services: ["exam"] }, { ...SITE, ownerLocale: "kk" }, { now: new Date(0) });
  assert.match(kk, /Тексеру және тазалау/);
  assert.match(buildOwnerMessage({ name: "A", phone: "1", services: [] }, SITE), /пока не выбраны/);
});

test("ошибка телефона называет пример номера настроенной страны", () => {
  assert.match(createTranslator("ru").tr("form.errorPhone"), /\+7 \(700\) 000-00-00/);
  assert.match(createTranslator("kk").tr("form.errorPhone"), /\+7 \(700\) 000-00-00/);
});

/* ───── часы работы (Актау, UTC+5 круглый год): пн–пт 09–20, сб 10–16 ───── */
const status = (iso) => getOpenStatus(SITE.hours, new Date(iso), SITE.timezone);
const text = (iso, locale = "ru") => describeStatus(status(iso), dictionaries[locale], locale);

test("статус: граница открытия и закрытия", () => {
  assert.equal(SITE.timezone, "Asia/Aqtau");
  assert.equal(status("2026-11-23T03:59:00Z").open, false); // пн 08:59
  assert.equal(status("2026-11-23T04:00:00Z").open, true); // пн 09:00
  assert.equal(status("2026-11-23T14:59:00Z").open, true); // пн 19:59
  assert.equal(status("2026-11-23T15:00:00Z").open, false); // пн 20:00
});

test("статус: тексты «сегодня / завтра / в понедельник» на обоих языках", () => {
  assert.match(text("2026-11-23T03:00:00Z"), /откроемся сегодня в 9:00/);
  assert.match(text("2026-11-27T16:00:00Z"), /откроемся завтра в 10:00/); // пт 21:00 → сб
  assert.match(text("2026-11-28T12:00:00Z"), /откроемся: понедельник, 9:00/); // сб 17:00 → пн
  assert.match(text("2026-11-23T06:00:00Z"), /Открыто · до 20:00/);
  assert.match(text("2026-11-23T06:00:00Z", "kk"), /Ашық · 20:00 дейін/);
  assert.match(text("2026-11-23T03:00:00Z", "kk"), /бүгін 09:00 ашылады|бүгін 9:00 ашылады/);
});

test("часовой пояс: тот же момент, разные дни", () => {
  const instant = new Date("2026-11-22T20:00:00Z"); // вс 20:00 UTC = пн 01:00 в Актау
  assert.equal(getOpenStatus([{ days: [1], open: "00:30", close: "05:00" }], instant, "Asia/Aqtau").open, true);
  assert.equal(getOpenStatus([{ days: [1], open: "00:30", close: "05:00" }], instant, "UTC").open, false);
});

test("строки часов склеивают одинаковые дни", () => {
  const rows = buildHoursRows(SITE.hours, dictionaries.ru, "ru");
  assert.deepEqual(rows[0], { label: "Пн–Пт", text: "9:00 – 20:00" });
  assert.equal(rows.at(-1).label, "Вс");
  assert.equal(rows.at(-1).text, "выходной");
  assert.equal(buildHoursRows(SITE.hours, dictionaries.kk, "kk").at(-1).text, "демалыс");
});

/* ───── i18n ───── */
function shape(node, path = "") {
  if (Array.isArray(node)) return [`${path}[${node.length}]`, ...node.flatMap((n, i) => shape(n, `${path}[${i}]`))];
  if (node && typeof node === "object") return Object.keys(node).sort().flatMap((k) => shape(node[k], `${path}.${k}`));
  return [path];
}

test("все словари имеют одинаковую структуру", () => {
  const base = shape(dictionaries.ru);
  for (const [code, dict] of Object.entries(dictionaries)) assert.deepEqual(shape(dict), base, `словарь ${code}`);
});

test("языки: только казахский (по умолчанию) и русский, английского нет", () => {
  assert.deepEqual(Object.keys(dictionaries).sort(), ["kk", "ru"]);
  assert.deepEqual(SITE.locales, ["kk", "ru"]);
  assert.equal(SITE.defaultLocale, "kk");
  assert.equal(SITE.currency, "KZT");
  assert.equal(SITE.phone.country, "KZ");
  assert.ok(!existsSync(new URL("../en/index.html", import.meta.url)));
});

test("SITE.locales ⊆ словари, услуги есть в каждом словаре", () => {
  for (const code of SITE.locales) assert.ok(dictionaries[code], `нет словаря ${code}`);
  for (const code of Object.keys(dictionaries)) for (const s of SITE.services) assert.ok(dictionaries[code].services.items[s.id], `${code}: ${s.id}`);
});

test("переводчик: подстановки и ошибка на неизвестный ключ", () => {
  const { tr } = createTranslator("ru");
  assert.match(tr("meta.title"), /Стоматология «Жағалау», Актау/);
  assert.match(createTranslator("kk").tr("meta.title"), /«Жағалау» стоматологиясы, Ақтау/);
  assert.match(tr("form.success", { firstName: "Анна" }), /Анна/);
  assert.throws(() => tr("no.such.key"));
});

/* ───── шаблон ───── */
for (const locale of ["kk", "ru"]) {
  test(`шаблон (${locale}): нет неподставленных токенов, есть ключевые разделы`, () => {
    const html = renderTemplate(template, { locale });
    assert.ok(!/\{\{|\}\}/.test(html));
    assert.ok(html.includes(`<html lang="${locale}"`));
    assert.equal((html.match(/name="estimate"/g) || []).length, SITE.services.length);
    assert.equal((html.match(/name="service"/g) || []).length, SITE.services.length);
    assert.equal((html.match(/class="faq-trigger"/g) || []).length, 5);
    for (const id of ["top", "estimate", "visit", "commitments", "faq", "contact"]) assert.ok(html.includes(`id="${id}"`), id);
    assert.ok(html.includes(`tel:${SITE.phone.e164}`));
    assert.ok(html.includes('id="lead-consent"') && /id="lead-consent"[^>]*required/.test(html));
    assert.ok(html.includes(createTranslator(locale).tr("medical.warning")));
    assert.ok(!/google\.com\/maps|\$\d|USD|Austin|Texas/i.test(html));
    // ТЗ: WhatsApp первым среди способов связи
    const contacts = html.slice(html.indexOf('class="contact-list"'));
    assert.ok(contacts.indexOf("wa.me/") < contacts.indexOf("tel:") && contacts.indexOf("tel:") < contacts.indexOf("t.me/") && contacts.indexOf("t.me/") < contacts.indexOf("instagram.com/"));
    assert.ok(html.includes("application/ld+json"));
    assert.ok(!html.includes("example.com/assets/hero.svg") && !html.includes(".svg\" width"));
  });
}

test("языковые адреса: canonical, hreflang и x-default", () => {
  const ru = renderTemplate(template, { locale: "ru" });
  assert.ok(ru.includes('<link rel="canonical" href="https://example.com/ru/"'));
  assert.ok(ru.includes('hreflang="kk" href="https://example.com/kk/"'));
  assert.ok(ru.includes('hreflang="x-default" href="https://example.com/"'));
  assert.ok(ru.includes('<meta property="og:locale" content="ru_RU"'));
  assert.match(ru, /<a class="lang-btn" href="\/ru\/"[^>]*aria-current="page"/);
  assert.match(ru, /<a class="lang-btn" href="\/kk\/"(?![^>]*aria-current)[^>]*><span aria-hidden="true">ҚАЗ</);
  assert.match(ru, /aria-current="page"[^>]*><span aria-hidden="true">РУС</);
  assert.ok(renderTemplate(template, { locale: "kk" }).includes('<meta property="og:locale" content="kk_KZ"'));
});

test("сборка: точка входа на каждый язык, язык по пути", () => {
  for (const code of SITE.locales) assert.ok(existsSync(new URL(`../${code}/index.html`, import.meta.url)), `нет ${code}/index.html`);
  assert.deepEqual(Object.keys(htmlInputs("/r")), ["index", ...SITE.locales]);
  assert.equal(localeFromPath("/ru/index.html"), "ru");
  assert.equal(localeFromPath("/kk/"), "kk");
  assert.equal(localeFromPath("/en/"), null);
  assert.equal(localeFromPath("/index.html"), null);
  assert.equal(localeFromPath("/de/index.html"), null);
});

test("корень «/», robots.txt и sitemap.xml", () => {
  const root = renderRootPage(SITE);
  assert.ok(root.includes('href="/ru/"') && root.includes('href="/kk/"') && !root.includes("/en/"));
  assert.ok(root.includes('hreflang="x-default"'));
  assert.ok(root.includes("location.replace"));
  assert.match(renderRobots(SITE), /Sitemap: https:\/\/example\.com\/sitemap\.xml/);
  const map = renderSitemap(SITE, "2026-12-02");
  assert.equal((map.match(/<loc>/g) || []).length, SITE.locales.length);
  assert.ok(map.includes("<loc>https://example.com/ru/</loc>"));
});

test("лист сметы и объявление для скринридера", () => {
  const norm = (v) => v.replace(/\s/g, " ");
  const ru = createContext("ru");
  const sheet = norm(renderEstimateSheet(ru, ["exam", "crowns"]));
  assert.match(sheet, /Осмотр и чистка/);
  assert.match(sheet, /от 135 000 ₸/);
  assert.match(renderEstimateSheet(ru, []), /class="sheet-empty">/);
  assert.equal(norm(estimateAnnouncement(ru, ["exam", "crowns"])), "2 процедуры, итого от 135 000 ₸");
  assert.equal(norm(estimateAnnouncement(ru, ["exam"])), "1 процедура, итого от 15 000 ₸");
  assert.equal(plural(ru.dict.estimate.count, 5, "ru"), "5 процедур");
  const kk = createContext("kk");
  assert.equal(norm(estimateAnnouncement(kk, ["exam", "crowns"])), "2 емдеу түрі, барлығы 135 000 ₸ бастап");
  assert.equal(estimateAnnouncement(kk, []), "Емдеу түрі таңдалмаған");
});

test("JSON-LD валиден", () => {
  for (const locale of SITE.locales) {
    const html = renderTemplate(template, { locale });
    const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
    const data = JSON.parse(raw);
    assert.equal(data["@type"], SITE.schemaType);
    assert.equal(data.url, `https://example.com/${locale}/`);
    assert.equal(data.name, createTranslator(locale).site.name);
    assert.equal(data.address.addressLocality, locale === "kk" ? "Ақтау" : "Актау");
    assert.equal(data.address.addressCountry, "KZ");
    assert.equal(data.openingHoursSpecification.length, SITE.hours.length);
    assert.match(data.priceRange, /₸/);
  }
});

test("пустые разделы скрыты: отзывов и врачей нет, фото нет — образец сметы", () => {
  const html = renderTemplate(template, { locale: "kk" });
  assert.ok(!html.includes('id="reviews"'));
  assert.ok(!html.includes('id="team"'));
  assert.ok(!html.includes('href="#team"'));
  assert.ok(html.includes('class="specimen"'));
  assert.ok(!html.includes("<picture>"));
});

test("отзывы: только со ссылкой на источник, экранируются", () => {
  const evil = { name: "<img src=x onerror=alert(1)>", rating: 5, text: { kk: "Керемет <b>команда</b>", ru: "Отлично" }, source: "2ГИС", url: "https://2gis.kz/r/1" };
  const site = { ...SITE, reviews: [evil, { name: "No link", text: { kk: "x" } }, { name: "Bad", text: { kk: "y" }, url: "javascript:alert(1)" }] };
  const html = renderTemplate(template, { locale: "kk", site });
  assert.ok(html.includes('id="reviews"'));
  assert.ok(!html.includes("<img src=x") && !html.includes("<b>команда</b>"));
  assert.ok(!html.includes('href="javascript:') && !html.includes("No link"));
  assert.ok(html.includes('href="https://2gis.kz/r/1"'));
  assert.ok(renderTemplate(template, { locale: "ru", site }).includes("Отлично"));
  assert.ok(!renderTemplate(template, { locale: "kk", site: { ...SITE, reviews: [site.reviews[1]] } }).includes('id="reviews"'));
});

test("врачи и фото: <picture> с AVIF/WebP, размерами и пунктом меню", () => {
  const photo = { name: "jane-roe", width: 1000, height: 1250 };
  const site = {
    ...SITE,
    photos: { hero: { name: "hero", width: 1600, height: 2000 }, visit: [] },
    team: [{ name: "Dr. Jane <Roe>", photo, role: { kk: "Стоматолог-дәрігер", ru: "Стоматолог" }, qualifications: { kk: "ҚазҰМУ", ru: "КазНМУ" }, note: { kk: "Алдымен түсіндіремін.", ru: "Сначала объясняю." } }],
  };
  const html = renderTemplate(template, { locale: "ru", site });
  assert.ok(html.includes('id="team"') && html.includes('href="#team"'));
  assert.ok(html.includes("Dr. Jane &lt;Roe&gt;") && html.includes("Стоматолог") && html.includes("КазНМУ"));
  assert.ok(html.includes('type="image/avif"') && html.includes("/photos/jane-roe-800.webp 800w"));
  assert.ok(!html.includes("jane-roe-1200"));
  assert.match(html, /hero-1600\.avif 1600w[\s\S]*fetchpriority="high"/);
  assert.ok(!html.includes('class="specimen"'));
  assert.deepEqual(photoWidths({ name: "s", width: 300, height: 300 }), [480]);
  assert.equal(pictureHtml({ name: "../x", width: 1, height: 1 }, { alt: "", sizes: "" }), "");
});

test("2ГИС: ссылки «Открыть» и «Маршрут» к входу, без Google", () => {
  const map = { city: "aktau", lat: 43.6532, lon: 51.1605, firmId: "" };
  // Маршрут: долгота, затем широта (формат 2gis.kz/<город>/directions/points/|lon,lat;firmId)
  assert.equal(twoGisRouteUrl(map), "https://2gis.kz/aktau/directions/points/%7C51.1605%2C43.6532");
  assert.equal(twoGisRouteUrl({ ...map, firmId: "70000001012345678" }), "https://2gis.kz/aktau/directions/points/%7C51.1605%2C43.6532%3B70000001012345678");
  assert.equal(twoGisOpenUrl({ ...map, firmId: "70000001012345678" }), "https://2gis.kz/aktau/firm/70000001012345678");
  assert.equal(twoGisOpenUrl(map), "https://2gis.kz/aktau?m=51.1605%2C43.6532%2F18");
  assert.equal(mapPoint({ ...map, lat: 200 }), null);
  assert.equal(mapPoint({ ...map, city: "../evil" }).city, "");
  assert.equal(mapPoint({ ...map, firmId: "1;alert" }).firmId, "");

  const html = renderTemplate(template, { locale: "ru" });
  assert.ok(html.includes('href="https://2gis.kz/aktau/directions/points/%7C51.1605%2C43.6532"'));
  assert.ok(html.includes(">Открыть в 2ГИС<") && html.includes("Построить маршрут"));
  assert.ok(!html.includes("data-2gis-map")); // без ключа карта не встраивается, остаются кнопки
  const keyed = renderTemplate(template, { locale: "kk", site: { ...SITE, map: { ...SITE.map, key: "abc-123-def-456" } } });
  assert.match(keyed, /data-2gis-map data-lat="43.6532" data-lon="51.1605" data-key="abc-123-def-456"/);
  const badKey = renderTemplate(template, { locale: "kk", site: { ...SITE, map: { ...SITE.map, key: '"><script>' } } });
  assert.ok(!badKey.includes("data-2gis-map") && !badKey.includes("<script>alert"));
});

test("демо-полоса и лицензия: только когда заданы", () => {
  assert.ok(renderTemplate(template, { locale: "kk" }).includes('class="demo-strip"'));
  assert.ok(!renderTemplate(template, { locale: "kk", site: { ...SITE, demo: false } }).includes('class="demo-strip"'));
  assert.ok(!renderTemplate(template, { locale: "ru" }).includes("Лицензия №"));
  const license = { number: "KZ12LAA00012345", date: "2019-05-14", issuer: { kk: "Маңғыстау облысының ДСБ", ru: "УЗ Мангистауской области" } };
  const ru = renderTemplate(template, { locale: "ru", site: { ...SITE, license } });
  assert.match(ru, /Лицензия № KZ12LAA00012345 от 14 мая 2019\s?г\., выдана: УЗ Мангистауской области/);
  assert.ok(renderTemplate(template, { locale: "kk", site: { ...SITE, license } }).includes("Маңғыстау облысының ДСБ"));
});

test("неизвестный токен ломает сборку", () => {
  assert.throws(() => renderTemplate("{{t nope.key}}", { locale: "kk" }));
  assert.throws(() => renderTemplate("{{v nope}}", { locale: "kk" }));
  assert.throws(() => renderTemplate("{{block nope}}", { locale: "kk" }));
});

/* ───── шрифт ───── */
test("шрифт: только Golos Text; казахские буквы и ₸ покрыты подмножествами", () => {
  const css = readFileSync(new URL("../src/fonts.css", import.meta.url), "utf8");
  const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(faces.length >= 4);
  for (const face of faces) assert.match(face, /font-family: "Golos Text Variable"/);
  assert.ok(!/Literata/i.test(css + readFileSync(new URL("../tailwind.config.js", import.meta.url), "utf8")));
  const ranges = faces.flatMap((f) =>
    (f.match(/unicode-range:([^;]+);/)?.[1] ?? "").split(",").map((r) => {
      const [a, b = a] = r.trim().replace(/^U\+/, "").split("-");
      return [parseInt(a, 16), parseInt(b, 16)];
    }),
  );
  const covered = (cp) => ranges.some(([a, b]) => cp >= a && cp <= b);
  for (const ch of "ӘәҒғҚқҢңӨөҰұҮүҺһІі₸№«»—") assert.ok(covered(ch.codePointAt(0)), `нет подмножества для «${ch}»`);
  assert.ok(existsSync(new URL("../src/fonts/golos-text-tenge-wght-normal.woff2", import.meta.url)));
  // Все тексты словарей попадают в подключённые диапазоны (иначе браузер возьмёт системный шрифт)
  for (const [code, dict] of Object.entries(dictionaries)) {
    const missing = [...new Set(JSON.stringify(dict))].filter((ch) => ch.codePointAt(0) > 0x7f && !covered(ch.codePointAt(0)) && !/\p{Extended_Pictographic}|\uFE0F/u.test(ch));
    assert.deepEqual(missing, [], `${code}: символы вне шрифта`);
  }
});

test("preload шрифта: kk — cyrillic и cyrillic-ext, ru — cyrillic", async () => {
  const { fontPreload } = await import("../build/html-template.js");
  const files = ["assets/golos-text-cyrillic-wght-normal-A1.woff2", "assets/golos-text-cyrillic-ext-wght-normal-B2.woff2", "assets/golos-text-latin-wght-normal-C3.woff2"];
  const kk = fontPreload("kk", files);
  assert.ok(kk.includes("cyrillic-wght-normal-A1") && kk.includes("cyrillic-ext-wght-normal-B2") && !kk.includes("latin"));
  const ru = fontPreload("ru", files);
  assert.ok(ru.includes("cyrillic-wght-normal-A1") && !ru.includes("cyrillic-ext"));
});

/* ───── аналитика ───── */
test("аналитика: принимаются только валидные ID", () => {
  assert.deepEqual(activeProviders({}), []);
  assert.deepEqual(activeProviders({ yandexMetrika: "12345678", ga4: "G-ABCD1234", metaPixel: "1234567890" }), ["yandexMetrika", "ga4", "metaPixel"]);
  assert.deepEqual(activeProviders({ yandexMetrika: "1);alert(1", ga4: "G-<x>", metaPixel: "abc" }), []);
});

/* ───── серверная функция ───── */
const ENV = { TELEGRAM_BOT_TOKEN: "TOKEN", TELEGRAM_CHAT_ID: "42" };
const good = { name: "Айгерим", phone: "+7 (701) 123-45-67", services: ["exam", "crowns"], notes: "hi", locale: "kk", consent: true, pageUrl: "https://example.com/kk/" };
const nb = (t) => t.replace(/\s/g, " ");
/** @param {any} body @param {{origin?: string, type?: string, method?: string, ip?: string, raw?: string}} [opts] */
const req = (body, { origin = "https://example.com", type = "application/json", method = "POST", ip = "1.1.1.1", raw } = {}) =>
  new Request("https://example.com/api/lead", {
    method,
    headers: { "Content-Type": type, ...(origin ? { Origin: origin } : {}), "CF-Connecting-IP": ip },
    body: method === "POST" ? (raw ?? JSON.stringify(body)) : undefined,
  });
const okFetch = (log = []) => async (url, init) => {
  log.push({ url, body: JSON.parse(init.body) });
  return new Response(JSON.stringify({ ok: true }), { status: 200 });
};
const body = async (res) => res.json();

test("API: успех, токен остаётся на сервере, услуга на языке владельца", async () => {
  const log = [];
  const res = await handleLead(req(good), ENV, { fetchImpl: okFetch(log), now: 1 });
  assert.equal(res.status, 200);
  const answer = await body(res);
  assert.deepEqual(answer, { ok: true });
  assert.ok(!JSON.stringify(answer).includes("TOKEN"));
  assert.ok(log[0].url.includes("/botTOKEN/sendMessage"));
  assert.equal(log[0].body.chat_id, "42");
  const sent = nb(log[0].body.text);
  assert.ok(sent.includes("Осмотр и чистка — от 15 000 ₸"));
  assert.ok(sent.includes("Коронки — от 120 000 ₸"));
  assert.ok(sent.includes("от 135 000 ₸"));
});

test("API: несколько услуг проверяются на сервере; старый формат service принимается", async () => {
  const f = { fetchImpl: okFetch(), now: 7 };
  const bad = async (services, ip) => (await handleLead(req({ ...good, services }, { ip }), ENV, f)).status;
  assert.equal(await bad(["exam", "hack"], "5.5.5.1"), 400);
  assert.equal(await bad("exam", "5.5.5.2"), 400);
  assert.equal(await bad(["exam", "exam"], "5.5.5.3"), 400);
  assert.equal(await bad(Array(50).fill("exam"), "5.5.5.4"), 400);
  assert.equal(await bad([], "5.5.5.5"), 200);
  const log = [];
  const { services, ...legacy } = good;
  const res = await handleLead(req({ ...legacy, service: "whitening" }, { ip: "5.5.5.6" }), ENV, { fetchImpl: okFetch(log), now: 7 });
  assert.equal(res.status, 200);
  assert.ok(nb(log[0].body.text).includes("Отбеливание зубов — от 60 000 ₸"));
});

test("API: отказы (метод, origin, тип, JSON, размер, валидация)", async () => {
  const f = { fetchImpl: okFetch(), now: 2 };
  assert.equal((await handleLead(req(null, { method: "GET" }), ENV, f)).status, 405);
  assert.equal((await handleLead(req(good, { origin: "https://evil.example" }), ENV, f)).status, 403);
  assert.equal((await handleLead(req(good, { origin: "" }), ENV, f)).status, 403);
  assert.equal((await handleLead(req(good, { type: "text/plain" }), ENV, f)).status, 415);
  assert.equal((await handleLead(req(null, { raw: "{oops" }), ENV, f)).status, 400);
  assert.equal((await handleLead(req(null, { raw: JSON.stringify({ ...good, notes: "x".repeat(9000) }) }), ENV, f)).status, 413);
  const bad = await handleLead(req({ ...good, phone: "1" }), ENV, f);
  assert.equal(bad.status, 400);
  assert.equal((await body(bad)).errors.phone, "phone");
  // Без явного согласия (или с «почти true») заявка не принимается
  for (const consent of [undefined, false, "true", 1]) {
    const res = await handleLead(req({ ...good, consent }, { ip: `4.4.4.${String(consent)}` }), ENV, f);
    assert.equal(res.status, 400);
    assert.equal((await body(res)).errors.consent, "consent");
  }
});

test("API: honeypot отвечает ok без отправки", async () => {
  const log = [];
  const res = await handleLead(req({ ...good, website: "http://spam" }), ENV, { fetchImpl: okFetch(log), now: 3 });
  assert.equal(res.status, 200);
  assert.equal(log.length, 0);
});

test("API: лимит запросов с одного IP", async () => {
  const f = { fetchImpl: okFetch(), now: 4 };
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await handleLead(req(good, { ip: "9.9.9.9" }), ENV, f)).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
  assert.equal((await handleLead(req(good, { ip: "8.8.8.8" }), ENV, f)).status, 200);
});

test("API: ошибки Telegram и отсутствие секретов", async () => {
  const fail = async () => new Response("{}", { status: 400 });
  assert.equal((await handleLead(req(good, { ip: "7.7.7.1" }), ENV, { fetchImpl: fail, now: 5 })).status, 502);
  const boom = async () => { throw new Error("net"); };
  assert.equal((await handleLead(req(good, { ip: "7.7.7.2" }), ENV, { fetchImpl: boom, now: 5 })).status, 502);
  assert.equal((await handleLead(req(good, { ip: "7.7.7.3" }), {}, { fetchImpl: okFetch(), now: 5 })).status, 500);
});

test("API: привязка RATE_LIMITER имеет приоритет", async () => {
  const env = { ...ENV, RATE_LIMITER: { limit: async () => ({ success: false }) } };
  assert.equal((await handleLead(req(good, { ip: "6.6.6.6" }), env, { fetchImpl: okFetch(), now: 6 })).status, 429);
});
