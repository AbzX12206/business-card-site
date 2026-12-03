/**
 * Повторяющиеся блоки страницы как чистые функции «данные → HTML-строка».
 * Один код работает дважды:
 *   • при сборке (build/render-template.js) рисует страницу на каждом языке;
 *   • в браузере (src/main.js) перерисовывает лист сметы при выборе процедур.
 * Весь динамический текст экранируется.
 */
import { SITE } from "./site.config.js";
import { createTranslator, interpolate, globalVars, pick, resolveSite } from "./i18n/index.js";
import { buildHoursRows } from "./hours.js";
import { escapeHtml, getPhoneRule } from "./lead.js";
import { computeEstimate, formatMoney } from "./estimate.js";
import { isPhoto, pictureHtml } from "./photos.js";
import { hasMapKey, mapPoint, twoGisOpenUrl, twoGisRouteUrl } from "./map2gis.js";

export { formatMoney };

const esc = escapeHtml;
const attr = (value) => escapeHtml(value).replace(/"/g, "&quot;");

export function createContext(locale, rawSite = SITE) {
  const { tr, dict, site, locale: resolved } = createTranslator(locale, rawSite);
  const vars = globalVars(site);
  return { site, locale: resolved, dict, tr, fmt: (text) => interpolate(text, vars) };
}

const safeHttpUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
};

/** Текст из объекта { kk: "…", ru: "…" }: язык страницы → язык по умолчанию → первый попавшийся. */
export const localized = pick;

/** Множественное число по правилам языка: count.one / few / many / other. */
export function plural(forms, n, locale) {
  const rule = new Intl.PluralRules(locale).select(n);
  return String(forms[rule] ?? forms.other).replace("{n}", String(n));
}

const LOCALE_LABELS = { kk: "ҚАЗ", ru: "РУС" };

/** Заголовок секции: метка на полях (номер ставит CSS-счётчик), заголовок и подводка. */
function sectionHead(id, kicker, title, lead = "") {
  return `<header class="sec-head">
  <p class="kicker">${esc(kicker)}</p>
  <div class="sec-head-main">
    <h2 id="${attr(id)}-title" class="sec-title">${esc(title)}</h2>
    ${lead ? `<p class="sec-lead">${esc(lead)}</p>` : ""}
  </div>
</header>`;
}

/** Пункты навигации. «Врачи» появляются, только когда в SITE.team есть люди. */
function navItems({ site, tr }) {
  return [
    ["estimate", "nav.estimate"],
    ["visit", "nav.visit"],
    ...(site.team?.length ? [["team", "nav.team"]] : []),
    ["commitments", "nav.commitments"],
    ["faq", "nav.faq"],
    ["contact", "nav.contact"],
  ].map(([id, key]) => ({ href: `#${id}`, label: tr(key) }));
}

/** Лист сметы: строки выбранных процедур, итог, состояние «пусто». Используется и в браузере. */
export function renderEstimateSheet(ctx, ids = []) {
  const { site, locale, dict, tr } = ctx;
  const { items, total } = computeEstimate(ids, site.services, dict.services.items);
  const money = (n) => formatMoney(n, locale, site.currency);
  const from = (n) => esc(tr("estimate.fromPrice", { price: money(n) }));
  const lines = items
    .map(
      (i) => `<li class="sheet-line"><span class="sheet-item">${esc(i.title)}</span><span class="leader" aria-hidden="true"></span><span class="sheet-price num">${from(i.price)}</span></li>`,
    )
    .join("");
  return `<ol class="sheet-lines" role="list">${lines}</ol>
<p class="sheet-empty"${items.length ? " hidden" : ""}>${esc(tr("estimate.sheetEmpty"))}</p>
<p class="sheet-total"><span>${esc(tr("estimate.total"))}</span><span class="leader" aria-hidden="true"></span><span class="num" data-estimate-total>${items.length ? from(total) : "—"}</span></p>`;
}

/** Текст для скринридера после изменения сметы. */
export function estimateAnnouncement(ctx, ids = []) {
  const { site, locale, dict, tr } = ctx;
  const { items, total } = computeEstimate(ids, site.services, dict.services.items);
  if (!items.length) return tr("estimate.liveEmpty");
  return tr("estimate.live", { count: plural(dict.estimate.count, items.length, locale), total: formatMoney(total, locale, site.currency) });
}

export const BLOCKS = {
  navPrimary(ctx) {
    return navItems(ctx)
      .map((i) => `<a class="nav-link" href="${attr(i.href)}">${esc(i.label)}</a>`)
      .join("");
  },

  navMobile(ctx) {
    return navItems(ctx)
      .map((i) => `<a class="mobile-link" href="${attr(i.href)}">${esc(i.label)}</a>`)
      .join("");
  },

  /** Первый экран справа: реальное фото, а пока его нет, образец сметы из настоящего прайса. */
  heroMedia({ site, locale, dict, tr }) {
    const photo = site.photos?.hero;
    if (isPhoto(photo)) {
      return `<figure class="hero-photo">${pictureHtml(photo, {
        alt: tr("hero.imgAlt"),
        sizes: "(min-width: 1024px) 34vw, 100vw",
        eager: true,
        className: "block h-auto w-full",
      })}</figure>`;
    }
    const sample = site.services.slice(0, 3);
    const from = (n) => esc(tr("estimate.fromPrice", { price: formatMoney(n, locale, site.currency) }));
    const rows = sample
      .map(
        (s) => `<li class="sheet-line"><span class="sheet-item">${esc(dict.services.items[s.id].title)}</span><span class="leader"></span><span class="sheet-price num">${from(s.price)}</span></li>`,
      )
      .join("");
    return `<div class="specimen" aria-hidden="true">
  <p class="sheet-head">${esc(tr("hero.specimenTitle"))}</p>
  <ol class="sheet-lines" role="list">${rows}</ol>
  <p class="sheet-note">${esc(tr("hero.specimenNote"))}</p>
</div>`;
  },

  /** Список процедур со флажками. Без JS это просто прайс. */
  estimateOptions({ site, locale, dict, tr }) {
    // «от 15 000 ₸» / «15 000 ₸ бастап»: слово «от» приглушено, цена — нет
    const [pre, post] = tr("estimate.fromPrice").split("{price}");
    const fromHtml = (price) =>
      `${pre.trim() ? `<span class="est-from">${esc(pre.trim())}</span> ` : ""}${esc(price)}${post.trim() ? ` <span class="est-from">${esc(post.trim())}</span>` : ""}`;
    return site.services
      .map((s) => {
        const item = dict.services.items[s.id];
        return `<li class="est-option">
  <input class="est-check" type="checkbox" id="est-${attr(s.id)}" name="estimate" value="${attr(s.id)}" data-estimate-option aria-describedby="est-${attr(s.id)}-desc" />
  <label class="est-label" for="est-${attr(s.id)}">
    <span class="est-title">${esc(item.title)}</span>
    <span class="est-price num">${fromHtml(formatMoney(s.price, locale, site.currency))}</span>
  </label>
  <p class="est-desc" id="est-${attr(s.id)}-desc">${esc(item.desc)}</p>
</li>`;
      })
      .join("\n");
  },

  estimateSheet(ctx) {
    return renderEstimateSheet(ctx, []);
  },

  estimateNote({ site, tr }) {
    return esc(tr("estimate.note", { currency: site.currency }));
  },

  /** Флажки процедур в форме записи; JS синхронизирует их со сметой. */
  formServices({ site, dict }) {
    return site.services
      .map(
        (s) => `<li><label class="check"><input type="checkbox" name="service" value="${attr(s.id)}" data-estimate-option /><span>${esc(dict.services.items[s.id].title)}</span></label></li>`,
      )
      .join("");
  },

  /** Первый визит: шаги по минутам; фото шага, если есть в SITE.photos.visit. */
  visit({ site, dict, tr }) {
    const photos = site.photos?.visit ?? [];
    return dict.visit.steps
      .map((step, i) => {
        const photo = photos[i];
        const media = isPhoto(photo)
          ? `<div class="visit-photo">${pictureHtml(photo, {
              alt: tr("visit.photoAlt", { step: step.title }),
              sizes: "(min-width: 1024px) 25vw, 100vw",
              className: "block h-auto w-full",
            })}</div>`
          : "";
        return `<li class="visit-step${media ? " has-photo" : ""}">
  <p class="visit-time num">${esc(step.time)}</p>
  <div class="visit-body">
    <h3 class="visit-title">${esc(step.title)}</h3>
    <p class="visit-text">${esc(step.text)}</p>
  </div>
  ${media}
</li>`;
      })
      .join("\n");
  },

  /** Секция «Люди». Пока SITE.team пуст, возвращает пустую строку, и секции на странице нет. */
  team({ site, locale, tr }) {
    const people = (site.team ?? []).filter((p) => p && p.name);
    if (!people.length) return "";
    const cards = people
      .map((p) => {
        const photo = isPhoto(p.photo)
          ? pictureHtml(p.photo, { alt: tr("team.photoAlt", { person: p.name }), sizes: "(min-width: 1024px) 22vw, (min-width: 640px) 45vw, 100vw", className: "block h-auto w-full" })
          : "";
        const role = localized(p.role, locale, site);
        const quals = localized(p.qualifications, locale, site);
        const note = localized(p.note, locale, site);
        return `<li class="person">
  ${photo ? `<div class="person-photo">${photo}</div>` : ""}
  <h3 class="person-name">${esc(p.name)}</h3>
  ${role ? `<p class="person-role">${esc(role)}</p>` : ""}
  ${quals ? `<p class="person-quals">${esc(quals)}</p>` : ""}
  ${note ? `<p class="person-note">${esc(note)}</p>` : ""}
</li>`;
      })
      .join("\n");
    return `<section id="team" class="section reveal" aria-labelledby="team-title">
  <div class="wrap grid-page">
    ${sectionHead("team", tr("team.kicker"), tr("team.title"))}
    <ul class="team-list" role="list">${cards}</ul>
  </div>
</section>`;
  },

  commitments({ dict, fmt }) {
    return dict.commitments.items
      .map((c) => `<div class="commit-row"><dt class="commit-term">${esc(fmt(c.title))}</dt><dd class="commit-text">${esc(fmt(c.text))}</dd></div>`)
      .join("\n");
  },

  faq({ dict, fmt }) {
    return dict.faq.items
      .map((item, i) => {
        const n = i + 1;
        return `<div>
  <h3 class="faq-h"><button type="button" class="faq-trigger" id="faq-q${n}" aria-expanded="false" aria-controls="faq-a${n}">
    <span>${esc(fmt(item.q))}</span>
    <svg class="icon faq-chevron" aria-hidden="true"><use href="#i-plus" /></svg>
  </button></h3>
  <div class="faq-panel" id="faq-a${n}" role="region" aria-labelledby="faq-q${n}" data-open="false">
    <div class="faq-panel-inner"><p>${esc(fmt(item.a))}</p></div>
  </div>
</div>`;
      })
      .join("\n");
  },

  hours({ site, locale, dict }) {
    return buildHoursRows(site.hours, dict, locale)
      .map((row) => `<dt>${esc(row.label)}</dt><dd class="num">${esc(row.text)}</dd>`)
      .join("");
  },

  /** Секция отзывов. Только отзывы с источником-ссылкой; пока их нет, секции на странице нет. */
  reviews({ site, locale, tr }) {
    const list = (site.reviews ?? []).map((r) => ({ ...r, safeUrl: r?.url ? safeHttpUrl(r.url) : "" })).filter((r) => r.name && r.safeUrl);
    if (!list.length) return "";
    const items = list
      .map((r) => {
        const text = localized(r.text, locale, site);
        const rating = Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5 ? r.rating : 0;
        const source = tr("reviews.source", { source: r.source || new URL(r.safeUrl).hostname });
        return `<li><figure class="quote">
  <blockquote class="quote-text"><p>${esc(text)}</p></blockquote>
  <figcaption class="quote-by"><span class="quote-name">${esc(r.name)}</span>${rating ? ` · <span class="num" role="img" aria-label="${rating} / 5">${rating}/5</span>` : ""} · <a href="${attr(r.safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(source)}</a></figcaption>
</figure></li>`;
      })
      .join("\n");
    return `<section id="reviews" class="section reveal" aria-labelledby="reviews-title">
  <div class="wrap grid-page">
    ${sectionHead("reviews", tr("reviews.kicker"), tr("reviews.title"))}
    <ul class="quote-list" role="list">${items}</ul>
  </div>
</section>`;
  },

  /** Тело окна политики конфиденциальности. */
  privacy({ dict, fmt }) {
    const p = dict.privacy;
    return [`<p>${esc(fmt(p.intro))}</p>`, ...p.sections.map((s) => `<h3 class="text-lg">${esc(fmt(s.h))}</h3><p>${esc(fmt(s.p))}</p>`)].join("\n");
  },

  /** Переключатель языка: обычные ссылки на /<язык>/. Пусто, если язык один. */
  langswitch({ site, locale, dict }) {
    if (site.locales.length < 2) return "";
    return site.locales
      .map((code) => {
        const name = dict.langNames?.[code] ?? code;
        const current = code === locale ? ' aria-current="page"' : "";
        return `<a class="lang-btn" href="/${attr(code)}/" hreflang="${attr(code)}" lang="${attr(code)}" data-lang="${attr(code)}"${current} title="${attr(name)}"><span aria-hidden="true">${esc(LOCALE_LABELS[code] ?? code.toUpperCase())}</span><span class="sr-only">${esc(name)}</span></a>`;
      })
      .join("");
  },

  /** <link rel="alternate" hreflang> для всех языков и x-default (корень с выбором языка). */
  hreflang({ site }) {
    return [
      ...site.locales.map((code) => `    <link rel="alternate" hreflang="${attr(code)}" href="${attr(localeUrl(site, code))}" />`),
      `    <link rel="alternate" hreflang="x-default" href="${attr(`${site.url}/`)}" />`,
    ].join("\n");
  },

  /** Карта 2ГИС: контейнер для MapGL, только если задан ключ; карту подгружает main.js у раздела контактов. */
  map({ site, tr }) {
    const point = mapPoint(site.map);
    if (!point || !hasMapKey(site.map)) return "";
    return `<div class="map-canvas" data-2gis-map data-lat="${point.lat}" data-lon="${point.lon}" data-key="${attr(site.map.key)}" role="region" aria-label="${attr(tr("contact.map"))}"></div>`;
  },

  /** Кнопки «Открыть в 2ГИС» и «Построить маршрут»: работают и без ключа MapGL. */
  mapLinks({ site, tr }) {
    const open = twoGisOpenUrl(site.map);
    const route = twoGisRouteUrl(site.map);
    if (!open) return "";
    return `<div class="map-links">
      <a class="btn btn-quiet btn-sm" href="${attr(open)}" target="_blank" rel="noopener noreferrer" data-track="map">${esc(tr("contact.mapOpen"))}<svg class="icon h-4 w-4" aria-hidden="true"><use href="#i-external" /></svg></a>
      <a class="btn btn-quiet btn-sm" href="${attr(route)}" target="_blank" rel="noopener noreferrer" data-track="route"><svg class="icon h-4 w-4" aria-hidden="true"><use href="#i-route" /></svg>${esc(tr("contact.mapRoute"))}</a>
    </div>`;
  },

  /** Полоса «демо-данные», пока SITE.demo = true. */
  demo({ site, tr }) {
    return site.demo ? `<p class="demo-strip" role="note">${esc(tr("ui.demo"))}</p>` : "";
  },

  /** Лицензия (медицинская реклама): выводится, только когда указаны номер, дата и кем выдана. */
  license({ site, locale, tr }) {
    const l = site.license;
    if (!l?.number || !l?.date || !l?.issuer) return "";
    const date = /^\d{4}-\d{2}-\d{2}$/.test(l.date)
      ? new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${l.date}T00:00:00Z`))
      : l.date;
    return `<p class="num">${esc(tr("medical.license", { number: l.number, date, issuer: l.issuer }))}</p>`;
  },

};

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** JSON-LD для поисковиков. Только настроенные данные; "<" экранируется, чтобы не закрыть <script>. */
export function jsonLd({ site, tr, locale }) {
  const a = site.address;
  const data = {
    "@context": "https://schema.org",
    "@type": site.schemaType,
    name: site.name,
    url: localeUrl(site, locale),
    image: `${site.url}/assets/og-${locale}.png`,
    description: tr("meta.description"),
    telephone: site.phone.e164,
    inLanguage: locale,
    priceRange: priceRange(site),
    address: {
      "@type": "PostalAddress",
      streetAddress: a.street,
      addressLocality: a.city,
      ...(a.region ? { addressRegion: a.region } : {}),
      ...(a.postalCode ? { postalCode: a.postalCode } : {}),
      addressCountry: a.country,
    },
    openingHoursSpecification: site.hours.map((h) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: h.days.map((d) => DAY_NAMES[d]),
      opens: h.open,
      closes: h.close,
    })),
    sameAs: [site.instagram && `https://instagram.com/${site.instagram}`, site.telegram && `https://t.me/${site.telegram}`].filter(Boolean),
  };
  return JSON.stringify(data, null, 2).replace(/</g, "\\u003c");
}

function priceRange(site) {
  const prices = site.services.map((s) => s.price);
  if (!prices.length) return undefined;
  const money = (n) => formatMoney(n, "ru", site.currency);
  return `${money(Math.min(...prices))}–${money(Math.max(...prices))}`;
}

export function renderBlock(name, ctx) {
  const block = BLOCKS[name];
  if (!block) throw new Error(`Неизвестный блок «${name}» (доступны: ${Object.keys(BLOCKS).join(", ")})`);
  return block(ctx);
}

/** Адрес страницы языка: https://site/<язык>/ */
export const localeUrl = (site, locale) => `${site.url}/${locale}/`;

const OG_LOCALES = { kk: "kk_KZ", ru: "ru_RU" };

/** Значения конфигурации для токенов {{v имя}} в шаблоне. */
export function siteValues(rawSite = SITE, locale = rawSite.defaultLocale) {
  const site = resolveSite(rawSite, locale);
  const a = site.address;
  const addressLine = [a.street, [a.city, a.region, a.postalCode].filter(Boolean).join(", ")].filter(Boolean).join(", ");
  const mapLink = twoGisOpenUrl(site.map);
  const mapRoute = twoGisRouteUrl(site.map);
  return {
    name: site.name,
    brandMain: site.brand.main,
    brandSub: site.brand.sub,
    url: site.url,
    canonical: `${site.url}/`,
    pageUrl: localeUrl(site, locale),
    ogLocale: OG_LOCALES[locale] ?? locale,
    ogImage: `${site.url}/assets/og-${locale}.png`,
    phoneDisplay: site.phone.display,
    phoneE164: site.phone.e164,
    phonePlaceholder: getPhoneRule(site.phone.country).placeholder,
    country: site.phone.country,
    waUrl: `https://wa.me/${site.whatsapp}`,
    telegramUrl: site.telegram ? `https://t.me/${site.telegram}` : "",
    instagramUrl: site.instagram ? `https://instagram.com/${site.instagram}` : "",
    addressLine,
    street: a.street,
    city: a.city,
    mapLink,
    mapRoute,
    year: String(new Date().getFullYear()),
    locale,
    locales: site.locales.join(","),
  };
}
