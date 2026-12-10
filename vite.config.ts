/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Some tests simulate many houses; slow computers need longer than the usual 5 seconds.
    testTimeout: 60_000,
  },
});
