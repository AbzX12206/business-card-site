/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/template.html", "./src/**/*.js"],
  theme: {
    extend: {
      /* Палитра «письменной сметы» (ТЗ, раздел «Design direction»). Контраст указан к paper.
         Акцент только для действий: кнопки, ссылки-действия, фокус. */
      colors: {
        paper: {
          DEFAULT: "#F6F3EC", // фон страницы
          deep: "#ECE7DC", // полоса-подложка (ink 13.2:1, muted 5.4:1)
        },
        sheet: "#FFFDF8", // лист сметы и поля формы
        ink: {
          DEFAULT: "#14231F", // текст, 14.7:1
          muted: "#52605B", // второстепенный текст, 6.0:1
        },
        rule: {
          DEFAULT: "#C9C3B6", // тонкие линии (декоративные)
          field: "#7A847F", // граница полей ввода, 3.5:1 (WCAG 1.4.11)
        },
        accent: {
          DEFAULT: "#A63F25", // 5.6:1; белый текст на нём 6.3:1
          hover: "#86311C",
        },
        danger: "#9B1C1C", // ошибки, 7.4:1
        ok: "#1E5B3A", // «открыто», успех, 7.3:1
        // LEGACY: имена старой палитры для текущей разметки; уходят вместе с ней на шаге «Page rebuild».
        canvas: "#F6F3EC",
        line: "#C9C3B6",
        "accent-dark": "#A63F25",
        "accent-soft": "#ECE7DC",
        wa: { DEFAULT: "#14231F", dark: "#14231F" },
      },
      borderRadius: { card: "2px" },
      boxShadow: { card: "none" },
      fontFamily: {
        serif: ['"Literata Variable"', "Literata", "Georgia", '"Times New Roman"', "serif"],
        sans: ['"Golos Text Variable"', '"Golos Text"', "system-ui", "-apple-system", '"Segoe UI"', "Roboto", "Arial", "sans-serif"],
      },
      fontSize: {
        // Основной текст не меньше 16 px (ТЗ).
        base: ["1rem", { lineHeight: "1.6" }],
        lg: ["1.125rem", { lineHeight: "1.6" }],
        display: ["clamp(2.5rem, 1.6rem + 4.2vw, 5rem)", { lineHeight: "1.02", letterSpacing: "-0.02em" }],
        title: ["clamp(1.875rem, 1.4rem + 2vw, 3rem)", { lineHeight: "1.08", letterSpacing: "-0.015em" }],
      },
      spacing: {
        section: "clamp(4rem, 9vw, 7.5rem)",
      },
      maxWidth: {
        page: "80rem",
        measure: "38rem",
      },
      transitionDuration: {
        fast: "150ms",
        base: "250ms",
      },
    },
  },
  plugins: [],
};
