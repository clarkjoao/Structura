import { defineConfig } from "vite";
import { resolve } from "path";

// React and the UI kit come from the host as globals (the host's runtime-globals.ts), so the
// bundle carries only this plugin's code. JSX is compiled by esbuild with the automatic runtime
// (no React plugin needed); layout is the host's (`api.layout.place`), never bundled.
export default defineConfig({
  esbuild: { jsx: "automatic" },
  // The plugins have no CSS. An empty inline PostCSS config stops Vite from walking up to the app's
  // postcss.config.js, whose tailwindcss is not installed when the plugin is built on its own (CI).
  css: { postcss: {} },
  build: {
    lib: {
      entry: resolve(__dirname, "src/index.tsx"),
      name: "StructuraPluginArchimate",
      fileName: () => "plugin.js",
      formats: ["iife"],
    },
    rollupOptions: {
      external: ["react", "react/jsx-runtime", "react/jsx-dev-runtime", "@structura/ui"],
      output: {
        inlineDynamicImports: true,
        globals: {
          react: "__REACT__",
          "react/jsx-runtime": "__REACT_JSX_RUNTIME__",
          "react/jsx-dev-runtime": "__REACT_JSX_DEV_RUNTIME__",
          "@structura/ui": "__STRUCTURA_UI__",
        },
      },
    },
  },
});
