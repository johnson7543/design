"""Pack turntables with one pivot, lossless RGBA strips and a cursor-size edition."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path

from zipfile import ZipFile
from PIL import Image
from illustration import CURSOR_SIZE, OFFSET, TILE, accents, cursor, outline

DIRECTIONS = ("down", "down-right", "right", "up-right", "up", "up-left", "left", "down-left")


def cells(path):
    with Image.open(path) as sheet:
        size = sheet.width // 4
        if sheet.size != (4 * size, 2 * size) or sheet.mode != "RGBA":
            raise ValueError(f"Expected a transparent 4 by 2 turntable at {path}")
        for direction in range(8):
            x, y = direction % 4 * size, direction // 4 * size
            yield sheet.crop((x, y, x + size, y + size))


def project(markers, direction):
    return {name: coords[direction] for name, coords in markers.items()}


def bounds(job):
    path, clip, t, markers = job
    boxes = []
    for direction, cell in enumerate(cells(path)):
        box = cell.getbbox()
        if not box or min(box[:2]) == 0 or max(box[2:]) >= cell.width:
            raise ValueError(f"Empty or clipped render at {path}, direction {direction}")
        # The geometry expands when inked. Measure graphic accents separately,
        # including the rays that can reach beyond the tail or the foot plane.
        l, top, r, b = box
        stroke = round(cell.width * .023)
        boxes.append((l-stroke, top-stroke, r+stroke, b+stroke))
        if clip.startswith('paw') or clip in ('sleep', 'lieDown', 'wake', 'purr360', 'spinFall', 'loading', 'meow'):
            layer = Image.new('RGBA', cell.size)
            marks = accents(layer, clip, direction, t, project(markers, direction)).getbbox()
            if marks:
                boxes.append(marks)
    return (cell.width, min(b[0] for b in boxes), min(b[1] for b in boxes),
            max(b[2] for b in boxes), max(b[3] for b in boxes))


def shared_crop(boxes):
    sizes, left, top, right, bottom = zip(*boxes)
    size, = set(sizes)
    pad = round(.023*size)
    edge = min(min(left), size - max(right)) - pad
    return edge, min(top)-pad, size-edge, max(bottom)+pad


def pack(job):
    clip, paths, seconds, loop, box, markers, output, cursor_dir = job
    count = len(paths)
    width = min(256, 8192 // count // 4 * 4)
    aspect = (box[3] - box[1]) / (box[2] - box[0])
    height = round(width * aspect)
    strips = [Image.new('RGBA', (width * count, height)) for _ in DIRECTIONS]
    cursor_w, cursor_h = CURSOR_SIZE
    cursors = [Image.new('RGBA', (cursor_w * count, cursor_h)) for _ in DIRECTIONS]
    # The playground draws at nearly twice the export resolution. Store each
    # enlarged animation losslessly in a grid at most 4096 pixels across.
    full_w, full_h = 512, round(512 * aspect)
    views = 8 if clip in ("idle", "walk", "run", "pawLeft", "pawRight", "pawBoth", "stretch") else 1
    previews = [Image.new("RGBA", (8 * full_w, ((count + 7) // 8) * full_h)) for _ in range(views)]
    for frame, path in enumerate(paths):
        t = frame / (count if loop else count - 1)
        for d, cell in enumerate(cells(path)):
            points = project(markers[frame], d)
            sticker = accents(outline(cell), clip, d, t, points)
            l, top, r, b = sticker.getbbox()
            if min(l - box[0], top - box[1], box[2] - r, box[3] - b, l, top, cell.width-r, cell.height-b) < 3:
                raise ValueError(f"Clipped art in {clip} frame {frame} dir {d}: {sticker.getbbox()} in {box}")
            full = sticker.crop(box)
            if d < views:
                enlarged = full.resize((full_w, full_h), Image.Resampling.LANCZOS)
                previews[d].paste(enlarged, ((frame % 8) * full_w, (frame // 8) * full_h))
            strips[d].paste(full.resize((width, height), Image.Resampling.LANCZOS), (frame * width, 0))
            cursors[d].paste(cursor(sticker, d, points), (frame * cursor_w, 0))

    records = []
    for direction, (name, strip) in enumerate(zip(DIRECTIONS, strips)):
        file = f"cooper_{direction}_{name}_{clip}.png"
        if direction < views:
            previews[direction].save(output / "play" / f"{clip}-{direction}.webp", lossless=True, method=3)
        strip.save(output / file, compress_level=7)
        cursors[direction].save(cursor_dir / file, compress_level=7)
        records.append(dict(petId="cooper", dir=direction, dirName=name, clip=clip, file=file,
                            frameWidth=width, frameHeight=height, frames=count,
                            fps=count / seconds, loop=loop))
    print(f"Packed {clip}", flush=True)
    return records


def cursor_archive(folder, archive_path, rig):
    rows = json.loads((folder / "manifest.json").read_text())
    # The turntable scales the uncropped square and centres it in a wider cell.
    # Express the cell edges in the original camera pixels, as in the PNG pack.
    scale = rig["size"] / TILE
    crop = [-OFFSET * scale, 0, (CURSOR_SIZE[0] - OFFSET) * scale, CURSOR_SIZE[1] * scale]
    (folder / "rig.json").write_text(json.dumps(dict(rig, crop=crop), separators=(",", ":")) + "\n")
    with ZipFile(archive_path, 'w') as archive:
        for file in ["manifest.json", "rig.json", *(r["file"] for r in rows)]:
            archive.write(folder / file, file)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, default=Path("scratch/cooper/frames"))
    parser.add_argument("--output", type=Path, default=Path("artifacts/cooper/dist/blender/sprites"))
    parser.add_argument("--cursor-dir", type=Path, default=Path("scratch/cooper/cursor"))
    parser.add_argument("--archive", type=Path, default=Path("artifacts/cooper/dist/cooper-cursor.zip"))
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--rig-only", action="store_true", help="Update joint projection for the existing turntables")
    args = parser.parse_args()
    clips = json.loads((args.input / "clips.json").read_text())
    markers = json.loads((args.input / "markers.json").read_text())
    paths = {clip: [args.input / clip / f"{i:03}.png" for i in range(count)]
             for clip, (count, _, _) in clips.items()}
    args.output.mkdir(parents=True, exist_ok=True)
    args.cursor_dir.mkdir(parents=True, exist_ok=True)
    args.archive.parent.mkdir(parents=True, exist_ok=True)
    (args.output / "play").mkdir(exist_ok=True)
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        measurements = [(path, clip, i / (count if loop else count-1), markers[f"{clip}:{i}"])
                        for clip, (count, _, loop) in clips.items() for i, path in enumerate(paths[clip])]
        crop = shared_crop(pool.map(bounds, measurements))
        print("Shared crop", crop, flush=True)
        rig = json.loads((args.input / "joints.json").read_text())
        rig["crop"] = crop
        if any(not frame for frames in rig["clips"].values() for frame in frames):
            raise ValueError("The skeleton needs a complete set of poses")
        (args.output / "rig.json").write_text(json.dumps(rig, separators=(",", ":")) + "\n")
        if args.rig_only:
            if (args.cursor_dir / "manifest.json").exists():
                cursor_archive(args.cursor_dir, args.archive, rig)
            return
        jobs = [(clip, paths[clip], duration, loop, crop,
                 [markers[f"{clip}:{i}"] for i in range(count)], args.output, args.cursor_dir)
                for clip, (count, duration, loop) in clips.items()]
        manifest = [item for group in pool.map(pack, jobs) for item in group]
    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    cursors = [dict(row, coat=row["petId"], frameWidth=CURSOR_SIZE[0], frameHeight=CURSOR_SIZE[1])
               for row in sorted(manifest, key=lambda r: r['dir'])]
    (args.cursor_dir / "manifest.json").write_text(json.dumps(cursors, indent=2) + "\n")
    cursor_archive(args.cursor_dir, args.archive, rig)
    print(f"Packed {len(manifest)} strips per edition with {sum(row['frames'] for row in manifest)} frames.")


if __name__ == "__main__":
    main()
