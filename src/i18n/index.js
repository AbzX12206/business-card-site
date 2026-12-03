/**
 * Словари и переводчик. Чтобы добавить язык: создайте src/i18n/<код>.js
 * по образцу ru.js, импортируйте ниже и добавьте код в SITE.locales.
 */
import { SITE } from "../site.config.js";
import { getPhoneRule } from "../lead.js";
import kk from "./kk.js";
import ru from "./ru.js";

export const dictionaries = { kk, ru };

/** Значение из конфига: строка или { kk: "…", ru: "…" } → строка на языке locale (запасной — defaultLocale). */
export function pick(value, locale, site = SITE) {
  if (value == null) return "";
  if (typeof value !== "object") return String(value);
  return value[locale] ?? value[site.defaultLocale] ?? Object.values(value)[0] ?? "";
}

/** Копия конфига, в которой многоязычные поля (название, бренд, адрес) уже на языке locale. */
export function resolveSite(site, locale) {
  if (site.__locale === locale) return site;
  const a = site.address;
  return {
    ...site,
    __locale: locale,
    name: pick(site.name, locale, site),
    brand: { main: pick(site.brand.main, locale, site), sub: pick(site.brand.sub, locale, site) },
    address: { ...a, street: pick(a.street, locale, site), city: pick(a.city, locale, site), region: pick(a.region, locale, site) },
    license: site.license ? { ...site.license, issuer: pick(site.license.issuer, locale, site) } : site.license,
  };
}

/** Значения, доступные в любой строке словаря как {name}, {city}, {phone}, {phoneExample}… */
export function globalVars(site = SITE) {
  return {
    name: site.name,
    city: site.address.city,
    region: site.address.region ?? "",
    phone: site.phone.display,
    phoneExample: getPhoneRule(site.phone.country).placeholder,
    telegram: site.telegram ?? "",
    instagram: site.instagram ?? "",
  };
}

export function interpolate(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key]) : match));
}

export function getDict(locale, site = SITE) {
  return dictionaries[locale] ?? dictionaries[site.defaultLocale];
}

function lookup(dict, key) {
  return key.split(".").reduce((node, part) => (node == null ? undefined : node[part]), dict);
}

/** Переводчик: tr("hero.title", {extra}). Нет ключа в языке, берём язык по умолчанию. */
export function createTranslator(locale, rawSite = SITE) {
  const resolved = dictionaries[locale] ? locale : rawSite.defaultLocale;
  const site = resolveSite(rawSite, resolved);
  const dict = getDict(locale, site);
  const fallback = dictionaries[site.defaultLocale];
  const base = globalVars(site);
  const tr = (key, vars = {}) => {
    let value = lookup(dict, key);
    if (typeof value !== "string") value = lookup(fallback, key);
    if (typeof value !== "string") throw new Error(`Нет строки «${key}» в словарях (${locale} / ${site.defaultLocale})`);
    return interpolate(value, { ...base, ...vars });
  };
  return { tr, dict, site, locale: resolved };
}
