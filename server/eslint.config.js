import globals from 'globals';
export default [{ files: ['**/*.js'], ignores: ['uploads/**'], languageOptions: { globals: globals.node }, rules: {
  'no-undef': 'error', 'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
} }];
