import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedBufferAttribute,
  InstancedMesh, Matrix4, ShaderMaterial, Vector3,
} from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import { toonShared } from '../art/toon';
import { fxUniforms, markEffect, mulberry32, tangentFrame } from './shared';

interface GullFlight {
  center: Vector3;
  axisA: Vector3;
  axisB: Vector3;
  radiusA: number;
  radiusB: number;
  altitude: number;
  speed: number;
  phase: number;
  scale: number;
  bobAmp: number;
  figureEight: number;
}

/** Build a crisp low-poly white folded-paper origami sea gull (~16 triangles).
 * `aWing` encodes flex weight: 0 along central keel/body, 0.55 at mid-wing crease, 1.0 at wingtip. */
function buildPaperBirdGeometry(): BufferGeometry {
  const positions: number[] = [];
  const wings: number[] = [];

  const pushTri = (
    ax: number, ay: number, az: number, aw: number,
    bx: number, by: number, bz: number, bw: number,
    cx: number, cy: number, cz: number, cw: number,
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    wings.push(aw, bw, cw);
  };

  // Forward is +Z, Up is +Y, Right is +X
  // Folded origami nose/body ridge + keel
  pushTri(0, 0.015, 0.24, 0, -0.05, 0.03, 0.02, 0.1, 0, -0.035, 0.02, 0);
  pushTri(0, 0.015, 0.24, 0, 0, -0.035, 0.02, 0, 0.05, 0.03, 0.02, 0.1);
  // Aft body taper to folded V-tail
  pushTri(-0.05, 0.03, 0.02, 0.1, 0, 0.025, -0.22, 0, 0, -0.035, 0.02, 0);
  pushTri(0.05, 0.03, 0.02, 0.1, 0, -0.035, 0.02, 0, 0, 0.025, -0.22, 0);
  // Flared origami V-tail fins
  pushTri(0, 0.02, -0.10, 0, -0.10, 0.045, -0.26, 0.18, 0, 0.015, -0.21, 0);
  pushTri(0, 0.02, -0.10, 0, 0, 0.015, -0.21, 0, 0.10, 0.045, -0.26, 0.18);

  // Left wing: inner facet + swept folded outer tip
  pushTri(-0.04, 0.028, 0.10, 0.08, -0.24, 0.085, 0.03, 0.55, -0.04, 0.022, -0.06, 0.08);
  pushTri(-0.24, 0.085, 0.03, 0.55, -0.20, 0.065, -0.09, 0.52, -0.04, 0.022, -0.06, 0.08);
  pushTri(-0.24, 0.085, 0.03, 0.55, -0.44, 0.045, -0.06, 1.0, -0.20, 0.065, -0.09, 0.52);

  // Right wing: inner facet + swept folded outer tip
  pushTri(0.04, 0.028, 0.10, 0.08, 0.04, 0.022, -0.06, 0.08, 0.24, 0.085, 0.03, 0.55);
  pushTri(0.24, 0.085, 0.03, 0.55, 0.04, 0.022, -0.06, 0.08, 0.20, 0.065, -0.09, 0.52);
  pushTri(0.24, 0.085, 0.03, 0.55, 0.20, 0.065, -0.09, 0.52, 0.44, 0.045, -0.06, 1.0);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('aWing', new BufferAttribute(new Float32Array(wings), 1));
  geometry.computeVertexNormals();
  return geometry;
}

const vertexShader = /* glsl */ `
  attribute float aWing;
  attribute float aFlapPhase;
  uniform float uTime;
  varying vec3 vWorldPosition;
  varying vec3 vNormal;
  varying float vWing;

  void main() {
    vec3 pos = position;
    // Graceful alternate flapping & serene gliding cycle
    float cycle = uTime * 0.42 + aFlapPhase;
    float flapEnv = smoothstep(0.15, 0.55, sin(cycle));
    float beat = sin(uTime * 6.8 + aFlapPhase * 5.0);
    float glideLift = 0.055 * (1.0 - flapEnv);
    float dy = (beat * 0.24 * flapEnv + glideLift) * aWing;
    pos.y += dy;
    // Slight inward pull at extreme wingbeat angle to preserve wing length
    pos.x *= 1.0 - abs(dy) * 0.18;

    vec4 local = instanceMatrix * vec4(pos, 1.0);
    vec4 world = modelMatrix * local;
    vec3 objNormal = normalize(mat3(instanceMatrix) * normal);
    vWorldPosition = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * objNormal);
    vWing = aWing;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uLightPosition;
  uniform vec3 uPaper;
  uniform vec3 uShade;
  varying vec3 vWorldPosition;
  varying vec3 vNormal;
  varying float vWing;

  void main() {
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    vec3 toLight = normalize(uLightPosition - vWorldPosition);
    vec3 radial = normalize(vWorldPosition);
    float ndl = dot(n, toLight);
    float upLight = 0.5 + 0.5 * dot(n, radial);
    float lit = smoothstep(-0.08, 0.24, ndl * 0.72 + upLight * 0.35 - 0.12);
    // Warm cream-white origami paper topside, pale twilight sky-blue underside
    vec3 col = mix(uShade, uPaper, lit);
    // Crisp moonlight sheen on folded wingtips so white gulls shine over the dark twilight sea
    col += vec3(0.10, 0.13, 0.14) * vWing * lit;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface SeaGulls {
  mesh: InstancedMesh;
  count: number;
  update(time: number): void;
}

export function createSeaGulls(): SeaGulls {
  const rand = mulberry32(80423);
  const flights: GullFlight[] = [];

  const addFlock = (
    center: Vector3,
    count: number,
    rMin: number,
    rMax: number,
    altMin: number,
    altMax: number,
    speedMin: number,
    speedMax: number,
  ) => {
    const a = new Vector3();
    const b = new Vector3();
    tangentFrame(center, a, b);
    for (let i = 0; i < count; i++) {
      const sign = i % 2 === 0 ? 1 : -1;
      flights.push({
        center: center.clone().normalize(),
        axisA: a.clone(),
        axisB: b.clone(),
        radiusA: rMin + rand() * (rMax - rMin),
        radiusB: rMin + rand() * (rMax - rMin),
        altitude: altMin + rand() * (altMax - altMin),
        speed: sign * (speedMin + rand() * (speedMax - speedMin)),
        phase: rand() * Math.PI * 2,
        scale: 0.72 + rand() * 0.44,
        bobAmp: 0.18 + rand() * 0.26,
        figureEight: i % 3 === 0 ? 0.35 : 0,
      });
    }
  };

  // Flock A: 8 folded-paper gulls gliding right over the harbor cove, sailboat & lighthouse
  addFlock(dir(-9, -15), 8, 2.4, 6.2, SEA_RADIUS + 2.2, SEA_RADIUS + 4.8, 0.18, 0.30);
  // Flock B: 4 soaring high over the Lantern Old Town & Clocktower ridge
  addFlock(dir(22, 2), 4, 4.2, 6.8, PLANET_RADIUS + 3.8, PLANET_RADIUS + 5.6, 0.15, 0.24);
  // Flock C: 2 gliding above the back-village tidepool
  addFlock(dir(-10, 155), 2, 3.2, 5.2, SEA_RADIUS + 2.6, SEA_RADIUS + 4.1, 0.17, 0.25);

  const count = flights.length;
  const geometry = buildPaperBirdGeometry();
  const flapPhases = new Float32Array(count);
  for (let i = 0; i < count; i++) flapPhases[i] = rand() * Math.PI * 2;
  geometry.setAttribute('aFlapPhase', new InstancedBufferAttribute(flapPhases, 1));

  const material = new ShaderMaterial({
    name: 'HarborPaperGulls',
    uniforms: {
      uTime: fxUniforms.uTime,
      uLightPosition: toonShared.uLightPosition,
      uPaper: { value: new Color('#f6f1e4') },
      uShade: { value: new Color('#9cb8c9') },
    },
    vertexShader,
    fragmentShader,
    side: DoubleSide,
  });

  const mesh = new InstancedMesh(geometry, material, count);
  mesh.name = 'HarborPaperGulls';
  // Keep outline enabled so white paper gulls pop crisply like concept-gameplay.jpg!
  markEffect(mesh, { outline: true });

  const p0 = new Vector3();
  const p1 = new Vector3();
  const up = new Vector3();
  const fwd = new Vector3();
  const right = new Vector3();
  const bankedUp = new Vector3();
  const mat = new Matrix4();

  const sampleFlight = (f: GullFlight, t: number, out: Vector3) => {
    const theta = t * f.speed + f.phase;
    const x = Math.cos(theta) * f.radiusA;
    const y = Math.sin(theta) * f.radiusB + Math.sin(theta * 2.0) * f.figureEight * f.radiusB;
    const arc = Math.hypot(x, y);
    const angle = arc / PLANET_RADIUS;
    out.copy(f.center).multiplyScalar(Math.cos(angle));
    if (arc > 1e-5) {
      out
        .addScaledVector(f.axisA, (x / arc) * Math.sin(angle))
        .addScaledVector(f.axisB, (y / arc) * Math.sin(angle));
    }
    out.normalize();
    const bob = Math.sin(t * 0.7 + f.phase * 2.0) * f.bobAmp;
    out.multiplyScalar(f.altitude + bob);
  };

  const update = (time: number) => {
    for (let i = 0; i < count; i++) {
      const f = flights[i];
      sampleFlight(f, time, p0);
      sampleFlight(f, time + 0.08, p1);
      up.copy(p0).normalize();
      fwd.subVectors(p1, p0);
      fwd.addScaledVector(up, -fwd.dot(up));
      if (fwd.lengthSq() < 1e-8) fwd.copy(f.axisA);
      else fwd.normalize();
      right.crossVectors(up, fwd).normalize();

      // Bank gently inward along the glide turn
      const bank = (f.speed > 0 ? -0.28 : 0.28) * (0.7 + 0.3 * Math.sin(time * 0.5 + f.phase));
      bankedUp.copy(up).multiplyScalar(Math.cos(bank)).addScaledVector(right, Math.sin(bank)).normalize();
      right.crossVectors(bankedUp, fwd).normalize();

      const s = f.scale;
      mat.makeBasis(
        right.multiplyScalar(s),
        bankedUp.multiplyScalar(s),
        fwd.multiplyScalar(s),
      );
      mat.setPosition(p0);
      mesh.setMatrixAt(i, mat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  update(0);
  return { mesh, count, update };
}
