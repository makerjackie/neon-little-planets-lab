import { Vector3, type PerspectiveCamera } from 'three';
import type { NpcId } from '../chapter/data';
import { getAmbientLine } from '../chapter/dialogues';
import type { Resident, StoryState } from '../contracts';

interface BubbleSlot {
  id: NpcId;
  el: HTMLElement;
  textEl: HTMLElement;
  visible: boolean;
  lastTick: number;
  lastLine: string;
  isReactionStyle: boolean;
}

interface ActiveReaction {
  text: string;
  until: number;
  maxRange: number;
}

const MIN_DIST = 0.45;
const MAX_DIST = 7.6;

const proj = new Vector3();
const headPos = new Vector3();

/** Lightweight projected floating ambient & live-reaction speech bubbles for nearby harbor residents.
 * Never intercepts pointer events or interrupts player movement. */
export class AmbientBubbles {
  private readonly layer: HTMLElement;
  private readonly slots = new Map<NpcId, BubbleSlot>();
  private readonly reactions = new Map<NpcId, ActiveReaction>();
  private lastElapsed = 0;

  constructor(root: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'ambient-bubbles-layer';
    this.layer.setAttribute('aria-hidden', 'true');
    root.appendChild(this.layer);
  }

  private slotFor(id: NpcId): BubbleSlot {
    let slot = this.slots.get(id);
    if (!slot) {
      const el = document.createElement('div');
      el.className = 'ambient-bubble';
      const textEl = document.createElement('span');
      textEl.className = 'ambient-bubble-text';
      el.appendChild(textEl);
      this.layer.appendChild(el);
      slot = { id, el, textEl, visible: false, lastTick: -1, lastLine: '', isReactionStyle: false };
      this.slots.set(id, slot);
    }
    return slot;
  }

  /** Immediately pop a warm live reaction bubble over a specific resident (e.g. Wind-Call or Rope untie). */
  triggerReaction(id: NpcId, text: string, duration = 3.5, maxRange = 10.5): void {
    this.reactions.set(id, {
      text,
      until: this.lastElapsed + duration,
      maxRange,
    });
  }

  clearReactions(): void {
    this.reactions.clear();
  }

  hideAll(): void {
    for (const slot of this.slots.values()) {
      if (slot.visible) {
        slot.visible = false;
        slot.el.classList.remove('is-visible');
      }
    }
  }

  update(
    residents: readonly Resident[],
    camera: PerspectiveCamera,
    playerPos: Vector3,
    story: StoryState,
    elapsed: number,
    active: boolean,
    talkingId?: NpcId,
  ): void {
    this.lastElapsed = elapsed;
    if (!active) {
      this.hideAll();
      return;
    }

    // Prune expired reactions
    for (const [id, r] of this.reactions) {
      if (elapsed >= r.until) this.reactions.delete(id);
    }

    // Priority reactions always show up to their maxRange; ambient murmurs pick at most 2 calm nearby residents
    const chosen = new Set<NpcId>();
    for (const r of residents) {
      if (!r.present || r.id === talkingId) continue;
      const reaction = this.reactions.get(r.id);
      if (reaction && r.position.distanceTo(playerPos) <= reaction.maxRange) {
        chosen.add(r.id);
      }
    }

    const candidates: { resident: Resident; dist: number }[] = [];
    for (const r of residents) {
      if (!r.present || r.id === talkingId || chosen.has(r.id)) continue;
      const dist = r.position.distanceTo(playerPos);
      if (dist >= MIN_DIST && dist <= MAX_DIST) {
        candidates.push({ resident: r, dist });
      }
    }
    candidates.sort((a, b) => a.dist - b.dist);
    const ambientBudget = Math.max(0, 2 - chosen.size);
    for (const c of candidates.slice(0, ambientBudget)) {
      chosen.add(c.resident.id);
    }

    const w = window.innerWidth;
    const h = window.innerHeight;

    for (const r of residents) {
      const slot = this.slotFor(r.id);
      if (!chosen.has(r.id)) {
        if (slot.visible) {
          slot.visible = false;
          slot.el.classList.remove('is-visible');
        }
        if (slot.isReactionStyle) {
          slot.isReactionStyle = false;
          slot.el.classList.remove('is-reaction');
        }
        continue;
      }

      const reaction = this.reactions.get(r.id);
      const lift = r.id === 'cat' ? 0.58 : r.id === 'keeper' || r.id === 'lightkeeper' ? 0.88 : 0.78;
      headPos.copy(r.focusPosition).addScaledVector(r.normal, lift);
      proj.copy(headPos).project(camera);

      const inFront = proj.z > -1 && proj.z < 1;
      const padX = Math.min(126, w * 0.32);
      const sx = Math.min(w - padX, Math.max(padX, (proj.x * 0.5 + 0.5) * w));
      const sy = (-proj.y * 0.5 + 0.5) * h;
      const onScreen = inFront && proj.x > -1.08 && proj.x < 1.08 && sy > 70 && sy < h - 88;

      if (reaction) {
        if (!onScreen) {
          if (slot.visible) {
            slot.visible = false;
            slot.el.classList.remove('is-visible');
          }
          continue;
        }
        if (slot.lastLine !== reaction.text) {
          slot.lastLine = reaction.text;
          slot.textEl.textContent = reaction.text;
        }
        if (!slot.isReactionStyle) {
          slot.isReactionStyle = true;
          slot.el.classList.add('is-reaction');
        }
      } else {
        if (slot.isReactionStyle) {
          slot.isReactionStyle = false;
          slot.el.classList.remove('is-reaction');
        }
        // Gentle 10.5-second ambient cadence with quiet breathing pause between murmurs
        const offset = r.id.charCodeAt(0) * 1.7;
        const cycle = (elapsed + offset) % 10.5;
        const showWindow = cycle < 6.4;
        const tick = Math.floor((elapsed + offset) / 10.5);

        if (!showWindow || !onScreen) {
          if (slot.visible) {
            slot.visible = false;
            slot.el.classList.remove('is-visible');
          }
          continue;
        }

        if (slot.lastTick !== tick || !slot.lastLine) {
          const line = getAmbientLine(r.id, story, tick);
          slot.lastTick = tick;
          if (line !== slot.lastLine) {
            slot.lastLine = line;
            slot.textEl.textContent = line;
          }
        }
      }

      slot.el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
      if (!slot.visible) {
        slot.visible = true;
        slot.el.classList.add('is-visible');
      }
    }
  }
}
