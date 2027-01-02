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

Turn continuously on the live cursor. Use the same rig at all eight compass
angles to preserve the asymmetric tail and paw movements. At rest and at
a walk, carry the tail high with a soft hook that sweeps behind the ears
in front view. Trail it low in a run and curl it along the floor when seated.
Use the package's default black coat in both views, all thumbnails, PNG
exports and the [React example](../../examples/cooper-consumer/App.tsx).
Keep coat selection in the package API.

Leave a gap between the standing front paws. Dip the shoulders and keep
three paws planted for a single swat. When leaping, gather the hind feet,
spread both front paws on the lift and draw them in for the strike.
Land about 40% of the way through the action, then let the shoulders rebound.
Keep the body facing the current direction through the lift and strike.
In Replace mode use the projected landing position of the striking paw,
or the midpoint of both paws, to align the swat with the gold point where
there is room. Center the impact marks on that same position.
Time the sound, yarn movement and impact marks to the landing. Keep the meow balloon, rising
Zs, purr hearts and dizzy stars upright. Place the loading light on the
forehead so it follows the head and fades from view as Cooper turns away.
Leave room for the full reach of each effect, including the side angles.

## Layout and responsive behavior

Use the [shared demo layout](../global-standards/demo-ui.md). The hosted
and offline demos open in **Cursor**. Keep the title, `Canvas 2D` tech badge
and `Inspired by` credit popover on the left of the header, and the GitHub
link plus **Cursor** / **Playground** view switcher on the right. Keep the
view switcher out of the bottom panel. In **Cursor**, place **Replace cursor**
and **Beside cursor** on the left of the bottom panel's first row and the
bones, sound and Export buttons on the right; in **Playground**, place the
**Actions** heading on the left of that row and the bones, sound and Export
buttons on the right. Keep the row on one line. Open the volume slider above the sound
button, or below it when the panel scrolls. Hide the hint or caption while
the slider is open and reserve its space so Cooper stays in place. Use
the same Spring sky and radial gradient as Pullground Classic.

In Cursor, keep a separate [seated Cooper](../../packages/cooper/src/CooperWatcher.tsx)
in the center of the stage. Turn the head toward the pointer, letting the
shoulders follow. Keep the cat seated through cursor actions. Share the
skeleton setting with the cursor. Freeze the pose for reduced motion and Export.
Give the size slider a full row below the top action row, with the pixel value,
percentage and a reset button. Use the package limits of 32 and 256 CSS
pixels. The default of 144 px represents 100%. Round the displayed
percentage only. Reset is disabled at the default. Keep the seated Cooper
at the same size. Short landscape layouts can scroll the panel while the stage
stays visible.

Below the slider, show the **Cursor playbook** as two columns of
gesture and animation pairs. Use the same 16 animation names as Playground.
Highlight the current row from the provider's `onPose` callback and clear
the highlight when the cursor hides. Keep the rows read-only and out of the
tab order. A click anywhere in the list is an ordinary cursor gesture.
Keep manual animation selection in Playground.

The live pointer can cross the header, stage and panel. For touch, keyboard,
native controls and reduced motion, show the package's `CooperAnimation`
with a point or arrow at the lower right of the seated cat. Fit this sample
proportionally to the available space on small screens. Carry the last live
heading into the sample. Use the nearest compass direction for the cursor's
PNG strip. Always supply the
original pixel value to the live provider and export examples.

Place three [yarn balls](../../packages/cooper/src/CooperYarnBalls.tsx)
around the seated Cooper, clear of the header, controls and lower-right
sample. Make each a real button with a target at least 44 px across. A
click bats the ball on the paw strike. Dragging keeps the original grab
point under the pointer. A flick rolls the ball until friction stops it.
Balls rebound off one another and the stage edges. A slow release leaves
the ball in place. Support touch, Space, Enter and arrow-key movement.
With reduced motion, clicks step the ball directly and drags have no
inertia. Freeze the balls for Export. Keep them out of Playground and
the default provider.

In **Playground**, center a single fixed drawing cell above the controls.
Show all 16 actions in four rows of four, followed by the eight-way compass
on the left and playback controls on the right. Keep the direction independent
of the action. Use that direction for every action thumbnail, hover preview
and filmstrip frame. On Spring, use contact shadows to ground the paws. Light,
Dark and Checker show the unshaded cell. Keep the caption short and show
the frame counter beside the timeline. Always show the horizontal filmstrip
above the panel. Place the Background picker below the timeline. Keep
shadows and bones out of PNGs.

Below 480 px, keep all action labels and hide their thumbnails. At short
heights, hide the caption and let the panel scroll independently so the
cat and filmstrip stay visible when scrolling to the compass.

## Component contracts

| Component | Contract |
| --- | --- |
| [React components](../../packages/cooper/src/Cooper.tsx) | The interactive canvas fills the host width and defaults to 360 px tall. Standalone animation uses a 20 by 19 cell. Both allow host sizing and preserve a transparent backdrop. Keep the Spring stage, controls and dialog in the demo. |
| [App cursor](../../packages/cooper/src/cursor.ts) | Mount a single fixed, transparent canvas outside the app layout and promote it into the browser Top Layer (`popover="manual"`) when supported so Cooper renders above native `<dialog>` modals and `[popover]` overlays. In Replace mode let Cooper follow the gold point and strike it with the selected paw. Keep the point at the exact mouse coordinates and enlarge it over links and buttons. Beside mode leaves room for the native pointer. Keep Cooper in view near the viewport edges. |
| [Seated watcher](../../packages/cooper/src/watcher.ts) | Export both `CooperWatcher` (React) and `mountCooperWatcher` (standalone JS) so host apps can mount the seated cat independently of the app cursor. Track pointer movement across the window with eyes, head and shoulders, freeze on `paused` or reduced motion, and restore canvas dimensions on destroy. |
| [Playground](../../src/cooper/Playground.tsx) | Play the chosen action in place. Mouse movement, clicks on the stage and touch drags leave the selection alone. Keep the action and direction when switching views. Animate thumbnails on hover or keyboard focus. |
| [Drawing](../../packages/cooper/src/canvas/draw.ts) | Compute poses from time, project at 22 degrees and draw the merged silhouette, depth-tested creases, facial features and action effects. Scale the backing buffer with device pixel ratio. |
| [Skeleton](../../packages/cooper/src/canvas/ink.ts) | Show the solved joint chains, knees and tail in both views. Show the chains in the filmstrip. Keep the inspection overlay out of PNG exports. |
| [Playground inspection tools](../../src/cooper/Inspector.tsx) | Choose the direction, speed and backdrop. Keep the selected thumbnail in view and in sync with the timeline. Show the frame counter, duration and optional joint count. |
| [Preview](../../src/cooper/Preview.tsx) | Use the package player for every preview and thumbnail. Keep cursor tracking, poses, timing and drawing inside the package. The filmstrip represents fixed samples of a continuous animation. |
| [Export](../../src/cooper/ExportDialog.tsx) | Pause the underlying view. Open on React with an installable archive and an example for the current mode. In Cursor view, let the code header switch between the app cursor (`CooperProvider` / `mountCooperCursor`) and the standalone seated watcher (`CooperWatcher` / `mountCooperWatcher`); keep Playground focused on `CooperAnimation` / `mountCooperAnimation`. Offer a standalone module under JavaScript. Use shared Copy and Wrap actions for both. Under PNG, preview the selected pose and offer a ZIP of its strip or all 128 views. |

## Interaction, accessibility, and motion

`CooperProvider` covers the current document. Observe mouse events passively
and keep the overlay out of focus order, hit testing and the accessibility
tree. Default to `replace`. Switching to `beside` restores the native
pointer and clears the gold point immediately, including under a stationary
mouse. Keep the current animation and size while switching modes.
On both the live cursor and interactive canvas, start each action from
Cooper's visible heading, including partial turns. Movement and dragging
steer him. Keep the heading after release and through idle, sit, lie down,
sleep and wake. Purr and Dizzy turn relative to that heading and finish
facing the original direction. An action that interrupts a spin starts
from the angle on screen.

In the cursor, accumulate two pixels of travel before steering so a small
hover shift cannot redirect a click. Move the click point on every event.
Follow the pointer in 2D cursor space with Cat Controller-style substepped
(`<= 6 ms`) elastic-leash pursuit, a 50 ms sliding pointer-velocity window,
velocity lead-ahead aiming for corners, and reverse-arc U-turn steering.
Steer heading with a critically damped second-order spring and 180° flip
hysteresis so Cooper turns smoothly along a consistent arc without
oscillating on reversals or staircase mouse jitter, and keep full display
frame rate whenever Cooper is moving, turning, blending or settling. Layer subtle secondary inertia from Cooper's simulated body velocity
(acceleration lean, turn banking, spring tail swish, head look-ahead and
independent eye-gaze tracking toward the pointer), and pin grounded paws in
world space with alternating step-in-place catch-up so turning in place or
stopping has no foot sliding. Drive walk/run/idle hysteresis (with stop
debounce, 22-degree perspective speed normalization and run-up delay) and
stride phase from Cooper's actual ground and turning speed, matching foot
positions when switching between walking and running and blending pose
transitions with C2 quintic Hermite inertialization (with 1.6× slower tail
decay). Quicken walking up to 3.5 strides per second and running up to 4.6
strides per second, dynamically stretching stride length up to 1.32× sideways
and 1.8× front-to-back as speed builds. At high sprint speeds beyond the base
run cadence, enter overdrive bounding: accelerate ground push-offs up to 1.45×,
stretch airborne flight phases toward 2.7 cycles per second for hang-time, and
lift Cooper higher off the ground while softening his shadow (with subtle hops
on sharp high-speed turns and fast wakes). Keep the Playground run at 0.44
seconds per stride at 1×. Clamp Cooper smoothly at all four viewport edges
without snapping. Left, right and middle clicks swat with the corresponding
paws and emit a brief hollow floor ring at impact in Replace mode. Layer
`meow` and the forehead `loading` light over movement so Cooper can vocalize
or show loading progress without halting his stride.

On the cursor and interactive canvas, layer paw swats over `idle`, `walk` and
`run` so Cooper keeps striding and turning along the shortest arc when you
click around while moving, while stationary swats play the full-body gesture.
Let every swat land even during rapid clicks or taps and queue up to three
follow-up swats (replacing the last queued slot if flooded) so rapid combos
stay responsive without building an unbounded backlog. Measure the smoothed
interval between consecutive clicks or taps to scale swat speed continuously
from 1× up to 2.2× pre-hit (with 1.25× post-hit recovery, and at least 1.7×
while follow-ups are queued). Right after contact (`pawContact + 0.08`),
chain queued swats smoothly into the next paw lift (`t = 0.10`) over a short
pose blend, then finish full recovery when the burst ends. Scale swat pose
blending and cursor-to-paw alignment with the active swat rate so rapid swats
stay crisp and hit the gold point. Pause longer than 0.65 s, drag, hide the
cursor or start a different action to reset the click cadence and clear any
pending swats. Never delay or filter the host app's clicks.

For primary-button drags and native drag-and-drop, show
**Run** while the item moves. Let brief left-clicks while moving finish
their swat instead of promoting small button-down travel into a drag; enter
drag immediately for native drag-and-drop and active `[data-dragging]`
targets past five pixels, immediately past 20 pixels from a stationary
press, or after holding past five pixels for 180 ms. Advance the stride by distance relative to Cooper's size, with the same cadence
limit as a free run. Drive the hind legs, hips and tail through an alternating
walk stride (never bounding both hind legs together) while holding both compact,
natural-length front paws raised steadily against the item with an upright tail
and open eyes so the grab point stays steady through turns. While actively
dragging a yarn ball, align Cooper to the ball's visual center and shared ground
plane so the raised paws hug its upper-back rim regardless of where it was
grabbed, and hide the Replace-mode gold point until release. After 130 ms without movement, settle
into **Stretch** in that same raised hold with the hind paws planted. Keep the last heading through pauses and tiny
pointer movements. Resume running as soon as the drag continues. In both
cursor modes, adjust Cooper's position at viewport edges without changing
the heading or grab point. Release on pointer up, drop or drag end.

Scroll down or right to roll forward, up or left to roll backward. Tuck
the chin, paws and tail for a head-over-heels turn. Stay tucked between
turns. Keep the same heading through reversals and landing. Reverse
mid-roll to unwind from the current pose.
A gentle shake triggers a purr and a hard shake ends in a sideways fall.
Volume keys delivered by the browser trigger a meow. The provider is silent
by default. The demo shares its sound control with Playground.
The provider preserves native text editing, custom cursors, dragging, menus
and scrolling. The Cooper demo suppresses the browser menu on right-click
or Ctrl-click so the right paw can swat uninterrupted. Keep the menu
available in Export for copying code.
Keep touch, pen, forced colors and reduced motion on the system pointer.
An explicit `data-cooper-cursor="native"` also preserves the host pointer.
Keep Cooper in place (without the gold point) when the pointer leaves the
browser or the window blurs so he stays and rests where you left him instead of
jumping back. Hide the overlay on Tab and hidden document. Keep the live cursor
active in the Top Layer over the Export dialog (yielding automatically over the
`cursor: text` code view) while freezing the background stage. Clean up cursor
styling, animation and listeners on unmount.

In Playground, play the selected action with the chosen direction. Walk
and Run animate in place. Selecting an action again replays it. Looping
clips repeat. A one-shot holds its final frame. Press Play to restart.
Changing direction preserves a manually paused frame. The strip and
timeline pause on seek. Use the arrow keys in the strip to step between
frames. The available speeds are ¼×, ½× and 1×. In reduced motion, show
a representative pose on selection until the user presses Play.

## Interactive package component

The following table applies to the separate `Cooper` and `mountCooper`
canvas with draggable yarn. The demo uses `CooperAnimation` for Playground.

Use a clamped time step of at most 50 ms. Turn along the shortest arc and
blend motion targets before solving the knees and elbows. Keep the tail above
the floor. Match the stride to distance travelled. Use a four-beat walk with
at least two paws planted. In a run, push off with the left then right hind
paw. Lengthen the spine in flight and land on the right then left forepaw.
Gather all four paws under the belly in a second, tucked flight. Lift the
head on the long reach and let the tail follow the hips with a delay.
Render the face on the skull surface so the far eye disappears as Cooper
turns away.

| Action | Mouse or keyboard | Touch |
| --- | --- | --- |
| Walk and run | Move the pointer or focus the stage and press arrow keys. Distant targets trigger a run. The walk command follows the current heading up to the canvas edge. | Drag one finger. |
| Left paw | Left click | Tap |
| Right paw | Right click or Ctrl-click | Hold for 480 ms or tap with two fingers |
| Both paws | Middle click, Space or Enter on the stage | Tap with three fingers |
| Drag yarn | Run with the ball and stretch when it stops. Flick to release or click to bat it. | Drag, flick or tap the ball. |
| Load | Focus the canvas and press L to toggle loading. It clears after four seconds. | Use a host control to trigger loading. |
| Roll | Keep Cooper's current heading. Scroll down or right for a forward somersault, up or left for a backward one. Wheel speed controls playback. | Swipe with two fingers along the same axes. |
| Volume and meow | Use +, − or volume keys delivered by the browser. | Use a host control to trigger a meow. |
| Purr | Shake the pointer gently back and forth. | Make gentle reversals with one finger. |
| Dizzy tumble | Shake quickly with wider strokes. | Make fast, wide reversals. |
| Rest and wake | Stay still to rest. Move to wake. | Tap or drag to wake. |

On the interactive canvas and the live cursor Cooper sits after one second,
starts lying down at 2.2 seconds and sleeps at the end of that action.
Ignore cursor jitter under five pixels during a nap. A large move shortens
the wake animation. During a full wake, yawn, stretch and shake the head
before standing still. Escape returns to idle.
The speaker button and M mute or restore in-page sound. Unlock sound on
user interaction and remember volume locally where storage is available.

Press B to toggle bones. In reduced motion, the interactive canvas places
Cooper directly by the target and suppresses automatic rest transitions
and yarn inertia. Explicit actions remain available.

## Implementation checklist

- Review the generated pose sheet and check each side of the paw gestures.
- Run the [asset and browser checks](README.md) and `npm run smoke:demo-ui`.
- Check pointer, keyboard and touch, export focus return, reduced motion and
  the dark stage at 1440×900, 390×844 and 320×568.
- Keep [color mappings](color-mappings.md) aligned with the model and preview.
