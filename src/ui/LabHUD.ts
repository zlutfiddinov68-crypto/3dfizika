import { STATION_ORDER, STATIONS } from '../lab/constants';
import { LabEngine } from '../lab/LabEngine';
import { CameraMode, LightingMode, StationControl, StationId, StationSnapshot } from '../types';

export class LabHUD {
  private loaderEl!: HTMLElement;
  private brandSubEl!: HTMLElement;
  private panelEl!: HTMLElement;
  private panelFabEl!: HTMLElement;
  private panelBadgeEl!: HTMLElement;
  private panelTitleEl!: HTMLElement;
  private panelSubEl!: HTMLElement;
  private panelScrollEl!: HTMLElement;
  private dockBtns = new Map<StationId, HTMLButtonElement>();
  private lightBtns = new Map<LightingMode, HTMLButtonElement>();
  private camBtns = new Map<CameraMode, HTMLButtonElement>();
  private labelsBtn!: HTMLButtonElement;
  private vectorsBtn!: HTMLButtonElement;
  private soundBtn!: HTMLButtonElement;
  private tooltipEl!: HTMLElement;
  private walkBannerEl!: HTMLElement;
  private walkReticleEl!: HTMLElement;

  // Dynamic sub-elements inside panelScrollEl to avoid rebuilding slider DOM every frame
  private renderedStationId: StationId | null = null;
  private telemetryNodes: { card: HTMLElement; val: HTMLElement; unit: HTMLElement }[] = [];
  private controlNodes = new Map<string, HTMLElement>();
  private graphCanvas: HTMLCanvasElement | null = null;

  constructor(private root: HTMLElement, private engine: LabEngine) {
    this.buildShell();
    this.syncStation(engine.getActiveStationId());
  }

  private buildShell(): void {
    this.root.innerHTML = '';

    // Loading splash
    this.loaderEl = document.createElement('div');
    this.loaderEl.className = 'lab-loader';
    this.loaderEl.innerHTML = `
      <div class="loader-atom">
        <div class="loader-ring"></div>
        <div class="loader-ring"></div>
        <div class="loader-ring"></div>
        <div class="loader-core"></div>
      </div>
      <div class="loader-title">3D Fizika Laboratoriyasi yuklanmoqda...</div>
      <div class="loader-sub">PBR materiallar, optika va fizika dvigateli tayyorlanmoqda</div>
    `;
    this.root.appendChild(this.loaderEl);

    // Top Bar
    const topbar = document.createElement('div');
    topbar.className = 'hud-topbar';

    const brand = document.createElement('div');
    brand.className = 'brand-pill hud-interactive';
    brand.innerHTML = `
      <div class="brand-dot"></div>
      <div class="brand-text">
        <h1>3D Fizika Laboratoriyasi</h1>
        <span>Umumiy ko‘rinish</span>
      </div>
    `;
    this.brandSubEl = brand.querySelector('span')!;
    topbar.appendChild(brand);

    const tools = document.createElement('div');
    tools.className = 'topbar-tools hud-interactive';

    const lightModes: { id: LightingMode; label: string }[] = [
      { id: 'daylight', label: '☀ Kunduzgi' },
      { id: 'lab', label: '💡 Lab chirog‘i' },
      { id: 'darkroom', label: '🌑 Qorong‘i' },
    ];
    for (const lm of lightModes) {
      const btn = document.createElement('button');
      btn.className = 'tool-btn' + (lm.id === 'daylight' ? ' active' : '');
      btn.textContent = lm.label;
      btn.onclick = () => {
        this.engine.setLightingMode(lm.id);
        this.updateToolbarStates();
      };
      tools.appendChild(btn);
      this.lightBtns.set(lm.id, btn);
    }

    tools.appendChild(this.makeDivider());

    const camModes: { id: CameraMode; label: string }[] = [
      { id: 'orbit', label: '🎥 Orbita' },
      { id: 'walk', label: '🚶 Yurish' },
    ];
    for (const cm of camModes) {
      const btn = document.createElement('button');
      btn.className = 'tool-btn' + (cm.id === 'orbit' ? ' active' : '');
      btn.textContent = cm.label;
      btn.onclick = () => {
        this.engine.setCameraMode(cm.id);
        this.updateToolbarStates();
      };
      tools.appendChild(btn);
      this.camBtns.set(cm.id, btn);
    }

    tools.appendChild(this.makeDivider());

    this.labelsBtn = document.createElement('button');
    this.labelsBtn.className = 'tool-btn active';
    this.labelsBtn.textContent = '🏷 Yorliqlar';
    this.labelsBtn.onclick = () => {
      this.engine.setLabelsVisible(!this.engine.getLabelsVisible());
      this.updateToolbarStates();
    };
    tools.appendChild(this.labelsBtn);

    this.vectorsBtn = document.createElement('button');
    this.vectorsBtn.className = 'tool-btn active';
    this.vectorsBtn.textContent = '↗ Vektorlar';
    this.vectorsBtn.onclick = () => {
      this.engine.setVectorsVisible(!this.engine.getVectorsVisible());
      this.updateToolbarStates();
    };
    tools.appendChild(this.vectorsBtn);

    this.soundBtn = document.createElement('button');
    this.soundBtn.className = 'tool-btn active';
    this.soundBtn.textContent = '🔊 Ovoz';
    this.soundBtn.onclick = () => {
      this.engine.sound.setEnabled(!this.engine.sound.isEnabled());
      this.updateToolbarStates();
    };
    tools.appendChild(this.soundBtn);

    topbar.appendChild(tools);
    this.root.appendChild(topbar);

    // Right-Side Panel
    this.panelEl = document.createElement('aside');
    this.panelEl.className = 'station-panel hud-interactive';
    this.panelEl.innerHTML = `
      <div class="panel-header">
        <div>
          <div class="panel-badge">Stend</div>
          <h2 class="panel-title"></h2>
          <p class="panel-subtitle"></p>
        </div>
        <button class="icon-btn" title="Panelni yashirish">✕</button>
      </div>
      <div class="panel-scroll"></div>
    `;
    this.panelBadgeEl = this.panelEl.querySelector('.panel-badge')!;
    this.panelTitleEl = this.panelEl.querySelector('.panel-title')!;
    this.panelSubEl = this.panelEl.querySelector('.panel-subtitle')!;
    this.panelScrollEl = this.panelEl.querySelector('.panel-scroll')!;
    this.panelEl.querySelector('.icon-btn')!.addEventListener('click', () => this.togglePanel(true));
    this.root.appendChild(this.panelEl);

    this.panelFabEl = document.createElement('button');
    this.panelFabEl.className = 'panel-toggle-fab hud-interactive hidden';
    this.panelFabEl.textContent = '⚙ Tajriba panelini ochish';
    this.panelFabEl.onclick = () => this.togglePanel(false);
    this.root.appendChild(this.panelFabEl);

    // Bottom Dock
    const dock = document.createElement('nav');
    dock.className = 'station-dock hud-interactive';
    for (const id of STATION_ORDER) {
      const meta = STATIONS[id];
      const btn = document.createElement('button');
      btn.className = 'dock-btn' + (id === 'overview' ? ' active' : '');
      btn.innerHTML = `<span class="dock-dot" style="background:${meta.accentColor}"></span><span>${meta.shortTitle}</span>`;
      btn.onclick = () => this.engine.focusStation(id);
      dock.appendChild(btn);
      this.dockBtns.set(id, btn);
    }
    this.root.appendChild(dock);

    // Hover Tooltip
    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'hover-tooltip';
    this.root.appendChild(this.tooltipEl);

    // Walk mode indicators
    this.walkReticleEl = document.createElement('div');
    this.walkReticleEl.className = 'walk-reticle';
    this.root.appendChild(this.walkReticleEl);

    this.walkBannerEl = document.createElement('div');
    this.walkBannerEl.className = 'walk-banner';
    this.walkBannerEl.textContent = 'Yurish rejimi: W A S D bilan yuring, sichqonchani bosib atrofga qarang';
    this.root.appendChild(this.walkBannerEl);
  }

  private makeDivider(): HTMLElement {
    const d = document.createElement('div');
    d.className = 'tool-divider';
    return d;
  }

  public hideLoader(): void {
    setTimeout(() => {
      this.loaderEl.classList.add('hidden');
    }, 350);
  }

  public togglePanel(collapsed: boolean): void {
    this.panelEl.classList.toggle('collapsed', collapsed);
    this.panelFabEl.classList.toggle('hidden', !collapsed);
  }

  public updateToolbarStates(): void {
    const lm = this.engine.getLightingMode();
    for (const [id, btn] of this.lightBtns) btn.classList.toggle('active', id === lm);

    const cm = this.engine.getCameraMode();
    for (const [id, btn] of this.camBtns) btn.classList.toggle('active', id === cm);
    this.walkBannerEl.classList.toggle('visible', cm === 'walk');
    this.walkReticleEl.classList.toggle('visible', cm === 'walk');

    this.labelsBtn.classList.toggle('active', this.engine.getLabelsVisible());
    this.vectorsBtn.classList.toggle('active', this.engine.getVectorsVisible());
    this.soundBtn.classList.toggle('active', this.engine.sound.isEnabled());
    this.soundBtn.textContent = this.engine.sound.isEnabled() ? '🔊 Ovoz' : '🔇 Ovoz';
  }

  public setTooltip(text: string | null, x: number, y: number): void {
    if (!text) {
      this.tooltipEl.classList.remove('visible');
      return;
    }
    this.tooltipEl.textContent = text;
    this.tooltipEl.style.left = `${Math.min(x, window.innerWidth - 260)}px`;
    this.tooltipEl.style.top = `${Math.min(y, window.innerHeight - 60)}px`;
    this.tooltipEl.classList.add('visible');
  }

  public syncStation(id: StationId): void {
    const meta = STATIONS[id];
    this.brandSubEl.textContent = meta.title;
    this.panelBadgeEl.textContent = meta.shortTitle;
    this.panelBadgeEl.style.color = meta.accentColor;
    this.panelTitleEl.textContent = meta.title;
    this.panelSubEl.textContent = meta.subtitle;

    for (const [stId, btn] of this.dockBtns) {
      btn.classList.toggle('active', stId === id);
    }

    this.updateToolbarStates();
    this.rebuildPanelContent(id);
  }

  private rebuildPanelContent(id: StationId): void {
    this.renderedStationId = id;
    this.telemetryNodes = [];
    this.controlNodes.clear();
    this.graphCanvas = null;
    this.panelScrollEl.innerHTML = '';

    const meta = STATIONS[id];

    // Formula box
    const fBox = document.createElement('div');
    fBox.className = 'formula-box';
    fBox.innerHTML = `
      <div class="formula-code">${meta.formula}</div>
      <div class="formula-desc">${meta.description}</div>
    `;
    this.panelScrollEl.appendChild(fBox);

    if (id === 'overview') {
      const lbl = document.createElement('div');
      lbl.className = 'section-label';
      lbl.textContent = 'Laboratoriya Stendlari (5 ta 3D Tajriba)';
      this.panelScrollEl.appendChild(lbl);

      const list = document.createElement('div');
      list.className = 'overview-stations-list';
      for (const stId of STATION_ORDER) {
        if (stId === 'overview') continue;
        const m = STATIONS[stId];
        const card = document.createElement('button');
        card.className = 'overview-station-item';
        card.innerHTML = `
          <h4><span>${m.title}</span><span style="color:${m.accentColor}">→</span></h4>
          <p>${m.subtitle}</p>
        `;
        card.onclick = () => this.engine.focusStation(stId);
        list.appendChild(card);
      }
      this.panelScrollEl.appendChild(list);

      const tip = document.createElement('div');
      tip.className = 'hint-banner';
      tip.innerHTML =
        '<b>Maslahat:</b> Sichqoncha g‘ildiragi bilan yaqinlashtiring, o‘ng tugma bilan suring yoki <b>Yurish</b> rejimida WASD bilan xona bo‘ylab yuring.';
      this.panelScrollEl.appendChild(tip);
      return;
    }

    const station = this.engine.getActiveStation();
    if (!station) return;
    const snap = station.getSnapshot();

    if (snap.hint) {
      const hint = document.createElement('div');
      hint.className = 'hint-banner';
      hint.textContent = snap.hint;
      this.panelScrollEl.appendChild(hint);
    }

    // Telemetry grid
    const tSec = document.createElement('div');
    tSec.innerHTML = `<div class="section-label">Jonli o‘lchov ko‘rsatkichlari</div>`;
    const grid = document.createElement('div');
    grid.className = 'telemetry-grid';
    for (const item of snap.telemetry) {
      const card = document.createElement('div');
      card.className = 'telemetry-card' + (item.highlight ? ' highlight' : '');
      card.innerHTML = `
        <div class="telemetry-label">${item.label}</div>
        <div class="telemetry-value-row">
          <span class="telemetry-value">${item.value}</span>
          <span class="telemetry-unit">${item.unit ?? ''}</span>
        </div>
      `;
      grid.appendChild(card);
      this.telemetryNodes.push({
        card,
        val: card.querySelector('.telemetry-value')!,
        unit: card.querySelector('.telemetry-unit')!,
      });
    }
    tSec.appendChild(grid);
    this.panelScrollEl.appendChild(tSec);

    // Controls section
    const cSec = document.createElement('div');
    cSec.innerHTML = `<div class="section-label">Asbob boshqaruvi</div>`;
    const cList = document.createElement('div');
    cList.className = 'controls-list';

    for (const ctrl of snap.controls) {
      const el = this.buildControlElement(ctrl, (val) => {
        station.handleControl(ctrl.id, val);
      });
      cList.appendChild(el);
      this.controlNodes.set(ctrl.id, el);
    }
    cSec.appendChild(cList);
    this.panelScrollEl.appendChild(cSec);

    // Optional live graph
    if (snap.graph) {
      const gBox = document.createElement('div');
      gBox.className = 'chart-box';
      const legendHtml = snap.graph.series
        .map((s) => `<span style="color:${s.color}">● ${s.label}</span>`)
        .join('');
      gBox.innerHTML = `
        <div class="chart-header">
          <span>${snap.graph.title}</span>
          <div class="chart-legend">${legendHtml}</div>
        </div>
        <canvas class="chart-canvas" width="300" height="92"></canvas>
      `;
      this.graphCanvas = gBox.querySelector('canvas');
      this.panelScrollEl.appendChild(gBox);
    }
  }

  private buildControlElement(
    ctrl: StationControl,
    onChange: (value: number | boolean | string) => void,
  ): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'control-row';

    if (ctrl.type === 'slider') {
      const numVal = Number(ctrl.value ?? 0);
      wrap.innerHTML = `
        <div class="control-top">
          <span class="control-name">${ctrl.label}</span>
          <span class="control-val">${this.formatSliderVal(numVal, ctrl.step)} ${ctrl.unit ?? ''}</span>
        </div>
        <input type="range" min="${ctrl.min}" max="${ctrl.max}" step="${ctrl.step}" value="${numVal}" />
      `;
      const input = wrap.querySelector('input')!;
      const valLabel = wrap.querySelector('.control-val')!;
      input.addEventListener('input', () => {
        const v = Number(input.value);
        valLabel.textContent = `${this.formatSliderVal(v, ctrl.step)} ${ctrl.unit ?? ''}`;
        onChange(v);
      });
    } else if (ctrl.type === 'toggle') {
      const isOn = Boolean(ctrl.value);
      const row = document.createElement('div');
      row.className = 'toggle-row';
      row.innerHTML = `
        <span>${ctrl.label}</span>
        <div class="toggle-switch ${isOn ? 'on' : ''}"><div class="toggle-knob"></div></div>
      `;
      const sw = row.querySelector('.toggle-switch')!;
      row.addEventListener('click', () => {
        const next = !sw.classList.contains('on');
        sw.classList.toggle('on', next);
        onChange(next);
      });
      wrap.appendChild(row);
    } else if (ctrl.type === 'button-group' && ctrl.options) {
      wrap.innerHTML = `<div class="control-top"><span class="control-name">${ctrl.label}</span></div>`;
      const group = document.createElement('div');
      group.className = 'select-group';
      for (const opt of ctrl.options) {
        const b = document.createElement('button');
        b.className = 'chip-btn' + (String(ctrl.value) === opt.value ? ' active' : '');
        b.dataset.value = opt.value;
        b.textContent = opt.label;
        b.addEventListener('click', () => {
          group.querySelectorAll('.chip-btn').forEach((btn) => btn.classList.remove('active'));
          b.classList.add('active');
          onChange(opt.value);
        });
        group.appendChild(b);
      }
      wrap.appendChild(group);
    } else if (ctrl.type === 'button') {
      const btn = document.createElement('button');
      btn.className = `action-btn ${ctrl.variant ?? 'primary'}`;
      btn.textContent = ctrl.label;
      btn.addEventListener('click', () => {
        onChange(true);
        // Refresh button label immediately on next frame
        setTimeout(() => this.refreshTelemetry(), 20);
      });
      wrap.appendChild(btn);
    }

    return wrap;
  }

  private formatSliderVal(v: number, step?: number): string {
    if (!step || step >= 1) return v.toFixed(0);
    if (step >= 0.1) return v.toFixed(1);
    if (step >= 0.01) return v.toFixed(2);
    return v.toFixed(3);
  }

  public refreshTelemetry(): void {
    const id = this.engine.getActiveStationId();
    if (id === 'overview' || id !== this.renderedStationId) return;
    const station = this.engine.getActiveStation();
    if (!station) return;

    const snap = station.getSnapshot();

    // Update telemetry values in-place
    snap.telemetry.forEach((item, idx) => {
      const node = this.telemetryNodes[idx];
      if (!node) return;
      node.val.textContent = item.value;
      node.unit.textContent = item.unit ?? '';
      node.card.classList.toggle('highlight', Boolean(item.highlight));
    });

    // Keep controls synced if changed via 3D direct manipulation
    for (const ctrl of snap.controls) {
      const el = this.controlNodes.get(ctrl.id);
      if (!el) continue;

      if (ctrl.type === 'slider') {
        const input = el.querySelector('input') as HTMLInputElement | null;
        const valLabel = el.querySelector('.control-val');
        if (input && document.activeElement !== input) {
          const numVal = Number(ctrl.value ?? 0);
          input.value = String(numVal);
          if (valLabel) {
            valLabel.textContent = `${this.formatSliderVal(numVal, ctrl.step)} ${ctrl.unit ?? ''}`;
          }
        }
      } else if (ctrl.type === 'toggle') {
        const sw = el.querySelector('.toggle-switch');
        sw?.classList.toggle('on', Boolean(ctrl.value));
      } else if (ctrl.type === 'button') {
        const btn = el.querySelector('button');
        if (btn) btn.textContent = ctrl.label;
      } else if (ctrl.type === 'button-group') {
        el.querySelectorAll('.chip-btn').forEach((chip) => {
          const btn = chip as HTMLButtonElement;
          btn.classList.toggle('active', btn.dataset.value === String(ctrl.value));
        });
      }
    }

    if (snap.graph && this.graphCanvas) {
      this.drawGraph(this.graphCanvas, snap);
    }
  }

  private drawGraph(canvas: HTMLCanvasElement, snap: StationSnapshot): void {
    const ctx = canvas.getContext('2d');
    if (!ctx || !snap.graph) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#040812';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += w / 6) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += h / 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    for (const s of snap.graph.series) {
      if (s.data.length < 2) continue;
      const range = s.max - s.min || 1;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      s.data.forEach((v, idx) => {
        const px = (idx / (s.data.length - 1)) * w;
        const norm = (v - s.min) / range;
        const py = h - 6 - Math.max(0, Math.min(1, norm)) * (h - 12);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
  }
}
