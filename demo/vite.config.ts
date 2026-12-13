import { defineConfig } from "vite";

// Static showcase for GitHub Pages. Relative base so it works at any URL path.
export default defineConfig({
  root: __dirname,
  base: "./",
  build: { outDir: "dist", emptyOutDir: true },
});
