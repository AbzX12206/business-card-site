/** Глобальные объекты сторонних счётчиков (создаются в src/analytics.js после согласия). */
interface Window {
  ym?: ((...args: unknown[]) => void) & { a?: unknown[]; l?: number };
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  fbq?: ((...args: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean; callMethod?: (...args: unknown[]) => void };
}

/** Переменные сборки Vite, которые читает сайт. */
interface ImportMetaEnv {
  readonly VITE_LEAD_ENDPOINT?: string;
  readonly VITE_TELEGRAM_BOT_TOKEN?: string;
  readonly VITE_TELEGRAM_CHAT_ID?: string;
  readonly VITE_YANDEX_METRIKA_ID?: string;
  readonly VITE_GA4_ID?: string;
  readonly VITE_META_PIXEL_ID?: string;
}
