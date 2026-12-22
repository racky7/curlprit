import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vite-plus'

const apps = ['@curlprit/server', '@curlprit/worker', '@curlprit/client']

export default defineConfig({
  run: {
    tasks: {
      dev: {
        command: `vp run ${apps.map((app) => `-F ${app}`).join(' ')} --parallel dev`,
        cache: false,
      },
      'dev:server': { command: 'vp run -F @curlprit/server --fail-if-no-match dev', cache: false },
      'dev:worker': { command: 'vp run -F @curlprit/worker --fail-if-no-match dev', cache: false },
      'dev:client': { command: 'vp run -F @curlprit/client --fail-if-no-match dev', cache: false },
    },
  },
  // The client's `@/` alias, for its tests: they run from this config, not the client's own.
  resolve: {
    alias: { '@': fileURLToPath(new URL('./apps/client/src', import.meta.url)) },
  },
  test: {
    // Creates and migrates the Postgres database that integration tests use.
    globalSetup: ['./packages/db/test/global-setup.ts'],
    // Test files share that database, and some delete or count every row.
    fileParallelism: false,
  },
  fmt: {
    semi: false,
    singleQuote: true,
    trailingComma: 'all',
    printWidth: 100,
    ignorePatterns: ['**/drizzle/**', '**/dist/**', 'docs/**', '**/routeTree.gen.ts'],
    sortImports: {
      order: 'asc',
      ignoreCase: true,
      newlinesBetween: true,
      internalPattern: ['@/', '@curlprit/'],
      groups: [
        ['value-builtin', 'type-builtin'],
        ['value-external', 'type-external'],
        ['value-internal', 'type-internal'],
        [
          'value-parent',
          'type-parent',
          'value-sibling',
          'type-sibling',
          'value-index',
          'type-index',
        ],
        'unknown',
      ],
    },
  },
  lint: {
    jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',
      // Use @curlprit/log: structured JSON logs (NFR-5.1).
      'no-console': 'error',
      'no-unused-vars': 'error',
    },
    options: { typeAware: true, typeCheck: true },
    ignorePatterns: ['**/drizzle/**', '**/dist/**', 'docs/**', '**/routeTree.gen.ts'],
  },
})
