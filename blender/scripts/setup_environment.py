"""
Reusable Blender scene initialization for REALSTRIKE maps.
Sets metric units, creates organized collections, and adds base lighting.
"""
import math
import bpy


COLLECTION_NAMES = [
    "Terrain",
    "Roads",
    "Sidewalks",
    "Parking",
    "Parks",
    "Water",
    "Buildings",
    "StreetFurniture",
    "Collision",
    "Spawns",
]


def ensure_collection(name: str, parent=None):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    target_parent = parent if parent is not None else bpy.context.scene.collection
    target_parent.children.link(col)
    return col


def link_to_collection(obj, collection_name: str) -> None:
    col = ensure_collection(collection_name)
    for existing in list(obj.users_collection):
        existing.objects.unlink(obj)
    col.objects.link(obj)


def setup_scene(clear_scene: bool = True) -> dict:
    if clear_scene:
        bpy.ops.wm.read_factory_settings(use_empty=True)

    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    collections = {}
    for name in COLLECTION_NAMES:
        collections[name] = ensure_collection(name)

    # Sun light for outdoor hometown maps
    sun_data = bpy.data.lights.new(name="SunLight", type="SUN")
    sun_data.energy = 2.6
    sun_obj = bpy.data.objects.new(name="SunLight", object_data=sun_data)
    sun_obj.location = (20.0, -20.0, 40.0)
    sun_obj.rotation_euler = (math.radians(48.0), math.radians(15.0), math.radians(32.0))
    scene.collection.objects.link(sun_obj)

    # Default overview camera
    cam_data = bpy.data.cameras.new(name="MapOverviewCamera")
    cam_obj = bpy.data.objects.new(name="MapOverviewCamera", object_data=cam_data)
    cam_obj.location = (0.0, -65.0, 45.0)
    cam_obj.rotation_euler = (math.radians(55.0), 0.0, 0.0)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    return collections
