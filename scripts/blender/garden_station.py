"""Build the garden office prop with Blender 4.3.

blender --factory-startup -b -t 3 --python-exit-code 1 \
  -P scripts/blender/garden_station.py -- --source /tmp/GardenStation.blend

Each editable mesh has its own local pivot. Only the delivery copy is joined.
All dimensions in the recipe use metres, Y up, +Z towards the visitor.
"""
from pathlib import Path
from math import sin, cos, sqrt, pi, tau
from random import Random
from argparse import ArgumentParser
import sys

import bpy
from mathutils import Vector as Vec, Matrix
from mathutils.bvhtree import BVHTree

options = ArgumentParser(description=__doc__)
options.add_argument('--source', type=Path, help='Optional editable Blender scene')
options.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[2] /
                     'src/assets/environment/garden-station/GardenStation.glb')
options.add_argument('--preview', type=Path, help='Local preview, rendered separately from GLB')
args = options.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])

if not bpy.app.background:
    raise RuntimeError('Generate in a separate background Blender process with -b.')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
rnd = Random(722)
X, Y, Z = Vec((1, 0, 0)), Vec((0, 1, 0)), Vec((0, 0, 1))
MATTE, METAL, BULB = 0, 1, 2
ink, iron, brass, rim = 0x243938, 0x394C49, 0xCD8A44, 0xFFD78F
pine, herbs, paper, jade = 0x21645B, 0x8EAC57, 0xFFF0BF, 0x4B967C


def rgb(hex_color):
    def channel(shift):
        v = ((hex_color >> shift) & 255) / 255
        return v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4
    return Vec([channel(i) for i in (16, 8, 0)])


def shading(name, roughness, metalness):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metalness
    colors = m.node_tree.nodes.new('ShaderNodeVertexColor')
    colors.layer_name = 'Gouache'
    colors.location = (-480, 200)
    m.node_tree.links.new(colors.outputs['Color'], bsdf.inputs['Base Color'])
    m.use_backface_culling = True
    return m


materials = [shading('Botany • wood & paper', .75, 0),
             shading('Botany • brass & enamel', .37, .32),
             shading('Botany • lamp', .5, 0)]
bulb = materials[BULB].node_tree.nodes.get('Principled BSDF')
bulb.inputs['Emission Color'].default_value = (1, .64, .19, 1)
bulb.inputs['Emission Strength'].default_value = 1.55

objects = []


def begin(name, anchor=(0, 0, 0), yaw=0):
    global pivot, rotation, vertices, colors, faces, coats, smoothing, title
    title = name
    pivot = Vec(anchor)
    rotation = Matrix.Rotation(yaw, 3, 'Y')
    vertices, colors, faces, coats, smoothing = [], [], [], [], []


def vertex(p, c, value=1):
    v = pivot + rotation @ Vec(p)
    vertices.append((v.x, -v.z, v.y))
    colors.append(rgb(c) * value)
    return len(vertices)-1


def face(ids, coat=MATTE, smooth=False):
    faces.append(ids)
    coats.append(coat)
    smoothing.append(smooth)


def finish():
    mesh = bpy.data.meshes.new(title)
    mesh.from_pydata(vertices, [], faces)
    if mesh.validate(verbose=True):
        raise ValueError(f"Invalid generated mesh in {title}")
    for mat in materials:
        mesh.materials.append(mat)
    mesh.polygons.foreach_set('material_index', coats)
    mesh.polygons.foreach_set('use_smooth', smoothing)
    layer = mesh.color_attributes.new(name='Gouache', type='BYTE_COLOR', domain='POINT')
    for item, color in zip(layer.data, colors):
        item.color = (*color, 1)
    obj = bpy.data.objects.new(title, mesh)
    scene.collection.objects.link(obj)
    objects.append(obj)


def skin(old, new, coat, smooth=False):
    for i in range(len(old)):
        face((old[i-1], old[i], new[i], new[i-1]), coat, smooth)


def slab(at, size, color, coat=MATTE, bevel=0):
    x, y, z = at
    w, h, d = [v/2 for v in size]
    b = min(w*.6, d*.6, h*.9, bevel)
    levels = [(-h, 0, .72), (h, 0, 1)]
    if b:
        levels = [(-h, b, .67), (-h+b, 0, .87), (h-b, 0, 1), (h, b, 1.16)]
    for j, (dy, inset, val) in enumerate(levels):
        ring = [vertex((x+i*(w-inset), y+dy, z+k*(d-inset)), color, val)
                for i, k in [(-1, 1), (1, 1), (1, -1), (-1, -1)]]
        if j:
            skin(last, ring, coat)
        else:
            face(ring[::-1], coat)
        last = ring
    face(last, coat)


def axis_frame(axis):
    k = Vec(axis).normalized()
    u = k.cross(Z if abs(k.z)<.85 else Y).normalized()
    return u, k.cross(u), k


def turn(at, profile, coat=METAL, sides=12, axis=Y, smooth=True):
    # Stack circular profiles, each with a height, radius and painted rim.
    u, v, k = axis_frame(axis)
    for j, (h, r, color) in enumerate(profile):
        ring = [vertex(Vec(at)+h*k+r*(cos(a)*u+sin(a)*v), color)
                for a in [i*tau/sides for i in range(sides)]]
        if j:
            skin(last, ring, coat, smooth)
        else:
            face(ring[::-1], coat)
        last = ring
    face(last, coat)


def stem(a, b, r, color, coat=METAL, n=7, top=None):
    delta = Vec(b)-Vec(a)
    turn(a, [(0, r, color), (delta.length, top or r, color)], coat, n, delta, False)


def panel(points, color, coat=MATTE, both=False):
    ids = [vertex(p, color) for p in points]
    face(ids, coat)
    if both:
        face([vertex(p, color) for p in points[::-1]], coat)


def blade(a, b, side, bend, width, base, tip):
    # Folded leaves catch different light on either half, even in a silhouette.
    a, b, side, bend = map(Vec, (a, b, side, bend))
    mid = a.lerp(b, .54)+bend
    i = vertex(a, base, .78)
    j = vertex(b, tip)
    l = vertex(mid+side*width, base)
    r = vertex(mid-side*width, tip, .91)
    h = vertex(mid+.28*bend, tip, 1.07)
    # Separate back faces give the two sides independent normal and AO values.
    for index in range(i,i+5):
        vertices.append(vertices[index])
        colors.append(colors[index])
    for triangle in [(i, l, h), (l, j, h), (j, r, h), (r, i, h)]:
        face(triangle)
        face([idx+5 for idx in reversed(triangle)])


# Schoolhouse trestle. Cream paint has worn off the edge of the two boards
# most often reached across. Narrow fibres follow each separate board.
begin('01   Walnut work surface')
for i, color in enumerate([0xB37648, 0xC18652, 0xD6925A, 0xC3834F, 0xDC985F]):
    z = (i-2)*.26
    slab((0, .944, z), (3.60, .112, .259), color, bevel=.018)
    for j in range(11):
        u = rnd.uniform(-1.67, 1.1)
        v = z+rnd.uniform(-.101, .101)
        w = rnd.uniform(.14, .65)
        panel([(u,1.001,v), (u+w*.45,1.001,v+.007), (u+w,1.001,v+.002)],
              rnd.choice([0xB87646, 0xE7A86B]))
slab((0, .857, 0), (3.46, .084, 1.18), ink, bevel=.012)
for s in [-1, 1]:
    for z in [-.601, .601]:
        for dx in [1.016, 1.641]:
            turn((s*dx, 1, z), [(0, .018, brass), (.005, .013, rim)], sides=6)
finish()

begin('02   Card file pedestal')
slab((-1.25, .454, 0), (.804, .762, 1.13), ink, bevel=.022)
slab((-1.25, .079, 0), (.751, .158, 1.022), 0x4A362B)
for i in range(3):
    y = .219+i*.242
    slab((-1.25, y, .57), (.752, .23, .074), [0x287369, pine, 0x366F64][i], bevel=.012)
    slab((-1.25, y+.036, .61), (.227, .09, .016), brass, METAL)
    slab((-1.25, y+.036, .62), (.198, .064, .01), paper)
    slab((-1.25, y+.036, .627), (.119, .009, .005), ink)
    slab((-1.25, y-.028, .64), (.245, .024, .091), rim, METAL, .009)
    for x in [-1.56, -.94]:
        stem((x, y+.045, .604), (x, y+.045, .614), .014, brass)
slab((.342, .764, .52), (2.282, .148, .092), 0x674735, bevel=.008)
slab((.292, .779, .566), (.29, .104, .019), brass, METAL)
slab((.292, .781, .58), (.174, .05, .038), iron, METAL)
for s in [-1, 1]:
    a, b = (1.58, .04, .535*s), (1.47, .833, .475*s)
    stem(a, b, .065, pine, METAL, 8, .081)
    stem((1.58, 0, .535*s), (1.58, .1, .535*s), .074, brass, METAL, 8)
stem((1.544,.265,-.49),(1.544,.265,.49),.033,iron)
stem((1.544,.265,-.49),(-.878,.265,-.49),.023,iron)
finish()

begin('03   Jointed examination lamp')
turn((-1.46, 1, .023), [(0,.24,ink), (.029,.238,brass), (.045,.236,rim),
                        (.088,.17,pine), (.1,.102,pine), (.14,.071,ink)], sides=20)
a, b, c = (-1.46,1.16,.023), (-1.62,1.99,.023), (-.851,2.202,.023)
for s in [-1, 1]:
    for start, end in [(a,b),(b,c)]:
        dz = Z*s*.051
        stem(Vec(start)+dz, Vec(end)+dz, .027, brass if s==1 else pine)
    stem((-1.46+s*.015,1.214,.023),(-1.513+s*.015,1.55,.023),.012,iron)
for h in (a, b, c):
    turn(h, [(-.1,.04,brass),(-.07,.072,ink),(.072,.072,pine),(.084,.058,brass),
             (.097,.041,rim),(.100,.018,iron)], sides=12, axis=Z)
neck = Vec(c)
up = Vec((-.366, .913, -.18)).normalized()
turn(neck, [(-.409,.3,brass),(-.39,.315,rim),(-.371,.313,brass),
            (-.359,.29,pine),(-.286,.263,0x317767),(-.18,.137,pine),
            (-.158,.091,ink),(-.122,.089,brass),(-.101,.072,rim),(-.025,.069,iron)], sides=22, axis=up)
turn(neck, [(-.428,.086,paper),(-.422,.268,paper),(-.407,.28,paper)], BULB, 20, up)
start = neck-up*.35
end = start-Y*.245
stem(start+Z*.242, end+Z*.242, .004, brass, n=5)
stem(end+Z*.242, end+Z*.242-Y*.051, .016, brass)
finish()


def calendula(center, normal, radius, pressed=False):
    center = Vec(center)
    u, v, k = axis_frame(normal)
    for layer in range(1 if pressed else 2):
        for j in range(13):
            angle = (j+.46*layer)*tau/13
            out = u*cos(angle)+v*sin(angle)
            side = k.cross(out)
            length = radius*rnd.uniform(.86,1.09)*(1-.29*layer)
            if pressed:
                panel([center+out*.008, center+out*length+side*.009,
                       center+out*length*1.08, center+out*length-side*.009],
                      [0xEDAB28,0xDF812B,0xFCB335][j%3], both=True)
            else:
                blade(center, center+out*length+k*radius*(.1+.28*layer),
                      side, k*radius*rnd.uniform(.055,.19), length*.257,
                      0xEA6617 if layer else 0xF69D1C,
                      [0xFFEE76, 0xFFE343, 0xFFB819][(j+layer)%3])
    h = .002 if pressed else radius*.215
    turn(center, [(0,radius*.27,0xA74D19), (h,radius*.254,0xFFB226),
                  (h*1.34,radius*.15,0xBC5613)], MATTE, 10, k)


begin('04   Fjord glaze jar & calendulas', (1.293,1,-.288))
turn((0,0,0), [(0,.20,ink), (.028,.29,jade), (.06,.29,0x235B57),
               (.069,.235,paper), (.075,.18,iron), (.168,.207,pine),
               (.287,.257,0x438B77), (.365,.252,0x53A487), (.379,.253,paper),
               (.405,.252,0x356657), (.439,.224,jade), (.47,.257,paper),
               (.485,.253,paper)], sides=18)
turn((0,.486,0), [(-.002,.221,ink),(.003,.217,0x553625)], MATTE, 16)
for j, (x,h,z,rad) in enumerate([(.04,1.185,-.01,.151), (-.217,.932,.066,.129),
                                (.259,1.021,.088,.144), (.105,.847,.21,.115),
                                (-.207,1.07,-.152,.107)]):
    tip = Vec((x,h,z))
    ankle = Vec((x*.28,.48,z*.31))
    knee = Vec((x*.74,h*.74-.04,z*.675))
    stem(ankle,knee,.014,0x476A35,MATTE,5)
    stem(knee,tip,.011,herbs,MATTE,5)
    calendula(tip,(x*1.7, .45 if j==1 else .98, z*2+.79),rad)
    for i in range(7):
        a = i*2.2+j*1.83
        origin = ankle.lerp(knee,.08+i*.142)
        width = .17+rnd.random()*.118
        reach = Vec((cos(a)*width, rnd.uniform(-.03,.21), sin(a)*width))
        blade(origin, origin+reach, Vec((-sin(a),0,cos(a))),
              Y*.076, width*.315, [0x3B6734,0x74A23E,pine][i%3], [0xABCC48,jade,0x8CA63E][i%3])
finish()

begin('05   Seed library', (.535,1,-.318), -.13)
for i,color in enumerate([0xA75A39, pine, 0xD1A157]):
    y = .1*i
    x = [-.04,.03,-.03][i]
    slab((x,y+.051,0), (.579,.077,.398), 0xE0C69D)
    for dy in [.008,.092]:
        slab((x,y+dy,0), (.596,.015,.43),color)
    slab((x,y+.05,.201),(.596,.1,.028),color)
    slab((x,y+.052,.218),(.248,.039,.009),paper)
    for s in (-1,1):
        slab((x+s*.246,y+.05,.216),(.024,.086,.009),rim)
for i in range(4):
    angle = i*1.75
    a = (sin(angle)*.05,.312,cos(angle)*.07)
    b = (sin(angle)*.118,.64+rnd.uniform(0,.148),cos(angle)*.108)
    stem(a,b,.011,iron if i%2 else brass,n=6)
    stem(b,Vec(b)+Y*.035,.012,paper,MATTE,6,.002)
turn((0,.306,0),[(0,.104,ink),(.025,.113,brass),(.056,.114,pine),
                 (.189,.123,pine),(.211,.134,rim)], MATTE)
finish()

begin('06   Sprouting tray', (1.104,1,.347), .02)
slab((0,.042,0),(1.12,.08,.47),ink, bevel=.012)
slab((0,.089,0),(1.08,.037,.445),0x704632)
for s in (-1,1):
    slab((0,.094,s*.232),(1.12,.136,.026),0xCD8747,bevel=.009)
    slab((s*.55,.094,0),(.028,.136,.46),0xC9864D)
for j in range(5):
    x = (j-2)*.215
    if j<4:
        slab((x+.109,.117,0),(.017,.027,.44),0xB07B46)
    slab((x,.219,-.132),(.015,.222,.014),rim)
    slab((x,.32,-.132),(.134,.088,.014),paper)
    slab((x,.325,-.12),(.078,.013,.01),ink)
    for s in [-1,1]:
        a = Vec((x+.034*s,.11,.038+.068*s))
        b = a+Y*rnd.uniform(.027,.163)
        stem(a,b,.007,jade,MATTE,4)
        for k in [-1,1]:
            blade(b, b+Vec((k*.095,.072,s*k*.053)), Z, Y*.035, .044, herbs, 0xC5DB51)
finish()

begin('07   Plant press', (-.996,1,.375), .093)
for h,col in [(0,0xB3683C),(.134,0xDC9754)]:
    slab((0,h+.021,0),(.75,.042,.403),col,bevel=.009)
for j in range(4):
    slab((0,.054+.024*j,0),(.694,.021,.368),paper if j%2 else 0xE3C5A4)
for s in (-1,1):
    x = s*.263
    slab((x,.182,0),(.039,.017,.399),iron)
    for k in (-1,1):
        z = k*.199
        slab((x,.111,z),(.039,.158,.012),iron)
        turn((x,.184,z*.823),[(0,.026,ink),(.027,.027,brass)],sides=6)
finish()

begin('08   Pressed specimen journal', (-.12,1,.207), -.085)
slab((0,.006,0),(.975,.012,.735),0x9D5138)
for side in [-1,1]:
    slab((side*.237,.022,0),(.461,.021,.692),0xD3BF8B)
    old = None
    for x,y in [(0,.03),(.056,.059),(.123,.066),(.308,.066),(.415,.058),(.47,.034)]:
        ring=[vertex((x*side,y,side*z),paper) for z in [-.345,.345]]
        if old:
            face([old[0],old[1],ring[1],ring[0]])
        old=ring
for j in range(8):
    z = j*.04-.105
    slab((-.22,.069,z),(.285 if j%3 else .231,.003,.008),0x997857)
slab((-.217,.071,-.192),(.244,.004,.032),pine)
slab((.038,.071,.267),(.028,.002,.312),0xD44A22)
for a,b in [((.21,.07,.215),(.25,.07,-.079)),
            ((.223,.07,.11),(.135,.07,.019)),((.23,.07,.02),(.339,.07,-.021))]:
    stem(a,b,.006,herbs,MATTE,4)
calendula((.25,.073,-.114),Y,.126,True)
finish()

begin('09   Reader’s chair', (.14,0,1.127), -.165)
for s in [-1,1]:
    for q in [-1,1]:
        a,b = (s*.347,.016,q*.332), (s*.273,.572,q*.253)
        stem(a,b,.036,0x623D27,MATTE,7,.047)
        stem((s*.347,.005,q*.332),(s*.341,.072,q*.325),.038,brass)
    stem((s*.32,.197,-.31),(s*.32,.197,.31),.019,iron)
    stem((s*.303,.576,.27),(s*.293,1.432,.438),.032,brass)
slab((0,.565,0),(.802,.082,.73),0x874B29,bevel=.024)
slab((0,.641,0),(.789,.114,.718),0x397365,bevel=.049)
slab((0,.621,0),(.798,.022,.723),0xDEB571)
for i in range(9):
    t = (i-4)*.189
    x,z = .568*sin(t), .441-.222*(1-cos(t))
    stem((x*.94,.749,z-.133),(x,1.363,z),.055,0xAF693D,MATTE,7)
    if i>0:
        stem(last,(x,1.362,z),.075,0x70442A,MATTE,8)
    last = (x,1.362,z)
slab((0,1.159,.477),(.123,.13,.025),brass,METAL,.012)
stem((0,1.156,.489),(0,1.156,.503),.046,ink,n=6)
finish()


# A short-range cosine hemisphere integrates static inter-object AO into the
# palette. No floor, sky direction or sun goes into the asset. To avoid baking
# noise into tiny folds the same low-discrepancy hemisphere is used everywhere.
def bake_occlusion():
    points, cells = [], []
    for obj in objects:
        offset = len(points)
        points.extend(v.co for v in obj.data.vertices)
        cells.extend([[i+offset for i in p.vertices] for p in obj.data.polygons])
    bvh = BVHTree.FromPolygons(points, cells)
    samples = 40
    rays = []
    for j in range(samples):
        t, a = (j+.5)/samples, j*2.39996323
        rays.append((sqrt(t)*cos(a),sqrt(t)*sin(a),sqrt(1-t)))
    for obj in objects:
        attr = obj.data.color_attributes['Gouache']
        for vertex, value in zip(obj.data.vertices, attr.data):
            if vertex.normal.length < .1:
                continue
            u, v, n = axis_frame(vertex.normal)
            source = vertex.co + .0017*n
            occlusion = 0
            for x, y, z in rays:
                dist = bvh.ray_cast(source, x*u+y*v+z*n, .42)[3]
                if dist is not None:
                    occlusion += (1 - dist/.42)**2
            weight = occlusion/samples
            for i, strength in enumerate([.75,.82,.87]):
                value.color[i] *= 1-strength*weight


bake_occlusion()
for obj in objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = objects[0]
bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY',center='BOUNDS')
if args.source:
    args.source.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.source.resolve()))
bpy.ops.object.join()
prop = bpy.context.object
prop.name = 'Garden Station'
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
print('Triangles',sum(len(p.vertices)-2 for p in prop.data.polygons),
      'dimensions', prop.dimensions[:])
args.output.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(args.output.resolve()), export_format='GLB',
                          export_yup=True, use_selection=True, export_vertex_color='ACTIVE',
                          export_texcoords=False, export_animations=False, export_skins=False)

if args.preview:
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 3
    scene.render.resolution_x = 1152
    scene.render.resolution_y = 760
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new('Studio')
    scene.world.color = (.391,.441,.5)
    # Cycles shades both sides. Keep only the upper face of each thin
    # paired petal in the preview, preventing coincident ray hits.
    import bmesh
    studio = bmesh.new()
    studio.from_mesh(prop.data)
    first = {}
    remove = []
    for polygon in studio.faces:
        key = tuple(sorted(tuple(v.co) for v in polygon.verts))
        same = first.get(key)
        if same is None:
            first[key] = polygon
        elif polygon.normal.z > same.normal.z:
            remove.append(same)
            first[key] = polygon
        else:
            remove.append(polygon)
    bmesh.ops.delete(studio, geom=remove, context='FACES')
    studio.to_mesh(prop.data)
    studio.free()
    bpy.ops.mesh.primitive_plane_add(size=90,location=(0,0,-.003))
    mat = shading('backdrop',.93,0)
    mat.use_nodes=False
    mat.diffuse_color = (.105,.14,.15,1)
    bpy.context.object.data.materials.append(mat)
    bpy.ops.object.camera_add(location=(2.55,-6.1,3.44))
    camera = scene.camera = bpy.context.object
    camera.data.lens = 45
    camera.rotation_euler = (Vec((0,-.09,1.06))-camera.location).to_track_quat('-Z','Y').to_euler()
    for p,power in [((-3,-2.5,5),500),((1,3.28,4.1),470)]:
        bpy.ops.object.light_add(type='AREA', location=p)
        source=bpy.context.object
        source.rotation_euler = (Vec((0,0,1))-source.location).to_track_quat('-Z','Y').to_euler()
        source.data.energy = power
        source.data.size=3
    scene.render.filepath = str(args.preview.resolve())
    bpy.ops.render.render(write_still=True)
