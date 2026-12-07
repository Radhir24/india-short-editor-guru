import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const apiPort = process.env.API_PORT ?? "8787";
const allowedHosts = (process.env.VITE_ADDITIONAL_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 3001,
    strictPort: true,
    allowedHosts: allowedHosts.length ? allowedHosts : undefined,
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${apiPort}`,
        // Keep the browser's Host header so the API's same-origin guard sees the
        // same host as the Origin header (changeOrigin: true broke signup behind
        // a tunnel / reverse proxy with "Cross-origin request blocked").
        changeOrigin: false,
        xfwd: true,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
