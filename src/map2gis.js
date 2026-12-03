/**
 * 2ГИС: ссылки «Открыть в 2ГИС» и «Маршрут», загрузка карты MapGL JS API.
 * Ссылки — чистые функции (сборка и тесты); loadMap — только в браузере.
 * Формат маршрута: https://2gis.kz/<город>/directions/points/|<долгота>,<широта>;<id организации>
 */
export const MAPGL_SCRIPT = "https://mapgl.2gis.com/api/js/v1";

/** Проверенные параметры карты из SITE.map или null, если их нет. */
export function mapPoint(map) {
  if (!map) return null;
  const lat = Number(map.lat);
  const lon = Number(map.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const city = /^[a-z-]+$/.test(String(map.city ?? "")) ? map.city : "";
  const firmId = /^\d{5,25}$/.test(String(map.firmId ?? "")) ? String(map.firmId) : "";
  return { lat, lon, city, firmId };
}

const base = (p) => `https://2gis.kz${p.city ? `/${p.city}` : ""}`;

/** Карточка организации, а без её id — карта с центром во входе. */
export function twoGisOpenUrl(map) {
  const p = mapPoint(map);
  if (!p) return "";
  return p.firmId ? `${base(p)}/firm/${p.firmId}` : `${base(p)}?m=${p.lon}%2C${p.lat}%2F18`;
}

/** Маршрут до входа (точка назначения; начальную 2ГИС возьмёт из геолокации посетителя). */
export function twoGisRouteUrl(map) {
  const p = mapPoint(map);
  if (!p) return "";
  return `${base(p)}/directions/points/%7C${p.lon}%2C${p.lat}${p.firmId ? `%3B${p.firmId}` : ""}`;
}

/** Ключ MapGL: латиница, цифры и дефисы; иначе карта не встраивается. */
export const hasMapKey = (map) => /^[\w-]{8,100}$/.test(String(map?.key ?? ""));

let loading = null;

/** Подключает скрипт MapGL один раз. */
function loadScript() {
  if (window.mapgl) return Promise.resolve(window.mapgl);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = MAPGL_SCRIPT;
    script.async = true;
    script.onload = () => (window.mapgl ? resolve(window.mapgl) : reject(new Error("mapgl missing")));
    script.onerror = () => reject(new Error("mapgl script failed"));
    document.head.append(script);
  });
  return loading;
}

/**
 * Рисует карту с маркером в контейнере [data-2gis-map]. Ошибка (нет сети, неверный ключ) не ломает
 * страницу: контейнер скрывается, остаются кнопки-ссылки.
 * @param {HTMLElement} container
 * @param {{lat: number, lon: number, key: string}} options
 */
export async function loadMap(container, { lat, lon, key }) {
  try {
    const mapgl = await loadScript();
    const map = new mapgl.Map(container, { center: [lon, lat], zoom: 17, key });
    new mapgl.Marker(map, { coordinates: [lon, lat] });
    container.dataset.state = "ready";
    return map;
  } catch (error) {
    console.warn("[2gis] map unavailable:", error instanceof Error ? error.message : "unknown");
    container.hidden = true;
    return null;
  }
}
