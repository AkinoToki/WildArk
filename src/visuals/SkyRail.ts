import * as THREE from 'three';

// A shattered orbital viaduct, seen beyond the cliffs. Two cutout elevations
// have distinct depth, so flight reveals parallax without modelling thousands
// of truss ends. Each canvas unit corresponds to a metre in the world.
function elevation(rear: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const c = canvas.getContext('2d')!;
  const scale = canvas.width / 240;
  c.scale(scale, -scale);
  c.translate(96, -136);
  let seed = rear ? 21037 : 1889;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const dark = '#1b2937', shale = '#3d4955', steel = '#6a7880', sun = '#dadcd6';
  const arc = (radius: number, width: number, a: number, b: number, color: string) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.arc(0, 0, radius, a, b);
    c.stroke();
  };
  const plate = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const beam = (a: number, r: number, len: number, thick: number, color: string, slope = 0) => {
    c.save();
    c.rotate(a);
    c.translate(r, 0);
    c.rotate(slope);
    plate(0, -thick / 2, len, thick, color);
    c.restore();
  };

  if (rear) {
    for (let k = 0; k < 7; k++) {
      arc(67 + k * 2, .45 + k * .09, .28, 2.9 - random() * .13, k % 3 ? steel : sun);
    }
    for (let i = 0; i < 27; i++) {
      const a = .32 + .077 * i;
      if (i % 7 === 0) continue;
      beam(a, 65, 14, .53, shale);
      beam(a, 63, 16, .34, steel, .41);
    }
  } else {
    // Suspension lines remain after spans of the outer shell have fallen.
    for (const a of [.64, .692, 1.03, 1.29, 1.86, 2.04]) {
      const x = 87 * Math.cos(a), y = 87 * Math.sin(a);
      c.strokeStyle = dark;
      c.lineWidth = .22;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + 6, y - 32 - random() * 16, x + 15, y - 4);
      c.stroke();
      plate(x - .12, y, .24, -6 - random() * 14, dark);
    }
    arc(80, 1.9, .25, 2.95, shale);
    arc(79, .38, .24, 2.95, sun);
    for (const [start, end] of [[.26, 1.39], [1.49, 2.8]]) {
      arc(87, 9, start, end, dark);
      arc(86, 4.4, start, end, '#9d995d');
      arc(91, 2.1, start, end, steel);
      arc(92.4, .8, start, end, sun);
      arc(94, 1, start, end, dark);
      for (let a = start; a < end; a += .064) {
        const r = 95 + random() * 5;
        if (a > 1.12 && a < 1.2) continue;
        beam(a, 80, r - 80, .65, shale);
        beam(a, 87, 11, .5, dark, .55);
        beam(a, 81, 2, 3.4, steel);
        if (random() > .34) arc(86, 4.5, a, a + .014, shale);
        if (random() > .19) arc(r, 6, a, a + .063, shale);
        if (random() > .45) arc(91.6, 1.65, a, a + .055, sun);
        if (random() > .31) arc(84, .45, a, a + .05, dark);
        // Group small-scale breakup along the fractured outer edge.
        for (let i = 0; i < 17; i++) {
          const t = a + random() * .063;
          beam(t, r - 4 + random() * 7, .4 + random() * 4, .14 + random() * 1.45, random() > .39 ? dark : steel);
          if (i % 3 === 0) beam(t, 92, 10 + random() * 2, .17, sun);
        }
        if (random() < .28) {
          beam(a, 94, 11, 3.6, dark);
          beam(a, 93, 10.8, .42, sun);
          beam(a, 102, 9, .28, dark);
        }
      }
    }
    for (let i = 0; i < 220; i++) {
      const t = .26 + 1.12 * random();
      const radius = 92 + random() * 8;
      arc(radius, random() * 1.1, t, t + .02 * random(), i % 5 ? steel : sun);
    }
    // Collapsed abutment and the separated maintenance rails of the broken span.
    for (let i = 0; i < 9; i++) {
      const x = 77 + i * 2.7;
      const y = Math.sqrt(104 ** 2 - x * x) + random() * 5;
      plate(x, 22, 2.7, y - 22, i % 3 ? shale : dark);
      plate(x + 2.3, 22, .32, y - 22, steel);
    }
    for (let i = 0; i < 8; i++) arc(81 + i * 2.6, .33, 1.36, 1.39 + random() * .082, steel);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function addSkyRail(scene: THREE.Scene, lighting: Record<string, THREE.IUniform>): void {
  for (const rear of [true, false]) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...lighting, uRail: { value: elevation(rear) }, uRear: { value: Number(rear) } },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vWorld = (modelMatrix * vec4(position, 1.)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D uRail;
        uniform float uNight, uDusk, uRear;
        uniform vec3 uHorizon, uZenith, uSunDir, uSunColor;
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vec4 rail = texture2D(uRail, vUv);
          if (rail.a < .36) discard;
          vec3 ray = vWorld - cameraPosition;
          float depth = length(ray);
          float glare = pow(max(0., dot(normalize(ray), uSunDir)), 9.);
          float valley = exp(-.072 * max(vWorld.y - 5., 0.));
          float mist = 1. - exp(-depth * (.0014 + uRear * .0016 + .009 * valley));
          vec3 sky = mix(uHorizon, uZenith, .26 + .32 * uDusk);
          vec3 iron = rail.rgb * (.43 + .55 * uSunColor) * (1. - .92 * uNight);
          vec3 c = mix(iron, sky, mist) + uSunColor * glare * .22 * (1. - uNight);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const silhouette = new THREE.Mesh(new THREE.PlaneGeometry(312, 156), mat);
    silhouette.position.set(rear ? -101 : -95, rear ? 44 : 47, rear ? -108 : -93);
    silhouette.rotation.y = -.08;
    scene.add(silhouette);
  }
}
