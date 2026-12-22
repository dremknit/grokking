import { defineConfig } from "vite";
import { resolve } from "node:path";
import { dataPlugin } from "./plugins/data";
import { contentPlugin } from "./plugins/content";

const DATA = resolve(__dirname, "../data");

export default defineConfig({
  base: process.env.BASE ?? "/",
  plugins: [contentPlugin(DATA), dataPlugin(DATA)],
  build: { target: "es2022", assetsInlineLimit: 0 },
  test: { include: ["src/**/*.test.ts", "plugins/**/*.test.ts"] },
} as any);
