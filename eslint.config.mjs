import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import { fileURLToPath } from 'node:url'

// Keep the shared rules outside Next.js without applying its router checks.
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
        files: ['apps/{blog,devhub}/**/*.{js,jsx,mjs,ts,tsx,mts,cts}'],
        rules: nextRulesOff,
    },
    // Override default ignores of eslint-config-next.
    globalIgnores([
        // Default ignores of eslint-config-next:
        '**/.next/**',
        '**/out/**',
        '**/build/**',
        '**/dist/**',
        'apps/blog/.astro/**',
        'apps/blog/.vercel/**',
        'apps/devhub/.private/**',
        '**/next-env.d.ts',
    ]),
])

export default eslintConfig
