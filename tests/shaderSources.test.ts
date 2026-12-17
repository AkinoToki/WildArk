import { describe, expect, it } from 'vitest';
import { packShaders, shaderSources } from '../scripts/shader-sources';

const shader = [
  '',
  '    // Cloud detail',
  '    uniform vec3 light;',
  '      #if HAS_SHADOW',
  '      #include <shadowmap_pars_fragment>',
  '      #endif',
  '    void main(){',
  '      gl_FragColor = vec4(light, 1.); // leave my newline',
  '    }',
  '',
].join('\n');
const path = '/app/src/visuals/Sky.ts';
const packed = shader.split('\n').map(line => line.includes('Cloud detail') ? '' : line.trim()).join('\n');

describe('production shader packing', () => {
  it('preserves directives, line numbers, boundary newlines and non-shader strings', () => {
    const text = 'const hint = `\n  // try this\n  stand on the tower\n`;\n';
    expect(packShaders(text + 'const sky = `' + shader + '`;\n',path,'/app'))
      .toBe(text + 'const sky = `' + packed + '`;\n');
  });

  it('trims the static spans only, leaving interpolated expressions and nested strings intact', () => {
    const expression = '${enabled ? `\n  uniform vec3 sun;\n` : " " }';
    const input = 'const x = `' + shader + expression + shader + '`;';
    expect(packShaders(input,path,'/app')).toBe('const x = `' + packed + expression + packed + '`;');
  });

  it('compacts a Vite raw shader export without losing CRLFs', () => {
    const raw = (s: string) => 'export default ' + JSON.stringify(s.replaceAll('\n','\r\n')) + ';';
    expect(packShaders(raw(shader), '/app/src/visuals/Cloud.glsl?raw', '/app')).toBe(raw(packed));
  });

  it('packs statement separators without joining operators or changing macros and inline comments', () => {
    const common = [
      '#define GLOW ( a, b );',
      'float c = a; // keep, this',
    ];
    const raw = (line: string) => 'export default ' + JSON.stringify([...common,line].join('\r\n')) + ';';
    expect(packShaders(raw('vec3 color = vec3( a, b, c );  float t = a + +b - -c;'),
      '/app/src/visuals/Sky.glsl?raw','/app')).toBe(raw('vec3 color=vec3(a,b,c);float t=a + +b - -c;'));
  });

  it('retains the expression boundary and whitespace between interpolated tokens', () => {
    const input = 'const code = `\nfloat a = 1.; float x = call( a, ${scale} ); ${type} name = x;`;';
    expect(packShaders(input,path,'/app')).toBe('const code = `\nfloat a=1.;float x=call(a,${scale});${type} name=x;`;');
  });

  it('skips dependencies, tags, UI, escaped lines and sources with license notices', () => {
    expect(shaderSources().apply).toBe('build');
    for (const id of ['/app/node_modules/three/src/visuals/Foo.ts','/app/src/ui/Hint.ts']) {
      expect(packShaders('const x = `' + shader + '`;',id,'/app')).toBeUndefined();
    }
    expect(packShaders('const x = tag`' + shader + '`;', path, '/app')).toBeUndefined();
    for (const guard of ['// Copyright author\n','/* block\n  // end */','/* ${value}\n  // end */','  #define a \\\n  b']) {
      const src = 'const x = `' + shader + guard + '`;';
      expect(packShaders(src,path,'/app') ?? src).toBe(src);
    }
  });
});
