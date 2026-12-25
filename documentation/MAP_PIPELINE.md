# REALSTRIKE 3D Map Pipeline Guide

## Overview
REALSTRIKE uses an automated headless Blender + OpenStreetMap + glTF/GLB pipeline designed to keep maps lightweight and compatible with **iPad 9th/10th Gen (WebGL2 Safari)**.

## Directory Structure
- `blender/scripts/` — Reusable Blender Python & OSM scripts:
  - `test_blender.py`: Verifies headless Blender + material + GLB export.
  - `setup_environment.py`: Initializes metric scene, collections, and sun lighting.
  - `import_osm.py`: Projects GeoJSON WGS84 coordinates into local meters centered at `(0,0,0)`.
  - `create_materials.py`: Lightweight Principled BSDF materials compatible with glTF/WebGL2.
  - `create_roads.py`: Builds ground plane, roads, parking lots, parks, and water polygons.
  - `create_sidewalks.py`: Builds raised pedestrian walkways/sidewalks.
  - `create_buildings.py`: Extrudes buildings (`height`, `building:levels`, or clearly labeled `approximated_default`) + simplified collision boxes.
  - `optimize_map.py`: Applies `mobile` (iPad 9th Gen) or `high` optimization budgets, draw-call batching, and LOD1 variants.
  - `export_gltf.py` & `validate_export.py`: Exports `.glb` and validates binary structure, meshes, materials, and scale.
  - `generate_map.py`: Orchestrates the full Blender build and saves `.blend`, `.glb`, `_collision.json`, and build logs.
  - `osm_fetch.mjs`: Fetches Overpass OSM data for a bounding box, caches raw responses in `blender/osm_cache/`, and outputs GeoJSON with ODbL attribution.
- `blender/projects/` — Editable `.blend` project files.
- `blender/exports/` — Exported `.glb` maps and `_collision.json` files.
- `blender/references/` — User-supplied photos, floor plans, and measurements per map.
- `blender/logs/` — JSON build & optimization reports.
- `blender/templates/` — Configuration templates.

## Commands

### Verify Environment
```powershell
.\setup_check.ps1
# or: npm run setup_check
```

### Build a Map from GeoJSON or OpenStreetMap Bounding Box
```powershell
# Using local GeoJSON:
.\build_map.ps1 -Name sample_hometown_block -Profile mobile

# Fetching OpenStreetMap data for a bounding box (south,west,north,east):
node build_map.mjs --name my_hometown --bbox 40.7480,-73.9860,40.7492,-73.9845 --profile mobile
```

## Attribution & Licensing
Geographic data from OpenStreetMap is `© OpenStreetMap contributors` under the **Open Database License (ODbL 1.0)** (`blender/osm_cache/ATTRIBUTION.txt`). Google Street View imagery/geometry must never be scraped or imported.
