"""Check exported strips independently of the Blender cache and print a pose sheet."""
from pathlib import Path
import json
import math
from zipfile import ZipFile

from PIL import Image, ImageFont, ImageDraw
from skeleton import overlay, project

root = Path("artifacts/cooper/dist/blender/sprites")
rows = json.loads((root / "manifest.json").read_text())
rig = json.loads((root / "rig.json").read_text())


def check_joints(model, row, i, frame):
    points = list(project(model, row, i, frame.size))
    assert len(points) == len(model["names"]) == 35
    for name, (x, y) in zip(model["names"], points):
        assert 0 < x < frame.width and 0 < y < frame.height, (row["file"], i, name)
        assert frame.getpixel((int(x), int(y)))[3] >= 12, (row["file"], i, name, "off silhouette")


actions = list(dict.fromkeys(row["clip"] for row in rows))
assert len(actions) == 16
assert len(rows) == len(actions) * 8
assert {row['file'] for row in rows} == {file.name for file in root.glob('*.png')}
sheet = Image.new('RGB', (8 * 204, len(actions) * 204), '#d8e5f0')
ink = ImageDraw.Draw(sheet)
font = ImageFont.load_default(size=14)
for line, clip in enumerate(actions):
    group = [row for row in rows if row["clip"] == clip]
    assert {row["dir"] for row in group} == set(range(8))
    assert len({(r['frames'], r['fps'], r['loop']) for r in group}) == 1
    for row in group:
        w, h, count = row["frameWidth"], row["frameHeight"], row["frames"]
        assert w * count <= 8192 and row["fps"] > 0 and math.isfinite(row["fps"])
        assert abs(h/w - rows[0]['frameHeight']/rows[0]['frameWidth']) < .005
        with Image.open(root / row["file"]) as source:
            assert source.mode == "RGBA" and source.size == (w * count, h)
            strip = source.convert("RGBA")
        unique = set()
        for i in range(count):
            frame = strip.crop((i*w, 0, (i+1)*w, h))
            check_joints(rig, row, i, frame)
            box = frame.getbbox()
            assert box and min(box[:2]) > 0 and box[2] < w and box[3] < h, (row, i, box)
            unique.add(frame.tobytes())
            if i == {"idle": 0, "walk": 2, "run": 10, "roll": 7, "spinFall": 34, "purr360": 9}.get(clip, count // 2):
                frame.thumbnail((204, 196), Image.Resampling.LANCZOS)
                sheet.paste(frame, (row['dir']*204 + (204-frame.width)//2, line*204+(204-frame.height)//2), frame)
        assert len(unique) > count / 2, (row, len(unique))
    ink.text((10, line*204+1), clip, font=font, fill='#1f3a52')
folder = Path("artifacts/cooper/dist")
folder.mkdir(parents=True, exist_ok=True)
sheet.save(folder / "cooper-poses.png")

# Verify the playground's larger sheets and assemble a short transparent loop
# directly from the same frames for viewers without a web server.
animated, durations, gait, steps = [], [], [], []
for row in rows:
    action = row["clip"]
    if row["dir"] and action not in ("idle", "walk", "run", "pawLeft", "pawRight", "pawBoth", "stretch"):
        continue
    with Image.open(root / "play" / f"{action}-{row['dir']}.webp") as preview:
        cols, lines = 8, math.ceil(row["frames"] / 8)
        w, h = preview.width // cols, preview.height // lines
        assert (w * cols, h * lines) == preview.size and preview.mode == "RGBA"
        for i in range(row["frames"]):
            x, y = (i % cols) * w, (i // cols) * h
            frame = preview.crop((x, y, x+w, y+h))
            assert frame.getbbox()
            if row["dir"] == 2 and action == "walk":
                gait.append((frame, overlay(frame, rig, row, i)))
                ms = 1000 / row["fps"]
                steps.append(round((i+1) * ms) - round(i * ms))
            if row["dir"] == 0 and action in ("idle", "pawLeft", "stretch", "meow"):
                animated.append(frame)
                ms = 1000 / row["fps"]
                durations.append(round((i+1) * ms) - round(i * ms))
animated[0].save(folder / "cooper.webp", save_all=True, append_images=animated[1:],
                 duration=durations, lossless=True, method=3, loop=0)
print(f"Verified {len(rows)} strips, {sum(row['frames'] for row in rows)} frames.")

# Keep both sides of the gait comparison on a shared baseline throughout the loop.
left, top, right, bottom = zip(*(image.getbbox() for pair in gait for image in pair))
region = min(left)-26, min(top)-26, max(right)+26, max(bottom)+26
width, height = region[2]-region[0], region[3]-region[1]
pairs = []
for pair in gait:
    scene = Image.new('RGB', (width * 2, height), '#d8e5f0')
    for index, image in enumerate(pair):
        crop = image.crop(region)
        scene.paste(crop, (index*width, 0), crop)
    pairs.append(scene)
pairs[2].save(folder / 'cooper-rig.png')
pairs[0].save(folder / 'cooper-rig.webp', save_all=True, append_images=pairs[1:],
              duration=steps, lossless=True, method=3, loop=0)

# Check the second edition directly from its ZIP. The gallery is at the native
# pixel size of the cursor, with independent loops and short pauses between taps.
gallery = [('idle', 1), ('run', 2), ('meow', 0), ('pawBoth', 7), ('stretch', 2), ('sleep', 0)]
samples = {}
with ZipFile(folder / 'cooper-cursor.zip') as archive:
    cursors = json.loads(archive.read('manifest.json'))
    cursor_rig = json.loads(archive.read('rig.json'))
    assert dict(cursor_rig, crop=rig['crop']) == rig
    assert len(cursors) == len(rows) and len(archive.namelist()) == 2 + len(rows)
    for row in cursors:
        w, h, n = row['frameWidth'], row['frameHeight'], row['frames']
        assert (w, h) == (337, 220) and row['coat'] == 'cooper'
        model = next(r for r in rows if r['file'] == row['file'])
        assert all(row[k] == model[k] for k in ('clip', 'dir', 'frames', 'fps', 'loop'))
        key = (row['clip'], row['dir'])
        with archive.open(row['file']) as stream, Image.open(stream) as sprite:
            assert sprite.size == (n*w, h) and sprite.mode == 'RGBA'
            strip = sprite.copy()
        for i in range(n):
            frame = strip.crop((i*w, 0, (i+1)*w, h))
            check_joints(cursor_rig, row, i, frame)
            l, t, r, b = frame.getbbox()
            assert min(l, t, w-r, h-b) > 0, (key, i, frame.getbbox())
            if key in gallery:
                samples.setdefault(key, []).append(frame.crop((38, 0, 299, h)))

montage, times = [], []
for i in range(120):
    stage = Image.new('RGB', (3*261, 2*220), '#d8e5f0')
    elapsed = i / 30
    for j, key in enumerate(gallery):
        art = samples[key]
        phase = [(i+88)%120/120, (i*9/120+.14) % 1, (elapsed-.65)/1.1,
                 ((elapsed+.12) % 2-1.06)/.52, (elapsed-.21)/2.8, i/120][j]
        frame = art[max(0, min(len(art)-1, int(phase*len(art))))]
        stage.paste(frame, (j%3*261, j//3*220), frame)
    montage.append(stage)
    times.append(round((i+1)*1000/30) - round(i*1000/30))
montage[36].save(folder / 'cooper-cursor.png')
montage[0].save(folder / 'cooper-cursor.webp', save_all=True, append_images=montage[1:],
                duration=times, lossless=True, method=3, loop=0)
print("Verified all cursor frames and saved the 4-second gallery.")
