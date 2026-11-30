import globals from "globals";

export default [
  {
    ignores: ["**/assets/**", "**/attendance/csv/**"],
  },
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      "no-undef": "error",
      "no-unreachable": "error",
      "no-constant-condition": "error",
      "no-dupe-keys": "error",
      "no-duplicate-case": "error",
      "no-empty": ["error", { "allowEmptyCatch": true }],
      "no-unused-vars": ["warn", { "args": "none", "caughtErrors": "none" }],
    },
  },
];
