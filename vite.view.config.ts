import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import shadowScope from "./tools/shadow-scope-postcss.mjs";

/**
 * `@structura/view` (ADR-0020) → `packages/structura-view/dist/`. Two builds from one source,
 * picked by `STRUCTURA_VIEW_TARGET`:
 *  - `react` (default): `index.js`, with React and React DOM left to the host (peer dependencies);
 *  - `mount`: `mount.js`, with React bundled, for a page that has none.
 * The CSS is compiled into the JS (`?inline`) and put inside the viewer's Shadow DOM; no
 * stylesheet is shipped or needed.
 */
const target = process.env.STRUCTURA_VIEW_TARGET === "mount" ? "mount" : "react";

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
    dedupe: ["react", "react-dom"],
  },
  css: { postcss: { plugins: [tailwindcss(), autoprefixer(), shadowScope()] } },
  define: {
    "import.meta.env.VITE_DISABLE_SEEDS": JSON.stringify("true"),
    ...(target === "mount" ? { "process.env.NODE_ENV": JSON.stringify("production") } : {}),
  },
  build: {
    outDir: "packages/structura-view/dist",
    emptyOutDir: target === "react",
    cssCodeSplit: false,
    sourcemap: false,
    lib: {
      entry: path.resolve(
        import.meta.dirname,
        target === "mount" ? "src/view/mount.tsx" : "src/view/index.ts",
      ),
      formats: ["es"],
      fileName: () => (target === "mount" ? "mount.js" : "index.js"),
    },
    rollupOptions: {
      external: target === "mount" ? [] : ["react", "react-dom", /^react\//, /^react-dom\//],
      output: { inlineDynamicImports: false },
    },
  },
});
