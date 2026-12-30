# Cooper color mappings

Status: Active product specification<br>
Scope: Cooper's Canvas drawing, controls and preview surfaces

[Back to the Cooper documentation index](README.md)

[Coat definitions](../../packages/cooper/src/canvas/rig.ts), [illustration effects](../../packages/cooper/src/canvas/draw.ts), [stage artwork](../../packages/cooper/src/canvas/stage.ts)
and [styles](../../src/cooper/cooper.css) assign colors from the
[global repository allowlist](../global-standards/colors.md).

| Role | Approved base color or token | Applied components |
| --- | --- | --- |
| Black coat | `#000000` | Solid head, ears, legs, torso, paws and tail in both demo views, exports and the React example |
| Cocoa coat | `#3f352b`, `#c6ae8d`, `#88eeff`, `#eed883` | Optional package preset for alternate fur, creases, eye rings and eyelids |
| Contours | `#bfbfbc`, `#fffcfa` | Subtle overlap lines on black fur and the outer border on both coats |
| Eyes | `#fbbf24`, `#000000` | Gold rings, curved lids and spirals on the black coat, black pupils on both coats |
| [Cursor point](../../packages/cooper/src/cursor.ts) | `#fbbf24`, `#000000`, `#fffcfa` | Replace mode uses a gold center with a black ring and paper rim. Beside mode preserves the system pointer. The [package preview](../../packages/cooper/src/animation.ts) shows the same point or a black arrow with a paper rim. |
| Meow and yawn | `#8c2016`, `#f3aa96`, `#fffaf3` | Open mouth, tongue and fangs |
| Loading light | `#fbbf24`, `#fffcfa` | Gold dot with a fading paper trail on the forehead |
| Action accents | `#000000`, `#fffcfa`, `#64585c`, `#3f352b`, `#fbbf24` | Lettering, balloon, impact ticks, sleepy Zs, purr hearts, vibration and stars |
| Spring stage | `TREE_THEME_PRESETS.spring.skyTop`, `skyBottom` | Same radial gradient at 50% 30% as Pullground Classic, used for Playground, Cursor and the catalog recording |
| Optional `drawCooperRug` artwork | `#fffcfa`, `#f6f1e7`, `#fff9f1`, `#c6ae8d`, `#e8ddcf`, `#dacebc`, `#a9cdd9`, `#fffaf3`, `#e8a800`, `#eed883`, `#759db0` | Standalone mat and embroidery available to package consumers |
| Yarn | `#ea6157`, `#bd3528`, `#8c2016`, `#f3aa96`, `#c07a3a` | Matte coral wool ball, woven grooves, subtle fiber ply, and the loose thread in the interactive package component |
| Gold yarn | `#fbbf24`, `#c07a3a`, `#795538`, `#eed883` | Upper left matte gold wool ball, woven grooves and fiber ply in Cursor |
| Blue yarn | `#759db0`, `#436ea4`, `#1f3a52`, `#a9cdd9` | Right matte blue wool ball, woven grooves and fiber ply in Cursor |
| Shadows and hints | `#3f352b`, `--qr-ink`, `--qr-ink-muted` | Contact shadows on Spring, cursor guidance, size and speed labels, Playground caption and frame counter |
| Cursor playbook | `--qr-ink`, `--qr-ink-muted`, `--qr-border-default`, `--qr-surface-solid`, `--qr-accent`, `--qr-accent-deep` | Muted gestures and arrows lead to dark animation names. A divider separates the guide from the slider. The current row has a solid surface, an accent stripe and deep accent text. |
| Skeleton | `#fbbf24`, `#40ad5a`, `#3a8ef5`, `#ea6157`, `#d98eaf` | Body, ears, left limbs, right limbs and tail in the [live Canvas overlay](../../packages/cooper/src/canvas/ink.ts) |
| Joint markers | `#fffaf3`, `#0f172a` | Light centers and dark outlines on bones and joints |
| Inspection | `--qr-surface-solid`, `#0f172a`, `#d8e5f0`, `#f4f8fc` | Light, dark and checkerboard backdrops |
| Controls | Shared `--qr-*` roles | Header, panel, buttons, dialogs and code use the [shared demo standard](../global-standards/demo-ui.md). The volume popover uses `--qr-surface-elevated`. The selected thumbnail border, volume slider and scrubber use `--qr-accent`. Dark preview uses the night header and `--qr-on-night-stage` caption. |

Canvas applies opacity to rim lines and soft shadows. Antialiasing and
gradients derive from the approved bases. Transparent strip downloads omit
the stage, shadows and inspection overlays.
