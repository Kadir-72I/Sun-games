"""
SUN STRIKE 2 — High-Fidelity Mechanical CS2 Weapons, Gloved FPS Arms, Grenades & C4 (Blender 5.3)
Exports 17 articulated GLB assets to public/models/sun-strike/weapons/:
  - arms_ct.glb, arms_t.glb
  - weapon_knife_karambit.glb, weapon_glock18.glb, weapon_usps.glb, weapon_deagle.glb
  - weapon_mp9.glb, weapon_mac10.glb, weapon_ak47.glb, weapon_m4a1s.glb, weapon_awp.glb, weapon_nova.glb
  - grenade_he.glb, grenade_flash.glb, grenade_smoke.glb, grenade_molotov.glb, item_c4.glb

Convention:
  In Blender, every weapon aims along +Y (which maps to -Z forward in Three.js glTF Y-up!),
  with grip/origin near (0, 0, 0), +X right, +Z up.
  Named child parts: Bolt, Slide, Pump, Magazine, MuzzleAnchor, EjectAnchor.
  Primary skinnable receiver/chassis material is ALWAYS named "SkinSurface" so Three.js can
  dynamically swap PBR CS2 skins (Fade, Redline, Asiimov, Sun Lore, Doppler, Gold Arabesque, etc.).
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT_DIR, "public", "models", "sun-strike", "weapons")
QA_DIR = r"C:\Users\abdul\.gemini\antigravity\brain\2c7c51d6-7143-4078-ab6c-652c0f990955\scratch"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_homefile(use_empty=True)


def make_tex(name, base_rgb, kind="metal", size=256, seed=1):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size]
    arr = np.zeros((size, size, 4), dtype=np.float32)
    arr[:, :, 0] = base_rgb[0]
    arr[:, :, 1] = base_rgb[1]
    arr[:, :, 2] = base_rgb[2]
    arr[:, :, 3] = 1.0

    if kind == "wood":
        # Rich laminated walnut rifle wood grain (AK-47 / Nova)
        u = x / size * 2 * math.pi
        v = y / size * 2 * math.pi
        grain = np.sin(v * 14 + np.sin(u * 2.5) * 2.2 + rng.normal(0, 0.15, (size, size))) * 0.09
        streak = np.sin(v * 38) * 0.025
        for c, mult in enumerate((1.0, 0.72, 0.48)):
            arr[:, :, c] = np.clip(arr[:, :, c] + (grain + streak) * mult, 0, 1)
    elif kind == "metal":
        # Brushed machined gunmetal micro-streaks
        brush = rng.normal(0, 0.015, (size, 1)) + rng.normal(0, 0.010, (size, size))
        for c in range(3):
            arr[:, :, c] = np.clip(arr[:, :, c] + brush, 0, 1)
    elif kind == "polymer":
        # Stippled tactical grip polymer
        stip = rng.normal(0, 0.024, (size, size))
        for c in range(3):
            arr[:, :, c] = np.clip(arr[:, :, c] + stip, 0, 1)
    elif kind == "fabric":
        weave = (np.sin(x * 1.6) * np.sin(y * 1.6)) * 0.024 + rng.normal(0, 0.014, (size, size))
        for c in range(3):
            arr[:, :, c] = np.clip(arr[:, :, c] + weave, 0, 1)
    elif kind == "c4_lcd":
        # Dark backlit green-amber LCD showing keypad digits feel
        arr[:, :, :3] = np.array([0.06, 0.14, 0.06], dtype=np.float32)
        arr[40:215, 24:232, :3] = np.array([0.12, 0.36, 0.14], dtype=np.float32)
        # Simulated 7-segment digit bars ("7355608")
        for i in range(7):
            cx = 36 + i * 28
            arr[85:170, cx:cx + 16, :3] = np.array([0.65, 1.0, 0.52], dtype=np.float32)
            arr[102:122, cx + 4:cx + 12, :3] = np.array([0.12, 0.36, 0.14], dtype=np.float32)
            arr[135:155, cx + 4:cx + 12, :3] = np.array([0.12, 0.36, 0.14], dtype=np.float32)

    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    return img


def make_mat(name, rgb, rough=0.35, metal=0.8, kind="metal", seed=1, emission=None):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if kind:
        img = make_tex(f"t_{name}", rgb, kind=kind, size=256, seed=seed)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.location = (-320, 200)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    if emission and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission[:3], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission[3]
    return mat


def common_mats(skin_rgb=(0.14, 0.15, 0.165), skin_rough=0.36, skin_metal=0.78, skin_kind="metal"):
    return {
        "skin": make_mat("SkinSurface", skin_rgb, rough=skin_rough, metal=skin_metal, kind=skin_kind, seed=10),
        "steel": make_mat("GunSteel", (0.11, 0.115, 0.125), rough=0.32, metal=0.88, kind="metal", seed=11),
        "dark_metal": make_mat("DarkSteel", (0.055, 0.058, 0.064), rough=0.40, metal=0.82, kind="metal", seed=12),
        "chrome": make_mat("BrushedChrome", (0.72, 0.74, 0.77), rough=0.22, metal=0.95, kind="metal", seed=13),
        "polymer": make_mat("Polymer", (0.08, 0.082, 0.086), rough=0.62, metal=0.05, kind="polymer", seed=14),
        "wood": make_mat("WalnutWood", (0.42, 0.21, 0.095), rough=0.46, metal=0.0, kind="wood", seed=15),
        "olive": make_mat("OliveChassis", (0.17, 0.23, 0.14), rough=0.52, metal=0.10, kind="polymer", seed=16),
        "brass": make_mat("Brass", (0.82, 0.65, 0.25), rough=0.25, metal=0.92, kind=None),
        "lens": make_mat("OpticLens", (0.04, 0.18, 0.26), rough=0.05, metal=0.90, kind=None, emission=(0.04, 0.16, 0.24, 0.35)),
        "red_accent": make_mat("RedAccent", (0.78, 0.12, 0.08), rough=0.35, metal=0.15, kind=None),
        "green_accent": make_mat("GreenAccent", (0.14, 0.52, 0.20), rough=0.45, metal=0.1, kind=None),
        "blue_accent": make_mat("BlueAccent", (0.12, 0.38, 0.78), rough=0.38, metal=0.1, kind=None),
        "glass_amber": make_mat("MolotovGlass", (0.72, 0.36, 0.08), rough=0.12, metal=0.05, kind=None, emission=(0.85, 0.38, 0.06, 0.45)),
        "rag": make_mat("ClothRag", (0.74, 0.68, 0.56), rough=0.90, metal=0.0, kind="fabric", seed=19),
        "flame": make_mat("FlameTip", (1.0, 0.45, 0.06), rough=0.2, metal=0.0, kind=None, emission=(1.0, 0.42, 0.05, 4.5)),
        "c4_lcd": make_mat("C4_LCD", (0.2, 0.5, 0.2), rough=0.2, metal=0.0, kind="c4_lcd", seed=20, emission=(0.25, 0.9, 0.3, 1.4)),
        "c4_led": make_mat("C4_LED", (1.0, 0.08, 0.04), rough=0.15, metal=0.0, kind=None, emission=(1.0, 0.08, 0.04, 6.0)),
    }


def add_bbox(bm, center, size, rot=(0, 0, 0), bevel=0.003, segs=2, mat_idx=0):
    m = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    for v in verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    if bevel > 0:
        edges = list({e for v in verts for e in v.link_edges})
        bev = bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=min(bevel, min(size) * 0.34),
            segments=segs,
            affect="EDGES",
            clamp_overlap=True,
        )
        all_v = {v for v in (set(verts) | set(bev.get("verts", []))) if v.is_valid}
    else:
        all_v = set(verts)
    for v in all_v:
        v.co = m @ v.co
    for f in {f for v in all_v for f in v.link_faces if f.is_valid}:
        f.smooth = True
        f.material_index = mat_idx


def add_cyl(bm, p0, p1, r0, r1=None, segs=16, mat_idx=0):
    if r1 is None:
        r1 = r0
    v0, v1 = Vector(p0), Vector(p1)
    axis = v1 - v0
    if axis.length < 1e-6:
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


def add_curved_mag(bm, start, length, curve_y, width, depth, segs=7, mat_idx=0):
    """Build an authentic curved AK / STANAG / MP9 magazine!"""
    prev_ring = None
    for i in range(segs + 1):
        t = i / segs
        y = start[1] + curve_y * (t ** 1.55)
        z = start[2] - length * t
        x = start[0]
        # Tangent tilt
        dy = curve_y * 1.55 * (t ** 0.55) if t > 0 else 0.0
        ang = math.atan2(dy, length)
        rot = Euler((ang, 0, 0), "XYZ").to_matrix()
        hw, hd = width * 0.5, depth * 0.5
        corners = [
            Vector((-hw, -hd, 0)), Vector((hw, -hd, 0)),
            Vector((hw, hd, 0)), Vector((-hw, hd, 0)),
        ]
        ring = [bm.verts.new(Vector((x, y, z)) + rot @ c) for c in corners]
        if prev_ring:
            for k in range(4):
                nk = (k + 1) % 4
                f = bm.faces.new((prev_ring[k], prev_ring[nk], ring[nk], ring[k]))
                f.smooth = False
                f.material_index = mat_idx
        else:
            f = bm.faces.new(tuple(reversed(ring)))
            f.material_index = mat_idx
        prev_ring = ring
    if prev_ring:
        f = bm.faces.new(tuple(prev_ring))
        f.material_index = mat_idx


def add_rail(bm, x, y0, y1, z, width=0.020, teeth=10, mat_idx=0):
    """Machined Picatinny rail teeth along +Y."""
    add_bbox(bm, (x, (y0 + y1) * 0.5, z), (width, y1 - y0, 0.005), bevel=0.001, segs=1, mat_idx=mat_idx)
    step = (y1 - y0) / max(1, teeth)
    for i in range(teeth):
        cy = y0 + (i + 0.5) * step
        add_bbox(bm, (x, cy, z + 0.0045), (width * 1.04, step * 0.52, 0.0045), bevel=0.0008, segs=1, mat_idx=mat_idx)


def finalize_mesh(name, bm, mat_list, parent=None, uv_scale=4.0):
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * uv_scale, co.y * uv_scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * uv_scale, co.z * uv_scale)
            else:
                loop[uv_layer].uv = (co.x * uv_scale, co.z * uv_scale)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for m in mat_list:
        obj.data.materials.append(m)
    if parent:
        obj.parent = parent
    return obj


def add_empty(name, loc, parent):
    e = bpy.data.objects.new(name, None)
    e.location = Vector(loc)
    bpy.context.scene.collection.objects.link(e)
    e.parent = parent
    return e


def export_weapon(root_obj, filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.object.select_all(action="DESELECT")

    def sel_tree(o):
        o.select_set(True)
        for ch in o.children:
            sel_tree(ch)

    sel_tree(root_obj)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=86,
    )
    print(f"EXPORTED {filename} ({os.path.getsize(out_path) // 1024} KB)")


def new_root(name):
    clear_scene()
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    return root


# ---------------------------------------------------------------------------
# 1. AK-47 (Iconic CS2 Kalashnikov)
# ---------------------------------------------------------------------------
def build_ak47():
    root = new_root("Weapon_AK47")
    m = common_mats(skin_rgb=(0.16, 0.165, 0.175), skin_rough=0.34, skin_metal=0.84)
    mats = [m["skin"], m["steel"], m["dark_metal"], m["wood"], m["polymer"]]
    # 0=skin, 1=steel, 2=dark_metal, 3=wood, 4=polymer

    bm = bmesh.new()
    # Stamped steel receiver + angled ribbed dust cover
    add_bbox(bm, (0, 0.06, 0.015), (0.038, 0.25, 0.062), bevel=0.004, mat_idx=0)
    add_bbox(bm, (0, 0.055, 0.050), (0.034, 0.235, 0.022), bevel=0.006, mat_idx=0)
    # Dust cover reinforcement ribs
    for ry in (-0.02, 0.02, 0.06, 0.10):
        add_bbox(bm, (0, ry, 0.062), (0.032, 0.008, 0.004), bevel=0.001, segs=1, mat_idx=1)

    # Sculpted laminated walnut buttstock (angled downward smoothly like real AK)
    add_bbox(bm, (0, -0.175, -0.012), (0.036, 0.23, 0.072), rot=(-0.16, 0, 0), bevel=0.009, mat_idx=3)
    add_bbox(bm, (0, -0.282, -0.032), (0.038, 0.020, 0.102), rot=(-0.08, 0, 0), bevel=0.005, mat_idx=2)

    # Ergonomic wood pistol grip + trigger guard
    add_bbox(bm, (0, -0.022, -0.068), (0.030, 0.044, 0.108), rot=(0.32, 0, 0), bevel=0.007, mat_idx=3)
    add_bbox(bm, (0, 0.032, -0.034), (0.012, 0.058, 0.006), bevel=0.002, mat_idx=2)
    add_bbox(bm, (0, 0.058, -0.020), (0.012, 0.006, 0.032), bevel=0.002, mat_idx=2)
    # Trigger
    add_bbox(bm, (0, 0.028, -0.022), (0.005, 0.008, 0.024), rot=(-0.35, 0, 0), bevel=0.001, mat_idx=1)

    # Iconic AK Wooden Lower & Upper Handguards (palm swell!)
    add_bbox(bm, (0, 0.275, 0.014), (0.042, 0.175, 0.044), bevel=0.009, mat_idx=3)
    add_bbox(bm, (0, 0.272, 0.045), (0.034, 0.145, 0.026), bevel=0.008, mat_idx=3)
    # Front handguard retainer ferrule & rear sight block
    add_bbox(bm, (0, 0.190, 0.048), (0.032, 0.048, 0.026), bevel=0.003, mat_idx=1)
    add_bbox(bm, (0, 0.365, 0.025), (0.036, 0.018, 0.044), bevel=0.003, mat_idx=2)

    # Barrel + Gas tube + Angled Gas Block + Hooded Front Sight Post + Slant Muzzle Brake + Cleaning Rod
    add_cyl(bm, (0, 0.18, 0.024), (0, 0.62, 0.024), 0.011, 0.0095, segs=16, mat_idx=1)
    add_cyl(bm, (0, 0.19, 0.050), (0, 0.43, 0.050), 0.009, 0.009, segs=14, mat_idx=2)
    add_cyl(bm, (0, 0.20, 0.005), (0, 0.56, 0.005), 0.0035, 0.0035, segs=8, mat_idx=1)  # cleaning rod
    add_bbox(bm, (0, 0.435, 0.038), (0.022, 0.032, 0.042), rot=(-0.45, 0, 0), bevel=0.003, mat_idx=2)
    # Front sight tower + protective ears
    add_bbox(bm, (0, 0.575, 0.050), (0.018, 0.028, 0.052), bevel=0.002, mat_idx=2)
    for sx in (-0.009, 0.009):
        add_bbox(bm, (sx, 0.575, 0.082), (0.004, 0.016, 0.022), bevel=0.001, mat_idx=2)
    add_cyl(bm, (0, 0.575, 0.072), (0, 0.575, 0.088), 0.002, 0.0015, segs=6, mat_idx=2)
    # Slant muzzle brake
    add_cyl(bm, (0, 0.61, 0.024), (0, 0.652, 0.024), 0.012, 0.011, segs=14, mat_idx=2)

    finalize_mesh("AK47_Body", bm, mats, parent=root)

    # Articulated Bolt / Charging Handle
    bm_bolt = bmesh.new()
    add_bbox(bm_bolt, (0.018, 0.09, 0.034), (0.012, 0.085, 0.014), bevel=0.002, mat_idx=1)
    add_cyl(bm_bolt, (0.020, 0.115, 0.034), (0.048, 0.112, 0.038), 0.005, 0.006, segs=10, mat_idx=1)
    finalize_mesh("Bolt", bm_bolt, mats, parent=root)

    # Articulated Curved 30-rd Steel Magazine
    bm_mag = bmesh.new()
    add_curved_mag(bm_mag, (0, 0.125, -0.010), 0.21, 0.068, 0.026, 0.058, segs=7, mat_idx=2)
    finalize_mesh("Magazine", bm_mag, mats, parent=root)

    add_empty("MuzzleAnchor", (0, 0.66, 0.024), root)
    add_empty("EjectAnchor", (0.026, 0.09, 0.038), root)
    export_weapon(root, "weapon_ak47.glb")


# ---------------------------------------------------------------------------
# 2. M4A1-S (CS2 Suppressed CT Carbine)
# ---------------------------------------------------------------------------
def build_m4a1s():
    root = new_root("Weapon_M4A1S")
    m = common_mats(skin_rgb=(0.13, 0.145, 0.165), skin_rough=0.36, skin_metal=0.80)
    mats = [m["skin"], m["steel"], m["dark_metal"], m["polymer"]]

    bm = bmesh.new()
    # Upper & lower AR-15 receiver (SkinSurface)
    add_bbox(bm, (0, 0.055, 0.024), (0.040, 0.225, 0.068), bevel=0.005, mat_idx=0)
    add_bbox(bm, (0, 0.115, -0.014), (0.036, 0.072, 0.045), bevel=0.004, mat_idx=0)  # magwell
    # Iconic detachable carry handle / rear sight arch
    add_bbox(bm, (0, 0.045, 0.078), (0.022, 0.175, 0.015), bevel=0.003, mat_idx=2)
    add_bbox(bm, (0, -0.028, 0.065), (0.022, 0.026, 0.028), bevel=0.003, mat_idx=2)
    add_bbox(bm, (0, 0.122, 0.065), (0.022, 0.026, 0.028), bevel=0.003, mat_idx=2)

    # Buffer tube + collapsible tactical buttstock
    add_cyl(bm, (0, -0.055, 0.032), (0, -0.255, 0.032), 0.017, 0.017, segs=14, mat_idx=2)
    add_bbox(bm, (0, -0.215, 0.005), (0.040, 0.145, 0.105), bevel=0.008, mat_idx=3)
    add_bbox(bm, (0, -0.285, 0.002), (0.042, 0.018, 0.115), bevel=0.005, mat_idx=3)

    # Pistol grip + trigger guard
    add_bbox(bm, (0, -0.015, -0.066), (0.030, 0.042, 0.105), rot=(0.30, 0, 0), bevel=0.007, mat_idx=3)
    add_bbox(bm, (0, 0.040, -0.030), (0.014, 0.056, 0.006), bevel=0.002, mat_idx=2)

    # Quad-rail ribbed handguard (classic M4A1-S round ribbed shroud + top rail)
    add_cyl(bm, (0, 0.17, 0.028), (0, 0.37, 0.028), 0.026, 0.025, segs=16, mat_idx=3)
    add_rail(bm, 0, 0.175, 0.365, 0.052, width=0.020, teeth=11, mat_idx=2)
    for ry in np.linspace(0.19, 0.35, 7):
        add_cyl(bm, (0, float(ry), 0.028), (0, float(ry) + 0.008, 0.028), 0.0275, 0.0275, segs=16, mat_idx=2)

    # Iconic A2 Triangle Front Sight Tower
    add_bbox(bm, (0, 0.405, 0.055), (0.016, 0.042, 0.064), bevel=0.002, mat_idx=2)
    add_cyl(bm, (0, 0.37, 0.028), (0, 0.50, 0.028), 0.010, 0.010, segs=16, mat_idx=1)

    # Signature Long Cylindrical Suppressor (M4A1-S)
    add_cyl(bm, (0, 0.495, 0.028), (0, 0.725, 0.028), 0.020, 0.0195, segs=20, mat_idx=2)
    add_cyl(bm, (0, 0.495, 0.028), (0, 0.525, 0.028), 0.022, 0.022, segs=18, mat_idx=1)

    finalize_mesh("M4A1S_Body", bm, mats, parent=root)

    bm_bolt = bmesh.new()
    add_bbox(bm_bolt, (0.019, 0.075, 0.032), (0.008, 0.068, 0.015), bevel=0.002, mat_idx=1)
    finalize_mesh("Bolt", bm_bolt, mats, parent=root)

    bm_mag = bmesh.new()
    add_curved_mag(bm_mag, (0, 0.115, -0.025), 0.165, 0.026, 0.024, 0.056, segs=5, mat_idx=1)
    finalize_mesh("Magazine", bm_mag, mats, parent=root)

    add_empty("MuzzleAnchor", (0, 0.735, 0.028), root)
    add_empty("EjectAnchor", (0.026, 0.075, 0.036), root)
    export_weapon(root, "weapon_m4a1s.glb")


# ---------------------------------------------------------------------------
# 3. AWP (Accuracy International L96A1 — Legendary Sniper)
# ---------------------------------------------------------------------------
def build_awp():
    root = new_root("Weapon_AWP")
    m = common_mats(skin_rgb=(0.18, 0.26, 0.14), skin_rough=0.46, skin_metal=0.14, skin_kind="polymer")
    mats = [m["skin"], m["steel"], m["dark_metal"], m["polymer"], m["lens"], m["chrome"]]

    bm = bmesh.new()
    # Iconic AWP thumbhole sniper chassis (SkinSurface)
    add_bbox(bm, (0, 0.10, 0.005), (0.046, 0.46, 0.062), bevel=0.007, mat_idx=0)
    # Rear stock with authentic thumbhole cutout (upper bridge + lower strut + buttpad + cheek riser!)
    add_bbox(bm, (0, -0.22, 0.024), (0.042, 0.22, 0.034), bevel=0.007, mat_idx=0)   # upper stock
    add_bbox(bm, (0, -0.22, -0.056), (0.036, 0.21, 0.024), bevel=0.006, mat_idx=0)  # lower thumbhole bar
    add_bbox(bm, (0, -0.325, -0.018), (0.044, 0.042, 0.125), bevel=0.007, mat_idx=3) # recoil buttpad
    add_bbox(bm, (0, -0.215, 0.050), (0.038, 0.115, 0.026), bevel=0.007, mat_idx=3)  # adjustable cheek rest
    add_bbox(bm, (0, -0.095, -0.038), (0.036, 0.045, 0.095), rot=(0.22, 0, 0), bevel=0.007, mat_idx=0) # pistol grip

    # Machined steel bolt receiver & top rail
    add_bbox(bm, (0, 0.04, 0.048), (0.038, 0.22, 0.032), bevel=0.004, mat_idx=2)
    add_rail(bm, 0, -0.05, 0.16, 0.066, width=0.022, teeth=10, mat_idx=2)

    # Heavy fluted free-floating sniper barrel + rectangular muzzle brake
    add_cyl(bm, (0, 0.14, 0.046), (0, 0.84, 0.046), 0.017, 0.013, segs=18, mat_idx=1)
    add_bbox(bm, (0, 0.865, 0.046), (0.032, 0.065, 0.028), bevel=0.004, mat_idx=2)

    # Folded tactical bipod under forend
    for sx in (-0.026, 0.026):
        add_cyl(bm, (sx, 0.34, -0.020), (sx * 1.15, 0.56, -0.030), 0.007, 0.006, segs=10, mat_idx=2)
        add_bbox(bm, (sx * 1.15, 0.57, -0.032), (0.018, 0.022, 0.022), bevel=0.003, mat_idx=3)

    # Elevated Scope Mount Rings + High-Power Telescopic Sniper Scope!
    for sy in (-0.01, 0.11):
        add_cyl(bm, (0, sy, 0.068), (0, sy, 0.110), 0.016, 0.016, segs=12, mat_idx=2)
    # Scope center tube
    add_cyl(bm, (0, -0.08, 0.112), (0, 0.18, 0.112), 0.019, 0.019, segs=18, mat_idx=2)
    # Scope rear ocular bell & front objective bell
    add_cyl(bm, (0, -0.15, 0.112), (0, -0.08, 0.112), 0.026, 0.020, segs=18, mat_idx=2)
    add_cyl(bm, (0, 0.18, 0.112), (0, 0.28, 0.112), 0.020, 0.034, segs=20, mat_idx=2)
    # Objective & Ocular lenses (reflective optic glass)
    add_cyl(bm, (0, 0.275, 0.112), (0, 0.283, 0.112), 0.030, 0.030, segs=18, mat_idx=4)
    add_cyl(bm, (0, -0.153, 0.112), (0, -0.145, 0.112), 0.022, 0.022, segs=18, mat_idx=4)
    # Elevation & Windage turrets
    add_cyl(bm, (0, 0.045, 0.130), (0, 0.045, 0.148), 0.011, 0.011, segs=12, mat_idx=1)
    add_cyl(bm, (0.018, 0.045, 0.112), (0.036, 0.045, 0.112), 0.011, 0.011, segs=12, mat_idx=1)

    finalize_mesh("AWP_Body", bm, mats, parent=root)

    # Articulated Bolt Action Lever + Ball Knob (cycles visibly after every shot!)
    bm_bolt = bmesh.new()
    add_cyl(bm_bolt, (0, -0.055, 0.050), (0, 0.045, 0.050), 0.012, 0.012, segs=12, mat_idx=5)
    add_cyl(bm_bolt, (0.010, -0.042, 0.050), (0.056, -0.046, 0.026), 0.005, 0.005, segs=10, mat_idx=5)
    res = bmesh.ops.create_uvsphere(bm_bolt, u_segments=12, v_segments=8, radius=0.013)
    for v in res["verts"]:
        v.co += Vector((0.060, -0.048, 0.022))
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.smooth = True
        f.material_index = 3
    finalize_mesh("Bolt", bm_bolt, mats, parent=root)

    bm_mag = bmesh.new()
    add_bbox(bm_mag, (0, 0.085, -0.048), (0.028, 0.085, 0.082), bevel=0.003, mat_idx=2)
    finalize_mesh("Magazine", bm_mag, mats, parent=root)

    add_empty("MuzzleAnchor", (0, 0.90, 0.046), root)
    add_empty("EjectAnchor", (0.028, 0.05, 0.052), root)
    export_weapon(root, "weapon_awp.glb")


# ---------------------------------------------------------------------------
# 4. Desert Eagle (.50 AE Hand Cannon)
# ---------------------------------------------------------------------------
def build_deagle():
    root = new_root("Weapon_Deagle")
    m = common_mats(skin_rgb=(0.74, 0.76, 0.79), skin_rough=0.20, skin_metal=0.95)
    mats = [m["skin"], m["dark_metal"], m["polymer"], m["steel"]]

    bm = bmesh.new()
    # Heavy brushed-chrome frame + iconic triangular vented barrel shroud!
    add_bbox(bm, (0, 0.065, 0.012), (0.032, 0.205, 0.026), bevel=0.004, mat_idx=0)
    add_bbox(bm, (0, 0.145, 0.036), (0.028, 0.145, 0.036), bevel=0.005, mat_idx=0)  # iconic beefy barrel
    # Top ventilated Picatinny rib
    add_rail(bm, 0, 0.08, 0.21, 0.056, width=0.016, teeth=6, mat_idx=1)
    # Barrel muzzle bore dark ring
    add_cyl(bm, (0, 0.212, 0.040), (0, 0.220, 0.040), 0.009, 0.009, segs=12, mat_idx=1)
    # Chunky ergonomic black rubberized grip + trigger guard
    add_bbox(bm, (0, -0.028, -0.046), (0.034, 0.056, 0.118), rot=(0.24, 0, 0), bevel=0.008, mat_idx=2)
    add_bbox(bm, (0, 0.042, -0.024), (0.014, 0.060, 0.007), bevel=0.002, mat_idx=0)
    add_bbox(bm, (0, 0.072, -0.008), (0.014, 0.008, 0.034), rot=(-0.22, 0, 0), bevel=0.002, mat_idx=0)
    finalize_mesh("Deagle_Body", bm, mats, parent=root)

    bm_slide = bmesh.new()
    add_bbox(bm_slide, (0, 0.022, 0.038), (0.034, 0.125, 0.036), bevel=0.005, mat_idx=0)
    add_bbox(bm_slide, (0, -0.032, 0.058), (0.020, 0.010, 0.008), bevel=0.001, mat_idx=1)
    finalize_mesh("Slide", bm_slide, mats, parent=root)

    bm_mag = bmesh.new()
    add_bbox(bm_mag, (0, -0.032, -0.058), (0.022, 0.042, 0.095), rot=(0.24, 0, 0), bevel=0.003, mat_idx=3)
    finalize_mesh("Magazine", bm_mag, mats, parent=root)

    add_empty("MuzzleAnchor", (0, 0.225, 0.040), root)
    add_empty("EjectAnchor", (0.020, 0.045, 0.045), root)
    export_weapon(root, "weapon_deagle.glb")


# ---------------------------------------------------------------------------
# 5. USP-S (Suppressed CT Pistol)
# ---------------------------------------------------------------------------
def build_usps():
    root = new_root("Weapon_USPS")
    m = common_mats(skin_rgb=(0.12, 0.13, 0.145), skin_rough=0.35, skin_metal=0.82)
    mats = [m["skin"], m["dark_metal"], m["polymer"], m["steel"]]

    bm = bmesh.new()
    add_bbox(bm, (0, 0.055, 0.010), (0.028, 0.175, 0.022), bevel=0.004, mat_idx=2)
    add_bbox(bm, (0, -0.020, -0.046), (0.030, 0.048, 0.106), rot=(0.24, 0, 0), bevel=0.007, mat_idx=2)
    add_bbox(bm, (0, 0.042, -0.020), (0.012, 0.054, 0.006), bevel=0.002, mat_idx=2)
    add_bbox(bm, (0, 0.068, -0.006), (0.012, 0.007, 0.028), bevel=0.002, mat_idx=2)
    # Iconic long USP-S suppressor!
    add_cyl(bm, (0, 0.145, 0.032), (0, 0.345, 0.032), 0.017, 0.0165, segs=18, mat_idx=1)
    add_cyl(bm, (0, 0.140, 0.032), (0, 0.165, 0.032), 0.0185, 0.0185, segs=16, mat_idx=3)
    finalize_mesh("USPS_Body", bm, mats, parent=root)

    bm_slide = bmesh.new()
    add_bbox(bm_slide, (0, 0.052, 0.034), (0.029, 0.180, 0.030), bevel=0.004, mat_idx=0)
    add_bbox(bm_slide, (0, -0.028, 0.052), (0.016, 0.009, 0.008), bevel=0.001, mat_idx=1)
    add_bbox(bm_slide, (0, 0.132, 0.052), (0.006, 0.009, 0.008), bevel=0.001, mat_idx=1)
    finalize_mesh("Slide", bm_slide, mats, parent=root)

    bm_mag = bmesh.new()
    add_bbox(bm_mag, (0, -0.024, -0.055), (0.020, 0.036, 0.088), rot=(0.24, 0, 0), bevel=0.002, mat_idx=3)
    finalize_mesh("Magazine", bm_mag, mats, parent=root)

    add_empty("MuzzleAnchor", (0, 0.355, 0.032), root)
    add_empty("EjectAnchor", (0.018, 0.045, 0.042), root)
    export_weapon(root, "weapon_usps.glb")


# ---------------------------------------------------------------------------
# 6. Glock-18 (T Starting Pistol)
# ---------------------------------------------------------------------------
def build_glock18():
    root = new_root("Weapon_Glock18")
    m = common_mats(skin_rgb=(0.15, 0.155, 0.165), skin_rough=0.38, skin_metal=0.76)
    mats = [m["skin"], m["dark_metal"], m["polymer"], m["steel"]]

    bm = bmesh.new()
    add_bbox(bm, (0, 0.050, 0.010), (0.028, 0.168, 0.020), bevel=0.004, mat_idx=2)
    add_bbox(bm, (0, -0.020, -0.045), (0.029, 0.046, 0.104), rot=(0.28, 0, 0), bevel=0.006, mat_idx=2)
    add_bbox(bm, (0, 0.040, -0.018), (0.012, 0.050, 0.005), bevel=0.002, mat_idx=2)
    add_bbox(bm, (0, 0.064, -0.005), (0.012, 0.006, 0.025), bevel=0.002, mat_idx=2)
    add_cyl(bm, (0, 0.12, 0.030), (0, 0.150, 0.030), 0.007, 0.007, segs=12, mat_idx=1)
    finalize_mesh("Glock_Body", bm, mats, parent=root)

    bm_slide = bmesh.new()
    add_bbox(bm_slide, (0, 0.050, 0.032), (0.027, 0.174, 0.026), bevel=0.003, mat_idx=0)
    # Rear slide serrations
    for sy in (-0.025, -0.018, -0.011, -0.004):
        add_bbox(bm_slide, (0, sy, 0.032), (0.0285, 0.003, 0.020), bevel=0.0005, segs=1, mat_idx=1)
    finalize_mesh("Slide", bm_slide, mats, parent=root)

    bm_mag = bmesh.new()
    add_bbox(bm_mag, (0, -0.024, -0.055), (0.019, 0.034, 0.090), rot=(0.28, 0, 0), bevel=0.002, mat_idx=2)
    finalize_mesh("Magazine", bm_mag, mats, parent=root)

    add_empty("MuzzleAnchor", (0, 0.155, 0.030), root)
    add_empty("EjectAnchor", (0.016, 0.048, 0.040), root)
    export_weapon(root, "weapon_glock18.glb")


# ---------------------------------------------------------------------------
# 7. MP9 (CT Compact Tactical SMG)
# ---------------------------------------------------------------------------
def build_mp9():
    root = new_root("Weapon_MP9")
    m = common_mats(skin_rgb=(0.15, 0.16, 0.175), skin_rough=0.45, skin_metal=0.45, skin_kind="polymer")
    mats = [m["skin"], m["steel"], m["dark_metal"], m["polymer"]]

    bm = bmesh.new()
    # Compact tactical polymer body
    add_bbox(bm, (0, 0.075, 0.028), (0.040, 0.255, 0.068), bevel=0.006, mat_idx=0)
    add_rail(bm, 0, -0.03, 0.19, 0.064, width=0.020, teeth=10, mat_idx=2)
    # Pistol grip + integrated angled foregrip!
    add_bbox(bm, (0, 0.005, -0.045), (0.032, 0.048, 0.108), rot=(0.18, 0, 0), bevel=0.007, mat_idx=3)
    add_bbox(bm, (0, 0.155, -0.045), (0.028, 0.034, 0.095), rot=(-0.14, 0, 0), bevel=0.006, mat_idx=3)
    # Folding side skeleton stock
    add_bbox(bm, (0, -0.145, 0.032), (0.018, 0.185, 0.022), bevel=0.004, mat_idx=3)
    add_bbox(bm, (0, -0.235, 0.002), (0.028, 0.022, 0.095), bevel=0.005, mat_idx=3)
    # Barrel + compensator
    add_cyl(bm, (0, 0.20, 0.032), (0, 0.285, 0.032), 0.012, 0.011, segs=14, mat_idx=1)
    finalize_mesh("MP9_Body", bm, mats, parent=root)

    bm_bolt = bmesh.new()
    add_bbox(bm_bolt, (0.022, 0.06, 0.040), (0.010, 0.048, 0.012), bevel=0.002, mat_idx=1)
    finalize_mesh("Bolt", bm_bolt, mats, parent=root)

    bm_mag = bmesh.new()
    add_curved_mag(bm_mag, (0, 0.005, -0.075), 0.135, 0.018, 0.022, 0.038, segs=5, mat_idx=2)
    finalize_mesh("Magazine", bm_mag, mats, parent=root)

    add_empty("MuzzleAnchor", (0, 0.295, 0.032), root)
    add_empty("EjectAnchor", (0.025, 0.08, 0.042), root)
    export_weapon(root, "weapon_mp9.glb")


# ---------------------------------------------------------------------------
# 8. MAC-10 (T High-ROF SMG)
# ---------------------------------------------------------------------------
def build_mac10():
    root = new_root("Weapon_MAC10")
    m = common_mats(skin_rgb=(0.14, 0.145, 0.155), skin_rough=0.40, skin_metal=0.82)
    mats = [m["skin"], m["steel"], m["dark_metal"], m["polymer"], m["rag"]]

    bm = bmesh.new()
    # Stamped steel beveled upper & lower
    add_bbox(bm, (0, 0.065, 0.028), (0.044, 0.225, 0.064), bevel=0.005, mat_idx=0)
    add_bbox(bm, (0, 0.025, -0.048), (0.034, 0.048, 0.105), rot=(0.08, 0, 0), bevel=0.005, mat_idx=2)
    # Threaded barrel + hanging iconic front cloth strap
    add_cyl(bm, (0, 0.175, 0.032), (0, 0.245, 0.032), 0.013, 0.013, segs=14, mat_idx=1)
    add_bbox(bm, (0, 0.205, -0.055), (0.018, 0.008, 0.145), rot=(0.12, 0, 0), bevel=0.002, mat_idx=4)
    # Collapsible rear wire stock
    for sx in (-0.018, 0.018):
        add_cyl(bm, (sx, -0.045, 0.036), (sx, -0.175, 0.036), 0.004, 0.004, segs=8, mat_idx=1)
    add_bbox(bm, (0, -0.180, 0.016), (0.042, 0.014, 0.062), bevel=0.003, mat_idx=2)
    finalize_mesh("MAC10_Body", bm, mats, parent=root)

    bm_bolt = bmesh.new()
    add_cyl(bm_bolt, (0, 0.045, 0.060), (0, 0.045, 0.082), 0.009, 0.009, segs=12, mat_idx=1)
    finalize_mesh("Bolt", bm_bolt, mats, parent=root)

    bm_mag = bmesh.new()
    add_bbox(bm_mag, (0, 0.022, -0.135), (0.024, 0.036, 0.145), rot=(0.08, 0, 0), bevel=0.003, mat_idx=1)
    finalize_mesh("Magazine", bm_mag, mats, parent=root)

    add_empty("MuzzleAnchor", (0, 0.255, 0.032), root)
    add_empty("EjectAnchor", (0.026, 0.075, 0.042), root)
    export_weapon(root, "weapon_mac10.glb")


# ---------------------------------------------------------------------------
# 9. Nova Pump Shotgun
# ---------------------------------------------------------------------------
def build_nova():
    root = new_root("Weapon_Nova")
    m = common_mats(skin_rgb=(0.14, 0.145, 0.155), skin_rough=0.38, skin_metal=0.82)
    mats = [m["skin"], m["steel"], m["dark_metal"], m["wood"], m["brass"]]

    bm = bmesh.new()
    add_bbox(bm, (0, 0.07, 0.024), (0.042, 0.22, 0.062), bevel=0.007, mat_idx=0)
    # Sculpted walnut shotgun buttstock
    add_bbox(bm, (0, -0.165, -0.016), (0.038, 0.27, 0.078), rot=(-0.20, 0, 0), bevel=0.012, mat_idx=3)
    add_bbox(bm, (0, -0.295, -0.044), (0.040, 0.022, 0.105), rot=(-0.10, 0, 0), bevel=0.005, mat_idx=2)
    # Long barrel + under-barrel tubular magazine + brass bead sight
    add_cyl(bm, (0, 0.17, 0.040), (0, 0.72, 0.040), 0.013, 0.0125, segs=16, mat_idx=1)
    add_cyl(bm, (0, 0.17, 0.014), (0, 0.62, 0.014), 0.012, 0.012, segs=16, mat_idx=2)
    add_bbox(bm, (0, 0.44, 0.055), (0.009, 0.50, 0.006), bevel=0.001, segs=1, mat_idx=2)  # ventilated rib
    add_cyl(bm, (0, 0.705, 0.056), (0, 0.705, 0.064), 0.003, 0.003, segs=8, mat_idx=4)   # brass bead
    finalize_mesh("Nova_Body", bm, mats, parent=root)

    # Articulated Sliding Pump Forend!
    bm_pump = bmesh.new()
    add_cyl(bm_pump, (0, 0.26, 0.014), (0, 0.46, 0.014), 0.024, 0.023, segs=16, mat_idx=3)
    for ry in np.linspace(0.28, 0.44, 7):
        add_cyl(bm_pump, (0, float(ry), 0.014), (0, float(ry) + 0.008, 0.014), 0.0255, 0.0255, segs=16, mat_idx=2)
    finalize_mesh("Pump", bm_pump, mats, parent=root)

    add_empty("MuzzleAnchor", (0, 0.73, 0.040), root)
    add_empty("EjectAnchor", (0.025, 0.09, 0.032), root)
    export_weapon(root, "weapon_nova.glb")


# ---------------------------------------------------------------------------
# 10. Karambit Tactical Knife (CS2 Fan-Favorite!)
# ---------------------------------------------------------------------------
def build_karambit():
    root = new_root("Weapon_Karambit")
    m = common_mats(skin_rgb=(0.24, 0.28, 0.34), skin_rough=0.18, skin_metal=0.96)
    mats = [m["skin"], m["polymer"], m["dark_metal"]]

    bm = bmesh.new()
    # Curved ergonomic handle + finger ring at base
    ring_segs = 18
    for i in range(ring_segs):
        a0 = (i / ring_segs) * 2 * math.pi
        a1 = ((i + 1) / ring_segs) * 2 * math.pi
        p0 = (0, -0.095 + math.cos(a0) * 0.022, -0.020 + math.sin(a0) * 0.022)
        p1 = (0, -0.095 + math.cos(a1) * 0.022, -0.020 + math.sin(a1) * 0.022)
        add_cyl(bm, p0, p1, 0.0055, 0.0055, segs=8, mat_idx=2)

    # Contoured polymer handle with finger grooves
    for i in range(6):
        t = i / 5.0
        y = -0.072 + t * 0.112
        z = -0.015 + math.sin(t * math.pi) * 0.016
        add_bbox(bm, (0, y, z), (0.018, 0.026, 0.028), rot=(0.22 * (0.5 - t), 0, 0), bevel=0.005, mat_idx=1)

    # Iconic curved Karambit tiger-claw blade (SkinSurface so Doppler/Fade looks insane!)
    blade_pts = [
        (0.035, 0.002, 0.018, 0.0045),
        (0.075, 0.012, 0.022, 0.0040),
        (0.118, 0.016, 0.021, 0.0034),
        (0.158, 0.005, 0.017, 0.0028),
        (0.188, -0.020, 0.011, 0.0020),
        (0.205, -0.052, 0.003, 0.0008),
    ]
    rings = []
    for by, bz, h, thick in blade_pts:
        # Diamond-beveled sharp knife cross section (spine -> sides -> razor inner edge)
        pts = [
            Vector((0, by, bz + h * 0.55)),         # spine top
            Vector((thick, by, bz + h * 0.05)),     # right bevel
            Vector((0, by, bz - h * 0.65)),         # razor inner curve
            Vector((-thick, by, bz + h * 0.05)),    # left bevel
        ]
        rings.append([bm.verts.new(p) for p in pts])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(4):
            nk = (k + 1) % 4
            f = bm.faces.new((r0[k], r0[nk], r1[nk], r1[k]))
            f.smooth = False
            f.material_index = 0
    finalize_mesh("Karambit_Body", bm, mats, parent=root, uv_scale=6.0)
    add_empty("MuzzleAnchor", (0, 0.20, -0.04), root)
    export_weapon(root, "weapon_knife_karambit.glb")


# ---------------------------------------------------------------------------
# 11. Four Tactical Grenades + C4 Explosive
# ---------------------------------------------------------------------------
def build_grenades_and_c4():
    # HE Frag Grenade
    root = new_root("Grenade_HE")
    m = common_mats()
    mats = [m["olive"], m["dark_metal"], m["red_accent"], m["chrome"]]
    bm = bmesh.new()
    res = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=0.042)
    for v in res["verts"]:
        v.co.z *= 1.28
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.smooth = True
        f.material_index = 0
    add_cyl(bm, (0, 0, 0.048), (0, 0, 0.072), 0.015, 0.015, segs=12, mat_idx=1)
    add_bbox(bm, (0.022, 0, 0.026), (0.008, 0.014, 0.075), rot=(0, 0.20, 0), bevel=0.002, mat_idx=1)
    add_cyl(bm, (0, 0, 0.022), (0, 0, 0.032), 0.043, 0.043, segs=16, mat_idx=2)
    finalize_mesh("HE_Body", bm, mats, parent=root)
    export_weapon(root, "grenade_he.glb")

    # Flashbang
    root = new_root("Grenade_Flash")
    m = common_mats()
    mats = [m["steel"], m["blue_accent"], m["dark_metal"], m["chrome"]]
    bm = bmesh.new()
    add_cyl(bm, (0, 0, -0.055), (0, 0, 0.055), 0.028, 0.028, segs=16, mat_idx=0)
    add_cyl(bm, (0, 0, 0.018), (0, 0, 0.036), 0.029, 0.029, segs=16, mat_idx=1)
    add_cyl(bm, (0, 0, 0.055), (0, 0, 0.078), 0.014, 0.014, segs=12, mat_idx=2)
    add_bbox(bm, (0.024, 0, 0.022), (0.007, 0.012, 0.075), bevel=0.002, mat_idx=2)
    finalize_mesh("Flash_Body", bm, mats, parent=root)
    export_weapon(root, "grenade_flash.glb")

    # Smoke Grenade
    root = new_root("Grenade_Smoke")
    m = common_mats()
    mats = [m["steel"], m["green_accent"], m["dark_metal"]]
    bm = bmesh.new()
    add_cyl(bm, (0, 0, -0.062), (0, 0, 0.062), 0.030, 0.030, segs=18, mat_idx=0)
    add_cyl(bm, (0, 0, 0.024), (0, 0, 0.046), 0.031, 0.031, segs=18, mat_idx=1)
    add_cyl(bm, (0, 0, 0.062), (0, 0, 0.084), 0.014, 0.014, segs=12, mat_idx=2)
    add_bbox(bm, (0.026, 0, 0.028), (0.007, 0.012, 0.078), bevel=0.002, mat_idx=2)
    finalize_mesh("Smoke_Body", bm, mats, parent=root)
    export_weapon(root, "grenade_smoke.glb")

    # Molotov Cocktail
    root = new_root("Grenade_Molotov")
    m = common_mats()
    mats = [m["glass_amber"], m["rag"], m["flame"]]
    bm = bmesh.new()
    add_cyl(bm, (0, 0, -0.095), (0, 0, 0.020), 0.036, 0.035, segs=16, mat_idx=0)
    add_cyl(bm, (0, 0, 0.020), (0, 0, 0.060), 0.035, 0.014, segs=16, mat_idx=0)
    add_cyl(bm, (0, 0, 0.060), (0, 0, 0.115), 0.014, 0.013, segs=14, mat_idx=0)
    # Stuffed burning cloth wick
    add_bbox(bm, (0.008, 0, 0.138), (0.024, 0.020, 0.065), rot=(0.25, 0.35, 0), bevel=0.006, mat_idx=1)
    add_cyl(bm, (0.018, 0, 0.155), (0.028, 0, 0.215), 0.014, 0.003, segs=10, mat_idx=2)
    finalize_mesh("Molotov_Body", bm, mats, parent=root)
    export_weapon(root, "grenade_molotov.glb")

    # C4 Explosive (Iconic CS2 Brick Pack with 7355608 LCD + Keypad + Red LED + Wires!)
    root = new_root("Item_C4")
    m = common_mats()
    mats = [m["olive"], m["dark_metal"], m["polymer"], m["c4_lcd"], m["c4_led"], m["red_accent"], m["brass"]]
    bm = bmesh.new()
    # Dual strapped C4 clay blocks
    add_bbox(bm, (0, 0, 0), (0.21, 0.145, 0.062), bevel=0.008, mat_idx=0)
    # Black duct-tape straps around pack
    for sx in (-0.065, 0.065):
        add_bbox(bm, (sx, 0, 0), (0.024, 0.150, 0.066), bevel=0.003, mat_idx=2)
    # Electronics detonator chassis + LCD screen ("7355608")
    add_bbox(bm, (0, 0.004, 0.036), (0.125, 0.105, 0.018), bevel=0.004, mat_idx=1)
    add_bbox(bm, (0, 0.034, 0.046), (0.095, 0.032, 0.004), bevel=0.001, segs=1, mat_idx=3)
    # 3x4 keypad buttons
    for r in range(3):
        for c in range(4):
            add_bbox(bm, (-0.033 + c * 0.022, -0.004 - r * 0.016, 0.046), (0.014, 0.011, 0.005), bevel=0.001, segs=1, mat_idx=2)
    # Blinking red LED dome
    add_cyl(bm, (0.045, 0.045, 0.044), (0.045, 0.045, 0.056), 0.007, 0.006, segs=10, mat_idx=4)
    # Detonator wires
    add_cyl(bm, (-0.055, 0.02, 0.038), (-0.088, 0.04, 0.028), 0.003, 0.003, segs=8, mat_idx=5)
    add_cyl(bm, (0.055, -0.02, 0.038), (0.088, -0.035, 0.028), 0.003, 0.003, segs=8, mat_idx=6)
    finalize_mesh("C4_Body", bm, mats, parent=root)
    export_weapon(root, "item_c4.glb")


# ---------------------------------------------------------------------------
# 12. First-Person Sculpted Gloved Tactical Arms (CT Navy & T Dark Olive)
# ---------------------------------------------------------------------------
def build_fps_arms(faction):
    root = new_root(f"FPS_Arms_{faction.upper()}")
    if faction == "ct":
        sleeve_mat = make_mat("FPS_Sleeve_CT", (0.10, 0.15, 0.24), rough=0.78, metal=0.0, kind="fabric", seed=31)
        glove_mat = make_mat("FPS_Glove_CT", (0.055, 0.058, 0.065), rough=0.48, metal=0.05, kind="polymer", seed=32)
        knuckle_mat = make_mat("FPS_Knuckle_CT", (0.14, 0.15, 0.17), rough=0.35, metal=0.35, kind="metal", seed=33)
        mats = [sleeve_mat, glove_mat, knuckle_mat]
        finger_mat = 1
    else:
        sleeve_mat = make_mat("FPS_Sleeve_T", (0.16, 0.17, 0.15), rough=0.80, metal=0.0, kind="fabric", seed=34)
        glove_mat = make_mat("FPS_Glove_T", (0.07, 0.065, 0.06), rough=0.55, metal=0.0, kind="polymer", seed=35)
        skin_mat = make_mat("FPS_Skin_T", (0.68, 0.48, 0.36), rough=0.58, metal=0.0, kind="polymer", seed=36)
        mats = [sleeve_mat, glove_mat, skin_mat]
        finger_mat = 2  # fingerless tactical gloves for T!

    def build_arm(side, name, wrist_pos, elbow_pos, grip_palm_rot):
        bm = bmesh.new()
        w = Vector(wrist_pos)
        e = Vector(elbow_pos)
        d = (w - e).normalized()
        up = Vector((0, 0, 1))
        right = d.cross(up).normalized()
        up2 = right.cross(d).normalized()

        # Tapered forearm sleeve (smooth 16-seg loft)
        rings = []
        for t, rx, rz in ((0.0, 0.054, 0.058), (0.35, 0.048, 0.052), (0.75, 0.040, 0.042), (1.0, 0.034, 0.036)):
            c = e.lerp(w, t)
            pts = [
                bm.verts.new(c + right * (math.cos(i / 16 * 2 * math.pi) * rx) + up2 * (math.sin(i / 16 * 2 * math.pi) * rz))
                for i in range(16)
            ]
            rings.append(pts)
        for ri in range(len(rings) - 1):
            for i in range(16):
                j = (i + 1) % 16
                f = bm.faces.new((rings[ri][i], rings[ri][j], rings[ri + 1][j], rings[ri + 1][i]))
                f.smooth = True
                f.material_index = 0

        # Wrist strap cuff
        add_cyl(bm, w - d * 0.02, w + d * 0.018, 0.038, 0.036, segs=16, mat_idx=1)

        # Gloved hand gripping rifle
        palm = w + d * 0.052
        add_bbox(bm, palm, (0.055, 0.080, 0.038), rot=grip_palm_rot, bevel=0.012, mat_idx=1)
        add_bbox(bm, palm + Vector((0, 0.015, 0.020)), (0.050, 0.020, 0.010), rot=grip_palm_rot, bevel=0.003, mat_idx=2 if faction == "ct" else 1)
        # 4 curled gripping fingers
        for off in (-0.018, -0.006, 0.006, 0.018):
            f0 = palm + Vector((off, 0.034, 0.004))
            f1 = f0 + Vector((-side * 0.015, 0.030, -0.018))
            add_cyl(bm, f0, f1, 0.0085, 0.0075, segs=8, mat_idx=finger_mat)
        # Thumb
        t0 = palm + Vector((-side * 0.026, 0.010, 0.006))
        t1 = t0 + Vector((-side * 0.020, 0.038, 0.014))
        add_cyl(bm, t0, t1, 0.010, 0.0085, segs=8, mat_idx=finger_mat)

        finalize_mesh(name, bm, mats, parent=root)

    # Right trigger hand + Left forend support hand positioned to cradle rifles cleanly around (0,0,0)!
    build_arm(1, "Arm_Right", (0.032, -0.095, -0.068), (0.21, -0.34, -0.22), (0.25, 0.15, 0.18))
    build_arm(-1, "Arm_Left", (-0.052, 0.195, -0.036), (-0.28, -0.18, -0.24), (-0.15, -0.45, -0.32))
    export_weapon(root, f"arms_{faction}.glb")


# ---------------------------------------------------------------------------
# QA Armory Render Sheet (All Key Weapons + Grenades + C4)
# ---------------------------------------------------------------------------
def render_qa_weapons():
    clear_scene()
    showcase = [
        ("weapon_ak47.glb", (-0.65, 0.0, 0.52)),
        ("weapon_m4a1s.glb", (0.45, 0.0, 0.52)),
        ("weapon_awp.glb", (-0.65, 0.0, 0.12)),
        ("weapon_nova.glb", (0.45, 0.0, 0.12)),
        ("weapon_mp9.glb", (-0.75, 0.0, -0.26)),
        ("weapon_mac10.glb", (-0.20, 0.0, -0.26)),
        ("weapon_deagle.glb", (0.30, 0.0, -0.26)),
        ("weapon_usps.glb", (0.75, 0.0, -0.26)),
        ("weapon_knife_karambit.glb", (-0.70, 0.0, -0.58)),
        ("grenade_he.glb", (-0.30, 0.0, -0.58)),
        ("grenade_smoke.glb", (-0.05, 0.0, -0.58)),
        ("grenade_molotov.glb", (0.22, 0.0, -0.58)),
        ("item_c4.glb", (0.62, 0.0, -0.58)),
    ]
    for fname, loc in showcase:
        before = set(bpy.context.scene.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, fname))
        roots = [o for o in bpy.context.scene.objects if o not in before and o.parent is None]
        for r in roots:
            r.location = Vector(loc)
            # Rotate +Y weapon barrel to point +X (side profile to camera at -Y!)
            if fname.startswith("weapon_"):
                r.rotation_euler = (0.0, 0.0, -math.pi * 0.5)
            elif fname == "item_c4.glb":
                r.rotation_euler = (1.1, 0.0, 0.2)

    # Dark studio display backdrop
    bpy.ops.mesh.primitive_plane_add(size=6, location=(0, 0.35, 0), rotation=(math.pi * 0.5, 0, 0))
    bg_mat = make_mat("RackBG", (0.08, 0.09, 0.11), rough=0.85, metal=0.1, kind="polymer", seed=88)
    bpy.context.active_object.data.materials.append(bg_mat)

    bpy.ops.object.light_add(type="AREA", location=(-1.5, -2.2, 1.4))
    l1 = bpy.context.active_object
    l1.data.energy = 180
    l1.data.size = 2.0
    l1.data.color = (1.0, 0.94, 0.85)
    l1.rotation_euler = (1.1, 0, -0.5)

    bpy.ops.object.light_add(type="AREA", location=(1.8, -1.8, -0.4))
    l2 = bpy.context.active_object
    l2.data.energy = 90
    l2.data.size = 1.8
    l2.data.color = (0.72, 0.86, 1.0)
    l2.rotation_euler = (1.8, 0, 0.6)

    world = bpy.data.worlds.new("WQA")
    bpy.context.scene.world = world
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.14, 0.16, 0.20, 1.0)
    bg.inputs["Strength"].default_value = 0.8

    bpy.ops.object.camera_add(location=(0.10, -2.55, -0.02))
    cam = bpy.context.active_object
    cam.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    cam.data.lens = 38
    bpy.context.scene.camera = cam

    scene = bpy.context.scene
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        try:
            scene.render.engine = eng
            break
        except TypeError:
            pass
    if scene.render.engine == "CYCLES":
        scene.cycles.samples = 24
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 840
    scene.render.filepath = os.path.join(QA_DIR, "qa_weapons.png")
    bpy.ops.render.render(write_still=True)
    print("QA_WEAPONS_RENDERED", scene.render.filepath)


if __name__ == "__main__":
    build_ak47()
    build_m4a1s()
    build_awp()
    build_deagle()
    build_usps()
    build_glock18()
    build_mp9()
    build_mac10()
    build_nova()
    build_karambit()
    build_grenades_and_c4()
    build_fps_arms("ct")
    build_fps_arms("t")
    render_qa_weapons()
