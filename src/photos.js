/**
 * Фотографии: <picture> с AVIF и WebP в нескольких ширинах.
 * Файлы делает scripts/images.mjs: public/photos/<name>-<ширина>.<avif|webp>.
 * Ширины не больше исходника; width/height берутся из конфига, чтобы не было сдвига вёрстки (CLS).
 */
import { escapeHtml } from "./lead.js";

export const PHOTO_WIDTHS = [480, 800, 1200, 1600];
export const PHOTO_FORMATS = ["avif", "webp"];
/** Бюджет главного фото на телефоне (ТЗ: не больше 150 КБ). Проверяет scripts/images.mjs. */
export const HERO_MOBILE_BUDGET = 150 * 1024;

const attr = (value) => escapeHtml(value).replace(/"/g, "&quot;");

/** @typedef {{name: string, width: number, height: number}} Photo */

/** Ширины, которые реально есть для фото (не больше исходника, минимум одна). */
export function photoWidths(photo) {
  const fit = PHOTO_WIDTHS.filter((w) => w <= photo.width);
  return fit.length ? fit : [PHOTO_WIDTHS[0]];
}

export const photoUrl = (photo, width, format) => `/photos/${encodeURIComponent(photo.name)}-${width}.${format}`;

export function isPhoto(value) {
  return Boolean(value && typeof value.name === "string" && /^[\w-]+$/.test(value.name) && value.width > 0 && value.height > 0);
}

/**
 * @param {Photo} photo
 * @param {{alt: string, sizes: string, eager?: boolean, className?: string}} options
 */
export function pictureHtml(photo, { alt, sizes, eager = false, className = "" }) {
  if (!isPhoto(photo)) return "";
  const widths = photoWidths(photo);
  const srcset = (format) => widths.map((w) => `${photoUrl(photo, w, format)} ${w}w`).join(", ");
  const fallback = photoUrl(photo, widths[Math.min(1, widths.length - 1)], "webp");
  const loading = eager ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"';
  return `<picture>
  <source type="image/avif" srcset="${attr(srcset("avif"))}" sizes="${attr(sizes)}" />
  <img src="${attr(fallback)}" srcset="${attr(srcset("webp"))}" sizes="${attr(sizes)}" width="${photo.width}" height="${photo.height}" alt="${attr(alt)}" ${loading} class="${attr(className)}" />
</picture>`;
}
