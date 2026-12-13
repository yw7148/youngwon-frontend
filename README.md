# Youngwon Frontend

Frontend monorepo for Youngwon's services using npm Workspaces.

```text
apps/
  portfolio/     Next.js portfolio application
  devhub/        Vite React dashboard and workroom
packages/
  auth-client/   Shared server-side OIDC and session utilities
```

Use Node.js 24 for full workspace development and builds. Run commands from the
repository root. The root lockfile manages all workspaces.

```sh
npm ci
npm run dev
npm run lint
npm run build
npm start
```

`npm run dev` and `npm start` launch the portfolio. To target the app directly,
use `npm run dev --workspace=portfolio-frontend`.
Run `npm run dev:devhub` to launch Devhub on port 5173 (Node.js 24).

Authentication environment variables belong to each app. See
[Portfolio setup](apps/portfolio/README.md) and
[Auth Client](packages/auth-client/README.md). Devhub uses its own public
OIDC client described in [Devhub setup](apps/devhub/README.md).

## Deployment

The existing portfolio Vercel project should use `apps/portfolio` as its Root
Directory, with access to files outside the Root Directory enabled. Vercel can
install npm workspaces using the root `package-lock.json`. Keep the project's
existing domain and environment variables.

Devhub uses a separate Vercel project with Root Directory `apps/devhub`,
Framework Preset Vite, and access to files outside the Root Directory enabled.
See [Devhub deployment setup](apps/devhub/README.md) for its public environment
variables and release prerequisites.

The repository-level build runs all workspace build scripts.

### Production static assets

Vercel serves the Next and Vite build outputs and each app's public files.
Portfolio's content images use the immutable CDN URLs in
`apps/portfolio/content-images.json`. The source images live outside the public
directory in `apps/portfolio/content-image-sources/`. Existing image paths
redirect to the corresponding CDN URLs.

Older app releases keep their original CDN objects. Current files take precedence
over the exact fallback routes for previously published same-origin chunks in
the legacy inventories. DevHub packages its private administrator module with
the authenticated API function. The administrator, workspace and authentication
callback documents keep their private/no-store response headers.

Verification: `npm run lint`, `npm run build`, and
`npm run test --workspace=devhub-frontend`.
