/**
 * Vite-плагин: многоязычная сборка.
 *   /<язык>/index.html  ← src/template.html, отрендеренный на этом языке (для каждого из SITE.locales);
 *   /index.html         ← корневая страница выбора языка (x-default);
 *   /robots.txt, /sitemap.xml.
 * Файлы index.html в корне и в папках языков — заглушки-точки входа: их содержимое заменяется здесь.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderTemplate } from "./render-template.js";
import { renderRobots, renderRootPage, renderSitemap } from "./site-pages.js";
import { SITE } from "../src/site.config.js";

const TEMPLATE = fileURLToPath(new URL("../src/template.html", import.meta.url));

/** Язык страницы по пути точки входа: "/ru/index.html" → "ru", "/index.html" → null. */
export function localeFromPath(path, locales = SITE.locales) {
  const match = /^\/([a-z]{2,3})\/(?:index\.html)?$/.exec(path);
  return match && locales.includes(match[1]) ? match[1] : null;
}

/** Точки входа Rollup: корень и по одной на язык. */
export function htmlInputs(root, locales = SITE.locales) {
  return Object.fromEntries([["index", `${root}/index.html`], ...locales.map((code) => [code, `${root}/${code}/index.html`])]);
}

/** Шрифт заголовка первого экрана для языка: preload убирает сдвиг вёрстки при подмене шрифта. */
const HEADING_FONT_SUBSET = { en: "latin", ru: "cyrillic", kk: "cyrillic" };

/** <link rel="preload"> для файла Literata нужного подмножества из собранного бандла. */
export function fontPreload(locale, fileNames) {
  const subset = HEADING_FONT_SUBSET[locale] ?? "latin";
  const file = fileNames.find((f) => new RegExp(`literata-${subset}-wght-normal-[\\w-]+\\.woff2$`).test(f));
  return file ? `<link rel="preload" href="/${file}" as="font" type="font/woff2" crossorigin />` : "";
}

/** @returns {import("vite").Plugin[]} */
export default function htmlTemplate() {
  return [templatePlugin(), preloadPlugin()];
}

/** После сборки: preload шрифта заголовка (имя файла с хешем известно только здесь). */
function preloadPlugin() {
  return {
    name: "html-template:preload",
    transformIndexHtml: {
      order: /** @type {const} */ ("post"),
      handler(html, ctx) {
        const locale = localeFromPath(ctx.path);
        if (!locale || !ctx.bundle) return html;
        const link = fontPreload(locale, Object.keys(ctx.bundle));
        return link ? html.replace("</title>", `</title>\n    ${link}`) : html;
      },
    },
  };
}

/** @returns {import("vite").Plugin} */
function templatePlugin() {
  return {
    name: "html-template",
    transformIndexHtml: {
      order: /** @type {const} */ ("pre"),
      handler(_html, ctx) {
        const locale = localeFromPath(ctx.path);
        if (locale) return renderTemplate(readFileSync(TEMPLATE, "utf8"), { locale });
        if (ctx.path === "/" || ctx.path === "/index.html") return renderRootPage(SITE);
        throw new Error(`Неизвестная HTML-страница ${ctx.path}: язык не из SITE.locales`);
      },
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "robots.txt", source: renderRobots(SITE) });
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: renderSitemap(SITE) });
    },
    handleHotUpdate({ file, server }) {
      if (/site\.config\.js$|[\\/]i18n[\\/]|blocks\.js$|hours\.js$|estimate\.js$|photos\.js$|template\.html$/.test(file)) server.ws.send({ type: "full-reload" });
    },
  };
}
