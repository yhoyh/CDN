import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: here,
  build: {
    emptyOutDir: false,
    outDir: path.resolve(here, "../dist"),
    lib: {
      entry: path.resolve(here, "src/web/preload-entry.ts"),
      formats: ["es"],
      fileName: () => "web-preload.js",
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
    sourcemap: false,
    minify: false,
  },
});
