import globals from 'globals';
export default [
  { ignores: ['dist/**'] },
  { files: ['**/*.{js,jsx}'], languageOptions: {
    globals: { ...globals.browser, ...globals.node }, parserOptions: { ecmaFeatures: { jsx: true } },
  }, rules: { 'no-undef': 'error' } },
];
