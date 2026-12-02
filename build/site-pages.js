/**
 * Страницы и файлы вокруг основного шаблона (чистые функции, работают в Node и в тестах):
 *   • корневая страница «/»: выбирает язык (сохранённый → язык браузера → по умолчанию) и
 *     переходит на /<язык>/; без JS показывает ссылки. Это x-default для hreflang;
 *   • robots.txt и sitemap.xml с альтернативными языковыми адресами.
 */
import { createContext, localeUrl } from "../src/blocks.js";
import { escapeHtml } from "../src/lead.js";

const attr = (s) => escapeHtml(s).replace(/"/g, "&quot;");

/** Ключ localStorage, в котором src/main.js запоминает выбранный язык. */
export const LANG_KEY = "lang";

export function renderRootPage(site) {
  const contexts = site.locales.map((code) => createContext(code, site));
  const def = createContext(site.defaultLocale, site);
  const alternates = [
    ...site.locales.map((code) => `<link rel="alternate" hreflang="${attr(code)}" href="${attr(localeUrl(site, code))}" />`),
    `<link rel="alternate" hreflang="x-default" href="${attr(`${site.url}/`)}" />`,
  ].join("\n    ");
  const links = contexts
    .map((c) => `<li><a href="/${attr(c.locale)}/" hreflang="${attr(c.locale)}" lang="${attr(c.locale)}">${escapeHtml(c.dict.langNames?.[c.locale] ?? c.locale)}</a></li>`)
    .join("\n          ");
  // Скрипт выбора языка встроен в страницу: переход происходит до загрузки чего-либо ещё.
  const redirect = `(function () {
  var locales = ${JSON.stringify(site.locales)}, pick = null, saved = null;
  try { saved = localStorage.getItem(${JSON.stringify(LANG_KEY)}); } catch (e) {}
  if (saved && locales.indexOf(saved) > -1) pick = saved;
  var langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
  for (var i = 0; !pick && i < langs.length; i++) {
    var base = String(langs[i] || "").toLowerCase().split("-")[0];
    if (locales.indexOf(base) > -1) pick = base;
  }
  location.replace("/" + (pick || ${JSON.stringify(site.defaultLocale)}) + "/" + location.search + location.hash);
})();`;
  return `<!doctype html>
<html lang="${attr(def.locale)}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(def.tr("meta.title"))}</title>
    <meta name="description" content="${attr(def.tr("meta.description"))}" />
    <link rel="canonical" href="${attr(`${site.url}/`)}" />
    ${alternates}
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <meta name="theme-color" content="#F6F3EC" />
    <script>${redirect}</script>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f3ec; color: #14231f; font: 1.125rem/1.6 Georgia, serif; }
      ul { list-style: none; margin: 0; padding: 0; display: flex; gap: 1.5rem; }
      a { color: #a63f25; display: inline-block; padding: 0.75rem 0.25rem; }
    </style>
  </head>
  <body>
    <main>
      <h1 style="font-size: 1.25rem; font-weight: 600">${escapeHtml(site.name)}</h1>
      <ul>
          ${links}
      </ul>
    </main>
  </body>
</html>
`;
}

export function renderRobots(site) {
  return `User-agent: *\nAllow: /\n\nSitemap: ${site.url}/sitemap.xml\n`;
}

export function renderSitemap(site, lastmod = new Date().toISOString().slice(0, 10)) {
  const alternates = [
    ...site.locales.map((code) => `    <xhtml:link rel="alternate" hreflang="${attr(code)}" href="${attr(localeUrl(site, code))}"/>`),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${attr(`${site.url}/`)}"/>`,
  ].join("\n");
  const urls = site.locales
    .map((code) => `  <url>\n    <loc>${escapeHtml(localeUrl(site, code))}</loc>\n    <lastmod>${lastmod}</lastmod>\n${alternates}\n  </url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>
`;
}
