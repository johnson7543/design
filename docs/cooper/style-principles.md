# Cooper style principles

Status: Active interface contract<br>
Scope: The procedural Canvas character, app cursor, `/cooper` and the offline playground

[Back to the Cooper documentation index](README.md)

## Intent

Follow the [Cat Cursor reference](https://www.catcursor.space/)
for the compact body, full cheeks, pointed ears and tapered tail. A thin white
border follows the whole silhouette. Use solid fur for the ears and paws.
Reserve subtle creases for overlaps along the cheeks, limbs and tail. Omit
them in small thumbnails.

Two hollow gold rings are the only marks on the resting face. Use curved
lids for blinks, purrs and sleep. Show the mouth, tongue and two upper fangs
only during a meow or a waking yawn. Keep the rings readable at cursor size.

Turn continuously in the playground. Use the same rig at all eight compass
angles to preserve the asymmetric tail and paw movements. At rest and at
a walk, carry the tail high with a soft hook that sweeps behind the ears
in front view. Trail it low in a run and curl it along the floor when seated.
A cocoa coat with blue eyes is available as a one-click preview. Keep black
as the default.

Leave a gap between the standing front paws. Dip the shoulders and keep
three paws planted for a single swat. When leaping, gather the hind feet,
spread both front paws on the lift and draw them in for the strike.
Land about 40% of the way through the action, then let the shoulders rebound.
Time the sound, yarn movement and impact marks to the landing. Keep the meow balloon, rising
Zs, purr hearts and dizzy stars upright. Place the loading light on the
forehead so it follows the head and fades from view as Cooper turns away.
Leave room for the full reach of each effect, including the side angles.

## Layout and responsive behavior

Use the [shared demo layout](../global-standards/demo-ui.md). Keep the header
and playground controls outside the pointer surface. Use the same Spring
sky and radial gradient as Pullground Classic for Playground and Cursor.
Center Cooper with the yarn to the right. Draw both and their shadows on
the transparent canvas. Keep shadows, props and the background out of the
transparent strip downloads. Place the twelve illustrated
actions below the mode switch, coat control and Export in four columns. Use three
columns at 640 px and below. At heights up to 500 px let actions scroll in
a single row to leave room for the cat.

In Cursor, keep a separate [seated Cooper](../../src/cooper/WatchingCooper.tsx)
in the center of the stage. Turn the head toward the pointer, letting the
shoulders follow. Keep the cat seated through cursor actions. Share the
coat and skeleton settings. Freeze the pose for reduced motion and Export.
Place **Replace cursor**, **Beside cursor** and the size slider above the
four actions in the shared panel. Start the cursor at 144 px and let the
slider adjust just the cursor from 40 to 256 px. At 640 px and below the
slider gets its own row.
The live pointer can cross the header, stage and panel. For touch, keyboard
and reduced motion, show a smaller sample with a point or arrow at the
lower right of the seated cat. Below 420 px, shorten
Playground to Play and omit the view icons. At heights up to 370 px,
let the cursor preview and panel scroll together.

The inspector fits the preview above the horizontal filmstrip and lower panel.
At 640 px and below use compact controls and a smaller strip. Below 380 px
keep the labels and omit optional choice icons. At heights up to 500 px the
inspector scrolls vertically. Only the filmstrip scrolls horizontally.

## Component contracts

| Component | Contract |
| --- | --- |
| [React components](../../packages/cooper/src/Cooper.tsx) | The interactive canvas fills the host width and defaults to 360 px tall. Standalone animation uses a 20 by 19 cell. Both allow host sizing and preserve a transparent backdrop. Keep the Spring stage, controls and dialog in the demo. |
| [App cursor](../../packages/cooper/src/cursor.ts) | Mount a single fixed, transparent canvas outside the app layout. In Replace mode let Cooper follow the gold point and strike it with the selected paw. Keep the point at the exact mouse coordinates and enlarge it over links and buttons. Beside mode leaves room for the native pointer. Keep Cooper in view near the viewport edges. |
| [Playground](../../src/cooper/Playground.tsx) | Follow the pointer or touch drag in eight directions. Select the active action and switch Rest to Wake during a nap. Animate thumbnails on hover and keyboard focus. Show touch labels for coarse pointers. |
| [Drawing](../../packages/cooper/src/canvas/draw.ts) | Compute poses from time, project at 22 degrees and draw the merged silhouette, depth-tested creases, facial features and action effects. Scale the backing buffer with device pixel ratio. |
| [Skeleton](../../packages/cooper/src/canvas/ink.ts) | Show the solved joint chains, knees and tail in both modes. Show the chains in the filmstrip. Keep the inspection overlay out of PNG exports. |
| [Inspector](../../src/cooper/Inspector.tsx) | Choose an action, compass direction, speed and backdrop. Show the active thumbnail, frame counter, duration and drawing mode or joint count. Bounds marks the transparent cell and bottom-center anchor. |
| [Preview](../../src/cooper/Preview.tsx) | Recompute each thumbnail and main preview with the same drawing function. The filmstrip represents fixed samples of a continuous animation. |
| [Export](../../src/cooper/ExportDialog.tsx) | Pause the underlying view. Open on React with an installable archive and an example for the current mode. Offer a standalone module under JavaScript. Use shared Copy and Wrap actions for both. Under PNG, preview the selected pose and offer a ZIP of its strip or all 128 views. |

## Interaction, accessibility, and motion

`CooperProvider` covers the current document. Observe mouse events passively
and keep the overlay out of focus order, hit testing and the accessibility
tree. Default to `replace`. Switching to `beside` restores the native
pointer and clears the gold point immediately, including under a stationary
mouse. Keep the current animation and size while switching modes.
Smooth the pointer speed and keep the stride in phase when switching between
walking and running. Quicken the run as the pointer travels more body lengths
per second, up to 4.6 strides per second. Keep the Inspector at 0.44 seconds
per stride at 1×. Left, right and middle clicks swat with the corresponding
paws. Hold a stretch during primary-button drags over five pixels and browser
drag-and-drop. Keep the front paws extended while the head and tail move.
Release on pointer up, drop or drag end.
Scroll down or right to roll forward, up or left to roll backward.
Face the viewer and tuck the chin, paws and tail for a head-over-heels turn.
Stay tucked between turns. Reverse mid-roll to unwind from the current pose.
A gentle shake triggers a purr and a hard shake ends in a sideways fall.
Volume keys delivered by the browser trigger a meow. The provider is silent
by default. The demo shares its sound control with Playground.
The provider preserves native text editing, custom cursors, dragging, menus
and scrolling. The Cooper demo suppresses the browser menu on right-click
or Ctrl-click so the right paw can swat uninterrupted. Keep the menu
available in Export for copying code.
Keep touch, pen, forced colors and reduced motion on the system pointer.
An explicit `data-cooper-cursor="native"` also preserves the host pointer.
Hide the overlay on Tab, blur and document exit. Disable it
during Export. Clean up cursor styling, animation and listeners on unmount.

The following interaction table applies to the dedicated playground.

Use a clamped time step of at most 50 ms. Turn along the shortest arc and
blend motion targets before solving the knees and elbows. Keep the tail above
the floor. Match the stride to distance travelled. Use a four-beat walk with
at least two paws planted. In a run, push off with the left then right hind
paw. Lengthen the spine in flight and land on the right then left forepaw.
Gather all four paws under the belly in a second, tucked flight. Lift the
head on the long reach and let the tail follow the hips with a delay.
Render the face on the skull surface so the far eye disappears as Cooper
turns away.

Each gesture has a button in the action panel. Stretch is also available
independently of the ball. The playground handles input within the page.

| Action | Mouse or keyboard | Touch |
| --- | --- | --- |
| Walk and run | Move the pointer or focus the stage and press arrow keys. Distant targets trigger a run. | Drag one finger. |
| Left paw | Left click | Tap |
| Right paw | Right click or Ctrl-click | Hold for 480 ms or tap with two fingers |
| Both paws | Middle click, Space or Enter on the stage | Tap with three fingers |
| Drag yarn | Drag the ball to stretch, flick to release or click to bat it. | Drag, flick or tap the ball. |
| Load | Press L to start or stop loading. It clears after four seconds. | Tap Load to toggle. |
| Roll | Scroll down or right for a forward somersault, up or left for a backward one. Wheel speed controls playback. | Swipe with two fingers. |
| Volume and meow | Select Volume to meow and reveal the slider. Use +, − or volume keys delivered by the browser. | Tap Meow or adjust the slider. |
| Purr | Shake the pointer gently back and forth. | Make gentle reversals with one finger. |
| Dizzy tumble | Shake quickly with wider strokes. | Make fast, wide reversals. |
| Rest and wake | Stay still or select Rest. Move to wake. | Tap Rest, then tap or drag to wake. |

In the playground and on the live cursor Cooper faces forward after half a second, sits after one
second, starts lying down at 2.2 seconds and sleeps at the end of that action.
Ignore cursor jitter under five pixels during a nap. A large move shortens
the wake animation. During a full wake, yawn, stretch and shake the head
before standing still. Escape returns to idle.
The speaker button and M mute or restore in-page sound. Unlock sound on
user interaction and remember volume locally where storage is available.

Press B to toggle bones. Stepping or scrubbing pauses playback. Preview at
0.25×, 0.5× or 1×. Reduced motion keeps looping poses and thumbnails still,
places Cooper directly by the target and suppresses automatic rest transitions
and yarn inertia. Explicit actions and Inspector playback remain available.

## Implementation checklist

- Review the generated pose sheet and check each side of the paw gestures.
- Run the [asset and browser checks](README.md) and `npm run smoke:demo-ui`.
- Check pointer, keyboard and touch, export focus return, reduced motion and
  the dark stage at 1440×900, 390×844 and 320×568.
- Keep [color mappings](color-mappings.md) aligned with the model and preview.
