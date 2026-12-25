import { Vector3, type PerspectiveCamera } from 'three';
import { DISTRICTS, DISTRICT_MAP, dir, PLANET_RADIUS, type DistrictId, type UpgradeId } from '../chapter/data';
import type { OrderItem, ShiftStats } from '../contracts';
import type { PedestrianEntity } from '../character/pedestrians';
import { UPGRADES } from '../sim/orders';
import { ReceiptModal, type ReceiptModalOptions } from './receipt';

export interface HudSnapshot {
  district: DistrictId;
  riding: boolean;
  boosting: boolean;
  speedKmh: number;
  turboBattery: number;
  stats: ShiftStats;
  activeOrders: OrderItem[];
  availableOrders: OrderItem[];
  orderDistances: Record<string, number>;
  canAcceptMore: boolean;
  affordableUpgrade: boolean;
}

export interface ContextPromptSpec {
  kind: 'pickup' | 'dropoff';
  badge: string;
  label: string;
  sublabel?: string;
}

interface WorldBubble {
  id: string;
  text: string;
  position: Vector3;
  normal: Vector3;
  heightOffset: number;
  timer: number;
  style: 'merchant' | 'bonus';
}

/** Crisp Airy Messenger-Grade Night-City HUD — MAX ONE transient toast, zero skyline clutter! */
export class DeliveryUI {
  readonly touchInput = { x: 0, y: 0, turbo: false, jump: false };

  onStart?: () => void;
  onAcceptOrder?: (orderId: string) => void;
  onGuideOrder?: (orderId: string) => void;
  onInteract?: () => void;
  onHonk?: () => void;
  onToggleRide?: () => void;
  onToggleOverview?: () => void;
  onTravelDistrict?: (districtId: DistrictId) => void;
  onBuyUpgrade?: (upgradeId: UpgradeId) => void;
  onToggleMute?: () => void;

  private readonly root: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly loadTextEl: HTMLElement;
  private readonly loadFillEl: HTMLElement;

  private readonly hudEl: HTMLElement;
  private readonly districtEl: HTMLElement;
  private readonly rushPillEl: HTMLElement;
  private readonly modeEl: HTMLElement;
  private readonly turboFillEl: HTMLElement;
  private readonly cashEl: HTMLElement;
  private readonly streakEl: HTMLElement;
  private readonly progressEl: HTMLElement;
  private readonly upgradeBtn: HTMLButtonElement;

  private readonly phoneEl: HTMLElement;
  private readonly phoneCountEl: HTMLElement;
  private readonly phoneBodyEl: HTMLElement;
  private readonly rushBannerEl: HTMLElement;
  private readonly activeListEl: HTMLElement;
  private readonly availListEl: HTMLElement;
  private readonly collapseBtn: HTMLButtonElement;

  private readonly upgradeDrawerEl: HTMLElement;
  private readonly upgradeListEl: HTMLElement;
  private readonly upgradeMoneyEl: HTMLElement;

  private readonly promptWrapEl: HTMLElement;
  private readonly promptBadgeEl: HTMLElement;
  private readonly promptEl: HTMLButtonElement;
  private readonly promptTitleEl: HTMLElement;
  private readonly promptSubEl: HTMLElement;

  private readonly controlsEl: HTMLElement;
  private readonly rideBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly overviewBarEl: HTMLElement;
  private readonly overviewPinsEl: HTMLElement;
  private readonly bubblesEl: HTMLElement;
  private readonly toastSlotEl: HTMLElement;

  private readonly receiptModal: ReceiptModal;

  private phoneCollapsed = false;
  private upgradeOpen = false;
  private overviewActive = false;
  private lastOrdersSig = '';
  private lastUpgradesSig = '';
  private activeToast: { el: HTMLElement; timer: number } | null = null;
  private readonly worldBubbles = new Map<string, WorldBubble>();
  private readonly bubbleNodes = new Map<string, HTMLElement>();
  private readonly pinNodes = new Map<DistrictId, HTMLButtonElement>();
  private readonly tmpVec = new Vector3();

  constructor(container: HTMLElement) {
    this.root = container;
    this.root.className = 'dp-root';
    this.root.innerHTML = `
      <div class="dp-title-overlay">
        <div class="dp-title-card">
          <div class="dp-title-badge">🦘 KANGAROO EXPRESS · 深夜外卖模拟小星球</div>
          <h1>深夜外卖模拟小星球</h1>
          <p class="dp-title-sub">袋鼠快送 · 霓虹街头极速接单</p>
          <div class="dp-title-pills">
            <span>🛵 车流穿行 / 极限超车</span>
            <span>🏃 F 泊车上楼 / 爬楼加赏</span>
            <span>🌙 午夜爆单双倍打赏</span>
          </div>
          <div class="dp-load-wrap">
            <div class="dp-load-bar"><div class="dp-load-fill"></div></div>
            <div class="dp-load-text">正在点亮城市霓虹…</div>
          </div>
          <button type="button" class="dp-start-btn begin-button" data-action="start" disabled>接单开工！</button>
        </div>
      </div>

      <div class="dp-hud hidden">
        <!-- Top-Left Compact Status Pill -->
        <div class="dp-status-pill">
          <div class="dp-status-row">
            <span class="dp-district">夜市烧烤街</span>
            <span class="dp-rush-pill hidden">🌙 午夜高峰 ×2</span>
            <span class="dp-mode-badge">🛵 0 km/h</span>
          </div>
          <div class="dp-status-row dp-metrics-row">
            <div class="dp-turbo-wrap" title="Shift 涡轮电量">
              <span class="dp-turbo-icon">⚡</span>
              <div class="dp-turbo-track"><div class="dp-turbo-fill"></div></div>
            </div>
            <span class="dp-cash">¥0</span>
            <span class="dp-streak hidden">🔥×2</span>
            <span class="dp-progress">0/6 单</span>
            <button type="button" class="dp-upgrade-pill" data-action="toggle-upgrade">U 升级</button>
          </div>
        </div>

        <!-- Top-Right Compact Collapsible Rider Phone Card -->
        <aside class="dp-phone" aria-label="袋鼠骑手接单端">
          <div class="dp-phone-head">
            <span class="dp-phone-brand">🦘 袋鼠骑手端</span>
            <span class="dp-phone-count">1/2 单</span>
            <button type="button" class="dp-phone-toggle" data-action="toggle-phone" title="收起/展开接单端">▾</button>
          </div>
          <div class="dp-phone-body">
            <div class="dp-rush-banner hidden">🌙 午夜爆单高峰 · 顾客打赏翻倍！</div>
            <div class="dp-phone-section">
              <div class="dp-sec-title">进行中订单</div>
              <div class="dp-active-list"></div>
            </div>
            <div class="dp-phone-section">
              <div class="dp-sec-title">附近可抢新单</div>
              <div class="dp-avail-list"></div>
            </div>
          </div>
        </aside>

        <!-- Upgrade Shop Drawer (U) -->
        <div class="dp-upgrade-drawer hidden" role="dialog" aria-label="骑手装备升级">
          <div class="dp-drawer-head">
            <strong>🔧 骑手装备改装站</strong>
            <span class="dp-drawer-money">余额 ¥0</span>
            <button type="button" class="dp-drawer-close" data-action="close-upgrade">✕</button>
          </div>
          <div class="dp-upgrade-list"></div>
        </div>

        <!-- Bottom-Center Crisp Messenger-Style [E] Action Card -->
        <div class="dp-prompt-wrap hidden">
          <div class="dp-prompt-badge">老张炭火烧烤</div>
          <button type="button" class="dp-prompt" data-action="interact">
            <span class="dp-prompt-key">E</span>
            <span class="dp-prompt-copy">
              <strong class="dp-prompt-title">取餐：深夜炭烤串</strong>
              <small class="dp-prompt-sub"></small>
            </span>
          </button>
        </div>

        <!-- Bottom-Right Compact Controls -->
        <div class="dp-controls">
          <button type="button" class="dp-ctrl-btn" data-action="honk"><kbd>R</kbd> 喇叭寻路</button>
          <button type="button" class="dp-ctrl-btn" data-action="turbo-hold"><kbd>Shift</kbd> 涡轮</button>
          <button type="button" class="dp-ctrl-btn" data-action="ride"><kbd>F</kbd> 泊车上楼</button>
          <button type="button" class="dp-ctrl-btn" data-action="overview"><kbd>M</kbd> 俯瞰</button>
          <button type="button" class="dp-ctrl-btn icon-only" data-action="mute" title="开关声音">🔊</button>
        </div>

        <!-- Overview Bar & Floating District Travel Pins -->
        <div class="dp-overview-bar hidden">
          <span>🌐 深夜小星球全城俯瞰 · 点击街区空降</span>
          <button type="button" class="dp-overview-exit" data-action="overview">返回骑行 (M / Esc)</button>
        </div>
        <div class="dp-overview-pins hidden"></div>

        <!-- Mobile Touch Joystick -->
        <div class="dp-touch-pad" aria-hidden="true">
          <div class="dp-stick-base"><div class="dp-stick-knob"></div></div>
        </div>
      </div>

      <div class="dp-bubbles"></div>
      <div class="dp-toast-slot" aria-live="polite"></div>
    `;

    this.titleEl = this.root.querySelector('.dp-title-overlay')!;
    this.startBtn = this.root.querySelector<HTMLButtonElement>('[data-action="start"]')!;
    this.loadTextEl = this.root.querySelector('.dp-load-text')!;
    this.loadFillEl = this.root.querySelector('.dp-load-fill')!;

    this.hudEl = this.root.querySelector('.dp-hud')!;
    this.districtEl = this.root.querySelector('.dp-district')!;
    this.rushPillEl = this.root.querySelector('.dp-rush-pill')!;
    this.modeEl = this.root.querySelector('.dp-mode-badge')!;
    this.turboFillEl = this.root.querySelector('.dp-turbo-fill')!;
    this.cashEl = this.root.querySelector('.dp-cash')!;
    this.streakEl = this.root.querySelector('.dp-streak')!;
    this.progressEl = this.root.querySelector('.dp-progress')!;
    this.upgradeBtn = this.root.querySelector<HTMLButtonElement>('[data-action="toggle-upgrade"]')!;

    this.phoneEl = this.root.querySelector('.dp-phone')!;
    this.phoneCountEl = this.root.querySelector('.dp-phone-count')!;
    this.phoneBodyEl = this.root.querySelector('.dp-phone-body')!;
    this.rushBannerEl = this.root.querySelector('.dp-rush-banner')!;
    this.activeListEl = this.root.querySelector('.dp-active-list')!;
    this.availListEl = this.root.querySelector('.dp-avail-list')!;
    this.collapseBtn = this.root.querySelector<HTMLButtonElement>('[data-action="toggle-phone"]')!;

    this.upgradeDrawerEl = this.root.querySelector('.dp-upgrade-drawer')!;
    this.upgradeListEl = this.root.querySelector('.dp-upgrade-list')!;
    this.upgradeMoneyEl = this.root.querySelector('.dp-drawer-money')!;

    this.promptWrapEl = this.root.querySelector('.dp-prompt-wrap')!;
    this.promptBadgeEl = this.root.querySelector('.dp-prompt-badge')!;
    this.promptEl = this.root.querySelector<HTMLButtonElement>('.dp-prompt')!;
    this.promptTitleEl = this.root.querySelector('.dp-prompt-title')!;
    this.promptSubEl = this.root.querySelector('.dp-prompt-sub')!;

    this.controlsEl = this.root.querySelector('.dp-controls')!;
    this.rideBtn = this.root.querySelector<HTMLButtonElement>('[data-action="ride"]')!;
    this.muteBtn = this.root.querySelector<HTMLButtonElement>('[data-action="mute"]')!;
    this.overviewBarEl = this.root.querySelector('.dp-overview-bar')!;
    this.overviewPinsEl = this.root.querySelector('.dp-overview-pins')!;
    this.bubblesEl = this.root.querySelector('.dp-bubbles')!;
    this.toastSlotEl = this.root.querySelector('.dp-toast-slot')!;

    this.receiptModal = new ReceiptModal(this.root);

    this.bindEvents();
    this.buildOverviewPins();
    this.bindTouchJoystick();
  }

  private bindEvents(): void {
    this.startBtn.addEventListener('click', () => this.onStart?.());
    this.upgradeBtn.addEventListener('click', () => this.setUpgradeOpen(!this.upgradeOpen));
    this.root.querySelector('[data-action="close-upgrade"]')!.addEventListener('click', () => this.setUpgradeOpen(false));
    this.collapseBtn.addEventListener('click', () => {
      this.phoneCollapsed = !this.phoneCollapsed;
      this.phoneEl.classList.toggle('collapsed', this.phoneCollapsed);
      this.collapseBtn.textContent = this.phoneCollapsed ? '▸' : '▾';
    });
    this.promptEl.addEventListener('click', () => this.onInteract?.());

    this.root.querySelector('[data-action="honk"]')!.addEventListener('click', () => this.onHonk?.());
    this.rideBtn.addEventListener('click', () => this.onToggleRide?.());
    this.muteBtn.addEventListener('click', () => this.onToggleMute?.());
    this.root.querySelectorAll('[data-action="overview"]').forEach(btn => {
      btn.addEventListener('click', () => this.onToggleOverview?.());
    });

    const turboBtn = this.root.querySelector<HTMLButtonElement>('[data-action="turbo-hold"]')!;
    turboBtn.addEventListener('pointerdown', () => { this.touchInput.turbo = true; });
    const releaseTurbo = () => { this.touchInput.turbo = false; };
    turboBtn.addEventListener('pointerup', releaseTurbo);
    turboBtn.addEventListener('pointercancel', releaseTurbo);
    turboBtn.addEventListener('pointerleave', releaseTurbo);

    this.phoneBodyEl.addEventListener('click', e => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-order-action]');
      if (!btn) return;
      const action = btn.dataset.orderAction;
      const id = btn.dataset.orderId;
      if (!id) return;
      if (action === 'accept') this.onAcceptOrder?.(id);
      else if (action === 'guide') this.onGuideOrder?.(id);
    });

    this.upgradeListEl.addEventListener('click', e => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-upgrade-id]');
      if (!btn || btn.disabled) return;
      const id = btn.dataset.upgradeId as UpgradeId;
      this.onBuyUpgrade?.(id);
    });
  }

  private buildOverviewPins(): void {
    for (const d of DISTRICTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dp-map-pin';
      btn.innerHTML = `<span class="dp-pin-dot"></span><strong>${d.name}</strong>`;
      btn.addEventListener('click', () => this.onTravelDistrict?.(d.id));
      this.overviewPinsEl.appendChild(btn);
      this.pinNodes.set(d.id, btn);
    }
  }

  private bindTouchJoystick(): void {
    const base = this.root.querySelector<HTMLElement>('.dp-stick-base')!;
    const knob = this.root.querySelector<HTMLElement>('.dp-stick-knob')!;
    let pointerId: number | null = null;
    const maxR = 38;
    const updateStick = (clientX: number, clientY: number) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > maxR) {
        dx = (dx / len) * maxR;
        dy = (dy / len) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.touchInput.x = dx / maxR;
      this.touchInput.y = -dy / maxR;
    };
    base.addEventListener('pointerdown', e => {
      pointerId = e.pointerId;
      base.setPointerCapture(pointerId);
      updateStick(e.clientX, e.clientY);
    });
    base.addEventListener('pointermove', e => {
      if (e.pointerId !== pointerId) return;
      updateStick(e.clientX, e.clientY);
    });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      knob.style.transform = 'translate(0px, 0px)';
      this.touchInput.x = 0;
      this.touchInput.y = 0;
    };
    base.addEventListener('pointerup', endStick);
    base.addEventListener('pointercancel', endStick);
  }

  setLoadingProgress(pct: number, text: string): void {
    this.loadFillEl.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    this.loadTextEl.textContent = text;
  }

  markReady(): void {
    this.setLoadingProgress(100, '夜市摊主已出摊，随时开工！');
    this.startBtn.disabled = false;
    this.root.querySelector('.dp-load-wrap')?.classList.add('ready');
  }

  enterPlayingView(): void {
    this.titleEl.classList.add('hidden');
    this.hudEl.classList.remove('hidden');
  }

  enterTitleView(): void {
    this.titleEl.classList.remove('hidden');
    this.hudEl.classList.add('hidden');
    this.setUpgradeOpen(false);
    this.receiptModal.close();
    this.clearToast();
  }

  setHidden(hidden: boolean): void {
    this.hudEl.classList.toggle('qa-hidden', hidden);
    this.bubblesEl.classList.toggle('qa-hidden', hidden);
    this.toastSlotEl.classList.toggle('qa-hidden', hidden);
  }

  get isUpgradeOpen(): boolean {
    return this.upgradeOpen;
  }

  setUpgradeOpen(open: boolean): void {
    this.upgradeOpen = open;
    this.upgradeDrawerEl.classList.toggle('hidden', !open);
  }

  get isReceiptOpen(): boolean {
    return this.receiptModal.isOpen;
  }

  openReceipt(options: ReceiptModalOptions): void {
    this.setUpgradeOpen(false);
    this.clearToast();
    this.receiptModal.open(options);
  }

  closeReceipt(): void {
    this.receiptModal.close();
  }

  setOverviewMode(active: boolean): void {
    this.overviewActive = active;
    this.overviewBarEl.classList.toggle('hidden', !active);
    this.overviewPinsEl.classList.toggle('hidden', !active);
    this.phoneEl.classList.toggle('hidden', active);
    this.controlsEl.classList.toggle('hidden', active);
    if (active) {
      this.setUpgradeOpen(false);
      this.setPrompt(null);
      this.clearToast();
    }
  }

  setMuted(muted: boolean): void {
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
  }

  setPrompt(spec: ContextPromptSpec | null): void {
    if (!spec) {
      this.promptWrapEl.classList.add('hidden');
      return;
    }
    this.promptWrapEl.classList.remove('hidden');
    this.promptBadgeEl.textContent = spec.badge;
    this.promptEl.classList.toggle('is-pickup', spec.kind === 'pickup');
    this.promptEl.classList.toggle('is-dropoff', spec.kind === 'dropoff');
    this.promptTitleEl.textContent = spec.label;
    this.promptSubEl.textContent = spec.sublabel ?? '';
    this.promptSubEl.classList.toggle('hidden', !spec.sublabel);
  }

  clearToast(): void {
    if (this.activeToast) {
      this.activeToast.el.remove();
      this.activeToast = null;
    }
  }

  /** STRICT MESSENGER HUD DISCIPLINE: max ONE refined transient banner at a time!
   * Immediately replaces previous toast and fades cleanly in ~2.6s (zero stacked black pills!). */
  showToast(text: string, tone: 'gold' | 'green' | 'warn' | 'info' = 'info', seconds = 2.6): void {
    this.clearToast();
    const el = document.createElement('div');
    el.className = `dp-toast tone-${tone}`;
    el.textContent = text;
    this.toastSlotEl.appendChild(el);
    this.activeToast = { el, timer: Math.min(3.4, Math.max(1.8, seconds)) };
  }

  /** Spawn a crisp 3D world-space banter bubble above a merchant stall or stunt spot. */
  spawnWorldBubble(
    id: string,
    text: string,
    position: Vector3,
    normal: Vector3,
    seconds = 3.2,
    style: 'merchant' | 'bonus' = 'merchant',
    heightOffset = 2.05,
  ): void {
    this.worldBubbles.set(id, {
      id,
      text,
      position: position.clone(),
      normal: normal.clone().normalize(),
      heightOffset,
      timer: seconds,
      style,
    });
  }

  syncHud(snap: HudSnapshot): void {
    const dMeta = DISTRICT_MAP[snap.district];
    this.districtEl.textContent = dMeta?.name ?? snap.district;
    this.rushPillEl.classList.toggle('hidden', !snap.stats.rushHour);
    this.rushBannerEl.classList.toggle('hidden', !snap.stats.rushHour);

    this.modeEl.textContent = snap.riding
      ? `🛵 ${snap.speedKmh} km/h`
      : `🏃 步行 ${snap.speedKmh} km/h`;
    this.modeEl.classList.toggle('is-foot', !snap.riding);
    this.modeEl.classList.toggle('is-turbo', snap.boosting);

    this.turboFillEl.style.width = `${Math.round(snap.turboBattery * 100)}%`;
    this.turboFillEl.classList.toggle('is-boosting', snap.boosting);

    this.cashEl.textContent = `¥${snap.stats.money}`;

    if (snap.stats.streak >= 2) {
      this.streakEl.classList.remove('hidden');
      this.streakEl.textContent = `🔥×${snap.stats.streak}`;
    } else {
      this.streakEl.classList.add('hidden');
    }

    this.progressEl.textContent = `${snap.stats.delivered}/${snap.stats.goal} 单`;
    this.upgradeBtn.classList.toggle('can-afford', snap.affordableUpgrade);
    this.rideBtn.innerHTML = snap.riding
      ? '<kbd>F</kbd> 泊车上楼'
      : '<kbd>F</kbd> 骑回车上';

    this.phoneCountEl.textContent = `${snap.activeOrders.length}/2 单`;

    const sig = JSON.stringify({
      act: snap.activeOrders.map(o => [
        o.id,
        o.phase,
        Math.ceil(o.timeLeft),
        Math.round(o.quality / 2),
        Math.round(snap.orderDistances[o.id] ?? 0),
      ]),
      av: snap.availableOrders.map(o => [o.id, o.pay]),
      can: snap.canAcceptMore,
      rush: snap.stats.rushHour,
    });
    if (sig !== this.lastOrdersSig) {
      this.lastOrdersSig = sig;
      this.renderOrders(snap.activeOrders, snap.availableOrders, snap.orderDistances, snap.canAcceptMore, snap.stats.rushHour);
    }

    const upSig = `${snap.stats.money}:${JSON.stringify(snap.stats.upgrades)}:${this.upgradeOpen}`;
    if (upSig !== this.lastUpgradesSig) {
      this.lastUpgradesSig = upSig;
      this.upgradeMoneyEl.textContent = `当前余额 ¥${snap.stats.money}`;
      this.upgradeListEl.innerHTML = UPGRADES.map(u => {
        const owned = snap.stats.upgrades[u.id];
        const canBuy = !owned && snap.stats.money >= u.cost;
        return `
          <div class="dp-upgrade-row${owned ? ' is-owned' : ''}">
            <div class="dp-up-icon">${u.icon}</div>
            <div class="dp-up-info">
              <div class="dp-up-name">${u.name}</div>
              <div class="dp-up-desc">${u.summary}</div>
            </div>
            <button type="button" class="dp-up-buy${canBuy ? ' ready' : ''}" data-upgrade-id="${u.id}" ${owned || !canBuy ? 'disabled' : ''}>
              ${owned ? '已装备' : `¥${u.cost}`}
            </button>
          </div>
        `;
      }).join('');
    }
  }

  private renderOrders(
    active: OrderItem[],
    available: OrderItem[],
    orderDistances: Record<string, number>,
    canAcceptMore: boolean,
    rushHour: boolean,
  ): void {
    if (!active.length) {
      this.activeListEl.innerHTML = '<div class="dp-empty-note">暂无进行中订单，点击下方一键抢单！</div>';
    } else {
      this.activeListEl.innerHTML = active.map(o => {
        const isPickup = o.phase === 'to_pickup';
        const sec = Math.ceil(o.timeLeft);
        const urgent = sec <= 20;
        const qual = Math.round(o.quality);
        const qualLow = qual < 60;
        const distM = Math.max(1, Math.round(orderDistances[o.id] ?? 0));
        const targetLabel = isPickup ? `取 · ${o.pickupName}` : `送 · ${o.dropoffName}`;
        const footTag = o.requireFoot ? '<span class="dp-foot-tag">步行上楼</span>' : '';
        return `
          <div class="dp-order-card ${isPickup ? 'is-pickup' : 'is-dropoff'}">
            <div class="dp-order-top">
              <span class="dp-order-dish">${o.icon} ${o.dish}</span>
              <span class="dp-order-trait">${o.trait}</span>
              ${footTag}
              <span class="dp-order-time${urgent ? ' is-urgent' : ''}">${sec}s</span>
            </div>
            <div class="dp-order-route">
              <span class="dp-phase-dot">${isPickup ? '待取' : '派送'}</span>
              <span class="dp-route-text">${targetLabel}</span>
              <span class="dp-order-dist">${distM}m</span>
              <button type="button" class="dp-guide-btn" data-order-action="guide" data-order-id="${o.id}" title="发射寻路光束">导</button>
            </div>
            <div class="dp-qual-row">
              <span>${o.trait === '怕凉' ? '热度' : '品相'} ${qual}%</span>
              <div class="dp-qual-bar"><div class="dp-qual-fill${qualLow ? ' is-low' : ''}" style="width:${qual}%"></div></div>
              <strong class="dp-pay">¥${o.pay}</strong>
            </div>
          </div>
        `;
      }).join('');
    }

    this.availListEl.innerHTML = available.map(o => `
      <div class="dp-avail-card${rushHour && o.pay >= 22 ? ' is-rush-order' : ''}">
        <div class="dp-avail-info">
          <div class="dp-avail-title">
            ${o.icon} <strong>${o.dish}</strong>
            <span class="dp-mini-tag">${o.trait}</span>
            ${o.requireFoot ? '<span class="dp-foot-tag">上楼</span>' : ''}
          </div>
          <div class="dp-avail-route">${o.pickupName} → ${o.dropoffName}</div>
        </div>
        <button type="button" class="dp-grab-btn" data-order-action="accept" data-order-id="${o.id}" ${canAcceptMore ? '' : 'disabled'}>
          抢单 ¥${o.pay}
        </button>
      </div>
    `).join('');
  }

  /** Tick single toast, 3D-projected pedestrian/merchant bubbles, and overview map district pins. */
  updateFrame(
    dt: number,
    camera: PerspectiveCamera,
    pedestrians: readonly PedestrianEntity[],
    currentDistrict: DistrictId,
  ): void {
    // Tick single transient toast cleanly
    if (this.activeToast) {
      this.activeToast.timer -= dt;
      if (this.activeToast.timer <= 0.35) this.activeToast.el.classList.add('fading');
      if (this.activeToast.timer <= 0) {
        this.activeToast.el.remove();
        this.activeToast = null;
      }
    }

    const w = innerWidth;
    const h = innerHeight;
    const seen = new Set<string>();

    const projectBubble = (
      id: string,
      text: string,
      worldPos: Vector3,
      opacity: number,
      extraClass: string,
      maxDist = 20,
    ) => {
      const dist = worldPos.distanceTo(camera.position);
      if (dist > maxDist) return;
      this.tmpVec.copy(worldPos).project(camera);
      if (this.tmpVec.z < -1 || this.tmpVec.z > 1) return;
      const sx = (this.tmpVec.x * 0.5 + 0.5) * w;
      const sy = (-this.tmpVec.y * 0.5 + 0.5) * h;
      if (sx < 24 || sx > w - 24 || sy < 44 || sy > h - 44) return;

      seen.add(id);
      let node = this.bubbleNodes.get(id);
      if (!node) {
        node = document.createElement('div');
        node.className = `dp-bubble ${extraClass}`.trim();
        this.bubblesEl.appendChild(node);
        this.bubbleNodes.set(id, node);
      } else {
        const cls = `dp-bubble ${extraClass}`.trim();
        if (node.className !== cls) node.className = cls;
      }
      if (node.textContent !== text) node.textContent = text;
      node.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      node.style.opacity = String(Math.max(0, Math.min(1, opacity)));
    };

    if (!this.overviewActive) {
      // Pedestrian speech bubbles
      for (const ped of pedestrians) {
        if (!ped.bubbleText || ped.bubbleTimer <= 0) continue;
        const anchor = this.tmpVec.copy(ped.position).addScaledVector(ped.normal, ped.height + 0.38).clone();
        projectBubble(ped.id, ped.bubbleText, anchor, Math.min(1, ped.bubbleTimer * 2.5), '');
      }

      // Merchant banter & stunt bubbles
      for (const [id, wb] of this.worldBubbles) {
        wb.timer -= dt;
        if (wb.timer <= 0) {
          this.worldBubbles.delete(id);
          continue;
        }
        const floatUp = wb.style === 'bonus' ? (1 - Math.min(1, wb.timer / 1.8)) * 0.65 : 0;
        const anchor = wb.position.clone().addScaledVector(wb.normal, wb.heightOffset + floatUp);
        const cls = wb.style === 'merchant' ? 'is-merchant' : 'is-bonus';
        projectBubble(`wb_${id}`, wb.text, anchor, Math.min(1, wb.timer * 2.4), cls, 24);
      }
    }

    for (const [id, node] of this.bubbleNodes) {
      if (!seen.has(id)) {
        node.remove();
        this.bubbleNodes.delete(id);
      }
    }

    // Overview mode 6 district pins
    if (this.overviewActive) {
      const camDir = camera.position.clone().normalize();
      for (const d of DISTRICTS) {
        const pin = this.pinNodes.get(d.id);
        if (!pin) continue;
        const n = dir(d.lat, d.lon);
        const facing = n.dot(camDir);
        if (facing < 0.12) {
          pin.style.opacity = '0';
          pin.style.pointerEvents = 'none';
          continue;
        }
        this.tmpVec.copy(n).multiplyScalar(PLANET_RADIUS + 1.35).project(camera);
        const sx = (this.tmpVec.x * 0.5 + 0.5) * w;
        const sy = (-this.tmpVec.y * 0.5 + 0.5) * h;
        pin.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        pin.style.opacity = String(Math.min(1, (facing - 0.12) / 0.25));
        pin.style.pointerEvents = 'auto';
        pin.classList.toggle('is-current', d.id === currentDistrict);
      }
    }
  }
}
