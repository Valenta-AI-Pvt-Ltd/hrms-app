import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Payroll money is Decimal. A number loses paise.
    files: ["lib/payroll/**/*.ts"],
    ignores: ["lib/payroll/**/*.test.ts", "lib/payroll/dates.ts"],
    rules: {
      "no-restricted-globals": ["error", "Number", "Math", "parseFloat", "parseInt"].map((x, i) => (i ? { name: x, message: "Use Decimal from lib/payroll/money.ts" } : x)),
      "no-restricted-properties": ["error", { property: "toNumber", message: "Keep money as Decimal" }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
