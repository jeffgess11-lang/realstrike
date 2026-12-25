"""
Extrudes OSM building footprints into textured, UV-mapped 3D buildings with
architectural roofs (parapets for institutional buildings, pitched roofs for
church and residential houses) and simplified collision boxes.
Clearly tracks whether height was tagged or approximated.
"""
import math
import bpy
import bmesh
from setup_environment import link_to_collection


DEFAULT_FLOOR_HEIGHT_M = 3.2


def _clean_ccw_ring(ring: list) -> list:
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


def _classify_building(props: dict, footprint_area: float) -> str:
    name = str(props.get("name", "")).lower()
    b_type = str(props.get("building", "yes")).lower()
    if "church" in name or b_type == "church":
        return "church"
    if "school" in name or b_type == "school" or footprint_area > 900.0:
        return "school"
    return "house"


def _parse_building_height(props: dict, kind: str, idx: int) -> tuple:
    raw_h = props.get("height")
    if raw_h is not None:
        try:
            cleaned = str(raw_h).lower().replace("m", "").strip()
            val = float(cleaned)
            if 2.0 <= val <= 250.0:
                return val, "osm_height"
        except ValueError:
            pass

    raw_levels = props.get("building:levels")
    if raw_levels is not None:
        try:
            levels = float(str(raw_levels).strip())
            if 1.0 <= levels <= 80.0:
                return levels * DEFAULT_FLOOR_HEIGHT_M, "osm_levels"
        except ValueError:
            pass

    if kind == "church":
        return 11.2, "approximated_church"
    if kind == "school":
        return 9.6, "approximated_school"
    # Subtle varied heights for residential neighborhood houses (1.5 - 2 stories)
    house_heights = (5.6, 6.4, 6.0, 6.8, 5.8)
    return house_heights[idx % len(house_heights)], "approximated_house"


def _pick_building_materials(kind: str, idx: int, materials: dict) -> tuple:
    if kind == "school":
        return materials["building_school"], materials["roof_flat"]
    if kind == "church":
        return materials["building_church"], materials["roof_shingle"]
    house_mats = (
        materials["building_house_cream"],
        materials["building_house_slate"],
        materials["building_house_brick"],
    )
    return house_mats[idx % len(house_mats)], materials["roof_shingle"]


def build_buildings(parsed, materials: dict) -> dict:
    created = 0
    approximated = 0

    for idx, bld in enumerate(parsed.buildings):
        ring = _clean_ccw_ring(bld["ring"])
        if len(ring) < 3:
            continue

        xs = [p[0] for p in ring]
        ys = [p[1] for p in ring]
        w = max(0.5, max(xs) - min(xs))
        d = max(0.5, max(ys) - min(ys))
        footprint_area = w * d

        props = bld.get("props") or {}
        kind = _classify_building(props, footprint_area)
        height, height_source = _parse_building_height(props, kind, idx)
        if height_source.startswith("approximated"):
            approximated += 1

        wall_mat, roof_mat = _pick_building_materials(kind, idx, materials)

        mesh = bpy.data.meshes.new(f"Building_{idx:03d}_Mesh")
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.verify()

        bottom_verts = [bm.verts.new((x, y, 0.0)) for x, y in ring]
        top_verts = [bm.verts.new((x, y, height)) for x, y in ring]

        tile_w = 5.4 if kind in ("school", "church") else 4.6
        tile_h = 3.2 if kind == "school" else (4.2 if kind == "church" else 3.0)

        n = len(ring)
        for i in range(n):
            j = (i + 1) % n
            edge_len = math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1])
            u_rep = max(1.0, round(edge_len / tile_w))
            v_rep = max(1.0, round(height / tile_h))
            try:
                f = bm.faces.new((bottom_verts[i], bottom_verts[j], top_verts[j], top_verts[i]))
                f.material_index = 0
                uvs = [(0.0, 0.0), (u_rep, 0.0), (u_rep, v_rep), (0.0, v_rep)]
                for loop, uv in zip(f.loops, uvs):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass

        # Roof geometry: pitched hip/ridge roof for convex houses/church, parapeted flat roof for school
        use_pitched_roof = kind in ("house", "church") and n <= 8
        if use_pitched_roof:
            cx = sum(xs) / n
            cy = sum(ys) / n
            ridge_h = 3.2 if kind == "church" else 2.2
            apex = bm.verts.new((cx, cy, height + ridge_h))
            for i in range(n):
                j = (i + 1) % n
                try:
                    rf = bm.faces.new((top_verts[i], top_verts[j], apex))
                    rf.material_index = 1
                    for loop in rf.loops:
                        co = loop.vert.co
                        loop[uv_layer].uv = (co.x / 4.5, co.y / 4.5)
                except ValueError:
                    pass
        else:
            # Flat roof + architectural parapet trim band around perimeter
            try:
                roof_face = bm.faces.new(top_verts)
                roof_face.material_index = 1
                for loop in roof_face.loops:
                    co = loop.vert.co
                    loop[uv_layer].uv = (co.x / 8.0, co.y / 8.0)
            except ValueError:
                pass

            # Subtle stone coping rim along roofline
            parapet_h = 0.55
            parapet_verts = [bm.verts.new((x, y, height + parapet_h)) for x, y in ring]
            for i in range(n):
                j = (i + 1) % n
                try:
                    pf = bm.faces.new((top_verts[i], top_verts[j], parapet_verts[j], parapet_verts[i]))
                    pf.material_index = 2
                    for loop in pf.loops:
                        loop[uv_layer].uv = (0.0, 0.0)
                except ValueError:
                    pass

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()

        if len(mesh.polygons) == 0:
            continue

        obj = bpy.data.objects.new(f"Building_{idx:03d}", mesh)
        obj.data.materials.append(wall_mat)
        obj.data.materials.append(roof_mat)
        obj.data.materials.append(materials["trim_stone"])
        obj["height_source"] = height_source
        obj["building_kind"] = kind
        obj["osm_name"] = str(props.get("name", ""))
        link_to_collection(obj, "Buildings")

        # Add signature architectural landmarks (church steeple + school rooftop HVAC & entrance canopy)
        cx = (min(xs) + max(xs)) * 0.5
        cy = (min(ys) + max(ys)) * 0.5
        if kind == "church":
            _add_church_steeple(f"ChurchSteeple_{idx:03d}", cx, min(ys) + d * 0.22, height, materials)
        elif kind == "school":
            _add_school_details(f"SchoolDetails_{idx:03d}", cx, cy, min(ys), height, materials)

        # Simplified AABB collision proxy for fast Rapier/server physics
        col_mesh = bpy.data.meshes.new(f"Col_Building_{idx:03d}_Mesh")
        cbm = bmesh.new()
        bmesh.ops.create_cube(cbm, size=1.0)
        for v in cbm.verts:
            v.co.x = cx + v.co.x * w
            v.co.y = cy + v.co.y * d
            v.co.z = height * 0.5 + v.co.z * height
        cbm.to_mesh(col_mesh)
        cbm.free()

        col_obj = bpy.data.objects.new(f"Col_Building_{idx:03d}", col_mesh)
        col_obj["is_collision"] = True
        col_obj.display_type = "WIRE"
        link_to_collection(col_obj, "Collision")

        created += 1

    return {"buildings": created, "approximated_heights": approximated}


def _add_church_steeple(name: str, x: float, y: float, roof_z: float, materials: dict):
    """Adds a bell tower, oxidized-copper spire, and gold cross to Saint Mary Church."""
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()

    def add_box(bx, by, bz, sx, sy, sz, mat_idx):
        before = set(bm.faces)
        res = bmesh.ops.create_cube(bm, size=1.0)
        for v in res["verts"]:
            v.co.x = bx + v.co.x * sx
            v.co.y = by + v.co.y * sy
            v.co.z = bz + v.co.z * sz
        for f in bm.faces:
            if f not in before:
                f.material_index = mat_idx

    # Square limestone bell tower rising above roof
    tower_h = 8.0
    add_box(x, y, roof_z + tower_h * 0.5 - 0.5, 5.2, 5.2, tower_h, 0)
    # Belfry cornice ledge
    add_box(x, y, roof_z + tower_h - 0.4, 5.8, 5.8, 0.55, 0)

    # Tall octagonal spire
    before = set(bm.faces)
    spire_h = 11.5
    spire = bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=True,
        segments=8,
        radius1=2.6,
        radius2=0.06,
        depth=spire_h,
    )
    for v in spire["verts"]:
        v.co.x += x
        v.co.y += y
        v.co.z += roof_z + tower_h + spire_h * 0.5 - 0.2
    for f in bm.faces:
        if f not in before:
            f.material_index = 1

    # Gold cross at apex
    cross_z = roof_z + tower_h + spire_h + 0.7
    add_box(x, y, cross_z, 0.22, 0.22, 2.2, 2)
    add_box(x, y, cross_z + 0.35, 1.25, 0.22, 0.22, 2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(materials["trim_stone"])
    obj.data.materials.append(materials["steeple_copper"])
    obj.data.materials.append(materials["gold_cross"])
    link_to_collection(obj, "Buildings")


def _add_school_details(name: str, cx: float, cy: float, south_y: float, roof_z: float, materials: dict):
    """Adds rooftop HVAC units and a front stone entrance portico to the school."""
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()

    def add_box(bx, by, bz, sx, sy, sz, mat_idx):
        before = set(bm.faces)
        res = bmesh.ops.create_cube(bm, size=1.0)
        for v in res["verts"]:
            v.co.x = bx + v.co.x * sx
            v.co.y = by + v.co.y * sy
            v.co.z = bz + v.co.z * sz
        for f in bm.faces:
            if f not in before:
                f.material_index = mat_idx

    # Rooftop mechanical HVAC units
    for hx, hy, sx, sy, sz in (
        (cx - 18.0, cy + 6.0, 4.2, 3.0, 1.6),
        (cx - 8.0, cy + 12.0, 3.4, 2.6, 1.4),
        (cx + 12.0, cy - 4.0, 4.6, 2.8, 1.5),
        (cx + 28.0, cy - 6.0, 3.5, 2.5, 1.3),
    ):
        add_box(hx, hy, roof_z + sz * 0.5, sx, sy, sz, 0)

    # Front entrance canopy/portico facing West Elm Ave
    ey = south_y - 1.6
    add_box(cx - 10.0, ey, 3.6, 9.0, 3.2, 0.55, 1)
    add_box(cx - 14.0, ey - 1.1, 1.8, 0.45, 0.45, 3.6, 1)
    add_box(cx - 6.0, ey - 1.1, 1.8, 0.45, 0.45, 3.6, 1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(materials["hvac_metal"])
    obj.data.materials.append(materials["trim_stone"])
    link_to_collection(obj, "Buildings")
