"""Cooper's clip library. Coordinates are metres, +Z up, -Y forward, +X cat's left."""

from math import atan2, cos, pi, sin, tau
from mathutils import Euler, Vector

# Frames, duration (seconds), loop.
CLIPS = {
    "idle": (32, 4.0, True),
    "walk": (16, .72, True),
    "sleep": (32, 3.6, True),
    "pawLeft": (16, .42, False),
    "run": (12, .44, True),
    "sit": (32, 4.0, True),
    "loading": (32, 3.2, True),
    "lieDown": (32, 2.1, False),
    "wake": (42, 2.8, False),
    "pawRight": (16, .42, False),
    "pawBoth": (20, .52, False),
    "spinFall": (48, 3.6, False),
    "purr360": (40, 2.6, True),
    "stretch": (24, 2.8, False),
    "meow": (28, 1.1, False),
    "roll": (24, .64, False),
}
SIDES = [("L", 1), ("R", -1)]

# Each edge ends at a named joint. The same paths drive Blender's pose controls
# and the eight projected views in the browser.
CHAINS = {
    "body": ["pelvis", "spine", "chest", "neck", "head"],
    **{f"ear_{side}": ["head", f"ear_{side}", f"ear_tip_{side}"] for side, _ in SIDES},
    **{leg: ["chest" if leg.startswith("front") else "pelvis",
             leg, leg + "_knee", leg + "_paw", leg + "_toe"]
       for side, _ in SIDES for leg in ("front_leg_" + side, "back_leg_" + side)},
    "tail": ["pelvis", *[f"tail_{i:02d}" for i in range(1, 11)]],
}


def smooth(t, start, end):
    x = max(0, min(1, (t - start) / (end - start)))
    return x * x * (3 - 2 * x)


def pulse(t, a, peak, b):
    return smooth(t, a, peak) - smooth(t, peak, b)


def pose(clip, index, move):
    """Position the spine and solve paws in root space, including a grounded strike."""
    count, _, loop = CLIPS[clip]
    t = index / (count if loop else count - 1)
    phase = tau*t
    run = clip == "run"
    gait = run or clip == "walk"
    breath = sin(phase) if loop else 0
    nod = .031 * breath
    look = cock = blink = happy = dizzy = meow = 0
    sit = float(clip in ("sit", "loading"))
    low = float(clip == "sleep")
    stretch = pulse(t, -.01, .45, 1) ** .65 if clip == "stretch" else 0
    turn = roll = tumble = bounce = sway = gather = 0
    # Pull back and lift the shoulder, strike the floor, then recoil.
    paw_clip = clip.startswith("paw")
    both = clip == "pawBoth"
    raise_paw = pulse(t, 0, .29, .5) if paw_clip else 0
    slap = pulse(t, .30, .50, 1) ** .65 if paw_clip else 0

    if clip in ("idle", "sit"):
        look = .32 * pulse(t, .05, .29, .54) - .24 * pulse(t, .64, .78, 1)
        cock = .19 * pulse(t, .1, .3, .59) - .08*pulse(t, .69, .78, 1)
        blink = pulse(t, .415, .5, .56)
        nod -= .082 * pulse(t, .54, .75, 1)
    elif clip == "loading":
        look = .285 * sin(phase)
        nod = .11 * cos(phase*2)
        cock = -.27 * sin(phase)
    elif clip == "meow":
        meow = pulse(t, .07, .43, .88) ** .42
        nod = -.22 * meow
        happy = smooth(meow, .31, .62)
        bounce = .065 * meow
        cock = .085 * sin(phase)
    elif clip == "lieDown":
        sit = smooth(t, 0, .39) - smooth(t, .42, .94)
        low = smooth(t, .41, .96)
    elif clip == "wake":
        low = 1 - smooth(t, .12, .72)
        stretch = pulse(t, .26, .68, 1) * (1-low)
        meow = .82 * pulse(t, .16, .35, .54)
        nod = -.42 * meow
    elif clip == "purr360":
        turn = tau * smooth(t, .03, .97)
        happy = pulse(t, 0, .4, 1) ** .36
        cock = .14 * sin(phase*3)
        bounce = .12 * sin(phase*4) ** 2
        sway = .085 * sin(phase*4)
    elif clip == "spinFall":
        turn = tau * 2 * smooth(t, .025, .58)
        dizzy = smooth(t, .22, .42) - smooth(t, .82, .96)
        cock = .25 * sin(phase*4)
        bounce = .13 * sin(phase*4) ** 2 * pulse(t, 0, .35, .57)
        tumble = smooth(t, .49, .66) - smooth(t, .84, 1)
        roll = tumble * 1.56 + .24*pulse(t, .6, .66, .72)
        low = .34*tumble
    elif clip == "roll":
        roll = tau * smooth(t, .07, .93)
        gather = pulse(t, 0, .49, 1) ** .39
        low = gather * .68
        blink = gather
    elif gait:
        bounce = (.145 if run else .05) * (1 - cos((1 if run else 2)*phase))
        sway = .039 * sin(phase)
        nod = (.08 if run else .046) * cos(phase*2)
    elif paw_clip:
        sway = (raise_paw*.125 - slap*.11) * (0 if both else 1 if clip == "pawLeft" else -1)
        nod = .17*slap - .11*raise_paw

    nest = low if clip not in ("roll", "spinFall") else 0
    closed = max(blink, smooth(nest, .41, .84), stretch**.6, happy)
    rear = raise_paw * (1 if both else .35)
    pitch = -.217 + nod + low * .27 + stretch * .45 - rear * .18 + .57*gather
    rise = bounce + .029 * breath
    hip = Vector((sway, .64 - .35*sit - .27*low - .19*gather, 1.21 + rise - .56*sit - .58*low + .14*stretch))
    chest = Vector((-sway, -.65 + .52*sit + .4*rear + .26*low - .12*slap + .19*gather,
                    1.35 + rise + .04*sit - .73*low - .62*stretch + .35*rear - .44*slap))
    head = chest + Vector((-.21*nest, -.37 + .21*sit + .19*rear - .16*stretch,
                           .72 + .035*breath - .53*low - .42*stretch - .13*slap))
    pivot = Vector((0, 0, 1.01))
    rotation = Euler((0, roll, turn))
    lift = -.19*gather - (.11*gather + .245*tumble)*sin(roll)**2
    move("root", pivot - rotation.to_matrix() @ pivot + Vector((0, 0, lift)), rotation)
    spine = hip - chest
    move("spine", (hip+chest)/2, (atan2(spine.z, spine.y), 0, atan2(-spine.x, spine.y)),
         (1 + .017*breath + .11*low, (spine.length + .32)/1.61, 1 + .021*breath - .105*low))
    head_rotation = Euler((pitch, cock - .25*nest, look + .82*nest))
    move("head", head, head_rotation)
    joints = dict(pelvis=hip, spine=(hip+chest)/2, chest=chest, neck=chest.lerp(head, .48), head=head)
    move("mouth", (0, -.422 - .298*smooth(meow, 0, .22) + .056*meow, -.235 - .117*meow),
         (.46*meow, 0, 0), (.61+.39*meow, 1, .008 + 1.07*meow))

    for name, side in SIDES:
        twitch = pulse(t, .09, .155, .21) if side == 1 else pulse(t, .71, .78, .83)
        ear = Vector((side*.439, .048, .43 - .18*gather))
        fold = Euler((.12*twitch + .59*gather, side*(.26*twitch + .16*low + .21*meow), side*.15*twitch))
        move("ear_" + name, ear, fold)
        joints["ear_" + name] = head + head_rotation.to_matrix() @ ear
        tip = ear + fold.to_matrix() @ Vector((side*.089, .006, .817))
        joints["ear_tip_" + name] = head + head_rotation.to_matrix() @ tip
        face = (0, -.032*side, .346*side)
        # Swap the ring for a curved eyelid at the same sample. Partly burying
        # both shapes in the cheek can leave a blank frame during a blink.
        shut = closed >= .57
        swirl = dizzy >= .58
        move("eye_" + name, (side*.325, -.46 if shut or swirl else -.676, -.055),
             face, (1, 1, max(.008, 1 - closed*1.2)))
        move("lid_" + name, (side*.325, -.685 if shut else -.46, -.055),
             (0, pi*round(happy), face[2]))
        move("dizzy_" + name, (side*.325, -.66 if swirl else -.47, -.055),
             (0, phase*4*side, face[2]))
        reaching = both or (name == "L" and clip == "pawLeft") or (name == "R" and clip == "pawRight")
        lift_paw = raise_paw if reaching else 0
        hit = slap if reaching else 0

        for front in (True, False):
            leg = ("front" if front else "back") + "_leg_" + name
            origin = (chest if front else hip) + Vector((side*(.332 if front else .32), 0, -.06))
            reach = high = 0
            if gait or clip == "purr360":
                # Feet travel backwards at constant speed in the planted phase.
                # The gallop offsets each pair, leaving space for an airborne beat.
                cycle = (t + (.105 if run else .5)*(side < 0) + (.48 if not front else 0)) % 1
                stride = .88 if run else (.41 if gait else .12)
                stance = .35 if run else .57
                swing = (cycle - stance)/(1 - stance)
                reach = stride * (2*cycle/stance - 1 if swing < 0 else cos(pi*swing))
                high = (.34 if run else .235 if gait else .125) * max(0, sin(pi*swing))
            if front:
                reach += -.78 + .39*sit + .22*low - 1.04*stretch - .77*lift_paw - .93*hit
                high += lift_paw * (1.33 + .09*rear) + .29*gather + .32*tumble
                width = .354 + .48*lift_paw + .045*stretch - .08*hit - .095*low
            else:
                reach += .695 - .61*sit - .36*low + .18*stretch
                high += .23*gather
                width = .327 + .104*sit + .09*low
            foot = Vector((side*width*(1 - .28*gather), reach*(1-.26*gather), .222 + high + .23*gather))
            elbow = origin.lerp(foot, .48)
            elbow.y += (.067 + .125*lift_paw + .12*low if front else -.16 - .21*sit - .16*low)
            elbow.x += side*(.083*low + .055*sit)
            elbow.z += .065*(lift_paw if front else sit)
            for part, a, b in [(leg, origin, elbow), (leg + "_lower", elbow, foot)]:
                axis = b - a
                move(part, (a+b)/2, axis.to_track_quat('-Z','Y'), (1, 1, max(.27, axis.length)))
            paw = Euler((.085 - (1.295*lift_paw if front else .11*gather), 0, side*.066))
            move(leg + "_paw", foot, paw)
            joints[leg], joints[leg + "_knee"], joints[leg + "_paw"] = origin, elbow, foot
            joints[leg + "_toe"] = foot + paw.to_matrix() @ Vector((0, -.254, -.06))

    # A supple upright tail balances the head. The wave travels out to the tip.
    base = hip + Vector((0, .42, .19))
    rest = min(1, low + sit + gather)
    for i in range(9):
        s = i/8
        wag = sin(phase * (2 if gait else 1) - s*1.82)
        bend = -.39 + .39*s + .34*wag
        angle = .71 + 1.03*sin(s*pi*.89) + .14*sin(phase-s*3)
        if gait:
            angle -= .74 if run else .22
        tangent = Vector((bend, cos(angle), sin(angle))).normalized()
        ground_angle = -.88 + 1.41*s + .43*gather - .32*nest*s
        ground_az = 1.05 + 1.48*s + .16*wag + (1.11*nest + 1.58*gather)*s
        resting = Vector((sin(ground_az)*cos(ground_angle), cos(ground_az)*cos(ground_angle),
                          sin(ground_angle)))
        tangent = tangent.lerp(resting, rest).normalized()
        joints[f"tail_{i+1:02d}"] = base.copy()
        move("tail_%02d" % (i+1), base, Vector((0,1,0)).rotation_difference(tangent))
        base += tangent*.245
    joints["tail_10"] = base + tangent*.075
    return joints
