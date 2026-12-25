import type { StoryState } from '../contracts';

export const DEFAULT_TICKET_NOTE = '未盖日期 · 等风来';
export const MAX_TICKET_NOTE_LENGTH = 24;

export interface PostcardOptions {
  snapshotDataUrl: string;
  story: StoryState;
  ticketsCollected?: number;
  ticketsTotal?: number;
  initialNote?: string;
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

function normalizeNote(note?: string): string {
  return (note ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, MAX_TICKET_NOTE_LENGTH);
}

function buildEpilogueLines(story: StoryState): [string, string] {
  const f = story.facts;
  if (f.clock_freed && f.beacon_opened) {
    return [
      '天文钟走了，灯塔敞开了，三根缆绳也落回了水里。',
      '松手之后，你才看见——晚风其实早就到了。',
    ];
  }
  return [
    '三根缆绳滑落潮水的那一刻，白帆自己鼓起了弧度。',
    '不必等一切都完美无缺，松手之后，风就会真正进来。',
  ];
}

/** Synchronously paint the high-resolution archival boat-ticket postcard onto `canvas`. */
export function renderTicketPostcardCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement | null,
  title: string,
  subtitle: string,
  lines: readonly string[],
  stamps: readonly string[],
  customNote?: string,
): void {
  const W = 1280;
  const H = 860;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const cleanedNote = normalizeNote(customNote);
  const hasCustomNote = cleanedNote.length > 0;
  const noteDisplay = hasCustomNote ? `「${cleanedNote}」` : DEFAULT_TICKET_NOTE;

  // Deep twilight archival mat
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.35, 80, W * 0.5, H * 0.5, W * 0.72);
  bg.addColorStop(0, '#243754');
  bg.addColorStop(1, '#131b2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Warm parchment ticket sheet with subtle side notches
  const mx = 68;
  const my = 50;
  const cw = W - mx * 2;
  const ch = H - my * 2;
  const tearY = my + ch * 0.685;

  ctx.save();
  ctx.fillStyle = '#f3ead6';
  ctx.shadowColor = 'rgba(7, 12, 24, 0.45)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  ctx.beginPath();
  ctx.roundRect(mx, my, cw, ch, 18);
  ctx.fill();
  ctx.restore();

  // Ticket side punch notches
  ctx.fillStyle = '#182339';
  for (const x of [mx, mx + cw]) {
    ctx.beginPath();
    ctx.arc(x, tearY, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hairline antique gold inner border
  ctx.strokeStyle = 'rgba(181, 138, 69, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(mx + 18, my + 18, cw - 36, ch - 36);

  // Header metadata
  ctx.fillStyle = '#996d32';
  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('LITTLE PLANET · WAITING HARBOR · TICKET NO. 001', mx + 44, my + 50);

  ctx.textAlign = 'right';
  ctx.fillText(hasCustomNote ? 'DATE · INSCRIBED BY TRAVELER' : 'VALID WHENEVER THE WIND RISES', mx + cw - 44, my + 50);

  ctx.fillStyle = '#1d283d';
  ctx.font = '600 30px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(title, mx + 44, my + 88);

  ctx.fillStyle = '#5a6678';
  ctx.font = '400 16px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(subtitle, mx + cw - 44, my + 86);

  // Framed twilight 3D snapshot
  const ix = mx + 44;
  const iy = my + 108;
  const iw = cw - 88;
  const ih = 394;
  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(ix, iy, iw, ih, 8);
    ctx.clip();
    const scale = Math.max(iw / img.width, ih / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, ix + (iw - dw) / 2, iy + (ih - dh) / 2, dw, dh);
    ctx.restore();
  } else {
    ctx.fillStyle = '#1d324c';
    ctx.fillRect(ix, iy, iw, ih);
  }
  ctx.strokeStyle = 'rgba(30, 42, 64, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(ix, iy, iw, ih);

  // Dashed ticket tear line
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = 'rgba(153, 109, 50, 0.35)';
  ctx.beginPath();
  ctx.moveTo(mx + 26, tearY);
  ctx.lineTo(mx + cw - 26, tearY);
  ctx.stroke();
  ctx.restore();

  // Epilogue poetic lines
  ctx.fillStyle = '#1f2a3e';
  ctx.font = '400 20px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
  ctx.textAlign = 'left';
  lines.forEach((line, idx) => {
    ctx.fillText(line, mx + 46, tearY + 42 + idx * 33);
  });

  // Personalized date / note ink stamp line cleanly seated below epilogue & above stamps
  const noteY = tearY + 120;
  ctx.save();
  ctx.fillStyle = 'rgba(153, 109, 50, 0.72)';
  ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('DATE / NOTE', mx + 46, noteY - 2);

  const noteStartX = mx + 148;
  ctx.fillStyle = hasCustomNote ? '#7b3922' : '#7a592d';
  ctx.font = `${hasCustomNote ? '600' : '400'} 21px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif`;
  ctx.fillText(noteDisplay, noteStartX, noteY);

  // Delicate warm ink underline beneath the date/note inscription
  const noteW = Math.min(cw - 310, Math.max(220, ctx.measureText(noteDisplay).width + 18));
  ctx.strokeStyle = hasCustomNote ? 'rgba(158, 72, 46, 0.42)' : 'rgba(153, 109, 50, 0.30)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(noteStartX, noteY + 8);
  ctx.lineTo(noteStartX + noteW, noteY + 8);
  ctx.stroke();
  ctx.restore();

  // Minimal archival ink stamps (with special golden seal styling for `拾风人 · 5/5`)
  ctx.font = '500 14px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
  let sx = mx + 46;
  const sy = my + ch - 36;
  for (const stamp of stamps) {
    const isGolden = stamp.includes('拾风人');
    const label = isGolden ? `✦ ${stamp}` : stamp;
    const tw = ctx.measureText(label).width + 26;
    if (isGolden) {
      const grad = ctx.createLinearGradient(sx, sy - 22, sx, sy + 8);
      grad.addColorStop(0, '#f4cf7a');
      grad.addColorStop(1, '#d59a3e');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(sx, sy - 22, tw, 30, 15);
      ctx.fill();
      ctx.strokeStyle = 'rgba(145, 92, 22, 0.78)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#20190f';
      ctx.fillText(label, sx + 13, sy - 2);
    } else {
      ctx.strokeStyle = 'rgba(153, 109, 50, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(sx, sy - 22, tw, 30, 15);
      ctx.stroke();
      ctx.fillStyle = '#7c5726';
      ctx.fillText(label, sx + 13, sy - 2);
    }
    sx += tw + 12;
  }

  // Right-side circular harbor seal
  const sealX = mx + cw - 110;
  const sealY = my + ch - 102;
  ctx.save();
  ctx.strokeStyle = 'rgba(182, 92, 62, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sealX, sealY, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(sealX, sealY, 37, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(182, 92, 62, 0.82)';
  ctx.textAlign = 'center';
  ctx.font = '600 15px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
  ctx.fillText('等风港', sealX, sealY - 4);
  ctx.font = '600 11px ui-monospace, monospace';
  ctx.fillText(hasCustomNote ? 'KEEPSAKE' : 'DATE: OPEN', sealX, sealY + 15);
  ctx.restore();
}

/** Compose an archival high-resolution PNG boat-ticket postcard for clean browser download. */
export async function composeTicketPostcardPng(
  snapshotDataUrl: string,
  title: string,
  subtitle: string,
  lines: readonly string[],
  stamps: readonly string[],
  customNote?: string,
): Promise<string> {
  const canvas = document.createElement('canvas');
  let img: HTMLImageElement | null = null;
  try {
    img = await loadImage(snapshotDataUrl);
  } catch {
    img = null;
  }
  renderTicketPostcardCanvas(canvas, img, title, subtitle, lines, stamps, customNote);
  return canvas.toDataURL('image/png');
}

/** Quick postcard download helper for Photo Mode (`F`). */
export async function downloadPhotoPostcard(
  snapshotDataUrl: string,
  districtName: string,
  clue: string,
): Promise<void> {
  const png = await composeTicketPostcardPng(
    snapshotDataUrl,
    `等风港 · ${districtName}`,
    '给大人的小星球 · 暮色留影',
    [clue, '有些答案很大，只能放在很小的星球上。'],
    ['蓝调暮色', districtName, '未盖日期的船票'],
  );
  triggerDownload(png, `waiting-harbor-${Date.now()}.png`);
}

/** Collectible personalized 「未盖日期的船票 · 等风港」 finale postcard modal with live canvas preview. */
export class TicketPostcardModal {
  private readonly backdrop: HTMLElement;
  private readonly canvasEl: HTMLCanvasElement;
  private readonly noteInput: HTMLInputElement;
  private readonly noteCountEl: HTMLElement;
  private readonly saveBtn: HTMLButtonElement;
  private currentOptions: PostcardOptions | null = null;
  private loadedImg: HTMLImageElement | null = null;
  private customNote = '';
  private openState = false;
  private renderToken = 0;

  constructor(root: HTMLElement) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'postcard-modal hidden';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    this.backdrop.setAttribute('aria-label', '未盖日期的船票 · 等风港');
    this.backdrop.innerHTML = `
      <div class="postcard-sheet">
        <div class="postcard-preview-wrap">
          <canvas class="postcard-canvas" width="1280" height="860" aria-label="未盖日期的船票 · 等风港 明信片预览"></canvas>
        </div>
        <div class="postcard-note-row">
          <input
            type="text"
            class="postcard-note-input"
            maxlength="${MAX_TICKET_NOTE_LENGTH}"
            autocomplete="off"
            spellcheck="false"
            placeholder="写一句给此刻自己的话，或留空保持「未盖日期」"
            aria-label="写一句给此刻自己的话，或留空保持未盖日期"
          />
          <span class="postcard-note-count" aria-hidden="true">0 / ${MAX_TICKET_NOTE_LENGTH}</span>
        </div>
        <div class="postcard-actions">
          <button type="button" class="postcard-btn primary" data-action="save-postcard">保存船票明信片</button>
          <button type="button" class="postcard-btn ghost" data-action="continue-walk">继续在星球上散步</button>
        </div>
      </div>
    `;
    root.appendChild(this.backdrop);

    this.canvasEl = this.backdrop.querySelector<HTMLCanvasElement>('.postcard-canvas')!;
    this.noteInput = this.backdrop.querySelector<HTMLInputElement>('.postcard-note-input')!;
    this.noteCountEl = this.backdrop.querySelector<HTMLElement>('.postcard-note-count')!;
    this.saveBtn = this.backdrop.querySelector<HTMLButtonElement>('[data-action="save-postcard"]')!;

    this.noteInput.addEventListener('input', () => {
      this.customNote = this.noteInput.value.slice(0, MAX_TICKET_NOTE_LENGTH);
      if (this.noteInput.value !== this.customNote) this.noteInput.value = this.customNote;
      this.syncCounter();
      this.redrawPreview();
    });

    this.saveBtn.addEventListener('click', () => { void this.handleSave(); });
    this.backdrop.querySelector<HTMLButtonElement>('[data-action="continue-walk"]')!.addEventListener('click', () => {
      const cb = this.currentOptions?.onContinue;
      this.close();
      cb?.();
    });
  }

  get isOpen(): boolean {
    return this.openState;
  }

  get note(): string {
    return this.customNote;
  }

  setNote(text: string): void {
    this.customNote = normalizeNote(text);
    this.noteInput.value = this.customNote;
    this.syncCounter();
    if (this.openState) this.redrawPreview();
  }

  open(options: PostcardOptions): void {
    this.currentOptions = options;
    this.openState = true;
    this.loadedImg = null;
    if (options.initialNote !== undefined) {
      this.customNote = normalizeNote(options.initialNote);
    }
    this.noteInput.value = this.customNote;
    this.syncCounter();

    this.saveBtn.disabled = false;
    this.saveBtn.textContent = '保存船票明信片';
    this.backdrop.classList.remove('hidden');

    // Draw frame immediately, then repaint crisply as soon as snapshot image decodes
    this.redrawPreview();
    const token = ++this.renderToken;
    loadImage(options.snapshotDataUrl)
      .then(img => {
        if (token !== this.renderToken) return;
        this.loadedImg = img;
        this.redrawPreview();
      })
      .catch(() => { /* keep fallback twilight mat */ });
  }

  close(): void {
    this.openState = false;
    this.backdrop.classList.add('hidden');
  }

  private syncCounter(): void {
    this.noteCountEl.textContent = `${this.customNote.length} / ${MAX_TICKET_NOTE_LENGTH}`;
  }

  private redrawPreview(): void {
    if (!this.currentOptions) return;
    const lines = buildEpilogueLines(this.currentOptions.story);
    const stamps = this.buildStamps(
      this.currentOptions.story,
      this.currentOptions.ticketsCollected ?? 0,
      this.currentOptions.ticketsTotal ?? 5,
    );
    renderTicketPostcardCanvas(
      this.canvasEl,
      this.loadedImg,
      '未盖日期的船票 · 等风港',
      '给大人的小星球 · 暮色港湾纪念',
      lines,
      stamps,
      this.customNote,
    );
  }

  private buildStamps(story: StoryState, ticketsCollected: number, ticketsTotal: number): string[] {
    const out: string[] = [];
    if (story.facts.clock_freed) out.push('天文钟 · 已走动');
    if (story.facts.beacon_opened) out.push('岬角灯 · 已敞开');
    out.push('三道缆 · 已松手');
    if (ticketsCollected >= ticketsTotal && ticketsTotal > 0) {
      out.push(`拾风人 · ${ticketsTotal}/${ticketsTotal}`);
    } else if (ticketsCollected > 0) {
      out.push(`纸船记忆 · ${ticketsCollected}/${ticketsTotal}`);
    } else {
      out.push('晚风 · 正起航');
    }
    return out;
  }

  private async handleSave(): Promise<void> {
    if (!this.currentOptions) return;
    this.saveBtn.disabled = true;
    this.saveBtn.textContent = '正在印制明信片……';
    try {
      if (!this.loadedImg) {
        try { this.loadedImg = await loadImage(this.currentOptions.snapshotDataUrl); } catch { /* ignore */ }
      }
      this.redrawPreview();
      const png = this.canvasEl.toDataURL('image/png');
      triggerDownload(png, 'waiting-harbor-ticket.png');
      this.saveBtn.textContent = '已保存船票明信片';
    } finally {
      setTimeout(() => {
        this.saveBtn.disabled = false;
        this.saveBtn.textContent = '保存船票明信片';
      }, 1600);
    }
  }
}
