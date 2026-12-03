import { defineConfig, loadEnv } from "vite";
import { fileURLToPath } from "node:url";
import htmlTemplate, { htmlInputs } from "./build/html-template.js";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig(({ mode }) => {
  // HTML собирается в Node из src/site.config.js: переменные VITE_* из .env нужны и там (ключ 2ГИС и др.).
  for (const [key, value] of Object.entries(loadEnv(mode, root, "VITE_"))) process.env[key] ??= value;
  return config;
});

/** @type {import("vite").UserConfig} */
const config = {
  // mpa: /kk/ и /ru/ — отдельные страницы; неизвестный адрес даёт 404, а не главную.
  appType: "mpa",
  plugins: [htmlTemplate()],
  build: {
    target: "es2020",
    rollupOptions: { input: htmlInputs(root.replace(/\/$/, "")) },
  },
};
