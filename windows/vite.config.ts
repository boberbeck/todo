import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Oberfläche: aus src/renderer nach dist/renderer, relative Pfade für file:// in Electron.
export default defineConfig({
  root: "src/renderer",
  base: "./",
  plugins: [react()],
  build: { outDir: "../../dist/renderer", emptyOutDir: true, target: "chrome130" },
});
