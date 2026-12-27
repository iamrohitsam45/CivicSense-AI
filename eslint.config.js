import js from '@eslint/js';
import next from '@next/eslint-plugin-next';
import hooks from 'eslint-plugin-react-hooks';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['**/dist/**', '**/.next/**', '**/coverage/**', '**/node_modules/**', '**/next-env.d.ts', 'apps/ios/**', 'services/**', 'playwright-report/**', 'test-results/**', '.demo/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
  { files: ['**/*.mjs'], languageOptions: { globals: { console: 'readonly', process: 'readonly', URL: 'readonly', fetch: 'readonly', setTimeout: 'readonly', FormData: 'readonly', Blob: 'readonly', localStorage: 'readonly' } } },
  { files: ['apps/api/src/modules/analytics.service.ts', 'apps/api/src/db/models.ts', 'apps/api/src/seed/index.ts', '**/test/**'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
  { files: ['apps/web/src/**/*.{ts,tsx}'], plugins: { 'react-hooks': hooks, '@next/next': next }, settings: { next: { rootDir: 'apps/web' } }, rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error', ...next.configs.recommended.rules, '@next/next/no-html-link-for-pages': 'off' } },
);
