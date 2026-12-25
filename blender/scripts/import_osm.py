"""
GeoJSON parser and local coordinate projector for OpenStreetMap data.
Projects WGS84 (lon, lat) into local meters centered at (0, 0, 0) to prevent
floating-point jitter on mobile GPUs and Three.js/Rapier.
Clips long road/sidewalk/river polylines to the local playable map boundary.
"""
import json
import math
from dataclasses import dataclass, field


EARTH_RADIUS_M = 6378137.0


@dataclass
class MapOrigin:
    lat: float
    lon: float


@dataclass
class ParsedOsmFeatures:
    origin: MapOrigin
    buildings: list = field(default_factory=list)
    roads: list = field(default_factory=list)
    sidewalks: list = field(default_factory=list)
    parking: list = field(default_factory=list)
    parks: list = field(default_factory=list)
    tennis_courts: list = field(default_factory=list)
    playgrounds: list = field(default_factory=list)
    water: list = field(default_factory=list)
    waterways: list = field(default_factory=list)
    bounds_min: tuple = (-60.0, -60.0)
    bounds_max: tuple = (60.0, 60.0)


def project_lonlat(lon: float, lat: float, origin: MapOrigin) -> tuple:
    """Equirectangular local tangent projection in meters (Blender X=East, Y=North)."""
    lat_rad = math.radians(origin.lat)
    x = math.radians(lon - origin.lon) * EARTH_RADIUS_M * math.cos(lat_rad)
    y = math.radians(lat - origin.lat) * EARTH_RADIUS_M
    return (x, y)


def _extract_coords(features: list, buildings_only: bool = False) -> list:
    coords = []
    for feat in features:
        props = feat.get("properties") or {}
        if buildings_only and "building" not in props:
            continue
        geom = feat.get("geometry") or {}
        gtype = geom.get("type")
        gcoords = geom.get("coordinates") or []
        if gtype == "Point" and len(gcoords) >= 2:
            coords.append((gcoords[0], gcoords[1]))
        elif gtype == "LineString":
            for pt in gcoords:
                coords.append((pt[0], pt[1]))
        elif gtype in ("Polygon", "MultiLineString"):
            for ring in gcoords:
                for pt in ring:
                    coords.append((pt[0], pt[1]))
        elif gtype == "MultiPolygon":
            for poly in gcoords:
                for ring in poly:
                    for pt in ring:
                        coords.append((pt[0], pt[1]))
    return coords


def _clip_segment_aabb(p0: tuple, p1: tuple, min_x: float, min_y: float, max_x: float, max_y: float):
    """Liang-Barsky 2D segment clipping against an axis-aligned box."""
    x0, y0 = p0
    x1, y1 = p1
    dx = x1 - x0
    dy = y1 - y0
    t0, t1 = 0.0, 1.0

    for p, q in (
        (-dx, x0 - min_x),
        (dx, max_x - x0),
        (-dy, y0 - min_y),
        (dy, max_y - y0),
    ):
        if abs(p) < 1e-12:
            if q < 0.0:
                return None
        else:
            r = q / p
            if p < 0.0:
                if r > t1:
                    return None
                if r > t0:
                    t0 = r
            else:
                if r < t0:
                    return None
                if r < t1:
                    t1 = r

    return (x0 + t0 * dx, y0 + t0 * dy), (x0 + t1 * dx, y0 + t1 * dy)


def _clip_polyline(points: list, min_x: float, min_y: float, max_x: float, max_y: float) -> list:
    polylines = []
    current = []
    for i in range(len(points) - 1):
        clipped = _clip_segment_aabb(points[i], points[i + 1], min_x, min_y, max_x, max_y)
        if clipped is None:
            if len(current) >= 2:
                polylines.append(current)
            current = []
        else:
            a, b = clipped
            if not current:
                current = [a, b]
            else:
                if math.hypot(current[-1][0] - a[0], current[-1][1] - a[1]) > 1e-3:
                    if len(current) >= 2:
                        polylines.append(current)
                    current = [a, b]
                else:
                    current.append(b)
    if len(current) >= 2:
        polylines.append(current)
    return polylines


def parse_geojson_file(geojson_path: str, clip_margin_m: float = 55.0) -> ParsedOsmFeatures:
    with open(geojson_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    features = data.get("features", [])
    origin_coords = _extract_coords(features, buildings_only=True)
    if not origin_coords:
        origin_coords = _extract_coords(features, buildings_only=False)
    if not origin_coords:
        raise ValueError(f"No valid coordinates found in GeoJSON: {geojson_path}")

    lons = [c[0] for c in origin_coords]
    lats = [c[1] for c in origin_coords]
    origin = MapOrigin(
        lat=(min(lats) + max(lats)) * 0.5,
        lon=(min(lons) + max(lons)) * 0.5,
    )

    # Core bounds include buildings + parks/playgrounds/pitches so St. Mary's Park & River Raisin fit cleanly
    core_min_x, core_min_y = float("inf"), float("inf")
    core_max_x, core_max_y = float("-inf"), float("-inf")
    for feat in features:
        props = feat.get("properties") or {}
        if "building" in props or "leisure" in props or props.get("amenity") == "parking":
            for lon, lat in _extract_coords([feat], buildings_only=False):
                x, y = project_lonlat(lon, lat, origin)
                core_min_x = min(core_min_x, x)
                core_min_y = min(core_min_y, y)
                core_max_x = max(core_max_x, x)
                core_max_y = max(core_max_y, y)

    if core_min_x == float("inf"):
        core_min_x, core_min_y, core_max_x, core_max_y = -120.0, -120.0, 120.0, 120.0

    clip_min_x = core_min_x - clip_margin_m
    clip_min_y = core_min_y - clip_margin_m - 40.0  # extra south room for riverfront
    clip_max_x = core_max_x + clip_margin_m
    clip_max_y = core_max_y + clip_margin_m

    parsed = ParsedOsmFeatures(origin=origin)
    min_x, min_y = float("inf"), float("inf")
    max_x, max_y = float("-inf"), float("-inf")

    def track_points(pts):
        nonlocal min_x, min_y, max_x, max_y
        for x, y in pts:
            min_x = min(min_x, x)
            min_y = min(min_y, y)
            max_x = max(max_x, x)
            max_y = max(max_y, y)

    def proj_ring(ring):
        out = [project_lonlat(pt[0], pt[1], origin) for pt in ring]
        track_points(out)
        return out

    for feat in features:
        props = feat.get("properties") or {}
        geom = feat.get("geometry") or {}
        gtype = geom.get("type")
        gcoords = geom.get("coordinates") or []

        if not gcoords:
            continue

        if "building" in props and gtype in ("Polygon", "MultiPolygon"):
            polys = [gcoords] if gtype == "Polygon" else gcoords
            for poly in polys:
                if poly and len(poly[0]) >= 3:
                    parsed.buildings.append(
                        {
                            "id": feat.get("id", props.get("osm_id", "")),
                            "ring": proj_ring(poly[0]),
                            "props": props,
                        }
                    )
        elif "highway" in props and gtype in ("LineString", "MultiLineString"):
            lines = [gcoords] if gtype == "LineString" else gcoords
            hw = props.get("highway", "")
            for line in lines:
                if len(line) < 2:
                    continue
                proj_line = [project_lonlat(pt[0], pt[1], origin) for pt in line]
                clipped_parts = _clip_polyline(
                    proj_line, clip_min_x, clip_min_y, clip_max_x, clip_max_y
                )
                for part in clipped_parts:
                    track_points(part)
                    item = {
                        "id": feat.get("id", props.get("osm_id", "")),
                        "points": part,
                        "highway": hw,
                        "props": props,
                    }
                    if hw in ("footway", "path", "pedestrian", "sidewalk"):
                        parsed.sidewalks.append(item)
                    else:
                        parsed.roads.append(item)
        elif props.get("amenity") == "parking" and gtype == "Polygon":
            if len(gcoords[0]) >= 3:
                parsed.parking.append({"ring": proj_ring(gcoords[0]), "props": props})
        elif props.get("leisure") == "pitch" and props.get("sport") == "tennis" and gtype == "Polygon":
            if len(gcoords[0]) >= 3:
                parsed.tennis_courts.append({"ring": proj_ring(gcoords[0]), "props": props})
        elif props.get("leisure") == "playground" and gtype == "Polygon":
            if len(gcoords[0]) >= 3:
                parsed.playgrounds.append({"ring": proj_ring(gcoords[0]), "props": props})
        elif (
            props.get("leisure") in ("park", "pitch", "garden")
            or props.get("landuse") in ("grass", "recreation_ground", "meadow")
        ) and gtype == "Polygon":
            if len(gcoords[0]) >= 3:
                parsed.parks.append({"ring": proj_ring(gcoords[0]), "props": props})
        elif ("natural" in props and props.get("natural") == "water") or "waterway" in props:
            if gtype == "Polygon" and len(gcoords[0]) >= 3:
                parsed.water.append({"ring": proj_ring(gcoords[0]), "props": props})
            elif gtype in ("LineString", "MultiLineString"):
                lines = [gcoords] if gtype == "LineString" else gcoords
                ww = props.get("waterway", "river")
                for line in lines:
                    if len(line) < 2:
                        continue
                    proj_line = [project_lonlat(pt[0], pt[1], origin) for pt in line]
                    clipped_parts = _clip_polyline(
                        proj_line, clip_min_x, clip_min_y, clip_max_x, clip_max_y
                    )
                    for part in clipped_parts:
                        track_points(part)
                        parsed.waterways.append(
                            {
                                "id": feat.get("id", props.get("osm_id", "")),
                                "points": part,
                                "waterway": ww,
                                "props": props,
                            }
                        )

    if min_x != float("inf"):
        parsed.bounds_min = (min_x, min_y)
        parsed.bounds_max = (max_x, max_y)

    return parsed
