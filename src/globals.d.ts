/** Глобальные объекты сторонних счётчиков (создаются в src/analytics.js после согласия). */
interface Window {
  ym?: ((...args: unknown[]) => void) & { a?: unknown[]; l?: number };
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  fbq?: ((...args: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean; callMethod?: (...args: unknown[]) => void };
  /** 2ГИС MapGL JS API (https://mapgl.2gis.com/api/js/v1), подключается src/map2gis.js. */
  mapgl?: {
    Map: new (container: HTMLElement | string, options: { center: [number, number]; zoom: number; key: string }) => unknown;
    Marker: new (map: unknown, options: { coordinates: [number, number] }) => unknown;
  };
}

/** Переменные сборки Vite, которые читает сайт. */
interface ImportMetaEnv {
  readonly VITE_LEAD_ENDPOINT?: string;
  readonly VITE_TELEGRAM_BOT_TOKEN?: string;
  readonly VITE_TELEGRAM_CHAT_ID?: string;
  readonly VITE_YANDEX_METRIKA_ID?: string;
  readonly VITE_GA4_ID?: string;
  readonly VITE_META_PIXEL_ID?: string;
  readonly VITE_2GIS_KEY?: string;
}
