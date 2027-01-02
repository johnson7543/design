# Cooper release notes

Status: Stable `0.1.0` published on `latest`; `0.1.0-rc.1` remains on `next`

[Documentation index](README.md) · [Release procedure](releasing.md) · [Release records](releases/README.md)

## 0.1.0 — 2027-01-02

First stable release of [`@johnson7543/cooper@0.1.0`](https://www.npmjs.com/package/@johnson7543/cooper/v/0.1.0) on the `latest` channel, published
via GitHub Actions OIDC trusted publishing with signed SLSA v1 provenance. See
the [stable release record](releases/0-1-0.md) for checksums, provenance, and
registry verification.

```sh
npm install @johnson7543/cooper
```

Preserves the verified `0.1.0-rc.1` runtime, procedural Canvas 2D rig, and
public API, while updating consumer documentation and the `/cooper` Export
dialog for direct npm installation:

- **App-wide cursor (`CooperProvider` + `useCooper`):** Replace and Beside
  modes, continuous elastic-leash pursuit with walk/run/overdrive bounding,
  world-space foot locking, click-cadence layered paw swats, drag-and-stretch
  handling, scroll rolls, shake purr/dizzy reactions, and browser Top Layer
  promotion (`popover="manual"`) so Cooper renders above `<dialog>` modals and
  `[popover]` overlays without host setup.
- **Seated pointer-watching cat (`CooperWatcher` / `mountCooperWatcher`):**
  Standalone seated Cooper that tracks cursor movement across the page with its
  eyes, head, and shoulders.
- **Interactive playground & animation components (`Cooper`, `CooperAnimation`,
  `CooperYarnBalls`):** 16 procedural Canvas 2D actions across 8 directions,
  skeleton overlay, optional sound cues, and transparent sprite-strip helpers.
- **Zero runtime dependencies:** Ships ESM, CommonJS, TypeScript declarations,
  automatic scoped CSS, and a standalone plain-JavaScript browser module
  (`cooper.js`).

## 0.1.0-rc.1 — 2027-01-02

First public prerelease on
[npm](https://www.npmjs.com/package/@johnson7543/cooper/v/0.1.0-rc.1) (`next`).

```sh
npm install @johnson7543/cooper@next
```

Used to bootstrap `@johnson7543/cooper` on the npm registry and verify isolated
React `19.0.0` and `19.2.8` consumers before enabling GitHub Actions trusted
publishing. See the [prerelease record](releases/0-1-0-rc-1.md) for checksums,
CI runs, and registry verification.
