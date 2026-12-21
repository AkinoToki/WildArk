"""Run on the R1 .blend, passing the R2 staging directory and a new .blend path."""
import json
from pathlib import Path
import sys
import bpy
from mathutils import Matrix

stage, dest = map(Path, sys.argv[sys.argv.index('--')+1:])
assert dest.resolve() != Path(bpy.data.filepath).resolve()
mesh = bpy.data.objects['WA_Admin'].data
assert [mat.name for mat in mesh.materials][1:] == ['Ink', 'Pewter', 'Inlay']
values = json.loads((stage / 'pin.json').read_text())
matrix = Matrix([values[i:i+4] for i in range(0, 16, 4)]).transposed()
axes = Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
matrix = axes.inverted() @ matrix @ axes
pin = {i for face in mesh.polygons if face.material_index for i in face.vertices}
assert pin.isdisjoint(i for face in mesh.polygons if not face.material_index for i in face.vertices)
for index in pin:
    vertex = mesh.vertices[index]
    vertex.co = matrix @ vertex.co
mesh.update()
atlas, = [image for image in bpy.data.images if image.filepath == '//Admin.webp']
pixels = (stage / 'Admin.webp').read_bytes()
atlas.unpack(method='REMOVE')
atlas.pack(data=pixels, data_len=len(pixels))
assert atlas.packed_file.data == pixels
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(dest.resolve()), compress=True, relative_remap=False)
bpy.ops.wm.open_mainfile(filepath=str(dest.resolve()))
atlas, = [image for image in bpy.data.images if image.filepath == '//Admin.webp']
assert atlas.packed_file.data == pixels and tuple(atlas.size)==(1024,1024)
print('Admin source verified',len(pin),len(pixels))
