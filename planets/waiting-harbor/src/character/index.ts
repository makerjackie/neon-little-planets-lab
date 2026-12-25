import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Frustum, Group, Matrix4, Mesh, Object3D,
  PlaneGeometry, Quaternion, ShaderMaterial, Sphere, SphereGeometry, TorusGeometry, Vector3, type Camera,
} from 'three';
import type { Character, CharacterPose } from '../contracts';
import type { NpcId } from '../chapter/data';
import { HARBOR_PALETTE } from '../world/palette';
import { overlayBlending } from '../art/blend';
import { createToonMaterial } from '../art/toon';
import { characterMaterials } from './materials';
import { buildHumanoid, shade, skullShell, torsoRing, type Ctx, type HumanoidId, type HumanoidSpec } from './humanoid';
import { createOrigamiGliderRig, type OrigamiGliderRig } from './body';
import { HumanoidAnimator, clamp, damp, type Frame } from './animator';
import { CatAnimator, buildCat } from './cat';
import { modelHair } from './modelBody';
import * as P from './parts';
import { DEFAULT_WARDROBE, wardrobeOutfit, type HairStyle, type WardrobeState } from './outfit';
import type { Bone, Rig, SkinMesh } from './skin';
import { ContactShadow } from './contact';

export type { HumanoidId };

const SKIN_WARM = '#f2cfa9';
const SKIN_TANNED = '#e1b48c';
const HAIR_DARK = '#38281f';
const HAIR_TRAVELER = '#5b3c28';
const HAIR_CHESTNUT = '#553827';
const HAIR_SILVER = '#c5c7cc';

function applyHair(c: Ctx, style: HairStyle, color = HAIR_DARK): void {
  const { head } = c;
  const s = head.ry / 0.225;
  if (modelHair(c, style, { main: color }, 'head', { scale: s })) {
    if (style === 'ponytail') {
      const tail = c.bone('tail', 'head', [0, head.cy + 0.08, -head.rz - 0.01], 'XZY');
      modelHair(c, 'tail', { main: color, accent: HARBOR_PALETTE.scarfRust }, tail);
    } else if (style === 'braids') {
      for (const [sign, side] of [[1, 'L'], [-1, 'R']] as const) {
        const root = c.bone(`braid${side}`, 'head', [sign * (head.rx - 0.02), head.cy - 0.05, -0.1], 'XZY');
        modelHair(c, 'braid', { main: color, accent: HARBOR_PALETTE.scarfRust }, root, undefined, sign < 0);
      }
    }
    return;
  }
  skullShell(c, y => (y > 0.14 ? color : shade(color, 0.9)), { grow: 0.022, cutY: 0.07, seg: 18 });
}

function addTousledTufts(c: Ctx, color: string): void {
  const { head } = c;
  const darker = shade(color, 0.86);
  // Subtle nape & crown tufts readable from the behind-the-shoulder camera (`concept-gameplay.jpg`)
  c.part('head', P.cone(0.052, 0.105, 6), color, { at: [0.05, head.cy + head.ry + 0.01, -0.05], rot: [-0.72, 0.3, -0.35] });
  c.part('head', P.cone(0.046, 0.095, 6), color, { at: [-0.06, head.cy + head.ry, -0.07], rot: [-0.85, -0.25, 0.4] });
  c.part('head', P.cone(0.042, 0.085, 6), darker, { at: [0.0, head.cy + 0.02, -head.rz - 0.015], rot: [-1.75, 0, 0.08] });
  c.part('head', P.cone(0.036, 0.078, 6), darker, { at: [0.09, head.cy + 0.01, -head.rz + 0.02], rot: [-1.6, 0.45, -0.25] });
  c.part('head', P.cone(0.036, 0.078, 6), darker, { at: [-0.09, head.cy + 0.01, -head.rz + 0.02], rot: [-1.6, -0.45, 0.25] });
}

function addScarf(c: Ctx, color: string, fluttering = true): void {
  const deep = shade(color, 0.84);
  torsoRing(c, 0.292, 0.064, color, 0.028, 'torso');
  torsoRing(c, 0.264, 0.036, deep, 0.025, 'torso');
  if (!fluttering) return;
  // Two-joint scarf tail streaming off left shoulder (+X, -Z) as in `concept-gameplay.jpg`
  const tailA = c.bone('scarfTail', 'torso', [0.09, 0.28, -0.10], 'XZY');
  c.part(tailA, P.box(0.074, 0.19, 0.026), color, { at: [0.05, -0.08, -0.02], rot: [0.22, 0.18, 0.52] });
  const tailB = c.bone('scarfTip', tailA, [0.10, -0.14, -0.04], 'XZY');
  c.part(tailB, P.box(0.068, 0.15, 0.022), deep, { at: [0.045, -0.06, -0.015], rot: [0.28, 0.22, 0.68] });
  // Small woven fringe tabs at tip
  for (const offset of [-0.02, 0, 0.02]) {
    c.part(tailB, P.box(0.012, 0.036, 0.012), shade(color, 0.74), { at: [0.08 + offset * 0.4, -0.135, -0.025 + offset * 0.3], rot: [0.28, 0.22, 0.72] });
  }
}

function addTravelerHoodAndSatchel(c: Ctx, coatColor: string): void {
  const hoodShadow = shade(coatColor, 0.78);
  // Folded coat hood resting on upper back beneath the scarf
  c.part('torso', P.ellipsoid(0.118, 0.064, 0.068, 12, 7), coatColor, { at: [0, 0.232, -0.115], rot: [0.35, 0, 0] });
  c.part('torso', P.ellipsoid(0.086, 0.042, 0.042, 10, 6), hoodShadow, { at: [0, 0.244, -0.106], rot: [0.2, 0, 0] });

  // Coat skirt hem flare so the short teal hooded coat reads clearly from behind
  torsoRing(c, -0.042, 0.085, coatColor, 0.024, 'hips');
  torsoRing(c, -0.082, 0.022, shade(coatColor, 0.8), 0.026, 'hips');

  // Cross-body leather strap from left shoulder (+X) down to right hip (-X) on both back and chest
  const leather = HARBOR_PALETTE.satchelLeather;
  const strapDark = shade(leather, 0.76);
  c.part('torso', P.box(0.032, 0.36, 0.014), strapDark, { at: [0.0, 0.145, -0.138], rot: [0.04, 0, -0.74] });
  c.part('torso', P.box(0.032, 0.36, 0.014), strapDark, { at: [0.0, 0.145, 0.132], rot: [-0.04, 0, -0.74] });
  // Brass strap buckle on back
  c.part('torso', P.box(0.038, 0.026, 0.018), HARBOR_PALETTE.brass, { at: [0.035, 0.18, -0.142], rot: [0.04, 0, -0.74] });

  // Sculpted leather star-map satchel resting at right hip (-X, slightly back)
  c.part('hips', P.box(0.118, 0.135, 0.064), leather, { at: [-0.155, -0.02, -0.045], rot: [0.08, -0.45, 0.14] });
  c.part('hips', P.box(0.124, 0.058, 0.070), shade(leather, 0.84), { at: [-0.156, 0.024, -0.046], rot: [0.08, -0.45, 0.14] });
  c.part('hips', P.box(0.024, 0.032, 0.016), HARBOR_PALETTE.brass, { at: [-0.172, -0.005, -0.072], rot: [0.08, -0.45, 0.14] });
  // Rolled parchment star-map tucked horizontally under the satchel flap
  c.part('hips', P.cylinder(0.018, 0.018, 0.135, 8), HARBOR_PALETTE.paper, { at: [-0.154, 0.056, -0.044], rot: [0.12, -0.45, Math.PI / 2 + 0.08] });
}

interface LanternRig {
  root: Group;
  core: Object3D;
  update(elapsed: number, dt: number, moving: number, seated: boolean): void;
}

/** Shared materials for the traveler's hand-held glowing brass lantern. */
let lanternMats: {
  brassDark: ShaderMaterial;
  brassWarm: ShaderMaterial;
  amberGlass: ShaderMaterial;
  flameCore: ShaderMaterial;
  halo: ShaderMaterial;
} | undefined;

function getLanternMaterials() {
  if (!lanternMats) {
    const halo = new ShaderMaterial({
      name: 'TravelerLanternHalo',
      transparent: true,
      depthWrite: false,
      userData: { noOutline: true, castShadow: false, ignoreDepthPrepass: true },
      uniforms: {
        uColorInner: { value: new Color('#fff0b5') },
        uColorOuter: { value: new Color('#ffab42') },
        uPulse: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        uniform float uPulse;
        varying vec2 vUv;
        void main() {
          vUv = position.xy;
          vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float size = 0.46 * (0.94 + 0.06 * uPulse);
          center.xy += position.xy * size;
          center.z += 0.09;
          gl_Position = projectionMatrix * center;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorInner;
        uniform vec3 uColorOuter;
        uniform float uPulse;
        varying vec2 vUv;
        void main() {
          float r = length(vUv);
          float soft = smoothstep(1.0, 0.0, r);
          float core = smoothstep(0.55, 0.0, r);
          float alpha = (soft * soft * 0.34 + core * core * 0.28) * (0.9 + 0.1 * uPulse);
          vec3 col = mix(uColorOuter, uColorInner, core);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    overlayBlending(halo, true);

    lanternMats = {
      brassDark: createToonMaterial({ color: '#4d3d2a', alwaysAlive: true, name: 'LanternBrassDark', castShadow: false }),
      brassWarm: createToonMaterial({ color: HARBOR_PALETTE.brass, alwaysAlive: true, emissive: 0.14, name: 'LanternBrassWarm', castShadow: false }),
      amberGlass: createToonMaterial({ color: '#ffc462', alwaysAlive: true, emissive: 1.5, name: 'LanternGlass', castShadow: false }),
      flameCore: createToonMaterial({ color: '#fff3c4', alwaysAlive: true, emissive: 2.2, noOutline: true, name: 'LanternFlame', castShadow: false }),
      halo,
    };
  }
  return lanternMats;
}

const tmpHandPos = new Vector3();
const tmpHandQuat = new Quaternion();
const tmpHandScale = new Vector3();
const tmpSwingQuat = new Quaternion();
const tmpSwingEuler = new Euler();

/** Attach a sculpted glowing brass lantern cleanly to `attachments.hand`, with pendulum swing & halo. */
function attachTravelerLantern(hand: Object3D): LanternRig {
  const mats = getLanternMaterials();
  const root = new Group();
  root.name = 'TravelerBrassLantern';

  const addMesh = (geo: Mesh['geometry'], mat: ShaderMaterial, pos: [number, number, number], rot?: [number, number, number], scale?: [number, number, number]) => {
    const m = new Mesh(geo, mat);
    m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    if (scale) m.scale.set(...scale);
    m.castShadow = false;
    root.add(m);
    return m;
  };

  // Brass wire handle bail resting right inside the traveler's fingers
  addMesh(new TorusGeometry(0.036, 0.006, 7, 14), mats.brassDark, [0, -0.012, 0]);
  // Hanging hook collar + stepped hood cap
  addMesh(new CylinderGeometry(0.016, 0.024, 0.022, 8), mats.brassWarm, [0, -0.044, 0]);
  addMesh(new ConeGeometry(0.066, 0.042, 8), mats.brassDark, [0, -0.072, 0]);
  addMesh(new CylinderGeometry(0.068, 0.062, 0.014, 8), mats.brassWarm, [0, -0.094, 0]);

  // Glowing faceted amber lantern glass + inner warm flame core
  const glass = addMesh(new CylinderGeometry(0.047, 0.042, 0.104, 8), mats.amberGlass, [0, -0.148, 0]);
  const core = new Object3D();
  core.name = 'LanternLightCore';
  core.position.set(0, -0.148, 0);
  root.add(core);

  const flame = new Mesh(new SphereGeometry(0.024, 8, 6), mats.flameCore);
  flame.scale.set(0.85, 1.35, 0.85);
  flame.userData.noOutline = true;
  core.add(flame);

  // Four slim brass protective frame struts around the glass
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    addMesh(new BoxGeometry(0.007, 0.112, 0.007), mats.brassDark, [Math.cos(angle) * 0.052, -0.148, Math.sin(angle) * 0.052]);
  }

  // Heavy stepped brass base
  addMesh(new CylinderGeometry(0.058, 0.066, 0.022, 8), mats.brassDark, [0, -0.208, 0]);
  addMesh(new CylinderGeometry(0.068, 0.060, 0.012, 8), mats.brassWarm, [0, -0.222, 0]);

  // Subtle additive billboard halo radiating warm twilight light around the glass
  const haloMesh = new Mesh(new PlaneGeometry(2, 2), mats.halo);
  haloMesh.name = 'TravelerLanternHaloMesh';
  haloMesh.renderOrder = 6;
  haloMesh.frustumCulled = false;
  haloMesh.userData.noOutline = true;
  haloMesh.userData.ignoreDepthPrepass = true;
  core.add(haloMesh);

  hand.add(root);
  hand.userData.lanternCore = core;
  hand.userData.lanternGlass = glass;

  let swingPitch = 0;
  let swingRoll = 0;
  let prevMoving = 0;

  return {
    root,
    core,
    update(elapsed: number, dt: number, moving: number, seated: boolean) {
      hand.matrix.decompose(tmpHandPos, tmpHandQuat, tmpHandScale);
      const accel = dt > 0.001 ? clamp((moving - prevMoving) / dt, -4, 4) : 0;
      prevMoving = moving;

      // Natural pendulum hang: counter-rotate hand orientation so lantern hangs vertically along +Y,
      // then layer soft breeze + walking stride swing.
      const moveAmt = seated ? 0 : clamp(moving, 0, 1.8);
      const targetPitch = Math.sin(elapsed * (2.6 + moveAmt * 3.8)) * (0.045 + moveAmt * 0.14) - accel * 0.055;
      const targetRoll = Math.cos(elapsed * (2.1 + moveAmt * 1.9)) * (0.035 + moveAmt * 0.075);
      swingPitch = damp(swingPitch, targetPitch, 9, dt);
      swingRoll = damp(swingRoll, targetRoll, 8, dt);

      tmpSwingEuler.set(swingPitch, 0, swingRoll, 'XYZ');
      tmpSwingQuat.setFromEuler(tmpSwingEuler);
      root.quaternion.copy(tmpHandQuat).invert().multiply(tmpSwingQuat);

      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.5 + Math.sin(elapsed * 5.3) * 0.35);
      mats.halo.uniforms.uPulse.value = pulse;
      flame.scale.set(0.84 + pulse * 0.07, 1.28 + pulse * 0.16, 0.84 + pulse * 0.07);
    },
  };
}

/** Read the exact world-space position of the traveler's hand-held glowing brass lantern core. */
export function getLanternWorldPosition(character: Character, out: Vector3): Vector3 | null {
  const core = character.attachments?.hand?.userData.lanternCore as Object3D | undefined;
  if (!core) return null;
  core.updateWorldMatrix(true, false);
  return core.getWorldPosition(out);
}

export function playerSpec(look: WardrobeState = DEFAULT_WARDROBE): HumanoidSpec {
  const outfit = wardrobeOutfit(look);
  return {
    id: 'player',
    scale: 1.0,
    build: 'child',
    alive: true,
    skin: SKIN_WARM,
    shirt: outfit.top.color,
    pants: outfit.bottom.color,
    shoes: outfit.shoes.color,
    outfit,
    decorate(c) {
      applyHair(c, look.hair, HAIR_TRAVELER);
      addTousledTufts(c, HAIR_TRAVELER);
      addScarf(c, HARBOR_PALETTE.scarfRust, true);
      addTravelerHoodAndSatchel(c, outfit.top.color);
    },
    animate(F, a) {
      const sitBlend = clamp(a.w.sit, 0, 1);
      const glideW = a.ease('glide', a.input.gliding ? 1 : 0, 12);
      const bank = clamp(a.input.glideBank ?? 0, -1, 1);
      if (a.has('scarfTail')) {
        // Gentle harbor breeze constantly ruffles the rust scarf; running & gliding sweep it back
        const wind = a.move + glideW * 1.25;
        const breeze = Math.sin(a.t * (2.8 + wind * 2.4)) * (0.10 + wind * 0.14);
        const lift = 0.16 + wind * 0.26 + Math.sin(a.t * 1.35) * 0.05;
        F.rot(a.ix.scarfTail, lift + breeze * 0.35, 0.06, breeze * 0.75 - bank * 0.25 * glideW);
        if (a.has('scarfTip')) {
          const tipWave = Math.sin(a.t * (3.6 + wind * 2.8) - 0.9) * (0.14 + wind * 0.20);
          F.rot(a.ix.scarfTip, 0.12 + wind * 0.20, 0.08, tipWave - bank * 0.2 * glideW);
        }
      }
      if (glideW > 0.005) {
        // Joyful paper-wing soaring posture: both hands raised cleanly overhead gripping the brass trapeze bar,
        // legs trailing smoothly in the evening wind, torso banking gently into turns.
        const sway = Math.sin(a.t * 4.2) * 0.07;
        F.mixRot(a.ix.armL, -0.26, 0.06, 2.70, glideW);
        F.mixRot(a.ix.armR, -0.26, -0.06, -2.70, glideW);
        F.mixRot(a.ix.foreL, -0.22, 0, -0.14, glideW);
        F.mixRot(a.ix.foreR, -0.22, 0, 0.14, glideW);
        F.mixRot(a.ix.thighL, 0.36 + sway, 0, 0.06, glideW);
        F.mixRot(a.ix.thighR, 0.24 - sway, 0, -0.06, glideW);
        F.mixRot(a.ix.shinL, 0.42 + sway * 0.6, 0, 0, glideW);
        F.mixRot(a.ix.shinR, 0.56 - sway * 0.6, 0, 0, glideW);
        F.mixRot(a.ix.footL, 0.45, 0, 0, glideW);
        F.mixRot(a.ix.footR, 0.45, 0, 0, glideW);
        F.addRot(a.ix.torso, 0.16 * glideW, 0, -bank * 0.24 * glideW);
        F.addRot(a.ix.head, -0.18 * glideW, bank * 0.16 * glideW, bank * 0.08 * glideW);
      }
      if (a.input.carrying === 'lantern') {
        const carry = (1 - sitBlend) * (1 - glideW);
        if (carry > 0.01) {
          // Hold right arm outward & slightly forward so the glowing brass lantern reads clearly beside the coat (`concept-gameplay.jpg`)
          F.mixRot(a.ix.armR, -0.34 + Math.sin(a.t * 2.2) * 0.03 - a.move * 0.05, 0.08, -0.52, carry * 0.9);
          F.mixRot(a.ix.foreR, -0.58 - a.move * 0.06, 0, 0.24, carry * 0.9);
        }
        if (sitBlend > 0.01) {
          // When seated on the bluff bench, rest the lantern softly near the traveler's knee
          F.addRot(a.ix.armR, -0.18 * sitBlend, 0, -0.12 * sitBlend);
          F.addRot(a.ix.foreR, -0.25 * sitBlend, 0, 0);
        }
      }
    },
  };
}

export const SPECS: Record<HumanoidId, HumanoidSpec> = {
  player: playerSpec(DEFAULT_WARDROBE),
  keeper: {
    id: 'keeper',
    scale: 1.07,
    build: 'adult',
    skin: SKIN_TANNED,
    shirt: HARBOR_PALETTE.navyCoat,
    pants: '#222f43',
    shoes: '#2d231e',
    browColor: HAIR_SILVER,
    outfit: {
      top: {
        kind: 'jacket',
        color: HARBOR_PALETTE.navyCoat,
        sleeve: 'long',
        collar: 'mandarin',
        trim: HARBOR_PALETTE.brass,
        buttons: HARBOR_PALETTE.brass,
        open: '#d9cfb8',
        hem: -0.062,
      },
      bottom: { kind: 'trousers', color: '#222f43', belt: '#1a2332' },
      shoes: { kind: 'leather', color: '#2d231e' },
    },
    decorate(c) {
      applyHair(c, 'buzz', HAIR_SILVER);
      // Peaked navy harbor master cap + dark visor + brass anchor badge (`concept-gameplay.jpg`)
      c.part('head', P.cylinder(0.255, 0.232, 0.115, 16), HARBOR_PALETTE.navyCoat, { at: [0, c.head.cy + 0.175, 0.01] });
      c.part('head', P.cylinder(0.235, 0.235, 0.024, 16), '#1b2434', { at: [0, c.head.cy + 0.128, 0.01] });
      c.part('head', P.box(0.32, 0.024, 0.165), '#17202e', { at: [0, c.head.cy + 0.12, 0.175], rot: [0.2, 0, 0] });
      c.part('head', P.disc(0.034, 10), HARBOR_PALETTE.brass, { at: [0, c.head.cy + 0.168, 0.242] });
      // Oversized glowing brass pocket watch held in right hand (`concept-gameplay.jpg`)
      const watch = c.bone('pocketWatch', 'handR', [0, -0.045, 0.065], 'XZY');
      c.part(watch, P.cylinder(0.088, 0.088, 0.024, 16), HARBOR_PALETTE.brass, { rot: [Math.PI / 2, 0, 0] });
      c.part(watch, P.torus(0.022, 0.006, 10, 5), HARBOR_PALETTE.brass, { at: [0, 0.098, 0] });
      c.glow(watch, P.disc(0.072, 14), HARBOR_PALETTE.paper, { at: [0, 0, 0.014] });
      c.ink(watch, P.box(0.008, 0.048, 0.005), { at: [0, 0.018, 0.018], rot: [0, 0, 0.35] });
      c.ink(watch, P.box(0.007, 0.036, 0.005), { at: [-0.014, 0.008, 0.018], rot: [0, 0, -1.1] });
    },
    animate(F, a) {
      // Periodically lift & inspect the oversized brass pocket watch when idle (gentle 7.5s rhythm)
      const busy = a.input.talking || a.w.wave > 0.2 || a.w.cheer > 0.2;
      const cycle = Math.sin(a.t * 0.85);
      const inspect = busy ? 0 : clamp((cycle - 0.15) * 1.4, 0, 1);
      if (inspect > 0.01) {
        F.mixRot(a.ix.armR, -0.82, -0.18, -0.22, inspect * 0.9);
        F.mixRot(a.ix.foreR, -1.12, 0.25, 0.12, inspect * 0.9);
        F.addRot(a.ix.head, 0.24 * inspect, -0.18 * inspect, 0);
      } else if (!busy) {
        // Hold watch politely at waist height even when resting
        F.addRot(a.ix.armR, -0.22, 0, -0.08);
        F.addRot(a.ix.foreR, -0.45, 0, 0);
      }
    },
  },
  clockmaker: {
    id: 'clockmaker',
    scale: 1.03,
    build: 'adult',
    skin: SKIN_WARM,
    shirt: '#c59258',
    pants: '#423f3c',
    shoes: '#4b3626',
    browColor: HAIR_CHESTNUT,
    outfit: {
      top: { kind: 'jacket', color: '#c59258', sleeve: 'rolled', collar: 'shirt', trim: '#8c6234', open: '#efe3c8' },
      vest: { color: '#5c4630', buttons: HARBOR_PALETTE.brass, trim: '#7c5d3c' },
      bottom: { kind: 'trousers', color: '#423f3c', belt: '#5b3f29' },
      shoes: { kind: 'boot', color: '#4b3626', sole: '#2e2016' },
    },
    decorate(c) {
      applyHair(c, 'ponytail', HAIR_CHESTNUT);
      // Round brass calibrator spectacles perched cleanly
      for (const sign of [1, -1]) {
        const pt = c.headPoint(sign * 0.095, c.head.cy + 0.018, 0.016);
        c.part('head', P.torus(0.044, 0.006, 12, 5), HARBOR_PALETTE.brass, { at: pt.at, rot: pt.rot });
      }
      c.part('head', P.box(0.042, 0.007, 0.007), HARBOR_PALETTE.brass, { at: [0, c.head.cy + 0.018, c.head.rz + 0.018] });
      // Small brass clock-winding key in right hand
      c.part('handR', P.cylinder(0.009, 0.009, 0.12, 8), HARBOR_PALETTE.brass, { at: [0, -0.05, 0.055], rot: [Math.PI / 2, 0, 0] });
      c.part('handR', P.torus(0.028, 0.007, 10, 5), HARBOR_PALETTE.brass, { at: [0, -0.05, 0.0], rot: [0, Math.PI / 2, 0] });
    },
  },
  lightkeeper: {
    id: 'lightkeeper',
    scale: 1.09,
    build: 'adult',
    skin: SKIN_TANNED,
    shirt: '#395362',
    pants: '#2b3744',
    shoes: '#4b3624',
    outfit: {
      top: { kind: 'jacket', color: '#395362', sleeve: 'long', collar: 'mandarin', trim: '#273b47', open: '#cfc3ab', hem: -0.068 },
      bottom: { kind: 'trousers', color: '#2b3744' },
      shoes: { kind: 'boot', color: '#4b3624', sole: '#2c1e14' },
    },
    decorate(c) {
      // Weathered rain-cloak shoulder capelet
      torsoRing(c, 0.215, 0.145, '#314957', 0.036, 'torso');
      torsoRing(c, 0.275, 0.045, '#253844', 0.032, 'torso');
      // Warm terracotta knit watch cap with cream pom
      skullShell(c, y => (y > 0.08 ? HARBOR_PALETTE.roofTerracotta : HARBOR_PALETTE.roofTerracottaDark), { grow: 0.034, cutY: 0.05, seg: 18 });
      c.part('head', P.ellipsoid(0.046, 0.046, 0.046, 8, 6), HARBOR_PALETTE.plasterCream, { at: [0, c.head.cy + c.head.ry + 0.045, -0.02] });
    },
  },
  passenger: {
    id: 'passenger',
    scale: 1.01,
    build: 'adult',
    skin: SKIN_WARM,
    shirt: '#d9cab0',
    pants: '#44576b',
    shoes: '#5a3d2b',
    outfit: {
      top: { kind: 'jacket', color: '#d9cab0', sleeve: 'long', collar: 'mandarin', trim: '#b7a483', hem: -0.05 },
      bottom: { kind: 'skirt', color: '#44576b' },
      shoes: { kind: 'boot', color: '#5a3d2b' },
    },
    decorate(c) {
      applyHair(c, 'bob', HAIR_DARK);
      addScarf(c, HARBOR_PALETTE.plasterPeach, true);
      // Small vintage leather suitcase in right hand
      c.part('handR', P.box(0.072, 0.17, 0.24), '#7a5236', { at: [-0.03, -0.15, 0.01] });
      c.part('handR', P.box(0.076, 0.022, 0.246), HARBOR_PALETTE.brass, { at: [-0.03, -0.09, 0.01] });
      c.part('handR', P.torus(0.028, 0.007, 8, 5, Math.PI), '#4f3421', { at: [-0.03, -0.058, 0.01], rot: [0, Math.PI / 2, 0] });
      // Crisp undated ivory boat ticket held in left hand
      c.glow('handL', P.box(0.042, 0.006, 0.072), HARBOR_PALETTE.paper, { at: [0.01, -0.04, 0.052], rot: [0.35, 0.2, 0] });
    },
    animate(F, a) {
      if (a.has('scarfTail')) {
        const w = Math.sin(a.t * 2.2) * 0.08;
        F.rot(a.ix.scarfTail, 0.12 + w * 0.4, 0, w);
      }
      // Keep ticket hand gently poised when not gesturing
      if (!a.input.talking && a.w.cheer < 0.1 && a.w.wave < 0.1) {
        F.addRot(a.ix.armL, -0.26, 0, 0.06);
        F.addRot(a.ix.foreL, -0.58, 0, 0);
      }
    },
  },
  boatwright: {
    id: 'boatwright',
    scale: 1.07,
    build: 'adult',
    skin: SKIN_TANNED,
    shirt: '#dfd6c2',
    pants: '#3a4b5c',
    shoes: '#523c2a',
    torso: { w: 1.08, belly: 0.025 },
    outfit: {
      top: { kind: 'longsleeve', color: '#dfd6c2', sleeve: 'rolled', stripes: { color: '#3b5873' } },
      apron: { color: '#845f40', bib: true, tie: '#5c412c' },
      bottom: { kind: 'rolled', color: '#3a4b5c', cuff: '#506478' },
      shoes: { kind: 'canvas', color: '#523c2a', sole: '#d9ceb8' },
    },
    decorate(c) {
      applyHair(c, 'flat', HAIR_CHESTNUT);
      // Coiled hemp mooring rope slung across left wrist + wooden caulking mallet in right hand
      c.part('handL', P.torus(0.052, 0.012, 10, 6), HARBOR_PALETTE.rope, { at: [0.01, -0.06, 0.02], rot: [0.3, Math.PI / 2, 0] });
      c.part('handR', P.cylinder(0.011, 0.012, 0.15, 8), '#7a5638', { at: [0, -0.05, 0.04], rot: [Math.PI / 2, 0, 0] });
      c.part('handR', P.cylinder(0.032, 0.032, 0.078, 10), '#5d3f28', { at: [0, -0.05, 0.115], rot: [0, 0, Math.PI / 2] });
    },
  },
};

const inverse = new Matrix4();
const lookLocal = new Vector3();

const view = { camera: null as Camera | null, frame: 0, frustum: new Frustum(), matrix: new Matrix4(), center: new Vector3(), sphere: new Sphere() };
let nextSlot = 0;

export function setSkinView(camera: Camera | null): void {
  view.camera = camera;
  view.frame++;
  if (!camera) return;
  view.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  view.frustum.setFromProjectionMatrix(view.matrix);
}

function skinDue(group: Group, height: number, slot: number): boolean {
  const camera = view.camera;
  if (!camera) return true;
  group.getWorldPosition(view.center);
  const d = view.center.distanceTo(camera.position);
  if (d < 5) return true;
  view.sphere.set(view.center, height * 1.3);
  if (!view.frustum.intersectsSphere(view.sphere)) return false;
  return d < 12 || (view.frame + slot) % 2 === 0;
}

interface Rigged {
  rig: Rig;
  meshes: SkinMesh[];
  height: number;
  attachments: Record<string, { bone: Bone; offset: Matrix4 }>;
  step(pose: CharacterPose, look: Vector3 | null): void;
  animator?: unknown;
  state?: Record<string, number>;
}

function riggedHumanoid(id: HumanoidId, variant?: Partial<HumanoidSpec>): Rigged {
  const build = buildHumanoid({ ...SPECS[id], ...variant }, characterMaterials());
  const animator = new HumanoidAnimator(build);
  const frame: Frame = { dt: 0, input: { elapsed: 0, dt: 0, moving: 0, airborne: false, verticalSpeed: 0 }, look: null };
  return {
    rig: build.rig,
    meshes: build.meshes,
    height: build.height,
    attachments: Object.fromEntries(Object.entries(build.attachments).map(([name, entry]) => [name, { bone: entry.bone, offset: entry.offset }])),
    step: (pose, look) => { frame.dt = pose.dt; frame.input = pose; frame.look = look; animator.update(frame); },
    animator,
    state: build.state,
  };
}

function riggedCat(): Rigged {
  const build = buildCat(characterMaterials());
  const animator = new CatAnimator(build);
  return {
    rig: build.rig,
    meshes: build.meshes,
    height: build.height,
    attachments: Object.fromEntries(Object.entries(build.attachments).map(([name, entry]) => [name, { bone: entry.bone, offset: new Matrix4().makeTranslation(...entry.at) }])),
    step: (pose, look) => animator.update(pose, look),
  };
}

export function createCharacter(id: NpcId | HumanoidId, variant?: Partial<HumanoidSpec>): Character {
  const group = new Group();
  group.name = `Character:${id}`;
  const rigged = id === 'cat' ? riggedCat() : riggedHumanoid(id, variant);
  for (const skin of rigged.meshes) group.add(skin.mesh);
  const slot = nextSlot++;
  const contact = new ContactShadow(rigged.rig, rigged.height);
  group.add(contact.mesh);
  if (import.meta.env?.DEV) group.userData.animator = rigged.animator;
  if (rigged.state) group.userData.characterState = rigged.state;
  const syncs: (() => void)[] = [];
  const attachments: NonNullable<Character['attachments']> = {};
  for (const [name, entry] of Object.entries(rigged.attachments)) {
    const object = new Object3D();
    object.name = name;
    object.matrixAutoUpdate = false;
    group.add(object);
    syncs.push(() => { object.matrix.multiplyMatrices(entry.bone.world, entry.offset); object.matrixWorldNeedsUpdate = true; });
    (attachments as Record<string, Object3D>)[name] = object;
  }

  let lanternRig: LanternRig | null = null;
  let gliderRig: OrigamiGliderRig | null = null;
  if (id === 'player') {
    if (attachments.hand) {
      lanternRig = attachTravelerLantern(attachments.hand);
    }
    gliderRig = createOrigamiGliderRig();
    group.add(gliderRig.gliderGroup);
  }

  const character: Character = {
    group,
    height: rigged.height,
    attachments,
    update(pose: CharacterPose) {
      let look: Vector3 | null = null;
      if (pose.lookAt) {
        group.updateWorldMatrix(true, false);
        lookLocal.copy(pose.lookAt).applyMatrix4(inverse.copy(group.matrixWorld).invert());
        look = lookLocal;
      }
      rigged.step(pose, look);
      if (skinDue(group, rigged.height, slot)) {
        for (const skin of rigged.meshes) skin.update();
      }
      contact.update();
      for (const sync of syncs) sync();
      if (lanternRig) {
        const showLantern = pose.carrying !== null && !pose.gliding;
        lanternRig.root.visible = showLantern;
        if (showLantern) {
          lanternRig.update(pose.elapsed, pose.dt, pose.moving, !!pose.seated || pose.gesture === 'sit');
        }
      }
      if (gliderRig) {
        gliderRig.update(pose.elapsed, pose.dt, !!pose.gliding, pose.glideBank ?? 0, pose.verticalSpeed);
      }
      const visibility = group.userData.cameraVisibility as number | undefined;
      if (visibility !== undefined) {
        const visible = visibility > 0.12;
        for (const skin of rigged.meshes) skin.mesh.visible = visible;
        contact.mesh.visible = visible;
        if (attachments.hand) attachments.hand.visible = visible;
        if (gliderRig && !visible) gliderRig.gliderGroup.visible = false;
      }
    },
  };
  character.update({ elapsed: 0, dt: 0, moving: 0, airborne: false, verticalSpeed: 0, carrying: id === 'player' ? 'lantern' : null });
  return character;
}
