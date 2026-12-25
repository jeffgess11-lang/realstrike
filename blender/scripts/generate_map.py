"""
Main headless Blender map generator for REALSTRIKE.
Usage:
  blender --background --python blender/scripts/generate_map.py -- \
    --geojson blender/osm_cache/sample_hometown_block.geojson \
    --name sample_hometown_block \
    --profile mobile
"""
import argparse
import json
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy
from setup_environment import setup_scene
from create_materials import create_material_library
from import_osm import parse_geojson_file
from create_roads import create_ground_plane, build_roads_and_zones
from create_sidewalks import build_sidewalks
from create_buildings import build_buildings
from create_props import build_street_props
from optimize_map import optimize_scene
from export_gltf import export_scene_glb
from validate_export import validate_glb


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="REALSTRIKE Blender Map Generator")
    parser.add_argument("--geojson", required=True, help="Path to input GeoJSON")
    parser.add_argument("--name", required=True, help="Map slug/name")
    parser.add_argument("--profile", default="mobile", choices=["mobile", "high"])
    parser.add_argument("--out-glb", default="", help="Optional explicit GLB output path")
    parser.add_argument("--out-blend", default="", help="Optional explicit .blend output path")
    return parser.parse_args(argv)


def main() -> int:
    args = parse_args()
    root_dir = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
    projects_dir = os.path.join(root_dir, "projects")
    exports_dir = os.path.join(root_dir, "exports")
    logs_dir = os.path.join(root_dir, "logs")
    os.makedirs(projects_dir, exist_ok=True)
    os.makedirs(exports_dir, exist_ok=True)
    os.makedirs(logs_dir, exist_ok=True)

    blend_path = args.out_blend or os.path.join(projects_dir, f"{args.name}.blend")
    glb_path = args.out_glb or os.path.join(exports_dir, f"{args.name}_{args.profile}.glb")
    collision_json_path = os.path.join(exports_dir, f"{args.name}_collision.json")

    setup_scene(clear_scene=True)
    materials = create_material_library()
    parsed = parse_geojson_file(args.geojson)

    create_ground_plane(parsed.bounds_min, parsed.bounds_max, materials)
    zone_counts = build_roads_and_zones(parsed, materials)
    sidewalk_count = build_sidewalks(parsed, materials)
    bld_counts = build_buildings(parsed, materials)
    prop_counts = build_street_props(parsed, materials)

    # Export collision boxes as lightweight JSON for Rapier / server HitValidator
    collision_boxes = []
    if "Collision" in bpy.data.collections:
        for obj in bpy.data.collections["Collision"].objects:
            dims = obj.dimensions
            loc = obj.matrix_world.translation
            collision_boxes.append(
                {
                    "name": obj.name,
                    "x": round(loc.x, 3),
                    "y": round(loc.z, 3),  # Three.js Y-up
                    "z": round(-loc.y, 3),
                    "w": round(dims.x, 3),
                    "h": round(dims.z, 3),
                    "d": round(dims.y, 3),
                }
            )
    with open(collision_json_path, "w", encoding="utf-8") as cf:
        json.dump(
            {
                "map": args.name,
                "origin": {"lat": parsed.origin.lat, "lon": parsed.origin.lon},
                "boxes": collision_boxes,
            },
            cf,
            indent=2,
        )

    opt_report = optimize_scene(args.profile)

    # Save editable .blend project
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    # Export GLB & validate
    export_info = export_scene_glb(glb_path, profile_name=args.profile)
    validation = validate_glb(glb_path)

    summary = {
        "map": args.name,
        "origin": {"lat": parsed.origin.lat, "lon": parsed.origin.lon},
        "counts": {
            **zone_counts,
            "sidewalks": sidewalk_count,
            **bld_counts,
            **prop_counts,
        },
        "optimization": opt_report,
        "export": export_info,
        "validation": validation,
        "blend_path": os.path.abspath(blend_path),
        "collision_path": os.path.abspath(collision_json_path),
    }

    log_path = os.path.join(logs_dir, f"{args.name}_{args.profile}_build.json")
    with open(log_path, "w", encoding="utf-8") as lf:
        json.dump(summary, lf, indent=2)

    print("MAP BUILD COMPLETE:", json.dumps(summary))
    return 0


if __name__ == "__main__":
    sys.exit(main())
