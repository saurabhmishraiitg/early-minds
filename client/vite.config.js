import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5174,
    strictPort: true,
    // Caddy terminates TLS and proxies Host: minds.local → Vite
    allowedHosts: ["minds.local", "api.minds.local", ".local"],
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3100",
        changeOrigin: true,
      },
      "/media": {
        target: "http://127.0.0.1:3100",
        changeOrigin: true,
      },
    },
    // Keep HMR working when the browser is on https://minds.local
    hmr: {
      host: "minds.local",
      protocol: "wss",
      clientPort: 443,
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 5174,
    allowedHosts: ["minds.local", "api.minds.local", ".local"],
  },
});
