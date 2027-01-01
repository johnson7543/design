# Cooper release notes

Status: Prerelease `0.1.0-rc.1` prepared for bootstrap publication on `next`

[Documentation index](README.md) · [Release procedure](releasing.md)

## 0.1.0-rc.1 — Upcoming

First public prerelease candidate for `@johnson7543/cooper` on the `next`
channel.

```sh
npm install @johnson7543/cooper@next
```

Highlights:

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
