import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config([
  // `website` is a separate Docusaurus app with its own toolchain/conventions
  // (scaffolded code uses require()-style asset imports); `dist`/`dist-demo`
  // are build output.
  globalIgnores(['dist', 'dist-demo', 'website', '.history']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      // Type information for the promise rules below.
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          args: 'all',
          argsIgnorePattern: '^_',
          caughtErrors: 'all',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
      'react-refresh/only-export-components': 'warn',
      // Every promise is awaited, handled, or marked deliberate with `void`
      // (#656).
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      // The shared coding-style rules lint can check: braces on every
      // block (section E), no nested ternaries and no `enum` (section K,
      // #819).
      curly: ['error', 'all'],
      'no-nested-ternary': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSEnumDeclaration',
          message: 'Use a union of string literals or an `as const` object.',
        },
      ],
    },
  },
  {
    // The library logs through `src/utils/log.ts` only (#840). The dev app
    // and tests may use the console.
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/utils/log.ts',
      'src/pages/**',
      'src/**/*.{test,bench}.{ts,tsx}',
    ],
    rules: { 'no-console': 'error' },
  },
]);
