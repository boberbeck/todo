import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    // Feste Zeitzone, damit Tagesgrenzen in den Tests überall gleich sind
    env: { TZ: "Europe/Berlin" },
  },
});
