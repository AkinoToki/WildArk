import ts from 'typescript';
import type { Plugin } from 'vite';

// Keep every newline (preprocessor, Three includes and compiler diagnostics).
// Strip indentation and complete // comment lines within a static span.
// Leave block comments, line continuations and escaped strings untouched.
const keep = /\\|\/\*|\*\/|copyright|license|SPDX/i;
function compact(source: string): string {
  const lines = source.replace(/\n[ \t]*(?:\/\/(?![!@#])[^\r\n]*(?=\r?\n))?/g, '\n');
  // Limit token packing to GLSL statements. Never merge operators, cross a
  // newline, or collapse the whitespace that distinguishes macro forms.
  return lines.replace(/[^\r\n]+/g, line => {
    if (line.includes('#') || line.includes('//') || !line.includes(';')) return line;
    return line.replace(/([,;(])[ \t]+/g, '$1')
      .replace(/[ \t]+([,;)])/g, '$1')
      .replace(/([\w\]])[ \t]+=[ \t]+/g, '$1=');
  });
}

const declaration = /^\s*(?:(?:uniform|varying|attribute)\s+\w+\s+\w+|(?:vec[234]|float|void)\s+\w+\s*[;(=,]|#include\s+<\w+>)/m;

/** Vite supplies raw GLSL as an export string. For embedded GLSL edit just
 * the template's literal pieces, never user-facing strings or expressions. */
export function packShaders(code: string, id: string, root: string): string | undefined {
  const raw = id.endsWith('.glsl?raw');
  const src = root + '/src/';
  if (!id.startsWith(src)) return;
  const embedded = /^(visuals|sandbox)\/.*\.ts$/.test(id.slice(src.length));
  if (!raw && !(embedded && declaration.test(code))) return;

  const file = ts.createSourceFile(id, code, ts.ScriptTarget.Latest);
  let output = '', cursor = 0;
  function edit(node: ts.Node, value: string) {
    output += code.slice(cursor, node.getStart(file)) + value;
    cursor = node.end;
  }
  function visit(node: ts.Node) {
    if (raw && ts.isExportAssignment(node) && ts.isStringLiteral(node.expression)) {
      if (!keep.test(node.expression.text)) edit(node.expression, JSON.stringify(compact(node.expression.text)));
    } else if (ts.isTaggedTemplateExpression(node)) {
      return;
    } else if (ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const parts = ts.isTemplateExpression(node) ? [node.head, ...node.templateSpans.map(s => s.literal)] : [node];
      if (parts.some(p => declaration.test(p.text)) && !keep.test(node.getText(file))) {
        for (const part of parts) edit(part, compact(part.getText(file)));
      }
    } else ts.forEachChild(node, visit);
  }
  visit(file);
  if (cursor) return output + code.slice(cursor);
}

export function shaderSources(): Plugin {
  let root: string;
  return {
    name: 'wildark-shader-sources',
    apply: 'build',
    enforce: 'pre',
    configResolved(config) { root = config.root; },
    transform(code, id) { return packShaders(code, id, root); },
  };
}
