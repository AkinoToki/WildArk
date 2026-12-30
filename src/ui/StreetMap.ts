// A schematic of built landmarks, never a completion or inventory check.
export function streetMap(active:'steps'|'repair'|'crate'|'bypass'){
  const nodes=[['steps',48,'西侧踏板'],['bypass',126,'过街口'],['repair',226,'暖窗检修台'],['crate',330,'东巷挡板']] as const;
  return `<svg width="100%" viewBox="0 0 380 51" role="img" aria-label="旧轨从西向东，已标出${nodes.find(n=>n[0]===active)?.[2]}" style="display:block;max-width:470px;margin:8px auto;background:#0b2028">
    <path stroke="#647c80" d="M12 15H368M12 19H368"/>
    ${nodes.map(([id,x,label])=>`<g fill="${id===active?'#ffda65':'#a7c0c6'}"><circle cx="${x}" cy="17" r="${id===active?7:3}"/>
    <text x="${x}" y="41" text-anchor="middle" font-size="13">${label}</text></g>`).join('')}</svg>`;
}
