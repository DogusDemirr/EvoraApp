const { defineConfig } = require('eslint/config');
const js = require('@eslint/js');
const ts = require('typescript-eslint');
const hooks = require('eslint-plugin-react-hooks');

module.exports = defineConfig([
  { ignores: ['dist/**', 'coverage/**', 'node_modules/**', '.expo/**'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ts.configs.recommended],
    plugins: { 'react-hooks': hooks },
    languageOptions: {
      globals: { process: 'readonly', require: 'readonly', jest: 'readonly', describe: 'readonly', it: 'readonly', beforeEach: 'readonly', afterEach: 'readonly', expect: 'readonly' },
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    files: ['jest.setup.ts'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
]);
