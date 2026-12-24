import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/rental/**/*.test.ts", "src/utils/**/*.test.ts", "src/floorplan/**/*.test.ts", "src/menuPdf/**/*.test.ts", "src/help/**/*.test.ts", "src/reserves/**/*.test.ts", "src/permissions/**/*.test.ts", "src/caixa/**/*.test.ts", "src/pedidos/**/*.test.ts", "src/lenda/**/*.test.ts", "src/achievements/**/*.test.ts", "src/quiz/**/*.test.ts","print-agent/src/**/*.test.ts"],
  },
});
