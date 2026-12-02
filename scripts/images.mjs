/**
 * Фотографии для сайта: photos-src/<имя>.(jpg|jpeg|png|webp|tif) → public/photos/<имя>-<ширина>.(avif|webp)
 *   npm run images
 * Ширины из src/photos.js (не больше исходника), метаданные (EXIF, GPS) удаляются, цветовой профиль → sRGB.
 * В конце печатает размеры для src/site.config.js и проверяет бюджет главного фото:
 * версии для телефона (до 800 px) не тяжелее 150 КБ, иначе выход с ошибкой.
 */
import { mkdirSync, readdirSync, statSync } from "node:fs";
import { join, parse } from "node:path";
import sharp from "sharp";
import { HERO_MOBILE_BUDGET, PHOTO_FORMATS, photoWidths } from "../src/photos.js";

const SRC = process.env.PHOTOS_SRC || "photos-src";
const OUT = process.env.PHOTOS_OUT || "public/photos";
const QUALITY = { avif: 50, webp: 74 };
const MOBILE_MAX_WIDTH = 800;

let files = [];
try {
  files = readdirSync(SRC).filter((f) => /\.(jpe?g|png|webp|tiff?)$/i.test(f));
} catch {
  /* папки нет */
}
if (!files.length) {
  console.log(`Нет исходников в ${SRC}/. Положите туда фото (например, hero.jpg) и запустите снова.`);
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });

const kb = (bytes) => `${(bytes / 1024).toFixed(0)} КБ`;
const problems = [];

for (const file of files) {
  const { name } = parse(file);
  if (!/^[\w-]+$/.test(name)) {
    problems.push(`${file}: имя только из латиницы, цифр, «-» и «_»`);
    continue;
  }
  const source = sharp(join(SRC, file)).rotate(); // учесть ориентацию из EXIF до удаления метаданных
  const meta = await source.metadata();
  const portrait = (meta.orientation ?? 1) >= 5;
  const width = portrait ? meta.height : meta.width;
  const height = portrait ? meta.width : meta.height;
  const sizes = [];
  for (const w of photoWidths({ name, width, height })) {
    for (const format of PHOTO_FORMATS) {
      const target = join(OUT, `${name}-${w}.${format}`);
      await source.clone().resize({ width: w, withoutEnlargement: true }).toColourspace("srgb")[format]({ quality: QUALITY[format] }).toFile(target);
      const bytes = statSync(target).size;
      sizes.push(`${w}.${format} ${kb(bytes)}`);
      if (name === "hero" && w <= MOBILE_MAX_WIDTH && bytes > HERO_MOBILE_BUDGET) {
        problems.push(`hero-${w}.${format}: ${kb(bytes)} > бюджета ${kb(HERO_MOBILE_BUDGET)} — кадрируйте или снизьте QUALITY`);
      }
    }
  }
  console.log(`${file}: { name: "${name}", width: ${width}, height: ${height} }\n   ${sizes.join(" · ")}`);
}

if (problems.length) {
  console.error(`\nПроблемы:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`\nГотово: ${OUT}/. Скопируйте { name, width, height } в SITE.photos / SITE.team в src/site.config.js.`);
