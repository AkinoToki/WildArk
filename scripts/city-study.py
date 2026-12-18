"""Pack four same-camera captures into one offline HTML art review.

python city-study.py BASE MASS GRID PAINT OUT.html '5=倒悬街谷' '8=白汀湾'
Requires Pillow when packing. The resulting viewer only needs a browser.
"""
import argparse
import base64
import io
import json
import math
from pathlib import Path

from PIL import Image


def encode(path, size):
    with Image.open(path) as image:
        if image.size != size:
            raise ValueError(f'{path}: expected {size}, got {image.size}')
        stream = io.BytesIO()
        image.save(stream, 'WEBP', quality=96, method=4, exact=True)
    return 'data:image/webp;base64,' + base64.b64encode(stream.getvalue()).decode('ascii')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directories', type=Path, nargs=4, metavar='STAGE')
    parser.add_argument('output', type=Path)
    parser.add_argument('scenes', nargs='*', metavar='ID=LABEL')
    args = parser.parse_args()
    data = [json.loads((p / 'metrics.json').read_text(encoding='utf-8')) for p in args.directories]
    for group, name in zip(data[1:], ('mass','grid','paint')):
        if group.get('city') != name:
            parser.error(f'Expected {name} capture in this slot')
    if any(batch.get('browser') != data[0].get('browser') for batch in data[1:]):
        parser.error('Use the same browser build for all four passes')
    conditions = data[0]['conditions']
    size = (conditions['width'], conditions['height'])
    keys = ('width', 'height', 'time', 'weather', 'gi', 'software')
    for directory, batch in zip(args.directories, data):
        for key in keys:
            if conditions[key] != batch['conditions'][key]:
                parser.error(f'{directory} has different conditions ({key})')

    shots = []
    for item in args.scenes or list(data[0]['frames']):
        key, _, name = item.partition('=')
        if key in ('', '.', '..') or '/' in key or '\\' in key:
            parser.error('Expected a scene name, not a file path')
        if any(key not in b['frames'] for b in data):
            parser.error(f'{key}: missing scene in metrics.json')
        baseline = data[0]['frames'][key]
        frames = []
        for directory, batch in zip(args.directories, data):
            frame = batch['frames'][key]
            for field in ('position', 'view'):
                a, b = baseline[field], frame[field]
                if len(a) != len(b) or not all(math.isclose(x,y,abs_tol=1e-6) for x,y in zip(a,b)):
                    parser.error(f'{directory}/{key}: camera mismatch ({field})')
            frames.append(dict(calls=frame['calls'], triangles=frame['triangles'],
                               src=encode(directory / (key+'.png'), size)))
        shots.append(dict(name=name or key, frames=frames))
    if not shots:
        parser.error('No scenes')
    packaged = json.dumps(dict(conditions=conditions,shots=shots), ensure_ascii=False,
                          separators=(',', ':')).replace('<', r'\u003c')
    template = Path(__file__).with_name('city-study.html').read_text(encoding='utf-8')
    out = template.replace('<!--CAPTURES-->', packaged)
    args.output.write_text(out, encoding='utf-8')
    print(f'{len(shots)} shots {size[0]}×{size[1]} · {args.output} {args.output.stat().st_size/1048576:.2f} MiB')


if __name__ == '__main__':
    main()
