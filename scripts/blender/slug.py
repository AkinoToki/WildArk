"""Build the +Z patrol slug and its contact-preserving pedal wave from the supplied FBX."""
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix

source, output = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(Path(source).resolve()), use_image_search=False)
slug, = [o for o in bpy.context.scene.objects if o.type == 'MESH']
mesh = slug.data
slug.name = mesh.name = 'Crawler'
mesh.materials[0].name = 'Carapace'
# Centre the fleshy foot, not the asymmetrical horns. The face points
# down Blender -Y (glTF +Z). Bake the FBX axis conversion before posing.
mesh.transform(Matrix.Scale(1.23, 4) @ Matrix.Translation((.01, -.096, 0)) @ slug.matrix_world)
slug.matrix_world = Matrix.Identity(4)
slug.shape_key_add(name='Basis')
sine, cosine, fold = [slug.shape_key_add(name=name) for name in ('WaveSin','WaveCos','Fold')]

def smooth(a, b, v):
    u = max(0, min(1, (v-a)/(b-a)))
    return u*u*(3-2*u)

for vertex in mesh.vertices:
    i = vertex.index
    x, y, h = vertex.co
    # Quadrature waves travel along the sole. Preserve a central contact
    # patch and bound the whole downward excursion by the resting height.
    soft = 1-smooth(.042, .205, h)
    rim = smooth(.08,.36,math.hypot(x,y))
    phase = 8.6*y + 1.35*x
    for key, angle in ((sine, phase), (cosine, phase + math.pi/2)):
        swell = soft*math.sin(angle)
        key.data[i].co = (x*(1+.115*swell), y+.046*soft*math.cos(angle),
                          h+min(.035,.86*max(0,h))*rim*swell)
    # Wind-up sinks the rigid plates together and splays the foot.
    shell = smooth(.0,.273,h)
    fold.data[i].co = (x*(1+.14*soft), y+.093*shell, h-.113*shell)

bpy.ops.export_scene.gltf(filepath=str(Path(output).resolve()), export_format='GLB',
    export_animations=False, export_morph=True, export_try_sparse_sk=False, export_morph_normal=False, export_tangents=True)
