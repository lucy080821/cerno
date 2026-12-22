import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Giống tsconfig của web: alias "@/..." trỏ vào src, và JSX dùng runtime tự động (không cần import React).
export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
