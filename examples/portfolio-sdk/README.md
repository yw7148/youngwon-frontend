# Portfolio SDK project list

This independent Node.js example pins `@youngwon/portfolio-sdk@0.1.0`.
Its `.npmrc` sends only the `@youngwon` scope to
`https://packages.youngwon.me/`. The lockfile keeps public dependencies on npmjs
and pins the SDK tarball integrity. `SHA256SUMS` records the digest of the same
tarball from the private contract repository's immutable `portfolio/v0.1.0`
GitHub Release.

## Verify the registry install

Use Node.js 20 or later in a trusted local checkout or a private CI job that
checks out an approved frontend commit SHA. Supply the registry's read-only
token as `PORTFOLIO_NPM_READ_TOKEN` from your secret store for the install step.
Disable shell tracing for that step. Run from the frontend checkout.

```sh
cd examples/portfolio-sdk
(
  set +x
  set -eu
  : "${PORTFOLIO_NPM_READ_TOKEN:?Read-only registry token required}"
  umask 077
  sdk_temp=$(mktemp -d)
  trap 'rm -r -- "$sdk_temp"' EXIT
  export NPM_CONFIG_USERCONFIG="$sdk_temp/npmrc"
  export NPM_CONFIG_CACHE="$sdk_temp/cache"
  cat > "$NPM_CONFIG_USERCONFIG" <<'EOF'
//packages.youngwon.me/:_authToken=${PORTFOLIO_NPM_READ_TOKEN}
EOF
  mkdir -p .release
  npm pack @youngwon/portfolio-sdk@0.1.0 --ignore-scripts --silent --pack-destination .release
  npm run verify:release
  npm ci --ignore-scripts --no-audit
  unset PORTFOLIO_NPM_READ_TOKEN NPM_CONFIG_USERCONFIG NPM_CONFIG_CACHE
  npm test
)
```

The tests inject Fetch responses for an empty list, a populated list, an HTTP
failure and an invalid response shape. They make no network requests.
Public CI lints this example. The root workspace install and both Vercel builds
run independently of the example. Keep this token, the tarball and the npm cache
out of public CI, PR jobs and Vercel.

## Install from the GitHub Release

With a GitHub CLI account that can read the private contract repository, set
`PORTFOLIO_CONTRACTS_REPO` to its `owner/repo` and run from
`examples/portfolio-sdk`. Private CI can also copy the release asset into
`.release` and start at the checksum step.

```sh
gh release download portfolio/v0.1.0 --repo "$PORTFOLIO_CONTRACTS_REPO" \
  --pattern 'youngwon-portfolio-sdk-0.1.0.tgz' --dir .release &&
  npm run verify:release &&
  npm cache add --ignore-scripts --cache .release/npm-cache .release/youngwon-portfolio-sdk-0.1.0.tgz &&
  npm ci --ignore-scripts --no-audit --cache .release/npm-cache &&
  npm test
```

npm matches the cached SDK tarball against the lockfile's integrity hash and
fetches public dependencies from npmjs. The release tarball and its cache stay
in the ignored `.release` directory.

## Query the public API

After installing, run `npm run smoke` from `examples/portfolio-sdk`. The smoke
command sends one `GET /api/v1/projects` to `https://portfolio-api.youngwon.me` and
prints the project count on success. An HTTP 200 with `[]` succeeds with a count
of zero.

## Update the SDK

Update the exact dependency version in `package.json`, the release tag and
filenames in this README, and the path and digest in `SHA256SUMS` using the
official release checksum. Under the same temporary registry configuration,
run `npm install --package-lock-only --ignore-scripts --no-audit` in this
directory. Verify the registry tarball against the release checksum, then
rerun both install procedures, the tests and the smoke check before committing
the updated pins and lockfile.
