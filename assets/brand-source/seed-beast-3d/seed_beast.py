"""Build the 3D seed beast from the measured outline of the approved drawing.

Run: blender -b --factory-startup -P seed_beast.py -- <output folder>
It writes seed-beast.blend, seed-beast.glb (used by the website), a poster
picture for browsers without WebGL, and preview pictures of every movement.

Drawing pixels become units of 100 px. The beast faces -Y and stands on z = 0.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = os.path.abspath(ARGS[0])
CENTRE, GROUND = 658, 1205
ORANGE, TEAL, DARK = "#ff650f", "#00616b", "#005560"

# y, left edge, right edge of the body in the drawing (arm and leaf left out)
OUTLINE = [
    (363, 575, 725), (384, 527, 782), (416, 470, 852), (448, 423, 894), (480, 387, 925),
    (512, 359, 949), (544, 337, 968), (576, 319, 985), (608, 304, 999), (640, 292, 1010),
    (672, 284, 1020), (704, 279, 1028), (736, 276, 1034), (768, 275, 1038), (800, 275, 1041),
    (832, 276, 1041), (864, 279, 1039), (896, 284, 1034), (928, 291, 1028), (960, 299, 1018),
    (992, 309, 1005), (1024, 320, 988), (1056, 337, 967), (1088, 361, 938), (1120, 398, 899),
    (1152, 455, 842), (1180, 535, 762), (1194, 590, 705),
]
# x, y, radius along the middle of the leaf, from its foot to its tip
LEAF = [
    (760, 416, 47), (764, 392, 39), (774, 354, 38), (775, 318, 51), (758, 268, 74), (702, 212, 103),
    (605, 180, 121), (510, 165, 123), (432, 160, 110),
]
DEPTH = 0.9


def px(x, y):
    return (x - CENTRE) / 100, (GROUND - y) / 100


def linear(code):
    c = [int(code[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c] + [1]


def material(name, code, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = linear(code)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Specular IOR Level"].default_value = 0.25
    p.inputs["Emission Color"].default_value = linear(code)
    p.inputs["Emission Strength"].default_value = 0.22
    return m


def mesh_from_rings(name, rings, mat, smooth=1):
    """rings: lists of points with equal length; both ends are closed with a point."""
    n = len(rings[0])
    verts = [p for r in rings for p in r]
    faces = [
        (i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)
        for i in range(len(rings) - 1)
        for j in range(n)
    ]
    for end, first in ((rings[0], 0), (rings[-1], (len(rings) - 1) * n)):
        verts.append(sum((Vector(p) for p in end), Vector()) / n)
        for j in range(n):
            faces.append((first + j, first + (j + 1) % n, len(verts) - 1))
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth()
    ob.select_set(False)
    if smooth:
        ob.modifiers.new("Smooth", "SUBSURF").levels = smooth
        ob.modifiers["Smooth"].render_levels = smooth
    return ob


def tube(name, points, mat, depth=1.0, sides=14, steps=3, cap=3, smooth=1):
    """A soft tube through (x, y, z, radius) points with rounded ends."""
    pts = [Vector(p[:3]) for p in points]
    rad = [p[3] for p in points]

    def at(t):
        i = min(int(t), len(pts) - 2)
        f = t - i
        a, b = max(i - 1, 0), min(i + 2, len(pts) - 1)

        def cr(p0, p1, p2, p3):
            return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f**3)

        return cr(pts[a], pts[i], pts[i + 1], pts[b]), cr(rad[a], rad[i], rad[i + 1], rad[b])

    total = (len(pts) - 1) * steps
    line = [at(k / steps) for k in range(total + 1)]
    rings, share = [], []

    def ring(c, r, d, s):
        side = d.cross(Vector((0, 1, 0)))
        side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
        up = Vector((0, 1, 0))
        rings.append([c + side * r * math.cos(a) + up * r * depth * math.sin(a) for a in (2 * math.pi * j / sides for j in range(sides))])
        share.append(s)

    first = (line[1][0] - line[0][0]).normalized()
    last = (line[-1][0] - line[-2][0]).normalized()
    for k in range(1, cap + 1):
        a = math.pi / 2 * k / (cap + 1)
        ring(line[0][0] - first * line[0][1] * math.cos(a), line[0][1] * math.sin(a), first, 0)
    for k, (c, r) in enumerate(line):
        d = line[min(k + 1, total)][0] - line[max(k - 1, 0)][0]
        ring(c, r, d.normalized(), k / total)
    for k in range(cap, 0, -1):
        a = math.pi / 2 * k / (cap + 1)
        ring(line[-1][0] + last * line[-1][1] * math.cos(a), line[-1][1] * math.sin(a), last, 1)
    ob = mesh_from_rings(name, rings, mat, smooth)
    ob["share"] = [s for s in share for _ in range(sides)] + [0, 1]
    return ob


def body_at(z):
    """Middle and half width at a height. The squared width is what changes evenly."""
    y = GROUND - z * 100
    rows = [(361, 650, 650), *OUTLINE, (1196, 648, 648)]
    y = min(max(y, rows[0][0]), rows[-1][0])
    i = next(k for k in range(len(rows) - 1) if rows[k][0] <= y <= rows[k + 1][0])
    (y0, l0, r0), (y1, l1, r1) = rows[i], rows[i + 1]
    f = (y - y0) / (y1 - y0)
    middle = (l0 + r0) / 2 * (1 - f) + (l1 + r1) / 2 * f
    half = math.sqrt((r0 - l0) ** 2 * (1 - f) + (r1 - l1) ** 2 * f) / 2
    return (middle - CENTRE) / 100, max(half, 1) / 100


def front(x, z):
    """Point and outward direction on the front of the body."""

    def y(px_, pz):
        c, a = body_at(pz)
        return -a * DEPTH * math.sqrt(max(0.0, 1 - ((px_ - c) / a) ** 2))

    e = 0.05
    dx = (y(x + e, z) - y(x - e, z)) / (2 * e)
    dz = (y(x, z + e) - y(x, z - e)) / (2 * e)
    return Vector((x, y(x, z), z)), Vector((dx, -1, dz)).normalized()


# name: parent, pivot
BONES = {
    "root": (None, (0, 0, 0)),
    "body": ("root", (0, 0, 0)),
    "leaf1": ("body", (*[px(763, 405)[0], 0, px(763, 405)[1]],)),
    "leaf2": ("leaf1", (px(772, 300)[0], 0, px(772, 300)[1])),
    "leaf3": ("leaf2", (px(650, 186)[0], 0, px(650, 186)[1])),
    "arm.R": ("body", (px(318, 905)[0], -0.3, px(318, 905)[1])),
    "arm.L": ("body", (px(1002, 905)[0], -0.3, px(1002, 905)[1])),
    "eyes": ("body", (px(630, 690)[0], 0, px(630, 690)[1])),
}


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    orange = material("Seed orange", ORANGE, 0.55)
    teal = material("Seed teal", TEAL, 0.5)
    dark = material("Face teal", DARK, 0.45)
    parts = {}

    # rings lie closer together towards both ends, so the ends stay round
    top, bottom = px(650, 361)[1], px(650, 1196)[1]
    count = 40
    profile = []
    for k in range(1, count):
        z = (top + bottom) / 2 + (top - bottom) / 2 * math.cos(math.pi * k / count)
        profile.append((*body_at(z), z))
    for _ in range(4):
        profile = [profile[0]] + [
            tuple((a + 2 * b + c) / 4 for a, b, c in zip(*profile[k - 1 : k + 2])) for k in range(1, len(profile) - 1)
        ] + [profile[-1]]
    rings = [
        [(c + a * math.cos(t), a * DEPTH * math.sin(t), z) for t in (2 * math.pi * j / 48 for j in range(48))]
        for c, a, z in profile
    ]
    parts["body"] = mesh_from_rings("Body", rings, orange, 0)
    me = parts["body"].data
    me.vertices[-2].co.z, me.vertices[-1].co.z = top, bottom

    parts["leaf"] = tube("Leaf", [(px(x, y)[0], 0, px(x, y)[1], r / 100) for x, y, r in LEAF], teal, depth=0.62, sides=24, steps=5, cap=7, smooth=0)
    for side, (s, e) in {"R": ((345, 925), (258, 849)), "L": ((975, 925), (1062, 849))}.items():
        a, b = px(*s), px(*e)
        parts["arm." + side] = tube(f"Arm {side}", [(a[0], -0.3, a[1], 0.6), ((a[0] + b[0]) / 2, -0.33, (a[1] + b[1]) / 2, 0.62), (b[0], -0.36, b[1], 0.6)], orange, sides=12, steps=2)
    for name, x in (("Eye R", 444), ("Eye L", 817)):
        cx, cz = px(x, 690)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14)
        ob = bpy.context.object
        ob.name = name
        for v in ob.data.vertices:
            # laid onto the curve of the body, like a sticker with a soft edge
            u, depth, w = v.co
            p, n = front(cx + 0.44 * u, cz + 0.58 * w)
            v.co = p - n * 0.07 * depth
        ob.data.materials.append(dark)
        bpy.ops.object.shade_smooth()
        parts[name] = ob
    smile = []
    for k in range(9):
        a = math.radians(195 + 150 * k / 8)
        x, z = px(617 + 46 * math.cos(a), 722 - 50 * math.sin(a))
        p, n = front(x, z)
        smile.append((*(p - n * 0.07), 0.155))
    parts["mouth"] = tube("Mouth", smile, dark, sides=10, steps=1, cap=2)

    arm = bpy.data.objects.new("Rig", bpy.data.armatures.new("Rig"))
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (parent, head) in BONES.items():
        b = arm.data.edit_bones.new(name)
        b.head = head
        b.tail = Vector(head) + Vector((0, 0, 0.6))
        if parent:
            b.parent = arm.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")

    owner = {"body": "body", "mouth": "body", "Eye R": "eyes", "Eye L": "eyes"}
    for key, ob in parts.items():
        ob.parent = arm
        count = range(len(ob.data.vertices))
        if key == "leaf":
            groups = [ob.vertex_groups.new(name=f"leaf{i}") for i in (1, 2, 3)]
            for i, s in zip(count, ob["share"]):
                # hand over smoothly from one leaf bone to the next
                two = min(1, max(0, (s - 0.25) / 0.3))
                three = min(1, max(0, (s - 0.55) / 0.3))
                for g, w in zip(groups, (1 - two, two * (1 - three), two * three)):
                    if w > 0:
                        g.add([i], w, "REPLACE")
            del ob["share"]
        else:
            ob.vertex_groups.new(name=owner.get(key, key)).add(list(count), 1, "REPLACE")
            if "share" in ob:
                del ob["share"]
        mod = ob.modifiers.new("Rig", "ARMATURE")
        mod.object = arm
        if "Smooth" in ob.modifiers:
            ob.modifiers.move(len(ob.modifiers) - 1, 0)
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return arm


# ---- movement ----
def turn(x=0, y=0, z=0):
    """Degrees around the world axes; bones point up, so their axes are swapped."""
    q = Quaternion((0, 1, 0), math.radians(z)) @ Quaternion((0, 0, 1), math.radians(-y)) @ Quaternion((1, 0, 0), math.radians(x))
    return q


def pose(arm, **bones):
    for pb in arm.pose.bones:
        pb.location, pb.scale, pb.rotation_quaternion = (0, 0, 0), (1, 1, 1), (1, 0, 0, 0)
    # at rest the far arm lies behind the body
    rest = {"arm_L": {"turn": (0, 30, 0), "move": (-1.1, 0.5, 0)}}
    for key, what in {**rest, **bones}.items():
        pb = arm.pose.bones[key.replace("_", ".")]
        x, y, z = what.get("move", (0, 0, 0))
        pb.location = (x, z, -y)
        pb.rotation_quaternion = turn(*what.get("swing", (0, 0, 0))) @ turn(*what.get("turn", (0, 0, 0)))
        sx, sy, sz = what.get("size", (1, 1, 1))
        pb.scale = (sx, sz, sy)


def squash(k):
    return (1 + k * 0.8, 1 + k * 0.7, 1 - k)


def hop(arm, t):
    """One bounce. The page lifts the beast from 0.18 to 0.82; here it squashes and stretches."""
    air = min(1, max(0, (t - 0.18) / 0.64))
    up = math.sin(math.pi * air)
    ground = 0 if 0.18 < t < 0.82 else math.cos(math.pi * ((t + 0.18) % 1) / 0.36 - math.pi / 2)
    fall = math.cos(math.pi * air) if 0.18 < t < 0.82 else 0
    pose(
        arm,
        body={"size": squash(0.05 + 0.18 * ground), "turn": (9 * up, 0, 0)},
        leaf1={"turn": (0, 4 * fall, 0)},
        leaf2={"turn": (0, -10 * fall + 6 * ground, 0)},
        leaf3={"turn": (0, -16 * fall + 9 * ground, 0)},
        arm_R={"turn": (0, 30 * up, 0), "move": (-0.4 * up, 0, 0.6 * up)},
        arm_L={"turn": (0, -30 * up, 0), "move": (0.4 * up, 0, 0.6 * up)},
    )


def roll(arm, t):
    """Curled up, the leaf pressed to the head. The page turns the whole beast."""
    pose(
        arm,
        body={"size": squash(0.06)},
        leaf1={"size": (0.8, 0.8, 0.62)},
        leaf2={"turn": (0, -22, 0)},
        leaf3={"turn": (0, -30, 0)},
        arm_R={"move": (0.55, 0, 0)},
    )


def idle(arm, t):
    s = math.sin(2 * math.pi * t)
    shut = 0.08 if 0.80 < t < 0.88 else 1
    pose(
        arm,
        body={"size": squash(0.022 * s), "turn": (0, 1.6 * s, 0)},
        leaf1={"turn": (0, 3 * math.sin(2 * math.pi * t - 0.6), 0)},
        leaf2={"turn": (0, 4 * math.sin(2 * math.pi * t - 1.2), 0)},
        leaf3={"turn": (0, 6 * math.sin(2 * math.pi * t - 1.9), 0)},
        arm_R={"turn": (0, 5 * s, 0)},
        eyes={"size": (1, 1, shut)},
    )


def jump(arm, t):
    """0 crouch, 0.2 take-off, 0.5 top, 0.8 coming down, 1 landing."""
    keys = [(0, 0.22, -12), (0.2, 0.03, -16), (0.5, 0.08, 0), (0.8, 0.02, 24), (0.92, 0.24, 12), (1, 0.06, -8)]
    i = max(k for k in range(len(keys) - 1) if keys[k][0] <= t)
    (t0, k0, l0), (t1, k1, l1) = keys[i], keys[i + 1]
    f = (t - t0) / (t1 - t0)
    f = f * f * (3 - 2 * f)
    k, l = k0 + (k1 - k0) * f, l0 + (l1 - l0) * f
    air = max(0, math.sin(math.pi * min(1, max(0, (t - 0.08) / 0.82))))
    pose(
        arm,
        body={"size": squash(k), "turn": (10 * math.cos(math.pi * t), 0, 0), "move": (0, 0, 0.6 * air)},
        leaf1={"turn": (0, l * 0.5, -30)},
        leaf2={"turn": (0, l * 0.7, 0)},
        leaf3={"turn": (0, l, 0)},
        arm_R={"turn": (0, 22 * air, 0), "move": (-0.45 * air, 0, 0.7 * air)},
        arm_L={"turn": (0, -22 * air, 0), "move": (0.45 * air, 0, 0.7 * air)},
    )


def cheer(arm, t):
    a = 2 * math.pi * t
    up = abs(math.sin(a))
    pose(
        arm,
        root={"move": (0, 0, 1.0 * up)},
        body={"size": squash(0.2 - 0.17 * up), "turn": (0, 9 * math.sin(a), 0)},
        leaf1={"turn": (0, 6 - 7 * up, 0)},
        leaf2={"turn": (0, 7 - 9 * up, 0)},
        leaf3={"turn": (0, 9 - 13 * up, 0)},
        arm_R={"turn": (0, 18 + 22 * math.sin(2 * a), 0), "move": (-0.5, 0, 0.9)},
        arm_L={"turn": (0, -18 - 22 * math.sin(2 * a), 0), "move": (0.5, 0, 0.9)},
    )


def sleep(arm, t):
    s = math.sin(2 * math.pi * t)
    pose(
        arm,
        body={"size": squash(0.13 + 0.035 * s), "turn": (4, 7, 0)},
        leaf1={"turn": (0, -3 + s, 0)},
        leaf2={"turn": (0, -4 + 2 * s, 0)},
        leaf3={"turn": (0, -6 + 3 * s, 0)},
        arm_R={"turn": (0, -14, 0)},
        eyes={"size": (1, 1, 0.1)},
    )


# name: movement, length in frames at 24 frames per second
MOVES = {"idle": (idle, 60), "hop": (hop, 12), "roll": (roll, 2), "jump": (jump, 20), "cheer": (cheer, 22), "sleep": (sleep, 72)}


# ---- pictures ----
def studio(width, height, scale, centre):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.eevee.taa_render_samples = 24
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "Standard"
    sc.render.resolution_x, sc.render.resolution_y = width, height
    sc.render.resolution_percentage = 100
    world = bpy.data.worlds.new("Room")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (1, 0.96, 0.9, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.42
    sc.world = world
    cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = scale
    tilt = math.radians(7)
    cam.location = Vector((0, -30 * math.cos(tilt), centre + 30 * math.sin(tilt)))
    cam.rotation_euler = (math.pi / 2 - tilt, 0, 0)
    sc.collection.objects.link(cam)
    sc.camera = cam
    for name, place, power, size, colour in (
        ("Key", (-9, -13, 17), 2300, 8, (1, 0.97, 0.92)),
        ("Fill", (12, -11, 6), 650, 12, (1, 0.9, 0.8)),
        ("Rim", (7, 13, 13), 1500, 6, (1, 1, 1)),
    ):
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.size, light.color = power, size, colour
        ob = bpy.data.objects.new(name, light)
        ob.location = place
        ob.rotation_euler = (Vector((0, 0, 5)) - Vector(place)).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(ob)


def shoot(arm, path, yaw):
    arm.rotation_euler = (0, 0, math.radians(yaw))
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    arm = build()
    studio(420, 560, 15.4, 6.2)
    pictures = {
        "front": (idle, 0, 0), "three-quarter": (idle, 0, 40), "side": (idle, 0, 90), "back": (idle, 0, 180),
        "run-a": (hop, 0.0, 40), "run-b": (hop, 0.33, 40), "run-c": (hop, 0.66, 40), "run-front": (roll, 0, 0),
        "jump": (jump, 0.45, 40), "land": (jump, 0.92, 40), "cheer": (cheer, 0.25, 0), "sleep": (sleep, 0, 14),
    }
    for name, (move, t, yaw) in pictures.items():
        move(arm, t)
        shoot(arm, f"{OUT}/preview-{name}.png", yaw)
    # the poster is cropped like the drawing: 883 x 1197, standing on the lower edge
    scene, cam = bpy.context.scene, bpy.context.scene.camera
    scene.render.resolution_x, scene.render.resolution_y = 883, 1197
    cam.data.ortho_scale = 11.97
    cam.data.shift_x = 0
    cam.location.x = (442 + 170 - CENTRE) / 100
    cam.location.z += 11.97 / 2 - 0.05 - 6.2
    idle(arm, 0)
    shoot(arm, f"{OUT}/poster.png", 0)

    arm.rotation_euler = (0, 0, 0)
    arm.animation_data_create()
    scene.render.fps = 24
    for name, (move, count) in MOVES.items():
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        arm.animation_data.action = action
        step = 2 if count > 30 else 1
        for f in range(0, count + 1, step):
            move(arm, f / count if name == "jump" else (f % count) / count)
            for pb in arm.pose.bones:
                for path in ("location", "rotation_quaternion", "scale"):
                    pb.keyframe_insert(path, frame=f)
    scene.frame_end = 72
    bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/seed-beast.blend", compress=True)
    bpy.ops.export_scene.gltf(
        filepath=f"{OUT}/seed-beast.glb", export_animation_mode="ACTIONS", export_apply=True,
        export_texcoords=False, export_cameras=False, export_lights=False,
    )


main()
