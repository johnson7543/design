"""Play Cooper in a truecolor terminal, optionally with inline Sixel graphics."""
import argparse
import json
from pathlib import Path
import re
import shutil
import sys
import time
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageColor
from skeleton import COLORS, overlay

ROOT = Path(__file__).resolve().parents[2]
SPRITES = ROOT / "artifacts/cooper/dist/blender/sprites"
BUNDLE = ROOT / "artifacts/cooper/dist"


def terminal_palette():
    # Fixed registers keep small details such as a profile eye from disappearing
    # when an adaptive palette spends its full budget on the shadow gradient.
    colors = [ImageColor.getrgb(c) for c in (
        "#000000", "#fffcfa", "#d8e5f0", "#fbbf24", "#8c2016", "#f3aa96",
        "#c38f95", "#4c3540", "#64585c", "#3f352b", "#0f172a", "#1e1b18",
    )]
    colors.extend(ImageColor.getrgb(c) for c in COLORS.values())
    def shades(a, b, steps):
        for i in range(1, steps):
            colors.append(tuple(round(x+(y-x)*i/steps) for x, y in zip(a,b)))

    ground = tuple(round(.72*v+.28*255) for v in ImageColor.getrgb("#d4d4d1"))
    colors.append(ground)
    shades(colors[0], colors[1], 14)
    shades(colors[0], colors[3], 6)
    shades(colors[0], colors[7], 3)
    shades(colors[1], colors[2], 4)
    shades(colors[11], ground, 12)
    result = Image.new('P', (1, 1))
    result.putpalette(bytes(channel for color in colors for channel in color))
    return result


PALETTE = terminal_palette()


def sequence(row, cursor, bones):
    rig = None
    if cursor:
        with ZipFile(BUNDLE / "cooper-cursor.zip") as pack:
            if bones:
                rig = json.loads(pack.read("rig.json"))
            rows = json.loads(pack.read("manifest.json"))
            row = next(r for r in rows if r["file"] == row["file"])
            with pack.open(row["file"]) as stream:
                sheet = Image.open(stream).convert("RGBA")
    else:
        if bones:
            rig = json.loads((SPRITES / "rig.json").read_text())
        with Image.open(SPRITES / row["file"]) as source:
            sheet = source.convert("RGBA")
    w, h = row['frameWidth'], row['frameHeight']
    for i in range(row['frames']):
        cell = sheet.crop((i*w, 0, (i+1)*w, h))
        yield overlay(cell, rig, row, i) if rig else cell, 1/row['fps']


def showcase():
    with Image.open(BUNDLE / "cooper.webp") as animation:
        for i in range(animation.n_frames):
            animation.seek(i)
            frame = animation.convert("RGBA")
            yield frame, animation.info['duration']/1000


def blocks(image):
    pixels = image.load()
    output = []
    for y in range(0, image.height, 2):
        previous = None
        for x in range(image.width):
            pair = pixels[x, y] + pixels[x, y+1]
            if pair != previous:
                output.append('\033[38;2;%d;%d;%d;48;2;%d;%d;%dm' % pair)
                previous = pair
            output.append('▀')
        output.append('\033[0m\r\n')
    return ''.join(output)


def sixel(image):
    # A Sixel column encodes six vertical pixels as bits, one color plane at a time.
    indexed = image.quantize(palette=PALETTE, dither=Image.Dither.NONE)
    output = [f'\033P0;0;0q"1;1;{image.width};{image.height}']
    palette = indexed.getpalette()
    for i in range(0, len(palette), 3):
        values = ';'.join(str(round(v*100/255)) for v in palette[i:i+3])
        output.append(f'#{i//3};2;{values}')
    rows = np.asarray(indexed)
    for y in range(0, image.height, 6):
        band = rows[y:y+6]
        for value in np.unique(band):
            mask = np.packbits(band == value, axis=0, bitorder='little')[0]
            pixels = (mask + 63).tobytes().rstrip(b'?').decode('ascii')
            packed = re.sub(r'(.)\1{3,}', lambda m: f'!{len(m[0])}{m[1]}', pixels)
            output.append(f'#{value}{packed}$')
        if y + 6 < image.height:
            output.append('-')
    output.append('\033\\')
    return ''.join(output)


def prepare(frames, graphics):
    # Crop to the whole loop, keeping the same center through every pose.
    boxes = [image.getbbox() for image, _ in frames]
    l, top, r, b = zip(*boxes)
    region = min(l)-4, min(top)-4, max(r)+4, max(b)+4
    width, height = region[2]-region[0], region[3]-region[1]
    cols, lines = shutil.get_terminal_size()
    if graphics:
        scale = min(1, (cols-1)*8/width, (lines-2)*15/height)
    else:
        scale = min((cols-1)/width, 2*(lines-2)/height)
    size = max(1, round(width*scale)), 2*max(1, int(height*scale/2))
    for frame, duration in frames:
        bg = Image.new('RGB', size, '#d8e5f0')
        resized = frame.crop(region).resize(size, Image.Resampling.LANCZOS)
        bg.paste(resized, mask=resized.getchannel('A'))
        yield (sixel(bg) if graphics else blocks(bg)), duration


def main():
    rows = json.loads((SPRITES / "manifest.json").read_text())
    actions = list(dict.fromkeys(row["clip"] for row in rows))
    directions = list(dict.fromkeys(row["dirName"] for row in rows))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', nargs='?', choices=actions)
    parser.add_argument('direction', nargs='?', default="down", choices=directions)
    parser.add_argument('--cursor', action='store_true', help="Show the 337 × 220 cursor edition")
    parser.add_argument('--bones', action='store_true', help="Show Cooper’s animated skeleton")
    parser.add_argument('--sixel', action='store_true', help="For terminals with Sixel enabled")
    parser.add_argument('--list', action='store_true')
    parser.add_argument('--once', action='store_true')
    args = parser.parse_args()
    if args.list:
        print('Actions:', *actions)
        print('Directions:', *directions)
        return
    if args.action or args.cursor or args.bones or not (BUNDLE / 'cooper.webp').exists():
        row = next(r for r in rows if r['clip'] == (args.action or 'idle') and r['dirName'] == args.direction)
        frames = list(sequence(row, args.cursor, args.bones))
    else:
        frames = list(showcase())
    tty = sys.stdout.isatty()
    try:
        if tty:
            print('\033[?1049h\033[?25l', end='')
        while True:
            deadline = time.monotonic()
            for frame, duration in prepare(frames, args.sixel):
                print(('\033[H' if tty else '') + frame, end='', flush=True)
                if tty:
                    deadline += duration
                    time.sleep(max(0, deadline - time.monotonic()))
            if args.once or not tty:
                break
    except KeyboardInterrupt:
        pass
    finally:
        if tty:
            print('\033[0m\033[?25h\033[?1049l', end='', flush=True)


if __name__ == '__main__':
    main()
