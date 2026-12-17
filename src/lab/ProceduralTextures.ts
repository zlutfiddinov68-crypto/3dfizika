import * as THREE from 'three';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createOakWoodTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [canvas, ctx] = makeCanvas(512, 512);
  const [bumpCanvas, bumpCtx] = makeCanvas(512, 512);

  ctx.fillStyle = '#6c4727';
  ctx.fillRect(0, 0, 512, 512);
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, 512, 512);

  const plankCount = 6;
  const plankH = 512 / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const shade = (p % 2 === 0 ? 6 : -6) + ((p * 17) % 10) - 5;
    ctx.fillStyle = `rgb(${112 + shade}, ${74 + Math.floor(shade * 0.7)}, ${42 + Math.floor(shade * 0.4)})`;
    ctx.fillRect(0, y0, 512, plankH - 1.5);

    // Fine wood grain fibers
    for (let i = 0; i < 65; i++) {
      const gy = y0 + (i / 65) * (plankH - 2);
      const alpha = 0.05 + ((i * 13 + p * 7) % 10) * 0.012;
      ctx.strokeStyle = i % 3 === 0 ? `rgba(42, 24, 11, ${alpha})` : `rgba(148, 102, 58, ${alpha * 0.8})`;
      ctx.lineWidth = 1 + (i % 2) * 0.6;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      const wave = Math.sin(i * 0.7 + p) * 2.5;
      ctx.bezierCurveTo(170, gy + wave, 340, gy - wave, 512, gy);
      ctx.stroke();

      bumpCtx.strokeStyle = i % 2 === 0 ? 'rgba(100,100,100,0.35)' : 'rgba(155,155,155,0.28)';
      bumpCtx.lineWidth = 1;
      bumpCtx.beginPath();
      bumpCtx.moveTo(0, gy);
      bumpCtx.lineTo(512, gy);
      bumpCtx.stroke();
    }

    // Plank seam
    ctx.fillStyle = 'rgba(28, 15, 6, 0.65)';
    ctx.fillRect(0, y0 + plankH - 1.8, 512, 1.8);
    bumpCtx.fillStyle = '#303030';
    bumpCtx.fillRect(0, y0 + plankH - 2, 512, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

export function createLabFloorTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const [canvas, ctx] = makeCanvas(512, 512);
  const [roughCanvas, roughCtx] = makeCanvas(512, 512);

  ctx.fillStyle = '#2d3748';
  ctx.fillRect(0, 0, 512, 512);
  roughCtx.fillStyle = '#8e8e8e';
  roughCtx.fillRect(0, 0, 512, 512);

  const tiles = 4;
  const step = 512 / tiles;
  for (let gx = 0; gx < tiles; gx++) {
    for (let gy = 0; gy < tiles; gy++) {
      const tone = ((gx + gy) % 2 === 0 ? 4 : -4) + ((gx * 3 + gy * 7) % 5);
      ctx.fillStyle = `rgb(${54 + tone}, ${64 + tone}, ${78 + tone})`;
      ctx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);

      roughCtx.fillStyle = (gx + gy) % 2 === 0 ? '#787878' : '#858585';
      roughCtx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
    }
  }

  // Subtle epoxy speckles
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197) % 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.12)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Grout lines
  ctx.strokeStyle = '#1a202c';
  ctx.lineWidth = 3;
  roughCtx.strokeStyle = '#e0e0e0';
  roughCtx.lineWidth = 4;
  for (let i = 0; i <= tiles; i++) {
    const pos = i * step;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, 512);
    ctx.moveTo(0, pos);
    ctx.lineTo(512, pos);
    ctx.stroke();

    roughCtx.beginPath();
    roughCtx.moveTo(pos, 0);
    roughCtx.lineTo(pos, 512);
    roughCtx.moveTo(0, pos);
    roughCtx.lineTo(512, pos);
    roughCtx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 4);
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(5, 4);

  return { map, roughnessMap };
}

export function createWallTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#d8dee6';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural plaster texture
  for (let i = 0; i < 1400; i++) {
    const x = (i * 97) % 512;
    const y = (i * 223) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(100,116,139,0.05)';
    ctx.fillRect(x, y, 3, 2);
  }

  // Lower laboratory wainscoting band
  ctx.fillStyle = '#9aa8b8';
  ctx.fillRect(0, 355, 512, 157);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 350, 512, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

export function createChalkboardTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1280, 520);

  // Slate green-charcoal base
  const grad = ctx.createRadialGradient(640, 260, 40, 640, 260, 720);
  grad.addColorStop(0, '#1e3a2f');
  grad.addColorStop(1, '#12241d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 520);

  // Chalk dust smudges
  for (let i = 0; i < 24; i++) {
    const x = (i * 193) % 1200 + 40;
    const y = (i * 89) % 440 + 40;
    const g = ctx.createRadialGradient(x, y, 5, x, y, 75);
    g.addColorStop(0, 'rgba(226, 232, 240, 0.04)');
    g.addColorStop(1, 'rgba(226, 232, 240, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 80, y - 80, 160, 160);
  }

  ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
  ctx.font = 'bold 28px "Segoe UI", sans-serif';
  ctx.fillText('FIZIKA LABORATORIYASI — ASOSIY QONUNLAR', 46, 52);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(46, 66);
  ctx.lineTo(740, 66);
  ctx.stroke();

  const chalks = [
    { x: 52, y: 120, color: '#f8fafc', text: '1. Mayatnik:   T = 2π √(L / g)    (g = 9.81 m/s²)' },
    { x: 52, y: 178, color: '#fde68a', text: '2. Guk qonuni: F = -k · Δx        ω = √(k / m)' },
    { x: 52, y: 236, color: '#a5f3fc', text: '3. Snellius:   n₁ · sin(θ₁) = n₂ · sin(θ₂)' },
    { x: 52, y: 294, color: '#bbf7d0', text: '4. Faradey:    ε = -N · (dΦ / dt)   |   I = U / R' },
    { x: 52, y: 352, color: '#fbcfe8', text: '5. MKN / Gaz:  P · V = ν · R · T   (R = 8.314 J/mol·K)' },
  ];

  ctx.font = '24px Consolas, monospace';
  for (const row of chalks) {
    ctx.fillStyle = row.color;
    ctx.fillText(row.text, row.x, row.y);
  }

  // Sine wave & pendulum sketch on right side
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.8)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(820, 240);
  ctx.lineTo(1210, 240);
  ctx.moveTo(850, 120);
  ctx.lineTo(850, 360);
  ctx.stroke();

  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x <= 340; x += 4) {
    const y = 240 - Math.sin((x / 340) * Math.PI * 4) * Math.exp(-x / 300) * 85;
    if (x === 0) ctx.moveTo(850 + x, y);
    else ctx.lineTo(850 + x, y);
  }
  ctx.stroke();

  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.font = '18px Consolas, monospace';
  ctx.fillText('x(t) = A · e^(-γt) · cos(ωt)', 865, 395);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createConstantsPosterTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 680);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 680);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 86);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 26px "Segoe UI", sans-serif';
  ctx.fillText('FIZIK DOIMIYLAR', 28, 42);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '15px "Segoe UI", sans-serif';
  ctx.fillText('Xalqaro SI Birliklar Tizimi', 28, 67);

  const rows = [
    ['Erkin tushish tezlanishi (g)', '9.80665 m/s²'],
    ['Yorug‘lik tezligi (c)', '2.998 × 10⁸ m/s'],
    ['Plank doimiysi (h)', '6.626 × 10⁻³⁴ J·s'],
    ['Elementar zaryad (e)', '1.602 × 10⁻¹⁹ C'],
    ['Boltsman doimiysi (k_B)', '1.381 × 10⁻²³ J/K'],
    ['Universal gaz doimiysi (R)', '8.314 J/(mol·K)'],
    ['Avogadro soni (N_A)', '6.022 × 10²³ mol⁻¹'],
    ['Gravitatsiya doimiysi (G)', '6.674 × 10⁻¹¹ N·m²/kg²'],
    ['Elektr doimiysi (ε₀)', '8.854 × 10⁻¹² F/m'],
  ];

  rows.forEach(([name, val], idx) => {
    const y = 132 + idx * 56;
    if (idx % 2 === 0) {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(20, y - 32, 472, 48);
    }
    ctx.fillStyle = '#1e293b';
    ctx.font = '600 17px "Segoe UI", sans-serif';
    ctx.fillText(name, 30, y);
    ctx.fillStyle = '#0284c7';
    ctx.font = 'bold 17px Consolas, monospace';
    ctx.fillText(val, 290, y);
  });

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 674);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLaserSafetySignTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(400, 280);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 400, 280);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 380, 260);

  ctx.fillStyle = '#111827';
  ctx.fillRect(24, 24, 352, 54);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 28px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DIQQAT! XAVFSIZLIK', 200, 61);

  // Laser starburst icon
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let a = 0; a < 12; a++) {
    const ang = (a / 12) * Math.PI * 2;
    ctx.moveTo(110, 165);
    ctx.lineTo(110 + Math.cos(ang) * (a % 2 === 0 ? 44 : 26), 165 + Math.sin(ang) * (a % 2 === 0 ? 44 : 26));
  }
  ctx.stroke();
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(110, 165, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#111827';
  ctx.textAlign = 'left';
  ctx.font = 'bold 20px "Segoe UI", sans-serif';
  ctx.fillText('LAZER VA YUQORI', 175, 145);
  ctx.fillText('KUCHLANISH ZONASI', 175, 173);
  ctx.font = '15px "Segoe UI", sans-serif';
  ctx.fillText('Himoya ko‘zoynagini taqing', 175, 206);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRulerTexture(maxCm = 40): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(160, 1024);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, 160, 1024);

  ctx.strokeStyle = '#0f172a';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px Consolas, monospace';

  const pad = 32;
  const usable = 1024 - pad * 2;
  const totalMm = maxCm * 10;

  for (let mm = 0; mm <= totalMm; mm++) {
    const y = pad + (mm / totalMm) * usable;
    const isCm = mm % 10 === 0;
    const isHalf = mm % 5 === 0;
    const len = isCm ? 56 : isHalf ? 38 : 22;

    ctx.lineWidth = isCm ? 2.5 : 1.3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(len, y);
    ctx.stroke();

    if (isCm && mm % 50 === 0) {
      ctx.fillText(`${mm / 10}`, 66, y + 7);
    }
  }

  ctx.font = 'bold 16px "Segoe UI", sans-serif';
  ctx.fillText('cm', 112, 22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createProtractorTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 280);
  ctx.clearRect(0, 0, 512, 280);

  // Semi-transparent brass-tinted acrylic arc
  ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
  ctx.beginPath();
  ctx.arc(256, 20, 226, 0, Math.PI, false);
  ctx.arc(256, 20, 145, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px Consolas, monospace';
  ctx.textAlign = 'center';

  for (let deg = -60; deg <= 60; deg += 5) {
    const rad = ((90 - deg) * Math.PI) / 180;
    const outer = 224;
    const inner = deg % 15 === 0 ? 194 : 208;
    ctx.strokeStyle = deg === 0 ? '#dc2626' : '#1e293b';
    ctx.lineWidth = deg % 15 === 0 ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(rad) * inner, 20 + Math.sin(rad) * inner);
    ctx.lineTo(256 + Math.cos(rad) * outer, 20 + Math.sin(rad) * outer);
    ctx.stroke();

    if (deg % 15 === 0) {
      ctx.fillText(`${deg}°`, 256 + Math.cos(rad) * 172, 26 + Math.sin(rad) * 172);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAnalogDialTexture(
  title: string,
  unit: string,
  minVal: number,
  maxVal: number,
  majorTicks: number,
  centerZero = false,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 340);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 340);

  // Subtle cream instrument dial gradient
  const g = ctx.createRadialGradient(256, 280, 40, 256, 280, 290);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#e2e8f0');
  ctx.fillStyle = g;
  ctx.fillRect(10, 10, 492, 320);

  const cx = 256;
  const cy = 285;
  const radius = 215;
  const startAng = Math.PI + 0.42;
  const endAng = Math.PI * 2 - 0.42;

  // Outer scale arc
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startAng, endAng);
  ctx.stroke();

  const totalMinor = majorTicks * 5;
  ctx.font = 'bold 24px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i <= totalMinor; i++) {
    const t = i / totalMinor;
    const ang = startAng + t * (endAng - startAng);
    const isMajor = i % 5 === 0;
    const r0 = isMajor ? radius - 22 : radius - 11;
    ctx.strokeStyle = centerZero && i === totalMinor / 2 ? '#dc2626' : '#1e293b';
    ctx.lineWidth = isMajor ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * radius, cy + Math.sin(ang) * radius);
    ctx.stroke();

    if (isMajor) {
      const val = minVal + t * (maxVal - minVal);
      const label = Number.isInteger(val) ? `${val}` : val.toFixed(1);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(label, cx + Math.cos(ang) * (radius - 46), cy + Math.sin(ang) * (radius - 46));
    }
  }

  ctx.fillStyle = '#0284c7';
  ctx.font = 'bold 40px "Segoe UI", sans-serif';
  ctx.fillText(unit, cx, 196);

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 20px "Segoe UI", sans-serif';
  ctx.fillText(title, cx, 240);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export class DynamicOLEDDisplay {
  public readonly canvas: HTMLCanvasElement;
  public readonly ctx: CanvasRenderingContext2D;
  public readonly texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor(private bgColor = '#04121c', private accentColor = '#38bdf8') {
    const [canvas, ctx] = makeCanvas(512, 220);
    this.canvas = canvas;
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }

  public update(header: string, primaryLine: string, secondaryLine: string): void {
    const key = `${header}|${primaryLine}|${secondaryLine}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const { ctx, canvas } = this;
    ctx.fillStyle = this.bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 22px "Segoe UI", sans-serif';
    ctx.fillText(header, 22, 38);

    ctx.fillStyle = this.accentColor;
    ctx.shadowColor = this.accentColor;
    ctx.shadowBlur = 10;
    ctx.font = 'bold 56px Consolas, monospace';
    ctx.fillText(primaryLine, 22, 118);

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 28px Consolas, monospace';
    ctx.fillText(secondaryLine, 22, 180);

    this.texture.needsUpdate = true;
  }
}

export class DynamicOscilloscopeScreen {
  public readonly canvas: HTMLCanvasElement;
  public readonly ctx: CanvasRenderingContext2D;
  public readonly texture: THREE.CanvasTexture;

  constructor() {
    const [canvas, ctx] = makeCanvas(512, 384);
    this.canvas = canvas;
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }

  public update(samples: number[], emfs: number[], label: string): void {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = '#031710';
    ctx.fillRect(0, 0, w, h);

    // Phosphor graticule grid
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.2)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += w / 10) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += h / 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Center axes
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();

    // Channel 1: Circuit Current / Voltage wave
    if (samples.length > 1) {
      ctx.strokeStyle = '#34d399';
      ctx.shadowColor = '#10b981';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 3;
      ctx.beginPath();
      samples.forEach((v, idx) => {
        const px = (idx / (samples.length - 1)) * w;
        const py = h * 0.5 - THREE.MathUtils.clamp(v, -1.2, 1.2) * (h * 0.34);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Channel 2: Faraday EMF pulse
    if (emfs.length > 1) {
      ctx.strokeStyle = '#facc15';
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 8;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      emfs.forEach((v, idx) => {
        const px = (idx / (emfs.length - 1)) * w;
        const py = h * 0.5 - THREE.MathUtils.clamp(v, -1.2, 1.2) * (h * 0.36);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#a7f3d0';
    ctx.font = 'bold 18px Consolas, monospace';
    ctx.fillText(label, 14, 28);

    this.texture.needsUpdate = true;
  }
}

export class DynamicKimografPaper {
  public readonly canvas: HTMLCanvasElement;
  public readonly ctx: CanvasRenderingContext2D;
  public readonly texture: THREE.CanvasTexture;
  private history: number[] = [];

  constructor() {
    const [canvas, ctx] = makeCanvas(512, 256);
    this.canvas = canvas;
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }

  public pushSample(normalizedY: number): void {
    this.history.push(THREE.MathUtils.clamp(normalizedY, -1, 1));
    if (this.history.length > 140) this.history.shift();

    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = '#fefce8';
    ctx.fillRect(0, 0, w, h);

    // Millimeter grid
    ctx.strokeStyle = 'rgba(234, 88, 12, 0.16)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Center baseline
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    if (this.history.length > 1) {
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      this.history.forEach((val, idx) => {
        const px = (idx / 139) * w;
        const py = h / 2 - val * (h * 0.36);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    this.texture.needsUpdate = true;
  }
}

