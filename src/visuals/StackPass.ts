import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { PixelLayers } from './PixelLayers';

export function pixelGrid(width:number,height:number,bold:boolean){
  // Integral screen cells; crop the fractional cell at each outer edge.
  const pitch=Math.max(1,Math.round(height/(bold?235:355)),Math.ceil(Math.max(width,height)/960));
  return {width:Math.ceil(width/pitch),height:Math.ceil(height/pitch),pitch};
}

const fragment = `
  uniform sampler2D artwork, relief;
  uniform vec2 zParams, grid;
  uniform float pitch;
  float depthAt(vec2 uv) {
    return zParams.y/(2.*texture2D(relief,uv).r-1.+zParams.x);
  }
  void main(){
    vec2 cell=floor(gl_FragCoord.xy/pitch);
    vec2 px=1./grid;
    vec2 uv=(cell+.5)*px;
    vec2 dx=vec2(px.x,0.),dy=vec2(0.,px.y);
    float z=depthAt(uv);
    vec4 nearZ=vec4(depthAt(uv-dx),depthAt(uv+dx),depthAt(uv-dy),depthAt(uv+dy));
    vec4 gap=(nearZ-z)/max(.35,z*px.y*32.);
    float reach=1.-smoothstep(24.,65.,z);
    float silhouette=smoothstep(.5,2.,max(max(gap.x,gap.y),max(gap.z,gap.w)))*reach;
    float contact=smoothstep(.25,1.5,-min(gap.x+gap.y,gap.z+gap.w))*reach;
    vec3 linear=texture2D(artwork,uv).rgb;
    vec3 adjacent=.25*(texture2D(artwork,uv-dx).rgb+texture2D(artwork,uv+dx).rgb+
      texture2D(artwork,uv-dy).rgb+texture2D(artwork,uv+dy).rgb);
    vec3 high=max(adjacent-1.,vec3(0.));
    linear+=min(high*.08,vec3(.28));
    linear+=.038*sqrt(max(linear,vec3(0.)));
    gl_FragColor=vec4(linear,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 c=gl_FragColor.rgb;
    const vec3 L=vec3(.24,.65,.11);
    float y=dot(c,L);
    // Dark indigo linework, jade halftones and sun-warmed paper whites.
    float check=mod(cell.x+cell.y,2.)-.5;
    float tone=floor(clamp(y,0.,1.)*12.+.5+.26*check)/12.;
    vec3 ink=vec3(.081,.079,.157);
    vec3 base=mix(ink,vec3(.40,.49,.51),smoothstep(0.,.56,tone));
    base=mix(base,vec3(1.,.948,.795),smoothstep(.48,1.,tone));
    vec3 paint=mix(vec3(tone),base,.42)+1.14*(c-y);
    paint=mix(paint,vec3(.085,.076,.135),.18*contact+.55*silhouette);
    paint+=vec3(.13,.10,.051)*smoothstep(.5,2.,gap.w)*reach*max(.1,y);
    paint=max(paint,vec3(.052,.047,.092));
    gl_FragColor=vec4(floor(clamp(paint,0.,1.)*31.+.5)/31.,1.);
  }`;

/** Single scene render, one compact depth texture, no readback. */
export class StackPass{
  private readonly layers=new PixelLayers();
  private readonly size=new T.Vector2();
  private readonly target:T.WebGLRenderTarget;
  private readonly quad:FullScreenQuad;
  private readonly grid=new T.Vector2();
  private readonly zParams=new T.Vector2();
  private readonly pitch={value:1};
  constructor(hdr:boolean){
    this.target=new T.WebGLRenderTarget(1,1,{
      type:hdr?T.HalfFloatType:T.UnsignedByteType,
      minFilter:T.NearestFilter,magFilter:T.NearestFilter,
      depthTexture:new T.DepthTexture(1,1)
    });
    this.quad=new FullScreenQuad(new T.ShaderMaterial({
      uniforms:{artwork:{value:this.target.texture},relief:{value:this.target.depthTexture},
        grid:{value:this.grid},zParams:{value:this.zParams},pitch:this.pitch},
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:fragment,depthWrite:false,depthTest:false
    }));
  }
  render(renderer:T.WebGLRenderer,scene:T.Scene,view:T.PerspectiveCamera,player:T.Group,bold:boolean){
    renderer.getDrawingBufferSize(this.size);
    const {width,height,pitch}=pixelGrid(this.size.x,this.size.y,bold);
    this.target.setSize(width,height);
    this.grid.set(width,height);this.pitch.value=pitch;
    const m=view.projectionMatrix.elements;
    this.zParams.set(m[10],m[14]);
    const previous=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(this.target);
      this.layers.draw(scene,player,view,()=>renderer.render(scene,view));
    }finally{renderer.setRenderTarget(previous);}
    this.quad.render(renderer);
  }
  dispose(){
    this.layers.dispose();
    this.target.dispose();
    this.quad.material.dispose();
    this.quad.dispose();
  }
}
