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
