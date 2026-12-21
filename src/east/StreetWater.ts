import { Vector4, type Vector3 } from 'three';

const lifetime = .92;
const stride = .91;

/** A few recent foot contacts for shallow water. No rigid bodies, references
 * to the camera, game clocks or saved state are retained. */
export class StreetWater {
  readonly actor = new Vector4(0,0,0,0);
  readonly steps = Array.from({length: 4},()=>new Vector4(0,0,0,0));
  private distance = 0;
  private cursor = 0;

  update(dt: number, point: Vector3 | null, moving: boolean) {
    const actor = this.actor;
    if (!point) {
      actor.w = 0;
      this.clear();
      return;
    }
    const dx = point.x - actor.x, dz = point.z - actor.z;
    const travel = Math.hypot(dx,dz);
    const reset = !actor.w || travel > 2.4 || !moving;
    const landing = actor.y > .16 && point.y <= .16;
    actor.set(point.x,point.y,point.z,1);
    // Entering a new view or resetting the arena must not draw a splash.
    if (reset) {
      this.clear();
      return;
    }
    for (const step of this.steps) {
      step.z += dt;
      if (step.z >= lifetime) step.w = 0;
    }
    if (Math.abs(point.y) > .16) {
      this.distance = 0;
      return;
    }
    this.distance += travel;
    if (this.distance < stride && !landing) return;
    this.distance = landing ? 0 : this.distance % stride;
    const lateral = (.12 / Math.max(.02,travel)) * (this.cursor % 2 ? -1 : 1);
    this.steps[this.cursor].set(point.x-dz*lateral,point.z+dx*lateral,0,landing ? 1 : .74);
    this.cursor = (this.cursor + 1) % this.steps.length;
  }

  private clear() {
    this.distance = 0;
    this.cursor = 0;
    for (const step of this.steps) step.w = 0;
  }
}

// All wet surfaces in the active east line sample the same four contacts.
export const streetWater = new StreetWater();
export const streetUniforms = {
  wetActor: { value: streetWater.actor },
  wetSteps: { value: streetWater.steps },
};

export const shallowWater = `
  // Sparse rings break up a sheet of reflected sky. Keep radii in world units,
  // and fade when a projected arc would be narrower than one pixel.
  float showerRings(vec2 point, float clock, out vec2 slope) {
    vec2 cell = point * 1.43;
    vec2 key = floor(cell);
    vec3 h = fract(vec3(key.xyx)*vec3(.115,.132,.171));
    h += dot(h,h.zxy+29.41);
    h = fract((h.xxy+h.yzx)*h.zyx);
    vec2 delta = fract(cell)-.5-.32*(h.xy-.5);
    float r = length(delta);
    float t = fract(clock * (.91+.33*h.x) + h.z);
    float radius = .33*t;
    float footprint = min(.37,length(fwidth(cell)));
    float width = .012+.37*footprint;
    float crest = 1.-smoothstep(0.,width,abs(r-radius));
    float wake = 1.-smoothstep(0.,width,abs(r-radius+.054));
    float contrast = smoothstep(.0,.08,t)*(1.-smoothstep(.38,.96,t))
                   *(1.-smoothstep(.026,.179,footprint));
    slope = (crest-wake*.54)*contrast*delta/max(.001,r);
    float brokenArc = smoothstep(.08,.77,.53+.31*sin(delta.x*15.+h.x*6.28)+.27*sin(delta.y*26.+h.y*6.28));
    return crest * contrast * brokenArc * (.25+.75*h.y);
  }

  uniform vec4 wetActor;
  uniform vec4 wetSteps[4];
  // Reflection of a soft silhouette on an irregular, shallow film. Project
  // the surface ray onto the traveller's height, never onto the screen.
  float reflectedFigure(vec3 point, vec3 bounce, float grain) {
    if(wetActor.w<.5 || abs(point.y-wetActor.y)>2.2) return 0.;
    vec3 delta = wetActor.xyz-point;
    float range = dot(delta.xz,bounce.xz) / max(dot(bounce.xz,bounce.xz),.02);
    if (range < 0. || range > 6.) return 0.;
    float height = bounce.y*range-delta.y;
    float lateral = length(delta.xz-range*bounce.xz);
    float width = .164+.113*smoothstep(.31,.69,height)+.073*smoothstep(1.02,1.42,height);
    float blur = .042+.074*range;
    float falloff = (1.-smoothstep(1.48,1.9,height))*smoothstep(-.09,.08,height);
    return falloff * (1.-smoothstep(width-blur,width+blur,lateral+.11*(grain-.5)))
                   * (1.-smoothstep(2.6,5.6,range));
  }
  // The contact disc is on the physics floor. A film, a paving tile
  // or the very edge of a rail can sit just above it. Recover the small
  // patch of shade at boot level, only while the feet touch this surface.
  float wetContact(vec3 point) {
    if (wetActor.w<.5) return 0.;
    vec3 d=wetActor.xyz-point;
    float ground=1.-smoothstep(.075,.32,abs(d.y));
    vec2 q=d.xz*vec2(1.,1.22);
    float r2=dot(q,q);
    return ground*(.55*exp(-8.2*r2)+.28*exp(-1.7*r2));
  }
  float footWake(vec2 point, out vec2 normalChange) {
    normalChange = vec2(.0);
    float crest = 0.;
    for(int i=0; i<4; i++) {
      vec4 mark = wetSteps[i];
      if(mark.w<=0.) continue;
      vec2 delta = point - mark.xy;
      float r = length(delta);
      float age = mark.z / ${lifetime.toFixed(2)};
      float phase = r-(.065+age*.79);
      float mask = mark.w*(1.-age)*(1.-smoothstep(.0,.13,abs(phase+.03)));
      normalChange += delta/max(r,.01)*mask*sin(phase*48.);
      crest += mask*(1.-smoothstep(.0,.032,abs(phase)));
    }
    return min(1.,crest);
  }
`;
