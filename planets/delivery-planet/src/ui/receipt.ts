import type { ShiftStats } from '../contracts';
import { UPGRADES } from '../sim/orders';

export interface ReceiptModalOptions {
  snapshotDataUrl: string;
  stats: ShiftStats;
  riderTitle: string;
  onContinue: () => void;
}

function triggerDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Compose a high-resolution thermal-receipt + kangaroo-yellow neon badge PNG for download. */
export async function composeNightKingReceiptPng(
  snapshotDataUrl: string,
  stats: ShiftStats,
  riderTitle: string,
): Promise<string> {
  const W = 1080;
  const H = 1520;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createRadialGradient(W * 0.5, H * 0.25, 60, W * 0.5, H * 0.5, W * 0.9);
  bg.addColorStop(0, '#223354');
  bg.addColorStop(0.55, '#131d32');
  bg.addColorStop(1, '#0b1020');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.5, 240, 40, W * 0.5, 240, 480);
  glow.addColorStop(0, 'rgba(255, 201, 40, 0.26)');
  glow.addColorStop(1, 'rgba(255, 201, 40, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 720);

  const rx = 110;
  const ry = 70;
  const rw = W - rx * 2;
  const rh = H - 140;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#faf5e8';
  ctx.beginPath();
  ctx.moveTo(rx + 20, ry);
  ctx.lineTo(rx + rw - 20, ry);
  ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + 20);
  ctx.lineTo(rx + rw, ry + rh - 24);
  const teeth = 26;
  const toothW = rw / teeth;
  for (let i = teeth; i > 0; i--) {
    ctx.lineTo(rx + i * toothW - toothW * 0.5, ry + rh);
    ctx.lineTo(rx + (i - 1) * toothW, ry + rh - 22);
  }
  ctx.lineTo(rx, ry + 20);
  ctx.quadraticCurveTo(rx, ry, rx + 20, ry);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Golden header band
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(rx, ry, rw, 152, [20, 20, 0, 0]);
  ctx.fillStyle = '#ffc928';
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#181e2c';
  ctx.font = '800 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('KANGAROO EXPRESS · LATE-NIGHT PLANET', rx + 42, ry + 42);
  ctx.textAlign = 'right';
  const now = new Date();
  const stampDate = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')} 02:30`;
  ctx.fillText(stampDate, rx + rw - 42, ry + 42);

  ctx.textAlign = 'left';
  ctx.font = '900 44px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText('袋鼠快送 · 深夜单王结算单', rx + 42, ry + 104);

  // Dynamic Rider Title pill
  ctx.fillStyle = '#182032';
  ctx.beginPath();
  ctx.roundRect(rx + 42, ry + 178, rw - 84, 62, 14);
  ctx.fill();
  ctx.fillStyle = '#ffc928';
  ctx.font = '800 28px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`🏆 本班称号：${riderTitle}`, rx + rw * 0.5, ry + 219);

  // Live 3D city snapshot frame
  const ix = rx + 42;
  const iy = ry + 264;
  const iw = rw - 84;
  const ih = 368;
  try {
    const img = await loadImage(snapshotDataUrl);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(ix, iy, iw, ih, 14);
    ctx.clip();
    const scale = Math.max(iw / img.width, ih / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, ix + (iw - dw) / 2, iy + (ih - dh) / 2, dw, dh);
    ctx.restore();
  } catch {
    ctx.fillStyle = '#1d2d4e';
    ctx.beginPath();
    ctx.roundRect(ix, iy, iw, ih, 14);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(24, 32, 50, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(ix, iy, iw, ih, 14);
  ctx.stroke();

  const drawDash = (y: number) => {
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = 'rgba(24, 32, 50, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rx + 42, y);
    ctx.lineTo(rx + rw - 42, y);
    ctx.stroke();
    ctx.restore();
  };
  drawDash(ry + 660);

  const rows: [string, string][] = [
    ['完成配送单数', `${stats.delivered} / ${stats.goal} 单`],
    ['顾客五星好评', `★★★★★ × ${stats.fiveStars}`],
    ['最高连送好评', stats.bestStreak >= 2 ? `🔥 ${stats.bestStreak} 连送` : `${stats.bestStreak} 单`],
    ['极限超车奖励', `⚡ ${stats.nearMisses} 次`],
    ['捷径斜坡飞跃', `🚀 ${stats.rampsJumped} 次`],
    ['顾客打赏 & 爬楼费', `+¥${stats.tips}`],
    ['餐箱颠簸晃洒', stats.spills === 0 ? '0 次 · 稳如云台!' : `${stats.spills} 次`],
  ];

  let y = ry + 712;
  for (const [label, val] of rows) {
    ctx.fillStyle = '#535c6e';
    ctx.font = '600 24px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, rx + 48, y);
    ctx.fillStyle = '#182032';
    ctx.font = '800 26px ui-monospace, "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(val, rx + rw - 48, y);
    y += 48;
  }

  drawDash(y + 2);

  y += 62;
  ctx.fillStyle = '#182032';
  ctx.font = '800 32px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('本班结算总收入', rx + 48, y);
  ctx.fillStyle = '#d97706';
  ctx.font = '900 54px ui-monospace, SFMono-Regular, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`¥${stats.money}`, rx + rw - 48, y + 6);

  y += 50;
  const owned = UPGRADES.filter(u => stats.upgrades[u.id]);
  const upgradeSummary = owned.length
    ? owned.map(u => `${u.icon} ${u.name}`).join('  ·  ')
    : '原厂标配电驴（纯靠硬核车技！）';
  ctx.fillStyle = '#3b4459';
  ctx.font = '600 21px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`已装装备：${upgradeSummary}`, rx + 48, y);

  const bx = rx + 48;
  const by = ry + rh - 118;
  ctx.fillStyle = '#1b2233';
  let cursor = bx;
  const pattern = [4, 2, 6, 3, 2, 5, 2, 7, 3, 2, 4, 6, 2, 3, 5, 2, 4, 2, 6, 4, 2, 5, 3, 7, 2, 4, 3, 5, 2, 6];
  for (let i = 0; i < pattern.length; i++) {
    const w = pattern[i] * 2.2;
    if (i % 2 === 0) ctx.fillRect(cursor, by, w, 54);
    cursor += w + 3.2;
  }
  ctx.font = '600 16px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#677084';
  ctx.fillText('NO. 2026-KANGAROO-NIGHTKING-002', bx, by + 76);

  const sx = rx + rw - 134;
  const sy = ry + rh - 98;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(-0.18);
  ctx.strokeStyle = '#d93829';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 64, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 54, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#d93829';
  ctx.textAlign = 'center';
  ctx.font = '900 22px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText('深夜单王', 0, -4);
  ctx.font = '800 15px ui-monospace, sans-serif';
  ctx.fillText('★ CERTIFIED ★', 0, 22);
  ctx.restore();

  return canvas.toDataURL('image/png');
}

/** Downloadable 「袋鼠快送 · 深夜单王结算单」 shift-completion modal. */
export class ReceiptModal {
  private readonly backdrop: HTMLElement;
  private readonly imgEl: HTMLImageElement;
  private readonly titleEl: HTMLElement;
  private readonly rowsEl: HTMLElement;
  private readonly totalEl: HTMLElement;
  private readonly upgradesEl: HTMLElement;
  private readonly saveBtn: HTMLButtonElement;
  private current: ReceiptModalOptions | null = null;
  private openState = false;

  constructor(root: HTMLElement) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'receipt-modal hidden';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    this.backdrop.setAttribute('aria-label', '袋鼠快送 · 深夜单王结算单');
    this.backdrop.innerHTML = `
      <div class="receipt-sheet">
        <div class="receipt-head">
          <div class="receipt-brand">
            <span class="receipt-kicker">KANGAROO EXPRESS · NIGHT SHIFT</span>
            <h2>袋鼠快送 · 深夜单王结算单</h2>
          </div>
          <span class="receipt-stamp">深夜单王</span>
        </div>
        <div class="receipt-body">
          <div class="receipt-title-pill"></div>
          <div class="receipt-photo-wrap">
            <img class="receipt-photo" alt="深夜单王收工留影" />
          </div>
          <div class="receipt-rows"></div>
          <div class="receipt-total-row">
            <span>本班结算总收入</span>
            <strong class="receipt-total-val">¥0</strong>
          </div>
          <div class="receipt-upgrades"></div>
          <div class="receipt-actions">
            <button type="button" class="receipt-btn primary" data-action="save-receipt">保存结算单 PNG</button>
            <button type="button" class="receipt-btn ghost" data-action="continue-ride">继续自由接单</button>
          </div>
        </div>
      </div>
    `;
    root.appendChild(this.backdrop);

    this.imgEl = this.backdrop.querySelector<HTMLImageElement>('.receipt-photo')!;
    this.titleEl = this.backdrop.querySelector<HTMLElement>('.receipt-title-pill')!;
    this.rowsEl = this.backdrop.querySelector<HTMLElement>('.receipt-rows')!;
    this.totalEl = this.backdrop.querySelector<HTMLElement>('.receipt-total-val')!;
    this.upgradesEl = this.backdrop.querySelector<HTMLElement>('.receipt-upgrades')!;
    this.saveBtn = this.backdrop.querySelector<HTMLButtonElement>('[data-action="save-receipt"]')!;

    this.saveBtn.addEventListener('click', () => { void this.handleSave(); });
    this.backdrop.querySelector<HTMLButtonElement>('[data-action="continue-ride"]')!.addEventListener('click', () => {
      const cb = this.current?.onContinue;
      this.close();
      cb?.();
    });
  }

  get isOpen(): boolean {
    return this.openState;
  }

  open(options: ReceiptModalOptions): void {
    this.current = options;
    this.openState = true;
    const { stats, riderTitle, snapshotDataUrl } = options;

    this.imgEl.src = snapshotDataUrl;
    this.titleEl.textContent = `🏆 本班称号：${riderTitle}`;
    this.totalEl.textContent = `¥${stats.money}`;

    this.rowsEl.innerHTML = [
      ['完成单数', `${stats.delivered} / ${stats.goal} 单`],
      ['五星好评', `★★★★★ × ${stats.fiveStars}`],
      ['最高连送', stats.bestStreak >= 2 ? `🔥 ${stats.bestStreak} 连送` : `${stats.bestStreak} 单`],
      ['极限超车', `⚡ ${stats.nearMisses} 次`],
      ['斜坡飞跃', `🚀 ${stats.rampsJumped} 次`],
      ['打赏 & 爬楼费', `+¥${stats.tips}`],
      ['颠簸晃洒', stats.spills === 0 ? '0 次 · 稳如云台' : `${stats.spills} 次`],
    ].map(([k, v]) => `<div class="receipt-row"><span>${k}</span><strong>${v}</strong></div>`).join('');

    const chips: string[] = [];
    if (stats.rushHour) chips.push('<span class="receipt-chip rush">🌙 午夜爆单制霸</span>');
    const owned = UPGRADES.filter(u => stats.upgrades[u.id]);
    if (owned.length) {
      for (const u of owned) chips.push(`<span class="receipt-chip">${u.icon} ${u.name}</span>`);
    } else {
      chips.push('<span class="receipt-chip muted">原厂标配电驴</span>');
    }
    this.upgradesEl.innerHTML = chips.join('');

    this.saveBtn.disabled = false;
    this.saveBtn.textContent = '保存结算单 PNG';
    this.backdrop.classList.remove('hidden');
  }

  close(): void {
    this.openState = false;
    this.backdrop.classList.add('hidden');
  }

  private async handleSave(): Promise<void> {
    if (!this.current) return;
    this.saveBtn.disabled = true;
    this.saveBtn.textContent = '正在印制结算单…';
    try {
      const png = await composeNightKingReceiptPng(
        this.current.snapshotDataUrl,
        this.current.stats,
        this.current.riderTitle,
      );
      triggerDownload(png, 'kangaroo-express-night-king.png');
      this.saveBtn.textContent = '已保存结算单 PNG';
    } finally {
      setTimeout(() => {
        this.saveBtn.disabled = false;
        this.saveBtn.textContent = '保存结算单 PNG';
      }, 1600);
    }
  }
}
