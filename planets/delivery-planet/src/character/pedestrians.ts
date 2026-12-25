import {
  CapsuleGeometry, CylinderGeometry, Group, Mesh, PlaneGeometry, ShaderMaterial,
  SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS, type DistrictId } from '../chapter/data';
import type { World } from '../contracts';
import type { CollisionWorld } from '../physics';
import { overlayBlending } from '../art/blend';
import { createToonMaterial } from '../art/toon';
import { advanceOnSphere, sphereOrientation, sphereTangent, turnHeading } from '../sphere';

export interface PedestrianEntity {
  id: string;
  name: string;
  district: DistrictId;
  group: Group;
  position: Vector3;
  normal: Vector3;
  forward: Vector3;
  height: number;
  bubbleText: string | null;
  bubbleTimer: number;
}

export interface PedestrianManager {
  group: Group;
  pedestrians: PedestrianEntity[];
  onHonk(origin: Vector3): number;
  update(dt: number, elapsed: number, riderPos: Vector3, riderSpeed: number): void;
}

type HairStyle = 'bob' | 'cap' | 'ponytail' | 'beanie' | 'short';
type HeldProp = 'none' | 'boba' | 'phone' | 'bag';

interface PedSeed {
  id: string;
  name: string;
  district: DistrictId;
  lat: number;
  lon: number;
  coat: string;
  pants: string;
  hair: string;
  accent: string;
  hairStyle: HairStyle;
  prop: HeldProp;
  patrolDist: number;
  speed: number;
  lines: string[];
}

const PEDESTRIAN_SEEDS: PedSeed[] = [
  {
    id: 'ped_bbq_1', name: '夜宵食客阿强', district: 'nightmarket', lat: 3.4, lon: -6.2,
    coat: '#e5684d', pants: '#2d3748', hair: '#1c202b', accent: '#ffd36b', hairStyle: 'short', prop: 'boba',
    patrolDist: 2.0, speed: 0.68,
    lines: ['烤串好香啊！', '小哥慢点骑！', '再加两串羊肉！'],
  },
  {
    id: 'ped_bbq_2', name: '螺蛳粉爱好者小美', district: 'nightmarket', lat: -4.2, lon: 5.8,
    coat: '#f29cb4', pants: '#3b4a66', hair: '#2c2224', accent: '#fff0d6', hairStyle: 'ponytail', prop: 'bag',
    patrolDist: 1.8, speed: 0.65,
    lines: ['辛苦啦！', '袋鼠耳朵好可爱！', '夜宵救星来了！'],
  },
  {
    id: 'ped_bbq_3', name: '夜市摄影师老周', district: 'nightmarket', lat: 6.4, lon: 9.2,
    coat: '#5ca9a4', pants: '#273142', hair: '#292e3a', accent: '#f7c548', hairStyle: 'cap', prop: 'phone',
    patrolDist: 2.2, speed: 0.58,
    lines: ['帅呆了！', '这车灯拍出来真好看！', '小哥注意安全呀！'],
  },
  {
    id: 'ped_bbq_4', name: '撸串大叔老陈', district: 'nightmarket', lat: -2.6, lon: -9.5,
    coat: '#d99a4e', pants: '#2a3242', hair: '#232732', accent: '#fff2d8', hairStyle: 'short', prop: 'boba',
    patrolDist: 1.7, speed: 0.56,
    lines: ['今晚爆单啦？', '老张烤串真香！', '小哥一路顺风！'],
  },
  {
    id: 'ped_vil_1', name: '握手楼租客小陈', district: 'village', lat: 25.5, lon: -39.0,
    coat: '#7ba7e2', pants: '#2c3344', hair: '#1d222e', accent: '#f5e6cc', hairStyle: 'beanie', prop: 'phone',
    patrolDist: 1.9, speed: 0.70,
    lines: ['辛苦啦！', '下车跑楼梯超快！', '五星好评提前安排！'],
  },
  {
    id: 'ped_vil_2', name: '楼下乘凉阿婆', district: 'village', lat: 30.8, lon: -45.5,
    coat: '#a987c9', pants: '#353d4f', hair: '#cfd4dc', accent: '#ffd27a', hairStyle: 'bob', prop: 'bag',
    patrolDist: 1.4, speed: 0.45,
    lines: ['小哥慢点骑！', '这么晚还在跑单呀', '路口有台阶小心点！'],
  },
  {
    id: 'ped_cbd_1', name: '加班白领林总', district: 'cbd', lat: 24.0, lon: 41.0,
    coat: '#d8e3ec', pants: '#253144', hair: '#1e2430', accent: '#3ce3dd', hairStyle: 'short', prop: 'phone',
    patrolDist: 2.3, speed: 0.82,
    lines: ['我的冰美式到了没？', '续命咖啡靠你了！', '帅呆了！'],
  },
  {
    id: 'ped_cbd_2', name: '设计师小赵', district: 'cbd', lat: 28.5, lon: 47.2,
    coat: '#5373b8', pants: '#252b38', hair: '#2e2420', accent: '#ff7b3b', hairStyle: 'bob', prop: 'boba',
    patrolDist: 2.1, speed: 0.76,
    lines: ['我的冰美式到了没？', '辛苦啦！', '加满五星打赏！'],
  },
  {
    id: 'ped_sub_1', name: '末班地铁乘客小李', district: 'subway', lat: -1.8, lon: 91.5,
    coat: '#65b384', pants: '#2b3446', hair: '#1e222c', accent: '#ffe18c', hairStyle: 'cap', prop: 'bag',
    patrolDist: 2.5, speed: 0.86,
    lines: ['小哥慢点骑！', '我的奶茶快到啦！', '嘀嘀声好清脆！'],
  },
  {
    id: 'ped_sub_2', name: '便利店夜班店员', district: 'subway', lat: -6.5, lon: 97.2,
    coat: '#48b8d0', pants: '#243040', hair: '#242936', accent: '#ffca52', hairStyle: 'ponytail', prop: 'none',
    patrolDist: 1.5, speed: 0.55,
    lines: ['急单打包好啦！', '辛苦啦！', '记得小心蛋糕哦！'],
  },
  {
    id: 'ped_apt_1', name: '夜跑青年大鹏', district: 'apartments', lat: 12.2, lon: 164.8,
    coat: '#f2a14a', pants: '#273042', hair: '#1d212b', accent: '#ffffff', hairStyle: 'cap', prop: 'none',
    patrolDist: 2.8, speed: 1.05,
    lines: ['帅呆了！', '前面斜坡可以飞！', '小哥冲鸭！'],
  },
  {
    id: 'ped_apt_2', name: '遛狗邻居小晴', district: 'apartments', lat: 16.8, lon: 171.6,
    coat: '#df7d96', pants: '#344056', hair: '#2c2220', accent: '#ffe399', hairStyle: 'bob', prop: 'bag',
    patrolDist: 2.0, speed: 0.62,
    lines: ['烤串好香啊！', '小哥慢点骑！', '辛苦啦！'],
  },
  {
    id: 'ped_coast_1', name: '海边看星星少女', district: 'coast', lat: -27.2, lon: -11.5,
    coat: '#89b8d9', pants: '#2c3950', hair: '#1f2330', accent: '#ffd86b', hairStyle: 'ponytail', prop: 'boba',
    patrolDist: 1.8, speed: 0.55,
    lines: ['灯塔夜景真美！', '小哥辛苦啦！', '海风吹着太舒服啦！'],
  },
  {
    id: 'ped_coast_2', name: '海边吉他手阿杰', district: 'coast', lat: -31.0, lon: -18.2,
    coat: '#e8a25d', pants: '#283448', hair: '#252020', accent: '#6be5d8', hairStyle: 'beanie', prop: 'phone',
    patrolDist: 1.6, speed: 0.52,
    lines: ['给袋鼠骑手写首歌！', '今晚海风好温柔！', '小龙虾到了喊我！'],
  },
];

interface InternalPed extends PedestrianEntity {
  seed: PedSeed;
  homeNormal: Vector3;
  patrolDir: Vector3;
  walkPhase: number;
  patrolT: number;
  patrolSign: number;
  reactTimer: number;
  hopTimer: number;
  zoomCooldown: number;
  lineCursor: number;
  bodyGroup: Group;
  headGroup: Group;
  leftArm: Group;
  rightArm: Group;
  leftLeg: Group;
  rightLeg: Group;
}

function makePedMat(color: string, emissive = 0): ShaderMaterial {
  const mat = createToonMaterial({ color, alwaysAlive: true, emissive, name: `Ped_${color}` });
  mat.userData.smoothInkNormal = true;
  return mat;
}

function createPedShadow(): Mesh {
  const geo = new PlaneGeometry(0.56, 0.56);
  geo.rotateX(-Math.PI / 2);
  const mat = new ShaderMaterial({
    name: 'PedShadow',
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv*2.0-1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vUv; void main(){ float a = smoothstep(1.0,0.1,length(vUv))*0.34; gl_FragColor = vec4(0.05,0.08,0.15,a); }`,
    userData: { noOutline: true, castShadow: false },
  });
  overlayBlending(mat, false);
  const mesh = new Mesh(geo, mat);
  mesh.position.y = 0.015;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  mesh.renderOrder = 3;
  return mesh;
}

function buildPedestrianMesh(seed: PedSeed): {
  group: Group;
  bodyGroup: Group;
  headGroup: Group;
  leftArm: Group;
  rightArm: Group;
  leftLeg: Group;
  rightLeg: Group;
} {
  const group = new Group();
  group.name = `Ped_${seed.id}`;
  group.add(createPedShadow());

  const matCoat = makePedMat(seed.coat);
  const matPants = makePedMat(seed.pants);
  const matHair = makePedMat(seed.hair);
  const matAccent = makePedMat(seed.accent);
  const matSkin = makePedMat('#f4c9a8');
  const matEye = makePedMat('#1a202c');
  const matBlush = makePedMat('#f09590');
  const matWhite = makePedMat('#f4f1e8');

  const bodyGroup = new Group();
  bodyGroup.position.y = 0.43;
  group.add(bodyGroup);

  // Smooth organic capsule torso (rounded shoulders & soft coat hem — zero stiff blocky slabs!)
  const torso = new Mesh(new CapsuleGeometry(0.155, 0.19, 8, 14), matCoat);
  torso.scale.set(1.04, 1.0, 0.84);
  torso.position.y = 0.22;
  bodyGroup.add(torso);

  // Soft rounded scarf / collar ring
  const collar = new Mesh(new TorusGeometry(0.125, 0.036, 8, 14), matAccent);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.39;
  bodyGroup.add(collar);

  // Expressive round stylized head + varied hairstyle
  const headGroup = new Group();
  headGroup.position.set(0, 0.44, 0);
  bodyGroup.add(headGroup);

  const head = new Mesh(new SphereGeometry(0.156, 14, 12), matSkin);
  head.position.y = 0.145;
  headGroup.add(head);

  // Cute eyes + tiny rosy cheek accents
  for (const s of [-1, 1]) {
    const eye = new Mesh(new SphereGeometry(0.020, 8, 8), matEye);
    eye.position.set(s * 0.052, 0.152, 0.142);
    headGroup.add(eye);
    const blush = new Mesh(new SphereGeometry(0.022, 6, 6), matBlush);
    blush.scale.set(1.2, 0.65, 0.4);
    blush.position.set(s * 0.088, 0.122, 0.122);
    headGroup.add(blush);
  }

  // Stylized organic hair cap + variation
  const hairCap = new Mesh(new SphereGeometry(0.168, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), matHair);
  hairCap.position.set(0, 0.16, -0.015);
  hairCap.rotation.x = -0.22;
  headGroup.add(hairCap);

  if (seed.hairStyle === 'bob') {
    const bobBack = new Mesh(new SphereGeometry(0.164, 12, 10), matHair);
    bobBack.scale.set(1.06, 0.85, 0.92);
    bobBack.position.set(0, 0.115, -0.042);
    headGroup.add(bobBack);
  } else if (seed.hairStyle === 'ponytail') {
    const pony = new Mesh(new CapsuleGeometry(0.052, 0.14, 6, 8), matHair);
    pony.position.set(0, 0.13, -0.175);
    pony.rotation.x = 0.45;
    headGroup.add(pony);
  } else if (seed.hairStyle === 'cap') {
    const capDome = new Mesh(new SphereGeometry(0.172, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), matAccent);
    capDome.position.set(0, 0.175, -0.005);
    headGroup.add(capDome);
    const brim = new Mesh(new CylinderGeometry(0.15, 0.16, 0.018, 12, 1, false, -0.8, 1.6), matAccent);
    brim.position.set(0, 0.19, 0.095);
    headGroup.add(brim);
  } else if (seed.hairStyle === 'beanie') {
    const beanie = new Mesh(new SphereGeometry(0.174, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), matAccent);
    beanie.scale.set(1.0, 1.15, 1.0);
    beanie.position.set(0, 0.175, -0.01);
    headGroup.add(beanie);
    const pom = new Mesh(new SphereGeometry(0.042, 8, 8), matWhite);
    pom.position.set(0, 0.365, -0.02);
    headGroup.add(pom);
  }

  // Smooth organic capsule arms + optional cute street prop
  const makeArm = (side: -1 | 1): Group => {
    const arm = new Group();
    arm.position.set(side * 0.18, 0.35, 0);
    const limb = new Mesh(new CapsuleGeometry(0.042, 0.21, 6, 8), matCoat);
    limb.position.y = -0.14;
    arm.add(limb);
    const hand = new Mesh(new SphereGeometry(0.040, 8, 8), matSkin);
    hand.position.y = -0.295;
    arm.add(hand);
    return arm;
  };
  const leftArm = makeArm(1);
  const rightArm = makeArm(-1);
  bodyGroup.add(leftArm, rightArm);

  if (seed.prop === 'boba') {
    const cup = new Mesh(new CylinderGeometry(0.036, 0.026, 0.11, 8), matWhite);
    cup.position.set(0, -0.31, 0.05);
    leftArm.add(cup);
    const straw = new Mesh(new CylinderGeometry(0.006, 0.006, 0.07, 6), matAccent);
    straw.position.set(0, -0.24, 0.05);
    leftArm.add(straw);
  } else if (seed.prop === 'phone') {
    const phone = new Mesh(new CapsuleGeometry(0.024, 0.04, 4, 6), makePedMat('#7ff5ff', 0.8));
    phone.scale.set(0.9, 1.0, 0.32);
    phone.position.set(0, -0.30, 0.055);
    leftArm.add(phone);
  } else if (seed.prop === 'bag') {
    const tote = new Mesh(new CapsuleGeometry(0.068, 0.08, 6, 8), matAccent);
    tote.scale.set(0.55, 1.0, 1.15);
    tote.position.set(0.03, -0.38, 0);
    leftArm.add(tote);
  }

  // Smooth capsule legs + rounded organic shoes (ZERO square box shoes!)
  const makeLeg = (side: -1 | 1): Group => {
    const leg = new Group();
    leg.position.set(side * 0.084, 0.02, 0);
    const limb = new Mesh(new CapsuleGeometry(0.052, 0.25, 6, 8), matPants);
    limb.position.y = -0.19;
    leg.add(limb);
    const shoe = new Mesh(new CapsuleGeometry(0.046, 0.075, 5, 8), matAccent);
    shoe.rotation.x = Math.PI / 2;
    shoe.scale.set(1.0, 1.0, 0.78);
    shoe.position.set(0, -0.385, 0.028);
    leg.add(shoe);
    return leg;
  };
  const leftLeg = makeLeg(1);
  const rightLeg = makeLeg(-1);
  bodyGroup.add(leftLeg, rightLeg);

  return { group, bodyGroup, headGroup, leftArm, rightArm, leftLeg, rightLeg };
}

function sampleDryGround(world: World, collision: CollisionWorld, normal: Vector3): Vector3 | null {
  const n = normal.clone().normalize();
  const baseR = world.sampleRadius(n);
  if (!Number.isFinite(baseR) || baseR < SEA_RADIUS + 0.14) return null;
  const hit = collision.supportAt(n.clone().multiplyScalar(baseR + 2.4), n, 3.2);
  if (hit && hit.normal.dot(n) > 0.78) {
    const hr = hit.point.length();
    if (hr >= SEA_RADIUS + 0.12 && hr <= baseR + 1.0 && !world.isWater(hit.point)) {
      if (collision.penetration(hit.point.clone().addScaledVector(n, 0.05), n, 1.05, 0.28) < 0.03) {
        return hit.point.clone().addScaledVector(n, 0.015);
      }
    }
  }
  const fallback = n.clone().multiplyScalar(baseR + 0.015);
  if (world.isWater(fallback)) return null;
  if (collision.penetration(fallback.clone().addScaledVector(n, 0.05), n, 1.05, 0.28) > 0.03) return null;
  return fallback;
}

function findSafePedPosition(world: World, collision: CollisionWorld, targetNormal: Vector3): Vector3 {
  const direct = sampleDryGround(world, collision, targetNormal);
  if (direct) return direct;
  const up = targetNormal.clone().normalize();
  const tang = sphereTangent(up);
  for (let dist = 0.8; dist <= 4.2; dist += 0.8) {
    for (let k = 0; k < 10; k++) {
      const d = tang.clone().applyAxisAngle(up, (k / 10) * Math.PI * 2);
      const step = advanceOnSphere(up, d, d, dist, world.radius);
      const cand = sampleDryGround(world, collision, step.normal);
      if (cand) return cand;
    }
  }
  const r = Math.max(SEA_RADIUS + 0.25, world.sampleRadius(up));
  return up.multiplyScalar(Number.isFinite(r) ? r + 0.015 : PLANET_RADIUS + 0.04);
}

/** Populate 14 lively smooth stylized late-night city residents who stroll, wave & cheer! */
export function createPedestrians(world: World, collision: CollisionWorld): PedestrianManager {
  const group = new Group();
  group.name = 'NightCityPedestrians';

  const list: InternalPed[] = [];
  const tmpToRider = new Vector3();

  PEDESTRIAN_SEEDS.forEach((seed, idx) => {
    const visual = buildPedestrianMesh(seed);
    const startPos = findSafePedPosition(world, collision, dir(seed.lat, seed.lon));
    const startNormal = startPos.clone().normalize();
    const patrolDir = sphereTangent(startNormal, new Vector3(Math.cos(idx * 1.4), 0.2, Math.sin(idx * 1.4)));

    visual.group.position.copy(startPos);
    visual.group.quaternion.copy(sphereOrientation(startNormal, patrolDir));
    group.add(visual.group);

    list.push({
      id: seed.id,
      name: seed.name,
      district: seed.district,
      group: visual.group,
      position: startPos.clone(),
      normal: startNormal.clone(),
      forward: patrolDir.clone(),
      height: 1.08,
      bubbleText: null,
      bubbleTimer: 0,
      seed,
      homeNormal: startNormal.clone(),
      patrolDir: patrolDir.clone(),
      walkPhase: idx * 1.17,
      patrolT: 0,
      patrolSign: idx % 2 === 0 ? 1 : -1,
      reactTimer: 0,
      hopTimer: 0,
      zoomCooldown: 0,
      lineCursor: idx % seed.lines.length,
      bodyGroup: visual.bodyGroup,
      headGroup: visual.headGroup,
      leftArm: visual.leftArm,
      rightArm: visual.rightArm,
      leftLeg: visual.leftLeg,
      rightLeg: visual.rightLeg,
    });
  });

  const triggerReaction = (ped: InternalPed, riderPos: Vector3, bubbleSeconds: number) => {
    ped.reactTimer = Math.max(ped.reactTimer, 2.8);
    ped.hopTimer = 0.45;
    ped.bubbleText = ped.seed.lines[ped.lineCursor % ped.seed.lines.length];
    ped.lineCursor += 1;
    ped.bubbleTimer = Math.max(ped.bubbleTimer, bubbleSeconds);
    tmpToRider.subVectors(riderPos, ped.position);
    if (tmpToRider.lengthSq() > 0.01) {
      ped.forward.copy(sphereTangent(ped.normal, tmpToRider));
    }
  };

  return {
    group,
    pedestrians: list,

    onHonk(origin: Vector3): number {
      let count = 0;
      for (const ped of list) {
        if (ped.position.distanceTo(origin) <= 11.5) {
          triggerReaction(ped, origin, 3.6);
          count += 1;
        }
      }
      return count;
    },

    update(dt: number, elapsed: number, riderPos: Vector3, riderSpeed: number): void {
      const delta = Math.min(0.1, Math.max(0, dt));
      for (const ped of list) {
        if (ped.bubbleTimer > 0) {
          ped.bubbleTimer = Math.max(0, ped.bubbleTimer - delta);
          if (ped.bubbleTimer === 0) ped.bubbleText = null;
        }
        if (ped.zoomCooldown > 0) ped.zoomCooldown = Math.max(0, ped.zoomCooldown - delta);
        if (ped.hopTimer > 0) ped.hopTimer = Math.max(0, ped.hopTimer - delta);

        const dist = ped.position.distanceTo(riderPos);

        if (dist < 3.4 && riderSpeed > 2.4 && ped.zoomCooldown <= 0) {
          ped.zoomCooldown = 6.5;
          triggerReaction(ped, riderPos, 3.2);
        }

        if (ped.reactTimer > 0) {
          ped.reactTimer = Math.max(0, ped.reactTimer - delta);
          tmpToRider.subVectors(riderPos, ped.position);
          if (tmpToRider.lengthSq() > 0.01) {
            ped.forward.copy(turnHeading(ped.forward, tmpToRider, ped.normal, 1 - Math.exp(-delta * 10)));
          }
          const hop = ped.hopTimer > 0 ? Math.sin((ped.hopTimer / 0.45) * Math.PI) * 0.20 : 0;
          ped.bodyGroup.position.y = 0.43 + hop;
          const wave = Math.sin(elapsed * 16) * 0.58;
          ped.rightArm.rotation.set(-2.38, 0, 0.36 + wave);
          ped.leftArm.rotation.set(-0.32, 0, -0.2);
          ped.leftLeg.rotation.set(0, 0, 0);
          ped.rightLeg.rotation.set(0, 0, 0);
          ped.bodyGroup.rotation.z = Math.sin(elapsed * 8) * 0.05;
          ped.headGroup.rotation.set(0, Math.sin(elapsed * 5) * 0.16, 0);
        } else {
          const blockedByRider = dist < 1.85;
          if (!blockedByRider && ped.seed.patrolDist > 0.2) {
            const stepLen = ped.seed.speed * delta;
            ped.patrolT += stepLen * ped.patrolSign;
            if (Math.abs(ped.patrolT) >= ped.seed.patrolDist) {
              ped.patrolSign *= -1;
              ped.patrolT = Math.max(-ped.seed.patrolDist, Math.min(ped.seed.patrolDist, ped.patrolT));
            }
            const walkDir = ped.patrolDir.clone().multiplyScalar(ped.patrolSign);
            const next = advanceOnSphere(ped.normal, ped.forward, walkDir, stepLen, world.radius);
            const nextPos = sampleDryGround(world, collision, next.normal);
            if (nextPos) {
              ped.position.copy(nextPos);
              ped.normal.copy(nextPos).normalize();
              ped.patrolDir.copy(sphereTangent(ped.normal, ped.patrolDir));
              ped.forward.copy(turnHeading(ped.forward, walkDir, ped.normal, 1 - Math.exp(-delta * 8)));
              ped.walkPhase += delta * (4.8 + ped.seed.speed * 3.2);
            } else {
              ped.patrolSign *= -1;
            }
          }

          const stride = blockedByRider ? 0 : Math.sin(ped.walkPhase) * 0.46;
          const bob = blockedByRider ? Math.sin(elapsed * 2.4) * 0.012 : Math.abs(Math.sin(ped.walkPhase)) * 0.036;
          ped.bodyGroup.position.y = 0.43 + bob;
          ped.bodyGroup.rotation.z = blockedByRider ? 0 : Math.sin(ped.walkPhase) * 0.035;
          ped.leftLeg.rotation.set(stride, 0, 0);
          ped.rightLeg.rotation.set(-stride, 0, 0);
          ped.leftArm.rotation.set(ped.seed.prop !== 'none' ? -0.45 : -stride * 0.78, 0, -0.1);
          ped.rightArm.rotation.set(stride * 0.78, 0, 0.1);
          ped.headGroup.rotation.set(0, Math.sin(elapsed * 1.4 + ped.walkPhase * 0.2) * 0.15, 0);
        }

        ped.group.position.copy(ped.position);
        ped.group.quaternion.copy(sphereOrientation(ped.normal, ped.forward));
        ped.group.up.copy(ped.normal);
      }
    },
  };
}
