import { defineConfig } from "vite";

/** Builds the page that compares a browser with the golden vectors. */
export default defineConfig({
  root: "parity",
  base: "./",
  publicDir: "../../golden",
  build: { assetsInlineLimit: 0, target: "es2023", outDir: "../dist-parity", emptyOutDir: true },
  worker: { format: "es" },
});
