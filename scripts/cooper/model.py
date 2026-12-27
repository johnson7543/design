"""Build the editable Cooper armature, sculpted profiles and studio toon materials."""

from math import cos, pi, sin, tau

import bpy
from mathutils import Vector

from motion import CHAINS, SIDES, pose


def linear(hex_color):
    def channel(i):
        c = int(hex_color[i:i+2], 16) / 255
        return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return tuple(channel(i) for i in (1, 3, 5))


def blend(a, b, t):
    return tuple(x * (1 - t) + y * t for x, y in zip(a, b))


def ink(name, color, rim=0):
    """Flat ink with just a fine graphite edge where one form crosses another."""
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()

    def node(kind, x):
        n = tree.nodes.new("ShaderNode" + kind)
        n.location = x, 0
        return n

    link = tree.links.new
    paint = node("Emission", 120)
    paint.inputs[0].default_value = (*color, 1)
    if rim:
        facing = node("LayerWeight", -600)
        ramp = node("ValToRGB", -330)
        ramp.color_ramp.interpolation = 'EASE'
        dark, line = ramp.color_ramp.elements
        dark.position, dark.color = .79, (*color, 1)
        line.position, line.color = .93, (*blend(color, linear("#8da1b5"), rim), 1)
        link(facing.outputs["Facing"], ramp.inputs[0])
        link(ramp.outputs[0], paint.inputs[0])
    link(paint.outputs[0], node("OutputMaterial", 360).inputs[0])
    return mat


def materials():
    jet = blend(linear('#000000'), linear('#0f172a'), .06)
    return {
        "coat": ink("India ink", jet),
        "face": ink("Cheek contour", jet, .17),
        "tail": ink("Tail contour", jet, .22),
        "paw": ink("Foot contour", jet, .08),
        "ear": ink("Ear fold", blend(jet, linear("#4c3540"), .185)),
        "nose": ink("Charcoal", linear("#64585c")),
        "iris": ink("Honey", linear("#fbbf24")),
        "glint": ink("Paper", linear("#fffaf3")),
        "mouth": ink("Chirp", linear("#8c2016")),
        "tongue": ink("Tongue", linear("#f3aa96")),
        "pad": ink("Paw pads", linear("#c38f95")),
    }


def skeleton(collection):
    data = bpy.data.armatures.new("Cooper")
    rig = bpy.data.objects.new("Cooper", data)
    collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')

    def bone(name, xyz, parent="root", length=.16):
        b = data.edit_bones.new(name)
        b.head = xyz
        b.tail = Vector(xyz) + Vector((0, length, 0))
        if parent:
            b.parent = data.edit_bones[parent]

    bone("root", (0, 0, 0), None)
    bone("spine", (0, 0, 1.18))
    bone("head", (0, -.93, 1.94))
    bone("mouth", (0, -1.73, 1.69), "head")
    for name, s in SIDES:
        bone("ear_" + name, (.56 * s, -.93, 2.36), "head")
        bone("eye_" + name, (.398 * s, -1.647, 1.955), "head")
        bone("lid_" + name, (.32 * s, -1.64, 1.955), "head")
        bone("dizzy_" + name, (.32 * s, -1.64, 1.955), "head")
        for front in (True, False):
            base = ("front" if front else "back") + "_leg_" + name
            for suffix, z in [("", .95), ("_lower", .42), ("_paw", .152)]:
                bone(base + suffix, ((.31 if front else .39) * s, -.69 if front else .65, z))
    for i in range(9):
        bone("tail_%02d" % (i+1), (0, 1.01 + i * .245, 1.2), length=.245)
    # The shape transforms remain separate from the anatomical handles. Artists
    # can rotate a shoulder or tail segment and its descendants follow.
    rest = pose("idle", 0, lambda *_: None)
    for chain in CHAINS.values():
        for start, end in zip(chain, chain[1:]):
            joint = data.edit_bones.new("joint." + end)
            joint.head, joint.tail = rest[start], rest[end]
            joint.use_deform = False
            joint.inherit_scale = 'NONE'
            if start == "pelvis":
                joint.parent = data.edit_bones["root" if end == "spine" else "joint.spine"]
            else:
                joint.parent = data.edit_bones["joint." + start]
                joint.use_connect = True
    parents = {"spine": "chest", "head": "head"}
    for side, _ in SIDES:
        parents["ear_" + side] = "ear_tip_" + side
        for leg in ("front_leg_" + side, "back_leg_" + side):
            parents[leg] = leg + "_knee"
            parents[leg + "_lower"] = leg + "_paw"
            parents[leg + "_paw"] = leg + "_toe"
    for i in range(1, 10):
        parents[f"tail_{i:02d}"] = f"tail_{i+1:02d}"
    for name, parent in parents.items():
        b = data.edit_bones[name]
        b.parent = data.edit_bones["joint." + parent]
        b.inherit_scale = 'NONE'
    bpy.ops.object.mode_set(mode='OBJECT')
    controls = data.collections.new("Skeleton")
    shapes = data.collections.new("Mesh and expressions")
    for b in data.bones:
        for group in list(b.collections):
            group.unassign(b)
        (controls if b.name.startswith("joint.") else shapes).assign(b)
    shapes.is_visible = False
    rig.show_in_front = True
    data.display_type = 'STICK'
    return rig


def build(collection):
    mats = materials()
    rig = skeleton(collection)

    def mesh(name, bone, material, points, faces, xyz=(0, 0, 0), rotate=(0, 0, 0)):
        data = bpy.data.meshes.new(name)
        data.from_pydata(points, [], faces)
        data.update()
        data.materials.append(mats[material])
        for poly in data.polygons:
            poly.use_smooth = True
        obj = bpy.data.objects.new(name, data)
        collection.objects.link(obj)
        if bone:
            obj.parent = rig
            obj.parent_type = 'BONE'
            obj.parent_bone = bone
            obj.location = Vector(xyz) - Vector((0, rig.data.bones[bone].length, 0))
            obj.rotation_euler = rotate
        return obj

    def loft(name, bone, mat, rings, **kwargs):
        n = len(rings[0])
        points = [p for ring in rings for p in ring]
        faces = [(j + i, j + (i+1) % n, j+n + (i+1) % n, j+n + i)
                 for j in range(0, len(points) - n, n) for i in range(n)]
        faces += [tuple(reversed(range(n))), tuple(range(len(points)-n, len(points)))]
        return mesh(name, bone, mat, points, faces, **kwargs)

    def ball(name, bone, mat, xyz, radius, taper=0, rotate=(0, 0, 0), size=24):
        rings = []
        for i in range(size + 1):
            v = pi * .999 * (i / size - .5)
            z = sin(v)
            r = cos(v) * (1 + z * taper)
            rings.append([(radius[0]*r*cos(u*tau/size), radius[1]*r*sin(u*tau/size), radius[2]*z)
                          for u in range(size)])
        return loft(name, bone, mat, rings, xyz=xyz, rotate=rotate)

    def arc(name, bone, mat, a, b, c, width, end=1):
        rings = []
        a, b, c = map(Vector, (a, b, c))
        for i in range(17):
            t = i / 16
            center = (1-t)**2 * a + 2*t*(1-t) * b + t*t * c
            basis = ((1-t)*(b-a) + t*(c-b)).to_track_quat('Z', 'Y')
            r = width * (1 + t*(end - 1))
            rings.append([center + basis @ Vector((r*cos(j*tau/8), r*sin(j*tau/8), 0)) for j in range(8)])
        return loft(name, bone, mat, rings)

    # Broad cheeks taper into a pair of rounded peaks. The eye rings and lids
    # follow the curvature of the skull, even in a three-quarter profile.
    ball("Body", "spine", "coat", (0, .03, 0), (.676, .665, 1.34), .07, (-pi/2, 0, 0), 48)
    ball("Breast", "spine", "coat", (0, -.49, .13), (.62, .68, .77), -.08)
    ball("Head", "head", "face", (0, 0, 0), (.837, .753, .714), -.085, size=76)
    for side, sign in SIDES:
        ear = "ear_" + side
        for inside in (False, True):
            rings = []
            for i in range(41):
                t = i / 40
                r = max(.001, 1-t**1.42)**.69
                x = sign * (.089*t + .032*sin(pi*t))
                z = -.215 + 1.032*t
                if inside:
                    z = .138 + .65*z
                rings.append([(
                    x + r * (.183 if inside else .398) * cos(a*tau/40),
                    (-.265 + .12*t if inside else .006) + r * (.055 if inside else .327) * sin(a*tau/40)
                    + sign * .25*r*(.183 if inside else .398)*cos(a*tau/40), z)
                    for a in range(40)])
            loft(("Fold " if inside else "Ear ") + side, ear, "ear" if inside else "coat", rings)

        eye = "eye_" + side
        rings = []
        for i in range(65):
            u = i*tau/64
            rings.append([((.17 + .03*cos(v*tau/12))*cos(u), -.028 + .03*sin(v*tau/12),
                           (.174 + .03*cos(v*tau/12))*sin(u)) for v in range(12)])
        loft("Golden ring", eye, "iris", rings)
        ball("Catchlight", eye, "glint", (-.056, -.031, .061), (.033, .013, .033), size=16)
        lid = "lid_" + side
        arc("Closed eye", lid, "iris", (-.143, -.012, .008), (0, -.052, -.146),
            (.143, -.012, .008), .028)
        for sign_x in (-1, 1):
            ball("Eye corner", lid, "iris", (.143*sign_x, -.012, .008), (.028, .028, .028), size=12)
        rings = []
        for i in range(80):
            a = tau * 1.93 * i/79
            r = .017 + .18*i/79
            rings.append([((r+.019*cos(v*tau/10))*cos(a), -.052 + .019*sin(v*tau/10),
                           (r+.019*cos(v*tau/10))*sin(a)) for v in range(10)])
        loft("Dizzy", "dizzy_" + side, "iris", rings)
        arc("Muzzle", "head", "nose", (0, -.745, -.21), (.064*sign, -.735, -.285),
            (.117*sign, -.737, -.219), .012, .55)
        ball("Fang", "mouth", "glint", (.128*sign, -.051, .085), (.04, .025, .068), .66, size=16)

        for front in (True, False):
            leg = ("front" if front else "back") + "_leg_" + side
            width = .293 if front else .365
            ball("Shoulder" if front else "Haunch", leg, "coat", (0, 0, .07),
                 (width, width*1.14, 1.04 if front else 1.09), .12, size=32)
            # Long, almost straight sides and a round end, so the foot reads as
            # one soft mitten when raised or in contact with the ground.
            rings = []
            for i in range(37):
                z = i/36*2-1
                r = (.256 + .018*z) * max(.001, 1-z**4)**.44
                rings.append([(r*cos(a*tau/28), r*sin(a*tau/28), z*.82) for a in range(28)])
            loft("Shin", leg + "_lower", "coat", rings)
            foot = leg + "_paw"
            ball("Mitten", foot, "paw", (0, -.03, .02), (.246, .29, .249), size=32)
            ball("Large pad", foot, "pad", (0, -.05, -.209), (.102, .094, .022))
            for toe in (-1, 0, 1):
                ball("Small pad", foot, "pad", (.1*toe, -.18+.031*abs(toe), -.174),
                     (.04, .042, .022), size=16)

    ball("Nose", "head", "nose", (0, -.743, -.16), (.066, .018, .042), .65)
    ball("Chirp", "mouth", "mouth", (0, 0, 0), (.219, .062, .172), .28, size=40)
    ball("Tongue", "mouth", "tongue", (0, -.044, -.092), (.115, .027, .064))

    # A single continuous tail skin with blended weights across nine joints.
    rings = []
    for i in range(57):
        t = i / 56
        r = .164 - .077*t
        r *= max(.001, 1 - (max(0, t-.96) / .04)**2) ** .5
        rings.append([(r*sin(j*tau/24), 1.01 + 2.29*t, 1.2 + r*cos(j*tau/24)) for j in range(24)])
    tail = loft("Tail", None, "tail", rings)
    for j in range(9):
        name = "tail_%02d" % (j+1)
        group = tail.vertex_groups.new(name=name)
        for i in range(len(rings)):
            weight = 1 - abs(min(8, max(0, (rings[i][0][1] - 1.01)/.245 - .5)) - j)
            if weight > 0:
                group.add(list(range(i*24, i*24+24)), weight, 'REPLACE')
    tail.modifiers.new("Tail joints", 'ARMATURE').object = rig
    smooth = tail.modifiers.new("Smooth curl", 'SMOOTH')
    smooth.factor, smooth.iterations = .65, 3
    tail.modifiers.new("Tail finish", 'SUBSURF').render_levels = 1
    return rig
