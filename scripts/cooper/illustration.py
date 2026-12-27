"""Ink the silhouette and draw timed accents in the camera's projected coordinates."""
from functools import lru_cache
from math import cos, pi, sin, tau

import cv2
import numpy as np
from PIL import Image, ImageDraw

cv2.setNumThreads(1)
PAPER = "#fffcfa"
INK = "#000000"
GOLD = "#fbbf24"


@lru_cache(maxsize=None)
def disk(radius):
    y, x = np.ogrid[-radius:radius+1, -radius:radius+1]
    return (x*x + y*y <= radius*radius).astype(np.uint8)


def rounded(alpha, sigma):
    # Feather then steepen the edge so overlapping limb forms join smoothly.
    blur = cv2.GaussianBlur(alpha, (0, 0), sigma)
    return np.clip((blur.astype('int16') - 120) * 9 + 128, 0, 255).astype('uint8')


def outline(cell):
    size = cell.width
    radius = round(.019 * size)
    # The outside stroke can project beyond the visible geometry.
    pad = 2 * radius
    l, t, r, b = cell.getbbox()
    region = cell.crop((l-pad, t-pad, r+pad, b+pad))
    alpha = np.asarray(region.getchannel("A"))
    mask = rounded(alpha, .0115 * size)
    line = rounded(cv2.dilate(mask, disk(radius)), .004 * size)
    paper = Image.new('RGBA', region.size, PAPER)
    paper.putalpha(Image.fromarray(line))
    # Avoid leaking the shader's fine contour onto the transparent side of the edge.
    fur = Image.new('RGBA', region.size, INK)
    fur.alpha_composite(region)
    fur.putalpha(Image.fromarray(mask))
    full = Image.new("RGBA", cell.size)
    full.paste(Image.alpha_composite(paper, fur), (l-pad, t-pad))
    return full


def ramp(t, a, b):
    v = min(1, max(0, (t - a)/(b - a)))
    return v*v*(3 - 2*v)


# Single-stroke lettering drawn in a unit square per glyph.
GLYPHS = {
    'M': [(0, 1), (.02, .03), (.48, .59), (.94, 0), (1, .96)],
    'E': [(.98, .04), (.06, 0), (0, .96), (1, 1)],
    'O': [(.5+.5*cos(i*tau/36), .5+.51*sin(i*tau/36)) for i in range(37)],
    'W': [(0, 0), (.19, 1), (.5, .34), (.76, .96), (1, -.03)],
    '!': [(.25, -.07), (.12, .58)],
    'Z': [(0, .02), (1, 0), (.03, 1), (1, .98)],
}


class Accents:
    """All geometry is relative to the square camera tile, including off-axis views."""
    def __init__(self, image):
        self.draw = ImageDraw.Draw(image)
        self.size = image.width

    def oval(self, x, y, rx, ry, color):
        s = self.size
        self.draw.ellipse(tuple(round(v*s) for v in (x-rx, y-ry, x+rx, y+ry)), color)

    def stroke(self, path, color, width):
        w = max(1, round(width*self.size))
        points = [(round(x*self.size), round(y*self.size)) for x, y in path]
        self.draw.line(points, color, width=w, joint='curve')
        r = (w-1)/2
        for x, y in (points if len(points) < 8 else [points[0], points[-1]]):
            self.draw.ellipse((x-int(r), y-int(r), x+round(r+.01), y+round(r+.01)), color)

    def mark(self, path, width=.011, ink=INK):
        self.stroke(path, PAPER, width+.014)
        self.stroke(path, ink, width)

    def meow(self, t, head):
        amount = ramp(t, .08, .26) - ramp(t, .70, .91)
        if amount < .055:
            return
        size = amount * (1 + .055*sin(t*tau*2.6))
        x = .5 + .8*(head[0]-.5)
        y = .134 + .011*cos(t*tau*2) + (1-amount)*.058
        for dx, dy, r in ((-.009, .146, .019), (.012, .108, .029)):
            for offset, color in ((.008, PAPER), (0, INK), (-.007, PAPER)):
                a = size*(r+offset)
                self.oval(x+dx*size, y+dy*size, a, a*.85, color)
        # Slightly asymmetric, hand-lettered balloon.
        def transform(u, v):
            return x + size*(u+.053*v), y + size*(v-.053*u)
        for padding, color in ((.008, PAPER), (0, INK), (-.011, PAPER)):
            path = []
            for i in range(120):
                a = tau*i/120
                u = (.232+padding)*cos(a)
                v = (.088+padding)*sin(a) * (1+.2*cos(a)**2)
                path.append(tuple(round(value*self.size) for value in transform(u,v)))
            self.draw.polygon(path, color)
        offset = -.161
        for letter, width, tilt in zip('MEOW!', (.052, .043, .054, .068, .025), (.1, -.09, .05, -.06, .08)):
            def place(u, v):
                return transform(offset+u*width + tilt*(.5-v)*.06, .062*(v-.5)+tilt*(u-.5)*.045)
            self.stroke([place(*p) for p in GLYPHS[letter]], INK, .014*size)
            if letter == 'E':
                self.stroke([place(.03, .47), place(.75, .47)], INK, .013*size)
            if letter == '!':
                self.oval(*place(.06, .95), .009*size, .009*size, INK)
            offset += width+.022

    def snooze(self, t, head, strength):
        if strength < .08:
            return
        for i in reversed(range(3)):
            phase = tau*t-i*.76
            x = head[0] + .151 + .031*i + .015*sin(phase)
            y = head[1] - .105 - .063*i - .018*cos(phase)
            width = (.032 + .011*i) * strength * (1+.11*cos(phase))
            path = [(x + width*(u-.48), y + width*(1.09*(v-.5) - .17*u)) for u,v in GLYPHS['Z']]
            self.mark(path, .012*strength, [INK, '#3f352b', '#64585c'][i])

    def impact(self, t, angle, points, both):
        strength = ramp(t, .418, .5) - ramp(t, .56, .81)
        if strength < .08:
            return
        # The rays sit on the ground plane. Paint them behind the cat for the back views.
        x, y = np.mean(points, axis=0)
        spread = .146 if both else .115
        drift = (t-.5)*.25
        for i in range(-3 if both else -2, 4 if both else 3):
            a = angle + i*.476
            rx, ry = sin(a), .42*cos(a)
            length = (.052 if i%2==0 else .034)*strength
            start = spread + drift
            self.mark([(x+rx*r, y+ry*r) for r in (start, start+length)], .011*strength)

    def loading(self, t, head):
        x, y = head[0], head[1] - .25
        for i in range(10):
            a = tau*i/10 + t*tau*3
            self.mark([(x+r*sin(a), y-r*cos(a)) for r in (.038, .064)], .013,
                      GOLD if i == 0 else INK if i < 6 else '#908176')

    def purr(self, t):
        for i, x in enumerate((.293, .707, .662)):
            cycle = (t*2 + .31*i) % 1
            r = .019*sin(pi*cycle)**.5
            if r < .003:
                continue
            y = .365 - .242*cycle
            points = [(x+.02*sin(tau*cycle) + r*sin(a)**3, y-r*(13*cos(a)-5*cos(2*a)
                       -2*cos(3*a)-cos(4*a))/16) for a in (tau*j/60 for j in range(61))]
            self.stroke(points, PAPER, .012)
            self.draw.polygon([(round(x*self.size), round(y*self.size)) for x,y in points], GOLD)
        for s in (-1, 1):
            for radius in (.328, .362):
                path = [(.5+s*(radius + .008*sin(t*tau*7) - .018*u*u), .56+.08*u)
                        for u in (j/6 for j in range(-6, 7))]
                self.mark(path, .006, '#64585c')

    def stars(self, t, head):
        strength = ramp(t, .39, .57) - ramp(t, .81, .94)
        if strength < .06:
            return
        for j in range(3):
            a = j*tau/3+t*tau*3
            x = head[0]+.176*cos(a)
            y = max(.129, head[1]-.217)+.055*sin(a)
            r = .04*strength*(1+.19*sin(a))
            path = [(x+radius*sin(a+i*pi/5), y+radius*cos(a+i*pi/5))
                    for i in range(11) for radius in [r if i%2==0 else r*.48]]
            self.stroke(path, PAPER, .014)
            self.draw.polygon([(round(x*self.size), round(y*self.size)) for x,y in path], GOLD)


def accents(sticker, clip, direction, t, points):
    head = points['head']
    fx = Accents(sticker)
    if clip == "meow":
        fx.meow(t, head)
    elif clip in ("sleep", "wake", "lieDown"):
        strength = ramp(t, .8, .99) if clip == "lieDown" else 1-ramp(t, .02, .25) if clip == "wake" else 1
        fx.snooze(t, head, strength)
    elif clip == "loading":
        fx.loading(t, head)
    elif clip.startswith("paw"):
        marks = Image.new("RGBA", sticker.size)
        both = clip == "pawBoth"
        paws = [points["front_leg_"+s+"_paw_ground"] for s in ("L", "R") if both or clip[3] == s]
        Accents(marks).impact(t, direction*pi/4, paws, both)
        sticker = Image.alpha_composite(marks, sticker)
    elif clip == "purr360":
        fx.purr(t)
    elif clip == "spinFall":
        fx.stars(t, head)
    return sticker


# The cursor version puts Cooper on a turntable. The game strips stay transparent.
CURSOR_SIZE = (337, 220)
TILE = 227
OFFSET = (CURSOR_SIZE[0]-TILE)//2


@lru_cache(maxsize=8)
def turntable(direction):
    stage = Image.new("RGBA", (CURSOR_SIZE[0]*4, CURSOR_SIZE[1]*4))
    draw = ImageDraw.Draw(stage)
    ground = Image.blend(Image.new("RGB", (1,1), "#d4d4d1"), Image.new("RGB", (1,1), "#ffffff"), .28)
    draw.ellipse((276, 536, 1072, 842), ground.getpixel((0, 0)))
    for d in range(8):
        x = 674 + round(370*sin(d*pi/4))
        y = 689 + round(138*cos(d*pi/4))
        active = d == direction
        r = 17 if active else 8
        draw.ellipse((x-r, y-round(.39*r), x+r, y+round(.39*r)), GOLD if active else '#b1b1b8')
    return stage.resize(CURSOR_SIZE, Image.Resampling.LANCZOS)


@lru_cache(maxsize=None)
def penumbra(rx, ry, strength):
    y, x = np.ogrid[-ry:ry+1, -rx:rx+1]
    mask = np.maximum(0, 1 - (y/ry)**2 - (x/rx)**2)
    alpha = np.rint(strength * mask**2).astype('uint8')
    shadow = Image.new('RGBA', (rx*2+1, ry*2+1), '#1e1b18')
    shadow.putalpha(Image.fromarray(alpha))
    return shadow


def cursor(sticker, direction, points):
    tile = turntable(direction).copy()
    for joint, (x, y) in points.items():
        if not joint.endswith('_ground'):
            continue
        altitude = y - points[joint[:-7]][1]
        if joint.startswith('head'):
            rx, ry, amount = 37, 15, 55
        elif joint.startswith('spine'):
            rx, ry, amount = 55, 23, 48
        else:
            rx, ry, amount = 24, 12, 49
        strength = round(amount*max(.06, min(1, 1.18-altitude*5.9)))
        tile.alpha_composite(penumbra(rx, ry, strength),
                             (OFFSET+round(x*TILE)-rx, round(y*TILE)-ry+3))
    resized = sticker.resize((TILE, TILE), Image.Resampling.LANCZOS)
    tile.alpha_composite(resized, (OFFSET, 0))
    return tile
