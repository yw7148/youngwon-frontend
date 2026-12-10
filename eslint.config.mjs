import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import { fileURLToPath } from 'node:url'

// Keep the shared React and TypeScript rules for Vite, but disable
// framework-specific Next.js checks for its SPA.
const nextRulesOff = Object.fromEntries(
    nextVitals.flatMap(config => Object.keys(config.rules ?? {}))
        .filter(rule => rule.startsWith('@next/next/'))
        .map(rule => [rule, 'off'])
)

const eslintConfig = defineConfig([
    ...nextVitals,
    {
        settings: {
            next: { rootDir: fileURLToPath(new URL('./apps/portfolio/', import.meta.url)) },
        },
    },
    {
        files: ['apps/devhub/**/*.{js,jsx,mjs,ts,tsx,mts,cts}'],
        rules: nextRulesOff,
    },
    // Override default ignores of eslint-config-next.
    globalIgnores([
        // Default ignores of eslint-config-next:
        '**/.next/**',
        '**/out/**',
        '**/build/**',
        '**/dist/**',
        'apps/devhub/.private/**',
        '**/next-env.d.ts',
    ]),
])

export default eslintConfig
