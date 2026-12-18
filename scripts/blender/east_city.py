"""Bake a small, deterministic list of skyline lots from the supplied city nodes.

blender -b -t 2 --factory-startup --disable-autoexec /path/to/城市节点.blend \
  --python-exit-code 1 -P scripts/blender/east_city.py -- src/east/CityLots.json
Only evaluated instance transforms are needed. The source file stays untouched.
"""
import json
import sys
from pathlib import Path
import bpy

BANDS = ('city.002', 'city', 'city.001')  # radii 5, 10 and 15
TYPES = ('building01', 'building01.001', 'building01.002')


def collect():
    for inst in bpy.context.evaluated_depsgraph_get().object_instances:
        if not inst.is_instance or inst.object.name not in TYPES:
            continue
        band = BANDS.index(inst.parent.modifiers[0].node_group.name)
        form = TYPES.index(inst.object.name)
        m = inst.matrix_world
        sx, sy, sz = m.to_scale()
        x, y, _ = m.translation
        # Three's ground is XZ. Move the node centre across the water.
        x, z = round(213 + x*12, 1), round(93 - y*12, 1)
        w, d = round(48*sx, 1), round(46*sy, 1)
        # Protect the whole playable rectangle and the view north through
        # the white orbital arch. Leave room for the old exchange at +X.
        if z-d/2 < 78 and x-w/2 < 225:
            continue
        if z-d/2 < -50 or x-w/2 < 42:
            continue
        if z < 54 and x-w/2 < 247:
            continue
        if x > 353 or z > 218:
            continue
        # A lower waterfront, taller core. Preserve the source height
        # variation and quantize to whole floors, including a buried plinth.
        back = min(1, max(0, max(z-78, x-225)/76))
        floors = max(4, round(2 + min(1.36,sz)*(8+6*back)))
        yield [x,z,w,d,floors,form,band]


def select(candidates):
    lots = []
    for lot in sorted(candidates, key=lambda v: (-v[4], v[0], v[1])):
        x,z,w,d = lot[:4]
        if all(abs(x-a) > (w+c)/2+1.8 or abs(z-b) > (d+e)/2+1.8
               for a,b,c,e,*_ in lots):
            lots.append(lot)
    return sorted(lots)


if __name__ == '__main__':
    target = Path(sys.argv[sys.argv.index('--')+1])
    candidates = list(collect())
    lots = select(candidates)
    assert lots and {p[6] for p in lots} == {0,1,2}
    target.write_text('[\n'+',\n'.join(json.dumps(lot,separators=(',',':')) for lot in lots)+'\n]\n')
    print(len(candidates),'coastal candidates,',len(lots),'distinct skyline lots')
