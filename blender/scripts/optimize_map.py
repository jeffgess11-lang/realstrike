"""
Map optimization for iPad 9th/10th Gen (WebGL2) and High quality profiles.
Handles draw-call reduction (batching by collection/material), LOD generation,
orphan cleanup, and budget reporting.
"""
import bpy
from setup_environment import link_to_collection


PROFILES = {
    "mobile": {
        "max_triangles": 45000,
        "merge_static_by_collection": True,
        "generate_lods": True,
        "exclude_collision_in_visual": True,
        "decimate_ratio": 0.85,
    },
    "high": {
        "max_triangles": 150000,
        "merge_static_by_collection": False,
        "generate_lods": True,
        "exclude_collision_in_visual": True,
        "decimate_ratio": 1.0,
    },
}


def _count_triangles() -> int:
    total = 0
    for obj in bpy.data.objects:
        if obj.type == "MESH" and not obj.get("is_collision"):
            mesh = obj.data
            mesh.calc_loop_triangles()
            total += len(mesh.loop_triangles)
    return total


def _merge_collection_meshes(collection_name: str, merged_name: str) -> None:
    if collection_name not in bpy.data.collections:
        return
    col = bpy.data.collections[collection_name]
    meshes = [o for o in col.objects if o.type == "MESH"]
    if len(meshes) <= 1:
        return

    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    bpy.context.view_layer.objects.active.name = merged_name


def _create_lod_variants(collection_name: str) -> int:
    if collection_name not in bpy.data.collections:
        return 0
    col = bpy.data.collections[collection_name]
    created = 0
    for obj in list(col.objects):
        if obj.type != "MESH" or obj.name.endswith("_LOD1"):
            continue
        lod = obj.copy()
        lod.data = obj.data.copy()
        lod.name = f"{obj.name}_LOD1"
        mod = lod.modifiers.new(name="LOD_Decimate", type="DECIMATE")
        mod.ratio = 0.5
        link_to_collection(lod, collection_name)
        bpy.context.view_layer.objects.active = lod
        bpy.ops.object.modifier_apply(modifier=mod.name)
        created += 1
    return created


def optimize_scene(profile_name: str = "mobile") -> dict:
    profile = PROFILES.get(profile_name, PROFILES["mobile"])

    # Hide collision proxies from visual render/export unless requested separately
    if profile["exclude_collision_in_visual"]:
        if "Collision" in bpy.data.collections:
            for obj in bpy.data.collections["Collision"].objects:
                obj.hide_render = True

    if profile["merge_static_by_collection"]:
        _merge_collection_meshes("Roads", "Roads_Batch")
        _merge_collection_meshes("Sidewalks", "Sidewalks_Batch")
        _merge_collection_meshes("Parking", "Parking_Batch")
        _merge_collection_meshes("Parks", "Parks_Batch")
        _merge_collection_meshes("StreetFurniture", "StreetFurniture_Batch")

    lods_created = 0
    if profile["generate_lods"]:
        lods_created = _create_lod_variants("Buildings")

    # Purge unused mesh/material blocks to keep memory low
    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    tri_count = _count_triangles()
    mesh_objects = sum(
        1 for o in bpy.data.objects if o.type == "MESH" and not o.get("is_collision")
    )
    mat_count = len(bpy.data.materials)

    return {
        "profile": profile_name,
        "triangles": tri_count,
        "max_triangles_budget": profile["max_triangles"],
        "within_budget": tri_count <= profile["max_triangles"],
        "visual_mesh_objects": mesh_objects,
        "materials": mat_count,
        "lods_created": lods_created,
    }
