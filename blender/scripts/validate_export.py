"""
Validates an exported GLB file for REALSTRIKE:
- File exists & non-empty
- Valid glTF 2.0 binary magic & JSON chunk
- Contains meshes, accessors, and materials
- Bounding scale check
"""
import json
import os
import struct
import sys


def validate_glb(glb_path: str) -> dict:
    if not os.path.exists(glb_path):
        raise FileNotFoundError(f"GLB file does not exist: {glb_path}")

    size_bytes = os.path.getsize(glb_path)
    if size_bytes < 128:
        raise ValueError(f"GLB file is too small ({size_bytes} bytes)")

    with open(glb_path, "rb") as f:
        header = f.read(12)
        magic, version, total_len = struct.unpack("<4sII", header)
        if magic != b"glTF" or version != 2:
            raise ValueError(f"Invalid GLB header: magic={magic!r}, version={version}")

        chunk_len, chunk_type = struct.unpack("<II", f.read(8))
        if chunk_type != 0x4E4F534A:  # 'JSON'
            raise ValueError("First GLB chunk is not JSON")

        gltf_json = json.loads(f.read(chunk_len).decode("utf-8"))

    meshes = gltf_json.get("meshes", [])
    materials = gltf_json.get("materials", [])
    nodes = gltf_json.get("nodes", [])
    accessors = gltf_json.get("accessors", [])

    if len(meshes) == 0:
        raise ValueError("GLB contains 0 meshes")
    if len(materials) == 0:
        raise ValueError("GLB contains 0 materials")

    # Check bounding extent across POSITION accessors
    max_extent = 0.0
    for acc in accessors:
        if acc.get("type") == "VEC3" and "max" in acc and "min" in acc:
            for a, b in zip(acc["min"], acc["max"]):
                max_extent = max(max_extent, abs(b - a))

    if max_extent <= 0.0:
        raise ValueError("GLB geometry has zero bounding extent")

    return {
        "valid": True,
        "path": os.path.abspath(glb_path),
        "size_bytes": size_bytes,
        "meshes": len(meshes),
        "materials": len(materials),
        "nodes": len(nodes),
        "max_extent_m": round(max_extent, 2),
    }


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: validate_export.py <path_to_glb>")
        return 1
    try:
        report = validate_glb(sys.argv[1])
        print("GLB VALIDATION PASS:", json.dumps(report))
        return 0
    except Exception as exc:
        print(f"GLB VALIDATION FAIL: {exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
