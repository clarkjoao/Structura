import { defineConfig } from "vite";
import { resolve } from "path";

// Plain TypeScript: no React and no UI kit, so the bundle is only this plugin's code. Layout is
// the host's (`api.layout.place`), never bundled.
export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, "src/index.ts"),
      name: "StructuraPluginArchimate",
      fileName: () => "plugin.js",
      formats: ["iife"],
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
