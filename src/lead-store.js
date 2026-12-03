/**
 * Хранение заявок в базе на территории Республики Казахстан (Закон РК № 94-V «О персональных данных
 * и их защите», ст. 12 п. 2). Сайт не держит базу сам: функция отправляет запись по HTTPS в хранилище
 * клиента, размещённое в РК (CRM, свой сервер у казахстанского хостинга и т. п.), и ждёт её номер.
 *
 * Протокол (простой, чтобы подключить любое хранилище):
 *   POST LEAD_STORE_URL
 *   Authorization: Bearer LEAD_STORE_TOKEN
 *   Content-Type: application/json
 *   тело: запись из buildLeadRecord()
 *   ответ 2xx: {"id": "<номер заявки>"}
 * Только серверный код: секреты не попадают в браузер.
 */
import { getPhoneDigits, getPhoneRule } from "./lead.js";

const STORE_TIMEOUT_MS = 8000;

/** Адрес хранилища: только https (данные идут в открытом виде внутри TLS). */
export function storeUrl(env) {
  try {
    const url = new URL(String(env?.LEAD_STORE_URL ?? ""));
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

/** Номер в формате E.164: +77011234567. */
export function toE164(phone, country) {
  return `+${getPhoneRule(country).cc}${getPhoneDigits(phone, country)}`;
}

/**
 * Запись для базы: всё, что нужно для ответа и для доказательства согласия (кто, когда, с каким текстом).
 * IP и user-agent не сохраняем: для записи на приём они не нужны.
 * @param {{name: string, phone: string, services: string[], notes?: string, locale?: string}} lead
 * @param {{country: string, consentText: string, pageUrl?: string, site: string, now?: Date}} options
 */
export function buildLeadRecord(lead, { country, consentText, pageUrl = "", site, now = new Date() }) {
  const at = now.toISOString();
  return {
    createdAt: at,
    site,
    name: String(lead.name).trim(),
    phone: toE164(lead.phone, country),
    services: lead.services,
    notes: String(lead.notes ?? "").trim(),
    locale: lead.locale || "",
    pageUrl,
    consent: { given: true, at, text: consentText, locale: lead.locale || "" },
  };
}

/**
 * Сохраняет запись и возвращает её номер. Любая ошибка — исключение: без записи в базе заявку
 * не подтверждаем, посетитель увидит «не удалось отправить» и телефон клиники.
 * @returns {Promise<string>}
 */
export async function storeLead(record, env, fetchImpl = fetch) {
  const url = storeUrl(env);
  if (!url || !env.LEAD_STORE_TOKEN) throw new Error("lead store is not configured");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STORE_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.LEAD_STORE_TOKEN}` },
      body: JSON.stringify(record),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    const id = data?.id;
    if (!response.ok || (typeof id !== "string" && typeof id !== "number") || String(id).length === 0 || String(id).length > 64) {
      throw new Error(`lead store responded with status ${response.status}`);
    }
    return String(id);
  } finally {
    clearTimeout(timer);
  }
}
