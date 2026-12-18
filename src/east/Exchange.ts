import * as THREE from 'three';
import { fieldHorizon, fieldWeather } from '../visuals/WeatherGround';
import { EAST_WALL } from './Bounds';

// An abandoned telephone exchange on the next block across the gorge. The
// street frames these staggered silhouettes. All four sides have depth and
// the towers stay put when the viewer flies up past the deck.
export function exchange(parent:THREE.Group, light:{value:number}) {
  const xyz:number[]=[],tint:number[]=[];
  const box=new THREE.BoxGeometry(), index=box.index!;
  const vertex=new THREE.Vector3();
  // Set back one block so this distant, translucent layer cannot wash
  // over the solid service towers along the new waterfront.
  const origin=EAST_WALL+32;
  function block(x:number,z:number,y:number,w:number,d:number,h:number,value:number) {
    for(let i=0;i<index.count;i++){
      vertex.fromBufferAttribute(box.attributes.position,index.getX(i));
      xyz.push(origin+x+w*vertex.x,y+h*vertex.y,z+d*vertex.z);
      tint.push(value);
    }
  }
  // Positive values select the recessed window field. The roof machinery,
  // broken belt courses and exposed cores carry only a flat wash.
  for(const [x,z,h,w,d,tone] of [
    [30,10,37,10,11,.84],[43,22,29,12,9,.92],
    [22,32,45,10,11,.69],[38,43,32,11,9,.94],
  ]){
    block(x,z,h/2,d,w,h,tone);
    block(x-.82,z+w*.37,h*.5+1,d*.97,w*.17,h+1.75,-.93);
    block(x-1,z-1,h+.78,d*.52,w*.55,1.75,-.64);
    block(x-.62,z+1,h+2.9,.17,.17,5,-.32);
    for(let y=5;y<h;y+=9)block(x,z,y,d+.46,w+.38,.42,-.92);
  }
  // One half of the overhead service link has dropped away.
  block(31,17,24,3,5.6,1.1,-.48);
  block(31,17,26.6,3,5.6,.26,-.61);
  for(const z of [15,17.2,19.4])block(29.72,z,25,.25,.25,3.25,-.58);
  box.dispose();
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('wash',new THREE.Float32BufferAttribute(tint,1));
  geometry.computeVertexNormals();
  const mat=new THREE.ShaderMaterial({
    uniforms:{horizon:fieldHorizon,weather:fieldWeather,light},
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute float wash;
      varying vec3 site;
      varying float shade;
      void main(){
        site=position;
        shade=wash*(1.+.19*normal.z+.22*normal.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(site,1.);
      }`,
    fragmentShader:`
      uniform vec3 horizon;
      uniform vec4 weather;
      uniform float light;
      varying vec3 site;
      varying float shade;
      void main(){
        vec2 cell=vec2((site.x+site.z)*.65,site.y*.37);
        vec2 edge=min(.31,fwidth(cell.x)+.01)*vec2(1.,.66);
        vec2 panel=1.-smoothstep(vec2(.31,.32)-edge,vec2(.31,.32)+edge,abs(fract(cell)-.5));
        float panes=panel.x*panel.y*step(0.,shade);
        float speck=fract(17.9*fract(dot(floor(cell),vec2(.319,.421))));
        vec3 sky=horizon*vec3(.65,.79,.99);
        vec3 ink=sky*abs(shade)*(.57-panes*(.5-.4*speck));
        ink+=panes*step(.975,speck)*(1.-light)*vec3(.44,.23,.081);
        float reach=distance(cameraPosition,site);
        float air=.14+.44*smoothstep(20.,156.,reach)+.18*weather.z;
        float valley=1.-smoothstep(5.,27.,site.y);
        vec3 color=mix(ink,sky,min(1.,air+.23*valley));
        float fade=1.-smoothstep(70.,81.,distance(cameraPosition,vec3(121.,6.,23.)));
        gl_FragColor=vec4(color,fade*smoothstep(1.,16.,site.y));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const city=new THREE.Mesh(geometry,mat);
  city.name='断环高架 · 旧城交换局';
  city.renderOrder=-1;
  parent.add(city);
}
