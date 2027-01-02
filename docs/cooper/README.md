# Cooper

Cooper is a black cat drawn in real time with Canvas 2D. The [Cursor and
Playground views](../../src/cooper/CooperPage.tsx) at `/cooper` share a procedural
rig with 16 actions, continuous rotation and eight compass presets. The seven
local photos inform Cooper's proportions and expressions. The
[Cat Cursor website](https://www.catcursor.space/) and its
[playground](https://play.catcursor.space/) informed the gestures and
timing. Cooper runs entirely from local code and bundled sound.

| Document | Status | Purpose |
| --- | --- | --- |
| [Interface style principles](style-principles.md) | Active | Likeness, stage, gesture table, timing and inspection |
| [Color mappings](color-mappings.md) | Active | Coats, facial details, bones, stage and controls |
| [Release procedure](releasing.md) | Active | Package checks, reproducible packing, npm trusted publishing and website sync |
| [Release notes](release-notes.md) | Active | Version history and consumer upgrade notes |
| [Release records](releases/README.md) | Active | Archived source commits, checksums, CI and registry verification evidence |

## Use Cooper in React

The [React 19 package](../../packages/cooper/README.md) includes TypeScript
declarations, ES modules, CommonJS and scoped styles. Install it from npm with
`npm install @johnson7543/cooper`, or open Cooper's Export dialog in the Design
app to download `cooper.tgz` for offline installation (`npm install ./cooper.tgz`).
The workspace builds the same archive with `npm run pack:cooper` in
`artifacts/cooper/`.

The demo opens in **Cursor**. **Replace cursor** uses
Cooper and a gold click point. **Beside cursor** keeps your usual pointer
and places Cooper next to it. The size control shows the cursor width in CSS
pixels and a percentage of the 144 px default. Drag from 32 to 256 px or
select Reset to return to 100%. The React and JavaScript examples use the selected
pixel value, and the Export code switcher can toggle between the app cursor and a
standalone `CooperWatcher` (`mountCooperWatcher`). The package's `CooperWatcher` sits in the center of the demo and
watches the pointer independently of the cursor size and mode.
Click a yarn ball to bat it or drag it to make Cooper run with it.
Pause with the button held to see him stretch. Release while moving to
throw the ball. On a keyboard, focus a ball and press Space or Enter to bat it.
The arrow keys move it a step at a time. The three balls come from the
optional `CooperYarnBalls` component. The provider by itself adds only the
cursor.

The **Cursor playbook** below the size slider pairs each gesture with its
animation. The matching row lights up as you use the mouse. Each action uses
Cooper's current heading. He keeps it when he stops, sits, sleeps and wakes.
Scroll down to roll forward or up to roll backward. Shake the pointer gently
to purr and turn a full circle.
Open **Playground** to choose an animation directly.

Wrap the app once, above its routes, to keep the cursor active during navigation.

```tsx
import { CooperProvider } from '@johnson7543/cooper';
import App from './App';

export default function Root() {
  return <CooperProvider mode="beside" size={144}><App /></CooperProvider>;
}
```

Set `mode="replace"` or omit the prop for the default. Change the prop
to switch modes in place. In a descendant component, get
`const { mode, command } = useCooper()` during render and call
`command('meow')` in the click handler.
Pass `enabled={false}` to remove the cursor without unmounting the app.
Mark a subtree with `data-cooper-cursor="native"` for its own pointer.
The [package README](../../packages/cooper/README.md) lists pointer exceptions
and includes a complete example of using the hook.

Select **Playground** or open `/cooper#playground` to keep Cooper centered.
Pick an action and an arrow on the compass. All 16 thumbnails follow that
direction. Even Walk and Run play in place.
Select the same action again to replay it. The filmstrip stays visible above
the controls. Select a frame to pause, then use the left and right arrow
keys to step through poses.
The React and JavaScript examples use `CooperAnimation` and `mountCooperAnimation`
with the selected action, direction, skeleton and shadow settings. Both
views and their exports use the package's default black coat.

The separate `Cooper` component still provides a pointer-following cat and
draggable yarn for apps that want an interactive canvas.
The [consumer example](../../examples/cooper-consumer/App.tsx) uses these
components without the Design app's styles or controls.

## Use Cooper without React

Run `npm run dev` and open `/cooper`. Select Export, JavaScript and download **cooper.js**.
Alternatively, run `npm run bundle:cooper` to write the module and a self-contained
`cooper.html` demo to `artifacts/cooper/dist/`. The demo opens directly in a browser.
For a separate app, serve the ES module alongside the page or import it with a
bundler. The module includes its own input handling, animation loop and sound
effects. It requires only browser APIs.

For the page cursor, import `mountCooperCursor` from `./cooper.js` and call
`const cursor = mountCooperCursor({ mode: 'beside', size: 144 })` once the
body exists. Switch with `cursor.configure({ mode: 'replace' })` and call
`cursor.destroy()` on teardown. For a dedicated playground, provide a
canvas and use `mountCooper`.

```html
<canvas id="pet" style="display:block;width:100%;height:420px"
        aria-label="Guide Cooper by moving, tapping or dragging"></canvas>
<script type="module">
  import { mountCooper } from "./cooper.js";
  const pet = mountCooper(document.querySelector("#pet"));
  pet.command("meow");
  // Call pet.destroy() when removing the host view.
</script>
```

Give the canvas a dedicated interactive region. Its background stays transparent
and gestures are scoped to the surface. `mountCooper` follows the system's
reduced-motion setting and scales the backing store with device pixel ratio.
Choose a maximum cell width with `size`, pass `coat` or `bones`, and update
them later via `setCoat` or `setBones`. The default coat is `black`. Use `cocoa`
for the alternate palette. A user gesture enables sound.

For an existing drawing loop, import `drawCooper` and draw directly into your
own 2D context. The function preserves the surrounding scene. Pass the elapsed
time in seconds and the cell center and width in the context's coordinates.

```js
import { drawCooper } from "./cooper.js";

function drawPet(ctx, seconds) {
  drawCooper(ctx, {
    x: 240, y: 160, size: 280,
    action: "walk", direction: 1.5, time: seconds, shadow: true
  });
}
```

| Direction | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Facing | Down | Down right | Right | Up right | Up | Up left | Left | Down left |

Fractional directions interpolate between presets. The `actions` export
records duration, loop mode and filmstrip sample count. One-shot clips hold
their final pose in the drawing API. The interactive player returns to idle
or sleep. To direct a custom transition, use `samplePose` for each action,
call `blendPose` with a fraction from zero to one and pass the result as
`pose` to `drawCooper`. The pose is serializable.

## Implementation

| Concern | Source |
| --- | --- |
| React components | [Public exports](../../packages/cooper/src/index.ts), [Cooper and CooperAnimation](../../packages/cooper/src/Cooper.tsx), [package builder](../../scripts/cooper/pack.mjs) |
| App cursor | [Pointer tracking and drawing](../../packages/cooper/src/cursor.ts), [React context](../../packages/cooper/src/useCooper.ts), [demo](../../src/cooper/CursorDemo.tsx) |
| Browser API | [Module entry](../../packages/cooper/src/browser.ts), [standalone build](../../scripts/cooper/module.mjs), [offline build](../../scripts/cooper/bundle.mjs) |
| Stationary animation and strip rendering | [Shared player](../../packages/cooper/src/animation.ts) and [seated watcher](../../packages/cooper/src/CooperWatcher.tsx) |
| Motion and transitions | [Action sampling](../../packages/cooper/src/canvas/motion.ts), [player](../../packages/cooper/src/play.ts) |
| Skeleton, camera and coat presets | [Kinematics](../../packages/cooper/src/canvas/rig.ts) |
| Ellipsoid projection, blending and visibility | [Surface](../../packages/cooper/src/canvas/surface.ts), [Marching Squares](../../packages/cooper/src/canvas/contours.ts) |
| Face, bones, shadows and accents | [Detail drawing](../../packages/cooper/src/canvas/ink.ts), [Canvas renderer](../../packages/cooper/src/canvas/draw.ts) |
| Interaction and scenery | [Gestures](../../packages/cooper/src/gestures.ts), [sound](../../packages/cooper/src/audio.ts), [rug and yarn](../../packages/cooper/src/canvas/stage.ts), [draggable yarn balls](../../packages/cooper/src/CooperYarnBalls.tsx) |
| Demo and shared controls | [Cooper components](../../src/cooper), [Cooper CSS](../../src/cooper/cooper.css), [shared standard](../global-standards/demo-ui.md) |
| Optional PNG output | [Downloads](../../src/cooper/download.ts) |

Both the hosted and offline demos consume the public `@johnson7543/cooper`
exports. Keep layout, control state, file packaging and labels in the demo.
The package owns pointer tracking, playback timing, sound cues, markers,
drawing and transparent strip rendering.

The camera looks down 22 degrees. The local axes are X across, Y up and Z
forward. The solver computes 35 joints, including the ears, four two-bone
limbs, toes and a ten-point tail. The drawing pass projects the ellipsoids,
merges their distance fields, traces the outline and tests overlap depth
before adding creases and facial features. The page, module and offline
build require no image assets, skeleton files, Blender or Python.

Press **B** or select **Show bones**. In Playground, choose Walk and Right,
then step through the thumbnails to see the knee and toe positions. PNGs
are generated only when a strip download is requested. Each ZIP contains
a manifest and transparent strips of Cooper in his default black coat. The full
set has 128 strips and 3,568 samples. Each row fits within 8,192 pixels.

The [Blender export scripts](../../scripts/cooper/render.py) and
[terminal viewer](../../scripts/cooper/view.py) are separate offline tools.
The React package and web demo use only the Canvas renderer.

## Verification

Run `npm run build`, then use these Chrome checks.

- `npm run check:cooper-package` installs the [packed archive](../../scripts/cooper/check-package.mjs)
  in an isolated React consumer and checks types, imports, server rendering
  and browser behavior.
- `npm run check:cooper` exercises the [web module](../../scripts/cooper/check-canvas.mjs)
  across every sample, validates joint coordinates and checks high-DPI mount
  and cleanup. It writes `cooper-canvas.png` and `cooper-canvas-rig.png` to
  the local output directory.
- `npm run smoke:cooper` checks [interactions and downloads](../../scripts/cooper/smoke.mjs)
  on the hosted build and the standalone file.
- `npm run smoke:demo-ui` checks the shared control and dialog contracts.
