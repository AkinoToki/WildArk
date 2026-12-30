import * as T from 'three';

// One draw for all physical lenses and their screen-facing fallbacks.
// Normalising by the active viewport also handles DPR, the pixel-art pass,
// offscreen views and focal length changes without re-batching the grid.
export function signalLamps(capacity:number) {
  const box=new T.BoxGeometry();
  const xyz=box.getAttribute('position');
  const k=xyz.count;
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    ...xyz.array,-.5,-.5,0,.5,-.5,0,-.5,.5,0,.5,.5,0,
  ],3));
  geometry.setAttribute('billboard',new T.BufferAttribute(new Uint8Array(k+4).fill(1,k),1));
  geometry.setIndex([...box.index!.array,k,k+1,k+2,k+2,k+1,k+3]);
  box.dispose();

  const viewport=new T.Vector4(0,0,1,1);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),uViewport:{value:viewport}},
    vertexShader:`
      #include <fog_pars_vertex>
      attribute float billboard;
      uniform vec4 uViewport;
      varying vec4 vLight;
      varying vec3 vStamp;
      void main() {
        vec4 center=modelViewMatrix*instanceMatrix[3];
        vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        float pixels=.5*uViewport.w*projectionMatrix[1][1]/max(.01,-center.z);
        // Log-distance hand-off: start before a lens is three pixels
        // high, replace it entirely by the time it reaches one pixel.
        float px=pixels*min(size.x,size.y);
        float farWeight=1.-smoothstep(.0,1.65,log2(max(.001,px)));
        float strength=1.-smoothstep(410.,645.,length(center.xyz));
        vec4 mvPosition=modelViewMatrix*instanceMatrix*vec4(position,1.);
        vStamp=vec3(position.xy*2.,billboard);
        vLight=vec4(instanceColor,(1.-farWeight)*strength);
        gl_Position=projectionMatrix*mvPosition;
        if(billboard>.5){
          // The four small waist gauges fade away. Keep a single light
          // on the core and on every station, generator, tower and pylon.
          float beacon=step(.1,min(size.x,size.z));
          vLight.a=farWeight*strength*beacon;
          float diameter=clamp(2.95+px,3.25,6.1);
          center.z+=.53*size.z;
          gl_Position=projectionMatrix*center;
          gl_Position.xy+=vStamp.xy*diameter/uViewport.zw*gl_Position.w;
        }
        if(vLight.a<=.001)gl_Position=vec4(0.,0.,2.,1.);
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      #include <fog_pars_fragment>
      varying vec4 vLight;
      varying vec3 vStamp;
      void main(){
        gl_FragColor=vLight;
        #include <colorspace_fragment>
        if(vStamp.z>.5){
          float disc=clamp(1.-dot(vStamp.xy,vStamp.xy),0.,1.);
          gl_FragColor.a*=disc*disc;
        } else {
          #include <fog_fragment>
        }
      }
    `,
  });
  const lamps=new T.InstancedMesh(geometry,material,capacity);
  lamps.name='Power signals';
  lamps.count=0;
  lamps.visible=false;
  lamps.frustumCulled=false;
  lamps.onBeforeRender=renderer=>{renderer.getCurrentViewport(viewport);};
  return lamps;
}
