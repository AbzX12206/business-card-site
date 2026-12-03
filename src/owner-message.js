/**
 * Сообщение владельцу о заявке: на языке SITE.ownerLocale, со сметой по выбранным услугам.
 * Общий код для серверной функции и для тестового режима «прямой Telegram» в браузере.
 */
import { createTranslator } from "./i18n/index.js";
import { formatEstimate } from "./estimate.js";
import { buildTelegramText } from "./lead.js";

/**
 * @param {{name: string, phone: string, services: string[], notes?: string, locale?: string}} lead
 * @param {any} site SITE
 * @param {{pageUrl?: string, now?: Date, leadId?: string, includeContacts?: boolean}} [options]
 */
export function buildOwnerMessage(lead, site, { pageUrl = "", now = new Date(), leadId = "", includeContacts = true } = {}) {
  const { dict, locale, site: local } = createTranslator(site.ownerLocale, site); // название и адрес — на языке владельца
  const estimate = formatEstimate(lead.services, {
    services: site.services,
    titles: dict.services.items,
    locale,
    currency: site.currency,
  });
  return buildTelegramText(lead, { siteName: local.name, estimate, labels: dict.lead, pageUrl, timezone: site.timezone, now, leadId, includeContacts });
}
