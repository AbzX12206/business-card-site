/**
 * Картинки для соцсетей и мессенджеров (og:image), по одной на язык: public/assets/og-<язык>.png, 1200×630.
 * Тексты берутся из словарей (meta.ogTitle, hero.title, meta.ogDescription), цвета и шрифт — сайта.
 * Запуск после смены названия, города или текстов: `npm run og` (нужен Playwright с Chromium;
 * PW_EXECUTABLE_PATH — путь к браузеру, если версия Playwright с ним не совпадает).
 */
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { SITE } from "../src/site.config.js";
import { createTranslator } from "../src/i18n/index.js";
import { escapeHtml } from "../src/lead.js";

const root = fileURLToPath(new URL("..", import.meta.url));
// Шрифт встраивается data-URI: страница из setContent не может читать file://.
const font = (file) =>
  `data:font/woff2;base64,${readFileSync(`${root}node_modules/@fontsource-variable/golos-text/files/${file}`).toString("base64")}`;
const FONTS = ["cyrillic", "cyrillic-ext", "latin", "latin-ext"]
  .map((s) => `@font-face{font-family:Golos;font-weight:400 900;src:url(${font(`golos-text-${s}-wght-normal.woff2`)}) format("woff2-variations")}`)
  .join("\n");

function card(locale) {
  const { tr, site } = createTranslator(locale);
  const esc = escapeHtml;
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><style>
${FONTS}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#F6F3EC;color:#14231F;font-family:Golos,sans-serif;padding:72px 80px;display:flex;flex-direction:column}
.brand{font-size:34px;font-weight:700;letter-spacing:-.01em}.brand span{font-weight:400;color:#52605B}
.rule{border-top:4px double #14231F;margin:28px 0 40px}
h1{font-size:78px;line-height:1.04;font-weight:800;letter-spacing:-.02em;max-width:980px;text-wrap:balance}
.sub{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;gap:40px;font-size:28px;color:#52605B}
.sub b{color:#14231F;font-weight:700}
.tag{background:#A63F25;color:#fff;font-size:24px;font-weight:700;padding:12px 20px;border-radius:2px;white-space:nowrap}
.demo{position:absolute;top:28px;right:32px;font-size:20px;font-weight:700;color:#52605B;border:2px solid #C9C3B6;padding:6px 12px}
</style></head><body>
${SITE.demo ? `<p class="demo">ДЕМО</p>` : ""}
<p class="brand">${esc(site.brand.main)} <span>${esc(site.brand.sub)}</span></p>
<div class="rule"></div>
<h1>${esc(tr("hero.title"))}</h1>
<div class="sub"><p><b>${esc(site.address.city)}</b> · ${esc(site.address.street)}<br>${esc(site.phone.display)}</p><p class="tag">${esc(tr("hero.cta"))}</p></div>
</body></html>`;
}

mkdirSync(`${root}public/assets`, { recursive: true });
const browser = await chromium.launch(process.env.PW_EXECUTABLE_PATH ? { executablePath: process.env.PW_EXECUTABLE_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const locale of SITE.locales) {
  await page.setContent(card(locale), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const golos = await page.evaluate(() => [...document.fonts].some((f) => f.family === "Golos" && f.status === "loaded"));
  if (!golos) throw new Error("Golos Text не загрузился: картинка вышла бы системным шрифтом");
  const file = `${root}public/assets/og-${locale}.png`;
  await page.screenshot({ path: file, type: "png" });
  console.log(`og: ${file.replace(root, "")}`);
}
await browser.close();
