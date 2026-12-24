"""
SUN STRIKE 2 — Ultra-Detailed CS2 Dust II Architectural Masterpiece Builder (Blender 5.3 + Poly Haven PBR)
Reads scripts/blender/dust2_spec.json (Single Source of Truth shared with TypeScript collision/nav)
and builds a photorealistic Moroccan/Mediterranean CS2 Dust II map exported to:
  public/models/sun-strike/map_dust2.glb

Coordinate Mapping (Exact 1:1 with Three.js glTF Y-up export):
  Three.js (tx, ty, tz)  <--->  Blender (bx = tx, by = -tz, bz = ty)
  Box x:[x0,x1], y:[y0,y1], z:[z0,z1] -> Blender x:[x0,x1], y:[-z1,-z0], z:[y0,y1]
"""

import json
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler

ROOT_DIR = r"c:\Users\abdul\OneDrive\Belgeler\Sun Games"
SPEC_PATH = os.path.join(ROOT_DIR, "scripts", "blender", "dust2_spec.json")
OUT_PATH = os.path.join(ROOT_DIR, "public", "models", "sun-strike", "map_dust2.glb")
PH_DIR = r"C:\Users\abdul\.gemini\antigravity\brain\2c7c51d6-7143-4078-ab6c-652c0f990955\scratch\ph_dust2"
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def clear_scene_for_map():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)


def to_b(tx, ty, tz):
    """Three.js (x, y, z) -> Blender (x, -z, y)."""
    return Vector((tx, -tz, ty))


def load_ph_image(asset_id, kind, max_px=512, is_data=False):
    """Load a cached CC0 Poly Haven image, downscale to crisp 512px for fast web GLBs, and pack."""
    folder = os.path.join(PH_DIR, asset_id)
    if not os.path.isdir(folder):
        return None
    for ext in ("jpg", "png"):
        p = os.path.join(folder, f"{kind}.{ext}")
        if os.path.isfile(p):
            img_name = f"ph_{asset_id}_{kind}"
            existing = bpy.data.images.get(img_name)
            if existing and existing.size[0] > 0:
                return existing
            img = bpy.data.images.load(p, check_existing=False)
            img.name = img_name
            if is_data:
                img.colorspace_settings.name = "Non-Color"
            if img.size[0] > max_px or img.size[1] > max_px:
                img.scale(max_px, max_px)
            img.pack()
            return img
    return None


def make_ph_pbr_mat(
    name,
    asset_id,
    tint=(1.0, 1.0, 1.0),
    tint_fac=0.35,
    rough_min=0.65,
    rough_max=0.95,
    metallic=0.0,
    norm_str=0.65,
    max_px=512,
):
    """Build a true multi-map Poly Haven PBR shader (Diffuse + Normal nor_gl + Roughness)."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    diff = load_ph_image(asset_id, "diff", max_px=max_px, is_data=False)
    nor = load_ph_image(asset_id, "nor", max_px=max_px, is_data=True)
    rough = load_ph_image(asset_id, "rough", max_px=max_px, is_data=True)

    if diff:
        td = nt.nodes.new("ShaderNodeTexImage")
        td.image = diff
        if tint_fac > 0.01:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = tint_fac
            mix.inputs[7].default_value = (*tint, 1.0)
            nt.links.new(td.outputs["Color"], mix.inputs[6])
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        else:
            nt.links.new(td.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*tint, 1.0)

    if rough:
        tr = nt.nodes.new("ShaderNodeTexImage")
        tr.image = rough
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["To Min"].default_value = rough_min
        mr.inputs["To Max"].default_value = rough_max
        nt.links.new(tr.outputs["Color"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = (rough_min + rough_max) * 0.5

    if nor and norm_str > 0.01:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = nor
        nmn = nt.nodes.new("ShaderNodeNormalMap")
        nmn.inputs["Strength"].default_value = norm_str
        nt.links.new(tn.outputs["Color"], nmn.inputs["Color"])
        nt.links.new(nmn.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_solid_mat(name, rgb, rough=0.65, metal=0.0, emission=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emission and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission[:3], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission[3]
    return mat


def make_mural_mat(name, kind, size=256, seed=1):
    """High-contrast spray-painted CS2 Bombsite A / B / GOOSE / directional arrow murals."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size]
    u = x / size
    v = y / size
    arr = np.ones((size, size, 4), dtype=np.float32)
    noise_hi = rng.normal(0, 1.0, (size, size)).astype(np.float32)

    base = np.array([0.82, 0.72, 0.56], dtype=np.float32)
    for c in range(3):
        arr[:, :, c] = base[c] + np.sin(u * 12) * np.cos(v * 10) * 0.03 + noise_hi * 0.02

    paint = np.array([0.78, 0.12, 0.08], dtype=np.float32)
    mask = np.zeros((size, size), dtype=bool)
    if kind == "sign_a":
        dist_ring = np.hypot(u - 0.50, v - 0.52)
        mask |= (dist_ring > 0.36) & (dist_ring < 0.43)
        mask |= (v > 0.24) & (v < 0.78) & (np.abs((u - 0.50) + (0.78 - v) * 0.36) < 0.052)
        mask |= (v > 0.24) & (v < 0.78) & (np.abs((u - 0.50) - (0.78 - v) * 0.36) < 0.052)
        mask |= (v > 0.41) & (v < 0.49) & (u > 0.37) & (u < 0.63)
    elif kind == "sign_b":
        dist_ring = np.hypot(u - 0.50, v - 0.52)
        mask |= (dist_ring > 0.36) & (dist_ring < 0.43)
        mask |= (u > 0.33) & (u < 0.42) & (v > 0.24) & (v < 0.79)
        d_top = np.hypot((u - 0.48) * 1.15, (v - 0.64) * 1.45)
        d_bot = np.hypot((u - 0.49) * 1.10, (v - 0.39) * 1.35)
        mask |= ((d_top > 0.12) & (d_top < 0.21) & (u >= 0.38))
        mask |= ((d_bot > 0.14) & (d_bot < 0.23) & (u >= 0.38))
    elif kind == "sign_goose":
        mask |= (v > 0.66) & (v < 0.78) & (u > 0.14) & (u < 0.86)
        d_body = np.hypot((u - 0.46) * 1.4, (v - 0.36) * 2.2)
        d_head = np.hypot((u - 0.64) * 2.8, (v - 0.54) * 2.8)
        mask |= (d_body < 0.24) | (d_head < 0.16)
        mask |= (u > 0.54) & (u < 0.62) & (v > 0.38) & (v < 0.55)
        mask |= (u > 0.68) & (u < 0.82) & (v > 0.50) & (v < 0.56)
    elif kind == "arrow_a":
        # Bold "A ->" directional sign
        mask |= (v > 0.44) & (v < 0.56) & (u > 0.16) & (u < 0.76)
        mask |= (u > 0.58) & (u < 0.84) & (np.abs((v - 0.50) - (0.82 - u) * 0.72) < 0.055)
        mask |= (u > 0.58) & (u < 0.84) & (np.abs((v - 0.50) + (0.82 - u) * 0.72) < 0.055)
        mask |= (v > 0.64) & (v < 0.90) & (np.abs((u - 0.32) + (0.90 - v) * 0.40) < 0.036)
        mask |= (v > 0.64) & (v < 0.90) & (np.abs((u - 0.32) - (0.90 - v) * 0.40) < 0.036)
        mask |= (v > 0.72) & (v < 0.77) & (u > 0.25) & (u < 0.39)
    elif kind == "arrow_b":
        # Bold "<- B" directional sign
        mask |= (v > 0.44) & (v < 0.56) & (u > 0.24) & (u < 0.84)
        mask |= (u > 0.16) & (u < 0.42) & (np.abs((v - 0.50) - (u - 0.18) * 0.72) < 0.055)
        mask |= (u > 0.16) & (u < 0.42) & (np.abs((v - 0.50) + (u - 0.18) * 0.72) < 0.055)
        mask |= (u > 0.62) & (u < 0.68) & (v > 0.64) & (v < 0.90)
        d1 = np.hypot((u - 0.70) * 1.4, (v - 0.82) * 2.2)
        d2 = np.hypot((u - 0.70) * 1.3, (v - 0.71) * 2.1)
        mask |= ((d1 > 0.06) & (d1 < 0.12) & (u >= 0.65)) | ((d2 > 0.07) & (d2 < 0.13) & (u >= 0.65))

    spray = mask & (noise_hi > -1.3)
    arr[spray, :3] = paint * (0.86 + rng.uniform(0, 0.22, (spray.sum(), 1)))
    arr[:, :, :3] = np.clip(arr[:, :, :3], 0.0, 1.0)
    img = bpy.data.images.new(f"t_{name}", width=size, height=size, alpha=False)
    img.pixels.foreach_set(arr.ravel())
    img.pack()

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.85
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


# =====================================================================
# GEOMETRY PRIMITIVES (material assigned BEFORE bevel so all faces match!)
# =====================================================================
def add_box(bm, bx0, bx1, by0, by1, bz0, bz1, mat_idx=0):
    cx, cy, cz = (bx0 + bx1) * 0.5, (by0 + by1) * 0.5, (bz0 + bz1) * 0.5
    sx, sy, sz = abs(bx1 - bx0), abs(by1 - by0), abs(bz1 - bz0)
    if sx < 1e-4 or sy < 1e-4 or sz < 1e-4:
        return
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    for v in verts:
        v.co = Vector((cx + v.co.x * sx, cy + v.co.y * sy, cz + v.co.z * sz))
    for f in {f for v in verts for f in v.link_faces}:
        f.smooth = False
        f.material_index = mat_idx


def add_bevel_box_b(bm, center, size, rot=(0, 0, 0), bevel=0.04, mat_idx=0):
    m = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    for v in verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat_idx
        f.smooth = True
    edges = list({e for v in verts for e in v.link_edges})
    bev = bmesh.ops.bevel(bm, geom=edges, offset=min(bevel, min(size) * 0.30), segments=2, affect="EDGES", clamp_overlap=True)
    for f in bev.get("faces", []):
        if f.is_valid:
            f.material_index = mat_idx
            f.smooth = True
    all_v = {v for v in (set(verts) | set(bev.get("verts", []))) if v.is_valid}
    for v in all_v:
        v.co = m @ v.co


def add_cyl_b(bm, p0, p1, r0, r1=None, segs=14, mat_idx=0):
    if r1 is None:
        r1 = r0
    v0, v1 = Vector(p0), Vector(p1)
    axis = v1 - v0
    if axis.length < 1e-5:
        return
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=axis.length)
    verts = res["verts"]
    q = Vector((0, 0, 1)).rotation_difference(axis.normalized())
    m = Matrix.Translation((v0 + v1) * 0.5) @ q.to_matrix().to_4x4()
    for v in verts:
        v.co = m @ v.co
    for f in {f for v in verts for f in v.link_faces if f.is_valid}:
        f.smooth = True
        f.material_index = mat_idx


def add_sagging_wire(bm, p0_t, p1_t, sag=0.55, r=0.022, segs=10, mat_idx=0):
    """Draped Dust II overhead power/telephone cable between two Three.js points."""
    a, b = to_b(*p0_t), to_b(*p1_t)
    pts = []
    for i in range(segs + 1):
        t = i / segs
        p = a.lerp(b, t)
        p.z -= math.sin(t * math.pi) * sag
        pts.append(p)
    for i in range(segs):
        add_cyl_b(bm, pts[i], pts[i + 1], r, r, segs=6, mat_idx=mat_idx)


def add_ramp_mesh(bm, r, mat_idx, trim_idx):
    x0, x1 = r["x0"], r["x1"]
    z0, z1 = r["z0"], r["z1"]
    ys, ye = r["yStart"], r["yEnd"]
    by0, by1 = -z1, -z0
    base_z = min(ys, ye) - 0.5

    if r["axis"] == "z":
        pts = [
            Vector((x0, by0, base_z)), Vector((x1, by0, base_z)),
            Vector((x1, by1, base_z)), Vector((x0, by1, base_z)),
            Vector((x0, by0, ye)), Vector((x1, by0, ye)),
            Vector((x1, by1, ys)), Vector((x0, by1, ys)),
        ]
    else:
        pts = [
            Vector((x0, by0, base_z)), Vector((x1, by0, base_z)),
            Vector((x1, by1, base_z)), Vector((x0, by1, base_z)),
            Vector((x0, by0, ys)), Vector((x1, by0, ye)),
            Vector((x1, by1, ye)), Vector((x0, by1, ys)),
        ]
    vs = [bm.verts.new(p) for p in pts]
    for tup in [
        (vs[4], vs[5], vs[6], vs[7]),
        (vs[0], vs[3], vs[2], vs[1]),
        (vs[0], vs[1], vs[5], vs[4]),
        (vs[2], vs[3], vs[7], vs[6]),
        (vs[0], vs[4], vs[7], vs[3]),
        (vs[1], vs[2], vs[6], vs[5]),
    ]:
        f = bm.faces.new(tup)
        f.smooth = False
        f.material_index = mat_idx

    if r["mat"] == "stone_stairs":
        steps = max(5, int(abs(ye - ys) / 0.22))
        for i in range(steps):
            t0, t1 = i / steps, (i + 1) / steps
            h_top = ys + (ye - ys) * (t0 + t1) * 0.5
            if r["axis"] == "z":
                tz_a = z0 + (z1 - z0) * t0
                tz_b = z0 + (z1 - z0) * t1
                add_box(bm, x0, x1, -max(tz_a, tz_b), -min(tz_a, tz_b), h_top - 0.22, h_top + 0.015, mat_idx=mat_idx)
                # Subtle worn stone stair nosing edge
                add_box(bm, x0 - 0.08, x0 + 0.14, -max(tz_a, tz_b), -min(tz_a, tz_b), h_top - 0.22, h_top + 0.18, mat_idx=trim_idx)
                add_box(bm, x1 - 0.14, x1 + 0.08, -max(tz_a, tz_b), -min(tz_a, tz_b), h_top - 0.22, h_top + 0.18, mat_idx=trim_idx)
            else:
                tx_a = x0 + (x1 - x0) * t0
                tx_b = x0 + (x1 - x0) * t1
                add_box(bm, min(tx_a, tx_b), max(tx_a, tx_b), by0, by1, h_top - 0.22, h_top + 0.015, mat_idx=mat_idx)


def add_detailed_wall(bm, w, mat_idx, trim_idx, roof_idx, iron_idx, shutter_idx, ac_idx, canvas_idx):
    """Rich Moroccan/Mediterranean CS2 Dust II building architecture (zero plain boxes!)."""
    bx0, bx1 = w["x0"], w["x1"]
    by0, by1 = -w["z1"], -w["z0"]
    bz0, bz1 = w["y0"], w["y1"]
    add_box(bm, bx0, bx1, by0, by1, bz0, bz1, mat_idx=mat_idx)

    wx, wy, wz = bx1 - bx0, by1 - by0, bz1 - bz0
    mat_name = w["mat"]

    if mat_name == "wood_crate":
        # Military shipping crate: recessed core, chunky timber corner frames, diagonal brace, iron straps & wood pallet!
        t = 0.055
        e = 0.15
        # Bottom pallet runners
        add_box(bm, bx0 + 0.06, bx1 - 0.06, by0 + 0.06, by1 - 0.06, bz0, bz0 + 0.10, mat_idx=iron_idx)
        # Top & bottom frame rails
        add_box(bm, bx0 - t, bx1 + t, by0 - t, by1 + t, bz1 - e, bz1 + 0.03, mat_idx=mat_idx)
        add_box(bm, bx0 - t, bx1 + t, by0 - t, by1 + t, bz0 + 0.08, bz0 + 0.08 + e, mat_idx=mat_idx)
        # Mid horizontal slat band
        if wz > 1.4:
            zm = (bz0 + bz1) * 0.5
            add_box(bm, bx0 - t * 0.7, bx1 + t * 0.7, by0 - t * 0.7, by1 + t * 0.7, zm - 0.07, zm + 0.07, mat_idx=mat_idx)
        # 4 Corner timbers + bolted dark-iron reinforcing brackets
        for cx in (bx0, bx1):
            for cy in (by0, by1):
                add_box(bm, cx - e * 0.55, cx + e * 0.55, cy - e * 0.55, cy + e * 0.55, bz0 + 0.06, bz1 + 0.02, mat_idx=mat_idx)
                for h_b in (bz0 + 0.16, bz1 - 0.12):
                    add_box(bm, cx - e * 0.68, cx + e * 0.68, cy - e * 0.68, cy + e * 0.68, h_b - 0.08, h_b + 0.08, mat_idx=iron_idx)
        return

    if mat_name == "wood_door":
        # Authentic CS2 Dust II Double Doors: heavy steel lintel/side jambs, twin wrought-iron strap hinges, brass ring handle & bolt!
        add_box(bm, bx0 - 0.05, bx1 + 0.05, by0 - 0.05, by1 + 0.05, bz1 - 0.16, bz1 + 0.03, mat_idx=iron_idx)
        add_box(bm, bx0 - 0.04, bx1 + 0.04, by0 - 0.04, by1 + 0.04, bz0, bz0 + 0.14, mat_idx=iron_idx)
        for hz in (bz0 + wz * 0.22, bz0 + wz * 0.50, bz0 + wz * 0.78):
            add_box(bm, bx0 - 0.035, bx1 + 0.035, by0 - 0.035, by1 + 0.035, hz - 0.055, hz + 0.055, mat_idx=iron_idx)
        # Vertical cross-bar seam
        add_box(bm, (bx0 + bx1) * 0.5 - 0.04, (bx0 + bx1) * 0.5 + 0.04, by0 - 0.04, by1 + 0.04, bz0, bz1, mat_idx=iron_idx)
        return

    if mat_name in ("sandstone_wall", "stucco_wall") and wz >= 1.2 and wz < 4.0:
        # Low parapet / Catwalk wall: carved sandstone coping cap + stone piers every 3.5m!
        add_box(bm, bx0 - 0.12, bx1 + 0.12, by0 - 0.12, by1 + 0.12, bz1 - 0.18, bz1 + 0.08, mat_idx=trim_idx)
        add_box(bm, bx0 - 0.08, bx1 + 0.08, by0 - 0.08, by1 + 0.08, bz0, bz0 + 0.25, mat_idx=trim_idx)
        long_x = wx > wy
        span = wx if long_x else wy
        n_p = max(2, int(span / 4.0))
        for i in range(n_p + 1):
            f = i / n_p
            if long_x:
                px = bx0 + wx * f
                add_box(bm, px - 0.22, px + 0.22, by0 - 0.16, by1 + 0.16, bz0, bz1 + 0.14, mat_idx=trim_idx)
            else:
                py = by0 + wy * f
                add_box(bm, bx0 - 0.16, bx1 + 0.16, py - 0.22, py + 0.22, bz0, bz1 + 0.14, mat_idx=trim_idx)
        return

    if mat_name in ("sandstone_wall", "stucco_wall") and wz >= 4.0:
        # 1. Stepped stone base plinth + mid-height stringcourse molding + overhanging cornice + terracotta cap!
        add_box(bm, bx0 - 0.12, bx1 + 0.12, by0 - 0.12, by1 + 0.12, bz0, bz0 + 0.62, mat_idx=trim_idx)
        add_box(bm, bx0 - 0.08, bx1 + 0.08, by0 - 0.08, by1 + 0.08, bz0 + 3.45, bz0 + 3.68, mat_idx=trim_idx)
        add_box(bm, bx0 - 0.18, bx1 + 0.18, by0 - 0.18, by1 + 0.18, bz1 - 0.36, bz1 + 0.16, mat_idx=trim_idx)
        add_box(bm, bx0 - 0.24, bx1 + 0.24, by0 - 0.24, by1 + 0.24, bz1 + 0.14, bz1 + 0.38, mat_idx=roof_idx)

        # 2. Pilasters, Mashrabiya Shuttered Moroccan Windows, Timber Roof Vigas, Balconies & Wall AC Units!
        long_x = wx > wy
        span = wx if long_x else wy
        if span >= 7.5:
            n_pil = max(2, int(span / 7.2))
            for i in range(1, n_pil):
                f = i / n_pil
                if long_x:
                    px = bx0 + wx * f
                    # Vertical buttress pilaster
                    add_box(bm, px - 0.30, px + 0.30, by0 - 0.22, by1 + 0.22, bz0, bz1 + 0.26, mat_idx=trim_idx)
                    # Protruding cedar roof viga log beams near parapet!
                    for vx_off in (-1.6, 0.0, 1.6):
                        if bx0 + 1.0 < px + vx_off < bx1 - 1.0:
                            add_cyl_b(bm, (px + vx_off, by0 - 0.38, bz1 - 0.55), (px + vx_off, by1 + 0.38, bz1 - 0.55), 0.10, 0.10, segs=8, mat_idx=shutter_idx)
                    # Upper recessed shuttered Moroccan window + iron balcony grille
                    if wz >= 6.2 and px + 2.6 < bx1 - 0.8:
                        wx0, wx1 = px + 1.15, px + 2.45
                        add_box(bm, wx0, wx1, by0 - 0.12, by1 + 0.12, bz0 + 4.35, bz0 + 6.05, mat_idx=iron_idx) # dark recess
                        # Wooden double shutters flanking window
                        add_box(bm, wx0 - 0.42, wx0 + 0.04, by0 - 0.16, by1 + 0.16, bz0 + 4.40, bz0 + 6.00, mat_idx=shutter_idx)
                        add_box(bm, wx1 - 0.04, wx1 + 0.42, by0 - 0.16, by1 + 0.16, bz0 + 4.40, bz0 + 6.00, mat_idx=shutter_idx)
                        # Stone sill & terracotta lintel hood
                        add_box(bm, wx0 - 0.22, wx1 + 0.22, by0 - 0.26, by1 + 0.26, bz0 + 4.18, bz0 + 4.38, mat_idx=trim_idx)
                        add_box(bm, wx0 - 0.25, wx1 + 0.25, by0 - 0.28, by1 + 0.28, bz0 + 6.04, bz0 + 6.28, mat_idx=roof_idx)
                        # Wrought-iron balcony railing bars!
                        if i % 2 == 1:
                            add_box(bm, wx0 - 0.20, wx1 + 0.20, by0 - 0.46, by1 + 0.46, bz0 + 4.16, bz0 + 4.32, mat_idx=trim_idx)
                            add_box(bm, wx0 - 0.18, wx1 + 0.18, by0 - 0.44, by1 + 0.44, bz0 + 5.02, bz0 + 5.08, mat_idx=iron_idx)
                            for rx in np.linspace(wx0 - 0.14, wx1 + 0.14, 6):
                                add_box(bm, rx - 0.02, rx + 0.02, by0 - 0.44, by1 + 0.44, bz0 + 4.32, bz0 + 5.04, mat_idx=iron_idx)
                        # Wall-mounted Dust II AC Condenser Unit on alternate bays (skip right behind A/B/Goose mural zones!)
                        elif i % 2 == 0 and wz >= 7.0 and not (28 < px < 40 and 30 < by0 < 42):
                            add_box(bm, px - 1.9, px - 1.0, by0 - 0.45, by1 + 0.45, bz0 + 4.65, bz0 + 5.35, mat_idx=ac_idx)
                            add_cyl_b(bm, (px - 1.55, by0 - 0.48, bz0 + 5.0), (px - 1.55, by1 + 0.48, bz0 + 5.0), 0.24, 0.24, segs=12, mat_idx=iron_idx)
                else:
                    py = by0 + wy * f
                    add_box(bm, bx0 - 0.22, bx1 + 0.22, py - 0.30, py + 0.30, bz0, bz1 + 0.26, mat_idx=trim_idx)
                    for vy_off in (-1.6, 0.0, 1.6):
                        if by0 + 1.0 < py + vy_off < by1 - 1.0:
                            add_cyl_b(bm, (bx0 - 0.38, py + vy_off, bz1 - 0.55), (bx1 + 0.38, py + vy_off, bz1 - 0.55), 0.10, 0.10, segs=8, mat_idx=shutter_idx)
                    if wz >= 6.2 and py + 2.6 < by1 - 0.8:
                        wy0, wy1 = py + 1.15, py + 2.45
                        add_box(bm, bx0 - 0.12, bx1 + 0.12, wy0, wy1, bz0 + 4.35, bz0 + 6.05, mat_idx=iron_idx)
                        add_box(bm, bx0 - 0.16, bx1 + 0.16, wy0 - 0.42, wy0 + 0.04, bz0 + 4.40, bz0 + 6.00, mat_idx=shutter_idx)
                        add_box(bm, bx0 - 0.16, bx1 + 0.16, wy1 - 0.04, wy1 + 0.42, bz0 + 4.40, bz0 + 6.00, mat_idx=shutter_idx)
                        add_box(bm, bx0 - 0.26, bx1 + 0.26, wy0 - 0.22, wy1 + 0.22, bz0 + 4.18, bz0 + 4.38, mat_idx=trim_idx)
                        add_box(bm, bx0 - 0.28, bx1 + 0.28, wy0 - 0.25, wy1 + 0.25, bz0 + 6.04, bz0 + 6.28, mat_idx=roof_idx)
                        if i % 2 == 0 and wz >= 7.0 and not (24 < py < 37):
                            add_box(bm, bx0 - 0.45, bx1 + 0.45, py - 1.9, py - 1.0, bz0 + 4.65, bz0 + 5.35, mat_idx=ac_idx)
                            add_cyl_b(bm, (bx0 - 0.48, py - 1.55, bz0 + 5.0), (bx1 + 0.48, py - 1.55, bz0 + 5.0), 0.24, 0.24, segs=12, mat_idx=iron_idx)


def add_stone_archway(bm, tx, ty, tz, span, height, yaw, stone_idx, keystone_idx):
    """Authentic CS2 multi-voussoir semicircular Moroccan sandstone archway with protruding keystone!"""
    origin = to_b(tx, ty, tz)
    rot = Euler((0, 0, yaw), "XYZ").to_matrix().to_4x4()
    m = Matrix.Translation(origin) @ rot
    r = span * 0.5
    segs = 15
    for i in range(segs):
        am = ((i + 0.5) / segs) * math.pi
        px = math.cos(am) * r
        pz = height - 0.2 + math.sin(am) * (r * 0.44)
        w = (r * math.pi / segs) * 1.18
        is_key = (i == segs // 2)
        tang_ang = math.atan2(r * 0.44 * math.cos(am), -r * math.sin(am))
        res = bmesh.ops.create_cube(bm, size=1.0)
        vs = res["verts"]
        vm = m @ Matrix.Translation(Vector((px, 0, pz))) @ Euler((0, -tang_ang, 0), "XYZ").to_matrix().to_4x4()
        sx = w * (1.15 if is_key else 1.0)
        sy = 1.80 if is_key else 1.62
        sz = 0.62 if is_key else 0.46
        for v in vs:
            v.co = vm @ Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
        for f in {f for v in vs for f in v.link_faces}:
            f.smooth = False
            f.material_index = keystone_idx if is_key else stone_idx


def add_market_awning(bm, tx, ty, tz, w, d, yaw, canvas_idx, wood_idx):
    """Moroccan Dust II sloped wooden pergola canopy with terracotta/crimson shade cloth & timber rafters!"""
    origin = to_b(tx, ty, tz)
    rz = Matrix.Rotation(yaw, 4, "Z")
    m = Matrix.Translation(origin) @ rz
    # Solid sloped cloth canopy slab in local awning space
    res = bmesh.ops.create_cube(bm, size=1.0)
    vs = res["verts"]
    local_m = Matrix.Translation((0, 0, 0.18)) @ Matrix.Rotation(-0.24, 4, "X") @ Matrix.Diagonal((w, d, 0.14, 1.0))
    for v in vs:
        v.co = m @ local_m @ v.co
    for f in {f for v in vs for f in v.link_faces}:
        f.material_index = canvas_idx
        f.smooth = False
    # Hanging scalloped valance along front edge
    res2 = bmesh.ops.create_cube(bm, size=1.0)
    vs2 = res2["verts"]
    vm2 = Matrix.Translation((0, d * 0.48, -0.06)) @ Matrix.Diagonal((w, 0.06, 0.34, 1.0))
    for v in vs2:
        v.co = m @ vm2 @ v.co
    for f in {f for v in vs2 for f in v.link_faces}:
        f.material_index = canvas_idx
        f.smooth = False
    # 5 Wooden roof rafters + 3 diagonal wall support braces
    for rx in np.linspace(-w * 0.46, w * 0.46, 5):
        add_cyl_b(bm, m @ Vector((rx, -d * 0.46, 0.26)), m @ Vector((rx, d * 0.48, 0.04)), 0.055, 0.055, segs=8, mat_idx=wood_idx)
    for rx in (-w * 0.42, 0.0, w * 0.42):
        add_cyl_b(bm, m @ Vector((rx, -d * 0.46, -0.62)), m @ Vector((rx, d * 0.40, 0.02)), 0.05, 0.05, segs=8, mat_idx=wood_idx)


def add_utility_pole(bm, tx, ty, tz, wood_idx, iron_idx):
    """Dust II wooden telegraph/power pole with cross-arm & ceramic insulators."""
    p = to_b(tx, ty, tz)
    add_cyl_b(bm, p, p + Vector((0, 0, 9.2)), 0.15, 0.10, segs=10, mat_idx=wood_idx)
    add_box(bm, p.x - 1.05, p.x + 1.05, p.y - 0.09, p.y + 0.09, p.z + 8.35, p.z + 8.55, mat_idx=wood_idx)
    for ix in (-0.85, 0.0, 0.85):
        add_cyl_b(bm, p + Vector((ix, 0, 8.55)), p + Vector((ix, 0, 8.80)), 0.055, 0.04, segs=8, mat_idx=iron_idx)


def add_clay_pots_cluster(bm, tx, ty, tz, pot_idx, rug_idx):
    """Decorative Moroccan terracotta amphorae / market jugs tucked cleanly in corners."""
    base = to_b(tx, ty, tz)
    for ox, oy, sc in ((0, 0, 1.0), (0.55, 0.28, 0.78), (-0.42, 0.46, 0.65)):
        p = base + Vector((ox, oy, 0))
        add_cyl_b(bm, p, p + Vector((0, 0, 0.18 * sc)), 0.16 * sc, 0.26 * sc, segs=12, mat_idx=pot_idx)
        add_cyl_b(bm, p + Vector((0, 0, 0.18 * sc)), p + Vector((0, 0, 0.48 * sc)), 0.26 * sc, 0.22 * sc, segs=12, mat_idx=pot_idx)
        add_cyl_b(bm, p + Vector((0, 0, 0.48 * sc)), p + Vector((0, 0, 0.68 * sc)), 0.22 * sc, 0.11 * sc, segs=12, mat_idx=pot_idx)
        add_cyl_b(bm, p + Vector((0, 0, 0.68 * sc)), p + Vector((0, 0, 0.78 * sc)), 0.12 * sc, 0.15 * sc, segs=12, mat_idx=pot_idx)


def add_sandbag_stack(bm, tx, ty, tz, yaw, bag_idx):
    """Layered tactical sandbags along Dust II corners / B-plat ledges."""
    origin = to_b(tx, ty, tz)
    m = Matrix.Translation(origin) @ Euler((0, 0, yaw), "XYZ").to_matrix().to_4x4()
    for row in range(3):
        n_bags = 4 - (row % 2)
        for i in range(n_bags):
            lx = (i - (n_bags - 1) * 0.5) * 0.58
            lz = 0.11 + row * 0.20
            pos = m @ Vector((lx, (row % 2) * 0.05, lz))
            add_bevel_box_b(bm, pos, (0.54, 0.34, 0.21), rot=(0, 0, yaw), bevel=0.075, mat_idx=bag_idx)


def add_car_wreck(bm, tx, ty, tz, yaw, paint_idx, dark_idx, glass_idx, rim_idx, glow_idx, is_van=False):
    """Museum-grade sculpted CS2 Dust II A-Long burned sedan & B-Site delivery van!"""
    origin = to_b(tx, ty, tz)
    m = Matrix.Translation(origin) @ Euler((0, 0, yaw), "XYZ").to_matrix().to_4x4()

    def put_part(center, size, rot=(0, 0, 0), bevel=0.08, midx=paint_idx):
        res = bmesh.ops.create_cube(bm, size=1.0)
        vs = res["verts"]
        for v in vs:
            v.co.x *= size[0]
            v.co.y *= size[1]
            v.co.z *= size[2]
        for f in {f for v in vs for f in v.link_faces}:
            f.material_index = midx
            f.smooth = True
        edges = list({e for v in vs for e in v.link_edges})
        bev = bmesh.ops.bevel(bm, geom=edges, offset=min(bevel, min(size) * 0.28), segments=2, affect="EDGES", clamp_overlap=True)
        for f in bev.get("faces", []):
            if f.is_valid:
                f.material_index = midx
                f.smooth = True
        all_v = {v for v in (set(vs) | set(bev.get("verts", []))) if v.is_valid}
        pm = m @ Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
        for v in all_v:
            v.co = pm @ v.co

    if is_van:
        put_part((0, 0, 0.72), (1.88, 4.45, 0.80), bevel=0.12, midx=paint_idx)
        put_part((0, -0.25, 1.38), (1.78, 3.65, 0.74), bevel=0.14, midx=paint_idx)
        # Windshield + side windows
        put_part((0, 1.50, 1.34), (1.64, 0.16, 0.56), rot=(-0.22, 0, 0), bevel=0.03, midx=glass_idx)
        put_part((-0.90, 0.85, 1.34), (0.06, 1.15, 0.48), bevel=0.02, midx=glass_idx)
        put_part((0.90, 0.85, 1.34), (0.06, 1.15, 0.48), bevel=0.02, midx=glass_idx)
        # Front grille + bumpers + headlights + roof rack bars!
        put_part((0, 2.24, 0.84), (1.35, 0.08, 0.28), bevel=0.02, midx=dark_idx)
        put_part((0, 2.25, 0.50), (1.86, 0.18, 0.24), bevel=0.05, midx=dark_idx)
        put_part((0, -2.25, 0.50), (1.86, 0.18, 0.24), bevel=0.05, midx=dark_idx)
        for hx in (-0.72, 0.72):
            put_part((hx, 2.23, 0.86), (0.28, 0.08, 0.18), bevel=0.02, midx=glow_idx)
            put_part((hx, -2.23, 0.84), (0.24, 0.08, 0.22), bevel=0.02, midx=rim_idx)
        # Rooftop luggage rack
        for ry in (-1.6, -0.4, 0.8):
            put_part((0, ry, 1.80), (1.62, 0.06, 0.06), bevel=0.01, midx=dark_idx)
        for rx in (-0.78, 0.78):
            put_part((rx, -0.4, 1.82), (0.06, 2.6, 0.08), bevel=0.01, midx=dark_idx)
    else:
        # A-Long classic burned desert sedan
        put_part((0, 0, 0.62), (1.88, 4.35, 0.64), bevel=0.12, midx=paint_idx)
        put_part((0, -0.15, 1.18), (1.58, 2.08, 0.62), bevel=0.16, midx=paint_idx)
        put_part((0, 0.90, 1.15), (1.46, 0.12, 0.50), rot=(-0.48, 0, 0), bevel=0.02, midx=glass_idx)
        put_part((0, -1.16, 1.15), (1.46, 0.12, 0.48), rot=(0.46, 0, 0), bevel=0.02, midx=glass_idx)
        put_part((-0.80, -0.15, 1.15), (0.06, 1.55, 0.42), bevel=0.02, midx=glass_idx)
        put_part((0.80, -0.15, 1.15), (0.06, 1.55, 0.42), bevel=0.02, midx=glass_idx)
        put_part((0, 2.18, 0.74), (1.28, 0.08, 0.24), bevel=0.02, midx=dark_idx)
        put_part((0, 2.20, 0.44), (1.86, 0.18, 0.22), bevel=0.05, midx=dark_idx)
        put_part((0, -2.20, 0.44), (1.86, 0.18, 0.22), bevel=0.05, midx=dark_idx)
        for hx in (-0.68, 0.68):
            put_part((hx, 2.18, 0.76), (0.28, 0.08, 0.16), bevel=0.02, midx=glow_idx)
        # Side mirrors
        for sx in (-0.98, 0.98):
            put_part((sx, 0.58, 1.02), (0.18, 0.12, 0.10), bevel=0.02, midx=dark_idx)

    # 4 sculpted rubber tires + steel wheel hubcaps
    for wx in (-0.92, 0.92):
        for wy in (-1.35, 1.35):
            p0 = m @ Vector((wx - 0.14, wy, 0.38))
            p1 = m @ Vector((wx + 0.14, wy, 0.38))
            add_cyl_b(bm, p0, p1, 0.38, 0.38, segs=18, mat_idx=dark_idx)
            s_out = 0.15 if wx > 0 else -0.15
            add_cyl_b(bm, m @ Vector((wx, wy, 0.38)), m @ Vector((wx + s_out, wy, 0.38)), 0.22, 0.22, segs=14, mat_idx=rim_idx)


def add_oil_barrel(bm, tx, ty, tz, body_idx, rim_idx):
    p = to_b(tx, ty, tz)
    add_cyl_b(bm, p, p + Vector((0, 0, 0.96)), 0.31, 0.31, segs=18, mat_idx=body_idx)
    for hz in (0.04, 0.34, 0.64, 0.94):
        add_cyl_b(bm, p + Vector((0, 0, hz - 0.022)), p + Vector((0, 0, hz + 0.022)), 0.335, 0.335, segs=18, mat_idx=rim_idx)
    # Top fuel bung caps
    add_cyl_b(bm, p + Vector((0.12, 0.08, 0.96)), p + Vector((0.12, 0.08, 1.01)), 0.045, 0.045, segs=10, mat_idx=rim_idx)
    add_cyl_b(bm, p + Vector((-0.14, -0.06, 0.96)), p + Vector((-0.14, -0.06, 0.995)), 0.028, 0.028, segs=10, mat_idx=rim_idx)


def add_tunnel_lamp(bm, tx, ty, tz, iron_idx, glow_idx):
    p = to_b(tx, ty, tz)
    add_cyl_b(bm, p + Vector((0, 0, 0.45)), p, 0.028, 0.028, segs=8, mat_idx=iron_idx)
    add_cyl_b(bm, p, p + Vector((0, 0, -0.20)), 0.08, 0.32, segs=16, mat_idx=iron_idx)
    add_cyl_b(bm, p + Vector((0, 0, -0.14)), p + Vector((0, 0, -0.30)), 0.11, 0.06, segs=12, mat_idx=glow_idx)


def add_palm_tree(bm, tx, ty, tz, trunk_idx, leaf_idx, seed=1):
    rng = np.random.default_rng(seed)
    base = to_b(tx, ty, tz)
    cur = base
    lean_x = float(rng.uniform(-0.18, 0.18))
    lean_y = float(rng.uniform(-0.18, 0.18))
    for i in range(10):
        nxt = cur + Vector((lean_x * (i * 0.16), lean_y * (i * 0.16), 1.02))
        r0 = 0.35 - i * 0.021
        r1 = 0.32 - i * 0.021
        add_cyl_b(bm, cur, nxt, r0, r1, segs=10, mat_idx=trunk_idx)
        cur = nxt
    # 12 Lush layered arching palm fronds with wide leaflet blades!
    for k in range(12):
        ang = (k / 12.0) * math.tau + float(rng.uniform(-0.12, 0.12))
        dx, dy = math.cos(ang), math.sin(ang)
        fp = cur.copy()
        lift = 0.52 if k % 2 == 0 else 0.25
        for seg in range(5):
            fn = fp + Vector((dx * 0.88, dy * 0.88, lift - seg * 0.34))
            add_cyl_b(bm, fp, fn, 0.22 - seg * 0.036, 0.16 - seg * 0.028, segs=6, mat_idx=leaf_idx)
            fp = fn


def add_sign_panel(bm, tx, ty, tz, yaw, mat_idx, w=3.2, h=2.4):
    center = to_b(tx, ty, tz)
    m = Matrix.Translation(center) @ Euler((0, 0, yaw), "XYZ").to_matrix().to_4x4()
    hw, hh = w * 0.5, h * 0.5
    pts = [
        m @ Vector((-hw, -0.045, -hh)),
        m @ Vector((hw, -0.045, -hh)),
        m @ Vector((hw, -0.045, hh)),
        m @ Vector((-hw, -0.045, hh)),
    ]
    vs = [bm.verts.new(p) for p in pts]
    f = bm.faces.new(tuple(vs))
    f.smooth = False
    f.material_index = mat_idx
    return f


def add_skyline_backdrop(bm, sandstone_idx, stucco_idx, roof_idx, iron_idx, ac_idx, dome_idx):
    """Lush Moroccan casbah skyline: minarets, domes, terraced sandstone buildings, rooftop tanks & satellite dishes!"""
    towers = [
        (-56, -50, 14, 12, 19), (-32, -55, 16, 12, 16), (-2, -58, 18, 12, 22),
        (26, -55, 16, 12, 18), (56, -46, 14, 14, 24),
        (56, -12, 12, 16, 17), (56, 18, 14, 16, 20), (52, 50, 16, 12, 17),
        (16, 56, 16, 12, 19), (-16, 56, 16, 12, 16), (-52, 50, 14, 14, 22),
        (-56, 12, 12, 18, 18), (-56, -18, 12, 16, 16),
    ]
    for idx, (tx, tz, sx, sz, h) in enumerate(towers):
        by = -tz
        midx = sandstone_idx if idx % 2 == 0 else stucco_idx
        add_box(bm, tx - sx * 0.5, tx + sx * 0.5, by - sz * 0.5, by + sz * 0.5, -1.5, h, mat_idx=midx)
        # Parapet & stepped upper penthouse terrace
        add_box(bm, tx - sx * 0.54, tx + sx * 0.54, by - sz * 0.54, by + sz * 0.54, h, h + 0.55, mat_idx=roof_idx)
        add_box(bm, tx - sx * 0.30, tx + sx * 0.30, by - sz * 0.30, by + sz * 0.30, h + 0.5, h + 3.0, mat_idx=stucco_idx)
        # Arched windows on skyline facades
        for wz in (h - 5.5, h - 9.5):
            if wz > 7.0:
                add_box(bm, tx - 2.6, tx - 1.2, by - sz * 0.52, by + sz * 0.52, wz, wz + 2.0, mat_idx=iron_idx)
                add_box(bm, tx + 1.2, tx + 2.6, by - sz * 0.52, by + sz * 0.52, wz, wz + 2.0, mat_idx=iron_idx)
        # Iconic Moroccan Golden/Sandstone Dome + Crescent Spire on signature skyline towers!
        if idx in (2, 4, 10):
            res = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=min(sx, sz) * 0.34)
            for v in res["verts"]:
                v.co += Vector((tx, by, h + 2.8))
            for f in {f for v in res["verts"] for f in v.link_faces}:
                f.smooth = True
                f.material_index = dome_idx
            add_cyl_b(bm, (tx, by, h + 5.8), (tx, by, h + 8.6), 0.14, 0.04, segs=8, mat_idx=dome_idx)
        else:
            # Rooftop cylindrical water tank + satellite dish
            add_cyl_b(bm, (tx + sx * 0.2, by, h + 0.6), (tx + sx * 0.2, by, h + 2.4), 0.95, 0.95, segs=12, mat_idx=ac_idx)

    # Tall iconic Moroccan Minaret Spire rising majestically behind A-Site (classic CS2 Dust II landmark!)
    mx, my = 46.0, 56.0
    add_box(bm, mx - 2.6, mx + 2.6, my - 2.6, my + 2.6, -1.0, 29.0, mat_idx=sandstone_idx)
    add_box(bm, mx - 3.2, mx + 3.2, my - 3.2, my + 3.2, 23.0, 24.4, mat_idx=roof_idx) # balcony ring
    add_box(bm, mx - 1.8, mx + 1.8, my - 1.8, my + 1.8, 29.0, 34.0, mat_idx=stucco_idx)
    res = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.9)
    for v in res["verts"]:
        v.co += Vector((mx, my, 34.2))
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.smooth = True
        f.material_index = dome_idx
    add_cyl_b(bm, (mx, my, 35.8), (mx, my, 39.2), 0.14, 0.03, segs=8, mat_idx=dome_idx)


def build_dust2():
    clear_scene_for_map()
    with open(SPEC_PATH, "r", encoding="utf-8") as f:
        spec = json.load(f)

    # 10 REAL PHOTOGRAPHED CC0 POLY HAVEN PBR MATERIALS + TACTICAL ACCENTS!
    mats = {
        "sand_ground":     make_ph_pbr_mat("SandGround",     "coast_sand_01",                tint=(1.00, 0.90, 0.72), tint_fac=0.35, rough_min=0.80, rough_max=0.96, norm_str=0.55),
        "dust_road":       make_ph_pbr_mat("DustRoad",       "cobblestone_embedded_asphalt", tint=(1.00, 0.90, 0.74), tint_fac=0.45, rough_min=0.72, rough_max=0.92, norm_str=0.65),
        "stone_tile":      make_ph_pbr_mat("StoneTile",      "cobblestone_02",               tint=(1.00, 0.92, 0.78), tint_fac=0.38, rough_min=0.65, rough_max=0.88, norm_str=0.60),
        "stone_stairs":    make_ph_pbr_mat("StoneStairs",    "cobblestone_02",               tint=(0.95, 0.86, 0.72), tint_fac=0.42, rough_min=0.68, rough_max=0.90, norm_str=0.60),
        "sand_stone":      make_ph_pbr_mat("SandStonePlat",  "coast_sand_01",                tint=(0.98, 0.88, 0.70), tint_fac=0.38, rough_min=0.78, rough_max=0.95, norm_str=0.50),
        "tunnel_floor":    make_ph_pbr_mat("TunnelFloor",    "stone_brick_wall_001",         tint=(0.56, 0.54, 0.50), tint_fac=0.62, rough_min=0.74, rough_max=0.92, norm_str=0.65),
        "sandstone_wall":  make_ph_pbr_mat("SandstoneWall",  "large_sandstone_blocks_01",    tint=(1.00, 0.90, 0.74), tint_fac=0.32, rough_min=0.72, rough_max=0.92, norm_str=0.72),
        "stucco_wall":     make_ph_pbr_mat("StuccoWall",     "beige_wall_001",               tint=(0.86, 0.72, 0.50), tint_fac=0.52, rough_min=0.78, rough_max=0.94, norm_str=0.65),
        "tunnel_wall":     make_ph_pbr_mat("TunnelWall",     "stone_brick_wall_001",         tint=(0.66, 0.62, 0.56), tint_fac=0.55, rough_min=0.75, rough_max=0.92, norm_str=0.75),
        "wood_door":       make_ph_pbr_mat("WoodDoor",       "blue_painted_planks",          tint=(0.76, 0.94, 0.96), tint_fac=0.25, rough_min=0.58, rough_max=0.82, norm_str=0.68),
        "wood_crate":      make_ph_pbr_mat("WoodCrate",      "brown_planks_05",              tint=(0.56, 0.34, 0.15), tint_fac=0.74, rough_min=0.62, rough_max=0.84, norm_str=0.72),
        "metal_prop":      make_ph_pbr_mat("MetalProp",      "rusty_corrugated_iron",        tint=(0.78, 0.74, 0.70), tint_fac=0.30, rough_min=0.42, rough_max=0.76, metallic=0.58, norm_str=0.60),
        "roof_terracotta": make_ph_pbr_mat("TerracottaRoof", "roof_tiles",                   tint=(0.96, 0.74, 0.58), tint_fac=0.28, rough_min=0.64, rough_max=0.86, norm_str=0.72),
        "iron_dark":       make_solid_mat("IronDark",       (0.055, 0.058, 0.064), rough=0.52, metal=0.68),
        "tire_rubber":     make_solid_mat("TireRubber",     (0.030, 0.032, 0.036), rough=0.88, metal=0.02),
        "car_paint":       make_ph_pbr_mat("CarWreckPaint", "rusty_corrugated_iron", tint=(0.68, 0.54, 0.44), tint_fac=0.45, rough_min=0.48, rough_max=0.78, metallic=0.45, norm_str=0.45),
        "car_glass":       make_solid_mat("CarGlass",       (0.06, 0.11, 0.15), rough=0.10, metal=0.40),
        "car_rim":         make_solid_mat("CarRimSteel",    (0.45, 0.47, 0.50), rough=0.32, metal=0.88),
        "lamp_glow":       make_solid_mat("TunnelLampGlow", (1.0, 0.86, 0.56), rough=0.18, emission=(1.0, 0.80, 0.44, 6.5)),
        "palm_trunk":      make_ph_pbr_mat("PalmTrunk",     "brown_planks_05", tint=(0.55, 0.42, 0.30), tint_fac=0.60, rough_min=0.82, rough_max=0.96, norm_str=0.65),
        "palm_leaf":       make_solid_mat("PalmLeaf",       (0.16, 0.30, 0.11), rough=0.72, metal=0.0),
        "shutter_wood":    make_solid_mat("ShutterWood",    (0.16, 0.11, 0.07), rough=0.76, metal=0.0),
        "ac_unit":         make_solid_mat("AcCondenser",    (0.62, 0.60, 0.56), rough=0.52, metal=0.25),
        "awning_canvas":   make_solid_mat("AwningCanvas",   (0.56, 0.16, 0.08), rough=0.88, metal=0.0),
        "awning_cream":    make_solid_mat("AwningCream",    (0.66, 0.44, 0.22), rough=0.88, metal=0.0),
        "terracotta_pot":  make_solid_mat("TerracottaPot",  (0.54, 0.24, 0.13), rough=0.74, metal=0.0),
        "sandbag":         make_solid_mat("SandbagCloth",   (0.52, 0.44, 0.30), rough=0.92, metal=0.0),
        "barrel_blue":     make_solid_mat("BarrelBlue",     (0.10, 0.24, 0.44), rough=0.46, metal=0.55),
        "barrel_red":      make_solid_mat("BarrelRed",      (0.48, 0.11, 0.09), rough=0.48, metal=0.52),
        "dome_gold":       make_solid_mat("CasbahDome",     (0.78, 0.58, 0.24), rough=0.32, metal=0.72),
        "sign_a":          make_mural_mat("SignA", "sign_a", seed=120),
        "sign_b":          make_mural_mat("SignB", "sign_b", seed=121),
        "sign_goose":      make_mural_mat("SignGoose", "sign_goose", seed=122),
        "arrow_a":         make_mural_mat("ArrowA", "arrow_a", seed=123),
        "arrow_b":         make_mural_mat("ArrowB", "arrow_b", seed=124),
    }
    mat_keys = list(mats.keys())
    mat_idx = {k: i for i, k in enumerate(mat_keys)}
    mat_list = [mats[k] for k in mat_keys]

    bm = bmesh.new()

    # 1. Exact playable ground & elevated platforms (zero drift from dust2_spec.json!)
    for p in spec["platforms"]:
        mid = mat_idx.get(p["mat"], mat_idx["sand_ground"])
        add_box(bm, p["x0"], p["x1"], -p["z1"], -p["z0"], p["y0"], p["y1"], mat_idx=mid)
        # Add subtle stone curb trim on elevated platforms (A-Site, Catwalk, B Back Plat)
        if p["id"] in ("a_site_plat", "catwalk_deck", "b_back_plat"):
            add_box(bm, p["x0"] - 0.08, p["x1"] + 0.08, -p["z1"] - 0.08, -p["z0"] + 0.08, p["y1"] - 0.22, p["y1"] + 0.01, mat_idx=mat_idx["stone_tile"])

    # 2. Sloped ramps & sculpted stone stairs
    for r in spec["ramps"]:
        mid = mat_idx.get(r["mat"], mat_idx["dust_road"])
        add_ramp_mesh(bm, r, mid, trim_idx=mat_idx["sandstone_wall"])

    # 3. Architectural walls, wooden double doors, detailed military crates!
    for w in spec["walls"]:
        if w["id"] in ("a_long_car_box", "b_site_car_box"):
            continue
        mid = mat_idx.get(w["mat"], mat_idx["sandstone_wall"])
        add_detailed_wall(
            bm, w, mid,
            trim_idx=mat_idx["sandstone_wall"],
            roof_idx=mat_idx["roof_terracotta"],
            iron_idx=mat_idx["iron_dark"],
            shutter_idx=mat_idx["shutter_wood"],
            ac_idx=mat_idx["ac_unit"],
            canvas_idx=mat_idx["awning_canvas"],
        )

    # 4. Hero Props from spec (Vehicles, Barrels, Archways, Lamps, Palms, Murals)
    sign_faces = []
    for idx, pr in enumerate(spec["props"]):
        kind = pr["kind"]
        if kind == "car_wreck":
            add_car_wreck(bm, pr["x"], pr["y"], pr["z"], pr.get("yaw", 0), mat_idx["car_paint"], mat_idx["tire_rubber"], mat_idx["car_glass"], mat_idx["car_rim"], mat_idx["lamp_glow"], is_van=False)
        elif kind == "b_van":
            add_car_wreck(bm, pr["x"], pr["y"], pr["z"], pr.get("yaw", 0), mat_idx["stucco_wall"], mat_idx["tire_rubber"], mat_idx["car_glass"], mat_idx["car_rim"], mat_idx["lamp_glow"], is_van=True)
        elif kind == "barrel":
            bmat = mat_idx["barrel_blue"] if idx % 2 == 0 else mat_idx["barrel_red"]
            add_oil_barrel(bm, pr["x"], pr["y"], pr["z"], bmat, mat_idx["iron_dark"])
        elif kind == "arch":
            add_stone_archway(bm, pr["x"], pr["y"], pr["z"], pr.get("span", 6.5), pr.get("height", 2.9), pr.get("yaw", 0), mat_idx["sandstone_wall"], mat_idx["roof_terracotta"])
        elif kind == "tunnel_lamp":
            add_tunnel_lamp(bm, pr["x"], pr["y"], pr["z"], mat_idx["iron_dark"], mat_idx["lamp_glow"])
        elif kind == "palm":
            add_palm_tree(bm, pr["x"], pr["y"], pr["z"], mat_idx["palm_trunk"], mat_idx["palm_leaf"], seed=200 + idx)
        elif kind in ("sign_a", "sign_b", "sign_goose"):
            f = add_sign_panel(bm, pr["x"], pr["y"], pr["z"], pr.get("yaw", 0), mat_idx[kind])
            sign_faces.append(f)

    # =====================================================================
    # 5. EXTRA CS2 DUST II ARCHITECTURAL & ENVIRONMENTAL MASTERPIECE DRESSING!
    # =====================================================================
    # 5a. Iconic Moroccan Stone Archways + Vaulted B-Tunnel Ceiling Ribs!
    add_stone_archway(bm, -29.2, 2.4, -13.6, 10.2, 4.0, 0.0, mat_idx["tunnel_wall"], mat_idx["sandstone_wall"])
    add_stone_archway(bm, -0.6, 0.0, -14.8, 7.6, 4.1, 0.0, mat_idx["sandstone_wall"], mat_idx["roof_terracotta"])
    add_stone_archway(bm, 31.0, 2.4, 12.2, 6.0, 3.8, 0.0, mat_idx["sandstone_wall"], mat_idx["roof_terracotta"])
    add_stone_archway(bm, 31.0, 1.6, 4.3, 6.8, 4.2, 0.0, mat_idx["sandstone_wall"], mat_idx["roof_terracotta"])
    add_stone_archway(bm, -12.4, 1.0, -19.0, 5.2, 3.4, math.pi * 0.5, mat_idx["sandstone_wall"], mat_idx["roof_terracotta"])
    # Vaulted transverse stone ceiling ribs inside Upper B Tunnel (pure atmosphere!)
    for tz_rib in (-10.0, -4.0, 2.0, 8.0):
        add_box(bm, -39.5, -20.0, -tz_rib - 0.35, -tz_rib + 0.35, 6.05, 6.65, mat_idx=mat_idx["sandstone_wall"])
        add_box(bm, -39.5, -38.8, -tz_rib - 0.35, -tz_rib + 0.35, 2.4, 6.2, mat_idx=mat_idx["tunnel_wall"])
        add_box(bm, -21.2, -20.4, -tz_rib - 0.35, -tz_rib + 0.35, 2.4, 6.2, mat_idx=mat_idx["tunnel_wall"])

    # 5b. Moroccan Market Shade Awnings (mounted cleanly >4.0m overhead so zero movement collision!)
    add_market_awning(bm, -10.5, 6.3, 21.8, 6.4, 2.6, 0.0, mat_idx["awning_canvas"], mat_idx["shutter_wood"])     # T-Spawn Left Bazaar
    add_market_awning(bm, 11.5, 6.3, 21.8, 6.0, 2.5, 0.0, mat_idx["awning_cream"], mat_idx["shutter_wood"])       # T-Spawn Right Bazaar
    add_market_awning(bm, 24.5, 6.4, 13.6, 5.2, 2.2, 0.0, mat_idx["awning_canvas"], mat_idx["shutter_wood"])      # Outside Long Doors
    add_market_awning(bm, 38.6, 6.2, -28.0, 6.5, 2.4, -math.pi * 0.5, mat_idx["awning_cream"], mat_idx["shutter_wood"]) # A-Site Wall Canopy
    add_market_awning(bm, -38.6, 5.2, -33.0, 6.0, 2.2, math.pi * 0.5, mat_idx["awning_canvas"], mat_idx["shutter_wood"]) # B-Site Back Plat Canopy
    add_market_awning(bm, 14.5, 5.8, -4.0, 6.4, 2.2, math.pi * 0.5, mat_idx["awning_cream"], mat_idx["shutter_wood"])   # Mid/Catwalk Shade

    # 5c. Overhead Wooden Utility Poles & Criss-Crossing Sagging CS2 Dust II Power Lines!
    poles = [
        (38.8, 1.6, -4.0),   # A-Long East
        (22.8, 1.6, -2.0),   # A-Long West
        (38.8, 3.0, -28.0),  # A-Site East
        (16.8, 0.0, -24.0),  # CT Spawn East
        (-10.5, 0.0, -24.0), # CT Mid West
        (-10.5, 0.0, -4.0),  # Lower Mid West
        (15.2, 2.4, 20.5),   # Outside Long South
        (-16.5, 2.4, 20.5),  # T-Spawn West
        (-38.8, 1.0, -18.5), # B-Site West
    ]
    for px, py, pz in poles:
        add_utility_pole(bm, px, py, pz, mat_idx["shutter_wood"], mat_idx["iron_dark"])

    # Overhead draped street cables (high above sightlines, pure CS2 visual framing!)
    wires = [
        ((38.8, 10.1, -4.0), (22.8, 10.1, -2.0)),
        ((38.8, 10.1, -4.0), (38.8, 11.4, -28.0)),
        ((22.8, 10.1, -2.0), (16.8, 8.5, -24.0)),
        ((16.8, 8.5, -24.0), (-10.5, 8.5, -24.0)),
        ((-10.5, 8.5, -24.0), (-10.5, 8.5, -4.0)),
        ((-10.5, 8.5, -4.0), (15.2, 10.8, 20.5)),
        ((15.2, 10.8, 20.5), (-16.5, 10.8, 20.5)),
        ((-10.5, 8.5, -24.0), (-38.8, 9.5, -18.5)),
    ]
    for a, b in wires:
        add_sagging_wire(bm, a, b, sag=0.72, r=0.024, mat_idx=mat_idx["iron_dark"])
        add_sagging_wire(bm, (a[0], a[1] - 0.35, a[2]), (b[0], b[1] - 0.35, b[2]), sag=0.95, r=0.018, mat_idx=mat_idx["iron_dark"])

    # 5d. Corner Storytelling Props (Sandbags, Moroccan Terracotta Pots, Extra Barrels — strictly hugging walls/corners!)
    add_sandbag_stack(bm, 38.2, 3.0, -37.2, 0.75, mat_idx["sandbag"])      # A Goose defensive sandbags
    add_sandbag_stack(bm, -38.4, 2.0, -37.8, -0.65, mat_idx["sandbag"])    # B Back Plat corner sandbags
    add_sandbag_stack(bm, 16.4, 0.0, -38.4, 0.0, mat_idx["sandbag"])       # CT Spawn corner sandbags
    add_clay_pots_cluster(bm, -15.5, 2.4, 37.8, mat_idx["terracotta_pot"], mat_idx["awning_canvas"]) # T-Spawn market pots
    add_clay_pots_cluster(bm, 14.5, 2.4, 37.8, mat_idx["terracotta_pot"], mat_idx["awning_cream"])   # T-Spawn East pots
    add_clay_pots_cluster(bm, 38.4, 2.4, 17.5, mat_idx["terracotta_pot"], mat_idx["awning_canvas"])  # Outside Long pots
    add_clay_pots_cluster(bm, -38.0, 1.0, -16.5, mat_idx["terracotta_pot"], mat_idx["awning_cream"]) # B-Site tunnel corner pots

    # 5e. Extra Iconic CS2 Directional Arrow Graffiti Signs ("A ->" & "<- B" in CT Spawn & T Mid!)
    sign_faces.append(add_sign_panel(bm, 6.0, 2.6, -39.6, 0.0, mat_idx["arrow_a"], w=2.8, h=1.8))      # CT Spawn -> A
    sign_faces.append(add_sign_panel(bm, -6.0, 2.6, -39.6, 0.0, mat_idx["arrow_b"], w=2.8, h=1.8))     # CT Spawn <- B
    sign_faces.append(add_sign_panel(bm, 14.8, 4.6, 8.0, -math.pi * 0.5, mat_idx["arrow_a"], w=2.4, h=1.6)) # Mid -> A Short

    # 5f. Extra Desert Palms framing the skyline on all 4 sides!
    extra_palms = [
        (-46.0, 0.0, -44.0), (44.0, 0.0, -44.0), (47.0, 0.0, 4.0),
        (-46.0, 0.0, 8.0), (0.0, 0.0, 48.0), (-26.0, 0.0, -46.0),
        (30.0, 0.0, 46.0), (46.0, 0.0, -28.0),
    ]
    for i, (px, py, pz) in enumerate(extra_palms):
        add_palm_tree(bm, px, py, pz, mat_idx["palm_trunk"], mat_idx["palm_leaf"], seed=300 + i)

    # 6. Outside-bounds Desert Floor + Lush Moroccan Casbah Skyline & Minaret!
    add_box(bm, -125, 125, -125, 125, -2.5, -1.02, mat_idx=mat_idx["sand_ground"])
    add_skyline_backdrop(
        bm,
        mat_idx["sandstone_wall"],
        mat_idx["stucco_wall"],
        mat_idx["roof_terracotta"],
        mat_idx["iron_dark"],
        mat_idx["ac_unit"],
        mat_idx["dome_gold"],
    )

    # World-space triplanar UV projection (with exact 0..1 UVs on all A/B/Goose/Arrow murals!)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    sign_set = set(sign_faces)
    for f in bm.faces:
        if f in sign_set:
            quad_uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
            for li, loop in enumerate(f.loops):
                loop[uv_layer].uv = quad_uvs[li % 4]
            continue
        mkey = mat_keys[f.material_index]
        sc = (
            0.55 if mkey in ("wood_crate", "wood_door")
            else 0.34 if mkey in ("stone_tile", "stone_stairs", "roof_terracotta")
            else 0.24 if mkey in ("sandstone_wall", "tunnel_wall", "tunnel_floor")
            else 0.18
        )
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * sc, co.y * sc)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * sc, co.z * sc)
            else:
                loop[uv_layer].uv = (co.x * sc, co.z * sc)

    mesh = bpy.data.meshes.new("Dust2_Architecture")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("Dust2_Map", mesh)
    bpy.context.scene.collection.objects.link(obj)
    for m in mat_list:
        obj.data.materials.append(m)

    # Add golden Mediterranean sunlight in Blender viewport for live visual inspection!
    bpy.ops.object.light_add(type="SUN", location=(20, -30, 55))
    sun = bpy.context.active_object
    sun.name = "Dust2_Sun"
    sun.data.energy = 4.2
    sun.data.color = (1.0, 0.93, 0.80)
    sun.rotation_euler = (0.62, 0.18, 0.65)

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=80,
    )
    print(f"EXPORTED ULTRA-DETAIL DUST II: {OUT_PATH} ({os.path.getsize(OUT_PATH) // 1024} KB, verts={len(obj.data.vertices)}, mats={len(mat_list)})")


if __name__ == "__main__":
    build_dust2()
