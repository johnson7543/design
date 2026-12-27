"""Project the exported Blender rig onto any Cooper cell or terminal preview."""
from math import cos, pi, sin

from PIL import Image, ImageDraw

COLORS = {"body": "#fbbf24", "tail": "#d98eaf", "ear": "#40ad5a",
          "left": "#3a8ef5", "right": "#ea6157"}


def project(rig, row, frame, size):
    pose = rig["clips"][row["clip"]][frame]
    angle = row["dir"] * pi / 4
    c, s = cos(angle), sin(angle)
    ce, se = cos(rig["elevation"]), sin(rig["elevation"])
    left, top, right, bottom = rig["crop"]
    for i in range(0, len(pose), 3):
        x, y, z = (v / 1000 for v in pose[i:i+3])
        u = rig["size"] * (.5 + (x*c - y*s) / rig["width"])
        v = rig["size"] * (.5 + (rig["center"] - (x*s + y*c)*se - z*ce) / rig["width"])
        yield (u-left)*size[0]/(right-left), (v-top)*size[1]/(bottom-top)


def overlay(cell, rig, row, frame):
    layer = Image.new("RGBA", (cell.width * 3, cell.height * 3))
    points = list(project(rig, row, frame, layer.size))
    draw = ImageDraw.Draw(layer)
    scale = layer.width / (rig["crop"][2] - rig["crop"][0])
    for name, path in reversed(rig["paths"].items()):
        line = [points[i] for i in path]
        role = "ear" if name.startswith("ear") else "left" if name.endswith("_L") else "right" if name.endswith("_R") else name
        draw.line(line, fill="#0f172a", width=round(9*scale), joint="curve")
        draw.line(line, fill=COLORS[role], width=round(5*scale), joint="curve")
    r = 6 * scale
    for x, y in points:
        draw.ellipse((x-r, y-r, x+r, y+r), fill="#fffaf3", outline="#0f172a", width=max(1, round(2*scale)))
    return Image.alpha_composite(cell, layer.resize(cell.size, Image.Resampling.LANCZOS))
