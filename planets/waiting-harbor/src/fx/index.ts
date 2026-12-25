import { Group, type Vector3 } from 'three';
import type { EnvironmentFx, FxFrame, TicketSpotFx, World } from '../contracts';
import { fxUniforms } from './shared';
import { createFireflies } from './fireflies';
import { createSeaGulls } from './gulls';
import { createChimneySmoke } from './smoke';
import { createSparkleBursts } from './burst';
import { createWindGuide } from './wind-guide';
import { createWaterRipples } from './ripples';
import { createTicketCollectibles } from './tickets';
import { createPaperBoats } from './paper-boats';

/** Atmospheric twilight FX & interactive visual toys for 《等风港》:
 * - Golden fireflies & warm wind-motes drifting over starflower slopes, pier & town alleys
 * - White folded-paper sea gulls gliding in banked arcs over the cove & lighthouse
 * - Gentle rising chimney smoke puffs over cottages
 * - Pooled warm celebratory golden sparkle bursts on fable interactions
 * - 「提灯呼风」curved-sphere lantern chime wave + glowing origami bird wind-guide
 * - Shallow-water wade concentric foam-turquoise ripples
 * - 5 sculpted glowing origami paper-boat / star-ticket collectibles with spiral pickup burst
 * - Manually launched glowing cream-and-gold origami paper boats drifting across the bay */
export async function createEnvironmentFx(world: World): Promise<EnvironmentFx> {
  const group = new Group();
  group.name = 'HarborFx';

  const fireflies = createFireflies(world);
  const gulls = createSeaGulls();
  const smoke = createChimneySmoke(world);
  const bursts = createSparkleBursts();
  const windGuide = createWindGuide(world);
  const ripples = createWaterRipples();
  const tickets = createTicketCollectibles();
  const paperBoats = createPaperBoats(world, (pos, norm) => ripples.emit(pos, norm));

  group.add(
    fireflies.mesh,
    gulls.mesh,
    smoke.mesh,
    bursts.group,
    windGuide.group,
    ripples.mesh,
    tickets.group,
    paperBoats.group,
  );

  let currentTime = 0;

  return {
    group,
    update(frame: FxFrame) {
      currentTime = frame.time;
      fxUniforms.uTime.value = frame.time;
      fxUniforms.uDusk.value = Math.min(1, Math.max(0, frame.twilight));
      if (typeof window !== 'undefined') {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        fxUniforms.uPixelHeight.value = Math.max(480, window.innerHeight * dpr);
      }
      if (frame.playerPosition) fxUniforms.uPlayer.value.copy(frame.playerPosition);
      if (frame.playerNormal) fxUniforms.uPlayerUp.value.copy(frame.playerNormal);
      gulls.update(frame.time);
      windGuide.update(frame.time, frame.dt);
      tickets.update(frame.time, frame.dt);
      paperBoats.update(frame.time, frame.dt);
    },
    burst(position: Vector3, normal: Vector3, color: string) {
      bursts.trigger(position, normal, color);
    },
    setDusk(amount: number) {
      fxUniforms.uDusk.value = Math.min(1, Math.max(0, amount));
    },
    triggerWindCall(origin: Vector3, normal: Vector3, targetNormal?: Vector3 | null) {
      windGuide.trigger(origin, normal, targetNormal);
    },
    emitRipple(position: Vector3, normal: Vector3) {
      ripples.emit(position, normal);
    },
    launchPaperBoat(position: Vector3, normal: Vector3, forward: Vector3) {
      return paperBoats.launch(position, normal, forward);
    },
    getBoatLights() {
      return paperBoats.getLights();
    },
    setTickets(spots: readonly TicketSpotFx[]) {
      tickets.setTickets(spots);
    },
    collectTicketFx(id: string) {
      tickets.collect(id);
    },
    stats() {
      return {
        fxMeshes: group.children.length,
        fireflies: fireflies.count,
        gulls: gulls.count,
        smokePuffs: smoke.count,
        activeBursts: bursts.activeCount(currentTime),
        activeWindGuides: windGuide.activeCount(currentTime),
        activeRipples: ripples.activeCount(currentTime),
        activeTickets: tickets.activeCount(),
        activePaperBoats: paperBoats.activeCount(),
      };
    },
  };
}
