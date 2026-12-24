// eslint.config.js — the JavaScript checker's rules (Dec 22, 2026). It reports likely mistakes: names used but
// never made, values made but never used, code that can never run, and the like. For now it only reports
// (`npm run lint`; GitHub runs it on every push and shows the count); nothing is blocked while the findings are
// worked through. Style (line length, spacing) is left out on purpose: that is a separate decision.
import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: ['node_modules/**', 'engine/node_modules/**', 'native-www/**', 'android/**', 'ios/**', 'out/**', 'app/vendor/**', 'test-photos/**', 'prototypes/**', 'app/css/**'],
  },
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.worker, ...globals.serviceworker, ...globals.node },
    },
    rules: {
      // values made and never used: a sign of leftovers (a function argument may stay unused when it keeps a
      // shape other code expects; one starting with _ is meant to be unused)
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
    },
  },
];
