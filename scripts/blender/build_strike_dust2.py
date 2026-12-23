"""
SUN STRIKE 2 — Ultra-Detailed CS2 Dust II Architectural Masterpiece Builder (Blender 5.3)
Reads scripts/blender/dust2_spec.json (Single Source of Truth shared with TypeScript collision/nav)
and builds a rich, non-boxy Moroccan/Mediterranean CS2 Dust II map exported to:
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

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SPEC_PATH = os.path.join(os.path.dirname(__file__), "dust2_spec.json")
OUT_PATH = os.path.join(ROOT_DIR, "public", "models", "sun-strike", "map_dust2.glb")
QA_DIR = r"C:\Users\abdul\.gemini\antigravity\brain\2c7c51d6-7143-4078-ab6c-652c0f990955\scratch"
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_homefile(use_empty=True)


def to_b(tx, ty, tz):
    """Three.js (x, y, z) -> Blender (x, -z, y)."""
    return Vector((tx, -tz, ty))


def make_pbr_tex(name, kind, size=512, seed=1):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size]
    u = x / size
    v = y / size
    arr = np.ones((size, size, 4), dtype=np.float32)

    # Multi-octave smooth fbm noise helper
    def fbm(freq, octaves=3):
        out = np.zeros((size, size), dtype=np.float32)
        amp = 0.5
        f = freq
        for k in range(octaves):
            p1 = rng.uniform(0, 6.28)
            p2 = rng.uniform(0, 6.28)
            out += amp * (
                np.sin(u * f * 6.283 + p1) * np.cos(v * f * 6.283 + p2)
                + np.cos((u + v) * f * 4.44 + p2) * 0.5
            )
            f *= 2.0
            amp *= 0.5
        return out

    noise_hi = rng.normal(0, 1.0, (size, size)).astype(np.float32)
    n_med = fbm(4, 3)

    if kind == "sandstone_wall":
        # Sun-bleached Moroccan sandstone masonry + weathered stucco patches
        base = np.array([0.82, 0.71, 0.54], dtype=np.float32)
        for c in range(3):
            arr[:, :, c] = base[c] + n_med * 0.055 + noise_hi * 0.018
        # Ashlar stone block mortar lines
        row_h = size // 12
        row_idx = y // row_h
        offset_x = (row_idx % 2) * (size // 8)
        mortar_h = (y % row_h) < 3
        mortar_v = ((x + offset_x) % (size // 4)) < 3
        mortar = mortar_h | mortar_v
        # Per-block warm shade variation
        block_id = (row_idx * 17 + ((x + offset_x) // (size // 4)) * 31) % 7
        arr[:, :, 0] += (block_id - 3) * 0.012
        arr[:, :, 1] += (block_id - 3) * 0.010
        arr[:, :, 2] += (block_id - 3) * 0.007
        arr[mortar, :3] *= 0.76
        # Bottom sand-dust grime gradient
        grime = np.clip(1.0 - v * 3.2, 0.0, 1.0) * 0.14
        arr[:, :, :3] -= grime[:, :, None]

    elif kind == "stucco_wall":
        # Warm sun-baked Moroccan cream/ochre CS2 plaster stucco (organic weathered shading, zero dot repetition)
        base = np.array([0.85, 0.76, 0.60], dtype=np.float32)
        n_soft = fbm(2, 4)
        for c in range(3):
            arr[:, :, c] = base[c] + n_soft * 0.055 + noise_hi * 0.018
        # Warm terracotta subtle damp/wear bands near top and bottom
        bottom_wear = np.clip(1.0 - v * 2.8, 0.0, 1.0) * 0.12
        top_trim = (v > 0.88).astype(np.float32) * 0.08
        arr[:, :, 0] -= bottom_wear * 0.85 + top_trim
        arr[:, :, 1] -= bottom_wear * 1.05 + top_trim
        arr[:, :, 2] -= bottom_wear * 1.15 + top_trim

    elif kind == "tunnel_wall":
        # Cooler shadowy aged limestone blocks for B Tunnels (high contrast vs bright outside!)
        base = np.array([0.52, 0.49, 0.44], dtype=np.float32)
        for c in range(3):
            arr[:, :, c] = base[c] + n_med * 0.055 + noise_hi * 0.022
        row_h = size // 10
        row_idx = y // row_h
        offset_x = (row_idx % 2) * (size // 6)
        mortar = ((y % row_h) < 4) | (((x + offset_x) % (size // 3)) < 4)
        arr[mortar, :3] *= 0.65
        damp = np.clip(1.0 - v * 2.5, 0.0, 1.0) * 0.12
        arr[:, :, :3] -= damp[:, :, None]

    elif kind == "sand_ground":
        # Packed sunlit desert sand + pebbles + subtle wind ripples
        base = np.array([0.79, 0.69, 0.52], dtype=np.float32)
        ripples = np.sin(u * 26 + n_med * 2.0) * 0.022
        for c in range(3):
            arr[:, :, c] = base[c] + n_med * 0.045 + ripples + noise_hi * 0.025

    elif kind == "dust_road":
        # Dusty compacted asphalt/cobble road (A-Long, Mid, B-Site)
        base = np.array([0.66, 0.60, 0.50], dtype=np.float32)
        for c in range(3):
            arr[:, :, c] = base[c] + n_med * 0.050 + noise_hi * 0.028
        # Tire track wear bands
        tracks = ((np.abs(u - 0.30) < 0.08) | (np.abs(u - 0.70) < 0.08)).astype(np.float32) * -0.055
        arr[:, :, :3] += tracks[:, :, None]

    elif kind == "stone_tile" or kind == "stone_stairs":
        # Cut limestone paving flagstones (A-Site, Catwalk, Stairs)
        base = np.array([0.74, 0.67, 0.56], dtype=np.float32)
        for c in range(3):
            arr[:, :, c] = base[c] + n_med * 0.04 + noise_hi * 0.02
        tile = size // 8
        grout = ((x % tile) < 3) | ((y % tile) < 3)
        tid = ((x // tile) * 13 + (y // tile) * 29) % 5
        arr[:, :, :3] += ((tid - 2) * 0.018)[:, :, None]
        arr[grout, :3] *= 0.70

    elif kind == "tunnel_floor":
        base = np.array([0.44, 0.42, 0.39], dtype=np.float32)
        for c in range(3):
            arr[:, :, c] = base[c] + n_med * 0.045 + noise_hi * 0.025
        tile = size // 6
        grout = ((x % tile) < 3) | ((y % tile) < 3)
        arr[grout, :3] *= 0.68

    elif kind == "wood_door":
        # Iconic CS2 Dust II weathered faded turquoise-blue wooden Double Doors!
        base = np.array([0.28, 0.45, 0.47], dtype=np.float32)
        grain = np.sin(x * 0.45 + np.sin(y * 0.04) * 3.0) * 0.045
        for c in range(3):
            arr[:, :, c] = base[c] + grain + n_med * 0.045 + noise_hi * 0.018
        # Vertical plank gaps & weathered raw wood peeking through peeled paint
        plank = (x % (size // 6)) < 4
        peel = n_med > 0.46
        arr[peel, 0] = 0.44
        arr[peel, 1] = 0.34
        arr[peel, 2] = 0.22
        arr[plank, :3] *= 0.48
        # Horizontal iron strap hinges
        hinge = (np.abs(v - 0.20) < 0.035) | (np.abs(v - 0.80) < 0.035)
        arr[hinge, :3] = np.array([0.16, 0.15, 0.14], dtype=np.float32)

    elif kind == "wood_crate":
        # Military pine shipping crate with plank lines, recessed bevel & dark iron corner bands
        base = np.array([0.62, 0.46, 0.27], dtype=np.float32)
        grain = np.sin(y * 0.55 + np.sin(x * 0.05) * 2.5) * 0.045
        for c in range(3):
            arr[:, :, c] = base[c] + grain + n_med * 0.035 + noise_hi * 0.016
        # Horizontal plank seams
        seams = (y % (size // 7)) < 3
        arr[seams, :3] *= 0.58
        # Outer sturdy framing border
        border = (u < 0.10) | (u > 0.90) | (v < 0.10) | (v > 0.90)
        arr[border, :3] *= 0.82
        # Diagonal brace bar
        diag = np.abs(u - v) < 0.055
        arr[diag, :3] *= 0.86
        # Dark stenciled military stripe
        stencil = (np.abs(v - 0.50) < 0.04) & (u > 0.22) & (u < 0.78)
        arr[stencil, :3] *= 0.45

    elif kind == "metal_prop":
        base = np.array([0.24, 0.27, 0.30], dtype=np.float32)
        n_soft = fbm(2, 3)
        for c in range(3):
            arr[:, :, c] = base[c] + n_soft * 0.045 + noise_hi * 0.018
        rust = n_soft > 0.35
        arr[rust, 0] = 0.38 + noise_hi[rust] * 0.025
        arr[rust, 1] = 0.20 + noise_hi[rust] * 0.018
        arr[rust, 2] = 0.12 + noise_hi[rust] * 0.012

    elif kind == "roof_terracotta":
        base = np.array([0.68, 0.36, 0.22], dtype=np.float32)
        rib = np.sin(u * 40 * math.pi) * 0.06
        for c in range(3):
            arr[:, :, c] = base[c] + rib + n_med * 0.04 + noise_hi * 0.015

    elif kind in ("sign_a", "sign_b", "sign_goose"):
        # Stucco wall with iconic CS2 red/amber spray-painted Bombsite A / B / GOOSE mural!
        base = np.array([0.84, 0.75, 0.60], dtype=np.float32)
        for c in range(3):
            arr[:, :, c] = base[c] + n_med * 0.045 + noise_hi * 0.018
        # Spray paint color (CS2 crimson-orange)
        paint = np.array([0.74, 0.14, 0.09], dtype=np.float32)
        mask = np.zeros((size, size), dtype=bool)
        if kind == "sign_a":
            # Bold letter "A" + target circle + arrow
            cy, cx = 0.52, 0.50
            dist_ring = np.hypot(u - cx, v - cy)
            mask |= (dist_ring > 0.36) & (dist_ring < 0.42)
            # Left & right legs of A
            mask |= (v > 0.24) & (v < 0.78) & (np.abs((u - 0.50) + (0.78 - v) * 0.36) < 0.048)
            mask |= (v > 0.24) & (v < 0.78) & (np.abs((u - 0.50) - (0.78 - v) * 0.36) < 0.048)
            # Crossbar
            mask |= (v > 0.41) & (v < 0.49) & (u > 0.37) & (u < 0.63)
        elif kind == "sign_b":
            # Bold letter "B" + target ring
            dist_ring = np.hypot(u - 0.50, v - 0.52)
            mask |= (dist_ring > 0.36) & (dist_ring < 0.42)
            mask |= (u > 0.34) & (u < 0.42) & (v > 0.25) & (v < 0.78)
            # Upper & lower bowls of B
            d_top = np.hypot((u - 0.48) * 1.15, (v - 0.64) * 1.45)
            d_bot = np.hypot((u - 0.49) * 1.10, (v - 0.39) * 1.35)
            mask |= ((d_top > 0.12) & (d_top < 0.20) & (u >= 0.38))
            mask |= ((d_bot > 0.14) & (d_bot < 0.22) & (u >= 0.38))
        else:
            # Iconic Dust II "GOOSE" mural banner + stylized goose head!
            mask |= (v > 0.64) & (v < 0.78) & (u > 0.14) & (u < 0.86)
            # Goose silhouette curve
            d_body = np.hypot((u - 0.46) * 1.4, (v - 0.36) * 2.2)
            d_head = np.hypot((u - 0.64) * 2.8, (v - 0.54) * 2.8)
            mask |= (d_body < 0.24) | (d_head < 0.16)
            mask |= (u > 0.54) & (u < 0.62) & (v > 0.38) & (v < 0.55)
            mask |= (u > 0.68) & (u < 0.80) & (v > 0.50) & (v < 0.56)
        # Add realistic spray-paint speckle edge wear
        spray = mask & (noise_hi > -1.2)
        arr[spray, :3] = paint * (0.88 + rng.uniform(0, 0.2, (spray.sum(), 1)))

    arr[:, :, :3] = np.clip(arr[:, :, :3], 0.0, 1.0)
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    return img


def make_mat(name, kind, rough=0.82, metal=0.0, seed=1, emission=None, rgb=None):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if kind:
        tex_size = 256 if kind in ("sign_a", "sign_b", "sign_goose", "roof_terracotta", "metal_prop") else 512
        img = make_pbr_tex(f"t_{name}", kind, size=tex_size, seed=seed)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.location = (-340, 200)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    elif rgb is not None:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    if emission and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission[:3], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission[3]
    return mat


def add_box(bm, bx0, bx1, by0, by1, bz0, bz1, mat_idx=0, uv_scale=0.25):
    """Add an exact-coordinate world box in Blender space."""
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
    edges = list({e for v in verts for e in v.link_edges})
    bev = bmesh.ops.bevel(bm, geom=edges, offset=min(bevel, min(size) * 0.3), segments=1, affect="EDGES", clamp_overlap=True)
    all_v = {v for v in (set(verts) | set(bev.get("verts", []))) if v.is_valid}
    for v in all_v:
        v.co = m @ v.co
    for f in {f for v in all_v for f in v.link_faces if f.is_valid}:
        f.smooth = True
        f.material_index = mat_idx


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


def add_ramp_mesh(bm, r, mat_idx):
    """Build an exact sloped ramp/wedge in Blender coords matching dust2_spec.json!"""
    x0, x1 = r["x0"], r["x1"]
    z0, z1 = r["z0"], r["z1"]
    ys, ye = r["yStart"], r["yEnd"]
    # Three.js z0..z1 -> Blender y in [-z1, -z0]
    by0, by1 = -z1, -z0
    base_z = min(ys, ye) - 0.5

    if r["axis"] == "z":
        # yStart is at tz=z0 (by = -z0 = by1), yEnd is at tz=z1 (by = -z1 = by0)
        bz_at_by1 = ys
        bz_at_by0 = ye
        pts = [
            Vector((x0, by0, base_z)), Vector((x1, by0, base_z)),
            Vector((x1, by1, base_z)), Vector((x0, by1, base_z)),
            Vector((x0, by0, bz_at_by0)), Vector((x1, by0, bz_at_by0)),
            Vector((x1, by1, bz_at_by1)), Vector((x0, by1, bz_at_by1)),
        ]
    else:
        # axis == 'x': yStart at x0, yEnd at x1
        pts = [
            Vector((x0, by0, base_z)), Vector((x1, by0, base_z)),
            Vector((x1, by1, base_z)), Vector((x0, by1, base_z)),
            Vector((x0, by0, ys)), Vector((x1, by0, ye)),
            Vector((x1, by1, ye)), Vector((x0, by1, ys)),
        ]
    vs = [bm.verts.new(p) for p in pts]
    faces = [
        (vs[4], vs[5], vs[6], vs[7]),  # top sloped face
        (vs[0], vs[3], vs[2], vs[1]),  # bottom
        (vs[0], vs[1], vs[5], vs[4]),  # south
        (vs[2], vs[3], vs[7], vs[6]),  # north
        (vs[0], vs[4], vs[7], vs[3]),  # west
        (vs[1], vs[2], vs[6], vs[5]),  # east
    ]
    for tup in faces:
        f = bm.faces.new(tup)
        f.smooth = False
        f.material_index = mat_idx

    # If stone_stairs, sculpt visual stepped stone treads right along the slope!
    if r["mat"] == "stone_stairs":
        steps = max(4, int(abs(ye - ys) / 0.24))
        for i in range(steps):
            t0 = i / steps
            t1 = (i + 1) / steps
            h_top = ys + (ye - ys) * (t0 + t1) * 0.5
            if r["axis"] == "z":
                # tz from z0 to z1 -> by from -z0 to -z1
                tz_a = z0 + (z1 - z0) * t0
                tz_b = z0 + (z1 - z0) * t1
                add_box(bm, x0, x1, -max(tz_a, tz_b), -min(tz_a, tz_b), h_top - 0.22, h_top + 0.01, mat_idx=mat_idx)
            else:
                tx_a = x0 + (x1 - x0) * t0
                tx_b = x0 + (x1 - x0) * t1
                add_box(bm, min(tx_a, tx_b), max(tx_a, tx_b), by0, by1, h_top - 0.22, h_top + 0.01, mat_idx=mat_idx)


def add_detailed_wall(bm, w, mat_idx, trim_idx, roof_idx, iron_idx):
    """Turn a structural wall into genuine Moroccan/CS2 Dust II architecture (plinth, cornice, parapet, buttresses!)."""
    bx0, bx1 = w["x0"], w["x1"]
    by0, by1 = -w["z1"], -w["z0"]
    bz0, bz1 = w["y0"], w["y1"]
    add_box(bm, bx0, bx1, by0, by1, bz0, bz1, mat_idx=mat_idx)

    wx, wy, wz = bx1 - bx0, by1 - by0, bz1 - bz0
    mat_name = w["mat"]

    if mat_name == "wood_crate":
        # Sculpt military pallet crate: raised corner timber frames + side battens + iron brackets!
        t = 0.06
        e = 0.14
        # Top & bottom rim battens
        add_box(bm, bx0 - t, bx1 + t, by0 - t, by1 + t, bz1 - e, bz1 + 0.03, mat_idx=mat_idx)
        add_box(bm, bx0 - t, bx1 + t, by0 - t, by1 + t, bz0, bz0 + e, mat_idx=mat_idx)
        # 4 vertical corner timbers + iron corner straps
        for cx in (bx0, bx1):
            for cy in (by0, by1):
                add_box(bm, cx - e * 0.55, cx + e * 0.55, cy - e * 0.55, cy + e * 0.55, bz0, bz1 + 0.02, mat_idx=mat_idx)
                add_box(bm, cx - e * 0.65, cx + e * 0.65, cy - e * 0.65, cy + e * 0.65, bz1 - 0.18, bz1 + 0.04, mat_idx=iron_idx)
        return

    if mat_name == "wood_door":
        # Authentic CS2 Double Door: beveled steel door frame + iron strap hinges + door handle!
        add_box(bm, bx0 - 0.04, bx1 + 0.04, by0 - 0.04, by1 + 0.04, bz1 - 0.14, bz1 + 0.02, mat_idx=iron_idx)
        for hz in (bz0 + wz * 0.22, bz0 + wz * 0.78):
            add_box(bm, bx0 - 0.03, bx1 + 0.03, by0 - 0.03, by1 + 0.03, hz - 0.06, hz + 0.06, mat_idx=iron_idx)
        return

    if mat_name in ("sandstone_wall", "stucco_wall") and wz >= 4.0:
        # Architectural stone plinth at ground + stepped parapet cornice + wooden roof vigas!
        add_box(bm, bx0 - 0.12, bx1 + 0.12, by0 - 0.12, by1 + 0.12, bz0, bz0 + 0.55, mat_idx=trim_idx)
        add_box(bm, bx0 - 0.18, bx1 + 0.18, by0 - 0.18, by1 + 0.18, bz1 - 0.35, bz1 + 0.15, mat_idx=trim_idx)
        # Terracotta cap band along top edge
        add_box(bm, bx0 - 0.22, bx1 + 0.22, by0 - 0.22, by1 + 0.22, bz1 + 0.12, bz1 + 0.34, mat_idx=roof_idx)
        # Decorative stone pilasters & recessed arched Moroccan windows on long walls!
        long_x = wx > wy
        span = wx if long_x else wy
        if span >= 8.0:
            n_pil = max(2, int(span / 7.5))
            for i in range(1, n_pil):
                f = i / n_pil
                if long_x:
                    px = bx0 + wx * f
                    add_box(bm, px - 0.28, px + 0.28, by0 - 0.22, by1 + 0.22, bz0, bz1 + 0.25, mat_idx=trim_idx)
                    # Upper shuttered Moroccan window with stone sill, wood shutters & cornice lintel
                    if wz >= 6.5:
                        add_box(bm, px + 1.35, px + 2.55, by0 - 0.14, by1 + 0.14, bz0 + 4.45, bz0 + 6.05, mat_idx=iron_idx)
                        add_box(bm, px + 1.25, px + 2.65, by0 - 0.22, by1 + 0.22, bz0 + 4.30, bz0 + 4.48, mat_idx=trim_idx)
                        add_box(bm, px + 1.25, px + 2.65, by0 - 0.22, by1 + 0.22, bz0 + 6.03, bz0 + 6.22, mat_idx=roof_idx)
                else:
                    py = by0 + wy * f
                    add_box(bm, bx0 - 0.22, bx1 + 0.22, py - 0.28, py + 0.28, bz0, bz1 + 0.25, mat_idx=trim_idx)
                    if wz >= 6.5:
                        add_box(bm, bx0 - 0.14, bx1 + 0.14, py + 1.35, py + 2.55, bz0 + 4.45, bz0 + 6.05, mat_idx=iron_idx)
                        add_box(bm, bx0 - 0.22, bx1 + 0.22, py + 1.25, py + 2.65, bz0 + 4.30, bz0 + 4.48, mat_idx=trim_idx)
                        add_box(bm, bx0 - 0.22, bx1 + 0.22, py + 1.25, py + 2.65, bz0 + 6.03, bz0 + 6.22, mat_idx=roof_idx)


def add_stone_archway(bm, tx, ty, tz, span, height, yaw, stone_idx):
    """Authentic CS2 multi-voussoir semicircular Moroccan sandstone archway!"""
    origin = to_b(tx, ty, tz)
    rot = Euler((0, 0, yaw), "XYZ").to_matrix().to_4x4()
    m = Matrix.Translation(origin) @ rot
    r = span * 0.5
    segs = 14
    for i in range(segs):
        am = ((i + 0.5) / segs) * math.pi
        px = math.cos(am) * r
        pz = height - 0.2 + math.sin(am) * (r * 0.45)
        w = (r * math.pi / segs) * 1.15
        # Correct tangent angle for elliptical arch: dx/da = -r*sin(a), dz/da = r*0.45*cos(a)
        tang_ang = math.atan2(r * 0.45 * math.cos(am), -r * math.sin(am))
        res = bmesh.ops.create_cube(bm, size=1.0)
        vs = res["verts"]
        vm = m @ Matrix.Translation(Vector((px, 0, pz))) @ Euler((0, -tang_ang, 0), "XYZ").to_matrix().to_4x4()
        for v in vs:
            v.co = vm @ Vector((v.co.x * w, v.co.y * 1.55, v.co.z * 0.42))
        for f in {f for v in vs for f in v.link_faces}:
            f.smooth = False
            f.material_index = stone_idx


def add_car_wreck(bm, tx, ty, tz, yaw, paint_idx, dark_idx, glass_idx, is_van=False):
    """Sculpted CS2 Dust II A-Long wrecked car or B-Site utility van (smooth beveled body, cabin, wheels!)."""
    origin = to_b(tx, ty, tz)
    m = Matrix.Translation(origin) @ Euler((0, 0, yaw), "XYZ").to_matrix().to_4x4()

    def put_part(center, size, rot=(0, 0, 0), bevel=0.08, midx=paint_idx):
        res = bmesh.ops.create_cube(bm, size=1.0)
        vs = res["verts"]
        for v in vs:
            v.co.x *= size[0]
            v.co.y *= size[1]
            v.co.z *= size[2]
        edges = list({e for v in vs for e in v.link_edges})
        bev = bmesh.ops.bevel(bm, geom=edges, offset=min(bevel, min(size) * 0.28), segments=2, affect="EDGES", clamp_overlap=True)
        all_v = {v for v in (set(vs) | set(bev.get("verts", []))) if v.is_valid}
        pm = m @ Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
        for v in all_v:
            v.co = pm @ v.co
        for f in {f for v in all_v for f in v.link_faces if f.is_valid}:
            f.smooth = True
            f.material_index = midx

    if is_van:
        # B-Site weathered delivery van
        put_part((0, 0, 0.72), (1.85, 4.4, 0.78), bevel=0.12, midx=paint_idx)
        put_part((0, -0.25, 1.38), (1.76, 3.6, 0.72), bevel=0.14, midx=paint_idx)
        put_part((0, 1.48, 1.34), (1.64, 0.16, 0.56), rot=(-0.22, 0, 0), bevel=0.03, midx=glass_idx)
        put_part((0, 2.22, 0.52), (1.80, 0.14, 0.26), bevel=0.04, midx=dark_idx)
        put_part((0, -2.22, 0.52), (1.80, 0.14, 0.26), bevel=0.04, midx=dark_idx)
    else:
        # A-Long classic burned sedan (sloped hood, cabin roof, trunk, bumpers)
        put_part((0, 0, 0.62), (1.86, 4.3, 0.62), bevel=0.12, midx=paint_idx)
        put_part((0, -0.15, 1.18), (1.56, 2.05, 0.62), bevel=0.16, midx=paint_idx)
        put_part((0, 0.90, 1.15), (1.46, 0.12, 0.50), rot=(-0.48, 0, 0), bevel=0.02, midx=glass_idx)
        put_part((0, -1.16, 1.15), (1.46, 0.12, 0.48), rot=(0.46, 0, 0), bevel=0.02, midx=glass_idx)
        put_part((0, 2.16, 0.44), (1.82, 0.16, 0.22), bevel=0.05, midx=dark_idx)
        put_part((0, -2.16, 0.44), (1.82, 0.16, 0.22), bevel=0.05, midx=dark_idx)

    # 4 sculpted rubber wheels with recessed hubcaps
    for wx in (-0.92, 0.92):
        for wy in (-1.35, 1.35):
            p0 = m @ Vector((wx - 0.14, wy, 0.38))
            p1 = m @ Vector((wx + 0.14, wy, 0.38))
            add_cyl_b(bm, p0, p1, 0.38, 0.38, segs=16, mat_idx=dark_idx)


def add_oil_barrel(bm, tx, ty, tz, body_idx, rim_idx):
    p = to_b(tx, ty, tz)
    add_cyl_b(bm, p, p + Vector((0, 0, 0.96)), 0.31, 0.31, segs=16, mat_idx=body_idx)
    for hz in (0.04, 0.34, 0.64, 0.94):
        add_cyl_b(bm, p + Vector((0, 0, hz - 0.02)), p + Vector((0, 0, hz + 0.02)), 0.33, 0.33, segs=16, mat_idx=rim_idx)


def add_tunnel_lamp(bm, tx, ty, tz, iron_idx, glow_idx):
    p = to_b(tx, ty, tz)
    add_cyl_b(bm, p + Vector((0, 0, 0.4)), p, 0.025, 0.025, segs=8, mat_idx=iron_idx)
    add_cyl_b(bm, p, p + Vector((0, 0, -0.18)), 0.08, 0.28, segs=14, mat_idx=iron_idx)
    add_cyl_b(bm, p + Vector((0, 0, -0.14)), p + Vector((0, 0, -0.26)), 0.09, 0.05, segs=12, mat_idx=glow_idx)


def add_palm_tree(bm, tx, ty, tz, trunk_idx, leaf_idx, seed=1):
    rng = np.random.default_rng(seed)
    base = to_b(tx, ty, tz)
    cur = base
    lean_x = float(rng.uniform(-0.18, 0.18))
    lean_y = float(rng.uniform(-0.18, 0.18))
    for i in range(9):
        nxt = cur + Vector((lean_x * (i * 0.18), lean_y * (i * 0.18), 1.05))
        r0 = 0.34 - i * 0.022
        r1 = 0.31 - i * 0.022
        add_cyl_b(bm, cur, nxt, r0, r1, segs=10, mat_idx=trunk_idx)
        cur = nxt
    # 9 arching curved palm fronds
    for k in range(9):
        ang = (k / 9.0) * 2.0 * math.pi + float(rng.uniform(-0.1, 0.1))
        dx, dy = math.cos(ang), math.sin(ang)
        fp = cur.copy()
        for seg in range(4):
            fn = fp + Vector((dx * 0.95, dy * 0.95, 0.42 - seg * 0.38))
            add_cyl_b(bm, fp, fn, 0.14 - seg * 0.028, 0.10 - seg * 0.022, segs=6, mat_idx=leaf_idx)
            fp = fn


def add_sign_panel(bm, tx, ty, tz, yaw, mat_idx, w=3.2, h=2.4):
    """Add a dedicated UV-mapped mural plaque (A / B / GOOSE) mounted flush on the bombsite wall."""
    center = to_b(tx, ty, tz)
    m = Matrix.Translation(center) @ Euler((0, 0, yaw), "XYZ").to_matrix().to_4x4()
    hw, hh = w * 0.5, h * 0.5
    pts = [
        m @ Vector((-hw, -0.04, -hh)),
        m @ Vector((hw, -0.04, -hh)),
        m @ Vector((hw, -0.04, hh)),
        m @ Vector((-hw, -0.04, hh)),
    ]
    vs = [bm.verts.new(p) for p in pts]
    f = bm.faces.new(tuple(vs))
    f.smooth = False
    f.material_index = mat_idx
    return f


def add_skyline_backdrop(bm, sandstone_idx, stucco_idx, roof_idx):
    """Moroccan casbah towers, domes & sandstone skyline outside playable Dust II bounds (zero empty void!)."""
    towers = [
        (-54, -48, 12, 10, 18), (-30, -54, 14, 10, 15), (0, -56, 16, 10, 20),
        (26, -54, 14, 10, 17), (54, -44, 12, 12, 22),
        (54, -12, 10, 14, 16), (54, 18, 12, 14, 19), (50, 48, 14, 10, 16),
        (16, 54, 14, 10, 18), (-16, 54, 14, 10, 15), (-50, 48, 12, 12, 21),
        (-54, 12, 10, 16, 17), (-54, -18, 10, 14, 15),
    ]
    for idx, (tx, tz, sx, sz, h) in enumerate(towers):
        by = -tz
        midx = sandstone_idx if idx % 2 == 0 else stucco_idx
        add_box(bm, tx - sx * 0.5, tx + sx * 0.5, by - sz * 0.5, by + sz * 0.5, -1.0, h, mat_idx=midx)
        add_box(bm, tx - sx * 0.53, tx + sx * 0.53, by - sz * 0.53, by + sz * 0.53, h, h + 0.45, mat_idx=roof_idx)
        # Add Moroccan dome on every 3rd skyline tower!
        if idx % 3 == 0:
            res = bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=min(sx, sz) * 0.34)
            for v in res["verts"]:
                v.co += Vector((tx, by, h + 0.4))
            for f in {f for v in res["verts"] for f in v.link_faces}:
                f.smooth = True
                f.material_index = roof_idx


def build_dust2():
    clear_scene()
    with open(SPEC_PATH, "r", encoding="utf-8") as f:
        spec = json.load(f)

    mats = {
        "sand_ground": make_mat("SandGround", "sand_ground", rough=0.92, seed=101),
        "dust_road": make_mat("DustRoad", "dust_road", rough=0.88, seed=102),
        "stone_tile": make_mat("StoneTile", "stone_tile", rough=0.78, seed=103),
        "stone_stairs": make_mat("StoneStairs", "stone_stairs", rough=0.80, seed=104),
        "sand_stone": make_mat("SandStonePlat", "sand_ground", rough=0.88, seed=105),
        "tunnel_floor": make_mat("TunnelFloor", "tunnel_floor", rough=0.85, seed=106),
        "sandstone_wall": make_mat("SandstoneWall", "sandstone_wall", rough=0.84, seed=107),
        "stucco_wall": make_mat("StuccoWall", "stucco_wall", rough=0.86, seed=108),
        "tunnel_wall": make_mat("TunnelWall", "tunnel_wall", rough=0.86, seed=109),
        "wood_door": make_mat("WoodDoor", "wood_door", rough=0.68, seed=110),
        "wood_crate": make_mat("WoodCrate", "wood_crate", rough=0.74, seed=111),
        "metal_prop": make_mat("MetalProp", "metal_prop", rough=0.52, metal=0.65, seed=112),
        "roof_terracotta": make_mat("TerracottaRoof", "roof_terracotta", rough=0.76, seed=113),
        "iron_dark": make_mat("IronDark", None, rough=0.62, metal=0.45, rgb=(0.08, 0.08, 0.085)),
        "tire_rubber": make_mat("TireRubber", None, rough=0.88, metal=0.0, rgb=(0.04, 0.04, 0.045)),
        "car_paint": make_mat("CarWreckPaint", "metal_prop", rough=0.58, metal=0.42, seed=115),
        "car_glass": make_mat("CarGlass", None, rough=0.14, metal=0.35, rgb=(0.10, 0.16, 0.20)),
        "lamp_glow": make_mat("TunnelLampGlow", None, rough=0.2, rgb=(1.0, 0.82, 0.50), emission=(1.0, 0.78, 0.40, 6.0)),
        "palm_trunk": make_mat("PalmTrunk", "wood_crate", rough=0.92, seed=118),
        "palm_leaf": make_mat("PalmLeaf", None, rough=0.75, rgb=(0.24, 0.38, 0.18)),
        "sign_a": make_mat("SignA", "sign_a", rough=0.80, seed=120),
        "sign_b": make_mat("SignB", "sign_b", rough=0.80, seed=121),
        "sign_goose": make_mat("SignGoose", "sign_goose", rough=0.80, seed=122),
    }
    mat_keys = list(mats.keys())
    mat_idx = {k: i for i, k in enumerate(mat_keys)}
    mat_list = [mats[k] for k in mat_keys]

    bm = bmesh.new()

    # 1. Ground & elevated platforms
    for p in spec["platforms"]:
        mid = mat_idx.get(p["mat"], mat_idx["sand_ground"])
        add_box(bm, p["x0"], p["x1"], -p["z1"], -p["z0"], p["y0"], p["y1"], mat_idx=mid)

    # 2. Sloped ramps & sculpted stone stairs
    for r in spec["ramps"]:
        mid = mat_idx.get(r["mat"], mat_idx["dust_road"])
        add_ramp_mesh(bm, r, mid)

    # 3. Architectural walls, wooden double doors, detailed military crates!
    for w in spec["walls"]:
        # Skip raw car bounding boxes — we place sculpted 3D cars right inside them!
        if w["id"] in ("a_long_car_box", "b_site_car_box"):
            continue
        mid = mat_idx.get(w["mat"], mat_idx["sandstone_wall"])
        add_detailed_wall(
            bm,
            w,
            mid,
            trim_idx=mat_idx["sandstone_wall"],
            roof_idx=mat_idx["roof_terracotta"],
            iron_idx=mat_idx["iron_dark"],
        )

    # 4. Hero Props, Archways, Vehicles, Lamps, Palms, Murals
    sign_faces = []
    for idx, pr in enumerate(spec["props"]):
        kind = pr["kind"]
        if kind == "car_wreck":
            add_car_wreck(bm, pr["x"], pr["y"], pr["z"], pr.get("yaw", 0), mat_idx["car_paint"], mat_idx["tire_rubber"], mat_idx["car_glass"], is_van=False)
        elif kind == "b_van":
            add_car_wreck(bm, pr["x"], pr["y"], pr["z"], pr.get("yaw", 0), mat_idx["stucco_wall"], mat_idx["tire_rubber"], mat_idx["car_glass"], is_van=True)
        elif kind == "barrel":
            add_oil_barrel(bm, pr["x"], pr["y"], pr["z"], mat_idx["metal_prop"], mat_idx["iron_dark"])
        elif kind == "arch":
            add_stone_archway(bm, pr["x"], pr["y"], pr["z"], pr.get("span", 6.5), pr.get("height", 2.9), pr.get("yaw", 0), mat_idx["sandstone_wall"])
        elif kind == "tunnel_lamp":
            add_tunnel_lamp(bm, pr["x"], pr["y"], pr["z"], mat_idx["iron_dark"], mat_idx["lamp_glow"])
        elif kind == "palm":
            add_palm_tree(bm, pr["x"], pr["y"], pr["z"], mat_idx["palm_trunk"], mat_idx["palm_leaf"], seed=200 + idx)
        elif kind in ("sign_a", "sign_b", "sign_goose"):
            f = add_sign_panel(bm, pr["x"], pr["y"], pr["z"], pr.get("yaw", 0), mat_idx[kind])
            sign_faces.append(f)

    # Extra iconic archways at B-Tunnel entrance & Mid Doors framing!
    add_stone_archway(bm, -29.2, 2.4, -13.6, 10.2, 4.0, 0.0, mat_idx["tunnel_wall"])
    add_stone_archway(bm, -0.6, 0.0, -14.8, 7.6, 4.1, 0.0, mat_idx["sandstone_wall"])
    add_stone_archway(bm, 31.0, 2.4, 12.2, 6.0, 3.8, 0.0, mat_idx["sandstone_wall"])

    # 5. Outside-bounds Moroccan desert casbah skyline & surrounding sand floor
    add_box(bm, -110, 110, -110, 110, -2.5, -1.02, mat_idx=mat_idx["sand_ground"])
    add_skyline_backdrop(bm, mat_idx["sandstone_wall"], mat_idx["stucco_wall"], mat_idx["roof_terracotta"])

    # World-space triplanar UV projection (with exact 0..1 UVs for Bombsite A/B/Goose murals!)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    sign_set = set(sign_faces)
    for f in bm.faces:
        if f in sign_set:
            quad_uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
            for li, loop in enumerate(f.loops):
                loop[uv_layer].uv = quad_uvs[li % 4]
            continue
        # Scale UV by material type (crates & doors map tightly; sandstone & ground tile every ~4.5m)
        mkey = mat_keys[f.material_index]
        sc = 0.55 if mkey in ("wood_crate", "wood_door") else (0.35 if mkey in ("stone_tile", "stone_stairs") else 0.22)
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

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=82,
    )
    print(f"EXPORTED {OUT_PATH} ({os.path.getsize(OUT_PATH) // 1024} KB, verts={len(obj.data.vertices)})")


def render_qa_views():
    """Render 2 crisp sunlit CS2 Dust II QA shots: A-Long->A-Site (eye-level) + Mid Doors/Catwalk (eye-level)."""
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=OUT_PATH)

    # Golden Mediterranean CS2 Dust II Sun
    bpy.ops.object.light_add(type="SUN", location=(20, -30, 50))
    sun = bpy.context.active_object
    sun.data.energy = 4.2
    sun.data.color = (1.0, 0.93, 0.80)
    sun.rotation_euler = (0.62, 0.18, 0.65)

    world = bpy.data.worlds.new("Dust2Sky")
    bpy.context.scene.world = world
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.52, 0.72, 0.94, 1.0)
    bg.inputs["Strength"].default_value = 0.95

    scene = bpy.context.scene
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        try:
            scene.render.engine = eng
            break
        except TypeError:
            pass
    if scene.render.engine == "CYCLES":
        scene.cycles.samples = 20
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720

    def snap(cam_three_pos, look_three_pos, fname, lens=26):
        cpos = to_b(*cam_three_pos)
        tpos = to_b(*look_three_pos)
        bpy.ops.object.camera_add(location=cpos)
        cam = bpy.context.active_object
        direction = (tpos - cpos).normalized()
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        cam.data.clip_end = 250.0
        scene.camera = cam
        out = os.path.join(QA_DIR, fname)
        scene.render.filepath = out
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam, do_unlink=True)
        print("QA_DUST2_RENDERED", out)

    # 1. A-Long looking up A-Ramp toward A-Site, Goose, Default Crates & Wrecked Car!
    snap((28.0, 3.4, -3.0), (30.0, 4.2, -32.0), "qa_dust2_asite.png", lens=24)
    # 2. Upper/Lower Mid looking toward Xbox, Catwalk & Mid Double Doors!
    snap((-2.0, 2.8, 11.0), (1.0, 2.2, -16.0), "qa_dust2_mid.png", lens=24)


if __name__ == "__main__":
    build_dust2()
    render_qa_views()
