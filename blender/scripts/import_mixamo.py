"""
Headless Blender Mixamo FBX -> Game-Ready Animated GLB Converter for REALSTRIKE.
Supports merging one or more Mixamo animation FBXs (--anim Name:path.fbx) onto a
character skin FBX (--fbx), strips horizontal root motion on Hips so characters
animate in place cleanly, normalizes height, and resizes textures to <= 512px
for iPad 9th/10th Gen WebGL2.
"""
import argparse
import json
import os
import sys
import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--fbx", required=True, help="Character skin FBX")
    p.add_argument(
        "--anim-fbx",
        action="append",
        default=[],
        help="Animation FBX as Name:path.fbx (or path.fbx)",
    )
    p.add_argument("--out", required=True, help="Output GLB path")
    p.add_argument("--target-height", type=float, default=1.85)
    p.add_argument("--max-tex", type=int, default=512)
    return p.parse_args(argv)


def _strip_root_horizontal_motion(action) -> None:
    """Keeps vertical hip bounce while removing forward/sideways root drift."""
    if not action or not hasattr(action, "fcurves"):
        return
    for fc in action.fcurves:
        dp = fc.data_path or ""
        if "Hips" in dp and dp.endswith(".location") and fc.array_index in (0, 2):
            if len(fc.keyframe_points) > 0:
                base_val = fc.keyframe_points[0].co.y
                for kp in fc.keyframe_points:
                    kp.co.y = base_val


def main() -> int:
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import character skin FBX
    bpy.ops.import_scene.fbx(
        filepath=os.path.abspath(args.fbx),
        automatic_bone_orientation=True,
    )

    skin_objects = set(bpy.data.objects)
    skin_armatures = [o for o in skin_objects if o.type == "ARMATURE"]
    skin_meshes = [o for o in skin_objects if o.type == "MESH"]

    if not skin_meshes:
        print("FAIL: No meshes found in character FBX")
        return 1

    # 2. Import each animation FBX and push it as an NLA track on the skin armature
    kept_actions = []
    if args.anim_fbx and skin_armatures:
        target_arm = skin_armatures[0]
        if target_arm.animation_data is None:
            target_arm.animation_data_create()

        # Clear any default pose action from the skin FBX
        for act in list(bpy.data.actions):
            bpy.data.actions.remove(act)

        for idx, spec in enumerate(args.anim_fbx):
            if ":" in spec and not (len(spec) > 2 and spec[1] == ":"):
                clip_name, anim_path = spec.split(":", 1)
            elif ":" in spec and spec.count(":") >= 2:
                clip_name, anim_path = spec.split(":", 1)
            else:
                clip_name = f"Anim_{idx}"
                anim_path = spec

            existing_objs = set(bpy.data.objects)
            existing_acts = set(bpy.data.actions)
            bpy.ops.import_scene.fbx(
                filepath=os.path.abspath(anim_path),
                automatic_bone_orientation=True,
            )
            new_objects = set(bpy.data.objects) - existing_objs
            new_actions = [a for a in bpy.data.actions if a not in existing_acts]
            anim_armatures = [o for o in new_objects if o.type == "ARMATURE"]

            chosen_action = None
            if (
                anim_armatures
                and anim_armatures[0].animation_data
                and anim_armatures[0].animation_data.action
            ):
                chosen_action = anim_armatures[0].animation_data.action
            elif new_actions:
                chosen_action = new_actions[0]

            if chosen_action:
                chosen_action.name = clip_name
                _strip_root_horizontal_motion(chosen_action)
                track = target_arm.animation_data.nla_tracks.new()
                track.name = clip_name
                start_f = int(chosen_action.frame_range[0])
                track.strips.new(clip_name, start_f, chosen_action)
                kept_actions.append(chosen_action)

            for obj in list(new_objects):
                bpy.data.objects.remove(obj, do_unlink=True)

            for act in list(bpy.data.actions):
                if act not in kept_actions:
                    bpy.data.actions.remove(act)

        if kept_actions:
            target_arm.animation_data.action = kept_actions[0]

    # 3. Normalize height to target_height standing on Z=0
    bpy.context.view_layer.update()
    min_z = float("inf")
    max_z = float("-inf")
    for obj in skin_meshes:
        for corner in obj.bound_box:
            w = obj.matrix_world @ Vector(corner)
            min_z = min(min_z, w.z)
            max_z = max(max_z, w.z)

    cur_h = max_z - min_z
    scale_factor = (args.target_height / cur_h) if cur_h > 0.01 else 1.0

    roots = skin_armatures if skin_armatures else skin_meshes
    for r in roots:
        if r.parent is None:
            r.scale = (
                r.scale.x * scale_factor,
                r.scale.y * scale_factor,
                r.scale.z * scale_factor,
            )

    bpy.context.view_layer.update()
    min_z2 = float("inf")
    for obj in skin_meshes:
        for corner in obj.bound_box:
            w = obj.matrix_world @ Vector(corner)
            min_z2 = min(min_z2, w.z)

    for r in roots:
        if r.parent is None:
            r.location.z -= min_z2

    # 4. Downscale embedded textures for iPad WebGL2 memory budget
    resized_imgs = 0
    for img in bpy.data.images:
        if img.size[0] > args.max_tex or img.size[1] > args.max_tex:
            w, h = img.size[0], img.size[1]
            ratio = min(args.max_tex / w, args.max_tex / h)
            new_w = max(64, int(w * ratio))
            new_h = max(64, int(h * ratio))
            img.scale(new_w, new_h)
            img.pack()
            resized_imgs += 1

    total_tris = 0
    for obj in skin_meshes:
        obj.data.calc_loop_triangles()
        total_tris += len(obj.data.loop_triangles)

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(args.out),
        export_format="GLB",
        export_yup=True,
        export_skins=True,
        export_animations=True,
        export_nla_strips=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )

    size_bytes = os.path.getsize(args.out) if os.path.exists(args.out) else 0
    report = {
        "fbx": os.path.abspath(args.fbx),
        "glb": os.path.abspath(args.out),
        "size_bytes": size_bytes,
        "meshes": len(skin_meshes),
        "armatures": len(skin_armatures),
        "actions": [a.name for a in bpy.data.actions],
        "triangles": total_tris,
        "resized_textures": resized_imgs,
        "scale_applied": round(scale_factor, 4),
    }
    print("MIXAMO CONVERT SUCCESS:", json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
