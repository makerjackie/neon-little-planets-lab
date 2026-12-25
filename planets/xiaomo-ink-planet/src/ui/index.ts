import { Vector3, type PerspectiveCamera } from 'three';
import { CAT_PROFILES, DISTRICTS, type CatId, type DistrictId } from '../chapter/data';
import type { CompanionCat } from '../character/cast';
import type { TrackedObjective } from '../quests';
import { sphereTangent } from '../sphere';
import { InkScrollModal, type ScrollModalOptions } from './scroll';

const CAT_ORDER: readonly CatId[] = ['baixuan', 'qingdai', 'zhusha', 'jiaomo'];

export interface TouchInputState {
  x: number;
  y: number;
  jump: boolean;
}

export interface ContextPromptDisplay {
  subject: string;
  action: string;
  key?: string;
}

/**
 * Clean Messenger-inspired Xuan-Paper UI for 《小墨 · 水墨屋顶猫星球》:
 * - Top-Left Minimal District Seal (district + `残页 0/5` + `捣蛋 0/12`)
 * - Top-Right Compact Xuan-Paper Quest Postcard with live rotating ink-compass arrow,
 *   distance (`14m`), quest progress chip, and 4 tiny clickable cat seal pills!
 * - SINGLE crisp Xuan-paper toast slot (ZERO stacked dark toast piles!) + comic ink combo stamp
 * - Messenger-style `[E]` contextual prompt + clean floating cat name tags/bubbles
 */
export class InkGameUI {
  private readonly root: HTMLElement;
  private readonly loadingOverlay: HTMLElement;
  private readonly loadingBar: HTMLElement;
  private readonly loadingText: HTMLElement;
  private readonly titleScreen: HTMLElement;
  private readonly hud: HTMLElement;

  // Top-left minimal district seal
  private readonly districtNameEl: HTMLElement;
  private readonly pagesBadgeEl: HTMLElement;
  private readonly mischiefBadgeEl: HTMLElement;

  // Top-right Messenger-inspired Xuan-paper quest postcard
  private readonly questTitleEl: HTMLElement;
  private readonly questDescEl: HTMLElement;
  private readonly questProgressEl: HTMLElement;
  private readonly compassArrowEl: HTMLElement;
  private readonly compassMetaEl: HTMLElement;
  private readonly catPillEls = new Map<CatId, HTMLButtonElement>();

  // Center-bottom Messenger-style [E] prompt
  private readonly promptEl: HTMLElement;
  private readonly promptSubjectEl: HTMLElement;
  private readonly promptKeyEl: HTMLElement;
  private readonly promptActionEl: HTMLElement;

  // Single clean toast + combo ink stamp + cinematic banner
  private readonly toastEl: HTMLElement;
  private readonly comboStampEl: HTMLElement;
  private readonly bannerEl: HTMLElement;
  private readonly bannerTextEl: HTMLElement;
  private readonly bannerSkipBtn: HTMLButtonElement;

  private readonly overviewDock: HTMLElement;
  private readonly overviewButtons = new Map<DistrictId, HTMLButtonElement>();
  private readonly markersLayer: HTMLElement;
  private readonly markerEls = new Map<CatId, { root: HTMLElement; tag: HTMLElement; bubble: HTMLElement }>();
  private readonly meowBtn: HTMLButtonElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly scrollReopenBtn: HTMLButtonElement;
  private readonly scrollModal: InkScrollModal;

  readonly touchInput: TouchInputState = { x: 0, y: 0, jump: false };

  private hudHidden = false;
  private toastTimer = 0;
  private comboTimer = 0;
  private bannerSkipCb: (() => void) | null = null;
  private lastKnocked = 0;
  private lastPages = 0;
  private readonly proj = new Vector3();
  private readonly tmpFwd = new Vector3();
  private readonly tmpRight = new Vector3();
  private readonly tmpDelta = new Vector3();

  onStart?: () => void;
  onMedallionClick?: (catId: CatId) => void;
  onPostcardClick?: () => void;
  onMeowClick?: () => void;
  onSwipeClick?: () => void;
  onJumpTap?: () => void;
  onToggleOverview?: () => void;
  onTravelDistrict?: (districtId: DistrictId) => void;
  onToggleMute?: () => void;
  onReopenScroll?: () => void;

  constructor(root: HTMLElement) {
    this.root = root;
    this.root.innerHTML = '';

    // 1. Floating 3D-projected cat nameplates & live speech bubbles
    this.markersLayer = document.createElement('div');
    this.markersLayer.className = 'cat-markers hidden';
    for (const id of CAT_ORDER) {
      const profile = CAT_PROFILES[id];
      const item = document.createElement('div');
      item.className = 'cat-marker hidden';
      item.dataset.catId = id;
      item.innerHTML = `
        <div class="cat-bubble hidden"></div>
        <div class="cat-tag"><span class="cat-dot cat-dot-${id}"></span><strong>${profile.name}</strong><em>${profile.title}</em></div>
      `;
      this.markersLayer.appendChild(item);
      this.markerEls.set(id, {
        root: item,
        tag: item.querySelector<HTMLElement>('.cat-tag')!,
        bubble: item.querySelector<HTMLElement>('.cat-bubble')!,
      });
    }
    this.root.appendChild(this.markersLayer);

    // 2. Loading veil
    this.loadingOverlay = document.createElement('div');
    this.loadingOverlay.className = 'loading-veil';
    this.loadingOverlay.innerHTML = `
      <div class="loading-card">
        <div class="loading-seal">墨</div>
        <p class="loading-text">铺开宣纸，研墨醒瓦……</p>
        <div class="loading-track"><div class="loading-fill"></div></div>
      </div>
    `;
    this.loadingBar = this.loadingOverlay.querySelector<HTMLElement>('.loading-fill')!;
    this.loadingText = this.loadingOverlay.querySelector<HTMLElement>('.loading-text')!;
    this.root.appendChild(this.loadingOverlay);

    // 3. Rice-paper Title Screen over live orbiting 3D ink planet
    this.titleScreen = document.createElement('div');
    this.titleScreen.className = 'title-screen';
    this.titleScreen.innerHTML = `
      <div class="title-card">
        <div class="title-eyebrow">泼墨猫小墨 · 宣纸游记</div>
        <h1>小墨 · 水墨屋顶猫星球</h1>
        <p class="title-sub">一团墨，两只圆爪，捉墨蝶、逗锦鲤、踏巨笔共赏满月</p>
        <button type="button" class="seal-start-btn" data-action="start">
          <span class="seal-inner">踏瓦启程</span>
        </button>
      </div>
    `;
    this.titleScreen.querySelector<HTMLButtonElement>('[data-action="start"]')!.addEventListener('click', () => {
      this.onStart?.();
    });
    this.root.appendChild(this.titleScreen);

    // 4. Clean Messenger-Inspired Xuan-Paper HUD
    this.hud = document.createElement('div');
    this.hud.className = 'ink-hud hidden';
    const catPillsHtml = CAT_ORDER.map(id => {
      const p = CAT_PROFILES[id];
      return `<button type="button" class="cat-seal-pill" data-cat="${id}" title="追踪${p.name}并喵呜寻路">
        <span class="seal-dot cat-dot-${id}"></span><span>${p.name}</span>
      </button>`;
    }).join('');

    this.hud.innerHTML = `
      <div class="hud-top-left">
        <span class="district-seal-name">黛瓦院落</span>
        <span class="seal-divider"></span>
        <span class="hud-stat pages-stat" title="收集隐藏在高檐深院的 5 卷古画残页">残页 0/5</span>
        <span class="hud-stat mischief-stat" title="按 E 拍翻屋顶花盆、砚台、鱼架与灯笼">捣蛋 0/12</span>
      </div>

      <div class="hud-top-right">
        <div class="quest-postcard" data-action="track-call" title="点击呼唤喵呜墨迹指引方向">
          <span class="postcard-pin" aria-hidden="true"></span>
          <div class="postcard-head">
            <span class="postcard-stamp" aria-hidden="true">印</span>
            <strong class="quest-title">白宣 · 捉三只墨蝶</strong>
            <span class="quest-progress">墨蝶 0/3</span>
          </div>
          <p class="quest-desc">二段跃或按 E 拍爪，捉住竹院飞舞的 3 只金墨蝶</p>
          <div class="postcard-compass-row">
            <span class="ink-compass" aria-hidden="true">
              <svg class="compass-arrow" viewBox="0 0 24 24" width="16" height="16">
                <path d="M12 3 L18 19 L12 15.2 L6 19 Z" fill="currentColor"/>
              </svg>
            </span>
            <span class="compass-meta">竹影幽亭 · 14 m</span>
          </div>
        </div>
        <div class="cat-seal-bar">${catPillsHtml}</div>
      </div>

      <div class="context-prompt hidden">
        <span class="prompt-subject"></span>
        <div class="prompt-card">
          <span class="prompt-key">E</span>
          <span class="prompt-action"></span>
        </div>
      </div>

      <div class="hud-bottom-right">
        <button type="button" class="action-pill" data-action="meow"><kbd>R</kbd><span>喵呜寻路</span></button>
        <button type="button" class="action-pill" data-action="swipe"><kbd>E</kbd><span>拍爪</span></button>
        <button type="button" class="action-pill" data-action="jump"><kbd>Space</kbd><span>二段跃</span></button>
        <button type="button" class="action-pill" data-action="overview"><kbd>M</kbd><span>俯瞰</span></button>
        <button type="button" class="action-pill scroll-reopen hidden" data-action="scroll"><span>宣纸长卷</span></button>
        <button type="button" class="action-pill mute-pill" data-action="mute" aria-label="声音开关"><span>声</span></button>
      </div>

      <div class="touch-controls" aria-hidden="true">
        <div class="touch-pad" data-role="stick">
          <div class="touch-knob"></div>
        </div>
        <div class="touch-buttons">
          <button type="button" class="touch-btn" data-touch="meow">喵</button>
          <button type="button" class="touch-btn" data-touch="swipe">爪</button>
          <button type="button" class="touch-btn touch-btn-jump" data-touch="jump">跃</button>
        </div>
      </div>
    `;
    this.root.appendChild(this.hud);

    this.districtNameEl = this.hud.querySelector<HTMLElement>('.district-seal-name')!;
    this.pagesBadgeEl = this.hud.querySelector<HTMLElement>('.pages-stat')!;
    this.mischiefBadgeEl = this.hud.querySelector<HTMLElement>('.mischief-stat')!;
    this.questTitleEl = this.hud.querySelector<HTMLElement>('.quest-title')!;
    this.questDescEl = this.hud.querySelector<HTMLElement>('.quest-desc')!;
    this.questProgressEl = this.hud.querySelector<HTMLElement>('.quest-progress')!;
    this.compassArrowEl = this.hud.querySelector<HTMLElement>('.compass-arrow')!;
    this.compassMetaEl = this.hud.querySelector<HTMLElement>('.compass-meta')!;
    this.promptEl = this.hud.querySelector<HTMLElement>('.context-prompt')!;
    this.promptSubjectEl = this.hud.querySelector<HTMLElement>('.prompt-subject')!;
    this.promptKeyEl = this.hud.querySelector<HTMLElement>('.prompt-key')!;
    this.promptActionEl = this.hud.querySelector<HTMLElement>('.prompt-action')!;
    this.meowBtn = this.hud.querySelector<HTMLButtonElement>('[data-action="meow"]')!;
    this.soundBtn = this.hud.querySelector<HTMLButtonElement>('[data-action="mute"]')!;
    this.scrollReopenBtn = this.hud.querySelector<HTMLButtonElement>('[data-action="scroll"]')!;

    for (const id of CAT_ORDER) {
      const btn = this.hud.querySelector<HTMLButtonElement>(`[data-cat="${id}"]`)!;
      btn.addEventListener('click', () => this.onMedallionClick?.(id));
      this.catPillEls.set(id, btn);
    }
    this.hud.querySelector<HTMLElement>('[data-action="track-call"]')!.addEventListener('click', () => {
      this.onPostcardClick?.();
    });
    this.meowBtn.addEventListener('click', () => this.onMeowClick?.());
    this.hud.querySelector<HTMLButtonElement>('[data-action="swipe"]')!.addEventListener('click', () => this.onSwipeClick?.());
    this.hud.querySelector<HTMLButtonElement>('[data-action="jump"]')!.addEventListener('click', () => this.onJumpTap?.());
    this.hud.querySelector<HTMLButtonElement>('[data-action="overview"]')!.addEventListener('click', () => this.onToggleOverview?.());
    this.scrollReopenBtn.addEventListener('click', () => this.onReopenScroll?.());
    this.soundBtn.addEventListener('click', () => this.onToggleMute?.());
    this.promptEl.addEventListener('click', () => this.onSwipeClick?.());

    this.setupTouchControls();

    // 5. Overview Quick-Travel District Dock
    this.overviewDock = document.createElement('div');
    this.overviewDock.className = 'overview-dock hidden';
    const districtBtnsHtml = DISTRICTS.map(
      d => `<button type="button" class="overview-pill" data-district="${d.id}">${d.name}</button>`,
    ).join('');
    this.overviewDock.innerHTML = `
      <div class="overview-inner">
        <span class="overview-label">水墨猫星球俯瞰 · 点选片区飞跃</span>
        <div class="overview-list">${districtBtnsHtml}</div>
        <button type="button" class="overview-back" data-action="close-overview">回到屋顶 (M)</button>
      </div>
    `;
    for (const d of DISTRICTS) {
      const btn = this.overviewDock.querySelector<HTMLButtonElement>(`[data-district="${d.id}"]`)!;
      btn.addEventListener('click', () => this.onTravelDistrict?.(d.id));
      this.overviewButtons.set(d.id, btn);
    }
    this.overviewDock.querySelector<HTMLButtonElement>('[data-action="close-overview"]')!.addEventListener('click', () => {
      this.onToggleOverview?.();
    });
    this.root.appendChild(this.overviewDock);

    // 6. SINGLE Crisp Xuan-Paper Toast + Comic Ink Combo Stamp + Cinematic Banner
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'ink-toast hidden';
    this.root.appendChild(this.toastEl);

    this.comboStampEl = document.createElement('div');
    this.comboStampEl.className = 'combo-stamp hidden';
    this.root.appendChild(this.comboStampEl);

    this.bannerEl = document.createElement('div');
    this.bannerEl.className = 'cinematic-banner hidden';
    this.bannerEl.innerHTML = `
      <span class="banner-text"></span>
      <button type="button" class="banner-skip">跳过 (Esc)</button>
    `;
    this.bannerTextEl = this.bannerEl.querySelector<HTMLElement>('.banner-text')!;
    this.bannerSkipBtn = this.bannerEl.querySelector<HTMLButtonElement>('.banner-skip')!;
    this.bannerSkipBtn.addEventListener('click', () => this.bannerSkipCb?.());
    this.root.appendChild(this.bannerEl);

    // 7. Downloadable Ink Scroll Modal
    this.scrollModal = new InkScrollModal(this.root);
  }

  get scrollOpen(): boolean {
    return this.scrollModal.isOpen;
  }

  setLoadingProgress(percent: number, text: string): void {
    this.loadingBar.style.width = `${Math.max(4, Math.min(100, percent))}%`;
    this.loadingText.textContent = text;
  }

  markReady(): void {
    this.loadingBar.style.width = '100%';
    this.loadingOverlay.classList.add('fade-out');
    setTimeout(() => this.loadingOverlay.classList.add('hidden'), 380);
  }

  enterTitleView(): void {
    this.titleScreen.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.markersLayer.classList.add('hidden');
    this.overviewDock.classList.add('hidden');
  }

  enterPlayingView(): void {
    this.titleScreen.classList.add('hidden');
    this.hud.classList.toggle('hidden', this.hudHidden);
    this.markersLayer.classList.toggle('hidden', this.hudHidden);
  }

  setHudHidden(hidden: boolean): void {
    this.hudHidden = hidden;
    if (this.titleScreen.classList.contains('hidden')) {
      this.hud.classList.toggle('hidden', hidden);
      this.markersLayer.classList.toggle('hidden', hidden);
    }
    this.toastEl.classList.toggle('hidden', hidden || this.toastTimer <= 0);
    this.comboStampEl.classList.toggle('hidden', hidden || this.comboTimer <= 0);
  }

  setOverviewMode(active: boolean, activeDistrict?: DistrictId): void {
    this.overviewDock.classList.toggle('hidden', !active || this.hudHidden);
    this.hud.classList.toggle('overview-dim', active);
    if (activeDistrict) {
      for (const [id, btn] of this.overviewButtons) {
        btn.classList.toggle('is-current', id === activeDistrict);
      }
    }
  }

  setDistrict(name: string): void {
    this.districtNameEl.textContent = name;
  }

  syncProgress(
    recruitedIds: readonly CatId[],
    trackedCatId: CatId | undefined,
    propsKnocked: number,
    propsTotal: number,
    pagesCollected: number,
    pagesTotal: number,
    finaleDone: boolean,
  ): void {
    const found = new Set(recruitedIds);
    for (const id of CAT_ORDER) {
      const btn = this.catPillEls.get(id)!;
      const isFound = found.has(id);
      btn.classList.toggle('is-found', isFound);
      btn.classList.toggle('is-tracked', !isFound && trackedCatId === id);
      btn.title = isFound ? `${CAT_PROFILES[id].name}已入队` : `点击追踪${CAT_PROFILES[id].name}并喵呜寻路`;
    }

    this.pagesBadgeEl.textContent = `残页 ${pagesCollected}/${pagesTotal}`;
    if (pagesCollected > this.lastPages) {
      this.pagesBadgeEl.classList.remove('pop');
      void this.pagesBadgeEl.offsetWidth;
      this.pagesBadgeEl.classList.add('pop');
    }
    this.lastPages = pagesCollected;

    this.mischiefBadgeEl.textContent = `捣蛋 ${propsKnocked}/${propsTotal}`;
    if (propsKnocked > this.lastKnocked) {
      this.mischiefBadgeEl.classList.remove('pop');
      void this.mischiefBadgeEl.offsetWidth;
      this.mischiefBadgeEl.classList.add('pop');
    }
    this.lastKnocked = propsKnocked;

    this.scrollReopenBtn.classList.toggle('hidden', !finaleDone);
  }

  updateObjectiveCard(
    tracked: TrackedObjective,
    playerPos: Vector3,
    playerNormal: Vector3,
    cameraForward: Vector3,
  ): void {
    this.questTitleEl.textContent = tracked.title;
    this.questDescEl.textContent = tracked.objective;
    this.questProgressEl.textContent = tracked.progressText;
    this.questProgressEl.style.setProperty('--quest-accent', tracked.accentHex);

    // Live spherical compass bearing relative to camera's screen-forward tangent!
    const dist = Math.max(0, Math.round(playerPos.distanceTo(tracked.targetPosition)));
    this.compassMetaEl.textContent = `${tracked.placeName} · ${dist} m`;

    this.tmpFwd.copy(sphereTangent(playerNormal, cameraForward));
    this.tmpRight.crossVectors(this.tmpFwd, playerNormal).normalize();
    this.tmpDelta.subVectors(tracked.targetPosition, playerPos);
    const toTarget = sphereTangent(playerNormal, this.tmpDelta);
    const fwdDot = toTarget.dot(this.tmpFwd);
    const rightDot = toTarget.dot(this.tmpRight);
    const bearingRad = Math.atan2(rightDot, fwdDot);
    const deg = (bearingRad * 180) / Math.PI;
    this.compassArrowEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;
  }

  setPrompt(prompt: ContextPromptDisplay | null): void {
    if (!prompt || this.hudHidden) {
      this.promptEl.classList.add('hidden');
      return;
    }
    this.promptSubjectEl.textContent = prompt.subject;
    this.promptKeyEl.textContent = prompt.key ?? 'E';
    this.promptActionEl.textContent = prompt.action;
    this.promptEl.classList.remove('hidden');
  }

  setMuted(muted: boolean): void {
    this.soundBtn.classList.toggle('is-muted', muted);
    this.soundBtn.querySelector('span')!.textContent = muted ? '静' : '声';
  }

  pulseMeowButton(): void {
    this.meowBtn.classList.remove('pulse');
    void this.meowBtn.offsetWidth;
    this.meowBtn.classList.add('pulse');
  }

  /** SINGLE clean Xuan-paper toast slot — smoothly replaces any active toast (ZERO dark stacking!). */
  showToast(text: string, duration = 3.2): void {
    this.toastEl.textContent = text;
    this.toastTimer = duration;
    if (!this.hudHidden) {
      this.toastEl.classList.remove('hidden', 'pop');
      void this.toastEl.offsetWidth;
      this.toastEl.classList.add('pop');
    }
  }

  /** Comic vermilion-ink combo stamp (`连拍 ×2!` / `三连拍 · 痛快!`). */
  showComboStamp(label: string): void {
    this.comboStampEl.textContent = label;
    this.comboTimer = 1.65;
    if (!this.hudHidden) {
      this.comboStampEl.classList.remove('hidden', 'pop');
      void this.comboStampEl.offsetWidth;
      this.comboStampEl.classList.add('pop');
    }
  }

  setBanner(text: string | null, skipLabel = '跳过 (Esc)', onSkip?: () => void): void {
    if (!text) {
      this.bannerEl.classList.add('hidden');
      this.hud.classList.remove('cinematic-dim');
      this.bannerSkipCb = null;
      return;
    }
    this.bannerTextEl.textContent = text;
    this.bannerSkipBtn.textContent = skipLabel;
    this.bannerSkipCb = onSkip ?? null;
    this.bannerSkipBtn.classList.toggle('hidden', !onSkip);
    this.bannerEl.classList.remove('hidden');
    this.hud.classList.add('cinematic-dim');
    this.toastEl.classList.add('hidden');
    this.toastTimer = 0;
  }

  openScrollModal(options: ScrollModalOptions): void {
    this.scrollModal.open(options);
  }

  closeScrollModal(): void {
    this.scrollModal.close();
  }

  setScrollNote(text: string): void {
    this.scrollModal.setNote(text);
  }

  update(
    dt: number,
    cats: readonly CompanionCat[],
    camera: PerspectiveCamera,
    playerPosition: Vector3,
    showMarkers: boolean,
  ): void {
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) this.toastEl.classList.add('hidden');
    }
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.comboStampEl.classList.add('hidden');
    }

    if (!showMarkers || this.hudHidden) {
      for (const m of this.markerEls.values()) m.root.classList.add('hidden');
      return;
    }

    const w = innerWidth;
    const h = innerHeight;

    for (const cat of cats) {
      const el = this.markerEls.get(cat.id);
      if (!el) continue;

      const dist = cat.position.distanceTo(playerPosition);
      const hasBubble = !!cat.bubbleText && cat.bubbleTimer > 0;
      const showTag = !cat.recruited && dist < 15.0;
      if (!hasBubble && !showTag) {
        el.root.classList.add('hidden');
        continue;
      }

      this.proj.copy(cat.position).addScaledVector(cat.normal, cat.height + 0.18);
      this.proj.project(camera);

      if (this.proj.z > 1 || this.proj.z < -1 || Math.abs(this.proj.x) > 1.06 || Math.abs(this.proj.y) > 1.06) {
        el.root.classList.add('hidden');
        continue;
      }

      const sx = (this.proj.x * 0.5 + 0.5) * w;
      const sy = (-this.proj.y * 0.5 + 0.5) * h;

      el.root.classList.remove('hidden');
      el.root.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;

      el.tag.classList.toggle('hidden', !showTag);
      if (hasBubble) {
        el.bubble.textContent = cat.bubbleText!;
        el.bubble.classList.remove('hidden');
      } else {
        el.bubble.classList.add('hidden');
      }
    }
  }

  private setupTouchControls(): void {
    const pad = this.hud.querySelector<HTMLElement>('[data-role="stick"]');
    const knob = this.hud.querySelector<HTMLElement>('.touch-knob');
    if (pad && knob) {
      let activeId: number | null = null;
      const maxR = 36;
      const updateStick = (clientX: number, clientY: number) => {
        const rect = pad.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const len = Math.hypot(dx, dy);
        if (len > maxR) {
          dx = (dx / len) * maxR;
          dy = (dy / len) * maxR;
        }
        knob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        this.touchInput.x = dx / maxR;
        this.touchInput.y = -dy / maxR;
      };
      const resetStick = () => {
        activeId = null;
        knob.style.transform = 'translate3d(0, 0, 0)';
        this.touchInput.x = 0;
        this.touchInput.y = 0;
      };
      pad.addEventListener('pointerdown', e => {
        e.stopPropagation();
        activeId = e.pointerId;
        pad.setPointerCapture(e.pointerId);
        updateStick(e.clientX, e.clientY);
      });
      pad.addEventListener('pointermove', e => {
        if (e.pointerId !== activeId) return;
        updateStick(e.clientX, e.clientY);
      });
      pad.addEventListener('pointerup', e => { if (e.pointerId === activeId) resetStick(); });
      pad.addEventListener('pointercancel', e => { if (e.pointerId === activeId) resetStick(); });
    }

    const bindTouchBtn = (selector: string, onDown: () => void, onUp?: () => void) => {
      const btn = this.hud.querySelector<HTMLButtonElement>(selector);
      if (!btn) return;
      btn.addEventListener('pointerdown', e => {
        e.stopPropagation();
        onDown();
      });
      if (onUp) {
        btn.addEventListener('pointerup', () => onUp());
        btn.addEventListener('pointercancel', () => onUp());
      }
    };
    bindTouchBtn('[data-touch="meow"]', () => this.onMeowClick?.());
    bindTouchBtn('[data-touch="swipe"]', () => this.onSwipeClick?.());
    bindTouchBtn(
      '[data-touch="jump"]',
      () => {
        this.touchInput.jump = true;
        this.onJumpTap?.();
      },
      () => {
        this.touchInput.jump = false;
      },
    );
  }
}
