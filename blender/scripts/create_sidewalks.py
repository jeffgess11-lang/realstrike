"""
Generates raised sidewalks and pedestrian paths from OSM footway/sidewalk features.
"""
import math
import bpy
import bmesh
from setup_environment import link_to_collection


def _create_raised_walkway(name: str, points: list, width: float, height: float, material):
    if len(points) < 2:
        return None

    half_w = width * 0.5
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()

    for i in range(len(points) - 1):
        x0, y0 = points[i]
        x1, y1 = points[i + 1]
        dx = x1 - x0
        dy = y1 - y0
        seg_len = math.hypot(dx, dy)
        if seg_len < 1e-4:
            continue
        nx = -dy / seg_len
        ny = dx / seg_len

        b_l0 = bm.verts.new((x0 + nx * half_w, y0 + ny * half_w, 0.0))
        b_r0 = bm.verts.new((x0 - nx * half_w, y0 - ny * half_w, 0.0))
        b_l1 = bm.verts.new((x1 + nx * half_w, y1 + ny * half_w, 0.0))
        b_r1 = bm.verts.new((x1 - nx * half_w, y1 - ny * half_w, 0.0))

        t_l0 = bm.verts.new((x0 + nx * half_w, y0 + ny * half_w, height))
        t_r0 = bm.verts.new((x0 - nx * half_w, y0 - ny * half_w, height))
        t_l1 = bm.verts.new((x1 + nx * half_w, y1 + ny * half_w, height))
        t_r1 = bm.verts.new((x1 - nx * half_w, y1 - ny * half_w, height))

        for face_verts in (
            (t_l0, t_r0, t_r1, t_l1),
            (b_l0, b_l1, t_l1, t_l0),
            (b_r1, b_r0, t_r0, t_r1),
        ):
            try:
                bm.faces.new(face_verts)
            except ValueError:
                pass

    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    if len(mesh.polygons) == 0:
        return None

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(material)
    link_to_collection(obj, "Sidewalks")
    return obj


def build_sidewalks(parsed, materials: dict) -> int:
    count = 0
    for idx, sw in enumerate(parsed.sidewalks):
        hw = sw.get("highway", "footway")
        width = 2.6 if hw == "pedestrian" else 1.8
        obj = _create_raised_walkway(
            f"Sidewalk_{idx:03d}_{hw}",
            sw["points"],
            width=width,
            height=0.14,
            material=materials["sidewalk"],
        )
        if obj is not None:
            count += 1
    return count
