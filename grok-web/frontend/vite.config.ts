import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: here,
  base: "/",
  plugins: [react()],
  resolve: {
    alias: {
      "@source": path.resolve(here, "../source"),
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: false,
    fs: { allow: [path.resolve(here, "..")] },
    proxy: {
      "/api": { target: "http://127.0.0.1:8787", changeOrigin: false },
      "/ws": { target: "ws://127.0.0.1:8787", ws: true, changeOrigin: false },
    },
  },
  build: {
    outDir: path.resolve(here, "../dist-recovered"),
    emptyOutDir: true,
    sourcemap: true,
  },
});
