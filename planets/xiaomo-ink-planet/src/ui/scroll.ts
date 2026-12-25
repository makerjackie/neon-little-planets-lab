export interface ScrollModalOptions {
  recruitedCount: number;
  propsKnocked: number;
  propsTotal: number;
  pagesCollected: number;
  pagesTotal: number;
  snapshotDataUrl?: string;
  onContinue: () => void;
}

const DEFAULT_SEAL = '泼墨成月';
const DEFAULT_NOTE = '一团墨，两只圆爪，今夜群猫共赏满月';

function triggerDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/** Deterministic PRNG for archival paper texture & ink splatters on the scroll. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Paint a gnarled charcoal plum branch with vivid vermilion `#c43b2b` blossoms. */
function paintPlumBranch(ctx: CanvasRenderingContext2D, rng: () => number): void {
  ctx.save();
  ctx.strokeStyle = '#25272c';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(118, 128);
  ctx.bezierCurveTo(220, 152, 290, 118, 412, 166);
  ctx.bezierCurveTo(476, 192, 530, 174, 598, 212);
  ctx.stroke();

  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(276, 134);
  ctx.quadraticCurveTo(334, 186, 396, 232);
  ctx.stroke();

  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(418, 168);
  ctx.quadraticCurveTo(482, 126, 548, 138);
  ctx.stroke();

  const blossoms: [number, number, number][] = [
    [224, 146, 11],
    [262, 122, 14],
    [322, 152, 12],
    [354, 198, 13],
    [396, 228, 10],
    [438, 164, 15],
    [486, 142, 11],
    [536, 144, 12],
    [522, 188, 13],
    [588, 208, 10],
    [664, 248, 6],
    [712, 286, 5],
    [586, 314, 5],
    [454, 272, 6],
  ];

  for (const [bx, by, r] of blossoms) {
    if (r <= 6) {
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(rng() * Math.PI);
      ctx.fillStyle = '#c43b2b';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.15, r * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }
    ctx.save();
    ctx.translate(bx, by);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2 + rng() * 0.25;
      ctx.fillStyle = p % 2 === 0 ? '#c43b2b' : '#d64c3a';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f8e6b4';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** Paint authentic `定妆照.png` 小墨 silhouette centered on the curved roof ridge. */
function paintXiaomoOnRidge(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(32, 34, 38, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 3, 62, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Fluffy calligraphic tail with crisp paper-air gap behind the right side (`规则.md` #7)
  ctx.fillStyle = '#262626';
  ctx.beginPath();
  ctx.moveTo(54, -14);
  ctx.bezierCurveTo(72, -38, 96, -78, 88, -108);
  ctx.bezierCurveTo(74, -102, 54, -84, 48, -44);
  ctx.bezierCurveTo(46, -28, 49, -18, 54, -14);
  ctx.closePath();
  ctx.fill();

  // Unified matte charcoal `#262626` loaf body + seamless triangular cat ears
  ctx.beginPath();
  ctx.moveTo(-48, 0);
  ctx.bezierCurveTo(-56, -26, -42, -52, -32, -62);
  ctx.quadraticCurveTo(-24, -84, -14, -80);
  ctx.quadraticCurveTo(-6, -68, 0, -64);
  ctx.quadraticCurveTo(6, -68, 14, -80);
  ctx.quadraticCurveTo(24, -84, 32, -62);
  ctx.bezierCurveTo(44, -50, 56, -24, 48, 0);
  ctx.closePath();
  ctx.fill();

  for (const px of [-20, 20]) {
    ctx.strokeStyle = '#faf6eb';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(px, 0, 10.5, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();

    ctx.fillStyle = '#262626';
    ctx.beginPath();
    ctx.ellipse(px, 2, 9.5, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#fdfde5';
  for (const ex of [-20, 20]) {
    ctx.beginPath();
    ctx.moveTo(ex - 11, -24);
    ctx.lineTo(ex + 11, -24);
    ctx.bezierCurveTo(ex + 9, -14, ex - 9, -14, ex - 11, -24);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/** Paint the 4 official companion silhouettes flanking Xiaomo on the moonlit eaves. */
function paintCompanionSilhouette(
  ctx: CanvasRenderingContext2D,
  kind: 'baixuan' | 'qingdai' | 'zhusha' | 'jiaomo',
  cx: number,
  cy: number,
  scale: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const flip = kind === 'baixuan' || kind === 'qingdai' ? 1 : -1;
  ctx.scale(flip, 1);

  if (kind === 'baixuan') {
    ctx.fillStyle = '#c5cacd';
    ctx.beginPath();
    ctx.moveTo(-26, -12);
    ctx.bezierCurveTo(-66, -24, -76, -68, -46, -84);
    ctx.bezierCurveTo(-36, -64, -36, -38, -20, -24);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f5f1e6';
    ctx.strokeStyle = 'rgba(42, 46, 54, 0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-28, 0);
    ctx.bezierCurveTo(-34, -36, -20, -64, -14, -76);
    ctx.lineTo(-10, -96);
    ctx.lineTo(0, -82);
    ctx.lineTo(12, -96);
    ctx.lineTo(18, -74);
    ctx.bezierCurveTo(32, -56, 30, -20, 24, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#9ea5ab';
    ctx.beginPath();
    ctx.moveTo(-12, -88);
    ctx.lineTo(-10, -96);
    ctx.lineTo(-4, -87);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(7, -88);
    ctx.lineTo(12, -96);
    ctx.lineTo(14, -86);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#6f9fa3';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-4, -64);
    ctx.lineTo(3, -63);
    ctx.moveTo(10, -63);
    ctx.lineTo(17, -64);
    ctx.stroke();
  } else if (kind === 'qingdai') {
    ctx.fillStyle = '#7f8c96';
    ctx.beginPath();
    ctx.moveTo(-22, -10);
    ctx.bezierCurveTo(-58, -18, -68, -62, -42, -78);
    ctx.bezierCurveTo(-30, -56, -30, -34, -18, -20);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.bezierCurveTo(-30, -38, -18, -62, -12, -74);
    ctx.lineTo(-8, -92);
    ctx.lineTo(2, -80);
    ctx.lineTo(13, -92);
    ctx.lineTo(18, -72);
    ctx.bezierCurveTo(28, -54, 28, -22, 22, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f2f0e8';
    ctx.beginPath();
    ctx.ellipse(6, -28, 16, 22, 0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#3f607d';
    ctx.beginPath();
    ctx.moveTo(-14, -54);
    ctx.quadraticCurveTo(6, -42, 22, -52);
    ctx.lineTo(18, -42);
    ctx.quadraticCurveTo(4, -34, -12, -45);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(18, -48);
    ctx.lineTo(34, -40);
    ctx.lineTo(25, -33);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#faf6eb';
    ctx.beginPath();
    ctx.arc(4, -46, 2, 0, Math.PI * 2);
    ctx.arc(12, -47, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#252c35';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-2, -64);
    ctx.lineTo(5, -63);
    ctx.moveTo(11, -63);
    ctx.lineTo(17, -64);
    ctx.stroke();
  } else if (kind === 'zhusha') {
    ctx.strokeStyle = '#d86637';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-20, -14);
    ctx.bezierCurveTo(-48, -32, -50, -78, -32, -92);
    ctx.stroke();

    ctx.fillStyle = '#d86637';
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.bezierCurveTo(-28, -34, -16, -60, -11, -72);
    ctx.lineTo(-8, -94);
    ctx.lineTo(2, -80);
    ctx.lineTo(14, -94);
    ctx.lineTo(18, -72);
    ctx.bezierCurveTo(26, -54, 24, -18, 20, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#9c361e';
    ctx.lineWidth = 3.5;
    for (const sy of [-50, -36, -22]) {
      ctx.beginPath();
      ctx.moveTo(-20, sy);
      ctx.quadraticCurveTo(-8, sy + 4, 2, sy - 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#f6c453';
    ctx.beginPath();
    ctx.ellipse(2, -65, 4.5, 3, -0.2, 0, Math.PI * 2);
    ctx.ellipse(14, -65, 4.5, 3, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#222328';
    ctx.beginPath();
    ctx.moveTo(-18, -12);
    ctx.bezierCurveTo(-46, -24, -52, -62, -32, -74);
    ctx.bezierCurveTo(-24, -56, -24, -30, -12, -16);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(-28, -16);
    ctx.lineTo(-22, -26);
    ctx.lineTo(-30, -40);
    ctx.lineTo(-20, -50);
    ctx.lineTo(-14, -64);
    ctx.lineTo(-10, -84);
    ctx.lineTo(1, -70);
    ctx.lineTo(12, -84);
    ctx.lineTo(14, -74);
    ctx.lineTo(9, -71);
    ctx.lineTo(18, -66);
    ctx.lineTo(28, -50);
    ctx.lineTo(22, -38);
    ctx.lineTo(28, -24);
    ctx.lineTo(20, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f3d879';
    ctx.beginPath();
    ctx.moveTo(-5, -56);
    ctx.lineTo(4, -53);
    ctx.lineTo(-3, -51);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(18, -56);
    ctx.lineTo(9, -53);
    ctx.lineTo(16, -51);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/** Paint a classic 2x2 carved Chinese vermilion square seal (`朱砂印`). */
function paintVermilionSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  text: string,
  rng: () => number,
): void {
  const chars = Array.from(text.trim() || DEFAULT_SEAL).slice(0, 4);
  while (chars.length < 4) chars.push('印');

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.025);

  const half = size / 2;
  ctx.fillStyle = '#c43b2b';
  ctx.beginPath();
  ctx.roundRect(-half, -half, size, size, 7);
  ctx.fill();

  ctx.strokeStyle = 'rgba(246, 240, 226, 0.85)';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(-half + 6, -half + 6, size - 12, size - 12);

  const fontSize = Math.round(size * 0.36);
  ctx.fillStyle = '#faf5e8';
  ctx.font = `700 ${fontSize}px "Songti SC", "STSong", "Kaiti SC", "Noto Serif SC", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const q = size * 0.22;
  ctx.fillText(chars[0], q, -q + 1);
  ctx.fillText(chars[1], q, q + 1);
  ctx.fillText(chars[2], -q, -q + 1);
  ctx.fillText(chars[3], -q, q + 1);

  ctx.fillStyle = 'rgba(245, 238, 220, 0.24)';
  for (let i = 0; i < 36; i++) {
    const fx = (rng() - 0.5) * (size - 8);
    const fy = (rng() - 0.5) * (size - 8);
    ctx.fillRect(fx, fy, 2 + rng() * 3, 1.5 + rng() * 2);
  }
  ctx.restore();
}

/** Paint a gleaming golden collector's oval seal (`画境藏家 · 5/5`) when all 5 secret pages are collected! */
function paintCollectorGoldBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.035);

  const grad = ctx.createLinearGradient(-84, -22, 84, 22);
  grad.addColorStop(0, '#c79535');
  grad.addColorStop(0.5, '#e8c468');
  grad.addColorStop(1, '#b67f24');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(-84, -22, 168, 44, 22);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 248, 228, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-79, -17, 158, 34, 17);
  ctx.stroke();

  ctx.fillStyle = '#fff9eb';
  ctx.font = '700 19px "Songti SC", "STSong", "Kaiti SC", "Noto Serif SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✦ 画境藏家 · 5/5', 0, 1);

  ctx.restore();
}

/** Draw the complete high-DPI aged rice-paper handscroll keepsake onto a Canvas. */
export function renderInkScrollArtwork(
  canvas: HTMLCanvasElement,
  params: {
    sealText: string;
    noteText: string;
    recruitedCount: number;
    propsKnocked: number;
    propsTotal: number;
    pagesCollected: number;
    pagesTotal: number;
  },
): void {
  const W = 1600;
  const H = 920;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(20261225);

  // 1. Dark walnut desk backdrop
  const desk = ctx.createRadialGradient(W * 0.5, H * 0.45, 120, W * 0.5, H * 0.5, W * 0.72);
  desk.addColorStop(0, '#3a322a');
  desk.addColorStop(1, '#231e19');
  ctx.fillStyle = desk;
  ctx.fillRect(0, 0, W, H);

  // 2. Cylindrical mahogany scroll rollers (`红木卷轴`)
  const sy = 56;
  const sh = H - 112;
  for (const rx of [44, W - 74]) {
    const roller = ctx.createLinearGradient(rx, 0, rx + 30, 0);
    roller.addColorStop(0, '#3e291c');
    roller.addColorStop(0.45, '#7c573c');
    roller.addColorStop(1, '#2f1f15');
    ctx.fillStyle = roller;
    ctx.beginPath();
    ctx.roundRect(rx, sy - 24, 30, sh + 48, 8);
    ctx.fill();
    ctx.fillStyle = '#efe5cf';
    ctx.fillRect(rx + 4, sy - 24, 22, 12);
    ctx.fillRect(rx + 4, sy + sh + 12, 22, 12);
  }

  // 3. Silk brocade mounting borders (`绫边`)
  const mountX = 72;
  const mountW = W - 144;
  ctx.fillStyle = '#d9ccb2';
  ctx.fillRect(mountX, sy, mountW, sh);

  // 4. Aged Xuan rice-paper painting core (`宣纸画心`)
  const px = mountX + 42;
  const py = sy + 28;
  const pw = mountW - 84;
  const ph = sh - 56;

  const paperGrad = ctx.createLinearGradient(px, py, px + pw, py + ph);
  paperGrad.addColorStop(0, '#f6f0e1');
  paperGrad.addColorStop(0.55, '#f2e9d6');
  paperGrad.addColorStop(1, '#e8dcc3');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(px, py, pw, ph);

  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, pw, ph);
  ctx.clip();

  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(130, 114, 88, 0.045)' : 'rgba(255, 252, 244, 0.16)';
    const x = px + rng() * pw;
    const y = py + rng() * ph;
    ctx.fillRect(x, y, 2 + rng() * 14, 1 + rng() * 2);
  }

  // 5. Colossal pale-ink full moon (`淡墨满月`)
  const moonX = px + pw * 0.62;
  const moonY = py + ph * 0.41;
  const moonR = 204;

  const halo = ctx.createRadialGradient(moonX, moonY, moonR * 0.85, moonX, moonY, moonR * 1.9);
  halo.addColorStop(0, 'rgba(126, 136, 146, 0.24)');
  halo.addColorStop(0.55, 'rgba(166, 174, 178, 0.12)');
  halo.addColorStop(1, 'rgba(242, 233, 214, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR * 1.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fcf8ec';
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR - 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(196, 190, 176, 0.26)';
  ctx.beginPath();
  ctx.ellipse(moonX - 52, moonY - 34, 78, 48, -0.3, 0, Math.PI * 2);
  ctx.ellipse(moonX + 68, moonY + 42, 64, 38, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 6. Distant ink-wash misty peaks & clouds
  ctx.fillStyle = 'rgba(104, 114, 122, 0.24)';
  ctx.beginPath();
  ctx.moveTo(px, py + ph);
  ctx.quadraticCurveTo(px + pw * 0.22, py + ph * 0.64, px + pw * 0.42, py + ph * 0.74);
  ctx.quadraticCurveTo(px + pw * 0.68, py + ph * 0.56, px + pw, py + ph * 0.70);
  ctx.lineTo(px + pw, py + ph);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(245, 239, 226, 0.68)';
  ctx.beginPath();
  ctx.ellipse(moonX - 110, moonY + 128, 170, 28, -0.05, 0, Math.PI * 2);
  ctx.ellipse(moonX + 145, moonY + 114, 145, 24, 0.04, 0, Math.PI * 2);
  ctx.fill();

  // 7. Sweeping Song-Ming curved clay-tile roof eaves (`飞檐屋脊`)
  const ridgeY = py + ph * 0.77;
  ctx.fillStyle = '#363b42';
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.16, py + ph);
  ctx.lineTo(px + pw * 0.20, ridgeY + 26);
  ctx.quadraticCurveTo(px + pw * 0.61, ridgeY - 10, px + pw * 0.96, ridgeY - 58);
  ctx.lineTo(px + pw * 1.02, ridgeY - 32);
  ctx.quadraticCurveTo(px + pw * 0.95, ridgeY + 20, px + pw, py + ph);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#5c6570';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.20, ridgeY + 24);
  ctx.quadraticCurveTo(px + pw * 0.61, ridgeY - 12, px + pw * 0.96, ridgeY - 60);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(26, 28, 34, 0.52)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const rx = px + pw * (0.24 + t * 0.70);
    const ry = ridgeY + 20 * (1 - t) - 52 * t * t;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 26, py + ph + 10);
    ctx.stroke();
  }

  const lx = px + pw * 0.91;
  const ly = ridgeY - 18;
  ctx.strokeStyle = '#262626';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(lx, ridgeY - 50);
  ctx.lineTo(lx, ly - 16);
  ctx.stroke();
  ctx.fillStyle = '#c43b2b';
  ctx.beginPath();
  ctx.ellipse(lx, ly, 15, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f6d590';
  ctx.beginPath();
  ctx.ellipse(lx, ly, 7, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // 8. All 5 cats lined up proudly along the curved roof ridge under the moon!
  paintCompanionSilhouette(ctx, 'baixuan', px + pw * 0.36, ridgeY + 8, 1.02);
  paintCompanionSilhouette(ctx, 'qingdai', px + pw * 0.48, ridgeY + 1, 1.0);
  paintXiaomoOnRidge(ctx, px + pw * 0.61, ridgeY - 5, 1.24);
  paintCompanionSilhouette(ctx, 'zhusha', px + pw * 0.74, ridgeY - 14, 0.98);
  paintCompanionSilhouette(ctx, 'jiaomo', px + pw * 0.85, ridgeY - 27, 0.90);

  // 9. Plum branch sweeping from top-left
  paintPlumBranch(ctx, rng);

  // 10. Traditional Calligraphy Colophon & Live Blessing
  ctx.fillStyle = '#23252a';
  ctx.textAlign = 'left';
  ctx.font = '700 44px "Songti SC", "STSong", "Kaiti SC", "Noto Serif SC", serif';
  ctx.fillText('泼墨猫小墨 · 满月踏瓦图', px + 52, py + ph * 0.49);

  ctx.fillStyle = '#4e5259';
  ctx.font = '500 22px "Songti SC", "STSong", "Noto Serif SC", serif';
  const note = (params.noteText.trim() || DEFAULT_NOTE).slice(0, 32);
  ctx.fillText(note, px + 54, py + ph * 0.56);

  ctx.fillStyle = '#6f6a5f';
  ctx.font = '500 18px "Songti SC", "STSong", "Noto Serif SC", serif';
  const catsTotal = params.recruitedCount + 1;
  ctx.fillText(
    `群猫齐聚 · ${catsTotal}/5   |   古画残页 · ${params.pagesCollected}/${params.pagesTotal}   |   屋顶捣蛋 · ${params.propsKnocked}/${params.propsTotal}`,
    px + 54,
    py + ph * 0.625,
  );

  ctx.strokeStyle = 'rgba(38, 38, 38, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(px + 54, py + ph * 0.66);
  ctx.lineTo(px + 440, py + ph * 0.66);
  ctx.stroke();

  paintVermilionSeal(ctx, px + 104, py + ph * 0.78, 86, params.sealText || DEFAULT_SEAL, rng);

  if (params.pagesCollected >= params.pagesTotal && params.pagesTotal > 0) {
    paintCollectorGoldBadge(ctx, px + 266, py + ph * 0.725);
  }

  ctx.fillStyle = '#5a5853';
  ctx.font = '400 16px "Songti SC", "STSong", "Noto Serif SC", serif';
  ctx.fillText('水墨屋顶猫星球 · 宣纸长卷纪念', px + 168, py + ph * 0.842);
  ctx.fillStyle = '#8b8374';
  ctx.font = '400 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText('XIAOMO INK PLANET · KEEPSAKE SCROLL', px + 168, py + ph * 0.872);

  ctx.restore();

  ctx.strokeStyle = 'rgba(67, 70, 75, 0.36)';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, pw, ph);
}

/** Grand Finale Modal — `泼墨猫小墨 · 宣纸长卷印章画` with live seal/blessing stamping & PNG export. */
export class InkScrollModal {
  private readonly backdrop: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly sealInput: HTMLInputElement;
  private readonly noteInput: HTMLInputElement;
  private readonly saveBtn: HTMLButtonElement;
  private readonly collectorPill: HTMLElement;
  private options: ScrollModalOptions | null = null;
  private openState = false;
  private sealText = DEFAULT_SEAL;
  private noteText = DEFAULT_NOTE;

  constructor(root: HTMLElement) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'scroll-modal hidden';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    this.backdrop.setAttribute('aria-label', '泼墨猫小墨 · 宣纸长卷印章画');
    this.backdrop.innerHTML = `
      <div class="scroll-sheet">
        <div class="scroll-header">
          <div>
            <span class="scroll-kicker">泼墨成月 · 群猫赏月圆满留念</span>
            <h2>泼墨猫小墨 · 宣纸长卷印章画</h2>
          </div>
          <div class="scroll-badges">
            <span class="scroll-collector-seal hidden">✦ 画境藏家 · 5/5</span>
            <span class="scroll-mini-seal">定妆留印</span>
          </div>
        </div>
        <div class="scroll-preview-wrap">
          <canvas class="scroll-canvas" width="1600" height="920"></canvas>
        </div>
        <div class="scroll-controls">
          <label class="scroll-field scroll-field-seal">
            <span>朱砂印章（4字）</span>
            <input type="text" maxlength="4" value="${DEFAULT_SEAL}" placeholder="泼墨成月" data-role="seal" />
          </label>
          <label class="scroll-field scroll-field-note">
            <span>长卷题跋</span>
            <input type="text" maxlength="32" value="${DEFAULT_NOTE}" placeholder="写下一句赏月寄语……" data-role="note" />
          </label>
        </div>
        <div class="scroll-actions">
          <button type="button" class="ink-btn primary" data-action="save-scroll">保存宣纸长卷 PNG</button>
          <button type="button" class="ink-btn ghost" data-action="close-scroll">继续漫游屋顶</button>
        </div>
      </div>
    `;
    root.appendChild(this.backdrop);

    this.canvas = this.backdrop.querySelector<HTMLCanvasElement>('.scroll-canvas')!;
    this.sealInput = this.backdrop.querySelector<HTMLInputElement>('[data-role="seal"]')!;
    this.noteInput = this.backdrop.querySelector<HTMLInputElement>('[data-role="note"]')!;
    this.saveBtn = this.backdrop.querySelector<HTMLButtonElement>('[data-action="save-scroll"]')!;
    this.collectorPill = this.backdrop.querySelector<HTMLElement>('.scroll-collector-seal')!;

    this.sealInput.addEventListener('input', () => {
      this.sealText = this.sealInput.value || DEFAULT_SEAL;
      this.redraw();
    });
    this.noteInput.addEventListener('input', () => {
      this.noteText = this.noteInput.value || DEFAULT_NOTE;
      this.redraw();
    });
    this.saveBtn.addEventListener('click', () => this.downloadPng());
    this.backdrop.querySelector<HTMLButtonElement>('[data-action="close-scroll"]')!.addEventListener('click', () => {
      const cb = this.options?.onContinue;
      this.close();
      cb?.();
    });
  }

  get isOpen(): boolean {
    return this.openState;
  }

  setNote(text: string): void {
    const clean = text.trim();
    if (!clean) return;
    this.noteText = clean.slice(0, 32);
    this.noteInput.value = this.noteText;
    if (Array.from(clean).length <= 4) {
      this.sealText = clean;
      this.sealInput.value = clean;
    }
    this.redraw();
  }

  setSeal(text: string): void {
    const clean = text.trim().slice(0, 4);
    if (!clean) return;
    this.sealText = clean;
    this.sealInput.value = clean;
    this.redraw();
  }

  open(options: ScrollModalOptions): void {
    this.options = options;
    this.openState = true;
    const isCollector = options.pagesTotal > 0 && options.pagesCollected >= options.pagesTotal;
    this.collectorPill.classList.toggle('hidden', !isCollector);
    this.redraw();
    this.backdrop.classList.remove('hidden');
  }

  close(): void {
    this.openState = false;
    this.backdrop.classList.add('hidden');
  }

  private redraw(): void {
    renderInkScrollArtwork(this.canvas, {
      sealText: this.sealText,
      noteText: this.noteText,
      recruitedCount: this.options?.recruitedCount ?? 4,
      propsKnocked: this.options?.propsKnocked ?? 0,
      propsTotal: this.options?.propsTotal ?? 12,
      pagesCollected: this.options?.pagesCollected ?? 0,
      pagesTotal: this.options?.pagesTotal ?? 5,
    });
  }

  private downloadPng(): void {
    this.redraw();
    const url = this.canvas.toDataURL('image/png');
    triggerDownload(url, `xiaomo-ink-scroll-${Date.now()}.png`);
    this.saveBtn.textContent = '已保存宣纸长卷';
    setTimeout(() => {
      this.saveBtn.textContent = '保存宣纸长卷 PNG';
    }, 1800);
  }
}
