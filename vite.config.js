import { defineConfig } from "vite";
import { resolve } from "node:path";

// Static site. Everything in /public is copied as-is to the build output.
// Build output folder for Cloudflare: dist
// Hai trang: trang chính (index.html) và trang quản lý khách của chủ trang (quan-ly/index.html → /quan-ly/).
export default defineConfig({
  base: "/",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        thu: resolve(import.meta.dirname, "thu.html"),
        admin: resolve(import.meta.dirname, "quan-ly/index.html"),
      },
    },
  },
});
