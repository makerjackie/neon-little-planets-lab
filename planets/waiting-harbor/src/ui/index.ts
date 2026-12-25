import type { PerspectiveCamera, Vector3 } from 'three';
import { DISTRICTS, type DistrictId, type NpcId } from '../chapter/data';
import type { Resident, StoryState } from '../contracts';
import { AmbientBubbles } from './bubbles';
import { TicketPostcardModal, type PostcardOptions } from './postcard';

export interface TouchInputState {
  x: number;
  y: number;
  jump: boolean;
}

export type GuideTarget = 'clock' | 'beacon' | 'ropes' | 'tickets';

const ICON_GLOBE = `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><ellipse cx="10" cy="10" rx="3.4" ry="7.5"/><path d="M3 10h14"/></svg>`;
const ICON_CAMERA = `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7.2a1.7 1.7 0 0 1 1.7-1.7h1.7l1.1-1.5h5l1.1 1.5h1.7A1.7 1.7 0 0 1 17 7.2v7.6a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 14.8Z"/><circle cx="10" cy="11" r="2.8"/></svg>`;
const ICON_SOUND_ON = `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8v4h3l4 3.2V4.8L7 8H4Z"/><path d="M14.2 7.4a3.6 3.6 0 0 1 0 5.2"/><path d="M16.2 5.4a6.3 6.3 0 0 1 0 9.2"/></svg>`;
const ICON_SOUND_OFF = `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8v4h3l4 3.2V4.8L7 8H4Z"/><path d="M14 8l3.5 4M17.5 8L14 12"/></svg>`;
const ICON_LANTERN = `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 4.2a2.5 2.5 0 0 1 5 0"/><path d="M6.2 6.5h7.6l-1 8.2a1.2 1.2 0 0 1-1.2 1.1H8.4a1.2 1.2 0 0 1-1.2-1.1l-1-8.2Z"/><path d="M10 9v3.4"/><path d="M6.6 15.8h6.8"/></svg>`;
const ICON_PAPER_BOAT = `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 11.8 5.2 15h9.6l2.7-3.2H2.5Z"/><path d="M5.5 11.8 10 5l4.5 6.8"/><path d="M10 5v6.8"/></svg>`;

/** Museum-grade minimalist twilight UI for 《给大人的小星球 · 等风港》:
 * title screen, unobtrusive glass HUD with clickable star medallions & paper-boat counter,
 * Lantern Wind-Call action pill, district overview chips, photo mode,
 * ambient & live-reaction bubbles, collectible ticket postcard & mobile touch controls. */
export class GameUI {
  private readonly titleOverlay: HTMLElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly restartBtn: HTMLButtonElement;
  private readonly hudEl: HTMLElement;
  private readonly districtNameEl: HTMLElement;
  private readonly clueEl: HTMLElement;
  private readonly clockMedallion: HTMLButtonElement;
  private readonly beaconMedallion: HTMLButtonElement;
  private readonly ropesMedallion: HTMLButtonElement;
  private readonly ropesLabelEl: HTMLElement;
  private readonly ticketsBadge: HTMLButtonElement;
  private readonly ticketsLabelEl: HTMLElement;
  private readonly paperBoatBtn: HTMLButtonElement;
  private readonly windCallBtn: HTMLButtonElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly overviewOverlay: HTMLElement;
  private readonly overviewChips: Map<DistrictId, HTMLButtonElement>;
  private readonly photoOverlay: HTMLElement;
  private readonly photoFlash: HTMLElement;
  private readonly promptEl: HTMLButtonElement;
  private readonly bannerEl: HTMLElement;
  private readonly bannerTextEl: HTMLElement;
  private readonly bannerActionBtn: HTMLButtonElement;
  private readonly toastEl: HTMLElement;
  private readonly controlsHintEl: HTMLElement;
  private readonly dialogueEl: HTMLElement;
  private readonly dialogueNameEl: HTMLElement;
  private readonly dialogueRoleEl: HTMLElement;
  private readonly dialogueTextEl: HTMLElement;
  private readonly dialogueStepEl: HTMLElement;
  private readonly dialogueNextBtn: HTMLButtonElement;
  private readonly touchEl: HTMLElement;
  private readonly touchInteractBtn: HTMLButtonElement;
  private readonly touchBoatBtn: HTMLButtonElement;
  private readonly touchWindBtn: HTMLButtonElement;
  private readonly bubbles: AmbientBubbles;
  private readonly postcard: TicketPostcardModal;

  private dialogueDone: (() => void) | null = null;
  private dialogueLines: string[] = [];
  private dialogueIndex = 0;
  private toastTimer = 0;
  private hintFadeTimer = 0;
  private bannerAction: (() => void) | null = null;
  private inPhotoMode = false;
  private uiHidden = false;
  private hudHidden = false;

  readonly touchInput: TouchInputState = { x: 0, y: 0, jump: false };

  onStart?: (fresh: boolean) => void;
  onToggleOverview?: () => void;
  onTravelDistrict?: (id: DistrictId) => void;
  onTogglePhotoMode?: () => void;
  onTakePhoto?: () => void;
  onToggleSound?: () => void;
  onInteractClick?: () => void;
  onWindCall?: () => void;
  onReleasePaperBoat?: () => void;
  onGuideClick?: (target: GuideTarget) => void;

  constructor(private readonly root: HTMLElement) {
    this.root.innerHTML = `
      <div class="title-screen" data-screen="title">
        <div class="title-top">
          <div class="title-kicker">给大人的小星球</div>
          <h1 class="title-main">等风港</h1>
          <div class="title-en">WAITING HARBOR</div>
        </div>
        <div class="title-bottom">
          <p class="title-poem">有些答案很大，只能放在很小的星球上。</p>
          <div class="title-actions">
            <button type="button" class="begin-button" data-action="start" disabled>登上这颗星球</button>
            <button type="button" class="title-restart hidden" data-action="restart">重新开始旅程</button>
          </div>
        </div>
      </div>

      <div class="hud-layer hidden" data-screen="hud">
        <div class="hud-top">
          <div class="hud-left">
            <div class="district-pill" data-role="objective">
              <span class="district-badge" data-role="district-name">港湾栈桥</span>
              <span class="pill-dot" aria-hidden="true">·</span>
              <span class="district-clue" data-role="clue">三根缆绳把小船系得很紧</span>
            </div>
            <div class="progress-strip" role="group" aria-label="星球唤醒进度与晚风引路">
              <button type="button" class="star-medallion" data-guide="clock" title="点击摇响提灯，指引前往天文钟楼">
                <span class="star-glyph" aria-hidden="true">✦</span><span>钟楼</span>
              </button>
              <button type="button" class="star-medallion" data-guide="beacon" title="点击摇响提灯，指引前往岬角灯塔">
                <span class="star-glyph" aria-hidden="true">✦</span><span>灯塔</span>
              </button>
              <button type="button" class="star-medallion" data-guide="ropes" title="点击摇响提灯，指引前往栈桥缆绳">
                <span class="star-glyph" aria-hidden="true">✦</span><span data-role="ropes-label">缆绳 0/3</span>
              </button>
              <button type="button" class="ticket-badge" data-guide="tickets" title="已收集的折纸船票记忆 · 点击呼风寻找下一只">
                <span class="ticket-glyph" aria-hidden="true">✧</span><span data-role="tickets-label">纸船 0/5</span>
              </button>
            </div>
          </div>
          <div class="hud-tools">
            <button type="button" class="hud-pill-btn" data-action="overview" title="星球全览 (M)">
              ${ICON_GLOBE}<span class="pill-key">M</span><span class="pill-label">星球全览</span>
            </button>
            <button type="button" class="hud-pill-btn" data-action="photo" title="拍照留念 (F)">
              ${ICON_CAMERA}<span class="pill-key">F</span><span class="pill-label">拍照留念</span>
            </button>
            <button type="button" class="hud-pill-btn icon-only" data-action="sound" title="开关音效" aria-label="开关音效">
              ${ICON_SOUND_ON}
            </button>
          </div>
        </div>
        <div class="hud-bottom-actions">
          <button type="button" class="paper-boat-btn hidden" data-action="paper-boat" title="放出一只发光折纸小船顺风漂向港湾 (G)">
            ${ICON_PAPER_BOAT}<span class="pill-key">G</span><span class="paper-boat-label">放纸船</span>
          </button>
          <button type="button" class="wind-call-btn" data-action="wind-call" title="摇响黄铜提灯，让晚风指引方向、招呼居民与橘猫 (R)">
            ${ICON_LANTERN}<span class="pill-key">R</span><span class="wind-call-label">寻风提灯</span>
          </button>
        </div>
        <div class="controls-hint" data-role="controls-hint">WASD 移动 · Shift 跑 · Space 跳/滑翔 · E 互动 · R 提灯 · G 放纸船 · M 全览 · F 拍照</div>
      </div>

      <div class="overview-layer hidden" data-screen="overview">
        <div class="overview-top">
          <div class="overview-title">等风港 · 星球全览</div>
          <button type="button" class="hud-pill-btn" data-action="exit-overview">返回星球 <span class="pill-key">M</span></button>
        </div>
        <div class="overview-chips" role="navigation" aria-label="星球区域快速前往">
          ${DISTRICTS.map(d => `<button type="button" class="district-chip" data-district="${d.id}"><span class="chip-dot"></span>${d.name}</button>`).join('')}
        </div>
      </div>

      <div class="photo-layer hidden" data-screen="photo">
        <div class="photo-frame-corners" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
        <div class="photo-bar">
          <button type="button" class="photo-shutter-btn" data-action="shutter">${ICON_CAMERA} 拍摄明信片</button>
          <button type="button" class="hud-pill-btn" data-action="exit-photo">退出 <span class="pill-key">F</span></button>
        </div>
      </div>
      <div class="photo-flash" aria-hidden="true"></div>

      <div class="poetic-toast hidden" data-role="toast" role="status" aria-live="polite"></div>

      <div class="scene-banner hidden" data-role="banner">
        <span class="banner-text"></span>
        <button type="button" class="banner-action hidden"></button>
      </div>

      <button type="button" class="action-prompt hidden" data-role="prompt"></button>

      <div class="dialogue-box hidden" data-role="dialogue" role="dialog" aria-live="polite">
        <div class="dialogue-head">
          <span class="dialogue-speaker"></span>
          <span class="dialogue-role"></span>
          <span class="dialogue-step"></span>
        </div>
        <p class="dialogue-line"></p>
        <div class="dialogue-foot">
          <button type="button" class="dialogue-next">继续 (E)</button>
        </div>
      </div>

      <div class="touch-controls hidden" data-role="touch">
        <div class="touch-stick" data-role="stick" aria-label="虚拟摇杆">
          <div class="touch-stick-knob" data-role="knob"></div>
        </div>
        <div class="touch-buttons">
          <button type="button" class="touch-action-btn interact hidden" data-action="touch-interact">互动</button>
          <div class="touch-buttons-row">
            <button type="button" class="touch-action-btn boat hidden" data-action="touch-boat" aria-label="放纸船">纸船</button>
            <button type="button" class="touch-action-btn wind" data-action="touch-wind" aria-label="寻风提灯">提灯</button>
            <button type="button" class="touch-action-btn jump" data-action="touch-jump">跳</button>
          </div>
        </div>
      </div>
    `;

    this.titleOverlay = this.root.querySelector<HTMLElement>('.title-screen')!;
    this.startBtn = this.root.querySelector<HTMLButtonElement>('[data-action="start"]')!;
    this.restartBtn = this.root.querySelector<HTMLButtonElement>('[data-action="restart"]')!;
    this.hudEl = this.root.querySelector<HTMLElement>('.hud-layer')!;
    this.districtNameEl = this.root.querySelector<HTMLElement>('[data-role="district-name"]')!;
    this.clueEl = this.root.querySelector<HTMLElement>('[data-role="clue"]')!;
    this.clockMedallion = this.root.querySelector<HTMLButtonElement>('[data-guide="clock"]')!;
    this.beaconMedallion = this.root.querySelector<HTMLButtonElement>('[data-guide="beacon"]')!;
    this.ropesMedallion = this.root.querySelector<HTMLButtonElement>('[data-guide="ropes"]')!;
    this.ropesLabelEl = this.root.querySelector<HTMLElement>('[data-role="ropes-label"]')!;
    this.ticketsBadge = this.root.querySelector<HTMLButtonElement>('[data-guide="tickets"]')!;
    this.ticketsLabelEl = this.root.querySelector<HTMLElement>('[data-role="tickets-label"]')!;
    this.paperBoatBtn = this.root.querySelector<HTMLButtonElement>('[data-action="paper-boat"]')!;
    this.windCallBtn = this.root.querySelector<HTMLButtonElement>('[data-action="wind-call"]')!;
    this.soundBtn = this.root.querySelector<HTMLButtonElement>('[data-action="sound"]')!;
    this.overviewOverlay = this.root.querySelector<HTMLElement>('.overview-layer')!;
    this.photoOverlay = this.root.querySelector<HTMLElement>('.photo-layer')!;
    this.photoFlash = this.root.querySelector<HTMLElement>('.photo-flash')!;
    this.promptEl = this.root.querySelector<HTMLButtonElement>('[data-role="prompt"]')!;
    this.bannerEl = this.root.querySelector<HTMLElement>('[data-role="banner"]')!;
    this.bannerTextEl = this.bannerEl.querySelector<HTMLElement>('.banner-text')!;
    this.bannerActionBtn = this.bannerEl.querySelector<HTMLButtonElement>('.banner-action')!;
    this.toastEl = this.root.querySelector<HTMLElement>('[data-role="toast"]')!;
    this.controlsHintEl = this.root.querySelector<HTMLElement>('[data-role="controls-hint"]')!;
    this.dialogueEl = this.root.querySelector<HTMLElement>('[data-role="dialogue"]')!;
    this.dialogueNameEl = this.root.querySelector<HTMLElement>('.dialogue-speaker')!;
    this.dialogueRoleEl = this.root.querySelector<HTMLElement>('.dialogue-role')!;
    this.dialogueTextEl = this.root.querySelector<HTMLElement>('.dialogue-line')!;
    this.dialogueStepEl = this.root.querySelector<HTMLElement>('.dialogue-step')!;
    this.dialogueNextBtn = this.root.querySelector<HTMLButtonElement>('.dialogue-next')!;
    this.touchEl = this.root.querySelector<HTMLElement>('[data-role="touch"]')!;
    this.touchInteractBtn = this.root.querySelector<HTMLButtonElement>('[data-action="touch-interact"]')!;
    this.touchBoatBtn = this.root.querySelector<HTMLButtonElement>('[data-action="touch-boat"]')!;
    this.touchWindBtn = this.root.querySelector<HTMLButtonElement>('[data-action="touch-wind"]')!;

    this.overviewChips = new Map();
    for (const btn of this.overviewOverlay.querySelectorAll<HTMLButtonElement>('.district-chip')) {
      const id = btn.dataset.district as DistrictId;
      this.overviewChips.set(id, btn);
      btn.addEventListener('click', () => this.onTravelDistrict?.(id));
    }

    this.bubbles = new AmbientBubbles(this.root);
    this.postcard = new TicketPostcardModal(this.root);

    this.startBtn.addEventListener('click', () => {
      this.enterPlayingView();
      this.onStart?.(false);
    });
    this.restartBtn.addEventListener('click', () => {
      this.enterPlayingView();
      this.onStart?.(true);
    });
    this.clockMedallion.addEventListener('click', () => this.onGuideClick?.('clock'));
    this.beaconMedallion.addEventListener('click', () => this.onGuideClick?.('beacon'));
    this.ropesMedallion.addEventListener('click', () => this.onGuideClick?.('ropes'));
    this.ticketsBadge.addEventListener('click', () => this.onGuideClick?.('tickets'));
    this.paperBoatBtn.addEventListener('click', () => this.onReleasePaperBoat?.());
    this.touchBoatBtn.addEventListener('click', e => {
      e.stopPropagation();
      this.onReleasePaperBoat?.();
    });
    this.windCallBtn.addEventListener('click', () => this.onWindCall?.());
    this.touchWindBtn.addEventListener('click', e => {
      e.stopPropagation();
      this.onWindCall?.();
    });

    this.root.querySelector<HTMLButtonElement>('[data-action="overview"]')!.addEventListener('click', () => this.onToggleOverview?.());
    this.root.querySelector<HTMLButtonElement>('[data-action="exit-overview"]')!.addEventListener('click', () => this.onToggleOverview?.());
    this.root.querySelector<HTMLButtonElement>('[data-action="photo"]')!.addEventListener('click', () => this.onTogglePhotoMode?.());
    this.root.querySelector<HTMLButtonElement>('[data-action="exit-photo"]')!.addEventListener('click', () => this.onTogglePhotoMode?.());
    this.root.querySelector<HTMLButtonElement>('[data-action="shutter"]')!.addEventListener('click', () => this.onTakePhoto?.());
    this.soundBtn.addEventListener('click', () => this.onToggleSound?.());
    this.promptEl.addEventListener('click', () => this.onInteractClick?.());
    this.touchInteractBtn.addEventListener('click', () => this.onInteractClick?.());
    this.bannerActionBtn.addEventListener('click', () => this.bannerAction?.());
    this.dialogueNextBtn.addEventListener('click', e => {
      e.stopPropagation();
      this.advanceDialogue();
    });
    this.dialogueEl.addEventListener('click', () => this.advanceDialogue());

    this.setupTouchControls();
  }

  get dialogueOpen(): boolean {
    return !this.dialogueEl.classList.contains('hidden');
  }

  get postcardOpen(): boolean {
    return this.postcard.isOpen;
  }

  get photoMode(): boolean {
    return this.inPhotoMode;
  }

  setSavedJourneyAvailable(hasSave: boolean): void {
    this.startBtn.textContent = hasSave ? '继续旅程' : '登上这颗星球';
    this.restartBtn.classList.toggle('hidden', !hasSave);
  }

  setLoadingProgress(percent: number, message?: string): void {
    const pct = Math.min(100, Math.max(0, Math.round(percent)));
    const firstLoad = document.getElementById('first-load');
    if (firstLoad) {
      firstLoad.style.setProperty('--first-progress', `${pct}%`);
      const num = firstLoad.querySelector<HTMLElement>('.load-percent');
      if (num) num.textContent = `${pct}%`;
      if (message) {
        const msg = firstLoad.querySelector<HTMLElement>('.load-message');
        if (msg) msg.textContent = message;
      }
    }
  }

  markReady(): void {
    this.setLoadingProgress(100, '晚风正好');
    const firstLoad = document.getElementById('first-load');
    if (firstLoad) {
      firstLoad.classList.add('done');
      firstLoad.style.opacity = '0';
      setTimeout(() => {
        firstLoad.hidden = true;
        firstLoad.style.display = 'none';
      }, 240);
    }
    this.startBtn.disabled = false;
  }

  enterTitleView(): void {
    this.titleOverlay.classList.remove('hidden');
    this.hudEl.classList.add('hidden');
    this.overviewOverlay.classList.add('hidden');
    this.photoOverlay.classList.add('hidden');
    this.touchEl.classList.add('hidden');
    this.promptEl.classList.add('hidden');
    this.bubbles.hideAll();
  }

  enterPlayingView(): void {
    this.titleOverlay.classList.add('hidden');
    this.hudEl.classList.remove('hidden');
    this.touchEl.classList.remove('hidden');
    this.hintFadeTimer = 11.5;
    this.controlsHintEl.classList.remove('faded');
  }

  setOverviewMode(active: boolean, currentDistrict?: DistrictId, visited?: readonly DistrictId[]): void {
    this.overviewOverlay.classList.toggle('hidden', !active);
    this.hudEl.classList.toggle('hidden', active || this.inPhotoMode || !this.titleOverlay.classList.contains('hidden'));
    this.touchEl.classList.toggle('hidden', active || this.inPhotoMode || !this.titleOverlay.classList.contains('hidden'));
    if (active) {
      this.promptEl.classList.add('hidden');
      this.bubbles.hideAll();
      this.syncOverviewChips(currentDistrict, visited);
    }
  }

  syncOverviewChips(currentDistrict?: DistrictId, visited?: readonly DistrictId[]): void {
    const visitedSet = new Set(visited ?? []);
    for (const [id, btn] of this.overviewChips) {
      btn.classList.toggle('is-current', id === currentDistrict);
      btn.classList.toggle('is-visited', visitedSet.has(id));
    }
  }

  setPhotoMode(active: boolean): void {
    this.inPhotoMode = active;
    this.photoOverlay.classList.toggle('hidden', !active);
    const inTitle = !this.titleOverlay.classList.contains('hidden');
    this.hudEl.classList.toggle('hidden', active || inTitle || !this.overviewOverlay.classList.contains('hidden'));
    this.touchEl.classList.toggle('hidden', active || inTitle || !this.overviewOverlay.classList.contains('hidden'));
    if (active) {
      this.promptEl.classList.add('hidden');
      this.bubbles.hideAll();
    }
  }

  flashPhotoShutter(): void {
    this.photoFlash.classList.remove('active');
    void this.photoFlash.offsetWidth;
    this.photoFlash.classList.add('active');
  }

  /** Brief warm golden pulse on the 「R 寻风提灯」 button when ringing the lantern. */
  pulseWindCallBtn(): void {
    this.windCallBtn.classList.remove('is-ringing');
    void this.windCallBtn.offsetWidth;
    this.windCallBtn.classList.add('is-ringing');
  }

  /** Show or hide the compact 「G 放纸船」 pill when the traveler approaches harbor/cove/pond water. */
  setNearWater(near: boolean): void {
    const show = near && !this.inPhotoMode && !this.dialogueOpen && !this.postcardOpen;
    this.paperBoatBtn.classList.toggle('hidden', !show);
    this.touchBoatBtn.classList.toggle('hidden', !show);
  }

  /** Brief warm golden pulse when launching a paper boat onto the water. */
  pulseBoatBtn(): void {
    this.paperBoatBtn.classList.remove('is-ringing');
    void this.paperBoatBtn.offsetWidth;
    this.paperBoatBtn.classList.add('is-ringing');
  }

  setSoundEnabled(enabled: boolean): void {
    this.soundBtn.innerHTML = enabled ? ICON_SOUND_ON : ICON_SOUND_OFF;
    this.soundBtn.classList.toggle('is-muted', !enabled);
    this.soundBtn.title = enabled ? '关闭音效' : '开启音效';
  }

  setDistrictClue(districtName: string, clue: string): void {
    if (this.districtNameEl.textContent !== districtName) this.districtNameEl.textContent = districtName;
    if (this.clueEl.textContent !== clue) this.clueEl.textContent = clue;
  }

  /** Sync the 3 clickable star medallions (`钟楼`, `灯塔`, `缆绳 X/3`) and `纸船 X/5` counter badge. */
  syncProgress(story: StoryState, ticketsCollected: number, ticketsTotal: number): void {
    const f = story.facts;
    const ropes = (f.rope_1_untied ? 1 : 0) + (f.rope_2_untied ? 1 : 0) + (f.rope_3_untied ? 1 : 0);
    const ropesLit = ropes >= 3 || f.boat_sailed;

    this.clockMedallion.classList.toggle('is-lit', f.clock_freed);
    this.beaconMedallion.classList.toggle('is-lit', f.beacon_opened);
    this.ropesMedallion.classList.toggle('is-lit', ropesLit);
    this.ropesMedallion.classList.toggle('is-partial', ropes > 0 && !ropesLit);

    const ropesText = f.boat_sailed ? '缆绳 3/3' : `缆绳 ${ropes}/3`;
    if (this.ropesLabelEl.textContent !== ropesText) this.ropesLabelEl.textContent = ropesText;

    const ticketText = `纸船 ${ticketsCollected}/${ticketsTotal}`;
    if (this.ticketsLabelEl.textContent !== ticketText) this.ticketsLabelEl.textContent = ticketText;
    this.ticketsBadge.classList.toggle('is-lit', ticketsCollected >= ticketsTotal && ticketsTotal > 0);
    this.ticketsBadge.classList.toggle('is-partial', ticketsCollected > 0 && ticketsCollected < ticketsTotal);
  }

  setObjective(text: string): void {
    this.clueEl.textContent = text;
  }

  setPrompt(text: string | null, keyHint = 'E'): void {
    if (text && !this.inPhotoMode && !this.dialogueOpen && !this.postcardOpen) {
      const nextHtml = `<kbd>${keyHint}</kbd><span>${text}</span>`;
      if (this.promptEl.innerHTML !== nextHtml) this.promptEl.innerHTML = nextHtml;
      this.promptEl.classList.remove('hidden');
      this.touchInteractBtn.classList.remove('hidden');
    } else {
      this.promptEl.classList.add('hidden');
      this.touchInteractBtn.classList.add('hidden');
    }
  }

  setBanner(text: string | null, actionLabel?: string, onAction?: () => void): void {
    if (!text) {
      this.bannerEl.classList.add('hidden');
      this.bannerAction = null;
      return;
    }
    this.bannerTextEl.textContent = text;
    if (actionLabel && onAction) {
      this.bannerActionBtn.textContent = actionLabel;
      this.bannerActionBtn.classList.remove('hidden');
      this.bannerAction = onAction;
    } else {
      this.bannerActionBtn.classList.add('hidden');
      this.bannerAction = null;
    }
    this.bannerEl.classList.remove('hidden');
  }

  showToast(text: string, duration = 4.6): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    this.toastEl.classList.add('is-visible');
    this.toastTimer = duration;
  }

  showNpcReaction(id: NpcId, text: string, duration = 3.5, maxRange = 10.5): void {
    this.bubbles.triggerReaction(id, text, duration, maxRange);
  }

  clearNpcReactions(): void {
    this.bubbles.clearReactions();
  }

  showDialogue(speaker: string, lines: string[], onDone?: () => void, role = ''): void {
    this.dialogueNameEl.textContent = speaker;
    this.dialogueRoleEl.textContent = role;
    this.dialogueRoleEl.classList.toggle('hidden', !role);
    this.dialogueLines = lines.length ? lines : ['……'];
    this.dialogueIndex = 0;
    this.dialogueDone = onDone ?? null;
    this.renderDialogueStep();
    this.dialogueEl.classList.remove('hidden');
    this.promptEl.classList.add('hidden');
    this.bubbles.hideAll();
  }

  advanceDialogue(): void {
    if (!this.dialogueOpen) return;
    this.dialogueIndex++;
    if (this.dialogueIndex >= this.dialogueLines.length) {
      this.dialogueEl.classList.add('hidden');
      const cb = this.dialogueDone;
      this.dialogueDone = null;
      cb?.();
      return;
    }
    this.renderDialogueStep();
  }

  closeDialogue(): void {
    if (!this.dialogueOpen) return;
    this.dialogueEl.classList.add('hidden');
    const cb = this.dialogueDone;
    this.dialogueDone = null;
    cb?.();
  }

  showPostcard(options: PostcardOptions): void {
    this.bubbles.hideAll();
    this.promptEl.classList.add('hidden');
    this.postcard.open(options);
  }

  closePostcard(): void {
    this.postcard.close();
  }

  setPostcardNote(text: string): void {
    this.postcard.setNote(text);
  }

  setHidden(hidden: boolean): void {
    this.uiHidden = hidden;
    this.root.classList.toggle('ui-force-hidden', hidden);
    if (hidden) this.bubbles.hideAll();
  }

  /** Cleanly toggle HUD chrome opacity for pure cinematic trailer shots. */
  setHudHidden(hidden: boolean): void {
    this.hudHidden = hidden;
    this.root.classList.toggle('ui-hud-hidden', hidden);
    if (hidden) this.bubbles.hideAll();
  }

  update(
    dt: number,
    residents: readonly Resident[],
    camera: PerspectiveCamera,
    playerPos: Vector3,
    story: StoryState,
    elapsed: number,
    bubblesActive: boolean,
    talkingId?: NpcId,
  ): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastEl.classList.remove('is-visible');
        setTimeout(() => {
          if (this.toastTimer <= 0) this.toastEl.classList.add('hidden');
        }, 320);
      }
    }
    if (this.hintFadeTimer > 0) {
      this.hintFadeTimer -= dt;
      if (this.hintFadeTimer <= 0) {
        this.controlsHintEl.classList.add('faded');
      }
    }
    this.bubbles.update(
      residents,
      camera,
      playerPos,
      story,
      elapsed,
      bubblesActive && !this.uiHidden && !this.hudHidden && !this.inPhotoMode && !this.dialogueOpen && !this.postcardOpen,
      talkingId,
    );
  }

  private renderDialogueStep(): void {
    this.dialogueTextEl.textContent = this.dialogueLines[this.dialogueIndex];
    const last = this.dialogueIndex >= this.dialogueLines.length - 1;
    this.dialogueStepEl.textContent = `${this.dialogueIndex + 1} / ${this.dialogueLines.length}`;
    this.dialogueNextBtn.textContent = last ? '合上对话 (E)' : '继续 (E)';
  }

  private setupTouchControls(): void {
    const stick = this.touchEl.querySelector<HTMLElement>('[data-role="stick"]')!;
    const knob = this.touchEl.querySelector<HTMLElement>('[data-role="knob"]')!;
    const jumpBtn = this.touchEl.querySelector<HTMLButtonElement>('[data-action="touch-jump"]')!;

    let activePointerId: number | null = null;
    const maxRadius = 38;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = stick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      knob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      this.touchInput.x = dx / maxRadius;
      this.touchInput.y = -dy / maxRadius;
    };

    const resetStick = () => {
      activePointerId = null;
      knob.style.transform = 'translate3d(0, 0, 0)';
      this.touchInput.x = 0;
      this.touchInput.y = 0;
    };

    stick.addEventListener('pointerdown', e => {
      e.stopPropagation();
      activePointerId = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    stick.addEventListener('pointermove', e => {
      if (e.pointerId !== activePointerId) return;
      e.stopPropagation();
      updateStick(e.clientX, e.clientY);
    });
    stick.addEventListener('pointerup', e => { if (e.pointerId === activePointerId) resetStick(); });
    stick.addEventListener('pointercancel', e => { if (e.pointerId === activePointerId) resetStick(); });

    jumpBtn.addEventListener('pointerdown', e => {
      e.stopPropagation();
      this.touchInput.jump = true;
    });
    const endJump = () => { this.touchInput.jump = false; };
    jumpBtn.addEventListener('pointerup', endJump);
    jumpBtn.addEventListener('pointercancel', endJump);
    jumpBtn.addEventListener('pointerleave', endJump);
  }
}
