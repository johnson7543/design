# @johnson7543/cooper

Cooper is an animated Canvas 2D cat for React 19. Use Cooper as the app-wide mouse cursor, mount the seated pointer-watching cat anywhere in your UI, give Cooper an interactive yarn playground, or play individual animations. The renderer, poses, scoped styles and sound effects are bundled locally with zero runtime dependencies.

[Demo](https://design.johnson7543.com/cooper) ·
[Source](https://github.com/johnson7543/design/tree/main/packages/cooper) ·
[Issues](https://github.com/johnson7543/design/issues) ·
[Release procedure](https://github.com/johnson7543/design/blob/main/docs/cooper/releasing.md)

## Install

Install the prerelease in an existing React 19 web application:

```sh
npm install @johnson7543/cooper@next
```

Your app provides React and React DOM (`^19.0.0`). Scoped styles are injected automatically; no separate CSS import is required.

To test a local archive from the source repository or the demo's Export dialog:

```sh
npm run pack:cooper
npm install ./artifacts/cooper/johnson7543-cooper-0.1.0-rc.1.tgz
```

The workspace also writes a stable offline copy to `artifacts/cooper/dist/cooper.tgz` for the demo's Export download.

## App-wide cursor

Wrap your app once, above its router. Choose how Cooper appears with the `mode` prop.

- **Replace cursor** (`mode="replace"`, the default) hides the mouse pointer and draws a gold point under the front paws. The point stays at the exact click location as Cooper catches up. It expands over links and buttons.
- **Beside cursor** (`mode="beside"`) keeps the browser's pointer visible. Cooper walks alongside it with space for the arrow or hand.

Change `mode` at any time to switch in place. The provider mounts a small transparent canvas in the page body. It adds no layout wrapper and requires no separate CSS import.

```tsx
import { CooperProvider, useCooper } from '@johnson7543/cooper';

function Greeting() {
  const { command } = useCooper();
  return <button onClick={() => command('meow')}>Say hello</button>;
}

export default function App() {
  return (
    <CooperProvider mode="beside" size={144}>
      <Greeting />
    </CooperProvider>
  );
}
```

Replace `<Greeting />` with your app. The cursor works without calling the hook. Both modes observe events passively, leaving clicks, drags, scrolling, context menus and keyboard input to your app.

Each action starts from the direction Cooper is facing, including angles between compass points. He keeps that heading when he stops, sits, sleeps and wakes. Purr and Dizzy turn relative to it and finish facing the same way. Moving or dragging sets a new heading.

Paw swats layer over walking, running and turning so Cooper keeps following and facing the pointer when you click around while moving. During rapid clicks, Cooper finishes each strike, queues up to three follow-ups, chains right after impact into the next paw lift, and scales swat speed to match your clicking pace. Pausing, dragging, or triggering a different action clears queued swats and resets back to normal speed. Your app still receives every click immediately.

| Input | Cooper's reaction |
| --- | --- |
| Move slowly or quickly | Walk or run in the direction of travel |
| Left, right or middle click | Swat with the left paw, right paw or both paws. Ctrl-click also uses the right paw. |
| Drag with the primary button | Run in the direction of travel, keeping one front paw on the item. Pause to stretch with both paws and move again to resume running. This also works during native drag-and-drop. |
| Scroll down or right, up or left | Roll head over heels along Cooper's current heading. Down or right rolls forward. Up or left rolls backward. Reverse mid-roll to unwind. |
| Shake gently or quickly | Purr and turn, or get dizzy and tumble |
| Pause, then move | Sit, lie down and sleep. Tiny movements let Cooper keep sleeping. A large movement wakes Cooper quickly. |
| Volume key | Meow when the browser receives the key event. Some systems handle these keys before they reach the page. |

| Provider prop | Behavior |
| --- | --- |
| `mode` | `"replace"` (default) or `"beside"`. The package exports the `CursorMode` type. |
| `enabled` | Defaults to true. Pass false to remove the overlay and listeners while keeping your app mounted. |
| `size` | Drawing cell width in CSS pixels, default 144 (`defaultCursorSize`), clamped to 32–256 |
| `coat` | `"black"`, `"cocoa"` or a custom `Coat` |
| `bones` | Show the skeleton |
| `audio` | Optional `CooperAudio` for sound effects after user input. The cursor is silent by default. The owner closes the shared instance. |
| `onPose` | Receive a `PetPose` on each painted frame, or `null` when hidden. Draw it on a second canvas with `drawCooper(ctx, { pose })`. |
| `reducedMotion` | Use the native cursor when true. Defaults to the system setting. |

`useCooper()` returns the provider's `mode`, resolved `size`, `enabled` setting and a `command(action)` function. Commands affect the visible cursor. Pointer movement and animation frames stay outside React state.

Change `size` at runtime to resize the current cursor. The package adjusts
the canvas resolution for the display density. Pass CSS pixels directly.
For percentage controls, multiply `defaultCursorSize` by the desired
fraction. Keep the pixel value as the source of truth when rounding labels.
The demo uses the following public APIs for the size slider and the separate
seated cat. The watcher also works outside a provider.

```tsx
import { useState } from 'react';
import { CooperProvider, CooperWatcher, defaultCursorSize,
  minCursorSize, maxCursorSize } from '@johnson7543/cooper';

export function CursorSettings() {
  const [size, setSize] = useState(defaultCursorSize);
  return (
    <CooperProvider size={size}>
      <CooperWatcher style={{ width: 320 }} />
      <label>
        Cursor size
        <input type="range" min={minCursorSize} max={maxCursorSize}
          value={size} onChange={event => setSize(event.currentTarget.valueAsNumber)} />
        {size} px ({Math.round(100 * size / defaultCursorSize)}%)
      </label>
      <button onClick={() => setSize(defaultCursorSize)}>Reset</button>
    </CooperProvider>
  );
}
```

`CooperWatcher` is the seated cat that follows the pointer across the entire page with its eyes, head and shoulders—just like the large center Cooper in the demo. It works standalone (with or without `CooperProvider`), injects its own styles, and accepts `coat`, `bones`, `shadow` (defaults to `true`), `paused`, `reducedMotion` and standard canvas attributes.

```tsx
import { CooperWatcher } from '@johnson7543/cooper';

export function HeroCat() {
  return <CooperWatcher style={{ width: 320 }} />;
}
```

For plain JavaScript, mount the same pointer-watching cat onto any canvas with `mountCooperWatcher(canvas, { coat, bones, shadow })` from `cooper.js`. Its controller exposes `configure` and `destroy`.

Use `useCooperReducedMotion()` to respect the same preference in custom controls.

To try the cursor on real draggable targets, render `<CooperYarnBalls />`
inside a positioned container with room to play. The three yarn buttons
fill that area as an overlay, leaving the space between them interactive.
Click to bat a ball, drag and release to throw, or focus a ball and use
the arrow keys. The component accepts `paused` and `reducedMotion`. It is
optional and the provider never inserts it automatically.

Cooper covers the current document, including portals, native `<dialog>` modals and `[popover]` overlays (using the browser Top Layer via `popover="manual"` where supported, and yielding cleanly on older browsers). Touch and pen input, forced colors, form fields, editable content, embedded frames, specialized CSS cursors and dedicated Cooper playgrounds retain their own behavior. Add `data-cooper-cursor="native"` to any element or dialog to opt its subtree out. The app's cursor is restored when the provider unmounts.

For plain JavaScript, call `const cursor = mountCooperCursor({ mode: "beside", size: 144 })` from the standalone `cooper.js` download after the body exists. Switch with `cursor.configure({ mode: "replace" })`. This preserves the other options. The controller also supports `command` and `destroy`.

## Interactive cat

```tsx
import { Cooper } from '@johnson7543/cooper';

export default function App() {
  return <Cooper />;
}
```

The canvas fills the available width and defaults to 360 px tall. Set its CSS height with a class or `style`. Cooper handles backing resolution and cleanup. The package includes its scoped styles. An optional `@johnson7543/cooper/style.css` export provides the same rules as a stylesheet.

```tsx
import { useRef } from 'react';
import { Cooper, type CooperHandle } from '@johnson7543/cooper';

export function Companion() {
  const cat = useRef<CooperHandle>(null);
  return <>
    <Cooper ref={cat} coat="cocoa" style={{ height: 420 }} />
    <button onClick={() => cat.current?.command('meow')}>Meow</button>
  </>;
}
```

| Prop | Behavior |
| --- | --- |
| `coat` | `"black"` by default, `"cocoa"` or a custom `Coat` object based on the exported `black` and `cocoa` presets |
| `bones` | Show the rig and joints |
| `paused` | Freeze playback and suspend interaction |
| `reducedMotion` | Follow the system preference when omitted. Set a boolean to override it. |
| `size` | Maximum drawing cell width in CSS pixels, default 340. The available space can reduce it. |
| `muted` | Silence this instance without changing saved preferences |
| `onChange` | Receive `{ clip, dir, dragging }` when the action, compass direction or yarn drag changes |
| `ref` | A `CooperHandle` with `command(action)` for the 16 actions or `"yarn"` |
| `globalKeys` | Default false. Opt in to page-wide L and Escape shortcuts for a dedicated playground. |
| `audio` | Optional shared `CooperAudio` for custom controls. The owner closes a shared instance. |

The canvas components accept `className`, `style` and standard canvas accessibility attributes. Size the canvas with CSS. Keep the interactive area separate from scrolling content since it handles touch drags and wheel input. Audio starts after user input.

Move to walk or run. Click, right-click or middle-click to use one or both paws. Drag the yarn, scroll to roll, or shake the pointer. Actions use the same heading rules as the cursor. The walk command takes a step in the current direction, shortening the distance at the canvas edge. On touch, use tap, long press, three-finger tap and two-finger swipe. Focus the canvas for arrow keys, Space, L to load, B for bones, M to mute, + or − for volume and Escape to reset.

## Animation and custom timelines

```tsx
import { CooperAnimation } from '@johnson7543/cooper';

export function WalkingCat() {
  return <CooperAnimation action="walk" direction={2} style={{ width: 200 }} />;
}
```

`CooperAnimation` loops one `action` on the spot and is silent by default. Use `paused` to hold a pose, or supply `time` in seconds to control every frame. It accepts `bones`, `coat` and `reducedMotion`. Set `shadow` to draw contact shadows under the paws. It defaults to false. The default direction is down. Directions 0 through 7 turn from down through right, up and left. Fractional values interpolate between them.

Set `loop={false}` for a single play, `speed={0.5}` for half speed, or
`cursorMode="replace"` or `"beside"` to show a stationary cursor sample.
Use `onFrame(frame, finished)` for a timeline and call `ref.current?.seek(frame)`
with a zero-based index through a `CooperAnimationHandle`. Pass `paused`
to stay on that frame. For sound, unlock a shared `CooperAudio` on a user
gesture, call `audio.playAction(action)` for the start cue, and pass `audio`
to the player for timed paw strikes.

The browser module's `mountCooperAnimation(canvas, options)` uses the same
player. Its controller exposes `configure`, `seek` and `destroy`. Use
`drawCooperStrip(canvas, action, direction, coat)` to draw a transparent
strip and get its `frameWidth` and `frameHeight`.

Use `actions.pawBoth.duration * pawContact` to time a sound or effect to the landing. The exported `pawContact` fraction applies to all three paw actions.

Available actions are `idle`, `walk`, `run`, `sit`, `lieDown`, `sleep`, `wake`, `pawLeft`, `pawRight`, `pawBoth`, `meow`, `loading`, `roll`, `purr360`, `spinFall` and `stretch`. The exported `actions` object contains timing and frame counts. For an existing Canvas loop, call `drawCooper(ctx, { action, direction, time })`.

The package exports ES modules, CommonJS and TypeScript declarations, with React externalized. DOM-free imports and initial server rendering produce the canvas markup; browser interaction starts on mount. In frameworks that separate server and client components, render Cooper inside your client boundary.

For maintainers, see the [Cooper documentation](https://github.com/johnson7543/design/blob/main/docs/cooper/README.md) and [release procedure](https://github.com/johnson7543/design/blob/main/docs/cooper/releasing.md).

## License

MIT. See [LICENSE](LICENSE).
