// vitest/config rather than vite so the `test` block below is typed.
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // Root-relative rather than resolved through node:path, which would need
    // @types/node just to configure an alias.
    alias: { "@": "/src" },
  },
  server: {
    port: 5173,
    proxy: {
      // Same-origin in dev, so the session cookie is sent without CORS.
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
