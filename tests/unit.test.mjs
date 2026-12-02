import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { SITE } from "../src/site.config.js";
import { dictionaries, createTranslator } from "../src/i18n/index.js";
import { buildTelegramText, escapeHtml, formatPhone, getPhoneDigits, isValidPhone, isValidServiceList, validateLead } from "../src/lead.js";
import { computeEstimate, formatEstimate, formatMoney, normalizeServiceIds, parseServicesParam } from "../src/estimate.js";
import { buildOwnerMessage } from "../src/owner-message.js";
import { buildHoursRows, describeStatus, getOpenStatus } from "../src/hours.js";
import { activeProviders } from "../src/analytics.js";
import { renderTemplate } from "../build/render-template.js";
import { renderRobots, renderRootPage, renderSitemap } from "../build/site-pages.js";
import { htmlInputs, localeFromPath } from "../build/html-template.js";
import { createContext, estimateAnnouncement, renderEstimateSheet, plural } from "../src/blocks.js";
import { pictureHtml, photoWidths } from "../src/photos.js";
import { existsSync } from "node:fs";
import { handleLead } from "../functions/api/lead.js";

const template = readFileSync(new URL("../src/template.html", import.meta.url), "utf8");

/* ───── телефон ───── */
test("US: маска и нормализация", () => {
  assert.equal(formatPhone("5551234567", "US"), "+1 (555) 123-4567");
  assert.equal(formatPhone("+1 555 123 4567", "US"), "+1 (555) 123-4567");
  assert.equal(formatPhone("15551234567", "US"), "+1 (555) 123-4567");
  assert.equal(formatPhone("555", "US"), "+1 (555");
  assert.equal(formatPhone("", "US"), "");
  assert.equal(getPhoneDigits("+1 (555) 123-4567 99", "US"), "5551234567");
});

test("US: валидность", () => {
  assert.ok(isValidPhone("+1 (555) 123-4567", "US"));
  assert.ok(!isValidPhone("+1 (055) 123-4567", "US")); // код зоны не начинается с 0/1
  assert.ok(!isValidPhone("555123", "US"));
  assert.ok(!isValidPhone("", "US"));
});

test("KZ: маска, 8 и +7 равнозначны", () => {
  assert.equal(formatPhone("87001234567", "KZ"), "+7 (700) 123-45-67");
  assert.equal(formatPhone("+77001234567", "KZ"), "+7 (700) 123-45-67");
  assert.equal(formatPhone("7001234567", "KZ"), "+7 (700) 123-45-67");
  assert.ok(isValidPhone("+7 (700) 123-45-67", "KZ"));
  assert.ok(!isValidPhone("+7 (700) 123-45", "KZ"));
});

test("validateLead: коды ошибок", () => {
  const ok = { name: "Anna", phone: "+1 (555) 123-4567", services: ["exam", "crowns"], notes: "" };
  const opts = { country: "US", serviceIds: SITE.services.map((s) => s.id) };
  assert.deepEqual(validateLead(ok, opts), {});
  assert.deepEqual(validateLead({ ...ok, services: [] }, opts), {}); // «пока не знаю»
  assert.equal(validateLead({ ...ok, name: "A" }, opts).name, "name");
  assert.equal(validateLead({ ...ok, name: "x".repeat(81) }, opts).name, "name");
  assert.equal(validateLead({ ...ok, phone: "123" }, opts).phone, "phone");
  assert.equal(validateLead({ ...ok, services: ["hack"] }, opts).services, "services");
  assert.equal(validateLead({ ...ok, notes: "x".repeat(801) }, opts).notes, "notes");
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
    { name: "<b>Eve</b>", phone: "+1 (555) 123-4567", notes: "a & b <script>", locale: "ru" },
    { siteName: "S&S", estimate: { lines: [{ title: "<i>Crowns</i>", price: "$899" }], total: "$899" }, pageUrl: "javascript:alert(1)", timezone: "America/Chicago" },
  );
  assert.ok(!text.includes("<script>") && !text.includes("<b>Eve") && !text.includes("<i>Crowns"));
  assert.ok(text.includes("&lt;b&gt;Eve"));
  assert.ok(!text.includes("javascript:"));
  assert.ok(buildTelegramText({ name: "x", phone: "y", notes: "z".repeat(9000) }, { siteName: "s" }).length <= 4096);
  assert.equal(escapeHtml("<&>"), "&lt;&amp;&gt;");
});

/* ───── смета ───── */
test("смета: порядок прайса, без повторов и неизвестных, итог", () => {
  assert.deepEqual(normalizeServiceIds(["crowns", "exam", "crowns", "nope", 5], SITE.services), ["exam", "crowns"]);
  assert.deepEqual(normalizeServiceIds("exam", SITE.services), []);
  const { items, total } = computeEstimate(["crowns", "exam"], SITE.services, dictionaries.en.services.items);
  assert.deepEqual(items.map((i) => i.id), ["exam", "crowns"]);
  assert.equal(items[0].title, "Exam & Cleaning");
  assert.equal(total, 99 + 899);
  assert.deepEqual(computeEstimate([], SITE.services), { items: [], total: 0 });
});

test("смета: формат денег по языку и параметр ?services=", () => {
  assert.equal(formatMoney(2490, "en", "USD"), "$2,490");
  assert.match(formatMoney(2490, "ru", "USD"), /2\s490\s\$/);
  const est = formatEstimate(["exam", "crowns"], { services: SITE.services, titles: dictionaries.en.services.items, locale: "en", currency: "USD" });
  assert.deepEqual(est, { lines: [{ title: "Exam & Cleaning", price: "$99" }, { title: "Crowns", price: "$899" }], total: "$998" });
  assert.equal(formatEstimate([], { services: SITE.services, titles: {}, locale: "en", currency: "USD" }), null);
  assert.deepEqual(parseServicesParam("crowns, exam,bogus", SITE.services), ["exam", "crowns"]);
  assert.deepEqual(parseServicesParam(null, SITE.services), []);
});

test("сообщение владельцу: все услуги с ценой «от» и итог на языке владельца", () => {
  const text = buildOwnerMessage({ name: "Anna", phone: "+1 (555) 123-4567", services: ["exam", "whitening"], locale: "ru" }, SITE, { now: new Date(0) });
  assert.match(text, /Exam &amp; Cleaning — from \$99/);
  assert.match(text, /Teeth Whitening — from \$249/);
  assert.match(text, /Total:<\/b> from \$348/);
  const ru = buildOwnerMessage({ name: "Anna", phone: "1", services: ["exam"] }, { ...SITE, ownerLocale: "ru" }, { now: new Date(0) });
  assert.match(ru, /Смета \(предварительная\)/);
  assert.match(buildOwnerMessage({ name: "A", phone: "1", services: [] }, SITE), /not chosen yet/);
});

test("ошибка телефона называет пример номера настроенной страны", () => {
  assert.match(createTranslator("ru").tr("form.errorPhone"), /\+1 \(555\) 000-0000/);
  const kz = { ...SITE, phone: { ...SITE.phone, country: "KZ" } };
  assert.match(createTranslator("ru", kz).tr("form.errorPhone"), /\+7 \(700\) 000-00-00/);
  assert.ok(!/US/.test(createTranslator("en", kz).tr("form.errorPhone")));
});

/* ───── часы работы (Austin, зима: UTC-6) ───── */
const status = (iso) => getOpenStatus(SITE.hours, new Date(iso), SITE.timezone);
const text = (iso, locale = "en") => describeStatus(status(iso), dictionaries[locale], locale);

test("статус: граница открытия и закрытия", () => {
  assert.equal(status("2026-11-23T13:59:00Z").open, false); // пн 07:59
  assert.equal(status("2026-11-23T14:00:00Z").open, true); // пн 08:00
  assert.equal(status("2026-11-24T00:59:00Z").open, true); // пн 18:59
  assert.equal(status("2026-11-24T01:00:00Z").open, false); // пн 19:00
});

test("статус: тексты «сегодня / завтра / в понедельник»", () => {
  assert.match(text("2026-11-23T13:00:00Z"), /opens today at 8:00 AM/);
  assert.match(text("2026-11-27T22:00:00Z"), /opens tomorrow at 9:00 AM/); // пт 16:00 → сб
  assert.match(text("2026-11-28T19:00:00Z"), /opens Monday at 8:00 AM/); // сб 13:00 → пн
  assert.match(text("2026-11-23T15:00:00Z"), /Open now · until 7:00 PM/);
  assert.match(text("2026-11-23T15:00:00Z", "ru"), /Открыто · до 19:00/);
});

test("часовой пояс: тот же момент, разные дни", () => {
  const instant = new Date("2026-11-23T03:00:00Z"); // пн 03:00 UTC = вс 21:00 в Остине
  assert.equal(getOpenStatus(SITE.hours, instant, "America/Chicago").open, false);
  assert.equal(getOpenStatus([{ days: [1], open: "01:00", close: "05:00" }], instant, "UTC").open, true);
});

test("строки часов склеивают одинаковые дни", () => {
  const rows = buildHoursRows(SITE.hours, dictionaries.en, "en");
  assert.deepEqual(rows[0], { label: "Mon–Thu", text: "8:00 AM – 7:00 PM" });
  assert.equal(rows.at(-1).label, "Sun");
  assert.equal(rows.at(-1).text, "Closed");
});

/* ───── i18n ───── */
function shape(node, path = "") {
  if (Array.isArray(node)) return [`${path}[${node.length}]`, ...node.flatMap((n, i) => shape(n, `${path}[${i}]`))];
  if (node && typeof node === "object") return Object.keys(node).sort().flatMap((k) => shape(node[k], `${path}.${k}`));
  return [path];
}

test("все словари имеют одинаковую структуру", () => {
  const base = shape(dictionaries.en);
  for (const [code, dict] of Object.entries(dictionaries)) assert.deepEqual(shape(dict), base, `словарь ${code}`);
});

test("SITE.locales ⊆ словари, услуги есть в каждом словаре", () => {
  for (const code of SITE.locales) assert.ok(dictionaries[code], `нет словаря ${code}`);
  for (const code of Object.keys(dictionaries)) for (const s of SITE.services) assert.ok(dictionaries[code].services.items[s.id], `${code}: ${s.id}`);
});

test("переводчик: подстановки и ошибка на неизвестный ключ", () => {
  const { tr } = createTranslator("ru");
  assert.match(tr("meta.title"), /Harbor Dental Studio/);
  assert.match(tr("form.success", { firstName: "Анна" }), /Анна/);
  assert.throws(() => tr("no.such.key"));
});

/* ───── шаблон ───── */
for (const locale of ["en", "ru"]) {
  test(`шаблон (${locale}): нет неподставленных токенов, есть ключевые разделы`, () => {
    const html = renderTemplate(template, { locale });
    assert.ok(!/\{\{|\}\}/.test(html));
    assert.ok(html.includes(`<html lang="${locale}"`));
    assert.equal((html.match(/name="estimate"/g) || []).length, SITE.services.length);
    assert.equal((html.match(/name="service"/g) || []).length, SITE.services.length);
    assert.equal((html.match(/class="faq-trigger"/g) || []).length, 5);
    for (const id of ["top", "estimate", "visit", "commitments", "faq", "contact"]) assert.ok(html.includes(`id="${id}"`), id);
    assert.ok(html.includes("tel:+15550100199"));
    assert.ok(html.includes("application/ld+json"));
    assert.ok(!html.includes("example.com/assets/hero.svg") && !html.includes(".svg\" width"));
  });
}

test("языковые адреса: canonical, hreflang и x-default", () => {
  const ru = renderTemplate(template, { locale: "ru" });
  assert.ok(ru.includes('<link rel="canonical" href="https://example.com/ru/"'));
  assert.ok(ru.includes('hreflang="en" href="https://example.com/en/"'));
  assert.ok(ru.includes('hreflang="x-default" href="https://example.com/"'));
  assert.ok(ru.includes('<meta property="og:locale" content="ru_RU"'));
  assert.match(ru, /<a class="lang-btn" href="\/ru\/"[^>]*aria-current="page"/);
  assert.match(ru, /<a class="lang-btn" href="\/en\/"(?![^>]*aria-current)/);
});

test("сборка: точка входа на каждый язык, язык по пути", () => {
  for (const code of SITE.locales) assert.ok(existsSync(new URL(`../${code}/index.html`, import.meta.url)), `нет ${code}/index.html`);
  assert.deepEqual(Object.keys(htmlInputs("/r")), ["index", ...SITE.locales]);
  assert.equal(localeFromPath("/ru/index.html"), "ru");
  assert.equal(localeFromPath("/en/"), "en");
  assert.equal(localeFromPath("/index.html"), null);
  assert.equal(localeFromPath("/de/index.html"), null);
});

test("корень «/», robots.txt и sitemap.xml", () => {
  const root = renderRootPage(SITE);
  assert.ok(root.includes('href="/ru/"') && root.includes('href="/en/"'));
  assert.ok(root.includes('hreflang="x-default"'));
  assert.ok(root.includes("location.replace"));
  assert.match(renderRobots(SITE), /Sitemap: https:\/\/example\.com\/sitemap\.xml/);
  const map = renderSitemap(SITE, "2026-12-02");
  assert.equal((map.match(/<loc>/g) || []).length, SITE.locales.length);
  assert.ok(map.includes("<loc>https://example.com/ru/</loc>"));
});

test("лист сметы и объявление для скринридера", () => {
  const ctx = createContext("en");
  const sheet = renderEstimateSheet(ctx, ["exam", "crowns"]);
  assert.match(sheet, /Exam &amp; Cleaning/);
  assert.match(sheet, /from \$998/);
  assert.match(renderEstimateSheet(ctx, []), /class="sheet-empty">/);
  assert.equal(estimateAnnouncement(ctx, ["exam", "crowns"]), "2 treatments, total from $998");
  assert.equal(estimateAnnouncement(ctx, ["exam"]), "1 treatment, total from $99");
  assert.equal(estimateAnnouncement(ctx, []), "No treatments selected");
  const ru = createContext("ru");
  assert.equal(plural(ru.dict.estimate.count, 2, "ru"), "2 процедуры");
  assert.equal(plural(ru.dict.estimate.count, 5, "ru"), "5 процедур");
  assert.match(estimateAnnouncement(ru, ["exam"]), /^1 процедура, итого от 99/);
});

test("JSON-LD валиден", () => {
  const html = renderTemplate(template, { locale: "en" });
  const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const data = JSON.parse(raw);
  assert.equal(data["@type"], SITE.schemaType);
  assert.equal(data.url, "https://example.com/en/");
  assert.equal(data.openingHoursSpecification.length, SITE.hours.length);
});

test("пустые разделы скрыты: отзывов и врачей нет, фото нет — образец сметы", () => {
  const html = renderTemplate(template, { locale: "en" });
  assert.ok(!html.includes('id="reviews"'));
  assert.ok(!html.includes('id="team"'));
  assert.ok(!html.includes('href="#team"'));
  assert.ok(html.includes('class="specimen"'));
  assert.ok(!html.includes("<picture>"));
});

test("отзывы: только со ссылкой на источник, экранируются", () => {
  const evil = { name: "<img src=x onerror=alert(1)>", rating: 5, text: { en: "Great <b>team</b>", ru: "Отлично" }, source: "Google", url: "https://g.co/r/1" };
  const site = { ...SITE, reviews: [evil, { name: "No link", text: { en: "x" } }, { name: "Bad", text: { en: "y" }, url: "javascript:alert(1)" }] };
  const html = renderTemplate(template, { locale: "en", site });
  assert.ok(html.includes('id="reviews"'));
  assert.ok(!html.includes("<img src=x") && !html.includes("<b>team</b>"));
  assert.ok(!html.includes('href="javascript:') && !html.includes("No link"));
  assert.ok(html.includes('href="https://g.co/r/1"'));
  assert.ok(renderTemplate(template, { locale: "ru", site }).includes("Отлично"));
  assert.ok(!renderTemplate(template, { locale: "en", site: { ...SITE, reviews: [site.reviews[1]] } }).includes('id="reviews"'));
});

test("врачи и фото: <picture> с AVIF/WebP, размерами и пунктом меню", () => {
  const photo = { name: "jane-roe", width: 1000, height: 1250 };
  const site = {
    ...SITE,
    photos: { hero: { name: "hero", width: 1600, height: 2000 }, visit: [] },
    team: [{ name: "Dr. Jane <Roe>", photo, role: { en: "Dentist", ru: "Стоматолог" }, qualifications: { en: "DDS" }, note: { en: "I explain before I treat." } }],
  };
  const html = renderTemplate(template, { locale: "ru", site });
  assert.ok(html.includes('id="team"') && html.includes('href="#team"'));
  assert.ok(html.includes("Dr. Jane &lt;Roe&gt;") && html.includes("Стоматолог") && html.includes("DDS"));
  assert.ok(html.includes('type="image/avif"') && html.includes("/photos/jane-roe-800.webp 800w"));
  assert.ok(!html.includes("jane-roe-1200"));
  assert.match(html, /hero-1600\.avif 1600w[\s\S]*fetchpriority="high"/);
  assert.ok(!html.includes('class="specimen"'));
  assert.deepEqual(photoWidths({ name: "s", width: 300, height: 300 }), [480]);
  assert.equal(pictureHtml({ name: "../x", width: 1, height: 1 }, { alt: "", sizes: "" }), "");
});

test("ссылка на карту: свой URL (2GIS) имеет приоритет, небезопасный игнорируется", () => {
  const two = renderTemplate(template, { locale: "en", site: { ...SITE, mapLinkUrl: "https://2gis.kz/aktau/firm/123" } });
  assert.ok(two.includes('href="https://2gis.kz/aktau/firm/123"'));
  const bad = renderTemplate(template, { locale: "en", site: { ...SITE, mapLinkUrl: "javascript:alert(1)" } });
  assert.ok(bad.includes("google.com/maps"));
});

test("неизвестный токен ломает сборку", () => {
  assert.throws(() => renderTemplate("{{t nope.key}}", { locale: "en" }));
  assert.throws(() => renderTemplate("{{v nope}}", { locale: "en" }));
  assert.throws(() => renderTemplate("{{block nope}}", { locale: "en" }));
});

/* ───── аналитика ───── */
test("аналитика: принимаются только валидные ID", () => {
  assert.deepEqual(activeProviders({}), []);
  assert.deepEqual(activeProviders({ yandexMetrika: "12345678", ga4: "G-ABCD1234", metaPixel: "1234567890" }), ["yandexMetrika", "ga4", "metaPixel"]);
  assert.deepEqual(activeProviders({ yandexMetrika: "1);alert(1", ga4: "G-<x>", metaPixel: "abc" }), []);
});

/* ───── серверная функция ───── */
const ENV = { TELEGRAM_BOT_TOKEN: "TOKEN", TELEGRAM_CHAT_ID: "42" };
const good = { name: "Anna", phone: "+1 (555) 123-4567", services: ["exam", "crowns"], notes: "hi", locale: "ru", pageUrl: "https://example.com/" };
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
  assert.ok(log[0].body.text.includes("Exam &amp; Cleaning — from $99"));
  assert.ok(log[0].body.text.includes("Crowns — from $899"));
  assert.ok(log[0].body.text.includes("from $998"));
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
  assert.ok(log[0].body.text.includes("Teeth Whitening — from $249"));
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
