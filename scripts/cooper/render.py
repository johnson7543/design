"""Run in a new background Blender process. See docs/cooper/README.md."""
import argparse
import json
from math import cos, pi, radians, sin
from pathlib import Path
import sys
import time

import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model import build
from motion import CHAINS, CLIPS, pose

parser = argparse.ArgumentParser()
parser.add_argument("--output", type=Path, default=Path("scratch/cooper/frames"))
parser.add_argument("--save", type=Path)
parser.add_argument("--rig-only", action="store_true", help="Bake joints without re-rendering the PNGs")
parser.add_argument("--sample", nargs="+", help="Only render clip:frame samples, zero-based")
parser.add_argument("--size", type=int, default=640)
parser.add_argument("--samples", type=int, default=10)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
if not bpy.app.background:
    raise RuntimeError("Use Blender in background mode with factory startup")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
collection = bpy.data.collections.new("Cooper • character")
scene.collection.children.link(collection)
rig = build(collection)
scene.render.engine = 'CYCLES'
scene.cycles.samples = args.samples
scene.cycles.use_denoising = False
scene.cycles.use_adaptive_sampling = False
scene.render.film_transparent = True
scene.render.use_persistent_data = True
scene.render.dither_intensity = 0
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.compression = 15
scene.view_settings.view_transform = 'Standard'
scene.render.resolution_percentage = 100
scene.render.resolution_x = scene.render.resolution_y = args.size
scene.render.fps = 60

angle = radians(22)
width = 6.5
up = Vector((0, sin(angle), cos(angle)))
camera = bpy.data.objects.new("Orthographic | 22°", bpy.data.cameras.new("Portrait"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = 'ORTHO'
camera.data.ortho_scale = width
camera.location = Vector((0, -12*cos(angle), 12*sin(angle))) + 1.65 * up
camera.rotation_euler = (pi/2 - angle, 0, 0)
markers = {}


def project(point):
    # Keep the overlay and paw shadows attached to the animated rig in each view.
    result = []
    for direction in range(8):
        p = Euler((0, 0, direction*pi/4)).to_matrix() @ point
        result.append([round(.5+p.x/width, 6), round(.5+(1.65-up.dot(p))/width, 6)])
    return result


joint_names = list(dict.fromkeys(point for path in CHAINS.values() for point in path))
clips = {name: [None] * spec[0] for name, spec in CLIPS.items()}


def apply_pose(clip, index):
    local = {}

    def move(name, xyz, rotation=(0, 0, 0), scale=(1, 1, 1)):
        rot = Euler(rotation) if isinstance(rotation, tuple) else rotation
        local[name] = Matrix.LocRotScale(Vector(xyz), rot, Vector(scale))

    joints = pose(clip, index, move)
    root = local["root"]
    matrices = {"root": root}
    for path in CHAINS.values():
        for start, end in zip(path, path[1:]):
            name = "joint." + end
            rest = rig.data.bones[name]
            axis = joints[end] - joints[start]
            turn = (rest.tail_local - rest.head_local).rotation_difference(axis)
            q = turn @ rest.matrix_local.to_quaternion()
            scale = Vector((1, axis.length / rest.length, 1))
            matrices[name] = root @ Matrix.LocRotScale(joints[start], q, scale)
    for name, matrix in local.items():
        if name == "root":
            continue
        parent = matrices["head"] if name.startswith(("eye_", "ear_", "mouth", "lid_", "dizzy_")) else root
        matrices[name] = parent @ matrix

    for name, matrix in matrices.items():
        bone = rig.pose.bones[name]
        parent = bone.parent
        kwargs = {}
        if parent:
            kwargs = dict(parent_matrix=matrices[parent.name], parent_matrix_local=parent.bone.matrix_local)
        relative = bone.bone.convert_local_to_pose(matrix, bone.bone.matrix_local, invert=True, **kwargs)
        xyz, q, scale = relative.decompose()
        if q.dot(bone.rotation_quaternion) < 0:
            q.negate()
        bone.location, bone.rotation_quaternion, bone.scale = xyz, q, scale
        if args.save:
            for channel in ("location", "rotation_quaternion", "scale"):
                bone.keyframe_insert(data_path=channel, frame=frame, group=name)

    # Store millimetres in character space. One skeleton serves all eight cameras.
    clips[clip][index] = [round(value*1000) for name in joint_names for value in root @ joints[name]]
    markers[key] = {}
    for name, matrix in matrices.items():
        if name not in ("head", "spine") and not name.endswith("_paw") or name.startswith("joint."):
            continue
        p = matrix.translation.copy()
        markers[key][name] = project(p)
        p.z = 0
        markers[key][name + "_ground"] = project(p)


def save_joints():
    data = dict(names=joint_names, paths={k: [joint_names.index(p) for p in path] for k, path in CHAINS.items()},
                width=width, elevation=angle, center=1.65, size=args.size, clips=clips)
    (args.output / "joints.json").write_text(json.dumps(data, separators=(",", ":")))



# The Blender master has each clip on its own marked timeline range, spaced to
# the nearest 60 Hz tick. The strips retain the exact number of original samples.
timeline = {}
frame = 1
for clip, (count, duration, loop) in CLIPS.items():
    scene.timeline_markers.new(clip, frame=frame)
    start = frame
    for index in range(count):
        frame = start + round(index * duration * scene.render.fps / count)
        key = f"{clip}:{index}"
        timeline[key] = frame
        if args.save or args.rig_only:
            apply_pose(clip, index)
    frame = start + round(duration * scene.render.fps)
scene.frame_end = frame - 1
if args.save:
    scene.frame_set(1)
    args.save.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(args.save.resolve()), compress=True)

# Instance one evaluated rig into a 4 × 2 orthographic contact sheet per pose.
scene.collection.children.unlink(collection)
for direction in range(8):
    turn = bpy.data.objects.new(f"View {direction}", None)
    turn.instance_type = 'COLLECTION'
    turn.instance_collection = collection
    turn.location = Vector(((direction % 4 - 1.5) * width, 0, 0)) + (.5 - direction // 4) * width * up
    turn.rotation_euler.z = direction * pi/4
    scene.collection.objects.link(turn)
camera.data.ortho_scale = width * 4
scene.render.resolution_x *= 4
scene.render.resolution_y *= 2
args.output.mkdir(parents=True, exist_ok=True)
(args.output / "clips.json").write_text(json.dumps(CLIPS, indent=2))
(args.output / "camera.json").write_text(json.dumps({"origin": project(Vector((0, 0, 0)))[0], "width": width}))
if args.rig_only:
    save_joints()
    sys.exit(0)
start = time.monotonic()
for key in (args.sample or timeline):
    clip, number = key.split(":")
    if args.save:
        scene.frame_set(timeline[key])
    else:
        apply_pose(clip, int(number))
    folder = args.output / clip
    folder.mkdir(exist_ok=True)
    scene.render.filepath = str((folder / f"{int(number):03}.png").resolve())
    bpy.ops.render.render(write_still=True)
    print(f"Cooper {key} at {time.monotonic() - start:.1f}s", flush=True)
(args.output / "markers.json").write_text(json.dumps(markers))
save_joints()
