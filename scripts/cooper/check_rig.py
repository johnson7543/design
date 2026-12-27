"""Verify the saved Blender skeleton against every exported 3D joint track."""
import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from motion import CHAINS, CLIPS

scene = bpy.context.scene
armature = bpy.data.objects["Cooper"]
rig = json.loads(Path('artifacts/cooper/dist/blender/sprites/rig.json').read_text())
assert armature.animation_data.action
assert armature.data.collections["Skeleton"].is_visible
assert set(rig["clips"]) == set(CLIPS)
assert len(rig["names"]) == 35
for key, chain in CHAINS.items():
    assert [rig["names"][i] for i in rig["paths"][key]] == chain

worst = 0
total = 0
for action, (count, seconds, _) in CLIPS.items():
    start = scene.timeline_markers[action].frame
    for i in range(count):
        scene.frame_set(start + round(i * seconds * scene.render.fps / count))
        frame = rig["clips"][action][i]
        for j, name in enumerate(rig["names"]):
            expected = Vector(frame[3*j:3*j+3])
            point = (armature.pose.bones["joint.spine"].head if name == "pelvis"
                     else armature.pose.bones["joint." + name].tail)
            error = (point * 1000 - expected).length
            assert error < 1, (action, i, name, error)
            worst = max(worst, error)
            total += 1

print(f"Checked {total} joint positions. Maximum rounding error {worst:.3f} mm.")
