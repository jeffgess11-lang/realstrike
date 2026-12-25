"""
Headless Blender Mixamo FBX -> Game-Ready GLB Converter for REALSTRIKE.
Normalizes height to 1.85m standing on Z=0, resizes textures to <= 512px for
iPad 9th/10th Gen WebGL2, and exports a clean GLB with skeletal animations.

Usage:
  blender --background --python blender/scripts/import_mixamo.py -- \
    --fbx blender/references/mixamo/Parasite_L_Starkie.fbx \
    --out client/public/models/zombie.glb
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
    p.add_argument("--fbx", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--target-height", type=float, default=1.85)
    p.add_argument("--max-tex", type=int, default=512)
    return p.parse_args(argv)


def main() -> int:
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)

    bpy.ops.import_scene.fbx(
        filepath=os.path.abspath(args.fbx),
        automatic_bone_orientation=True,
    )

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]

    if not meshes:
        print("FAIL: No meshes found in FBX")
        return 1

    # Measure combined world bounding box
    bpy.context.view_layer.update()
    min_z = float("inf")
    max_z = float("-inf")
    for obj in meshes:
        for corner in obj.bound_box:
            w = obj.matrix_world @ Vector(corner)
            min_z = min(min_z, w.z)
            max_z = max(max_z, w.z)

    cur_h = max_z - min_z
    scale_factor = (args.target_height / cur_h) if cur_h > 0.01 else 1.0

    # Apply scale & ground offset to root objects (armature or standalone meshes)
    roots = armatures if armatures else meshes
    for r in roots:
        if r.parent is None:
            r.scale = (
                r.scale.x * scale_factor,
                r.scale.y * scale_factor,
                r.scale.z * scale_factor,
            )

    bpy.context.view_layer.update()
    min_z2 = float("inf")
    for obj in meshes:
        for corner in obj.bound_box:
            w = obj.matrix_world @ Vector(corner)
            min_z2 = min(min_z2, w.z)

    for r in roots:
        if r.parent is None:
            r.location.z -= min_z2

    # Downscale embedded textures for iPad WebGL2 memory budget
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

    # Count total triangles
    total_tris = 0
    for obj in meshes:
        obj.data.calc_loop_triangles()
        total_tris += len(obj.data.loop_triangles)

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(args.out),
        export_format="GLB",
        export_yup=True,
        export_skins=True,
        export_animations=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )

    size_bytes = os.path.getsize(args.out) if os.path.exists(args.out) else 0
    report = {
        "fbx": os.path.abspath(args.fbx),
        "glb": os.path.abspath(args.out),
        "size_bytes": size_bytes,
        "meshes": len(meshes),
        "armatures": len(armatures),
        "actions": len(bpy.data.actions),
        "triangles": total_tris,
        "resized_textures": resized_imgs,
        "scale_applied": round(scale_factor, 4),
    }
    print("MIXAMO CONVERT SUCCESS:", json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
