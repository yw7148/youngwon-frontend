# Portfolio SDK project list

This example uses `@youngwon/portfolio-sdk` from the official `portfolio/v0.1.0`
release in the private contract repository. The tarball path and SHA-256 are
pinned in `package.json` and `SHA256SUMS`, and the npm lockfile pins the tarball
integrity and its dependencies.

## Install and test

Use Node.js 20 or later. With a GitHub CLI account that can read the contract
repository, set `PORTFOLIO_CONTRACTS_REPO` to its `owner/repo`. Run these commands
from the frontend checkout.

```sh
cd examples/portfolio-sdk
gh release download portfolio/v0.1.0 --repo "$PORTFOLIO_CONTRACTS_REPO" \
  --pattern 'youngwon-portfolio-sdk-0.1.0.tgz' --dir .release
npm run verify:release && npm ci --ignore-scripts && npm test
```

The private contract CI can check out this frontend example at a pinned revision
and copy its release asset to `.release/youngwon-portfolio-sdk-0.1.0.tgz` before
running the same `verify:release`, `npm ci --ignore-scripts` and `npm test`
commands in `examples/portfolio-sdk`. The tests inject Fetch responses for an
empty list, a populated list, an HTTP failure and an invalid response shape.
They make no network requests. Dependency installation uses the provisioned
tarball and the public npm dependencies in the lockfile.

Public frontend CI lints the example source alongside the application code.
The default workspace install and Vercel build run without the SDK tarball or
GitHub credentials. Keep the tarball in the ignored `.release` directory.

## Query the public API

After installing, run `npm run smoke` from `examples/portfolio-sdk`. The smoke
command sends one `GET /api/v1/projects` to `https://portfolio-api.youngwon.me` and
prints the project count on success. An HTTP 200 with `[]` succeeds with a count
of zero.

## Update the SDK

Download the new official release with its `SHA256SUMS`, verify the tarball
against the release checksum and place it in `.release`. Update the release tag
and filenames in this README, the dependency path in `package.json`, and the
matching digest and path in `SHA256SUMS`. Run `npm install --package-lock-only
--ignore-scripts` from this directory to regenerate the lockfile, then rerun
the install, tests and smoke check. Commit the updated pins and lockfile.
