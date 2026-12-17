import { CanvasTexture } from 'three';

// Four different bough silhouettes, with a gutter between them for mipmaps.
// The data channels are pigment, light on the upper fold, and transmitted light.
export function leafBrush() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  let seed = 719;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const ink = (tone:number, edge:number, thin:number) =>
    `rgb(${Math.round(255*tone)},${Math.round(255*edge)},${Math.round(255*thin)})`;

  function blade(x:number, y:number, angle:number, length:number, tone:number, light:number) {
    const w = length*(.18+.16*rand()), bend = w*(rand()-.5);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    // Two unequal planes share the curved midrib. A flick at the tip breaks
    // the outline even on the underside of a branch.
    for (const sign of [1,-1]) {
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.quadraticCurveTo(.32*length,bend+sign*w*1.56,.71*length,bend+sign*w*.42);
      ctx.lineTo(length, bend*1.62);
      ctx.quadraticCurveTo(length*.56,bend*.26,0,0);
      ctx.fillStyle = ink(tone*(sign>0?.83:1),light*(sign>0?.24:1),.78+.19*rand());
      ctx.fill();
    }
    ctx.restore();
  }

  for (let shape=0;shape<4;shape++) {
    ctx.save();
    ctx.translate(256+(shape%2)*512,256+Math.floor(shape/2)*512);
    ctx.scale(.98,shape===1?.77:.96);
    // Dark masses behind the leaf sprays keep the recesses quiet at a distance.
    for (let i=0;i<(shape===3 ? 4 : 10);i++) {
      const a = i*2.4;
      const x = Math.cos(a)*97*rand(), y = Math.sin(a)*81*rand();
      ctx.beginPath();
      ctx.ellipse(x,y,47+rand()*42,29+rand()*30,-.02-rand()*.46,0,Math.PI*2);
      ctx.fillStyle = ink(.20-.0009*y+rand()*.14,0,0);
      ctx.fill();
    }
    const count = shape===3 ? 15 : shape===2 ? 23 : 29;
    for (let i=0;i<count;i++) {
      const a = i*2.4+shape+.24*rand();
      const spread = (i < 16 ? 1 : .68)*(.72+.28*rand());
      const x = 174*Math.cos(a)*spread;
      const y = 144*Math.sin(a)*spread-x*.16;
      const slope = -.06-.31*rand(), light = .45-y/390;
      const tone = .12+.45*light+rand()*.26;
      const shine = Math.max(0, (light+rand()*.62-.69)*1.1);
      // Short woody forks and paired leaves emerge through holes in the wash.
      const sign = x<0 ? -1 : 1;
      const baseX = x*.54-sign*17, baseY = y*.42+22;
      ctx.strokeStyle = ink(.09,0,0);
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(baseX,baseY);
      ctx.quadraticCurveTo(x-sign*24,y-slope*sign*27,x,y);
      ctx.stroke();
      for (let j=0;j<8;j++) {
        const t = (.67+j)*.13;
        const u = 1-t;
        const px = u*u*baseX+2*t*u*(x-sign*24)+t*t*x;
        const py = u*u*baseY+2*t*u*(y-slope*sign*27)+t*t*y;
        const angle = slope + (sign<0 ? Math.PI : 0) + (j%2===0?1:-1)*(.46+.87*rand())*sign;
        blade(px,py,angle,(42+rand()*31)*(1-.38*t),tone*(.86+.16*rand()),shine);
      }
      blade(x,y,slope+(sign<0?Math.PI:0),33+rand()*20,tone,shine);
    }
    ctx.restore();
  }
  const map = new CanvasTexture(canvas);
  map.name = 'Leaf sprays · fold and transmission';
  map.anisotropy = 2;
  return map;
}
