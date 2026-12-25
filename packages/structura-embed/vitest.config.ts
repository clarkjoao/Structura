import { defineConfig } from "vitest/config";

// An empty inline PostCSS config stops Vite from walking up to the app's postcss.config.js, whose
// tailwindcss is not installed when the package is built on its own (CI). The SDK has no CSS.
export default defineConfig({
  css: { postcss: {} },
  test: { environment: "jsdom", globals: true },
});
