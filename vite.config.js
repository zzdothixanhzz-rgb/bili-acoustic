import { defineConfig } from "vite";
import { resolve } from "node:path";

// Static site. Everything in /public is copied as-is to the build output.
// Build output folder for Cloudflare: dist
// Hai trang: trang chính (index.html) và trang quản lý khách của chủ trang (quan-ly/index.html → /quan-ly/).
export default defineConfig({
  base: "/",
  build: {
    outDir: "dist",
    // Không đổi lại thành "assets": trình duyệt của một số khách còn lưu lỗi 404 cũ (hạn 1 năm) ở /assets/.
    assetsDir: "static",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        admin: resolve(import.meta.dirname, "quan-ly/index.html"),
      },
    },
  },
});
