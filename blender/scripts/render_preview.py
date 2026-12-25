"""
Headless Blender preview renderer for REALSTRIKE maps.
Renders an aerial overview and an optional street-level FPS view.
"""
import argparse
import math
import os
import sys
import bpy


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--street-out", default="")
    return p.parse_args(argv)


def main() -> int:
    args = parse_args()
    scene = bpy.context.scene

    for obj in bpy.data.objects:
        if obj.get("is_collision") or obj.name.endswith("_LOD1"):
            obj.hide_render = True

    cam = scene.camera
    if cam is None:
        cam_data = bpy.data.cameras.new("PreviewCamera")
        cam = bpy.data.objects.new("PreviewCamera", cam_data)
        scene.collection.objects.link(cam)
        scene.camera = cam

    # Warm crisp afternoon sunlight
    sun = bpy.data.objects.get("SunLight")
    if sun and sun.type == "LIGHT":
        sun.data.energy = 3.2
        sun.data.color = (1.0, 0.95, 0.86)
        sun.rotation_euler = (math.radians(42.0), math.radians(18.0), math.radians(38.0))

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 20
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 960
    scene.render.resolution_y = 600
    scene.render.image_settings.file_format = "PNG"

    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.48, 0.66, 0.88, 1.0)
        bg.inputs["Strength"].default_value = 0.75

    # 1. Aerial overview (framing 108 W Elm Ave, St. Mary's Park, and River Raisin)
    cam.location = (0.0, -310.0, 215.0)
    cam.rotation_euler = (math.radians(52.0), 0.0, 0.0)
    cam.data.lens = 28.0
    cam.data.clip_end = 2000.0
    scene.render.filepath = os.path.abspath(args.out)
    bpy.ops.render.render(write_still=True)
    print(f"AERIAL PREVIEW RENDERED: {os.path.abspath(args.out)}")

    # 2. Park & Riverfront FPS preview (looking from St. Mary's Park toward the school & River Raisin)
    if args.street_out:
        cam.location = (-35.0, -145.0, 14.0)
        cam.rotation_euler = (math.radians(78.0), 0.0, math.radians(-18.0))
        cam.data.lens = 24.0
        scene.render.filepath = os.path.abspath(args.street_out)
        bpy.ops.render.render(write_still=True)
        print(f"STREET PREVIEW RENDERED: {os.path.abspath(args.street_out)}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
