"""
Automated Three.js-compatible GLB exporter for REALSTRIKE.
Exports visual scene cleanly without overlapping collision or LOD1 meshes.
"""
import os
import bpy


def export_scene_glb(output_path: str, profile_name: str = "mobile") -> dict:
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)

    # Deselect collision proxies and _LOD1 variants so visual GLB has zero z-fighting
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.data.objects:
        if obj.get("is_collision") or obj.name.endswith("_LOD1"):
            continue
        if obj.type == "MESH":
            obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
        export_cameras=False,
        export_lights=False,
    )

    size_bytes = os.path.getsize(output_path) if os.path.exists(output_path) else 0
    return {
        "path": os.path.abspath(output_path),
        "profile": profile_name,
        "size_bytes": size_bytes,
    }
