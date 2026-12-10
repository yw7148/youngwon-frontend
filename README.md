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

### Production static releases

Vercel's production build command publishes the exact Next client output,
public files, generated favicon and DevHub public Vite output to
`https://assets.youngwon.me/releases/<service>/<deployment-id>/`.
The build fails before promotion unless every object is fetched back with the
matching bytes, SHA-256, MIME, CORS and immutable cache policy. The final
`_manifest.json` is the release receipt. Preview and local builds retain local
assets and never upload. OCI WIF credentials are build-only and must not be
added to public environment prefixes or checked into source.

Old release URLs remain valid for rollback; the reviewed `legacy-static.json`
inventories retain pre-cutover client files via exact fallback rewrites.
Same-origin public metadata URLs preserve their paths and revalidate instead
of caching a mutable URL for a year. DevHub's public login gate is public JS,
but `.private/admin.js`, protected API responses, server bundles, user data,
source maps and environment files are never included. Admin/callback documents
remain on Vercel with their existing private/no-store headers.

Verification: `node --test scripts/static-assets.test.mjs`,
`npm run lint`, `npm run build`, and `npm run test --workspace=devhub-frontend`.
