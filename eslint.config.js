import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'dist-app/', 'android/', 'node_modules/', 'lib/vendor/', '.netlify/'] },
  js.configs.recommended,
  { languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.browser } },
    rules: { 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }] } },
  { files: ['scripts/**', 'test/**', 'eslint.config.js'], languageOptions: { globals: { ...globals.node } } },
];
