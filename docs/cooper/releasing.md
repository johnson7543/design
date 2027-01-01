# Releasing Cooper

Status: Release pipeline prepared; `0.1.0-rc.1` bootstrap pending<br>
Scope: `@johnson7543/cooper`, its standalone `cooper.js` bundle, and the `/cooper` website demo

[Documentation index](README.md) · [Release notes](release-notes.md)

## Consumer documentation

The [package README](../../packages/cooper/README.md) is the consumer guide and
ships inside the npm archive. Keep installation, complete TSX examples, props,
cursor modes, `CooperWatcher`, `CooperYarnBalls`, `Cooper`, `CooperAnimation`,
plain-JavaScript APIs, and compatibility there. External links must use full
GitHub or canonical URLs so they work on npm and inside installed packages.

Every complete `tsx` fence in the packed README is compiled in an isolated React
consumer during `npm run check:cooper-package`. Keep those fences self-contained
modules. Styles are injected automatically; the recommended import remains from
`@johnson7543/cooper`.

## Local preparation

Use Node from `.nvmrc` and install the root lockfile with `npm ci`. Prerelease
versions must set `publishConfig.tag` to `next`, and stable versions must use
`latest`. Keep `packages/cooper/package.json` and `package-lock.json`
synchronized.

```sh
npm run release:cooper:check
npm run test:cooper-release
npm run typecheck:cooper
npm run pack:cooper
npm run check:cooper-package -- --tarball artifacts/cooper/johnson7543-cooper-0.1.0-rc.1.tgz
npm run check:cooper-package -- --tarball artifacts/cooper/johnson7543-cooper-0.1.0-rc.1.tgz --react-version 19.0.0 --online
```

Packing builds `@johnson7543/cooper` and retains the versioned archive
(`johnson7543-cooper-<version>.tgz`), `release.json` (file list, compressed size,
npm integrity, SHA-256, source commit, `workingTreeDirty`, and Node version),
and `SHA256SUMS` under ignored `artifacts/cooper/`. It also copies the identical
tarball to `artifacts/cooper/dist/cooper.tgz` so the demo's offline Export
download stays synchronized. Packing never publishes.

A successful consumer check writes `consumer-react-<version>.json` beside the
tested archive and removes the temporary consumer project afterward. Use
`--offline` for cache-only checks or `--online` to refresh registry metadata.
`--react-version` overrides React and React DOM in the isolated consumer without
touching the root lockfile. Tests cover tarball file allowlists, manifest parity,
TypeScript, packed README examples, ESM/CJS imports, SSR, `CooperProvider`
(Replace/Beside/Top Layer), `CooperWatcher`, `Cooper`, and `CooperAnimation`.

`npm run check` includes `typecheck:cooper`, `test:cooper-release`,
`release:cooper:check`, `check:cooper`, `check:cooper-package`, and
`smoke:cooper`. Run the final candidate from a clean checkout (without untracked
reference assets) so `workingTreeDirty` is `false` and `npm run color:check`
passes cleanly.

## Workflow behavior

The [Publish Cooper workflow](../../.github/workflows/publish-cooper.yml)
supports two paths:

- `workflow_dispatch` runs verification and uploads evidence for 30 days without
  publishing.
- A pushed `cooper-v*` tag runs the same gates and publishes only if the tag
  matches `packages/cooper/package.json` and its commit is an ancestor of
  `origin/main`.

The workflow runs the full repository gate (`npm run check`), re-checks the
exact same retained archive against React `19.0.0`, verifies both consumer
reports match the archive SHA-256, uploads `artifacts/cooper/`, re-checks
`SHA256SUMS`, and publishes that archive without repacking.

The runner uses the repository Node pin (`.nvmrc`) and `npm@11.15.0` with GitHub
OIDC trusted publishing (`id-token: write`). No long-lived `NPM_TOKEN` secret is
required once trusted publishing is configured. See
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers/).

## First publication bootstrap (`0.1.0-rc.1`)

`npm trust github` requires the package to already exist on npm. Perform a
one-time manual bootstrap for `0.1.0-rc.1` on the `next` channel from a verified
clean-commit archive (built with `workingTreeDirty: false`):

```sh
npm login
cd artifacts/cooper
sha256sum --check SHA256SUMS
npm publish ./johnson7543-cooper-0.1.0-rc.1.tgz --access public --tag next
```

Do not push a `cooper-v0.1.0-rc.1` publishing tag for a manually published
version; npm versions are immutable. Note that on a brand-new npm package, npm
may initially assign `latest` alongside `next` even when `--tag next` is passed;
publishing stable `0.1.0` via OIDC moves `latest` cleanly to `0.1.0`.

Immediately after the bootstrap publish succeeds, configure GitHub OIDC trusted
publishing (with account 2FA):

```sh
npm trust github @johnson7543/cooper --repo johnson7543/design --file publish-cooper.yml --allow-publish
```

| Field | Value |
| --- | --- |
| Provider | GitHub Actions |
| Organization/user | `johnson7543` |
| Repository | `design` |
| Workflow filename | `publish-cooper.yml` |
| Environment | Empty |
| Requested permission | Direct `npm publish` |

Configure trusted publishing right before cutting `0.1.0`: npm requires the
first trusted-publisher publish to complete within two days.

## Stable release (`0.1.0`) and website sync

1. Bump `packages/cooper/package.json` to `0.1.0` with `publishConfig.tag` set
   to `latest`, and sync `package-lock.json`.
2. Update [packages/cooper/README.md](../../packages/cooper/README.md),
   [src/cooper/ExportDialog.tsx](../../src/cooper/ExportDialog.tsx), and
   [release notes](release-notes.md) to show `npm install @johnson7543/cooper`.
3. Commit and push to `main`, then trigger a `workflow_dispatch` dry-run on
   `publish-cooper.yml` to verify the clean CI gate.
4. Push tag `cooper-v0.1.0` to publish via GitHub OIDC with provenance.
5. Verify `npm view @johnson7543/cooper`, dist-tags, provenance badge, and a
   fresh install from the public npm registry.
6. Deploy the website from the accepted commit (`npm run deploy`) and confirm
   `/`, `/cooper`, `/pullground`, and `/qr` load cleanly.
