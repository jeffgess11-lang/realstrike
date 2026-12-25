"""
REALSTRIKE - Section 2 Blender Headless & GLB Export Verification Script.
Run via: blender --background --python blender/scripts/test_blender.py
"""
import os
import sys
import bpy


def main() -> int:
    try:
        bpy.ops.wm.read_factory_settings(use_empty=True)

        # 1. Create a cube
        bpy.ops.mesh.primitive_cube_add(size=2.0, location=(0.0, 1.0, 0.0))
        cube = bpy.context.active_object
        cube.name = "TestCube"

        # 2. Create a basic material and assign it
        mat = bpy.data.materials.new(name="TestMaterial")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf is not None:
            bsdf.inputs["Base Color"].default_value = (0.15, 0.45, 0.85, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.6
        cube.data.materials.append(mat)

        # 3. Create a camera
        cam_data = bpy.data.cameras.new(name="TestCamera")
        cam_obj = bpy.data.objects.new(name="TestCamera", object_data=cam_data)
        bpy.context.scene.collection.objects.link(cam_obj)
        cam_obj.location = (4.0, -4.0, 3.0)
        bpy.context.scene.camera = cam_obj

        # 4. Export as GLB
        out_dir = os.path.abspath(
            os.path.join(os.path.dirname(__file__), "..", "exports")
        )
        os.makedirs(out_dir, exist_ok=True)
        out_path = os.path.join(out_dir, "test_cube.glb")

        bpy.ops.export_scene.gltf(
            filepath=out_path,
            export_format="GLB",
            export_apply=True,
        )

        # 5. Confirm exported file exists and is non-empty
        if not os.path.exists(out_path):
            print(f"FAIL: Exported GLB not found at {out_path}")
            return 1

        size_bytes = os.path.getsize(out_path)
        if size_bytes < 100:
            print(f"FAIL: Exported GLB is unexpectedly small ({size_bytes} bytes)")
            return 1

        print(
            f"SUCCESS: Blender {bpy.app.version_string} exported {out_path} ({size_bytes} bytes)"
        )
        return 0
    except Exception as exc:
        print(f"FAIL: {exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
