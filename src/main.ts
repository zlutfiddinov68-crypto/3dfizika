import './styles/main.css';
import { LabEngine } from './lab/LabEngine';
import { LabHUD } from './ui/LabHUD';

const canvasContainer = document.getElementById('canvas-container');
const hudRoot = document.getElementById('hud-root');

if (!canvasContainer || !hudRoot) {
  throw new Error('Required DOM containers not found.');
}

let hud: LabHUD;

const engine = new LabEngine(canvasContainer, {
  onStationChange: (id) => {
    hud?.syncStation(id);
  },
  onHoverChange: (tooltip, x, y) => {
    hud?.setTooltip(tooltip, x, y);
  },
});

hud = new LabHUD(hudRoot, engine);
hud.hideLoader();

let telemetryTimer = 0;
let lastTime = performance.now();

function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = (now - lastTime) / 1000;
  lastTime = now;

  engine.step();

  telemetryTimer += dt;
  if (telemetryTimer >= 0.08) {
    telemetryTimer = 0;
    hud.refreshTelemetry();
  }
}

requestAnimationFrame(animate);

