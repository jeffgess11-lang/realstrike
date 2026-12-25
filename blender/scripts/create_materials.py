"""
Mobile-friendly glTF-compatible PBR materials with packed procedural PNG textures.
Generates lightweight 256x256 tileable textures in Python (zero external assets,
100% original, fast to upload on iPad 9th/10th Gen WebGL2).
"""
import math
import bpy


def _hash2(x: int, y: int, seed: int = 0) -> float:
    n = (x * 374761393 + y * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def _clamp(v: float) -> float:
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


def _create_image_from_fn(name: str, size: int, pixel_fn):
    if name in bpy.data.images:
        return bpy.data.images[name]
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False)
    pixels = [0.0] * (size * size * 4)
    idx = 0
    for y in range(size):
        v = y / size
        for x in range(size):
            u = x / size
            r, g, b = pixel_fn(x, y, u, v, size)
            pixels[idx] = _clamp(r)
            pixels[idx + 1] = _clamp(g)
            pixels[idx + 2] = _clamp(b)
            pixels[idx + 3] = 1.0
            idx += 4
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def _make_textured_pbr(name: str, img, roughness: float, metallic: float = 0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if img is not None:
            tex_node = nt.nodes.new("ShaderNodeTexImage")
            tex_node.image = img
            tex_node.extension = "REPEAT"
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def _make_solid_pbr(name: str, rgba: tuple, roughness: float, metallic: float = 0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def _smooth_noise(u: float, v: float, freq: int, seed: int) -> float:
    """Tileable smooth bilinear value noise on [0, 1) x [0, 1)."""
    fu = (u * freq) % freq
    fv = (v * freq) % freq
    x0 = int(fu) % freq
    y0 = int(fv) % freq
    x1 = (x0 + 1) % freq
    y1 = (y0 + 1) % freq
    tx = fu - int(fu)
    ty = fv - int(fv)
    tx = tx * tx * (3.0 - 2.0 * tx)
    ty = ty * ty * (3.0 - 2.0 * ty)
    c00 = _hash2(x0, y0, seed)
    c10 = _hash2(x1, y0, seed)
    c01 = _hash2(x0, y1, seed)
    c11 = _hash2(x1, y1, seed)
    return (c00 * (1 - tx) + c10 * tx) * (1 - ty) + (c01 * (1 - tx) + c11 * tx) * ty


def _tex_grass(x, y, u, v, size):
    n1 = _smooth_noise(u, v, 8, 11)
    n2 = _smooth_noise(u, v, 24, 29)
    n3 = _hash2(x, y, 7)
    blend = 0.45 * n1 + 0.35 * n2 + 0.20 * n3
    return (0.16 + blend * 0.08, 0.31 + blend * 0.13, 0.13 + blend * 0.06)


def _tex_ground_lawn(x, y, u, v, size):
    n1 = _smooth_noise(u, v, 6, 41)
    n2 = _smooth_noise(u, v, 20, 53)
    n3 = _hash2(x, y, 67)
    blend = 0.45 * n1 + 0.35 * n2 + 0.20 * n3
    return (0.19 + blend * 0.08, 0.32 + blend * 0.12, 0.15 + blend * 0.06)


def _tex_asphalt_road(x, y, u, v, size):
    grain = (_hash2(x, y, 3) - 0.5) * 0.05 + (_hash2(x // 3, y // 3, 5) - 0.5) * 0.03
    base = 0.11 + grain
    # Edge white lines
    if 0.05 < u < 0.08 or 0.92 < u < 0.95:
        return (0.76 + grain, 0.76 + grain, 0.74 + grain)
    # Dashed yellow center line
    if 0.482 < u < 0.518 and (v % 0.5) < 0.28:
        return (0.85, 0.68, 0.14)
    return (base, base * 1.02, base * 1.08)


def _tex_asphalt_service(x, y, u, v, size):
    grain = (_hash2(x, y, 17) - 0.5) * 0.055
    base = 0.15 + grain
    return (base, base * 1.02, base * 1.06)


def _tex_parking(x, y, u, v, size):
    grain = (_hash2(x, y, 23) - 0.5) * 0.045
    base = 0.13 + grain
    # Crisp painted parking bay stripes
    if (u % 0.25) < 0.016 and (0.1 < v < 0.45 or 0.55 < v < 0.9):
        return (0.82, 0.82, 0.80)
    if 0.49 < v < 0.51:
        return (0.75, 0.75, 0.73)
    return (base, base * 1.02, base * 1.07)


def _tex_sidewalk(x, y, u, v, size):
    grain = (_hash2(x, y, 31) - 0.5) * 0.04
    # Expansion joints
    if (u % 0.5) < 0.02 or (v % 0.5) < 0.02:
        return (0.34, 0.35, 0.36)
    base = 0.58 + grain
    return (base, base * 0.99, base * 0.96)


def _tex_brick_school(x, y, u, v, size):
    # Brick pattern with recessed institutional windows (1 floor per V tile, 2 bays per U tile)
    bu = (u * 2.0) % 1.0
    bv = v
    # Concrete floor band at bottom of story
    if bv < 0.08:
        g = (_hash2(x, y, 61) - 0.5) * 0.03
        return (0.62 + g, 0.60 + g, 0.56 + g)
    # Window opening
    if 0.18 < bu < 0.82 and 0.24 < bv < 0.80:
        # Stone sill & lintel
        if bv < 0.29 or bv > 0.75:
            return (0.68, 0.66, 0.61)
        # Mullions
        if abs(bu - 0.5) < 0.025 or abs(bv - 0.52) < 0.025 or bu < 0.21 or bu > 0.79:
            return (0.82, 0.82, 0.80)
        # Glass reflection gradient
        sky = 0.10 + (bv - 0.29) * 0.35
        return (0.10 + sky * 0.4, 0.18 + sky * 0.6, 0.28 + sky * 0.8)
    # Running-bond red brick
    row = int(v * 24)
    col = int((u * 12) + (0.5 if row % 2 else 0.0))
    in_mortar = ((v * 24) % 1.0) < 0.12 or (((u * 12) + (0.5 if row % 2 else 0.0)) % 1.0) < 0.07
    if in_mortar:
        return (0.56, 0.53, 0.49)
    tone = (_hash2(col, row, 71) - 0.5) * 0.12
    return (0.52 + tone, 0.23 + tone * 0.5, 0.17 + tone * 0.4)


def _tex_church_stone(x, y, u, v, size):
    bu = (u * 2.0) % 1.0
    bv = v
    # Tall gothic/arched window
    dx = (bu - 0.5) / 0.22
    in_arch = bv > 0.62 and (dx * dx + ((bv - 0.62) / 0.22) ** 2) < 1.0
    in_rect = 0.28 < bu < 0.72 and 0.20 < bv <= 0.62
    if in_rect or in_arch:
        if abs(bu - 0.5) < 0.02 or abs(bv - 0.42) < 0.02:
            return (0.25, 0.24, 0.22)
        tint = 0.12 * math.sin(bv * 18.0)
        return (0.14 + tint, 0.22 + tint * 0.5, 0.36 - tint * 0.5)
    # Ashlar limestone blocks
    row = int(v * 14)
    col = int((u * 7) + (0.5 if row % 2 else 0.0))
    in_seam = ((v * 14) % 1.0) < 0.07 or (((u * 7) + (0.5 if row % 2 else 0.0)) % 1.0) < 0.05
    if in_seam:
        return (0.48, 0.46, 0.42)
    tone = (_hash2(col, row, 83) - 0.5) * 0.08
    return (0.68 + tone, 0.65 + tone, 0.58 + tone)


def _make_house_siding_fn(base_rgb: tuple, seed: int):
    def fn(x, y, u, v, size):
        bu = (u * 2.0) % 1.0
        bv = v
        # Foundation strip
        if bv < 0.12:
            return (0.38, 0.37, 0.36)
        # Residential window with white trim
        if 0.26 < bu < 0.74 and 0.30 < bv < 0.76:
            if bu < 0.30 or bu > 0.70 or bv < 0.34 or bv > 0.72:
                return (0.88, 0.88, 0.86)
            if abs(bu - 0.5) < 0.02 or abs(bv - 0.53) < 0.02:
                return (0.85, 0.85, 0.83)
            return (0.12, 0.19, 0.28)
        # Horizontal clapboard siding lines
        plank = (v * 20.0) % 1.0
        shade = 0.88 + 0.14 * plank + (_hash2(x // 4, y // 4, seed) - 0.5) * 0.03
        return (base_rgb[0] * shade, base_rgb[1] * shade, base_rgb[2] * shade)

    return fn


def _tex_roof_flat(x, y, u, v, size):
    n = (_hash2(x // 2, y // 2, 97) - 0.5) * 0.06
    seam = -0.04 if ((u * 4) % 1.0) < 0.03 or ((v * 4) % 1.0) < 0.03 else 0.0
    base = 0.28 + n + seam
    return (base, base * 1.01, base * 1.03)


def _tex_roof_shingle(x, y, u, v, size):
    row = int(v * 16)
    col = int((u * 10) + (0.5 if row % 2 else 0.0))
    tone = (_hash2(col, row, 109) - 0.5) * 0.07
    shadow = -0.05 if ((v * 16) % 1.0) < 0.14 else 0.0
    base = 0.22 + tone + shadow
    return (base * 1.05, base * 0.96, base * 0.92)


def _tex_river_water(x, y, u, v, size):
    w1 = _smooth_noise(u, v, 8, 211)
    w2 = _smooth_noise(u, v, 24, 223)
    ripple = 0.04 * math.sin((v * 20.0 + w1 * 4.0) * math.pi)
    b = 0.5 * w1 + 0.5 * w2
    return (
        0.07 + b * 0.05 + ripple * 0.3,
        0.22 + b * 0.10 + ripple * 0.5,
        0.34 + b * 0.14 + ripple * 0.6,
    )


def _tex_river_bank(x, y, u, v, size):
    n = _smooth_noise(u, v, 14, 239) * 0.10 + (_hash2(x, y, 241) - 0.5) * 0.05
    return (0.34 + n, 0.31 + n, 0.26 + n)


def _tex_tennis_court(x, y, u, v, size):
    # Classic blue-green acrylic tennis court with crisp white boundary & service lines
    if (
        0.06 < u < 0.08
        or 0.92 < u < 0.94
        or 0.06 < v < 0.08
        or 0.92 < v < 0.94
        or (0.49 < v < 0.51 and 0.06 < u < 0.94)
        or (0.28 < v < 0.295 and 0.16 < u < 0.84)
        or (0.705 < v < 0.72 and 0.16 < u < 0.84)
        or (0.492 < u < 0.508 and 0.28 < v < 0.72)
    ):
        return (0.90, 0.90, 0.88)
    if 0.08 <= u <= 0.92 and 0.08 <= v <= 0.92:
        return (0.14, 0.34, 0.52)  # Inner court blue
    return (0.16, 0.40, 0.24)  # Outer apron green


def _tex_playground(x, y, u, v, size):
    n = _smooth_noise(u, v, 16, 251) * 0.09 + (_hash2(x, y, 257) - 0.5) * 0.05
    return (0.58 + n, 0.45 + n, 0.29 + n)


def create_material_library() -> dict:
    size = 256
    return {
        "ground": _make_textured_pbr(
            "Mat_Ground", _create_image_from_fn("Tex_GroundLawn", size, _tex_ground_lawn), 0.95
        ),
        "asphalt": _make_textured_pbr(
            "Mat_Asphalt", _create_image_from_fn("Tex_AsphaltRoad", size, _tex_asphalt_road), 0.88
        ),
        "asphalt_service": _make_textured_pbr(
            "Mat_AsphaltService",
            _create_image_from_fn("Tex_AsphaltService", size, _tex_asphalt_service),
            0.90,
        ),
        "sidewalk": _make_textured_pbr(
            "Mat_Sidewalk", _create_image_from_fn("Tex_Sidewalk", size, _tex_sidewalk), 0.85
        ),
        "curb": _make_solid_pbr("Mat_Curb", (0.50, 0.50, 0.49, 1.0), 0.85),
        "parking": _make_textured_pbr(
            "Mat_Parking", _create_image_from_fn("Tex_Parking", size, _tex_parking), 0.90
        ),
        "park": _make_textured_pbr(
            "Mat_ParkGrass", _create_image_from_fn("Tex_GrassTurf", size, _tex_grass), 0.95
        ),
        "water": _make_textured_pbr(
            "Mat_Water", _create_image_from_fn("Tex_RiverWater", size, _tex_river_water), 0.18
        ),
        "river_bank": _make_textured_pbr(
            "Mat_RiverBank", _create_image_from_fn("Tex_RiverBank", size, _tex_river_bank), 0.92
        ),
        "tennis_court": _make_textured_pbr(
            "Mat_TennisCourt",
            _create_image_from_fn("Tex_TennisCourt", size, _tex_tennis_court),
            0.78,
        ),
        "playground": _make_textured_pbr(
            "Mat_Playground",
            _create_image_from_fn("Tex_Playground", size, _tex_playground),
            0.94,
        ),
        "building_school": _make_textured_pbr(
            "Mat_BuildingSchool",
            _create_image_from_fn("Tex_BrickSchool", size, _tex_brick_school),
            0.84,
        ),
        "building_church": _make_textured_pbr(
            "Mat_BuildingChurch",
            _create_image_from_fn("Tex_ChurchStone", size, _tex_church_stone),
            0.82,
        ),
        "building_house_cream": _make_textured_pbr(
            "Mat_HouseCream",
            _create_image_from_fn(
                "Tex_HouseCream", size, _make_house_siding_fn((0.76, 0.72, 0.63), 131)
            ),
            0.84,
        ),
        "building_house_slate": _make_textured_pbr(
            "Mat_HouseSlate",
            _create_image_from_fn(
                "Tex_HouseSlate", size, _make_house_siding_fn((0.50, 0.56, 0.62), 149)
            ),
            0.84,
        ),
        "building_house_brick": _make_textured_pbr(
            "Mat_HouseBrick",
            _create_image_from_fn(
                "Tex_HouseBrick", size, _make_house_siding_fn((0.64, 0.48, 0.40), 163)
            ),
            0.85,
        ),
        "roof_flat": _make_textured_pbr(
            "Mat_RoofFlat", _create_image_from_fn("Tex_RoofFlat", size, _tex_roof_flat), 0.88
        ),
        "roof_shingle": _make_textured_pbr(
            "Mat_RoofShingle",
            _create_image_from_fn("Tex_RoofShingle", size, _tex_roof_shingle),
            0.86,
        ),
        "trim_stone": _make_solid_pbr("Mat_TrimStone", (0.72, 0.70, 0.65, 1.0), 0.82),
        "tree_bark": _make_solid_pbr("Mat_TreeBark", (0.28, 0.20, 0.14, 1.0), 0.92),
        "tree_foliage": _make_solid_pbr("Mat_TreeFoliage", (0.16, 0.36, 0.15, 1.0), 0.88),
        "lamp_metal": _make_solid_pbr("Mat_LampMetal", (0.18, 0.20, 0.22, 1.0), 0.40, 0.7),
        "lamp_glow": _make_solid_pbr("Mat_LampGlow", (0.98, 0.92, 0.75, 1.0), 0.20),
        "cover_concrete": _make_solid_pbr("Mat_CoverConcrete", (0.56, 0.56, 0.54, 1.0), 0.88),
        "car_blue": _make_solid_pbr("Mat_CarBlue", (0.16, 0.28, 0.46, 1.0), 0.35, 0.3),
        "car_red": _make_solid_pbr("Mat_CarRed", (0.56, 0.16, 0.16, 1.0), 0.35, 0.3),
        "car_silver": _make_solid_pbr("Mat_CarSilver", (0.64, 0.66, 0.68, 1.0), 0.30, 0.5),
        "bus_yellow": _make_solid_pbr("Mat_BusYellow", (0.92, 0.68, 0.08, 1.0), 0.38, 0.15),
        "bus_dark": _make_solid_pbr("Mat_BusDark", (0.10, 0.12, 0.14, 1.0), 0.35, 0.2),
        "bench_wood": _make_solid_pbr("Mat_BenchWood", (0.42, 0.26, 0.14, 1.0), 0.88),
        "hvac_metal": _make_solid_pbr("Mat_HvacMetal", (0.58, 0.60, 0.62, 1.0), 0.55, 0.4),
        "steeple_copper": _make_solid_pbr("Mat_SteepleCopper", (0.24, 0.44, 0.38, 1.0), 0.48, 0.35),
        "gold_cross": _make_solid_pbr("Mat_GoldCross", (0.88, 0.72, 0.22, 1.0), 0.25, 0.8),
        "collision": _make_solid_pbr("Mat_Collision", (0.10, 0.85, 0.20, 1.0), 1.0),
    }
