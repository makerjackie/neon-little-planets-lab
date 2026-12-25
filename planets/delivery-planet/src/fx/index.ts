import { Color, Group, Vector3 } from 'three';
import type { ActiveBeaconSpec, BeaconKind, DeliveryFx, FxFrame } from '../contracts';
import { createBeaconsAndRouteFx } from './beacons';
import { createSparkleBursts } from './burst';
import { createWaterRipples } from './ripples';
import { fxUniforms } from './shared';

/** Complete MRT-safe delivery visual effects suite:
 * - Architectural pickup (amber-gold) & drop-off (emerald-green) vertical light columns + floating rings
 * - Ground-hugging neon road chevrons (`>>>`) & aerial guidance arc (`triggerRouteGuide`)
 * - Rear-wheel fiery golden-orange turbo sparks (`update`)
 * - Celebratory coin/confetti bursts & drink-spill splashes (`burst`) + shallow cove ripples (`emitRipple`). */
export function createDeliveryFx(): DeliveryFx {
  const group = new Group();
  group.name = 'DeliveryPlanetFx';

  const beacons = createBeaconsAndRouteFx();
  const bursts = createSparkleBursts();
  const ripples = createWaterRipples();

  group.add(beacons.group, bursts.group, ripples.mesh);

  const scratchColor = new Color();
  const offsetPos = new Vector3();

  return {
    group,
    setBeacons(list: ActiveBeaconSpec[]) {
      beacons.setBeacons(list);
    },
    triggerRouteGuide(origin: Vector3, originNormal: Vector3, targetNormal: Vector3, kind: BeaconKind) {
      beacons.triggerRouteGuide(origin, originNormal, targetNormal, kind);
    },
    burst(position: Vector3, normal: Vector3, colorHex = 0xffca52, count = 36) {
      const style = scratchColor.setHex(colorHex).getStyle();
      bursts.trigger(position, normal, style);
      if (count >= 28) {
        offsetPos.copy(position).addScaledVector(normal, 0.34);
        bursts.trigger(offsetPos, normal, colorHex === 0x37f08b ? '#98ffca' : '#ffeb99');
      }
    },
    emitRipple(position: Vector3, normal: Vector3) {
      ripples.emit(position, normal);
    },
    update(frame: FxFrame) {
      fxUniforms.uTime.value = frame.time;
      if (frame.playerPosition) fxUniforms.uPlayer.value.copy(frame.playerPosition);
      if (frame.playerNormal) fxUniforms.uPlayerUp.value.copy(frame.playerNormal);
      if (typeof window !== 'undefined') {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        fxUniforms.uPixelHeight.value = Math.max(480, window.innerHeight * dpr);
      }
      beacons.update(frame);
    },
  };
}
