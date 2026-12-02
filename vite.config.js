import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import htmlTemplate, { htmlInputs } from "./build/html-template.js";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  // mpa: /en/ и /ru/ — отдельные страницы; неизвестный адрес даёт 404, а не главную.
  appType: "mpa",
  plugins: [htmlTemplate()],
  build: {
    target: "es2020",
    rollupOptions: { input: htmlInputs(root.replace(/\/$/, "")) },
  },
});
