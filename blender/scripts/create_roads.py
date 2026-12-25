"""
Generates textured ground plane, roads with lane-line UVs, auto-sidewalks,
parking areas, parks, and water polygons in Blender.
"""
import math
import bpy
import bmesh
from setup_environment import link_to_collection


ROAD_WIDTHS = {
    "motorway": 12.0,
    "trunk": 11.0,
    "primary": 9.5,
    "secondary": 8.4,
    "tertiary": 7.6,
    "residential": 6.6,
    "unclassified": 5.8,
    "service": 4.2,
}


def _clean_ring(ring: list) -> list:
    pts = []
    for pt in ring:
        if not pts or math.hypot(pt[0] - pts[-1][0], pt[1] - pts[-1][1]) > 0.05:
            pts.append((float(pt[0]), float(pt[1])))
    if len(pts) > 2 and math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) <= 0.05:
        pts.pop()
    if len(pts) < 3:
        return []
    area = sum(
        pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1]
        for i in range(len(pts))
    )
    if area < 0.0:
        pts.reverse()
    return pts


def _apply_world_uvs(bm, scale_m: float = 10.0) -> None:
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.x / scale_m, co.y / scale_m)


def create_ground_plane(bounds_min: tuple, bounds_max: tuple, materials: dict):
    pad = 28.0
    cx = (bounds_min[0] + bounds_max[0]) * 0.5
    cy = (bounds_min[1] + bounds_max[1]) * 0.5
    w = max(80.0, (bounds_max[0] - bounds_min[0]) + pad * 2.0)
    h = max(80.0, (bounds_max[1] - bounds_min[1]) + pad * 2.0)

    mesh = bpy.data.meshes.new("MapGroundMesh")
    bm = bmesh.new()
    v1 = bm.verts.new((cx - w * 0.5, cy - h * 0.5, 0.0))
    v2 = bm.verts.new((cx + w * 0.5, cy - h * 0.5, 0.0))
    v3 = bm.verts.new((cx + w * 0.5, cy + h * 0.5, 0.0))
    v4 = bm.verts.new((cx - w * 0.5, cy + h * 0.5, 0.0))
    bm.faces.new((v1, v2, v3, v4))
    _apply_world_uvs(bm, scale_m=14.0)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("MapGround", mesh)
    obj.data.materials.append(materials["ground"])
    link_to_collection(obj, "Terrain")
    return obj


def _create_flat_polygon(
    name: str,
    ring: list,
    z_height: float,
    material,
    collection_name: str,
    uv_scale_m: float = 10.0,
    fit_uv: bool = False,
):
    pts = _clean_ring(ring)
    if len(pts) < 3:
        return None

    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, z_height)) for x, y in pts]
    try:
        face = bm.faces.new(verts)
        bmesh.ops.triangulate(bm, faces=[face], ngon_method="EAR_CLIP")
    except ValueError:
        bm.free()
        return None

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if fit_uv:
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)
        span_x = max(0.1, max_x - min_x)
        span_y = max(0.1, max_y - min_y)
        uv_layer = bm.loops.layers.uv.verify()
        for f in bm.faces:
            for loop in f.loops:
                co = loop.vert.co
                loop[uv_layer].uv = ((co.x - min_x) / span_x, (co.y - min_y) / span_y)
    else:
        _apply_world_uvs(bm, scale_m=uv_scale_m)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(material)
    link_to_collection(obj, collection_name)
    return obj


def _create_strip_mesh(
    name: str,
    points: list,
    width: float,
    z_height: float,
    material,
    collection_name: str,
    v_tile_m: float = 8.0,
    lateral_offset: float = 0.0,
    thickness: float = 0.0,
):
    if len(points) < 2:
        return None

    half_w = width * 0.5
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # Build a continuous mitered ribbon (no gaps at bends and no overlapping z-fighting)
    left_pts = []
    right_pts = []
    cum_dist = [0.0]

    # Clean duplicate consecutive points first
    clean_pts = []
    for p in points:
        if not clean_pts or math.hypot(p[0] - clean_pts[-1][0], p[1] - clean_pts[-1][1]) > 0.05:
            clean_pts.append(p)
    if len(clean_pts) < 2:
        bm.free()
        return None

    for i in range(len(clean_pts)):
        if i > 0:
            cum_dist.append(
                cum_dist[-1]
                + math.hypot(clean_pts[i][0] - clean_pts[i - 1][0], clean_pts[i][1] - clean_pts[i - 1][1])
            )
        if i == 0:
            dx = clean_pts[1][0] - clean_pts[0][0]
            dy = clean_pts[1][1] - clean_pts[0][1]
        elif i == len(clean_pts) - 1:
            dx = clean_pts[i][0] - clean_pts[i - 1][0]
            dy = clean_pts[i][1] - clean_pts[i - 1][1]
        else:
            dx0 = clean_pts[i][0] - clean_pts[i - 1][0]
            dy0 = clean_pts[i][1] - clean_pts[i - 1][1]
            l0 = math.hypot(dx0, dy0) or 1.0
            dx1 = clean_pts[i + 1][0] - clean_pts[i][0]
            dy1 = clean_pts[i + 1][1] - clean_pts[i][1]
            l1 = math.hypot(dx1, dy1) or 1.0
            dx = dx0 / l0 + dx1 / l1
            dy = dy0 / l0 + dy1 / l1
            if math.hypot(dx, dy) < 1e-4:
                dx, dy = dx0, dy0

        seg_len = math.hypot(dx, dy) or 1.0
        nx = -dy / seg_len
        ny = dx / seg_len
        ox = clean_pts[i][0] + nx * lateral_offset
        oy = clean_pts[i][1] + ny * lateral_offset
        left_pts.append((ox + nx * half_w, oy + ny * half_w))
        right_pts.append((ox - nx * half_w, oy - ny * half_w))

    top_l = [bm.verts.new((p[0], p[1], z_height)) for p in left_pts]
    top_r = [bm.verts.new((p[0], p[1], z_height)) for p in right_pts]
    bot_l = [bm.verts.new((p[0], p[1], z_height - thickness)) for p in left_pts] if thickness > 0.0 else []
    bot_r = [bm.verts.new((p[0], p[1], z_height - thickness)) for p in right_pts] if thickness > 0.0 else []

    for i in range(len(clean_pts) - 1):
        v0 = cum_dist[i] / v_tile_m
        v1 = cum_dist[i + 1] / v_tile_m
        try:
            top_f = bm.faces.new((top_l[i], top_r[i], top_r[i + 1], top_l[i + 1]))
            uvs = [(0.0, v0), (1.0, v0), (1.0, v1), (0.0, v1)]
            for loop, uv in zip(top_f.loops, uvs):
                loop[uv_layer].uv = uv
        except ValueError:
            pass

        if thickness > 0.0:
            for fverts in (
                (bot_l[i], bot_l[i + 1], top_l[i + 1], top_l[i]),
                (bot_r[i + 1], bot_r[i], top_r[i], top_r[i + 1]),
            ):
                try:
                    sf = bm.faces.new(fverts)
                    for loop in sf.loops:
                        loop[uv_layer].uv = (0.0, 0.0)
                except ValueError:
                    pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    if len(mesh.polygons) == 0:
        return None

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(material)
    link_to_collection(obj, collection_name)
    return obj


def build_roads_and_zones(parsed, materials: dict) -> dict:
    counts = {
        "roads": 0,
        "auto_sidewalks": 0,
        "parking": 0,
        "parks": 0,
        "tennis_courts": 0,
        "playgrounds": 0,
        "water": 0,
        "waterways": 0,
    }

    for idx, road in enumerate(parsed.roads):
        hw = road.get("highway", "residential")
        width = ROAD_WIDTHS.get(hw, 6.4)
        is_service = hw == "service"
        mat = materials["asphalt_service"] if is_service else materials["asphalt"]
        z_road = 0.085 + (idx % 7) * 0.002 if not is_service else 0.055 + (idx % 5) * 0.001

        obj = _create_strip_mesh(
            f"Road_{idx:03d}_{hw}",
            road["points"],
            width=width,
            z_height=z_road,
            material=mat,
            collection_name="Roads",
            v_tile_m=9.0,
        )
        if obj is not None:
            counts["roads"] += 1

        # Add concrete sidewalks along main neighborhood streets (sits cleanly under perpendicular road crossings)
        if not is_service and hw in ("tertiary", "secondary", "primary", "residential"):
            sw_width = 1.65
            offset = width * 0.5 + sw_width * 0.5 + 0.15
            for side_idx, sign in enumerate((-1.0, 1.0)):
                sw_obj = _create_strip_mesh(
                    f"AutoSidewalk_{idx:03d}_{side_idx}",
                    road["points"],
                    width=sw_width,
                    z_height=0.065 + (idx % 5) * 0.001,
                    material=materials["sidewalk"],
                    collection_name="Sidewalks",
                    v_tile_m=3.5,
                    lateral_offset=sign * offset,
                    thickness=0.065,
                )
                if sw_obj is not None:
                    counts["auto_sidewalks"] += 1

    for idx, lot in enumerate(parsed.parking):
        obj = _create_flat_polygon(
            f"Parking_{idx:03d}",
            lot["ring"],
            z_height=0.032,
            material=materials["parking"],
            collection_name="Parking",
            uv_scale_m=11.0,
        )
        if obj is not None:
            counts["parking"] += 1

    for idx, park in enumerate(parsed.parks):
        obj = _create_flat_polygon(
            f"Park_{idx:03d}",
            park["ring"],
            z_height=0.022 + (idx % 5) * 0.002,
            material=materials["park"],
            collection_name="Parks",
            uv_scale_m=12.0,
        )
        if obj is not None:
            counts["parks"] += 1

    for idx, court in enumerate(getattr(parsed, "tennis_courts", [])):
        obj = _create_flat_polygon(
            f"TennisCourt_{idx:03d}",
            court["ring"],
            z_height=0.048,
            material=materials["tennis_court"],
            collection_name="Parks",
            fit_uv=True,
        )
        if obj is not None:
            counts["tennis_courts"] += 1

    for idx, pg in enumerate(getattr(parsed, "playgrounds", [])):
        obj = _create_flat_polygon(
            f"Playground_{idx:03d}",
            pg["ring"],
            z_height=0.046,
            material=materials["playground"],
            collection_name="Parks",
            uv_scale_m=6.0,
        )
        if obj is not None:
            counts["playgrounds"] += 1

    for idx, water in enumerate(parsed.water):
        obj = _create_flat_polygon(
            f"Water_{idx:03d}",
            water["ring"],
            z_height=0.036,
            material=materials["water"],
            collection_name="Water",
            uv_scale_m=14.0,
        )
        if obj is not None:
            counts["water"] += 1

    for idx, ww in enumerate(getattr(parsed, "waterways", [])):
        w_type = ww.get("waterway", "river")
        river_width = 48.0 if w_type == "river" else 10.0
        obj = _create_strip_mesh(
            f"River_{idx:03d}_{w_type}",
            ww["points"],
            width=river_width,
            z_height=0.038 + (idx % 3) * 0.001,
            material=materials["water"],
            collection_name="Water",
            v_tile_m=16.0,
        )
        if obj is not None:
            counts["waterways"] += 1
            # Stone/earth riverbank strips along both edges of River Raisin
            if w_type == "river":
                bank_w = 4.2
                offset = river_width * 0.5 + bank_w * 0.5 - 0.3
                for side_idx, sign in enumerate((-1.0, 1.0)):
                    _create_strip_mesh(
                        f"RiverBank_{idx:03d}_{side_idx}",
                        ww["points"],
                        width=bank_w,
                        z_height=0.044,
                        material=materials["river_bank"],
                        collection_name="Water",
                        v_tile_m=8.0,
                        lateral_offset=sign * offset,
                    )

    return counts
