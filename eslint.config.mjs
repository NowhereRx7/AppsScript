// @ts-nocheck
import js from "@eslint/js";
import googleappsscript from "eslint-plugin-googleappsscript";

const gasGlobals =
  googleappsscript.environments?.googleappsscript?.globals ?? {};

export default [
  js.configs.recommended,
  {
    files: ["**/*.js", "**/*.gs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        ...gasGlobals,
        console: "readonly",
      },
    },
    rules: {
      "no-undef": "off",
      "no-unused-vars": "off",
    },
  },
];
