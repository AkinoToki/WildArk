import * as T from 'three';
import type { House } from './VillagePlan';

export interface VillageLighting {
  uAtlas:{value:T.DataTexture};
  uSupply:{value:Float32Array};
  uDusk:{value:number};
  uWetness:{value:number};
  uTime:{value:number};
}

const lampVertex=`
  attribute vec3 aRoom;
  uniform float uSupply[20];
  uniform float uDusk, uViewportHeight;
  varying vec3 lighting;
  // Convert one metre into physical framebuffer pixels. Auto DPR, pixel
  // mode and zoom can otherwise hand a window over at the wrong distance.
  float scaleAt(float d){return .5*projectionMatrix[1][1]*uViewportHeight/max(d,1.);}
  float handoff(float d){return 1.-smoothstep(1.75,3.05,log2(max(.01,scaleAt(d))));}
`;
function geometry(xyz:number[],attrs:number[],normals?:number[]) {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('aRoom',new T.Float32BufferAttribute(attrs,3));
  if(normals)g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.computeBoundingSphere();
  g.boundingSphere!.radius+=2;
  return g;
}

/** Quads have their own room UV, but all rooms share one draw. Far lights
 * use one fixed-footprint sprite per window, independent of level of detail. */
export class VillageWindows {
  private vertices:number[]=[];
  private uv:number[]=[];
  private rooms:number[]=[];
  private index:number[]=[];
  private centres:number[]=[];
  private normals:number[]=[];
  private points:number[]=[];

  pane(h:House,slot:number,u:number,y:number,v:number,width:number,height:number,
       yaw=0,lantern=false) {
    const {x,z}=h.point(u,v);
    this.paneAt(x,h.y+y,z,h.yaw+yaw,slot,width,height,lantern);
  }

  paneAt(x:number,y:number,z:number,a:number,slot:number,width:number,height:number,lantern=true) {
    const s=Math.sin(a),c=Math.cos(a);
    const n=this.vertices.length/3;
    const room=(slot*7+this.centres.length*3+2)%16;
    const row=Math.floor(room/4), column=room%4;
    for(const [i,j] of [[0,0],[1,0],[0,1],[1,1]]) {
      const offset=(i-.5)*width;
      this.vertices.push(x+c*offset,y+(j-.5)*height,z-s*offset);
      this.uv.push((column+.04+.92*i)*.25,(row+.04+.92*j)*.25);
      this.rooms.push(slot,lantern?1:0,room);
    }
    this.index.push(n,n+1,n+2,n+2,n+1,n+3);
    this.centres.push(x+s*.19,y,z+c*.19);
    this.normals.push(s,0,c);
    this.points.push(slot,lantern?1:0,room);
  }

  assemble(uniforms:VillageLighting) {
    const uViewportHeight={value:720},viewport=new T.Vector4();
    const onBeforeRender=(renderer:T.WebGLRenderer)=>{
      uViewportHeight.value=renderer.getCurrentViewport(viewport).w;
    };
    const glass=geometry(this.vertices,this.rooms);
    glass.setIndex(this.index);
    glass.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    const windows=new T.Mesh(glass,new T.ShaderMaterial({
      uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),...uniforms,uViewportHeight},fog:true,
      vertexShader:lampVertex+`
        #include <fog_pars_vertex>
        varying vec2 vPane;
        void main(){
          vPane=uv;
          vec4 mvPosition=modelViewMatrix*vec4(position,1.);
          lighting=vec3(uSupply[int(aRoom.x)],aRoom.y,handoff(length(mvPosition.xyz)));
          gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader:`
        #include <fog_pars_fragment>
        varying vec3 lighting;
        varying vec2 vPane;
        uniform sampler2D uAtlas;
        uniform float uDusk,uWetness,uTime;
        void main(){
          vec4 room=texture2D(uAtlas,vPane);
          vec2 at=fract(4.*vPane);
          float open=mix(.41,.92,lighting.x);
          float lamp=max(lighting.y,1.-smoothstep(open-.09,open+.09,room.a));
          vec3 sky=mix(vec3(.096,.18,.23),vec3(.39,.52,.68),smoothstep(.25,1.,at.y));
          sky=mix(sky,vec3(.018,.048,.102),uDusk);
          vec3 glow=mix(room.rgb,vec3(1.,.53,.17),lighting.y);
          vec3 colour=sky*(.64+.48*room.r)+glow*uDusk*lamp*(1.-lighting.z)*mix(1.56,3.16,lighting.x);
          if(uWetness>.01){
            float tracks=sin((at.x+.012*sin(at.x*40.))*64.);
            float run=sin(.8*uTime+at.y*5.1+sin(45.*at.x)*6.3);
            colour+=vec3(.072,.115,.145)*uWetness*smoothstep(.78,.99,tracks)*smoothstep(.05,.94,run);
          }
          gl_FragColor=vec4(colour,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    windows.onBeforeRender=onBeforeRender;
    windows.name='Terrace mullions · room glass';
    const bulbs=new T.Points(geometry(this.centres,this.points,this.normals),new T.ShaderMaterial({
      uniforms:{...uniforms,uViewportHeight},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:lampVertex+`
        void main(){
          vec4 eye=modelViewMatrix*vec4(position,1.);
          float d=length(eye.xyz);
          float power=uSupply[int(aRoom.x)], threshold=.41+.51*power;
          float visible=smoothstep(.05,.39,dot(normalMatrix*normal,normalize(-eye.xyz)));
          float lit=max(aRoom.y,1.-smoothstep(threshold-.09,threshold+.09,(aRoom.z+.5)/16.));
          lighting=vec3(1.,.61,.26)*lit*uDusk*visible*handoff(d)*(.39+.5*power)*(1.-smoothstep(185.,655.,d));
          gl_PointSize=clamp(scaleAt(d),2.35,6.5);
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader:`
        varying vec3 lighting;
        void main(){
          vec2 p=gl_PointCoord*2.-1.;
          float bloom=max(0.,1.-dot(p,p));
          gl_FragColor=vec4(lighting,bloom*bloom);
          #include <colorspace_fragment>
        }`,
    }));
    bulbs.onBeforeRender=onBeforeRender;
    bulbs.name='Terrace mullions · distant lights';
    return {windows,bulbs};
  }
}
