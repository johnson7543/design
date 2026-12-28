# @johnson7543/cooper

Cooper is an animated Canvas 2D cat for React 19. Use Cooper as the mouse cursor for your app, give the cat a playground with yarn, or play individual animations. The renderer, poses and sound effects are bundled locally.

## Install

In the Design app, open Cooper, select Export and download `cooper.tgz`. In a React 19 app, run this command from the directory containing the download.

```sh
npm install ./cooper.tgz
```

In the Design workspace, `npm run pack:cooper` writes that archive to `artifacts/cooper/dist/`. The workspace itself can import the package by name after building it.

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

| Input | Cooper's reaction |
| --- | --- |
| Move slowly or quickly | Walk or run in the direction of travel |
| Left, right or middle click | Swat with the left paw, right paw or both paws. Ctrl-click also uses the right paw. |
| Drag with the primary button | Hold on with both front paws until release, including during native drag-and-drop |
| Scroll down or right, up or left | Roll head over heels, forward for down or right and backward for up or left. Reverse mid-roll to unwind. |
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

`useCooper()` returns the provider's `mode`, `enabled` setting and a `command(action)` function. Commands affect the visible cursor. Pointer movement and animation frames stay outside React state.

Cooper covers the current document, including controls rendered through portals. Touch and pen input, forced colors, form fields, editable content, native dialogs, embedded frames, specialized CSS cursors and dedicated Cooper playgrounds retain their own behavior. Add `data-cooper-cursor="native"` to any element to opt its subtree out. The app's cursor is restored when the provider unmounts.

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

Both components accept `className`, `style` and standard canvas accessibility attributes. Size the canvas with CSS. Keep the interactive area separate from scrolling content since it handles touch drags and wheel input. Audio starts after user input.

Move to walk or run. Click, right-click or middle-click to use one or both paws. Drag the yarn, scroll to roll, or shake the pointer. On touch, use tap, long press, three-finger tap and two-finger swipe. Focus the canvas for arrow keys, Space, L to load, B for bones, M to mute, + or − for volume and Escape to reset.

## Animation and custom timelines

```tsx
import { CooperAnimation } from '@johnson7543/cooper';

export function WalkingCat() {
  return <CooperAnimation action="walk" direction={2} style={{ width: 200 }} />;
}
```

`CooperAnimation` loops one `action` without gestures, sound or yarn. Use `paused` to hold a pose, or supply `time` in seconds to control every frame. It accepts `bones`, `coat` and `reducedMotion`. The default direction is down. Directions 0 through 7 turn from down through right, up and left. Fractional values interpolate between them.

Available actions are `idle`, `walk`, `run`, `sit`, `lieDown`, `sleep`, `wake`, `pawLeft`, `pawRight`, `pawBoth`, `meow`, `loading`, `roll`, `purr360`, `spinFall` and `stretch`. The exported `actions` object contains timing and frame counts. For an existing Canvas loop, call `drawCooper(ctx, { action, direction, time })`.

The package exports ES modules, CommonJS and TypeScript declarations. Server rendering produces the canvas markup. Browser interaction starts on mount.
