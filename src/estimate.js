/**
 * Смета: выбранные услуги → строки с ценой «от» и итог.
 * Чистые функции без DOM: работают при сборке, в браузере и на сервере (functions/api/lead.js).
 * Итог всегда предварительный: точная сумма называется после осмотра.
 */

/** @typedef {{id: string, price: number}} Service */
/** @typedef {{id: string, title: string, price: number}} EstimateItem */

/**
 * Деньги без копеек. Тенге — «135 000 ₸» на обоих языках, без Intl: в браузерах набор данных
 * для kk бывает урезан (Chrome пишет «₸ 135,000»), а в ru Intl выводит «KZT» вместо знака.
 */
export function formatMoney(amount, locale, currency) {
  if (currency === "KZT") return `${String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0")}\u00A0₸`;
  return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 }).format(amount);
}

/**
 * Нормализует список id: только известные услуги, без повторов, в порядке прайса.
 * @param {unknown} ids
 * @param {Service[]} services
 * @returns {string[]}
 */
export function normalizeServiceIds(ids, services) {
  if (!Array.isArray(ids)) return [];
  const wanted = new Set(ids.filter((id) => typeof id === "string"));
  return services.filter((s) => wanted.has(s.id)).map((s) => s.id);
}

/**
 * @param {string[]} ids выбранные id (уже нормализованные или нет)
 * @param {Service[]} services прайс из SITE.services
 * @param {Record<string, {title: string}>} titles названия услуг из словаря (dict.services.items)
 * @returns {{items: EstimateItem[], total: number}}
 */
export function computeEstimate(ids, services, titles = {}) {
  const items = normalizeServiceIds(ids, services).map((id) => {
    const service = services.find((s) => s.id === id);
    return { id, title: titles[id]?.title ?? id, price: service.price };
  });
  return { items, total: items.reduce((sum, item) => sum + item.price, 0) };
}

/**
 * Смета в виде строк для сообщения владельцу.
 * @returns {{lines: {title: string, price: string}[], total: string} | null} null, если ничего не выбрано
 */
export function formatEstimate(ids, { services, titles, locale, currency }) {
  const { items, total } = computeEstimate(ids, services, titles);
  if (!items.length) return null;
  const money = (n) => formatMoney(n, locale, currency);
  return { lines: items.map((i) => ({ title: i.title, price: money(i.price) })), total: money(total) };
}

/** Параметр адреса ?services=exam,crowns ↔ список id (смета переживает смену языка и ей можно поделиться). */
export const SERVICES_PARAM = "services";

export function parseServicesParam(value, services) {
  return normalizeServiceIds(String(value ?? "").split(",").map((s) => s.trim()), services);
}
