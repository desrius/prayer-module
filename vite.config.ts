import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: "src/web",
  plugins: [react()],
  resolve: { alias: [
    { find: /^@desrius\/app-shell$/, replacement: fileURLToPath(new URL("../imantas-platform/packages/app-shell/src/index.tsx", import.meta.url)) },
    { find: /^@desrius\/app-shell\/styles\.css$/, replacement: fileURLToPath(new URL("../imantas-platform/packages/app-shell/src/styles.css", import.meta.url)) },
    { find: /^@desrius\/app-config$/, replacement: fileURLToPath(new URL("../imantas-platform/packages/app-config/src/index.ts", import.meta.url)) },
    { find: /^@desrius\/design-tokens\/styles\.css$/, replacement: fileURLToPath(new URL("../imantas-platform/packages/design-tokens/src/styles.css", import.meta.url)) }
  ] },
  build: { outDir: "../../dist", emptyOutDir: true },
  test: { root: ".", include: ["test/**/*.test.ts"] }
});
