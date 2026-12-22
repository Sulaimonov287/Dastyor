import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Сборка кладётся в ../static/dist — её раздаёт FastAPI.
// В режиме разработки (npm run dev) запросы к API проксируются на uvicorn :8000.
const backend = "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react()],
  build: { outDir: "../static/dist", emptyOutDir: true },
  server: {
    port: 5173,
    proxy: {
      "/api": backend,
      "/media": backend,
      "/static": backend,
      "/sw.js": backend,
      "/manifest.webmanifest": backend,
      "/ws": { target: "ws://127.0.0.1:8000", ws: true },
    },
  },
});
