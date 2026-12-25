"""
Generates lightweight, iPad-friendly street furniture, trees, street lamps,
and tactical FPS cover (concrete planters, parked car silhouettes) along
streets, parks, and parking lots without overlapping building footprints.
"""
import math
import bpy
import bmesh
from setup_environment import link_to_collection


def _building_aabbs(parsed) -> list:
    boxes = []
    for b in parsed.buildings:
        xs = [p[0] for p in b["ring"]]
        ys = [p[1] for p in b["ring"]]
        if xs and ys:
            boxes.append((min(xs) - 2.5, min(ys) - 2.5, max(xs) + 2.5, max(ys) + 2.5))
    return boxes


def _hits_building(x: float, y: float, boxes: list) -> bool:
    for x0, y0, x1, y1 in boxes:
        if x0 <= x <= x1 and y0 <= y <= y1:
            return True
    return False


def _create_tree(name: str, x: float, y: float, scale: float, materials: dict):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()

    # Low-poly 6-sided trunk
    trunk = bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=6,
        radius1=0.22 * scale,
        radius2=0.14 * scale,
        depth=2.4 * scale,
    )
    for v in trunk["verts"]:
        v.co.x += x
        v.co.y += y
        v.co.z += 1.2 * scale
    for f in bm.faces:
        f.material_index = 0

    trunk_faces = set(bm.faces)

    # Low-poly 2-tier foliage crown
    c1 = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.75 * scale)
    for v in c1["verts"]:
        v.co.x += x
        v.co.y += y
        v.co.z = v.co.z * 0.85 + 3.4 * scale

    c2 = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.25 * scale)
    for v in c2["verts"]:
        v.co.x += x + 0.35 * scale
        v.co.y += y - 0.25 * scale
        v.co.z = v.co.z * 0.8 + 4.6 * scale

    for f in bm.faces:
        if f not in trunk_faces:
            f.material_index = 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(materials["tree_bark"])
    obj.data.materials.append(materials["tree_foliage"])
    link_to_collection(obj, "StreetFurniture")
    return obj


def _create_street_lamp(name: str, x: float, y: float, angle: float, materials: dict):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()

    pole = bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=6,
        radius1=0.10,
        radius2=0.07,
        depth=5.4,
    )
    for v in pole["verts"]:
        v.co.x += x
        v.co.y += y
        v.co.z += 2.7
    for f in bm.faces:
        f.material_index = 0
    pole_faces = set(bm.faces)

    # Lamp head arm
    arm_dx = math.cos(angle) * 0.9
    arm_dy = math.sin(angle) * 0.9
    head = bmesh.ops.create_cube(bm, size=1.0)
    for v in head["verts"]:
        v.co.x = x + arm_dx + v.co.x * 0.55
        v.co.y = y + arm_dy + v.co.y * 0.28
        v.co.z = 5.35 + v.co.z * 0.16

    for f in bm.faces:
        if f not in pole_faces:
            f.material_index = 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(materials["lamp_metal"])
    obj.data.materials.append(materials["lamp_glow"])
    link_to_collection(obj, "StreetFurniture")
    return obj


def _create_parked_car(name: str, x: float, y: float, angle: float, body_mat, materials: dict):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()
    cos_a = math.cos(angle)
    sin_a = math.sin(angle)

    def add_part(lx, ly, lz, sx, sy, sz, mat_idx):
        res = bmesh.ops.create_cube(bm, size=1.0)
        before = set(bm.faces)
        for v in res["verts"]:
            px = lx + v.co.x * sx
            py = ly + v.co.y * sy
            pz = lz + v.co.z * sz
            v.co.x = x + px * cos_a - py * sin_a
            v.co.y = y + px * sin_a + py * cos_a
            v.co.z = pz
        for f in bm.faces:
            if f not in before:
                f.material_index = mat_idx

    # Lower chassis + upper cabin (head-glitch-friendly waist-to-chest FPS cover)
    add_part(0.0, 0.0, 0.52, 4.3, 1.85, 0.72, 0)
    add_part(-0.15, 0.0, 1.12, 2.2, 1.60, 0.54, 1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(body_mat)
    obj.data.materials.append(materials["lamp_metal"])
    link_to_collection(obj, "StreetFurniture")
    return obj


def _create_concrete_planter(name: str, x: float, y: float, materials: dict):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()
    res = bmesh.ops.create_cube(bm, size=1.0)
    for v in res["verts"]:
        v.co.x = x + v.co.x * 2.2
        v.co.y = y + v.co.y * 1.1
        v.co.z = 0.55 + v.co.z * 1.1
    for f in bm.faces:
        f.material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(materials["cover_concrete"])
    link_to_collection(obj, "StreetFurniture")
    return obj


def _create_school_bus(name: str, x: float, y: float, angle: float, materials: dict):
    """Low-poly classic yellow school bus for the school parking lot."""
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()
    cos_a = math.cos(angle)
    sin_a = math.sin(angle)

    def add_part(lx, ly, lz, sx, sy, sz, mat_idx):
        before = set(bm.faces)
        res = bmesh.ops.create_cube(bm, size=1.0)
        for v in res["verts"]:
            px = lx + v.co.x * sx
            py = ly + v.co.y * sy
            pz = lz + v.co.z * sz
            v.co.x = x + px * cos_a - py * sin_a
            v.co.y = y + px * sin_a + py * cos_a
            v.co.z = pz
        for f in bm.faces:
            if f not in before:
                f.material_index = mat_idx

    # Main yellow cabin + hood
    add_part(-0.4, 0.0, 1.55, 8.6, 2.45, 2.25, 0)
    add_part(4.5, 0.0, 1.05, 1.6, 2.15, 1.25, 0)
    # Dark window band + bumper + wheels
    add_part(-0.4, 0.0, 2.05, 8.66, 2.50, 0.65, 1)
    add_part(0.0, 0.0, 0.42, 9.6, 2.52, 0.22, 1)
    for wx in (-2.8, 3.0):
        for wy in (-1.15, 1.15):
            add_part(wx, wy, 0.45, 0.95, 0.35, 0.9, 1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(materials["bus_yellow"])
    obj.data.materials.append(materials["bus_dark"])
    link_to_collection(obj, "StreetFurniture")
    return obj


def _create_park_bench(name: str, x: float, y: float, angle: float, materials: dict):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()
    cos_a = math.cos(angle)
    sin_a = math.sin(angle)

    def add_part(lx, ly, lz, sx, sy, sz, mat_idx):
        before = set(bm.faces)
        res = bmesh.ops.create_cube(bm, size=1.0)
        for v in res["verts"]:
            px = lx + v.co.x * sx
            py = ly + v.co.y * sy
            pz = lz + v.co.z * sz
            v.co.x = x + px * cos_a - py * sin_a
            v.co.y = y + px * sin_a + py * cos_a
            v.co.z = pz
        for f in bm.faces:
            if f not in before:
                f.material_index = mat_idx

    add_part(0.0, 0.0, 0.48, 2.0, 0.55, 0.12, 0)
    add_part(0.0, -0.24, 0.82, 2.0, 0.10, 0.52, 0)
    add_part(-0.82, 0.0, 0.24, 0.12, 0.52, 0.48, 1)
    add_part(0.82, 0.0, 0.24, 0.12, 0.52, 0.48, 1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(materials["bench_wood"])
    obj.data.materials.append(materials["lamp_metal"])
    link_to_collection(obj, "StreetFurniture")
    return obj


def build_street_props(parsed, materials: dict) -> dict:
    b_boxes = _building_aabbs(parsed)
    counts = {"trees": 0, "lamps": 0, "cars": 0, "buses": 0, "benches": 0, "planters": 0}
    placed_pts = []

    def is_clear(x: float, y: float, min_dist: float = 5.0) -> bool:
        if _hits_building(x, y, b_boxes):
            return False
        for px, py in placed_pts:
            if math.hypot(x - px, y - py) < min_dist:
                return False
        return True

    # Place street lamps & trees along main roads
    for r_idx, road in enumerate(parsed.roads):
        hw = road.get("highway", "residential")
        if hw not in ("tertiary", "secondary", "primary", "residential"):
            continue
        pts = road["points"]
        for i in range(len(pts) - 1):
            x0, y0 = pts[i]
            x1, y1 = pts[i + 1]
            dx, dy = x1 - x0, y1 - y0
            seg_len = math.hypot(dx, dy)
            if seg_len < 1.0:
                continue
            nx, ny = -dy / seg_len, dx / seg_len
            angle = math.atan2(ny, nx)
            steps = int(seg_len // 15.0)
            for s in range(steps):
                t = (s + 0.5) / max(1, steps)
                px = x0 + dx * t
                py = y0 + dy * t
                lx = px + nx * 5.2
                ly = py + ny * 5.2
                if counts["lamps"] < 28 and is_clear(lx, ly, 14.0):
                    _create_street_lamp(f"Lamp_{counts['lamps']:02d}", lx, ly, angle + math.pi, materials)
                    placed_pts.append((lx, ly))
                    counts["lamps"] += 1

                for side in (-1.0, 1.0):
                    tx = px + side * nx * 8.2
                    ty = py + side * ny * 8.2
                    if counts["trees"] < 56 and is_clear(tx, ty, 9.5):
                        scale = 0.85 + ((r_idx + s) % 4) * 0.16
                        _create_tree(f"Tree_{counts['trees']:02d}", tx, ty, scale, materials)
                        placed_pts.append((tx, ty))
                        counts["trees"] += 1

    # Place yellow school buses in the school parking lot / service drives
    for lot in parsed.parking:
        props = lot.get("props") or {}
        name_l = str(props.get("name", "")).lower()
        ring = lot["ring"]
        xs = [p[0] for p in ring]
        ys = [p[1] for p in ring]
        if not xs or not ys:
            continue
        cx = (min(xs) + max(xs)) * 0.5
        cy = (min(ys) + max(ys)) * 0.5
        if "smcc" in name_l or "saint mary" in name_l or (cy > -20 and cy < 110 and abs(cx) < 80):
            for bx_off, by_off, ang in (
                (-10.0, 0.0, 0.0),
                (-10.0, 6.0, 0.0),
                (4.0, 0.0, 0.0),
                (4.0, 6.0, 0.0),
            ):
                bx, by = cx + bx_off, cy + by_off
                if counts["buses"] < 4 and is_clear(bx, by, 5.5):
                    _create_school_bus(f"SchoolBus_{counts['buses']:02d}", bx, by, ang, materials)
                    placed_pts.append((bx, by))
                    counts["buses"] += 1

    # Add extra park trees & wooden benches in St. Mary's Park (along riverfront & park lawn)
    for park in parsed.parks:
        ring = park["ring"]
        xs = [p[0] for p in ring]
        ys = [p[1] for p in ring]
        if not xs or not ys:
            continue
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)
        for ix in range(4):
            for iy in range(2):
                px = min_x + (max_x - min_x) * (0.18 + ix * 0.21)
                py = min_y + (max_y - min_y) * (0.28 + iy * 0.42)
                if counts["trees"] < 72 and is_clear(px, py, 10.0):
                    _create_tree(f"ParkTree_{counts['trees']:02d}", px, py, 1.1 + (ix % 3) * 0.15, materials)
                    placed_pts.append((px, py))
                    counts["trees"] += 1
                if counts["benches"] < 8 and is_clear(px + 3.2, py - 2.0, 4.0):
                    _create_park_bench(f"ParkBench_{counts['benches']:02d}", px + 3.2, py - 2.0, 0.0, materials)
                    placed_pts.append((px + 3.2, py - 2.0))
                    counts["benches"] += 1

    # Place parked cars along service/parking drives
    car_mats = (materials["car_blue"], materials["car_red"], materials["car_silver"])
    for road in parsed.roads:
        if road.get("highway") != "service":
            continue
        pts = road["points"]
        if len(pts) < 2:
            continue
        x0, y0 = pts[0]
        x1, y1 = pts[1]
        dx, dy = x1 - x0, y1 - y0
        seg_len = math.hypot(dx, dy)
        if seg_len < 6.0:
            continue
        ang = math.atan2(dy, dx)
        nx, ny = -dy / seg_len, dx / seg_len
        cx = x0 + dx * 0.5 + nx * 2.8
        cy = y0 + dy * 0.5 + ny * 2.8
        if counts["cars"] < 10 and is_clear(cx, cy, 6.5):
            _create_parked_car(
                f"ParkedCar_{counts['cars']:02d}",
                cx,
                cy,
                ang,
                car_mats[counts["cars"] % len(car_mats)],
                materials,
            )
            placed_pts.append((cx, cy))
            counts["cars"] += 1

    for px, py in ((-12.0, -28.0), (14.0, -28.0), (-22.0, 12.0), (18.0, 14.0)):
        if is_clear(px, py, 5.0):
            _create_concrete_planter(f"Planter_{counts['planters']:02d}", px, py, materials)
            placed_pts.append((px, py))
            counts["planters"] += 1

    return counts
