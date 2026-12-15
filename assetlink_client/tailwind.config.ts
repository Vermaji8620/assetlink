import type { Config } from "tailwindcss";

// Centralized design tokens. Every color resolves to a CSS variable (RGB triplet) defined in
// src/app/globals.css for the light (:root) and dark (.dark) themes, so opacity modifiers like
// bg-brand-50/40 keep working in both themes.
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
const scale = (name: string, steps: (number | string)[]) => Object.fromEntries(steps.map((s) => [s, v(`${name}-${s}`)]));

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        brand: scale("brand", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        sky: scale("sky", [50, 100, 200, 300, 400]),
        ink: scale("ink", [900, 700, 500, 400, 300]),
        line: { DEFAULT: v("line"), strong: v("line-strong") },
        canvas: v("canvas"),
        surface: v("surface"),
        primary: { DEFAULT: v("primary"), hover: v("primary-hover"), active: v("primary-active") },
        success: scale("success", [50, 600, 700]),
        warning: scale("warning", [50, 600, 700]),
        danger: scale("danger", [50, 600, 700]),
      },
      boxShadow: {
        card: "var(--shadow-card)",
        pop: "var(--shadow-pop)",
      },
      borderRadius: { xl: "14px", "2xl": "18px" },
      keyframes: {
        fadeIn: { from: { opacity: "0" }, to: { opacity: "1" } },
        slideUp: { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        slideIn: { from: { transform: "translateX(100%)" }, to: { transform: "translateX(0)" } },
      },
      animation: {
        fadeIn: "fadeIn .15s ease-out",
        slideUp: "slideUp .2s ease-out",
        slideIn: "slideIn .22s ease-out",
      },
    },
  },
  plugins: [],
};
export default config;
