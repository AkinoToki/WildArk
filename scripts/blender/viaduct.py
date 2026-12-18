"""Fallen ring road. Run with Blender 4.3 in a fresh background session.

blender --factory-startup -b -t 2 --python-exit-code 1 \
  -P scripts/blender/viaduct.py -- --source /tmp/Viaduct.blend

Local coordinates use the banked road deck in Overpass.ts as the origin,
+Y up, +Z uphill, west on -X. The surface under the player and the load
bearing girders stay in the Three.js batch even when the prop is absent.
"""
import sys
from argparse import ArgumentParser
from math import cos, sin, tau, sqrt
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree

parser = ArgumentParser(description=__doc__)
parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[2] /
                    'src/assets/environment/viaduct/Viaduct.glb')
parser.add_argument('--source', type=Path)
args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
if not bpy.app.background:
    raise RuntimeError("Use Blender's background mode")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
rand = Random(707)
X, Y, Z = V((1,0,0)), V((0,1,0)), V((0,0,1))
down = V((0,-cos(.48),-sin(.48)))
black, iron, chipped = 0x33464F, 0x58717C, 0x92A3A2
oxide, rust, brass = 0x704C3E, 0x915E49, 0xC49045
bone, seam = 0xCACBB9, 0x55625E
moss = [0x697837, 0x78863E, 0xA1A044, 0x526A35, 0x637D46]
objects = []


def pigment(name, roughness, metal):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    p = tree.nodes.get('Principled BSDF')
    p.inputs['Roughness'].default_value = roughness
    p.inputs['Metallic'].default_value = metal
    swatch = tree.nodes.new('ShaderNodeVertexColor')
    swatch.layer_name = 'Pigment'
    swatch.location = (-480, 220)
    tree.links.new(swatch.outputs['Color'], p.inputs['Base Color'])
    m.use_backface_culling = True
    return m


concrete = pigment('Viaduct concrete', .84, 0)
steel = pigment('Viaduct iron', .68, .15)


def start(name, coat=steel):
    global title, material, vertices, colors, polygons
    title, material = name, coat
    vertices, colors, polygons = [], [], []


def point(pos, tint, light=1):
    x, y, z = pos
    vertices.append((x,-z,y))
    colors.append([min(1,light*((tint >> channel) & 255)/255) for channel in (16,8,0)])
    return len(vertices)-1


def finish():
    mesh = bpy.data.meshes.new(title)
    mesh.from_pydata(vertices, [], polygons)
    if mesh.validate(verbose=True):
        raise ValueError('Bad mesh in '+title)
    mesh.materials.append(material)
    attr = mesh.color_attributes.new(name='Pigment', type='BYTE_COLOR', domain='POINT')
    for entry, color in zip(attr.data,colors):
        entry.color_srgb = (*color, 1)
    obj = bpy.data.objects.new(title, mesh)
    scene.collection.objects.link(obj)
    objects.append(obj)


def join(prev, curr):
    for i in range(len(prev)):
        polygons.append((prev[i-1],prev[i],curr[i],curr[i-1]))


def sections(rings):
    rings = list(rings)
    polygons.append(tuple(reversed(rings[0])))
    for a,b in zip(rings,rings[1:]):
        join(a,b)
    polygons.append(rings[-1])


def basis(axis):
    u = (X if abs(axis.x)<.9 else Y)
    v = axis.cross(u).normalized()
    return v.cross(axis), v


def bar(a, b, width, height, tint, roll=0):
    a,b = V(a),V(b)
    u,v = basis((b-a).normalized())
    r,s = (cos(roll)*u+sin(roll)*v)*width/2, (cos(roll)*v-sin(roll)*u)*height/2
    sections([[point(center+x*r+y*s,tint,1.04 if y>0 else .85)
               for x,y in ((-1,-1),(1,-1),(1,1),(-1,1))] for center in (a,b)])


def rod(path, radius, tint, sides=5, taper=1):
    pts = [V(p) for p in path]
    rings=[]
    for i,p in enumerate(pts):
        w = (pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
        if i==0:
            u,v=basis(w)
        else:
            v=w.cross(u).normalized()
            u=v.cross(w)
        r=radius*(1+(taper-1)*i/(len(pts)-1))
        rings.append([point(p+(u*cos(a)+v*sin(a))*r,tint,.95+.11*cos(a))
                      for a in (j*tau/sides for j in range(sides))])
    sections(rings)


# Each end has its own profile. The recessed underside opens onto the
# original steel web. Separate slivers break the load-bearing planes.
start('01  Spalled fascia', concrete)
profiles = [
    [(-14.42,.69),(-12.5,1.52),(-11.1,1.54),(-10.4,2.2),(-10.1,2.08),(-9.83,1.15)],
    [(-9.74,1.32),(-9.13,1.74),(-8.38,1.87),(-7.67,1.21),(-6.18,1.73),(-5.79,1.34)],
    [(-5.73,1.11),(-5.34,1.34),(-4.59,.88),(-3.04,.44),(-2.9,.54)],
    [(-1.37,.42),(-1.02,.88),(-.43,.59),(.84,1.24),(1.28,1.97),(2.02,1.85)],
    [(2.08,1.78),(2.92,1.82),(4.2,1.08),(5.3,1.72),(5.84,1.32),(6.15,1.58)],
    [(6.21,1.43),(7.76,.46),(9.6,1.06),(9.98,1.32),(11.52,1.48),(14.28,.91)]
]
for strip in profiles:
    rings=[]
    base=rand.choice((0x8F998E,0x999F8F,0x7D8A81))
    for z,h in strip:
        x=-4.57+rand.uniform(-.09,.08)
        dz=rand.uniform(-.21,.21)
        rings.append([
            point((-4.48,.34,z),base,.76),
            point((-4.55,.19,z),base,1.15),
            point((x,-h*.73,z+dz*.5),base,.93),
            point((x+.15,-h*.91,z+dz),base,.81),
            point((-4.12,-h,z+dz),base,.61),
            point((-3.84,-h*.84,z+dz),base,.55),
            point((-3.84,.29,z),base,.82)
        ])
    sections(rings)
    z0,z1=strip[0][0],strip[-1][0]
    bar((-4.46,.368,z0),(-4.46,.368,z1),.38,.126,bone)
    bar((-4.656,.292,z0),(-4.656,.292,z1),.028,.045,seam)
    for z,h in strip[1:-1]:
        width=rand.uniform(.09,.38)
        # Cloven facets left by water and frost.
        sections([[point((x,-h*y,z+off),t,scale) for x,y,t,scale in (
            (-4.57,.37,base,.97),(-4.72,.86,bone,.86),(-4.47,1.13,base,.83),(-4.1,.64,seam,.77))]
            for off in (-width,width*.38)])
finish()


# An uncoupled longitudinal beam bends down with its flanges twisted.
# The cross bars end at the original abutments, clear of the receiver.
start('02  Unseated girder')
knots = [(-3.1,-.79,-11.7,0),(-3.43,-1.68,-9.08,-.18),
         (-4.12,-2.53,-5.26,-.42),(-4.5,-2.93,-3.23,-.69),
         (-4.84,-2.86,-2.6,-.78),(-4.86,-2.49,-2.03,-1.03)]
for u0,v0,w,h,t in ((0,0,.135,.69,iron),(0,.35,.66,.106,oxide),(0,-.35,.75,.092,0x607079)):
    rings=[]
    for x,y,z,angle in knots:
        u=V((cos(angle),sin(angle),0))
        v=V((-sin(angle),cos(angle),0))
        rings.append([point(V((x,y,z))+(u0+i*w)*u+(v0+j*h)*v,t,.84+.24*(j+.5))
                      for i,j in ((-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5))])
    sections(rings)
for i in (1,2,3):
    x,y,z,a=knots[i]
    bar((x,y,z-.09),(x,y,z+.09),.56,.84,0x727969,a)
for z in (-9.2,-6.2,-2.9,2.2,6.6):
    bar((-3.81,-1.64,z), (3.82,-1.64,z), .21,.23, 0x7E8F8D)
    for x in (-3.71,-1.45,1.45,3.71):
        bar((x,-1.7,z-.21),(x,-1.7,z+.21),.58,.22,0x566665)
for x0,x1 in [(-3.59,-1.52),(-1.38,1.38),(1.52,3.59)]:
    for i,(a,b) in enumerate([(-9.2,-6.2),(-6.2,-2.9),(-2.9,2.2),(2.2,6.6)]):
        if i%2:
            a,b=b,a
        bar((x0,-1.56,a),(x1,-1.56,b),.18,.14,0x779191)
finish()


start('03  Reinforcing cages')
for z,h,n in ((-10.5,1.9,4),(-3.52,.71,7),(-1.3,.6,3),(5.4,1.4,4)):
    for i in range(n):
        at=V((-3.8,-.32,z+i*.18))
        elbow=at+V((-.59,-h+.5,.057))
        bend=elbow+down*rand.uniform(.64,1.81)+V((-rand.uniform(.27,1.06),0,.13))
        tip=bend+V((rand.uniform(-.6,.2),-.42,.44))
        rod([at,elbow,bend,tip],.038,rand.choice((oxide,rust)),4)
for z in (-11.12,-9.65,-4.5,-2.31,4.85,5.88):
    p=V((-4.19,-.3,z))
    bar(p,p-X*.78+down*.68,.081,.08,oxide)
    rod([p-X*.78+down*.68,p-X*.73+down*1.29,p+down*1.29],.045,rust,4)
for i in range(3):
    rod([(-4.3-i*.07,-.48,-5.82),(-4.78-i*.14,-.78,-4.31),
         (-4.94-i*.11,-.95-i*.22,-2.02),(-4.41-i*.08,-.5,.38)],.039,oxide)
finish()


# The retired route panel stays readable at street height. Left and right
# chevrons follow the tilted panel. The hardware still follows the deck.
start('04  Slip road')
anchor=V((-4.97,-1.33,-7.02))
up=Y*cos(.26)+Z*sin(.26)
along=Z*cos(.26)-Y*sin(.26)


def panel(z,y,x=0):
    return anchor+z*along+y*up-x*X


def line(z,y,b,a,w,c,x=.06):
    bar(panel(z,y,x),panel(b,a,x),.033,w,c)


for z in (-1.21,1.21):
    bar(panel(z,-.62,-.12),(-4.37,.3,-7.02+z),.144,.15,iron)
    bar(panel(z,.43,-.1),(-4.33,.38,-7.02+z+.21),.14,.12,chipped)
bar(panel(-1.68,0),panel(1.68,0),.09,1.39,0x2B4746)
for y in (-.63,.63):
    line(-1.61,y,1.61,y,.061,0xB8C1A7)
for z in (-1.61,1.61):
    line(z,-.64,z,.64,.06,bone)
for z in (-1.22,-.53):
    line(z,.379,z+.43,0,.19,0xACB997)
    line(z,-.379,z+.43,.038,.19,0xB4C09C,.065)
line(.29,-.43,.29,.43,.043,0x97B1A2)
line(.68,.355,1.28,.355,.15,0xBEC4AA)
line(1.25,.367,.86,-.44,.16,0xB0BAA3,.067)
for z in (-1.44,1.45):
    for y in (-.48,.48):
        rod([panel(z,y,.048),panel(z,y,.099)],.045,chipped,6)
for z,d in ((-1.48,.35),(-1.37,.46),(-.89,.25),(.52,.65),(1.39,.36)):
    line(z,.65,z,.65-d,.046,0x546D5D,.058)
# The inner paint flaked away first near the rivets. Use short tapered
# triangles on the enamel so the two main strokes stay legible at distance.
for i in range(32):
    z = rand.uniform(-1.62,1.43)
    y = rand.choice((-.621,.64,.374)) + rand.uniform(-.033,.033)
    paint = rand.choice((0x628077,0x805445,0x415B5A))
    polygons.append([point(panel(z+u,y+v,.093),paint) for u,v in (
        (0,0),(.043,-rand.uniform(.009,.082)),(rand.uniform(.05,.23),.013))])
finish()


start('05  Suspended services')
for x,t,r in ((-2.24,0x788881,.14),(-2.62,rust,.104)):
    rod([(x,-1.44,-10),(x,-1.92,-9.1),(x,-2.05,-6.4),(x-.12,-2.4,-3.8),
         (x-.26,-2.37,-2.69),(x-.31,-2.45,-2.37)],r,t,7)
    for z in (-8.9,-6.76):
        rod([(x,-1.42,z),(x,-2.19,z),(x+.31,-2.19,z)],.06,iron,5)
    for z,y in ((-8.56,-1.95),(-6.52,-2.05)):
        rod([(x,y,z-.066),(x,y,z+.066)],r*1.35,chipped,7)
for x in (-1.57,.81,2.9):
    start_x=x+rand.random()
    rod([(x,-1.23,2.6),(x,-1.84,.84),(start_x,-2.5,-.35),
         (start_x,-2.74,-1.8),(x,-2.31,-3.26),(x,-1.35,-5.12)],.047,black)
finish()


# Roots wrap around the beam, then grow plumb even where its face leans.
# LedgeIvy supplies the flexible hanging leaves at runtime.
start('06  Roots and ledges', concrete)
for z,h in [(-10.1,3.05),(-8.55,2.63),(-4.21,3.16),(.03,4.74),(1.02,3.72),(6.8,3.29),(10.5,2.77)]:
    p=V((-4.79,.48,z))
    for i in range(3):
        d=h*(.46+.52*rand.random())
        phase=rand.uniform(-.7,.9)
        coil=[p+X*.86+Y*.06+Z*i*.08,p+X*.24+Y*.08,p+Z*.034*i]
        for j in range(1,7):
            t=j/6
            drift=.21*(sin(8*t+phase)-sin(phase))+.5*phase*t
            coil.append(p+down*d*t+Z*drift-X*(.22*sin(t*3)+.07*i))
        rod(coil,.111 if i==0 else .057,rand.choice((0x514C38,0x4D4934,0x54422E)),5,.16)
for z in (-13,-10.73,-9.51,-5.84,-4.8,.34,2.73,5.49,9.04,10.83):
    for i in range(6):
        c=V((-4.38+rand.uniform(-.23,.13),.44,z+rand.uniform(-.9,.9)))
        rx,ry,rz=rand.uniform(.28,.53),rand.uniform(.18,.42),rand.uniform(.3,.82)
        tint=rand.choice(moss)
        sections([[point(c+V((rx*x*r,ry*y,rz*v*r)),tint,value)
                   for x,v in ((-1,-.32),(-.6,.82),(.64,1),(1,-.48),(.21,-1))]
                   for r,y,value in ((.58,-1,.51),(1,-.01,.78),(.44,1,1.16))])
finish()


# Bake short-range contact only. Moving clouds, cast shadows and the cold
# street fill come from the game. Unit vectors are in Blender's Z-up frame.
def bake_contacts():
    coords, faces=[], []
    for obj in objects:
        offset=len(coords)
        coords.extend(v.co for v in obj.data.vertices)
        faces.extend([[k+offset for k in p.vertices] for p in obj.data.polygons])
    bvh=BVHTree.FromPolygons(coords,faces)
    rays=[]
    for i in range(24):
        t, a=(i+.5)/24, i*2.39996323
        rays.append((sqrt(t)*cos(a),sqrt(t)*sin(a),sqrt(1-t)))
    for obj in objects:
        for v,value in zip(obj.data.vertices,obj.data.color_attributes['Pigment'].data):
            if v.normal.length<.1:
                continue
            u,w=basis(v.normal)
            origin=v.co+.005*v.normal
            obscured=0
            for x,y,z in rays:
                d=bvh.ray_cast(origin,x*u+y*w+z*v.normal,.74)[3]
                if d is not None:
                    obscured+=(1-d/.74)**2
            for channel,strength in enumerate((.72,.67,.59)):
                value.color[channel]*=1-strength*obscured/len(rays)


bake_contacts()
for obj in objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY',center='BOUNDS')
if args.source:
    args.source.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.source.resolve()))
bpy.ops.object.join()
prop=bpy.context.object
prop.name='Viaduct'
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
print('Triangles',sum(len(p.vertices)-2 for p in prop.data.polygons),'dimensions',prop.dimensions[:])
args.output.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(args.output.resolve()),export_format='GLB',
                         export_yup=True,use_selection=True,export_vertex_color='ACTIVE',
                         export_texcoords=False,export_animations=False,export_skins=False)
