import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  { ignores: ["dist", "dist-parity", "test-results", "playwright-report"] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  { languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } } },
  {
    // Numeric code reads arrays by computed index. An assertion says that the index is in range.
    files: ["src/sim/**", "src/scene/**", "src/replay/share.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
);
