"""Build the tilted seed ferry's wheelhouse in deck-local metres.

blender --factory-startup -b -t 2 --python-exit-code 1 -P scripts/blender/ferry.py -- --source /tmp/Ferry.blend

The world rotation is applied by DryDock.ts. Keep +Z forward, Y up and
the mast beacon and cabin panes aligned with PassageLights.ts.
"""
from argparse import ArgumentParser
from functools import cache
from math import sin, cos, tau, sqrt
from pathlib import Path
from random import Random
import sys

import bpy
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree

parser = ArgumentParser(description=__doc__)
parser.add_argument('--source', type=Path)
parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[2] /
                    'src/assets/environment/ferry/Ferry.glb')
parser.add_argument('--preview', type=Path)
args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
if not bpy.app.background:
    raise RuntimeError('Run separately in background mode.')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
rng = Random(731)
objects = []
mats = []
for name, rough, metal in [('Enamel', .5, .08), ('Steel', .38, .59)]:
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    ink = tree.nodes.new('ShaderNodeVertexColor')
    ink.layer_name = 'Patina'
    ink.location = (-390, 170)
    bsdf = tree.nodes.get('Principled BSDF')
    tree.links.new(ink.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    mats.append(m)

shell, edge, sea, teal, ink = 0xc3c4a8, 0xf4e3ba, 0x43716c, 0x23464c, 0x13272d
rust, ochre, red, steel, grey = 0x844232, 0xf1ab43, 0xe55e30, 0x41545a, 0x758785
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))


@cache
def linear(c):
    return V([((c >> i & 255)/255)**2.2 for i in (16, 8, 0)])


def begin(name):
    global title, points, tint, faces, coats, smooth
    title, points, tint, faces, coats, smooth = name, [], [], [], [], []


def vert(p, c, brightness=1):
    x, y, z = p
    points.append((x, -z, y))
    tint.append(linear(c)*brightness)
    return len(points)-1


def polygon(ids, metal=0, soft=False):
    faces.append(ids)
    coats.append(metal)
    smooth.append(soft)


def panel(coords, c, metal=0):
    polygon([vert(v, c) for v in coords], metal)


def stitch(a, b, metal, soft=False):
    for i in range(len(a)):
        polygon([a[i-1], a[i], b[i], b[i-1]], metal, soft)


def end():
    g = bpy.data.meshes.new(title)
    g.from_pydata(points, [], faces)
    if g.validate(verbose=True):
        raise RuntimeError(title)
    for m in mats:
        g.materials.append(m)
    g.polygons.foreach_set('material_index', coats)
    g.polygons.foreach_set('use_smooth', smooth)
    color = g.color_attributes.new(name='Patina', type='BYTE_COLOR', domain='POINT')
    for v, c in zip(color.data, tint):
        v.color = (*c, 1)
    obj = bpy.data.objects.new(title, g)
    scene.collection.objects.link(obj)
    objects.append(obj)


def box(pos, size, c, metal=0, chamfer=0):
    x, y, z = pos
    w, h, d = [a*.5 for a in size]
    b = min(w*.85, d*.85, chamfer)
    loop = [(-w, d), (w, d), (w, -d), (-w, -d)]
    if b:
        loop = [(-w+b, d), (w-b, d), (w, d-b), (w, -d+b),
                (w-b, -d), (-w+b, -d), (-w, -d+b), (-w, d-b)]
    lo = [vert((x+a, y-h, z+b), c, .69) for a, b in loop]
    hi = [vert((x+a, y+h, z+b), c) for a, b in loop]
    stitch(lo, hi, metal)
    polygon(lo[::-1], metal)
    polygon(hi, metal)


def axes(axis):
    k = axis.normalized()
    u = k.cross(Z if abs(k.z) < .9 else Y).normalized()
    return u, k.cross(u), k


def lathe(pos, profile, axis=Y, n=10, metal=1):
    u, v, k = axes(axis)
    radius = [u*cos(tau*i/n)+v*sin(tau*i/n) for i in range(n)]
    for i, (h, r, c) in enumerate(profile):
        ring = [vert(V(pos)+h*k+r*p, c) for p in radius]
        if i:
            stitch(prev, ring, metal, n > 7)
        else:
            polygon(ring[::-1], metal)
        prev = ring
    polygon(ring, metal)


def rod(a, b, r, c, n=5, metal=1):
    d = V(b)-V(a)
    lathe(a, [(0, r, c), (d.length, r, c)], d, n, metal)


def cable(a, b, sag, r=.018):
    a, b = V(a), V(b)
    axis = (b-a).normalized()
    across = axis.cross(Y).normalized()
    for j in range(8):
        t = j/7
        p = a.lerp(b, t)-4*t*(1-t)*sag*Y
        ring = [vert(p+w*r, ink) for w in (across, Y, -across, -Y)]
        if j:
            stitch(prev, ring, 1)
        prev = ring


def lifering(at, axis):
    # Four white canvas wraps, with a weathered orange cork core.
    u, v, k = axes(axis)
    for i in range(24):
        c = edge if i % 6 < 2 else red
        for j in (i, i+1):
            r = u*cos(tau*j/24)+v*sin(tau*j/24)
            ring = [vert(V(at)+(.389+.095*cos(a))*r+.095*sin(a)*k, c)
                    for a in [p*tau/6 for p in range(6)]]
            if j > i:
                stitch(ring, prev, 0, True)
            prev = ring


begin('01   Tide-green pilot house')
z = -4.72
for h, top, w, d, c in [(0, .11, 5.18, 3.8, teal), (.11, .64, 5.09, 3.67, sea),
                        (.64, .725, 5.10, 3.68, ochre), (.725, .88, 5.09, 3.67, shell),
                        (.88, .97, 5.27, 3.82, ink)]:
    box((0, (top+h)/2, z), (w, top-h, d), c, 0, .19)
box((0, .98, z), (5.35, .052, 3.85), grey, 1, .16)
# Insets remain behind the lit panes. A few broken lights expose the console.
box((0, 1.4, z), (2.4, .85, 1.02), ink, 0, .24)
for side in (-1, 1):
    for i in range(-2, 3):
        c = [0x476365, 0x25454c, 0x182a35, 0x1c3b42, 0x273f46][i+2]
        if i != -1 or side == -1:
            box((i, 1.61, z+side*1.71), (.95, 1.28, .026), c)
            panel([(i-.46, 2.19, z+side*1.73), (i+.44, 2.19, z+side*1.73),
                   (i+.44, 1.92, z+side*1.73), (i-.46, 1.63, z+side*1.73)], 0x486061)
        else:
            for j, h in enumerate([1.34, 1.12, 1.22, 1.08]):
                panel([(i-.47+.24*j, 1., z+1.72), (i-.23+.24*j, 1., z+1.72),
                       (i-.43+.24*j, h, z+1.72)], 0x4f6865)
        if i in (-2, 1):
            rod((i-.36, 1.04, z+side*1.83), (i+.21, 1.81, z+side*1.83), .02, steel)
            rod((i+.03, 1.49, z+side*1.83), (i+.38, 2.025, z+side*1.83), .028, ink)
    for i in range(-1, 2):
        t = z+i*1.14
        box((side*2.464, 1.61, t), (.037, 1.28, 1.1), 0x1c3442 if i else 0x325056)
        panel([(side*2.487, 2.19, t-.53), (side*2.487, 2.19, t+.54),
               (side*2.487, 1.71, t+.54), (side*2.487, 1.93, t-.53)], 0x567576)
    for i in range(6):
        x = i-2.5
        rod((x*.985, .97, z+side*1.79), (x*1.035, 2.26, z+side*1.89), .072, shell, 6, 0)
    for i in range(4):
        t = z+(i-1.5)*1.14
        rod((side*2.51, .97, t), (side*2.65, 2.27, t), .067, shell, 6, 0)
    for h in (1.02, 1.88, 2.2):
        box((side*2.537, h, z), (.064, .046, 3.52), grey, 1)
        box((0, h, z+1.79*side), (5.13, .045, .059), grey, 1)
    # Copper streaks at frame drains.
    for i in range(13):
        t = z - 1.38 + i*.221 + rng.uniform(-.054, .054)
        a = side*2.557
        panel([(a, .94, t-.027), (a, .94, t+.034), (a, rng.uniform(.1, .8), t-.031)],
              rust if i % 2 else grey)
    for i in range(7):
        box((side*2.561, .19+i*.062, z-.96), (.047, .032, .67), ink, 1)
    for i in range(9):
        lathe((side*2.55, .805, z+(i-4)*.397), [(0, .029, grey), (.025, .024, edge)],
              X*side, 6)
end()

begin('02   Bent sun visor and signal plate')
for y, h, w, d, c in [(2.245, .099, 5.39, 3.86, ink), (2.313, .04, 5.73, 4.21, rust),
                      (2.39, .113, 5.79, 4.33, sea), (2.456, .027, 5.82, 4.35, edge),
                      (2.49, .06, 5.61, 4.10, grey)]:
    box((0, y, z), (w, h, d), c, 0, .22)
for s in (-1, 1):
    for t in [-5.96, -5.35, -4.12, -3.5]:
        rod((2.56*s, 2.05, t), (2.83*s, 2.3, t), .038, teal)
    box((2.52*s, 2.53, z), (.11, .085, 3.68), steel, 1)
    for dx in (-1.78, 1.78):
        lathe((dx, 2.49, z+s*1.66), [(0, .175, rust), (.091, .16, steel),
              (.11, .121, ink), (.21, .102, edge), (.27, .133, sea)], n=8)
# Brass numerals below the wheelhouse glazing.
for sign in (-1, 1):
    box((0, .48, z+sign*1.86), (1.44, .694, .1), teal, 0, .03)
    for x in (-.61, .61):
        rod((x, .47, z+sign*1.88), (x, .47, z+sign*1.952), .045, ochre)
    for a, b in [((-.39, .24), (-.39, .72)), ((-.39, .72), (-.09, .72)),
                 ((-.09, .72), (-.09, .24)), ((-.09, .24), (-.39, .24)),
                 ((.065, .72), (.421, .72)), ((.421, .72), (.177, .225))]:
        rod((a[0]*sign, a[1], z+sign*1.917), (b[0]*sign, b[1], z+sign*1.917), .046, edge, 4, 0)
    # A riveted pilot's ladder frames the last narrow side pane.
    for t in (-6.197, -5.747):
        rod((sign*2.731, .093, t), (sign*2.966, 2.65, t), .031, grey)
        for h in (.34, 2.365):
            rod((sign*2.497, h, t), (sign*(2.721+.092*h), h, t), .029, steel)
    for j in range(8):
        h = .267 + .316*j
        x = sign*(2.721+.092*h)
        rod((x, h, -6.22), (x, h, -5.725), .034, ochre if j in (0, 7) else grey)

lifering((1.71, .83, -2.792), Z)
# An enamel cargo plate recalls the final shipment and the crest on the hull.
box((-1.564, .447, -2.865), (1.367, .49, .068), ink, 1)
for i in range(13):
    angle = i*tau/13

    def petal(d, r):
        return (-1.564+cos(angle+d)*r, .447+sin(angle+d)*r, -2.825)

    panel([petal(-.18, .057), petal(-.16, .174), petal(.036, .204),
           petal(.211, .123), petal(.178, .056)], red if i % 3 == 0 else ochre)
rod((-1.564, .447, -2.83), (-1.564, .447, -2.82), .053, ochre, 9, 0)
for s in (-1, 1):
    for i in range(3):
        box((-1.564+.409*s, .374+i*.066, -2.825), (.31-.088*i, .021, .022), ochre)
# Rain scours the faded stripe below the windscreen bolts in short runs.
for i in range(6):
    x = (i-2.5)*.909
    for j in range(3):
        q = x + j*.043 - .042
        h = rng.uniform(.225, .85)
        panel([(q-.029, .88, -2.87), (q+.01, .88, -2.87), (q+.02, h, -2.87),
               (q+.003, h+.094, -2.87)], rust if j == 0 else 0x846345)
    for height in [.181, .802]:
        rod((x, height, -2.891), (x, height, -2.858), .026, grey, 6)

end()

begin('03   Twin funnels with worn bands')
for s in (-1, 1):
    at = (s*1.53, .01, -7.18)
    lathe(at, [(0, .49, ink), (.17, .51, sea), (.24, .43, teal),
               (1.44, .435, teal), (1.47, .439, edge), (1.83, .435, red),
               (1.86, .44, edge), (2.43, .454, ink), (2.49, .507, rust),
               (2.55, .501, steel), (2.55, .405, ink), (2.16, .394, 0x080f11)], n=12, metal=0)
    for i in range(5):
        x = (i-2)*.15
        rod((at[0]+x, 2.545, -7.52), (at[0]+x, 2.545, -6.84), .027, ink)
    for h in (.42, 1.1, 1.97):
        lathe((at[0], h, at[2]), [(0, .452, grey), (.044, .456, steel)], n=12)
end()

begin('04   Radio mast and storm rigging')
at = (0, 0, -4.3)
lathe(at, [(2.47, .277, rust), (2.66, .247, sea), (2.73, .153, grey),
           (4.34, .096, shell), (4.48, .139, ink), (4.55, .078, edge),
           (5.24, .076, grey), (5.29, .205, ink), (5.35, .178, teal),
           (5.52, .15, ochre), (5.63, .193, sea), (5.69, .133, steel)], n=12)
for s in (-1, 1):
    rod((0, 4.43, -4.3), (s*1.41, 4.43, -4.3), .062, grey)
    rod((0, 3.96, -4.3), (s*1.06, 4.43, -4.3), .036, teal)
    rod((s*.45, 2.5, -4.34), (0, 3.8, -4.3), .055, teal)
    cable((0, 4.42, -4.3), (s*3.25, .08, -6.3), .37, .026)
    cable((s*1.28, 4.43, -4.3), (s*2.55, 2.56, -5.4), .26)
    rod((s*1.31, 4.48, -4.3), (s*1.34, 4.79, -4.29), .041, grey)
    rod((s*1.34, 4.78, -4.29), (s*1.39, 5.47, -4.23), .014, ink)
    horn = (s*1.32, 2.707, -3.4)
    lathe(horn, [(-.29, .076, ink), (-.04, .055, ochre), (.31, .196, shell),
                 (.37, .225, edge), (.38, .205, rust), (.21, .111, ink)], Z)
    rod((s*1.32, 2.51, -3.45), horn, .071, steel)
cable((0, 5.33, -4.32), (.3, 2.32, -8.7), .31)
rod((.3, -2.947, -8.7), (.3, 2.32, -8.7), .042, grey)
lathe((1.18, 2.52, -4.9), [(0, .159, ink), (.4, .116, shell),
      (.65, .083, teal), (.81, .122, rust)], n=9)
box((1.18, 3.412, -4.9), (1.95, .202, .45), shell, 0, .098)
box((1.18, 3.405, -4.679), (1.71, .11, .028), sea)
# Split swallow-tail pennant above the cargo deck.
def point(j, h):
    return (j*.09+.188*sin(j*.93+h*.7), 5.13-.12*j/7-h+.034*sin(j*1.23), -4.34-j*.263)


for i in range(7):
    panel([point(i, 0), point(i+1, 0), point(i+1, .436), point(i, .436)],
          [rust, red, ochre, edge, ochre, red, red][i])
for h in (0, .435):
    panel([point(7, h), point(9, h+.068), point(7, .206)], red)
end()

begin('05   Windlass and salvaged rails')
for s in (-1, 1):
    x = s*2.10
    # Bow capstans stay outside the gangway and the recorder's path.
    box((x, .071, 5.735), (.85, .142, .79), teal, 1, .11)
    lathe((x, .147, 5.735), [(0, .35, steel), (.077, .314, grey), (.135, .245, rust),
           (.36, .217, teal), (.434, .312, edge), (.475, .316, sea), (.505, .164, ink)])
    for j in range(3):
        lathe((x, .29+.064*j, 5.735), [(0, .248, 0x96734e), (.048, .246, 0xdbb17a)], n=12, metal=0)
    cable((x, .465, 5.73), (s*2.49, .394, 6.3), .058, .035)
    # Painted port & starboard belting and rounded brass portholes.
    for h, c in [(-1.924, red), (-2.021, ochre)]:
        box((s*3.813, h, -.155), (.024, .088, 9.68), c)
    for t in [-4.42, -2.03, .46]:
        lathe((s*3.797, -2.271, t), [(0, .185, teal), (.041, .18, ochre),
              (.064, .166, edge), (.065, .139, ink), (.043, .131, 0x142628)], s*X, 10, 0)
    # A few structural frames survived the shattered central panels.
    for i in (0, 2, 4, 5, 6):
        t = -5+(i+.5)*9.95/7
        box((s*3.811, -1.196, t), (.042, 1.137, .046), grey, 1)
        if i in (0, 4, 6):
            a = s*3.825
            panel([(a, -.67, t-.621), (a, -.67, t-.045),
                   (a, -1.06, t-.045), (a, -1.36, t-.621)], 0x41606a)
    lifering((s*3.59, .615, -4.87), X*s)
    for j in (0, 1):
        cable((s*3.49, .74, -6.83+j*2.37), (s*3.49, .74, -4.46+j*2.37), .325)
    # Paired fairleads and a split end to the bow rail.
    for x in (s*.79, s*1.9):
        box((x, .082, 7.63), (.58, .164, .35), sea, 1, .085)
        for d in (-.16, .16):
            lathe((x+d, .135, 7.63), [(0, .097, rust), (.21, .077, steel), (.26, .117, grey)], n=7)
    for j in range(4):
        t = j/3
        a = (s*(2.79-1.67*t), .05, 7.35+.99*t)
        b = (a[0]+s*.08*t, .77-.49*t*t, a[2]+.33*t)
        rod(a, b, .031, teal)
        if j:
            rod(prev, b, .04, shell)
        prev = b
end()

# Short cast distance bakes cavities without fixing a sun angle. The bridge
# still receives live shadows and the same wet steel shader as the deck.
def paint_cavities():
    vertices, polys = [], []
    for o in objects:
        off = len(vertices)
        vertices.extend(v.co for v in o.data.vertices)
        polys.extend([i+off for i in p.vertices] for p in o.data.polygons)
    tree = BVHTree.FromPolygons(vertices, polys)
    samples = 24
    rays = []
    for j in range(samples):
        a, r = j*2.39996323, (j+.5)/samples
        rays.append((cos(a)*sqrt(r), sin(a)*sqrt(r), sqrt(1-r)))
    for o in objects:
        paint = o.data.color_attributes['Patina']
        for p, v in zip(o.data.vertices, paint.data):
            if p.normal.length < .1:
                continue
            u, w, n = axes(p.normal)
            start = p.co+.002*n
            occ = 0
            for x, y, z in rays:
                d = tree.ray_cast(start, x*u+y*w+z*n, .37)[3]
                if d is not None:
                    occ += (1-d/.37)**2
            for i in range(3):
                v.color[i] *= 1-.7*occ/samples


paint_cavities()
for obj in objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = objects[0]
bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')
if args.source:
    args.source.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.source.resolve()))
bpy.ops.object.join()
prop = bpy.context.object
prop.name = 'Seed Ferry'
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
print('Triangles', sum(len(p.vertices)-2 for p in prop.data.polygons))
args.output.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(args.output.resolve()), export_format='GLB',
                          export_yup=True, use_selection=True, export_vertex_color='ACTIVE',
                          export_texcoords=False, export_animations=False, export_skins=False)
if args.preview:
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 5
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 900
    scene.render.resolution_y = 600
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new('Harbour')
    scene.world.color = (.51, .56, .61)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -1.5))
    slab = bpy.context.object
    slab.scale = (7.54, 16, 3)
    deck = bpy.data.materials.new('Deck')
    deck.diffuse_color = (.113, .171, .162, 1)
    slab.data.materials.append(deck)
    bpy.ops.object.camera_add(location=(11, -7, 4.5))
    camera = scene.camera = bpy.context.object
    camera.data.lens = 48
    target = V((0, 4.65, 2.48))
    camera.rotation_euler = (target-camera.location).to_track_quat('-Z', 'Y').to_euler()
    for p, power in [((6, -3.2, 8), 1000), ((-5, 6, 7), 1300)]:
        bpy.ops.object.light_add(type='AREA', location=p)
        light = bpy.context.object
        light.rotation_euler = (target-light.location).to_track_quat('-Z', 'Y').to_euler()
        light.data.energy = power
        light.data.size = 4
    scene.render.filepath = str(args.preview.resolve())
    bpy.ops.render.render(write_still=True)
