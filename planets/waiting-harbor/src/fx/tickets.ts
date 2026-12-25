import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group,
  InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry,
  Points, ShaderMaterial, Vector3,
} from 'three';
import { createToonMaterial } from '../art/toon';
import type { TicketSpotFx } from '../contracts';
import { fxUniforms, markEffect, mulberry32, overlayBlending, tangentFrame } from './shared';

const MAX_TICKETS = 12;
const MOTES_PER_TICKET = 4;
const TOTAL_ORBIT_MOTES = MAX_TICKETS * MOTES_PER_TICKET;

const MAX_COLLECT_BURSTS = 5;
const SPIRAL_SPARKS_PER_COLLECT = 44;
const TOTAL_SPIRAL_SPARKS = MAX_COLLECT_BURSTS * SPIRAL_SPARKS_PER_COLLECT;
const COLLECT_FADE_SECONDS = 0.62;
const SPIRAL_DURATION = 1.85;

/** Sculpted low-poly folded origami paper-boat / star-ticket (`#fff2cf` cream paper
 * with warm parchment fold creases and a golden central sail peak).
 * Local axes: +Y = up, +Z = bow, +X = starboard. */
function buildOrigamiPaperBoatGeometry(): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];

  const cream = new Color('#fff4d8');
  const parchment = new Color('#ebd1a0');
  const warmShadow = new Color('#dec08a');
  const peakBright = new Color('#fff9e8');
  const goldAccent = new Color('#ffd970');

  const tri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ca: Color,
    cb = ca,
    cc = ca,
  ) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  };

  // Key vertices of a classic folded paper boat
  const KB: [number, number, number] = [0, -0.055, 0.22];     // bow keel tip
  const KS: [number, number, number] = [0, -0.055, -0.22];    // stern keel tip
  const KR: [number, number, number] = [0.078, -0.095, 0];    // mid starboard keel
  const KL: [number, number, number] = [-0.078, -0.095, 0];   // mid port keel

  const PB: [number, number, number] = [0, 0.10, 0.32];       // pointed bow prow
  const PS: [number, number, number] = [0, 0.10, -0.32];      // pointed stern prow
  const GR: [number, number, number] = [0.152, 0.048, 0];     // starboard gunwale
  const GL: [number, number, number] = [-0.152, 0.048, 0];    // port gunwale

  const IR: [number, number, number] = [0.102, -0.005, 0];    // starboard inner deck fold
  const IL: [number, number, number] = [-0.102, -0.005, 0];   // port inner deck fold

  const APEX: [number, number, number] = [0, 0.275, 0];       // central triangular paper peak
  const PF: [number, number, number] = [0, 0.015, 0.15];      // peak fore foot
  const PA: [number, number, number] = [0, 0.015, -0.15];     // peak aft foot
  const PR: [number, number, number] = [0.072, 0.024, 0];     // peak starboard base
  const PL: [number, number, number] = [-0.072, 0.024, 0];    // peak port base

  // 1) Outer flared origami hull sides (4 crisp angled panels)
  tri(KB, PB, GR, parchment, cream, cream);
  tri(KB, GR, KR, parchment, cream, warmShadow);
  tri(KS, GR, PS, parchment, cream, cream);
  tri(KS, KR, GR, parchment, warmShadow, cream);

  tri(KB, GL, PB, parchment, cream, cream);
  tri(KB, KL, GL, parchment, warmShadow, cream);
  tri(KS, PS, GL, parchment, cream, cream);
  tri(KS, GL, KL, parchment, cream, warmShadow);

  // 2) Folded flat diamond underside keel
  tri(KB, KR, KL, warmShadow);
  tri(KS, KL, KR, warmShadow);

  // 3) Inner folded hull rim walls (adds sculpted paper thickness & origami crease shadow)
  tri(PB, IR, GR, cream, warmShadow, parchment);
  tri(PS, GR, IR, cream, parchment, warmShadow);
  tri(PB, GL, IL, cream, parchment, warmShadow);
  tri(PS, IL, GL, cream, warmShadow, parchment);

  // 4) Iconic central triangular paper-boat peak / sail (4 crisp folded facets)
  tri(PF, APEX, PR, cream, goldAccent, peakBright);
  tri(PR, APEX, PA, peakBright, goldAccent, cream);
  tri(PF, PL, APEX, cream, peakBright, goldAccent);
  tri(PL, PA, APEX, peakBright, cream, goldAccent);

  // 5) Tiny folded star-ticket golden pennant diamond perched right at the peak sides
  const ST: [number, number, number] = [0, 0.245, 0];
  const SB: [number, number, number] = [0, 0.125, 0];
  const SF: [number, number, number] = [0.024, 0.185, 0.048];
  const SA: [number, number, number] = [0.024, 0.185, -0.048];
  const SF2: [number, number, number] = [-0.024, 0.185, 0.048];
  const SA2: [number, number, number] = [-0.024, 0.185, -0.048];
  tri(ST, SF, SB, goldAccent);
  tri(ST, SB, SA, goldAccent);
  tri(ST, SB, SF2, goldAccent);
  tri(ST, SA2, SB, goldAccent);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}

const ticketHaloVertexShader = /* glsl */ `
  attribute vec4 aHaloData; // xyz = worldPos, w = radius
  attribute float aHaloAlpha;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    if (aHaloAlpha < 0.004 || aHaloData.w <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vUv = vec2(0.0);
      vAlpha = 0.0;
      return;
    }
    vUv = position.xy;
    vAlpha = aHaloAlpha;
    vec4 center = modelViewMatrix * vec4(aHaloData.xyz, 1.0);
    center.xy += position.xy * aHaloData.w;
    center.z += 0.14;
    gl_Position = projectionMatrix * center;
  }
`;

const ticketHaloFragmentShader = /* glsl */ `
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.004) discard;
    float r = length(vUv);
    if (r >= 1.0) discard;
    float a = pow(smoothstep(1.0, 0.0, r), 2.15) * 0.48 * vAlpha;
    vec3 outer = vec3(1.0, 0.74, 0.34);
    vec3 inner = vec3(1.0, 0.96, 0.80);
    vec3 col = mix(outer, inner, smoothstep(0.62, 0.0, r));
    gl_FragColor = vec4(col * 1.25, a);
  }
`;

const orbitMoteVertexShader = /* glsl */ `
  attribute float aMoteSize;
  attribute float aMoteAlpha;
  attribute float aMoteSeed;
  uniform float uTime;
  uniform float uPixelHeight;
  varying float vAlpha;
  varying float vTwinkle;
  varying float vSeed;

  void main() {
    if (aMoteAlpha < 0.004) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vTwinkle = 0.0;
      vSeed = 0.0;
      return;
    }
    vec4 mv = viewMatrix * vec4(position, 1.0);
    vAlpha = aMoteAlpha;
    vTwinkle = 0.60 + 0.40 * sin(uTime * 8.5 + aMoteSeed * 39.0);
    vSeed = aMoteSeed;
    float depth = max(-mv.z, 1.0);
    gl_PointSize = clamp(aMoteSize * (uPixelHeight * 0.44) / depth, 2.5, 24.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const orbitMoteFragmentShader = /* glsl */ `
  varying float vAlpha;
  varying float vTwinkle;
  varying float vSeed;

  void main() {
    if (vAlpha < 0.004) discard;
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float core = exp(-r * r * 11.5);
    float halo = exp(-r * r * 2.7) * 0.52;
    float star = (exp(-abs(p.x) * 15.0) * exp(-abs(p.y) * 3.0) + exp(-abs(p.y) * 15.0) * exp(-abs(p.x) * 3.0)) * 0.65;
    float intensity = (core + halo + star) * vAlpha * vTwinkle;
    vec3 tint = mix(vec3(1.0, 0.80, 0.38), vec3(1.0, 0.94, 0.70), vSeed);
    vec3 col = mix(tint, vec3(1.0, 0.99, 0.92), clamp(core + star * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.4, clamp(intensity, 0.0, 1.0));
  }
`;

const spiralBurstVertexShader = /* glsl */ `
  attribute vec3 aNormal;
  attribute vec3 aAxisA;
  attribute vec3 aAxisB;
  attribute vec4 aSpiral; // x = baseAngle, y = spiralTurns, z = maxRadius, w = riseHeight
  attribute vec4 aLife;   // x = startTime, y = duration, z = size, w = seed
  uniform float uTime;
  uniform float uPixelHeight;
  varying float vAlpha;
  varying float vTwinkle;
  varying float vSeed;

  void main() {
    float age = uTime - aLife.x;
    float dur = aLife.y;
    if (dur <= 0.001 || age < 0.0 || age > dur) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vTwinkle = 0.0;
      vSeed = 0.0;
      return;
    }
    float t = age / dur;
    float easeRise = 1.0 - pow(1.0 - t, 1.85);
    float theta = aSpiral.x + aSpiral.y * 6.2831853 * easeRise;
    float rad = mix(0.14, aSpiral.z, sin(t * 2.45));
    float height = easeRise * aSpiral.w;
    vec3 world = position
      + aNormal * height
      + (aAxisA * cos(theta) + aAxisB * sin(theta)) * rad;

    vec4 mv = viewMatrix * vec4(world, 1.0);
    float fadeIn = smoothstep(0.0, 0.08, t);
    float fadeOut = pow(1.0 - smoothstep(0.32, 1.0, t), 1.45);
    vAlpha = fadeIn * fadeOut;
    vTwinkle = 0.62 + 0.38 * sin(uTime * 15.0 + aLife.w * 47.0);
    vSeed = aLife.w;

    float depth = max(-mv.z, 1.0);
    float scale = mix(0.65, 1.3, smoothstep(0.0, 0.18, t)) * (1.0 - t * 0.42);
    gl_PointSize = clamp(aLife.z * scale * (uPixelHeight * 0.46) / depth, 2.5, 34.0);
    gl_Position = projectionMatrix * mv;
  }
`;

interface TicketSlot {
  id: string;
  position: Vector3;
  normal: Vector3;
  axisA: Vector3;
  axisB: Vector3;
  phase: number;
  collected: boolean;
  collectStart: number; // < 0 when not currently playing collect vanish animation
}

export interface TicketCollectiblesFx {
  group: Group;
  setTickets(spots: readonly TicketSpotFx[]): void;
  collect(id: string): void;
  update(time: number, dt: number): void;
  activeCount(): number;
}

export function createTicketCollectibles(): TicketCollectiblesFx {
  const rand = mulberry32(73907);
  const group = new Group();
  group.name = 'HarborStarTickets';

  // 1) Sculpted low-poly folded origami paper-boats (outlined opaque toon material)
  const boatGeo = buildOrigamiPaperBoatGeometry();
  const boatMat = createToonMaterial({
    color: '#fff2cf',
    vertexColors: true,
    alwaysAlive: true,
    emissive: 0.46,
    side: DoubleSide,
    name: 'StarTicketPaperBoat',
    castShadow: false,
  });
  const boatMesh = new InstancedMesh(boatGeo, boatMat, MAX_TICKETS);
  boatMesh.name = 'StarTicketPaperBoats';
  markEffect(boatMesh, { outline: true });
  group.add(boatMesh);

  // 2) Delicate soft golden halos behind each floating paper boat
  const haloGeo = new PlaneGeometry(2, 2);
  haloGeo.deleteAttribute('normal');
  const haloDataArr = new Float32Array(MAX_TICKETS * 4);
  const haloAlphaArr = new Float32Array(MAX_TICKETS);
  const haloDataAttr = new InstancedBufferAttribute(haloDataArr, 4);
  const haloAlphaAttr = new InstancedBufferAttribute(haloAlphaArr, 1);
  haloGeo.setAttribute('aHaloData', haloDataAttr);
  haloGeo.setAttribute('aHaloAlpha', haloAlphaAttr);

  const haloMat = new ShaderMaterial({
    name: 'StarTicketHalos',
    vertexShader: ticketHaloVertexShader,
    fragmentShader: ticketHaloFragmentShader,
  });
  overlayBlending(haloMat, true);

  const haloMesh = new InstancedMesh(haloGeo, haloMat, MAX_TICKETS);
  haloMesh.name = 'StarTicketHalos';
  haloMesh.renderOrder = 7;
  markEffect(haloMesh);
  group.add(haloMesh);

  // 3) 4 tiny orbiting star-motes per ticket
  const motePosArr = new Float32Array(TOTAL_ORBIT_MOTES * 3);
  const moteSizeArr = new Float32Array(TOTAL_ORBIT_MOTES);
  const moteAlphaArr = new Float32Array(TOTAL_ORBIT_MOTES);
  const moteSeedArr = new Float32Array(TOTAL_ORBIT_MOTES);
  for (let i = 0; i < TOTAL_ORBIT_MOTES; i++) {
    moteSizeArr[i] = 0.13 + rand() * 0.08;
    moteSeedArr[i] = rand();
    moteAlphaArr[i] = 0;
  }
  const motePosAttr = new BufferAttribute(motePosArr, 3);
  const moteAlphaAttr = new BufferAttribute(moteAlphaArr, 1);
  const moteGeo = new BufferGeometry();
  moteGeo.setAttribute('position', motePosAttr);
  moteGeo.setAttribute('aMoteSize', new BufferAttribute(moteSizeArr, 1));
  moteGeo.setAttribute('aMoteAlpha', moteAlphaAttr);
  moteGeo.setAttribute('aMoteSeed', new BufferAttribute(moteSeedArr, 1));

  const moteMat = new ShaderMaterial({
    name: 'StarTicketOrbitMotes',
    uniforms: {
      uTime: fxUniforms.uTime,
      uPixelHeight: fxUniforms.uPixelHeight,
    },
    vertexShader: orbitMoteVertexShader,
    fragmentShader: orbitMoteFragmentShader,
  });
  overlayBlending(moteMat, true);

  const motePoints = new Points(moteGeo, moteMat);
  motePoints.name = 'StarTicketOrbitMotes';
  motePoints.renderOrder = 9;
  markEffect(motePoints);
  group.add(motePoints);

  // 4) Pooled rising golden spiral bursts when a ticket is collected
  const spPosArr = new Float32Array(TOTAL_SPIRAL_SPARKS * 3);
  const spNorArr = new Float32Array(TOTAL_SPIRAL_SPARKS * 3);
  const spAxisAArr = new Float32Array(TOTAL_SPIRAL_SPARKS * 3);
  const spAxisBArr = new Float32Array(TOTAL_SPIRAL_SPARKS * 3);
  const spSpiralArr = new Float32Array(TOTAL_SPIRAL_SPARKS * 4);
  const spLifeArr = new Float32Array(TOTAL_SPIRAL_SPARKS * 4);

  const spPosAttr = new BufferAttribute(spPosArr, 3);
  const spNorAttr = new BufferAttribute(spNorArr, 3);
  const spAxisAAttr = new BufferAttribute(spAxisAArr, 3);
  const spAxisBAttr = new BufferAttribute(spAxisBArr, 3);
  const spSpiralAttr = new BufferAttribute(spSpiralArr, 4);
  const spLifeAttr = new BufferAttribute(spLifeArr, 4);

  const spGeo = new BufferGeometry();
  spGeo.setAttribute('position', spPosAttr);
  spGeo.setAttribute('aNormal', spNorAttr);
  spGeo.setAttribute('aAxisA', spAxisAAttr);
  spGeo.setAttribute('aAxisB', spAxisBAttr);
  spGeo.setAttribute('aSpiral', spSpiralAttr);
  spGeo.setAttribute('aLife', spLifeAttr);

  const spMat = new ShaderMaterial({
    name: 'StarTicketSpiralBursts',
    uniforms: {
      uTime: fxUniforms.uTime,
      uPixelHeight: fxUniforms.uPixelHeight,
    },
    vertexShader: spiralBurstVertexShader,
    fragmentShader: orbitMoteFragmentShader,
  });
  overlayBlending(spMat, true);

  const spiralPoints = new Points(spGeo, spMat);
  spiralPoints.name = 'StarTicketSpiralBursts';
  spiralPoints.renderOrder = 10;
  markEffect(spiralPoints);
  group.add(spiralPoints);

  // Zero-initialize all instance matrices cleanly
  const zeroMat = new Matrix4().makeScale(0, 0, 0);
  const identityMat = new Matrix4().identity();
  for (let i = 0; i < MAX_TICKETS; i++) {
    boatMesh.setMatrixAt(i, zeroMat);
    haloMesh.setMatrixAt(i, identityMat);
  }
  boatMesh.instanceMatrix.needsUpdate = true;
  haloMesh.instanceMatrix.needsUpdate = true;

  const slots: TicketSlot[] = [];
  let burstCursor = 0;

  const tmpPos = new Vector3();
  const tmpRight = new Vector3();
  const tmpUp = new Vector3();
  const tmpFwd = new Vector3();
  const tmpMat = new Matrix4();
  const tmpTiltX = new Vector3();
  const tmpTiltY = new Vector3();

  const triggerSpiralBurst = (origin: Vector3, normal: Vector3, axisA: Vector3, axisB: Vector3) => {
    const burstSlot = burstCursor;
    burstCursor = (burstCursor + 1) % MAX_COLLECT_BURSTS;
    const now = fxUniforms.uTime.value;
    const base = burstSlot * SPIRAL_SPARKS_PER_COLLECT;

    for (let i = 0; i < SPIRAL_SPARKS_PER_COLLECT; i++) {
      const idx = base + i;
      const arm = i % 2; // double-helix rising spiral
      const baseAngle = arm * Math.PI + (i / SPIRAL_SPARKS_PER_COLLECT) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const spiralTurns = 1.6 + rand() * 1.4;
      const maxRadius = 0.55 + rand() * 0.72;
      const riseHeight = 1.9 + rand() * 1.85;

      spPosArr[idx * 3] = origin.x;
      spPosArr[idx * 3 + 1] = origin.y;
      spPosArr[idx * 3 + 2] = origin.z;

      spNorArr[idx * 3] = normal.x;
      spNorArr[idx * 3 + 1] = normal.y;
      spNorArr[idx * 3 + 2] = normal.z;

      spAxisAArr[idx * 3] = axisA.x;
      spAxisAArr[idx * 3 + 1] = axisA.y;
      spAxisAArr[idx * 3 + 2] = axisA.z;

      spAxisBArr[idx * 3] = axisB.x;
      spAxisBArr[idx * 3 + 1] = axisB.y;
      spAxisBArr[idx * 3 + 2] = axisB.z;

      spSpiralArr[idx * 4] = baseAngle;
      spSpiralArr[idx * 4 + 1] = spiralTurns;
      spSpiralArr[idx * 4 + 2] = maxRadius;
      spSpiralArr[idx * 4 + 3] = riseHeight;

      spLifeArr[idx * 4] = now + rand() * 0.14;
      spLifeArr[idx * 4 + 1] = SPIRAL_DURATION * (0.76 + rand() * 0.32);
      spLifeArr[idx * 4 + 2] = 0.16 + rand() * 0.18;
      spLifeArr[idx * 4 + 3] = rand();
    }
    spPosAttr.needsUpdate = true;
    spNorAttr.needsUpdate = true;
    spAxisAAttr.needsUpdate = true;
    spAxisBAttr.needsUpdate = true;
    spSpiralAttr.needsUpdate = true;
    spLifeAttr.needsUpdate = true;
  };

  const setTickets = (spots: readonly TicketSpotFx[]) => {
    slots.length = 0;
    const count = Math.min(spots.length, MAX_TICKETS);
    for (let i = 0; i < count; i++) {
      const spot = spots[i];
      const normal = spot.normal.clone().normalize();
      const axisA = new Vector3();
      const axisB = new Vector3();
      tangentFrame(normal, axisA, axisB);
      slots.push({
        id: spot.id,
        position: spot.position.clone(),
        normal,
        axisA,
        axisB,
        phase: i * 1.37 + 0.4,
        collected: !!spot.collected,
        collectStart: -1,
      });
    }
    // Clear unused slots
    for (let i = count; i < MAX_TICKETS; i++) {
      boatMesh.setMatrixAt(i, zeroMat);
      haloAlphaArr[i] = 0;
      for (let m = 0; m < MOTES_PER_TICKET; m++) {
        moteAlphaArr[i * MOTES_PER_TICKET + m] = 0;
      }
    }
    boatMesh.instanceMatrix.needsUpdate = true;
    haloAlphaAttr.needsUpdate = true;
    moteAlphaAttr.needsUpdate = true;
    update(fxUniforms.uTime.value, 0);
  };

  const collect = (id: string) => {
    const slot = slots.find(s => s.id === id);
    if (!slot || slot.collected) return;
    slot.collected = true;
    slot.collectStart = fxUniforms.uTime.value;
    tmpPos.copy(slot.position).addScaledVector(slot.normal, 0.42);
    triggerSpiralBurst(tmpPos, slot.normal, slot.axisA, slot.axisB);
  };

  const update = (time: number, _dt: number) => {
    if (!slots.length) return;
    let boatDirty = false;

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const moteBase = i * MOTES_PER_TICKET;

      if (slot.collected && slot.collectStart < 0) {
        boatMesh.setMatrixAt(i, zeroMat);
        haloAlphaArr[i] = 0;
        for (let m = 0; m < MOTES_PER_TICKET; m++) moteAlphaArr[moteBase + m] = 0;
        boatDirty = true;
        continue;
      }

      let scale = 1.0;
      let lift = 0.42 + Math.sin(time * 2.15 + slot.phase) * 0.075;
      let spin = time * 0.88 + slot.phase;
      let haloRadius = 0.78 + Math.sin(time * 2.6 + slot.phase) * 0.08;
      let haloAlpha = 0.86 + 0.14 * Math.sin(time * 3.1 + slot.phase);
      let moteRadius = 0.46;
      let moteAlpha = 0.92;

      if (slot.collectStart >= 0) {
        const age = time - slot.collectStart;
        if (age >= COLLECT_FADE_SECONDS) {
          slot.collectStart = -1;
          boatMesh.setMatrixAt(i, zeroMat);
          haloAlphaArr[i] = 0;
          for (let m = 0; m < MOTES_PER_TICKET; m++) moteAlphaArr[moteBase + m] = 0;
          boatDirty = true;
          continue;
        }
        const ct = Math.max(0, age / COLLECT_FADE_SECONDS);
        const pop = ct < 0.22
          ? 1.0 + 0.30 * Math.sin((ct / 0.22) * Math.PI * 0.5)
          : 1.30 * Math.pow(1 - (ct - 0.22) / 0.78, 1.55);
        scale = Math.max(0, pop);
        lift += Math.pow(ct, 0.85) * 1.15;
        spin += ct * ct * 11.5;
        haloRadius = 0.78 + ct * 0.95;
        haloAlpha = (1 - ct) * 1.25;
        moteRadius = 0.46 + ct * 0.85;
        moteAlpha = (1 - ct) * 0.95;
      }

      tmpPos.copy(slot.position).addScaledVector(slot.normal, lift);

      // Gentle buoyant sway + smooth rotation on the local sphere tangent frame
      const cs = Math.cos(spin);
      const sn = Math.sin(spin);
      tmpRight.copy(slot.axisA).multiplyScalar(cs).addScaledVector(slot.axisB, sn);
      tmpFwd.copy(slot.axisB).multiplyScalar(cs).addScaledVector(slot.axisA, -sn);
      tmpUp.copy(slot.normal);

      const roll = Math.sin(time * 1.85 + slot.phase) * 0.11;
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      tmpTiltX.copy(tmpRight).multiplyScalar(cr).addScaledVector(tmpUp, sr).normalize();
      tmpTiltY.copy(tmpUp).multiplyScalar(cr).addScaledVector(tmpRight, -sr).normalize();

      if (scale < 0.005) {
        boatMesh.setMatrixAt(i, zeroMat);
      } else {
        tmpMat.makeBasis(
          tmpTiltX.multiplyScalar(scale),
          tmpTiltY.multiplyScalar(scale),
          tmpFwd.multiplyScalar(scale),
        );
        tmpMat.setPosition(tmpPos);
        boatMesh.setMatrixAt(i, tmpMat);
      }
      boatDirty = true;

      // Update soft golden halo behind the floating paper boat
      haloDataArr[i * 4] = tmpPos.x;
      haloDataArr[i * 4 + 1] = tmpPos.y;
      haloDataArr[i * 4 + 2] = tmpPos.z;
      haloDataArr[i * 4 + 3] = haloRadius;
      haloAlphaArr[i] = haloAlpha;

      // Update 4 tiny orbiting star-motes around the boat
      for (let m = 0; m < MOTES_PER_TICKET; m++) {
        const idx = moteBase + m;
        const ang = time * (1.45 + (m % 2) * 0.35) + slot.phase + (m / MOTES_PER_TICKET) * Math.PI * 2;
        const rOrbit = moteRadius * (0.88 + 0.16 * (m % 2));
        const bob = Math.sin(ang * 1.5 + m * 1.7) * 0.16;
        const ox = Math.cos(ang) * rOrbit;
        const oy = Math.sin(ang) * rOrbit;
        motePosArr[idx * 3] = tmpPos.x + slot.axisA.x * ox + slot.axisB.x * oy + slot.normal.x * bob;
        motePosArr[idx * 3 + 1] = tmpPos.y + slot.axisA.y * ox + slot.axisB.y * oy + slot.normal.y * bob;
        motePosArr[idx * 3 + 2] = tmpPos.z + slot.axisA.z * ox + slot.axisB.z * oy + slot.normal.z * bob;
        moteAlphaArr[idx] = moteAlpha;
      }
    }

    if (boatDirty) boatMesh.instanceMatrix.needsUpdate = true;
    haloDataAttr.needsUpdate = true;
    haloAlphaAttr.needsUpdate = true;
    motePosAttr.needsUpdate = true;
    moteAlphaAttr.needsUpdate = true;
  };

  const activeCount = () => slots.filter(s => !s.collected).length;

  return { group, setTickets, collect, update, activeCount };
}
