import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { ROOM_DEPTH, ROOM_HEIGHT, ROOM_WIDTH, STATIONS } from './constants';
import { LabEnvironment } from './LabEnvironment';
import { SoundEngine } from './SoundEngine';
import { CircuitsStation } from './stations/CircuitsStation';
import { LabStation } from './stations/LabStation';
import { OpticsStation } from './stations/OpticsStation';
import { PendulumStation } from './stations/PendulumStation';
import { SpringStation } from './stations/SpringStation';
import { ThermodynamicsStation } from './stations/ThermodynamicsStation';
import { CameraMode, InteractiveHandle, LightingMode, StationId } from '../types';

export class LabEngine {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly labelRenderer: CSS2DRenderer;
  public readonly controls: OrbitControls;
  public readonly environment: LabEnvironment;
  public readonly sound = new SoundEngine();

  private readonly stations = new Map<StationId, LabStation>();
  private readonly handles: InteractiveHandle[] = [];
  private readonly handleMeshes: THREE.Object3D[] = [];
  private readonly labelObjects: CSS2DObject[] = [];

  private activeStation: StationId = 'overview';
  private cameraMode: CameraMode = 'orbit';
  private lightingMode: LightingMode = 'daylight';
  private showLabels = true;
  private showVectors = true;

  // Smooth camera transition
  private tweening = false;
  private tweenStartPos = new THREE.Vector3();
  private tweenEndPos = new THREE.Vector3();
  private tweenStartTarget = new THREE.Vector3();
  private tweenEndTarget = new THREE.Vector3();
  private tweenProgress = 0;

  // Raycast & drag state
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private activeDrag: { handle: InteractiveHandle; moved: boolean } | null = null;
  private hoveredHandle: InteractiveHandle | null = null;

  // Walk mode keys & look state
  private keys = new Set<string>();
  private walkLooking = false;
  private walkYaw = 0;
  private walkPitch = -0.08;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private clock = new THREE.Clock();
  private onStationChange?: (id: StationId) => void;
  private onHoverChange?: (tooltip: string | null, x: number, y: number) => void;

  constructor(
    private container: HTMLElement,
    callbacks: {
      onStationChange?: (id: StationId) => void;
      onHoverChange?: (tooltip: string | null, x: number, y: number) => void;
    },
  ) {
    this.onStationChange = callbacks.onStationChange;
    this.onHoverChange = callbacks.onHoverChange;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.08, 40);
    this.camera.position.set(...STATIONS.overview.cameraPosition);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    // Environment reflection map for metals & glass
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environmentIntensity = 0.65;
    roomEnv.dispose();
    pmrem.dispose();

    // 3D floating label renderer
    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.setSize(w, h);
    this.labelRenderer.domElement.style.position = 'absolute';
    this.labelRenderer.domElement.style.top = '0';
    this.labelRenderer.domElement.style.left = '0';
    this.labelRenderer.domElement.style.pointerEvents = 'none';
    container.appendChild(this.labelRenderer.domElement);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...STATIONS.overview.cameraTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 0.52;
    this.controls.maxDistance = 6.5;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.update();

    // Build Architectural Room & Furniture
    this.environment = new LabEnvironment(this.scene);
    this.environment.lighting.setMode(this.lightingMode, this.scene);

    // Build 5 Interactive Physics Stations
    const stationList: LabStation[] = [
      new PendulumStation(this.sound),
      new SpringStation(this.sound),
      new OpticsStation(this.sound),
      new CircuitsStation(this.sound),
      new ThermodynamicsStation(this.sound),
    ];

    for (const st of stationList) {
      this.stations.set(st.id, st);
      this.scene.add(st.group);

      const stHandles = st.getInteractiveHandles();
      for (const hdl of stHandles) {
        this.handles.push(hdl);
        this.handleMeshes.push(hdl.mesh);
      }

      // Floating 3D CSS2D station badge
      const meta = STATIONS[st.id];
      const badge = document.createElement('button');
      badge.className = 'lab-3d-badge';
      badge.innerHTML = `<span class="badge-dot" style="background:${meta.accentColor}"></span>${meta.shortTitle}`;
      badge.addEventListener('click', (e) => {
        e.stopPropagation();
        this.focusStation(st.id);
      });
      const cssObj = new CSS2DObject(badge);
      cssObj.position.copy(st.labelPosition);
      this.scene.add(cssObj);
      this.labelObjects.push(cssObj);
    }

    this.bindEvents();
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    // Cancel camera tween if user grabs orbit controls manually
    this.controls.addEventListener('start', () => {
      this.tweening = false;
    });
  }

  private updatePointer(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private findHandleForObject(obj: THREE.Object3D): InteractiveHandle | null {
    let curr: THREE.Object3D | null = obj;
    while (curr) {
      const found = this.handles.find((h) => h.mesh === curr);
      if (found) return found;
      curr = curr.parent;
    }
    return null;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects(this.handleMeshes, true);
    if (hits.length > 0) {
      const handle = this.findHandleForObject(hits[0].object);
      if (handle) {
        this.activeDrag = { handle, moved: false };
        this.controls.enabled = false;
        this.tweening = false;
        this.renderer.domElement.style.cursor = handle.cursor === 'grab' ? 'grabbing' : 'pointer';
        handle.onDragStart?.(hits[0].point);
        return;
      }
    }

    if (this.cameraMode === 'walk') {
      this.walkLooking = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);

    if (this.activeDrag) {
      this.activeDrag.moved = true;
      const hits = this.raycaster.intersectObjects([this.activeDrag.handle.mesh], true);
      const pt = hits.length > 0 ? hits[0].point : new THREE.Vector3();
      this.activeDrag.handle.onDrag?.(pt, this.raycaster.ray);
      this.onHoverChange?.(this.activeDrag.handle.tooltip, e.clientX, e.clientY);
      return;
    }

    if (this.cameraMode === 'walk' && this.walkLooking) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.walkYaw -= dx * 0.004;
      this.walkPitch = THREE.MathUtils.clamp(this.walkPitch - dy * 0.004, -1.1, 1.1);
      return;
    }

    const hits = this.raycaster.intersectObjects(this.handleMeshes, true);
    if (hits.length > 0) {
      const handle = this.findHandleForObject(hits[0].object);
      if (handle) {
        this.hoveredHandle = handle;
        this.renderer.domElement.style.cursor = handle.cursor;
        this.onHoverChange?.(handle.tooltip, e.clientX, e.clientY);
        return;
      }
    }

    if (this.hoveredHandle) {
      this.hoveredHandle = null;
      this.renderer.domElement.style.cursor = 'default';
      this.onHoverChange?.(null, e.clientX, e.clientY);
    }
  };

  private handlePointerUp = (): void => {
    if (this.activeDrag) {
      const { handle, moved } = this.activeDrag;
      handle.onDragEnd?.();
      if (!moved || handle.onClick) {
        handle.onClick?.();
      }
      // Automatically select station if user interacted with it from overview
      if (this.activeStation !== handle.stationId) {
        this.activeStation = handle.stationId;
        this.onStationChange?.(handle.stationId);
      }
      this.activeDrag = null;
      this.controls.enabled = this.cameraMode === 'orbit';
      this.renderer.domElement.style.cursor = 'default';
    }
    this.walkLooking = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.labelRenderer.setSize(w, h);
  };

  public focusStation(id: StationId): void {
    const meta = STATIONS[id];
    this.activeStation = id;
    if (this.cameraMode === 'walk') {
      this.setCameraMode('orbit');
    }

    this.tweenStartPos.copy(this.camera.position);
    this.tweenEndPos.set(...meta.cameraPosition);
    this.tweenStartTarget.copy(this.controls.target);
    this.tweenEndTarget.set(...meta.cameraTarget);
    this.tweenProgress = 0;
    this.tweening = true;

    this.sound.playClick(600);
    this.onStationChange?.(id);
  }

  public getActiveStationId(): StationId {
    return this.activeStation;
  }

  public getActiveStation(): LabStation | undefined {
    return this.stations.get(this.activeStation);
  }

  public setLightingMode(mode: LightingMode): void {
    this.lightingMode = mode;
    this.environment.lighting.setMode(mode, this.scene);
    this.sound.playSwitch(mode !== 'darkroom');
  }

  public getLightingMode(): LightingMode {
    return this.lightingMode;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    if (mode === 'walk') {
      this.tweening = false;
      this.controls.enabled = false;
      this.camera.position.y = 1.62;
      const forward = new THREE.Vector3();
      this.camera.getWorldDirection(forward);
      this.walkYaw = Math.atan2(-forward.x, -forward.z);
      this.walkPitch = THREE.MathUtils.clamp(Math.asin(forward.y), -0.9, 0.9);
    } else {
      this.controls.enabled = true;
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      this.controls.target.copy(this.camera.position).addScaledVector(dir, 1.5);
      this.controls.update();
    }
    this.sound.playClick(540);
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public setLabelsVisible(visible: boolean): void {
    this.showLabels = visible;
    for (const lbl of this.labelObjects) {
      lbl.visible = visible;
    }
  }

  public getLabelsVisible(): boolean {
    return this.showLabels;
  }

  public setVectorsVisible(visible: boolean): void {
    this.showVectors = visible;
  }

  public getVectorsVisible(): boolean {
    return this.showVectors;
  }

  public step(): void {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // Update room clock
    this.environment.update();

    // Update all 5 physics stations continuously in real time
    for (const st of this.stations.values()) {
      st.update(dt, elapsed, this.showVectors);
    }

    // Update camera transition or walk controls
    if (this.tweening) {
      this.tweenProgress = Math.min(1, this.tweenProgress + dt * 1.45);
      const ease = 1 - Math.pow(1 - this.tweenProgress, 3);
      this.camera.position.lerpVectors(this.tweenStartPos, this.tweenEndPos, ease);
      this.controls.target.lerpVectors(this.tweenStartTarget, this.tweenEndTarget, ease);
      if (this.tweenProgress >= 1) {
        this.tweening = false;
      }
      this.controls.update();
    } else if (this.cameraMode === 'walk') {
      this.updateWalkMode(dt);
    } else {
      this.controls.update();
      this.clampCameraInsideRoom();
    }

    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
  }

  private updateWalkMode(dt: number): void {
    const euler = new THREE.Euler(this.walkPitch, this.walkYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);

    const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.walkYaw);
    const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.walkYaw);
    const move = new THREE.Vector3();

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right);

    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(2.4 * dt);
      this.camera.position.add(move);
      this.clampCameraInsideRoom();
    }
    this.camera.position.y = 1.62;
  }

  private clampCameraInsideRoom(): void {
    const margin = 0.42;
    this.camera.position.x = THREE.MathUtils.clamp(
      this.camera.position.x,
      -ROOM_WIDTH / 2 + margin,
      ROOM_WIDTH / 2 - margin,
    );
    this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 0.45, ROOM_HEIGHT - 0.35);
    this.camera.position.z = THREE.MathUtils.clamp(
      this.camera.position.z,
      -ROOM_DEPTH / 2 + margin,
      ROOM_DEPTH / 2 - margin,
    );
  }

  public dispose(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.dispose();
  }
}

