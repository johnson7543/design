# Design

[![Verify](https://github.com/johnson7543/design/actions/workflows/verify.yml/badge.svg)](https://github.com/johnson7543/design/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![X](https://badgen.net/badge/X/@johnson7543_/black)](https://x.com/johnson7543_)

Open-source home of [Design](https://design.johnson7543.com), an app for
interactive visual tools and reusable React components.

Try [Design QR](https://design.johnson7543.com/qr) to turn a URL into a seasonal
3D tree that transitions into a scannable, customizable QR code.

Try [Pullground](https://design.johnson7543.com/pullground) for playful pull
gestures with basketball, darts, bowling, and stone skipping.

Try [Cooper](https://design.johnson7543.com/cooper) for an animated Canvas 2D
cat cursor, a seated pointer-watching cat, yarn physics, and 16 procedural
actions in eight directions.

## Run the app locally

```bash
npm install
npm run dev
```

To build and serve the production version:

```bash
npm run build
npm run preview
```

## Packages

### DesignQR

[![npm](https://img.shields.io/npm/v/designqr?logo=npm)](https://www.npmjs.com/package/designqr)
[![npm downloads](https://img.shields.io/npm/dm/designqr?logo=npm)](https://www.npmjs.com/package/designqr)

Reusable React component for turning URLs into interactive 3D tree designs that transition into scannable QR codes.
[`packages/designqr`](packages/designqr). See its
[`README`](packages/designqr/README.md) for installation, examples, props, and
custom themes.

### Pullground

[![npm](https://img.shields.io/npm/v/@johnson7543/pullground?logo=npm)](https://www.npmjs.com/package/@johnson7543/pullground)
[![npm downloads](https://img.shields.io/npm/dm/@johnson7543/pullground?logo=npm)](https://www.npmjs.com/package/@johnson7543/pullground)

Reusable React component for playful pull gestures with basketball, darts, bowling, and stone skipping.
[`packages/pullground`](packages/pullground). See its
[`README`](packages/pullground/README.md) for installation, examples, props, and
themes.

### Cooper

[![npm](https://img.shields.io/npm/v/@johnson7543/cooper?logo=npm)](https://www.npmjs.com/package/@johnson7543/cooper)
[![npm downloads](https://img.shields.io/npm/dm/@johnson7543/cooper?logo=npm)](https://www.npmjs.com/package/@johnson7543/cooper)

Reusable React components for an animated Canvas 2D cat cursor (`CooperProvider`), pointer-watching cat (`CooperWatcher`), interactive yarn playground (`Cooper`), and standalone animation player (`CooperAnimation`).
[`packages/cooper`](packages/cooper). See its
[`README`](packages/cooper/README.md) for installation, examples, props, and
standalone JavaScript usage.
