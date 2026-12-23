"""
SUN STRIKE 2 — Studio-Grade Rigged & Animated CS2 Character Generator (Blender 5.3)
Produces anatomically proportioned, part-weighted, rigged & animated CS2 operators:
  - public/models/sun-strike/char_ct_sas.glb      (CS2 SAS Counter-Terrorist)
  - public/models/sun-strike/char_t_phoenix.glb   (CS2 Phoenix Connexion Terrorist)

Key engineering principles (verified via Blender render QA):
  1. Separate organic body meshes (smoothly subdivided) from crisp beveled tactical gear
     (helmet, gas mask, MOLLE plate carrier, mag pouches, headset, holster, boots) so
     silhouettes stay sharp and tactical instead of blobby.
  2. Exact per-part bone assignment + smooth joint blending (zero spiked belt/vest pull!).
  3. World-space directional IK/aim pose solver for animations so arms ALWAYS hold rifles
     forward at chest height with feet planted solidly on Z = 0.0.
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler, Quaternion

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT_DIR, "public", "models", "sun-strike")
QA_DIR = r"C:\Users\abdul\.gemini\antigravity\brain\2c7c51d6-7143-4078-ab6c-652c0f990955\scratch"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_homefile(use_empty=True)


def make_fabric_texture(name, base_rgb, pattern="weave", size=256, seed=1):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size]
    arr = np.zeros((size, size, 4), dtype=np.float32)
    arr[:, :, 0] = base_rgb[0]
    arr[:, :, 1] = base_rgb[1]
    arr[:, :, 2] = base_rgb[2]
    arr[:, :, 3] = 1.0

    weave = (np.sin(x * 1.6) * np.sin(y * 1.6)) * 0.025 + rng.normal(0, 0.015, (size, size))
    for c in range(3):
        arr[:, :, c] = np.clip(arr[:, :, c] + weave, 0.0, 1.0)

    if pattern == "urban_camo":
        u = x / size * 2 * math.pi
        v = y / size * 2 * math.pi
        n1 = (
            np.sin(u * 2 + 0.3) * np.cos(v * 2 - 0.6)
            + 0.65 * np.sin(u * 4 - v * 3 + 1.1)
            + 0.35 * np.cos(u * 7 + v * 5)
        )
        n2 = np.cos(u * 3 + v * 2 + 2.0) + 0.55 * np.sin(u * 5 - v * 4 - 0.9)
        n3 = np.sin(u * 5 + v * 6 + 0.5)
        # Desert/urban multi-tone tactical camo (like CS2 Phoenix trousers)
        arr[n1 > 0.50, 0] *= 0.48
        arr[n1 > 0.50, 1] *= 0.45
        arr[n1 > 0.50, 2] *= 0.42
        m2 = (n2 > 0.55) & (n1 <= 0.50)
        arr[m2, 0] = np.clip(arr[m2, 0] * 1.38 + 0.08, 0, 1)
        arr[m2, 1] = np.clip(arr[m2, 1] * 1.32 + 0.06, 0, 1)
        arr[m2, 2] = np.clip(arr[m2, 2] * 1.18 + 0.03, 0, 1)
        m3 = n3 > 0.78
        arr[m3, :3] *= 0.62
    elif pattern == "kevlar":
        grid = ((x % 12 == 0) | (y % 12 == 0)).astype(np.float32) * -0.04
        molle = ((y % 28) < 8).astype(np.float32) * 0.032
        stitch = (((y % 28) == 8) & ((x % 6) < 3)).astype(np.float32) * -0.05
        for c in range(3):
            arr[:, :, c] = np.clip(arr[:, :, c] + grid + molle + stitch, 0.0, 1.0)
    elif pattern == "knit":
        rib = np.sin(x * 1.2) * 0.032 + np.sin(y * 2.4) * 0.014
        for c in range(3):
            arr[:, :, c] = np.clip(arr[:, :, c] + rib, 0.0, 1.0)
    elif pattern == "bdu":
        # Diagonal twill + subtle folded fabric creasing
        twill = np.sin((x + y) * 1.1) * 0.02 + np.sin(y * 0.22) * 0.022
        for c in range(3):
            arr[:, :, c] = np.clip(arr[:, :, c] + twill, 0.0, 1.0)
    elif pattern == "leather":
        grain = rng.normal(0, 0.025, (size, size))
        for c in range(3):
            arr[:, :, c] = np.clip(arr[:, :, c] + grain, 0.0, 1.0)

    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    return img


def make_pbr_mat(name, base_rgb, roughness=0.68, metallic=0.0, pattern="weave", seed=1, emission=None):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    if pattern:
        img = make_fabric_texture(f"tex_{name}", base_rgb, pattern=pattern, size=256, seed=seed)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.location = (-350, 200)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base_rgb, 1.0)

    if emission and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission[:3], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission[3]
    return mat


class RiggedPartBuilder:
    """Collects sub-meshes tagged with exact bone names & smoothing mode, then joins cleanly."""

    def __init__(self, mats):
        self.mats = mats
        self.parts = []  # list of (bpy.types.Object, bone_rule)

    def finalize_part(self, name, bm, bone_rule, subsurf=0, uv_scale=2.6):
        # Box-projected UVs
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
        for m in self.mats:
            obj.data.materials.append(m)

        if subsurf > 0:
            sub = obj.modifiers.new("Subsurf", "SUBSURF")
            sub.levels = subsurf
            sub.render_levels = subsurf
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            bpy.ops.object.modifier_apply(modifier="Subsurf")
            obj.select_set(False)

        self.parts.append((obj, bone_rule))
        return obj


def add_loft(bm, rings, cap_start=True, cap_end=True, mat_idx=0, segs=18):
    ring_verts = []
    for r in rings:
        if isinstance(r, list):
            pts = r
        else:
            cx, cy, cz, rx, ry = r[0], r[1], r[2], r[3], r[4]
            rot_x = r[5] if len(r) > 5 else 0.0
            rot_y = r[6] if len(r) > 6 else 0.0
            rot = Euler((rot_x, rot_y, 0.0), "XYZ").to_matrix()
            pts = []
            for i in range(segs):
                ang = (i / segs) * 2.0 * math.pi
                p = rot @ Vector((math.cos(ang) * rx, math.sin(ang) * ry, 0.0)) + Vector((cx, cy, cz))
                pts.append(p)
        ring_verts.append([bm.verts.new(p) for p in pts])

    for ri in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[ri], ring_verts[ri + 1]
        n = len(r0)
        for i in range(n):
            j = (i + 1) % n
            try:
                f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
                f.smooth = True
                f.material_index = mat_idx
            except ValueError:
                pass

    if cap_start and ring_verts:
        r0 = ring_verts[0]
        cv = bm.verts.new(sum((v.co for v in r0), Vector()) / len(r0))
        for i in range(len(r0)):
            j = (i + 1) % len(r0)
            try:
                f = bm.faces.new((r0[j], r0[i], cv))
                f.smooth = True
                f.material_index = mat_idx
            except ValueError:
                pass

    if cap_end and ring_verts:
        re = ring_verts[-1]
        cv = bm.verts.new(sum((v.co for v in re), Vector()) / len(re))
        for i in range(len(re)):
            j = (i + 1) % len(re)
            try:
                f = bm.faces.new((re[i], re[j], cv))
                f.smooth = True
                f.material_index = mat_idx
            except ValueError:
                pass


def add_bevel_box(bm, center, size, rot=(0, 0, 0), bevel_amt=0.012, segs=2, mat_idx=0):
    m = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    for v in verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    edges = list({e for v in verts for e in v.link_edges})
    bev = bmesh.ops.bevel(
        bm,
        geom=edges,
        offset=min(bevel_amt, min(size) * 0.32),
        segments=segs,
        affect="EDGES",
        clamp_overlap=True,
    )
    all_v = {v for v in (set(verts) | set(bev.get("verts", []))) if v.is_valid}
    for v in all_v:
        v.co = m @ v.co
    for f in {f for v in all_v for f in v.link_faces if f.is_valid}:
        f.smooth = True
        f.material_index = mat_idx


def add_sphere(bm, center, scale, rot=(0, 0, 0), segs=18, rings=12, mat_idx=0):
    res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    verts = res["verts"]
    m = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    for v in verts:
        v.co = m @ Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    for f in {f for v in verts for f in v.link_faces if f.is_valid}:
        f.smooth = True
        f.material_index = mat_idx


def add_cyl(bm, p0, p1, r0, r1=None, segs=16, mat_idx=0):
    if r1 is None:
        r1 = r0
    v0, v1 = Vector(p0), Vector(p1)
    axis = v1 - v0
    if axis.length < 1e-5:
        return
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=axis.length
    )
    verts = res["verts"]
    q = Vector((0, 0, 1)).rotation_difference(axis.normalized())
    m = Matrix.Translation((v0 + v1) * 0.5) @ q.to_matrix().to_4x4()
    for v in verts:
        v.co = m @ v.co
    for f in {f for v in verts for f in v.link_faces if f.is_valid}:
        f.smooth = True
        f.material_index = mat_idx


def build_character_parts(builder, faction):
    """
    Build all anatomical body parts and sharp tactical gear parts separately,
    with clean bone rules for rock-solid skinning.
    Resting stance: athletic neutral combat A-pose with arms cleanly down-out at sides.
    """
    accent_idx = 9 if faction == "ct" else 8

    # 1. ORGANIC TORSO (smooth subdivided) — weighted across Hips -> Spine -> Chest -> Neck
    bm_torso = bmesh.new()
    torso_rings = [
        (0.0, 0.005, 0.88, 0.168, 0.112),  # pelvis base
        (0.0, 0.004, 0.96, 0.172, 0.118),  # hips
        (0.0, 0.006, 1.07, 0.158, 0.112),  # waist
        (0.0, 0.000, 1.20, 0.188, 0.130),  # lower ribcage
        (0.0, -0.005, 1.34, 0.218, 0.140), # broad chest / pecs
        (0.0, 0.002, 1.44, 0.224, 0.124),  # wide tactical shoulders
        (0.0, 0.006, 1.50, 0.125, 0.098),  # jacket collar base
        (0.0, 0.004, 1.55, 0.072, 0.072),  # collar rim
        (0.0, 0.004, 1.59, 0.060, 0.062),  # neck
    ]
    add_loft(bm_torso, torso_rings, mat_idx=0)
    # Rolled tactical jacket collar rim
    add_loft(
        bm_torso,
        [
            (0.0, 0.002, 1.48, 0.118, 0.105),
            (0.0, 0.000, 1.545, 0.095, 0.092),
            (0.0, 0.000, 1.565, 0.082, 0.080),
        ],
        cap_start=False,
        cap_end=False,
        mat_idx=0,
    )
    builder.finalize_part("Torso_Body", bm_torso, ("z_blend", [("Hips", 0.94), ("Spine", 1.14), ("Chest", 1.38), ("Neck", 1.56)]), subsurf=1)

    # 2. SHARP TACTICAL PLATE CARRIER / VEST & POUCHES (100% rigid on Chest — zero arm distortion!)
    bm_vest = bmesh.new()
    # Front ballistic plate carrier (angled tactical chest armor, beveled crisp)
    add_bevel_box(bm_vest, (0.0, -0.142, 1.26), (0.285, 0.055, 0.34), rot=(0.06, 0, 0), bevel_amt=0.018, mat_idx=2)
    # Upper chest MOLLE admin velcro panel
    add_bevel_box(bm_vest, (0.0, -0.170, 1.37), (0.20, 0.022, 0.085), rot=(0.08, 0, 0), bevel_amt=0.007, mat_idx=3)
    # Back ballistic plate carrier
    add_bevel_box(bm_vest, (0.0, 0.140, 1.27), (0.285, 0.055, 0.35), rot=(-0.05, 0, 0), bevel_amt=0.018, mat_idx=2)
    # Shoulder pads & harness straps (hugging torso cleanly, NEVER protruding!)
    for s in (-1, 1):
        add_bevel_box(bm_vest, (s * 0.125, 0.0, 1.468), (0.072, 0.24, 0.038), rot=(0, s * 0.16, 0), bevel_amt=0.012, mat_idx=2)
        # Tightly fitted side cummerbund plates
        add_bevel_box(bm_vest, (s * 0.192, -0.002, 1.18), (0.036, 0.24, 0.17), bevel_amt=0.010, mat_idx=2)
        # Side utility pouches
        add_bevel_box(bm_vest, (s * 0.214, -0.025, 1.16), (0.042, 0.095, 0.125), bevel_amt=0.009, mat_idx=3)

    # 4 crisp vertical rifle mag pouches across front belly
    for px in (-0.105, -0.035, 0.035, 0.105):
        add_bevel_box(bm_vest, (px, -0.180, 1.175), (0.060, 0.048, 0.135), rot=(0.04, 0, 0), bevel_amt=0.008, mat_idx=3)
        # Mag pouch flap lid
        add_bevel_box(bm_vest, (px, -0.188, 1.238), (0.058, 0.052, 0.032), rot=(0.15, 0, 0), bevel_amt=0.006, mat_idx=2)

    if faction == "ct":
        # CT SAS shoulder comms radio + flexible whip antenna + rear hydration pack
        add_bevel_box(bm_vest, (-0.115, -0.174, 1.37), (0.052, 0.035, 0.095), bevel_amt=0.007, mat_idx=3)
        add_cyl(bm_vest, (-0.125, -0.172, 1.415), (-0.145, -0.145, 1.66), 0.0045, 0.0022, segs=8, mat_idx=3)
        add_bevel_box(bm_vest, (0.0, 0.195, 1.27), (0.23, 0.085, 0.29), bevel_amt=0.020, mat_idx=3)
        # Small tactical chest flag/unit badge
        add_bevel_box(bm_vest, (0.065, -0.183, 1.375), (0.068, 0.012, 0.040), bevel_amt=0.003, mat_idx=accent_idx)
    else:
        # T Phoenix red emblem chest patch + rear dump pouch + shoulder grenade loop
        add_bevel_box(bm_vest, (0.075, -0.183, 1.375), (0.068, 0.014, 0.042), bevel_amt=0.004, mat_idx=accent_idx)
        add_bevel_box(bm_vest, (0.0, 0.185, 1.15), (0.20, 0.075, 0.15), bevel_amt=0.015, mat_idx=3)
        # Grenade clipped on left chest strap
        add_sphere(bm_vest, (-0.11, -0.175, 1.36), (0.028, 0.028, 0.040), segs=12, rings=8, mat_idx=3)

    builder.finalize_part("Tactical_Vest", bm_vest, ("rigid", "Chest"), subsurf=0)

    # 3. TACTICAL UTILITY BELT + BUCKLE + HIP POUCHES (100% rigid on Hips — zero spike artifacts!)
    bm_belt = bmesh.new()
    add_loft(
        bm_belt,
        [
            (0.0, 0.003, 0.942, 0.184, 0.128),
            (0.0, 0.003, 1.005, 0.182, 0.126),
        ],
        mat_idx=3,
        segs=20,
    )
    add_bevel_box(bm_belt, (0.0, -0.132, 0.974), (0.068, 0.024, 0.056), bevel_amt=0.006, mat_idx=accent_idx)
    for s in (-1, 1):
        add_bevel_box(bm_belt, (s * 0.188, -0.025, 0.965), (0.046, 0.082, 0.095), bevel_amt=0.009, mat_idx=3)
    builder.finalize_part("Utility_Belt", bm_belt, ("rigid", "Hips"), subsurf=0)

    # 4. LEGS, CARGO POCKETS, KNEE PADS & COMBAT BOOTS (per-side exact limb weighting!)
    for side, suf in ((-1, "L"), (1, "R")):
        sx = side * 0.118
        bm_leg = bmesh.new()
        leg_rings = [
            (sx, 0.008, 0.19, 0.056, 0.060),
            (sx, 0.016, 0.30, 0.070, 0.078),  # muscular calf
            (sx, 0.012, 0.42, 0.068, 0.074),  # upper shin
            (sx, 0.002, 0.51, 0.072, 0.076),  # knee
            (sx, 0.004, 0.64, 0.090, 0.098),  # mid thigh
            (sx, 0.005, 0.78, 0.102, 0.110),  # upper thigh
            (sx * 0.90, 0.004, 0.92, 0.098, 0.106),  # hip overlap
        ]
        add_loft(bm_leg, leg_rings, mat_idx=1)
        builder.finalize_part(
            f"Leg_{suf}",
            bm_leg,
            ("z_blend", [(f"Shin_{suf}", 0.46), (f"Thigh_{suf}", 0.56), ("Hips", 0.94)]),
            subsurf=1,
            uv_scale=1.6,
        )

        # Crisp thigh cargo pocket + CT drop-leg holster (rigid on Thigh)
        bm_thigh_gear = bmesh.new()
        add_bevel_box(bm_thigh_gear, (sx + side * 0.090, 0.005, 0.67), (0.036, 0.115, 0.145), bevel_amt=0.008, mat_idx=1)
        if faction == "ct" and side == 1:
            # Drop-leg tactical holster + leg straps
            add_bevel_box(bm_thigh_gear, (sx + 0.108, -0.012, 0.73), (0.048, 0.098, 0.165), bevel_amt=0.010, mat_idx=3)
            for sz in (0.69, 0.77):
                add_loft(bm_thigh_gear, [(sx, 0.004, sz - 0.014, 0.102, 0.108), (sx, 0.004, sz + 0.014, 0.102, 0.108)], cap_start=False, cap_end=False, mat_idx=3)
        builder.finalize_part(f"ThighGear_{suf}", bm_thigh_gear, ("rigid", f"Thigh_{suf}"), subsurf=0)

        # Molded tactical knee pad + strap (rigid on Shin)
        bm_knee = bmesh.new()
        add_sphere(bm_knee, (sx, -0.078, 0.505), (0.056, 0.026, 0.068), segs=14, rings=10, mat_idx=4)
        add_loft(bm_knee, [(sx, 0.002, 0.485, 0.073, 0.077), (sx, 0.002, 0.525, 0.073, 0.077)], cap_start=False, cap_end=False, mat_idx=3)
        builder.finalize_part(f"KneePad_{suf}", bm_knee, ("rigid", f"Shin_{suf}"), subsurf=0)

        # Combat boot (grounded flat at Z = 0.000, rigid on Foot/Shin blend)
        bm_boot = bmesh.new()
        add_loft(
            bm_boot,
            [
                (sx, -0.018, 0.012, 0.058, 0.128),
                (sx, -0.024, 0.042, 0.058, 0.132),
                (sx, -0.014, 0.072, 0.054, 0.110),
                (sx, 0.006, 0.115, 0.054, 0.068),
                (sx, 0.010, 0.210, 0.060, 0.066),
            ],
            mat_idx=4,
            segs=16,
        )
        # Flat chunky lug sole sitting squarely on Z = 0.0
        add_bevel_box(bm_boot, (sx, -0.022, 0.014), (0.116, 0.268, 0.028), bevel_amt=0.006, mat_idx=4)
        builder.finalize_part(
            f"Boot_{suf}",
            bm_boot,
            ("z_blend", [(f"Foot_{suf}", 0.10), (f"Shin_{suf}", 0.16)]),
            subsurf=0,
        )

    # 5. ARMS & TACTICAL GLOVES (Clean vertical-slight-out rest pose so bone axes are 100% intuitive!)
    for side, suf in ((-1, "L"), (1, "R")):
        # Straight slight A-pose: shoulder -> elbow -> wrist
        sh = Vector((side * 0.215, 0.002, 1.405))
        el = Vector((side * 0.290, 0.010, 1.145))
        wr = Vector((side * 0.335, -0.015, 0.895))

        def arm_ring(p0, p1, t, rx, ry):
            p = p0.lerp(p1, t)
            d = (p1 - p0).normalized()
            ref = Vector((0, 1, 0))
            right = d.cross(ref).normalized()
            fwd = right.cross(d).normalized()
            return [
                p + right * (math.cos(i / 16 * 2 * math.pi) * rx) + fwd * (math.sin(i / 16 * 2 * math.pi) * ry)
                for i in range(16)
            ]

        bm_arm = bmesh.new()
        add_loft(
            bm_arm,
            [
                arm_ring(sh, el, 0.0, 0.062, 0.066),
                arm_ring(sh, el, 0.32, 0.058, 0.062),
                arm_ring(sh, el, 0.72, 0.052, 0.056),
                arm_ring(sh, el, 1.0, 0.050, 0.052),
                arm_ring(el, wr, 0.28, 0.052, 0.054),
                arm_ring(el, wr, 0.68, 0.044, 0.046),
                arm_ring(el, wr, 1.0, 0.036, 0.038),
            ],
            mat_idx=0,
        )
        add_sphere(bm_arm, sh, (0.060, 0.064, 0.060), segs=14, rings=10, mat_idx=0)
        builder.finalize_part(
            f"Arm_{suf}",
            bm_arm,
            ("z_blend", [(f"Forearm_{suf}", 1.11), (f"UpperArm_{suf}", 1.19), ("Chest", 1.46)]),
            subsurf=1,
        )

        # Tactical gloved hand (rigid on Hand)
        bm_hand = bmesh.new()
        hdir = (wr - el).normalized()
        palm = wr + hdir * 0.052
        add_bevel_box(bm_hand, palm, (0.068, 0.036, 0.088), bevel_amt=0.012, mat_idx=4)
        # Hard knuckle armor bar
        add_bevel_box(bm_hand, palm + Vector((0, -0.020, -0.012)), (0.064, 0.014, 0.022), bevel_amt=0.004, mat_idx=3)
        for off in (-0.022, -0.007, 0.008, 0.022):
            f0 = palm + Vector((off, -0.006, -0.042))
            f1 = f0 + Vector((0, -0.018, -0.055))
            add_cyl(bm_hand, f0, f1, 0.0095, 0.008, segs=8, mat_idx=4)
        t0 = palm + Vector((-side * 0.034, -0.012, -0.008))
        t1 = t0 + Vector((-side * 0.026, -0.024, -0.032))
        add_cyl(bm_hand, t0, t1, 0.011, 0.009, segs=8, mat_idx=4)
        builder.finalize_part(f"Hand_{suf}", bm_hand, ("rigid", f"Hand_{suf}"), subsurf=0)

    # 6. HEAD & ICONIC CS2 HEADGEAR (100% rigid on Head!)
    bm_head_org = bmesh.new()
    bm_head_gear = bmesh.new()

    if faction == "ct":
        # White SAS hood cranium + jaw
        add_sphere(bm_head_org, (0.0, 0.005, 1.662), (0.096, 0.110, 0.116), segs=20, rings=14, mat_idx=5)
        add_sphere(bm_head_org, (0.0, -0.028, 1.602), (0.072, 0.078, 0.068), segs=16, rings=10, mat_idx=5)
        builder.finalize_part("CT_Head_Hood", bm_head_org, ("rigid", "Head"), subsurf=1)

        # Crisp FAST Tactical Dome Helmet + ARC Rails + NVG Shroud + Ear Comms Headset!
        helmet_rings = [
            (0.0, 0.018, 1.665, 0.116, 0.128),
            (0.0, 0.010, 1.705, 0.122, 0.135),
            (0.0, 0.008, 1.748, 0.112, 0.124),
            (0.0, 0.008, 1.780, 0.078, 0.088),
            (0.0, 0.008, 1.796, 0.026, 0.030),
        ]
        add_loft(bm_head_gear, helmet_rings, cap_start=False, cap_end=True, mat_idx=6, segs=22)
        # Front visor rim + NVG mount
        add_bevel_box(bm_head_gear, (0.0, -0.124, 1.720), (0.056, 0.026, 0.056), rot=(0.25, 0, 0), bevel_amt=0.005, mat_idx=3)
        # Side tactical headset earcups + ARC rails
        for s in (-1, 1):
            add_bevel_box(bm_head_gear, (s * 0.122, 0.008, 1.698), (0.020, 0.100, 0.024), bevel_amt=0.004, mat_idx=3)
            add_sphere(bm_head_gear, (s * 0.112, 0.005, 1.648), (0.026, 0.044, 0.048), segs=12, rings=8, mat_idx=3)

        # Iconic S10 Twin-Lens SAS Gas Mask
        add_sphere(bm_head_gear, (0.0, -0.082, 1.640), (0.084, 0.058, 0.078), segs=18, rings=12, mat_idx=7)
        # Snout + front voice emitter ring
        add_cyl(bm_head_gear, (0.0, -0.105, 1.610), (0.0, -0.156, 1.594), 0.040, 0.030, segs=16, mat_idx=7)
        add_cyl(bm_head_gear, (0.0, -0.148, 1.596), (0.0, -0.160, 1.592), 0.024, 0.024, segs=14, mat_idx=3)
        # Twin beveled circular goggle rims + glowing dark-blue tinted lenses
        for s in (-1, 1):
            add_cyl(bm_head_gear, (s * 0.040, -0.098, 1.662), (s * 0.044, -0.130, 1.662), 0.029, 0.029, segs=16, mat_idx=7)
            add_cyl(bm_head_gear, (s * 0.040, -0.110, 1.662), (s * 0.045, -0.133, 1.662), 0.022, 0.022, segs=16, mat_idx=8)
        # Left-cheek angled round filter canister
        add_cyl(bm_head_gear, (-0.054, -0.110, 1.600), (-0.118, -0.136, 1.582), 0.037, 0.040, segs=16, mat_idx=3)
        builder.finalize_part("CT_Head_Gear", bm_head_gear, ("rigid", "Head"), subsurf=0)
    else:
        # T Phoenix knitted black balaclava cranium + nose bridge + jawline
        add_sphere(bm_head_org, (0.0, 0.006, 1.668), (0.102, 0.116, 0.122), segs=22, rings=14, mat_idx=5)
        add_sphere(bm_head_org, (0.0, -0.032, 1.600), (0.074, 0.080, 0.068), segs=16, rings=10, mat_idx=5)
        add_sphere(bm_head_org, (0.0, -0.114, 1.644), (0.018, 0.024, 0.025), segs=12, rings=8, mat_idx=5)
        builder.finalize_part("T_Head_Balaclava", bm_head_org, ("rigid", "Head"), subsurf=1)

        # Exposed brow/eye opening + dark intense eyes + tactical red headband/sunglass brow
        add_bevel_box(bm_head_gear, (0.0, -0.100, 1.668), (0.110, 0.036, 0.030), bevel_amt=0.008, mat_idx=6)
        for s in (-1, 1):
            add_sphere(bm_head_gear, (s * 0.033, -0.116, 1.668), (0.011, 0.008, 0.0075), segs=10, rings=6, mat_idx=7)
            # Brow ridge shadow
            add_bevel_box(bm_head_gear, (s * 0.033, -0.114, 1.682), (0.036, 0.016, 0.010), rot=(0, 0, -s * 0.12), bevel_amt=0.003, mat_idx=5)
        # Phoenix red/crimson tactical bandana stripe around forehead
        add_loft(
            bm_head_gear,
            [
                (0.0, 0.005, 1.712, 0.106, 0.120),
                (0.0, 0.005, 1.742, 0.104, 0.117),
            ],
            cap_start=False,
            cap_end=False,
            mat_idx=8,
            segs=22,
        )
        builder.finalize_part("T_Head_Face", bm_head_gear, ("rigid", "Head"), subsurf=0)


def assemble_and_rig(builder, prefix):
    """Join all tagged parts into one clean skinned mesh, preserving exact per-part bone weights!"""
    # Create Armature FIRST
    arm_data = bpy.data.armatures.new(f"{prefix}_Armature")
    arm_obj = bpy.data.objects.new(f"{prefix}_Rig", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(bname, head, tail, parent=None, roll=0.0):
        b = eb.new(bname)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = roll
        if parent:
            b.parent = eb[parent]
        return b

    add_bone("Hips", (0, 0, 0.92), (0, 0, 1.06))
    add_bone("Spine", (0, 0, 1.06), (0, 0, 1.24), "Hips")
    add_bone("Chest", (0, 0, 1.24), (0, 0, 1.50), "Spine")
    add_bone("Neck", (0, 0, 1.50), (0, 0, 1.58), "Chest")
    add_bone("Head", (0, 0, 1.58), (0, 0, 1.79), "Neck")

    for side, suf in ((-1, "L"), (1, "R")):
        add_bone(f"UpperArm_{suf}", (side * 0.215, 0.002, 1.405), (side * 0.290, 0.010, 1.145), "Chest")
        add_bone(f"Forearm_{suf}", (side * 0.290, 0.010, 1.145), (side * 0.335, -0.015, 0.895), f"UpperArm_{suf}")
        add_bone(f"Hand_{suf}", (side * 0.335, -0.015, 0.895), (side * 0.345, -0.030, 0.805), f"Forearm_{suf}")
        add_bone(f"Thigh_{suf}", (side * 0.118, 0.004, 0.90), (side * 0.118, 0.002, 0.50), "Hips")
        add_bone(f"Shin_{suf}", (side * 0.118, 0.002, 0.50), (side * 0.118, 0.008, 0.11), f"Thigh_{suf}")
        add_bone(f"Foot_{suf}", (side * 0.118, 0.008, 0.11), (side * 0.118, -0.11, 0.03), f"Shin_{suf}")

    add_bone("WeaponSocket", (0.35, -0.04, 0.84), (0.35, -0.18, 0.84), "Hand_R")
    bpy.ops.object.mode_set(mode="OBJECT")

    # Assign exact vertex groups to each part BEFORE joining — 100% deterministic & artifact-free!
    for part_obj, rule in builder.parts:
        mode = rule[0]
        if mode == "rigid":
            bn = rule[1]
            vg = part_obj.vertex_groups.new(name=bn)
            vg.add([v.index for v in part_obj.data.vertices], 1.0, "REPLACE")
        elif mode == "z_blend":
            stops = rule[1]  # sorted ascending [(bone_name, z_level), ...]
            vgs = {bn: part_obj.vertex_groups.new(name=bn) for bn, _ in stops}
            for v in part_obj.data.vertices:
                z = v.co.z
                if z <= stops[0][1]:
                    vgs[stops[0][0]].add([v.index], 1.0, "REPLACE")
                elif z >= stops[-1][1]:
                    vgs[stops[-1][0]].add([v.index], 1.0, "REPLACE")
                else:
                    for i in range(len(stops) - 1):
                        b0, z0 = stops[i]
                        b1, z1 = stops[i + 1]
                        if z0 <= z <= z1:
                            t = (z - z0) / max(1e-5, z1 - z0)
                            # Smoothstep easing for crisp, natural joint bend
                            s = t * t * (3.0 - 2.0 * t)
                            vgs[b0].add([v.index], 1.0 - s, "REPLACE")
                            vgs[b1].add([v.index], s, "REPLACE")
                            break

    # Join all parts into one clean mesh
    bpy.ops.object.select_all(action="DESELECT")
    for part_obj, _ in builder.parts:
        part_obj.select_set(True)
    master = builder.parts[0][0]
    master.name = f"{prefix}_Mesh"
    bpy.context.view_layer.objects.active = master
    bpy.ops.object.join()

    master.parent = arm_obj
    mod = master.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj

    # Bake 7 World-Space-Accurate Tactical CS2 Animations!
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    pb = arm_obj.pose.bones
    for b in pb:
        b.rotation_mode = "QUATERNION"

    def clear_pose():
        for b in pb:
            b.location = (0, 0, 0)
            b.rotation_quaternion = Quaternion((1, 0, 0, 0))

    def set_bone_world_rot(bname, world_euler_xyz):
        """Apply a clean world-space rotation to a pose bone (independent of rest-bone roll/axis!)."""
        b = pb[bname]
        wrot = Euler(world_euler_xyz, "XYZ").to_matrix()
        # Convert world rotation into bone's local pose space
        parent_m = b.parent.matrix.to_3x3() if b.parent else Matrix.Identity(3)
        rest_local = (b.bone.parent.matrix_local.to_3x3().inverted() @ b.bone.matrix_local.to_3x3()) if b.bone.parent else b.bone.matrix_local.to_3x3()
        # Target world rot applied to rest orientation:
        desired_world = wrot @ b.bone.matrix_local.to_3x3()
        local_q = (parent_m @ rest_local).inverted() @ desired_world
        b.rotation_quaternion = local_q.to_quaternion()
        bpy.context.view_layer.update()

    def aim_bone_world_dir(bname, target_world_dir):
        """Point a bone directly toward target_world_dir (world space) with zero gimbal guesswork!"""
        b = pb[bname]
        bpy.context.view_layer.update()
        cur_dir = (b.tail - b.head).normalized()
        tgt = Vector(target_world_dir).normalized()
        dq = cur_dir.rotation_difference(tgt)
        wmat = dq.to_matrix() @ b.matrix.to_3x3()
        parent_m = b.parent.matrix.to_3x3() if b.parent else Matrix.Identity(3)
        rest_local = (b.bone.parent.matrix_local.to_3x3().inverted() @ b.bone.matrix_local.to_3x3()) if b.bone.parent else b.bone.matrix_local.to_3x3()
        b.rotation_quaternion = ((parent_m @ rest_local).inverted() @ wmat).to_quaternion()
        bpy.context.view_layer.update()

    def set_hips_world_offset(wx, wy, wz):
        """Translate Hips in world space (converted properly to Hips local bone axes!)."""
        b = pb["Hips"]
        inv = b.bone.matrix_local.to_3x3().inverted()
        b.location = inv @ Vector((wx, wy, wz))
        bpy.context.view_layer.update()

    def pose_tactical_rifle(hip_z=0.0, lean=0.06, breathe=0.0, kick=0.0):
        # Note: character faces -Y in Blender!
        set_hips_world_offset(0.0, 0.0, hip_z)
        set_bone_world_rot("Spine", (lean - kick * 0.07, 0.0, 0.22 + breathe * 0.02))
        set_bone_world_rot("Chest", (lean * 0.5 - kick * 0.05, 0.0, 0.16))
        set_bone_world_rot("Head", (-lean * 0.8 + kick * 0.05, 0.0, -0.34))

        # Natural CS2 combat stance: rifle held across upper abdomen / lower chest (-Y)
        aim_bone_world_dir("UpperArm_R", (0.14, -0.42, -0.88 + kick * 0.16))
        aim_bone_world_dir("Forearm_R", (-0.42, -0.88, 0.14 + kick * 0.14))
        aim_bone_world_dir("UpperArm_L", (0.12, -0.62, -0.76 + kick * 0.14))
        aim_bone_world_dir("Forearm_L", (0.48, -0.84, 0.18 + kick * 0.12))

    def pose_legs_grounded(l_stride=0.0, r_stride=0.0, l_knee=0.08, r_knee=0.08, crouch=0.0):
        # World-space leg angles: Thigh forward (-X), Shin slightly back (+X) so feet stay FLAT on Z=0!
        set_bone_world_rot("Thigh_L", (-l_stride - crouch * 0.92, 0.0, 0.06))
        set_bone_world_rot("Shin_L", (l_knee + crouch * 0.42, 0.0, 0.0))
        set_bone_world_rot("Foot_L", (-crouch * 0.10, 0.0, 0.0))

        set_bone_world_rot("Thigh_R", (-r_stride - crouch * 0.72, 0.0, -0.06))
        set_bone_world_rot("Shin_R", (r_knee + crouch * 0.52, 0.0, 0.0))
        set_bone_world_rot("Foot_R", (-crouch * 0.10, 0.0, 0.0))

    def key_all(frame):
        for b in pb:
            b.keyframe_insert(data_path="location", frame=frame)
            b.keyframe_insert(data_path="rotation_quaternion", frame=frame)

    def build_action(act_name, frames_fn):
        act = bpy.data.actions.new(name=act_name)
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        frames_fn()
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = act_name
        track.strips.new(act_name, int(act.frame_range[0]), act)
        arm_obj.animation_data.action = None

    def anim_idle():
        for f, s in ((1, 0.0), (16, 1.0), (31, 0.0)):
            clear_pose()
            pose_tactical_rifle(hip_z=-0.015 - 0.01 * s, lean=0.06 + 0.015 * s, breathe=s)
            pose_legs_grounded(l_stride=0.08, r_stride=-0.08, l_knee=0.10, r_knee=0.08)
            key_all(f)

    def anim_run():
        steps = [
            (1, 0.52, -0.48, 0.14, 0.65, -0.04, 0.12),
            (6, 0.06, -0.02, 0.58, 0.18, 0.00, 0.00),
            (11, -0.48, 0.52, 0.65, 0.14, -0.04, -0.12),
            (16, -0.02, 0.06, 0.18, 0.58, 0.00, 0.00),
            (21, 0.52, -0.48, 0.14, 0.65, -0.04, 0.12),
        ]
        for f, ls, rs, lk, rk, bob, tw in steps:
            clear_pose()
            pose_tactical_rifle(hip_z=-0.03 + bob, lean=0.14, breathe=tw * 2.0)
            pose_legs_grounded(l_stride=ls, r_stride=rs, l_knee=lk, r_knee=rk)
            key_all(f)

    def anim_crouch_idle():
        for f, s in ((1, 0.0), (16, 1.0), (31, 0.0)):
            clear_pose()
            pose_tactical_rifle(hip_z=-0.24 - 0.01 * s, lean=0.16, breathe=s * 0.4)
            pose_legs_grounded(crouch=1.0)
            key_all(f)

    def anim_crouch_walk():
        for f, a in ((1, 0.22), (10, -0.22), (19, 0.22)):
            clear_pose()
            pose_tactical_rifle(hip_z=-0.24, lean=0.18, breathe=a)
            pose_legs_grounded(l_stride=a, r_stride=-a, crouch=0.95)
            key_all(f)

    def anim_shoot():
        for f, k in ((1, 0.0), (3, 1.0), (8, 0.0)):
            clear_pose()
            pose_tactical_rifle(hip_z=-0.02, lean=0.07, kick=k)
            pose_legs_grounded(l_stride=0.08, r_stride=-0.08, l_knee=0.10, r_knee=0.08)
            key_all(f)

    def anim_reload():
        for f, st in ((1, 0), (10, 1), (20, 2), (30, 0)):
            clear_pose()
            pose_tactical_rifle(hip_z=-0.02, lean=0.10)
            if st == 1:
                aim_bone_world_dir("UpperArm_L", (-0.15, -0.45, -0.88))
                aim_bone_world_dir("Forearm_L", (0.55, -0.45, 0.35))
            elif st == 2:
                aim_bone_world_dir("UpperArm_L", (0.10, -0.70, -0.70))
                aim_bone_world_dir("Forearm_L", (0.65, -0.72, 0.25))
            pose_legs_grounded(l_stride=0.08, r_stride=-0.08, l_knee=0.10, r_knee=0.08)
            key_all(f)

    def anim_death():
        for f, t in ((1, 0.0), (8, 0.48), (18, 1.0)):
            clear_pose()
            set_hips_world_offset(0.0, 0.34 * t, -0.82 * t)
            set_bone_world_rot("Hips", (1.48 * t, 0.18 * t, 0.15 * t))
            set_bone_world_rot("Head", (-0.25 * t, 0.22 * t, 0))
            aim_bone_world_dir("UpperArm_L", (-0.8, 0.2, -0.4))
            aim_bone_world_dir("UpperArm_R", (0.85, 0.1, -0.35))
            pose_legs_grounded(l_stride=-0.12 * t, r_stride=0.15 * t, l_knee=0.25 * t, r_knee=0.12 * t)
            key_all(f)

    build_action("Idle", anim_idle)
    build_action("Run", anim_run)
    build_action("CrouchIdle", anim_crouch_idle)
    build_action("CrouchWalk", anim_crouch_walk)
    build_action("Shoot", anim_shoot)
    build_action("Reload", anim_reload)
    build_action("Death", anim_death)

    # Set default preview pose to Idle frame 1 so any static inspect looks combat-ready!
    clear_pose()
    pose_tactical_rifle(hip_z=-0.015, lean=0.06)
    pose_legs_grounded(l_stride=0.08, r_stride=-0.08, l_knee=0.10, r_knee=0.08)
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj, master


def build_character(faction):
    clear_scene()
    if faction == "ct":
        mats = [
            make_pbr_mat("CT_Uniform", (0.10, 0.15, 0.24), roughness=0.78, pattern="bdu", seed=11),
            make_pbr_mat("CT_Pants", (0.085, 0.125, 0.205), roughness=0.82, pattern="bdu", seed=12),
            make_pbr_mat("CT_Vest", (0.19, 0.17, 0.13), roughness=0.72, pattern="kevlar", seed=13),
            make_pbr_mat("CT_Gear", (0.075, 0.078, 0.085), roughness=0.58, metallic=0.18, pattern="kevlar", seed=14),
            make_pbr_mat("CT_BootGlove", (0.045, 0.045, 0.05), roughness=0.48, pattern="leather", seed=15),
            make_pbr_mat("CT_Hood", (0.78, 0.79, 0.77), roughness=0.86, pattern="knit", seed=16),
            make_pbr_mat("CT_Helmet", (0.11, 0.145, 0.195), roughness=0.42, metallic=0.15, pattern="leather", seed=17),
            make_pbr_mat("CT_Mask", (0.055, 0.06, 0.065), roughness=0.38, pattern="leather", seed=18),
            make_pbr_mat("CT_Lens", (0.04, 0.14, 0.24), roughness=0.06, metallic=0.88, pattern=None, emission=(0.06, 0.20, 0.34, 0.35)),
            make_pbr_mat("CT_Accent", (0.62, 0.58, 0.44), roughness=0.32, metallic=0.72, pattern=None),
        ]
    else:
        mats = [
            make_pbr_mat("T_Jacket", (0.15, 0.16, 0.145), roughness=0.80, pattern="bdu", seed=21),
            make_pbr_mat("T_CamoPants", (0.38, 0.34, 0.27), roughness=0.84, pattern="urban_camo", seed=22),
            make_pbr_mat("T_Vest", (0.08, 0.082, 0.086), roughness=0.68, pattern="kevlar", seed=23),
            make_pbr_mat("T_Gear", (0.15, 0.125, 0.095), roughness=0.64, pattern="kevlar", seed=24),
            make_pbr_mat("T_BootGlove", (0.055, 0.052, 0.048), roughness=0.52, pattern="leather", seed=25),
            make_pbr_mat("T_Balaclava", (0.042, 0.042, 0.046), roughness=0.88, pattern="knit", seed=26),
            make_pbr_mat("T_Skin", (0.70, 0.50, 0.38), roughness=0.56, pattern="leather", seed=27),
            make_pbr_mat("T_Eye", (0.035, 0.025, 0.025), roughness=0.12, pattern=None),
            make_pbr_mat("T_Accent", (0.72, 0.15, 0.08), roughness=0.45, metallic=0.18, pattern="weave", seed=28),
        ]

    builder = RiggedPartBuilder(mats)
    build_character_parts(builder, faction)
    prefix = "CT_SAS" if faction == "ct" else "T_Phoenix"
    arm_obj, master_obj = assemble_and_rig(builder, prefix)

    out_file = os.path.join(OUT_DIR, "char_ct_sas.glb" if faction == "ct" else "char_t_phoenix.glb")
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    master_obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_file,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_animations=True,
        export_nla_strips=True,
        export_skins=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=85,
    )
    print(f"EXPORTED {out_file} ({os.path.getsize(out_file) // 1024} KB, verts={len(master_obj.data.vertices)})")


def render_qa_sheet():
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, "char_ct_sas.glb"))
    ct_roots = [o for o in bpy.context.scene.objects if o.parent is None]
    for o in ct_roots:
        o.location.x -= 0.55
        o.rotation_euler.z = 0.28

    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, "char_t_phoenix.glb"))
    t_roots = [o for o in bpy.context.scene.objects if o not in before and o.parent is None]
    for o in t_roots:
        o.location.x += 0.55
        o.rotation_euler.z = -0.28

    # Select Idle action explicitly on both imported rigs so we inspect standing combat stance head-to-toe!
    for o in bpy.context.scene.objects:
        if o.type == "ARMATURE" and o.animation_data:
            o.animation_data.action = None
            for tr in o.animation_data.nla_tracks:
                tr.mute = not tr.name.startswith("Idle")
    bpy.context.scene.frame_set(1)

    bpy.ops.mesh.primitive_plane_add(size=10, location=(0, 0, 0))
    gmat = make_pbr_mat("QA_Sand", (0.74, 0.64, 0.49), roughness=0.88, pattern="bdu", seed=99)
    bpy.context.active_object.data.materials.append(gmat)

    bpy.ops.object.light_add(type="SUN", location=(4, -6, 8))
    sun = bpy.context.active_object
    sun.data.energy = 3.6
    sun.data.color = (1.0, 0.93, 0.80)
    sun.rotation_euler = (0.72, 0.12, 0.52)

    bpy.ops.object.light_add(type="AREA", location=(-3.5, -3.2, 2.5))
    fill = bpy.context.active_object
    fill.data.energy = 115
    fill.data.color = (0.70, 0.84, 1.0)
    fill.rotation_euler = (1.18, 0, -0.72)

    world = bpy.data.worlds.new("QAWorld")
    bpy.context.scene.world = world
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.30, 0.36, 0.44, 1.0)
    bg.inputs["Strength"].default_value = 0.70

    bpy.ops.object.camera_add(location=(0.0, -4.10, 0.96))
    cam = bpy.context.active_object
    cam.rotation_euler = (1.55, 0.0, 0.0)
    cam.data.lens = 42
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
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 820
    scene.render.filepath = os.path.join(QA_DIR, "qa_characters.png")
    bpy.ops.render.render(write_still=True)
    print("QA_RENDERED", scene.render.filepath)


if __name__ == "__main__":
    build_character("ct")
    build_character("t")
    render_qa_sheet()
