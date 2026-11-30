import path from "path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    pool: "vmThreads",
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "text-summary", "html"],
      include: [
        "src/lib/**/*.{ts,tsx}",
        "src/security/**/*.{ts,tsx}",
        "src/inventory/**/*.{ts,tsx}",
        "src/settings/terminalPrefs.ts",
        "src/sftp/types.ts",
        "src/sftp/api.ts",
        "src/sftp/editor/languages.ts",
        "src/sftp/editor/theme.ts",
        "src/components/terminal-search-bar/index.tsx",
        "src/components/terminal-split-host/index.tsx",
        "src/components/split-session-dialog/index.tsx",
        "src/components/brand-mark/index.tsx",
        "src/components/dialog-icon/index.tsx",
        "src/components/theme-toggle/index.tsx",
        "src/components/atmosphere/index.tsx",
        "src/components/connection-overlay/index.tsx",
        "src/components/update-available-dialog/index.tsx",
        "src/inventory/confirm-delete-dialog/index.tsx",
        "src/inventory/name-dialog/index.tsx",
      ],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/**/*.spec.{ts,tsx}",
        "src/**/*.d.ts",
        "src/test/**",
        "src/main.tsx",
        "src/vite-env.d.ts",
        "src/inventory/host-dialog/index.tsx",
        "src/inventory/import-dialog/index.tsx",
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 70,
        statements: 80,
      },
    },
  },
});
