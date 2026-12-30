import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { PixelLayers } from './PixelLayers';

export function pixelGrid(width:number,height:number,bold:boolean,peakWidth=width,peakHeight=height){
  // Integral screen cells; crop the fractional cell at each outer edge.
  // Lock pitch to the full Auto buffer. Otherwise lowering DPR may cross a
  // rounding threshold and actually increase the number of shaded cells.
  const pitch=Math.max(1,Math.round(peakHeight/(bold?235:355)),Math.ceil(Math.max(peakWidth,peakHeight)/960));
  return {width:Math.ceil(width/pitch),height:Math.ceil(height/pitch),pitch};
}

const vertexShader='void main(){gl_Position=vec4(position.xy,0.,1.);}';
const fragment = `
  // Offscreen targets skip Three's display transform. Use the same ACES
  // exposure as AtmosphereController, then paint in display space once.
  #include <tonemapping_pars_fragment>
  uniform sampler2D artwork, relief;
  uniform vec2 zParams, grid;
  float depthAt(vec2 uv) {
    return zParams.y/(2.*texture2D(relief,uv).r-1.+zParams.x);
  }
  void main(){
    vec2 px=1./grid;
    vec2 uv=gl_FragCoord.xy*px;
    vec2 dx=vec2(px.x,0.),dy=vec2(0.,px.y);
    float z=depthAt(uv);
    vec4 nearZ=vec4(depthAt(uv-dx),depthAt(uv+dx),depthAt(uv-dy),depthAt(uv+dy));
    vec4 gap=(nearZ-z)/max(.35,z*px.y*32.);
    float reach=1.-smoothstep(24.,65.,z);
    vec4 edge=smoothstep(vec4(.5),vec4(2.),gap);
    // Reduce outlines on isolated grass tips, keep the outline on solid shapes.
    float thin=max(min(edge.x,edge.y),min(edge.z,edge.w));
    float silhouette=max(max(edge.x,edge.y),max(edge.z,edge.w))*reach*(1.-.6*thin);
    float contact=smoothstep(.25,1.5,-min(gap.x+gap.y,gap.z+gap.w))*reach;
    vec3 linear=texture2D(artwork,uv).rgb;
    mat4 neighbors=mat4(texture2D(artwork,uv-dx),texture2D(artwork,uv+dx),
                        texture2D(artwork,uv-dy),texture2D(artwork,uv+dy));
    // Average only coplanar samples. Clamp bright outliers near lamps and fire.
    vec4 weight=1.-smoothstep(vec4(.04),vec4(.24),abs(gap));
    vec3 local=(neighbors*weight).rgb/max(1.,dot(weight,vec4(1.)));
    linear+=clamp(local-linear,-linear,linear+.06)*mix(.10,.32,smoothstep(5.,36.,z));
    vec3 high=max((neighbors*vec4(.25)).rgb-1.,vec3(0.));
    linear+=min(high*.065,vec3(.22));
    linear+=.052*sqrt(max(linear,vec3(0.)));
    vec3 c=sRGBTransferOETF(vec4(ACESFilmicToneMapping(linear),1.)).rgb;
    float y=dot(c,vec3(.24,.65,.11));
    // Preserve tonal steps on nearby surfaces. Let distant haze and clouds
    // retain a smooth gradient with no screen-space checker pattern.
    float tone=mix(y,floor(y*16.+.5)/16.,.12+.66*reach);
    vec3 ink=vec3(.10,.105,.183);
    vec3 base=mix(ink,vec3(.40,.49,.51),smoothstep(0.,.56,tone));
    base=mix(base,vec3(1.,.948,.795),smoothstep(.48,1.,tone));
    vec3 paint=mix(vec3(tone),base,.40)+1.10*(c-y);
    paint=mix(paint,vec3(.097,.10,.17),.13*contact+.46*silhouette);
    paint+=vec3(.16,.125,.064)*edge.w*reach*(1.-.65*thin)*max(.25,y);
    paint=max(paint,vec3(.065,.065,.115));
    gl_FragColor=vec4(mix(paint,floor(paint*31.+.5)/31.,reach),1.);
  }`;

// Enlarge display-ready cells by an integer factor without a second color transform.
const enlarge = `
  uniform sampler2D cells;
  uniform float pitch;
  uniform vec2 crop;
  void main(){
    gl_FragColor=texelFetch(cells,ivec2((gl_FragCoord.xy+crop)/pitch),0);
  }`;
/** Single scene render, one compact depth texture, no readback. */
export class StackPass{
  private readonly layers=new PixelLayers();
  private readonly size=new T.Vector2();
  private readonly target:T.WebGLRenderTarget;
  private readonly cells=new T.WebGLRenderTarget(1,1,{
    depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter
  });
  private readonly crop=new T.Vector2();
  private readonly quad:FullScreenQuad;
  private readonly display:FullScreenQuad;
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
        grid:{value:this.grid},zParams:{value:this.zParams}},
      vertexShader,fragmentShader:fragment,toneMapped:false,depthWrite:false,depthTest:false
    }));
    this.display=new FullScreenQuad(new T.ShaderMaterial({
      uniforms:{cells:{value:this.cells.texture},pitch:this.pitch,crop:{value:this.crop}},
      vertexShader,fragmentShader:enlarge,toneMapped:false,depthWrite:false,depthTest:false
    }));
  }
  render(renderer:T.WebGLRenderer,scene:T.Scene,view:T.PerspectiveCamera,player:T.Group,bold:boolean,maxDpr?:number){
    renderer.getDrawingBufferSize(this.size);
    const peak=maxDpr ? renderer.getSize(this.grid).multiplyScalar(maxDpr).floor() : this.size;
    const {width,height,pitch}=pixelGrid(this.size.x,this.size.y,bold,peak.x,peak.y);
    this.target.setSize(width,height);
    this.cells.setSize(width,height);
    this.crop.set(Math.floor((width*pitch-this.size.x)/2),Math.floor((height*pitch-this.size.y)/2));
    this.grid.set(width,height);this.pitch.value=pitch;
    const m=view.projectionMatrix.elements;
    this.zParams.set(m[10],m[14]);
    const previous=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(this.target);
      this.layers.draw(scene,player,view,()=>renderer.render(scene,view));
      renderer.setRenderTarget(this.cells);
      this.quad.render(renderer);
    }finally{renderer.setRenderTarget(previous);}
    this.display.render(renderer);
  }
  dispose(){
    this.layers.dispose();
    this.target.dispose();
    this.cells.dispose();
    this.display.material.dispose();
    this.display.dispose();
    this.quad.material.dispose();
    this.quad.dispose();
  }
}
