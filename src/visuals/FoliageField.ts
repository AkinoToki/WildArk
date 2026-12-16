import * as THREE from 'three';
import type { WaterBounds } from './InteractiveWater';

interface SmokePuff {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  vel: THREE.Vector3;
}

/**
 * Instanced wind-swept stylized meadow grass (4,200+ blades with sweeping gust waves
 * and player foot parting), scattered white/yellow/lavender/cyan Terra wildflowers,
 * and downwind drifting chimney smoke from the Rhodes Observation Outpost.
 */
export class FoliageField {
  public readonly group = new THREE.Group();
  private grassMat!: THREE.ShaderMaterial;
  private flowerMat!: THREE.ShaderMaterial;
  private elapsed = 0;

  private smokeOrigin = new THREE.Vector3(33.2, 12.6, -32.2);
  private smokePuffs: SmokePuff[] = [];
  private smokeTimer = 0;
  private smokeGeo = new THREE.SphereGeometry(0.42, 7, 6);

  constructor(waterBounds: WaterBounds) {
    this.buildGrassAndFlowers(waterBounds);
  }

  private isExcluded(x: number, z: number, wb: WaterBounds): boolean {
    // Keep water lake clear
    if (x >= wb.minX - 1.5 && x <= wb.maxX + 1.5 && z >= wb.minZ - 1.5 && z <= wb.maxZ + 1.5) {
      return true;
    }
    // Keep spawn helipad clear
    if (Math.hypot(x - 0, z - 22) < 5.6) return true;
    // Keep winding pale road from spawn (0,22) -> golf (0,-18) clear
    const roadCenterX = Math.sin(z * 0.09) * 3.8;
    if (z > -22 && z < 26 && Math.abs(x - roadCenterX) < 2.6) return true;
    // Keep Zone 1, 3, 4, 5 functional slabs relatively tidy so physics props stand out
    if (x > -10 && x < 10 && z > -32 && z < -8) return true;
    if (x > 16 && x < 32 && z > -26 && z < 8) return true;
    if (x > 19 && x < 36 && z > -39 && z < -22) return true;
    if (x > -28 && x < -9 && z > 16 && z < 32) return true;
    return false;
  }

  private buildGrassAndFlowers(wb: WaterBounds): void {
    // Tapered 2-segment curved grass blade geometry (lush stylized silhouette, low GPU cost)
    const bladeGeo = new THREE.PlaneGeometry(0.24, 0.94, 1, 2);
    bladeGeo.translate(0, 0.47, 0);
    const posAttr = bladeGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      const t = y / 0.94;
      posAttr.setX(i, posAttr.getX(i) * (1.0 - t * 0.8));
      posAttr.setZ(i, t * t * 0.14);
    }
    bladeGeo.computeVertexNormals();

    this.grassMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uPlayerPos: { value: new THREE.Vector3(0, 0, 22) },
        uSunTint: { value: new THREE.Color('#fff9eb') },
        uAmbientTint: { value: new THREE.Color('#8ec872') },
      },
      vertexShader: `
        uniform float uTime;
        uniform vec3 uPlayerPos;
        varying float vHeight;
        varying float vGust;
        varying vec3 vColorTint;

        void main() {
          vHeight = clamp(position.y / 0.92, 0.0, 1.0);
          vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);

          // Sweeping wind gusts rolling across the meadow from near to far
          float wave = sin(instWorld.x * 0.15 + instWorld.z * 0.11 - uTime * 2.1);
          float gust = smoothstep(-0.3, 0.95, wave) * 0.65 + sin(instWorld.x * 0.4 - uTime * 3.8) * 0.12;
          vGust = gust;

          vec3 localPos = position;
          float bend = vHeight * vHeight;
          localPos.x += gust * 0.42 * bend;
          localPos.z += gust * 0.24 * bend;
          localPos.y -= abs(gust) * 0.12 * bend;

          vec4 worldPos = instanceMatrix * vec4(localPos, 1.0);

          // Interactive grass parting when Operator runs through meadow
          vec2 toGrass = worldPos.xz - uPlayerPos.xz;
          float dist = length(toGrass);
          if (dist < 2.1 && abs(uPlayerPos.y - worldPos.y) < 2.2) {
            float push = (1.0 - dist / 2.1) * bend * 0.85;
            vec2 dir = dist > 0.01 ? toGrass / dist : vec2(1.0, 0.0);
            worldPos.xz += dir * push;
            worldPos.y -= push * 0.35;
          }

          #ifdef USE_INSTANCING_COLOR
            vColorTint = instanceColor;
          #else
            vColorTint = vec3(1.0);
          #endif

          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunTint;
        uniform vec3 uAmbientTint;
        varying float vHeight;
        varying float vGust;
        varying vec3 vColorTint;

        void main() {
          vec3 rootCol = vec3(0.24, 0.44, 0.20) * uAmbientTint;
          vec3 tipCol = vec3(0.58, 0.84, 0.36) * mix(vec3(1.0), uSunTint, 0.55);
          vec3 col = mix(rootCol, tipCol, pow(vHeight, 0.8)) * vColorTint;
          // Sunlit sheen when gust flattens blade tips
          col += uSunTint * clamp(vGust, 0.0, 1.0) * vHeight * 0.14;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const maxGrass = 900;
    const grassMesh = new THREE.InstancedMesh(bladeGeo, this.grassMat, maxGrass);
    grassMesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0;
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let attempt = 0; attempt < 3600 && placed < maxGrass; attempt++) {
      const x = (rand() - 0.5) * 88;
      const z = (rand() - 0.5) * 88;
      if (this.isExcluded(x, z, wb)) continue;

      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      const s = 0.95 + rand() * 0.7;
      dummy.scale.set(s, 0.85 + rand() * 0.65, s);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(placed, dummy.matrix);

      color.setHSL(0.26 + (rand() - 0.5) * 0.05, 0.44 + rand() * 0.16, 0.86 + rand() * 0.18);
      grassMesh.setColorAt(placed, color);
      placed++;
    }
    grassMesh.count = placed;
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    this.group.add(grassMesh);

    // Wildflowers (white, pale yellow, lavender-pink, and soft Rhodes cyan!)
    const flowerGeo = new THREE.OctahedronGeometry(0.18, 0);
    flowerGeo.translate(0, 0.82, 0);
    this.flowerMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunTint: { value: new THREE.Color('#ffffff') },
      },
      vertexShader: `
        uniform float uTime;
        varying vec3 vColor;
        void main() {
          vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float wave = sin(instWorld.x * 0.15 + instWorld.z * 0.11 - uTime * 2.1);
          vec3 p = position;
          p.x += wave * 0.24;
          p.z += wave * 0.14;
          #ifdef USE_INSTANCING_COLOR
            vColor = instanceColor;
          #else
            vColor = vec3(1.0);
          #endif
          gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunTint;
        varying vec3 vColor;
        void main() {
          gl_FragColor = vec4(vColor * mix(vec3(0.85), uSunTint, 0.45), 1.0);
        }
      `,
    });

    const flowerPalette = [0xffffff, 0xfef08a, 0xf0abfc, 0x7dd3fc];
    const maxFlowers = 160;
    const flowerMesh = new THREE.InstancedMesh(flowerGeo, this.flowerMat, maxFlowers);
    let fPlaced = 0;
    for (let attempt = 0; attempt < 2500 && fPlaced < maxFlowers; attempt++) {
      const x = (rand() - 0.5) * 90;
      const z = (rand() - 0.5) * 90;
      if (this.isExcluded(x, z, wb)) continue;

      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      const s = 0.7 + rand() * 0.65;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      flowerMesh.setMatrixAt(fPlaced, dummy.matrix);
      color.setHex(flowerPalette[fPlaced % flowerPalette.length]);
      flowerMesh.setColorAt(fPlaced, color);
      fPlaced++;
    }
    flowerMesh.count = fPlaced;
    flowerMesh.instanceMatrix.needsUpdate = true;
    if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
    this.group.add(flowerMesh);
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    sunColor: THREE.Color,
    hemiSky: THREE.Color
  ): void {
    this.elapsed += dt;
    this.grassMat.uniforms.uTime.value = this.elapsed;
    this.grassMat.uniforms.uPlayerPos.value.copy(playerPos);
    this.grassMat.uniforms.uSunTint.value.copy(sunColor);
    this.grassMat.uniforms.uAmbientTint.value.copy(hemiSky);

    this.flowerMat.uniforms.uTime.value = this.elapsed;
    this.flowerMat.uniforms.uSunTint.value.copy(sunColor);

    // Downwind drifting chimney steam/smoke rising from Rhodes Observation Tower
    this.smokeTimer += dt;
    if (this.smokeTimer >= 0.42) {
      this.smokeTimer = 0;
      const mat = new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 1.0,
        transparent: true,
        opacity: 0.65,
      });
      const puff = new THREE.Mesh(this.smokeGeo, mat);
      puff.position.copy(this.smokeOrigin);
      this.group.add(puff);
      this.smokePuffs.push({
        mesh: puff,
        life: 0,
        maxLife: 4.8,
        vel: new THREE.Vector3(1.6 + Math.random() * 0.5, 1.35 + Math.random() * 0.35, 0.8 + Math.random() * 0.4),
      });
    }

    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const s = this.smokePuffs[i];
      s.life += dt;
      const t = s.life / s.maxLife;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.vel.y *= 1 - 0.18 * dt;
      const scale = 0.7 + t * 2.9;
      s.mesh.scale.setScalar(scale);
      (s.mesh.material as THREE.MeshStandardMaterial).opacity = Math.max(0, (1 - t) * 0.55);
      if (s.life >= s.maxLife) {
        this.group.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.smokePuffs.splice(i, 1);
      }
    }
  }
}
