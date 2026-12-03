/**
 * Cloudflare Pages Function: POST /api/lead (обычный обработчик Request → Response: переносится на
 * любой хостинг с fetch API, в том числе казахстанский).
 *
 * Порядок: проверка → запись в базу в РК → уведомление владельцу. Ответ «ok» посетитель получает,
 * только когда заявка сохранена в базе.
 *
 * Секреты (в браузер не попадают):
 *   LEAD_STORE_URL, LEAD_STORE_TOKEN  хранилище заявок в Казахстане (см. src/lead-store.js). ОБЯЗАТЕЛЬНО.
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID  уведомление владельцу (необязательно). По умолчанию без имени,
 *                                     телефона и комментария: только номер заявки и смета.
 * Необязательно:
 *   NOTIFY_INCLUDE_CONTACTS=true      класть имя и телефон в Telegram (только после согласования с юристом:
 *                                     это трансграничная передача персональных данных).
 *   LEAD_STORE_OPTIONAL=true          ТОЛЬКО для разработки: работать без базы, всё уходит в Telegram.
 *   ALLOWED_ORIGINS  список через запятую, с каких адресов принимать запросы (помимо адреса сайта)
 *   RATE_LIMITER     привязка Workers Rate Limiting (надёжный лимит)
 *   RATE_KV          привязка KV-хранилища (лимит средней надёжности)
 *   Без обеих привязок лимит считается в памяти одного воркера: это только грубая защита.
 */
import { SITE } from "../../src/site.config.js";
import { LIMITS, validateLead } from "../../src/lead.js";
import { buildOwnerMessage } from "../../src/owner-message.js";
import { buildLeadRecord, storeLead, storeUrl } from "../../src/lead-store.js";
import { createTranslator } from "../../src/i18n/index.js";

const MAX_PER_WINDOW = 5;
const WINDOW_SECONDS = 600;
const memoryHits = new Map();

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });

function originAllowed(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  const allowed = new Set([new URL(request.url).origin, new URL(SITE.url).origin]);
  String(env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((s) => allowed.add(s));
  return allowed.has(origin);
}

async function rateLimited(request, env, now) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (env.RATE_LIMITER?.limit) {
    const { success } = await env.RATE_LIMITER.limit({ key: ip });
    return !success;
  }
  if (env.RATE_KV) {
    const key = `lead:${ip}`;
    const count = Number((await env.RATE_KV.get(key)) ?? 0);
    if (count >= MAX_PER_WINDOW) return true;
    await env.RATE_KV.put(key, String(count + 1), { expirationTtl: WINDOW_SECONDS });
    return false;
  }
  const fresh = (memoryHits.get(ip) ?? []).filter((t) => now - t < WINDOW_SECONDS * 1000);
  if (fresh.length >= MAX_PER_WINDOW) {
    memoryHits.set(ip, fresh);
    return true;
  }
  fresh.push(now);
  memoryHits.set(ip, fresh);
  if (memoryHits.size > 5000) memoryHits.clear(); // не даём карте расти бесконечно
  return false;
}

/**
 * Услуги из тела запроса. Формат v2: services: ["exam", "crowns"].
 * Старый формат v1 (service: "exam") принимается, чтобы не терять заявки из закешированных страниц.
 * Не массив и не строка → возвращаем как есть, валидация ответит 400.
 */
function readServices(body) {
  if (body.services !== undefined) return body.services;
  if (typeof body.service === "string") return body.service ? [body.service] : [];
  return [];
}

/** Вынесено отдельно для тестов: принимает Request, возвращает Response. */
export async function handleLead(request, env = {}, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (request.method !== "POST") return json({ ok: false, error: "method" }, 405, { Allow: "POST" });
  if (!originAllowed(request, env)) return json({ ok: false, error: "origin" }, 403);
  if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) {
    return json({ ok: false, error: "content-type" }, 415);
  }

  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > LIMITS.bodyBytes) return json({ ok: false, error: "too-large" }, 413);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > LIMITS.bodyBytes) return json({ ok: false, error: "too-large" }, 413);

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "json" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false, error: "json" }, 400);

  // Honeypot: бот заполнил скрытое поле. Отвечаем «успехом», ничего не отправляя.
  if (typeof body.website === "string" && body.website.trim() !== "") return json({ ok: true });

  if (await rateLimited(request, env, now)) return json({ ok: false, error: "rate" }, 429, { "Retry-After": String(WINDOW_SECONDS) });

  const lead = {
    name: typeof body.name === "string" ? body.name : "",
    phone: typeof body.phone === "string" ? body.phone : "",
    services: readServices(body),
    notes: typeof body.notes === "string" ? body.notes : "",
    locale: SITE.locales.includes(body.locale) ? body.locale : "",
    consent: body.consent === true,
  };
  const errors = validateLead(lead, { country: SITE.phone.country, serviceIds: SITE.services.map((s) => s.id) });
  if (Object.keys(errors).length) return json({ ok: false, error: "validation", errors }, 400);

  const pageUrl = typeof body.pageUrl === "string" ? body.pageUrl.slice(0, 500) : "";
  const telegramReady = Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);
  const storeReady = Boolean(storeUrl(env) && env.LEAD_STORE_TOKEN);
  const storeOptional = env.LEAD_STORE_OPTIONAL === "true";

  if (!storeReady && !(storeOptional && telegramReady)) {
    console.error("[lead] LEAD_STORE_URL / LEAD_STORE_TOKEN are not set (leads must be stored in Kazakhstan)");
    return json({ ok: false, error: "not-configured" }, 500);
  }

  // 1. База в РК. Без записи заявку не подтверждаем.
  let leadId = "";
  if (storeReady) {
    const { tr } = createTranslator(lead.locale || SITE.defaultLocale);
    const record = buildLeadRecord(lead, {
      country: SITE.phone.country,
      consentText: `${tr("form.consent")} ${tr("form.consentLink")}`,
      pageUrl,
      site: SITE.url,
      now: new Date(now),
    });
    try {
      leadId = await storeLead(record, env, fetchImpl);
    } catch (error) {
      console.error("[lead] store failed:", error instanceof Error ? error.message : "unknown");
      return json({ ok: false, error: "store" }, 502);
    }
  }

  // 2. Уведомление. Если заявка уже в базе, сбой Telegram её не теряет: отвечаем ok и пишем в лог.
  if (!telegramReady) return json({ ok: true });
  const text = buildOwnerMessage(lead, SITE, {
    pageUrl,
    now: new Date(now),
    leadId,
    includeContacts: !storeReady || env.NOTIFY_INCLUDE_CONTACTS === "true",
  });
  const sent = await notifyTelegram(text, env, fetchImpl);
  if (!sent && !storeReady) return json({ ok: false, error: "upstream" }, 502);
  return json({ ok: true });
}

/** @returns {Promise<boolean>} */
async function notifyTelegram(text, env, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetchImpl(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: "HTML", disable_web_page_preview: true }),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.ok !== true) {
      console.error(`[lead] Telegram responded with status ${response.status}`); // URL с токеном не логируем
      return false;
    }
    return true;
  } catch (error) {
    console.error("[lead] Telegram request failed:", error instanceof Error ? error.name : "unknown");
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export const onRequest = ({ request, env }) => handleLead(request, env);
