import * as THREE from 'three';
import { BENCH_TOP_Y } from '../constants';
import { createProtractorTexture, DynamicOLEDDisplay } from '../ProceduralTextures';
import { SoundEngine } from '../SoundEngine';
import { InteractiveHandle, StationSnapshot } from '../../types';
import { LabStation } from './LabStation';

type BobMaterialType = 'brass' | 'steel' | 'aluminum';

const BOB_MATERIALS: Record<BobMaterialType, { color: number; metalness: number; roughness: number; massKg: number; label: string }> = {
  brass: { color: 0xd4af37, metalness: 0.92, roughness: 0.22, massKg: 0.42, label: 'Latun' },
  steel: { color: 0xcbd5e1, metalness: 0.95, roughness: 0.16, massKg: 0.39, label: 'Po‘lat' },
  aluminum: { color: 0xe2e8f0, metalness: 0.85, roughness: 0.32, massKg: 0.14, label: 'Alyuminiy' },
};

export class PendulumStation implements LabStation {
  public readonly id = 'pendulum' as const;
  public readonly group = new THREE.Group();
  public readonly labelPosition = new THREE.Vector3(-2.65, BENCH_TOP_Y + 0.88, 0.85);

  private pivotGroup = new THREE.Group();
  private cordMesh!: THREE.Mesh;
  private bobMesh!: THREE.Mesh;
  private bobHookMesh!: THREE.Mesh;
  private bobMat!: THREE.MeshStandardMaterial;
  private photogateArm!: THREE.Group;
  private photogateLedMat!: THREE.MeshStandardMaterial;
  private oled = new DynamicOLEDDisplay('#04151f', '#38bdf8');
  private velArrow!: THREE.ArrowHelper;
  private forceArrow!: THREE.ArrowHelper;

  // Physics state
  private length = 0.65; // meters (0.30..1.00)
  private gravity = 9.81; // m/s^2
  private damping = 0.015;
  private bobType: BobMaterialType = 'brass';
  private theta = 0.42; // radians (~24 deg)
  private omega = 0; // rad/s
  private paused = false;
  private dragging = false;

  // Photogate timing
  private lastPassTime = -1;
  private halfPeriodCount = 0;
  private measuredPeriod = 0;
  private simTime = 0;
  private flashTimer = 0;
  private thetaHistory: number[] = [];
  private sampleAcc = 0;

  private readonly origin = new THREE.Vector3(-2.65, BENCH_TOP_Y, 0.85);
  private readonly pivotLocalY = 0.74;
  private readonly pivotLocalZ = 0.05;

  constructor(private sound: SoundEngine) {
    this.group.position.copy(this.origin);
    this.buildApparatus();
    this.syncGeometry();
  }

  private buildApparatus(): void {
    const castIron = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.62, metalness: 0.68 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.18, metalness: 0.94 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.9 });

    // Heavy cast-iron base with chamfered look
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.028, 0.28), castIron);
    base.position.set(0, 0.014, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    // 4 brass leveling feet
    for (const fx of [-0.15, 0.15]) {
      for (const fz of [-0.11, 0.11]) {
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.012, 12), brass);
        foot.position.set(fx, 0.006, fz);
        this.group.add(foot);
      }
    }

    // Main vertical steel column at back of base
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.78, 18), chrome);
    rod.position.set(0, 0.405, -0.09);
    rod.castShadow = true;
    this.group.add(rod);

    // Top horizontal cross-arm & brass bosshead clamp
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.044, 0.044), brass);
    clamp.position.set(0, this.pivotLocalY, -0.09);
    this.group.add(clamp);

    const thumbScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.032, 12), brass);
    thumbScrew.rotation.z = Math.PI / 2;
    thumbScrew.position.set(0.028, this.pivotLocalY, -0.09);
    this.group.add(thumbScrew);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.18, 14), chrome);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(0, this.pivotLocalY, -0.02);
    arm.castShadow = true;
    this.group.add(arm);

    // Protractor scale mounted behind pivot
    const protMat = new THREE.MeshStandardMaterial({
      map: createProtractorTexture(),
      transparent: true,
      roughness: 0.35,
      side: THREE.DoubleSide,
    });
    const protractor = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.12), protMat);
    protractor.position.set(0, this.pivotLocalY - 0.052, this.pivotLocalZ - 0.014);
    this.group.add(protractor);

    // Pivot assembly
    this.pivotGroup.position.set(0, this.pivotLocalY, this.pivotLocalZ);
    this.group.add(this.pivotGroup);

    const pivotPin = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.026, 12), brass);
    pivotPin.rotation.x = Math.PI / 2;
    this.pivotGroup.add(pivotPin);

    // Suspension cord (unit cylinder scaled dynamically)
    const cordGeo = new THREE.CylinderGeometry(0.0018, 0.0018, 1, 10);
    cordGeo.translate(0, -0.5, 0);
    this.cordMesh = new THREE.Mesh(cordGeo, new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 }));
    this.cordMesh.castShadow = true;
    this.pivotGroup.add(this.cordMesh);

    // Bob hook & sphere
    this.bobMat = new THREE.MeshStandardMaterial({
      color: BOB_MATERIALS[this.bobType].color,
      metalness: BOB_MATERIALS[this.bobType].metalness,
      roughness: BOB_MATERIALS[this.bobType].roughness,
    });

    this.bobHookMesh = new THREE.Mesh(new THREE.TorusGeometry(0.007, 0.002, 8, 16), brass);
    this.pivotGroup.add(this.bobHookMesh);

    this.bobMesh = new THREE.Mesh(new THREE.SphereGeometry(0.032, 28, 28), this.bobMat);
    this.bobMesh.castShadow = true;
    const bobGrabPad = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 12, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.bobMesh.add(bobGrabPad);
    this.pivotGroup.add(this.bobMesh);

    // Sliding U-shaped Photogate Sensor mounted to the vertical rod
    this.photogateArm = new THREE.Group();
    this.group.add(this.photogateArm);

    const gateMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.35 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.14, 10), chrome);
    stem.rotation.x = Math.PI / 2;
    stem.position.set(0, 0, -0.02);
    this.photogateArm.add(stem);

    const uBase = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.018, 0.092), gateMat);
    uBase.position.set(0, -0.035, this.pivotLocalZ);
    this.photogateArm.add(uBase);

    for (const sz of [-0.038, 0.038]) {
      const prong = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.056, 0.016), gateMat);
      prong.position.set(0, -0.004, this.pivotLocalZ + sz);
      this.photogateArm.add(prong);
    }

    this.photogateLedMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.25,
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 10), this.photogateLedMat);
    led.position.set(0.012, 0.022, this.pivotLocalZ + 0.038);
    this.photogateArm.add(led);

    // Digital Photogate Counter Unit on the bench next to the stand
    const counterGroup = new THREE.Group();
    counterGroup.position.set(-0.27, 0, 0.09);
    counterGroup.rotation.y = 0.28;

    const caseBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.088, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.4 }),
    );
    caseBody.position.y = 0.044;
    caseBody.castShadow = true;
    counterGroup.add(caseBody);

    const screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.135, 0.058),
      new THREE.MeshBasicMaterial({ map: this.oled.texture }),
    );
    screenMesh.position.set(0, 0.05, 0.061);
    counterGroup.add(screenMesh);
    this.group.add(counterGroup);

    // Braided signal wire from photogate to counter
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.015, 0.22, 0.05),
      new THREE.Vector3(-0.14, 0.09, 0.06),
      new THREE.Vector3(-0.23, 0.04, 0.05),
    ]);
    const cable = new THREE.Mesh(
      new THREE.TubeGeometry(cableCurve, 18, 0.0035, 8, false),
      new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.75 }),
    );
    this.group.add(cable);

    // Spare calibration bobs tray on front right corner of base
    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.01, 0.055),
      new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.7 }),
    );
    tray.position.set(0.12, 0.032, 0.095);
    this.group.add(tray);

    (['brass', 'steel', 'aluminum'] as BobMaterialType[]).forEach((t, idx) => {
      const sp = new THREE.Mesh(
        new THREE.SphereGeometry(0.013, 14, 14),
        new THREE.MeshStandardMaterial({
          color: BOB_MATERIALS[t].color,
          metalness: BOB_MATERIALS[t].metalness,
          roughness: BOB_MATERIALS[t].roughness,
        }),
      );
      sp.position.set(0.088 + idx * 0.032, 0.047, 0.095);
      this.group.add(sp);
    });

    // 3D Force & Velocity vector arrows
    this.velArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.14, 0x38bdf8, 0.032, 0.02);
    this.forceArrow = new THREE.ArrowHelper(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(), 0.14, 0xf59e0b, 0.032, 0.02);
    this.group.add(this.velArrow, this.forceArrow);
  }

  private getVisualLength(): number {
    return 0.25 + ((this.length - 0.3) / 0.7) * 0.32;
  }

  private syncGeometry(): void {
    const vLen = this.getVisualLength();
    this.cordMesh.scale.set(1, vLen, 1);
    this.bobHookMesh.position.set(0, -vLen + 0.03, 0);
    this.bobMesh.position.set(0, -vLen, 0);
    this.pivotGroup.rotation.z = this.theta;

    // Keep photogate aligned directly at lowest arc of bob
    this.photogateArm.position.set(0, this.pivotLocalY - vLen, 0);

    const spec = BOB_MATERIALS[this.bobType];
    this.bobMat.color.setHex(spec.color);
    this.bobMat.metalness = spec.metalness;
    this.bobMat.roughness = spec.roughness;

    const tTheo = 2 * Math.PI * Math.sqrt(this.length / this.gravity);
    this.oled.update(
      'FOTODATCHIK TAYMER',
      `T = ${(this.measuredPeriod > 0 ? this.measuredPeriod : tTheo).toFixed(3)} s`,
      `N = ${this.halfPeriodCount} | L = ${this.length.toFixed(2)}m`,
    );
  }

  public getInteractiveHandles(): InteractiveHandle[] {
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(this.origin.z + this.pivotLocalZ));
    const pivotWorld = new THREE.Vector3(
      this.origin.x,
      this.origin.y + this.pivotLocalY,
      this.origin.z + this.pivotLocalZ,
    );

    return [
      {
        mesh: this.bobMesh,
        stationId: 'pendulum',
        cursor: 'grab',
        tooltip: 'Mayatnik sharchasi — burchak berish uchun torting',
        onDragStart: () => {
          this.dragging = true;
          this.omega = 0;
        },
        onDrag: (_hitPoint, ray) => {
          const target = new THREE.Vector3();
          if (ray.intersectPlane(plane, target)) {
            const dx = target.x - pivotWorld.x;
            const dy = target.y - pivotWorld.y;
            const ang = Math.atan2(dx, -dy);
            this.theta = THREE.MathUtils.clamp(ang, -1.05, 1.05);
            this.omega = 0;
          }
        },
        onDragEnd: () => {
          this.dragging = false;
          this.sound.playClick(540);
        },
      },
    ];
  }

  public update(dt: number, _elapsed: number, showVectors: boolean): void {
    const clampedDt = Math.min(dt, 0.04);

    if (!this.paused && !this.dragging) {
      const substeps = 8;
      const h = clampedDt / substeps;
      for (let i = 0; i < substeps; i++) {
        const prevTheta = this.theta;
        this.rk4Step(h);
        this.simTime += h;

        // Detect crossing of vertical equilibrium (theta = 0)
        if ((prevTheta < 0 && this.theta >= 0) || (prevTheta > 0 && this.theta <= 0)) {
          this.flashTimer = 0.14;
          if (Math.abs(this.omega) > 0.06) {
            this.sound.playPhotogateBeep();
            this.halfPeriodCount++;
            if (this.lastPassTime >= 0 && this.halfPeriodCount % 2 === 0) {
              this.measuredPeriod = this.simTime - this.lastPassTime;
              this.lastPassTime = this.simTime;
            } else if (this.lastPassTime < 0) {
              this.lastPassTime = this.simTime;
            }
          }
        }
      }
    }

    if (this.flashTimer > 0) {
      this.flashTimer -= clampedDt;
      this.photogateLedMat.emissiveIntensity = 3.0;
    } else {
      this.photogateLedMat.emissiveIntensity = 0.25;
    }

    this.sampleAcc += clampedDt;
    if (this.sampleAcc >= 0.03) {
      this.sampleAcc = 0;
      this.thetaHistory.push((this.theta * 180) / Math.PI);
      if (this.thetaHistory.length > 90) this.thetaHistory.shift();
    }

    this.syncGeometry();
    this.updateVectors(showVectors);
  }

  private rk4Step(h: number): void {
    const gOverL = this.gravity / this.length;
    const b = this.damping;
    const accel = (th: number, om: number) => -gOverL * Math.sin(th) - b * om;

    const k1t = this.omega;
    const k1o = accel(this.theta, this.omega);

    const k2t = this.omega + 0.5 * h * k1o;
    const k2o = accel(this.theta + 0.5 * h * k1t, k2t);

    const k3t = this.omega + 0.5 * h * k2o;
    const k3o = accel(this.theta + 0.5 * h * k2t, k3t);

    const k4t = this.omega + h * k3o;
    const k4o = accel(this.theta + h * k3t, k4t);

    this.theta += (h / 6) * (k1t + 2 * k2t + 2 * k3t + k4t);
    this.omega += (h / 6) * (k1o + 2 * k2o + 2 * k3o + k4o);
  }

  private updateVectors(visible: boolean): void {
    this.velArrow.visible = visible;
    this.forceArrow.visible = visible;
    if (!visible) return;

    const vLen = this.getVisualLength();
    const bobPos = new THREE.Vector3(
      Math.sin(this.theta) * vLen,
      this.pivotLocalY - Math.cos(this.theta) * vLen,
      this.pivotLocalZ,
    );

    const tangent = new THREE.Vector3(Math.cos(this.theta), Math.sin(this.theta), 0);
    const vTangential = this.omega * this.length;
    const vScale = Math.min(0.24, Math.abs(vTangential) * 0.14);
    if (vScale > 0.015) {
      this.velArrow.position.copy(bobPos);
      this.velArrow.setDirection(tangent.clone().multiplyScalar(Math.sign(vTangential)));
      this.velArrow.setLength(vScale, 0.03, 0.018);
    } else {
      this.velArrow.visible = false;
    }

    const fTangential = -Math.sin(this.theta) * this.gravity * BOB_MATERIALS[this.bobType].massKg;
    const fScale = Math.min(0.24, Math.abs(fTangential) * 0.065);
    if (fScale > 0.015) {
      this.forceArrow.position.copy(bobPos);
      this.forceArrow.setDirection(tangent.clone().multiplyScalar(Math.sign(fTangential)));
      this.forceArrow.setLength(fScale, 0.03, 0.018);
    } else {
      this.forceArrow.visible = false;
    }
  }

  public getSnapshot(): StationSnapshot {
    const tTheo = 2 * Math.PI * Math.sqrt(this.length / this.gravity);
    const angleDeg = (this.theta * 180) / Math.PI;
    const vLin = this.omega * this.length;
    const mass = BOB_MATERIALS[this.bobType].massKg;
    const hRaise = this.length * (1 - Math.cos(this.theta));
    const energy = mass * this.gravity * hRaise + 0.5 * mass * vLin * vLin;

    return {
      hint: 'Sharchani to‘g‘ridan-to‘g‘ri 3D da tortib kerakli burchakdan qo‘yib yuborishingiz mumkin.',
      telemetry: [
        { label: 'Nazariy davr (T)', value: tTheo.toFixed(3), unit: 's', highlight: true },
        {
          label: 'O‘lchangan davr',
          value: this.measuredPeriod > 0 ? this.measuredPeriod.toFixed(3) : '—',
          unit: this.measuredPeriod > 0 ? 's' : '',
          highlight: true,
        },
        { label: 'Og‘ish burchagi (θ)', value: angleDeg.toFixed(1), unit: '°' },
        { label: 'Chiziqli tezlik (v)', value: Math.abs(vLin).toFixed(2), unit: 'm/s' },
        { label: 'To‘liq energiya (E)', value: energy.toFixed(3), unit: 'J' },
        { label: 'O‘tishlar soni', value: `${this.halfPeriodCount}`, unit: 'marta' },
      ],
      controls: [
        {
          id: 'length',
          type: 'slider',
          label: 'Ip uzunligi (L)',
          value: this.length,
          min: 0.3,
          max: 1.0,
          step: 0.01,
          unit: 'm',
        },
        {
          id: 'gravity',
          type: 'button-group',
          label: 'Gravitatsiya muhiti (g)',
          value: String(this.gravity),
          options: [
            { value: '9.81', label: 'Yer 9.81' },
            { value: '1.62', label: 'Oy 1.62' },
            { value: '3.72', label: 'Mars 3.72' },
            { value: '24.79', label: 'Yupiter 24.8' },
          ],
        },
        {
          id: 'bobType',
          type: 'button-group',
          label: 'Sharcha materiali',
          value: this.bobType,
          options: [
            { value: 'brass', label: 'Latun (420g)' },
            { value: 'steel', label: 'Po‘lat (390g)' },
            { value: 'aluminum', label: 'Alyuminiy (140g)' },
          ],
        },
        {
          id: 'damping',
          type: 'slider',
          label: 'Havo qarshiligi (so‘nish)',
          value: this.damping,
          min: 0,
          max: 0.25,
          step: 0.005,
          unit: '',
        },
        {
          id: 'togglePause',
          type: 'button',
          label: this.paused ? '▶ Davom ettirish' : '⏸ To‘xtatib turish',
          variant: 'secondary',
        },
        {
          id: 'release',
          type: 'button',
          label: '↺ 30° burchakdan qayta boshlash',
          variant: 'primary',
        },
      ],
      graph: {
        title: 'Burchak tebranishi θ(t)',
        series: [
          {
            label: 'θ (°)',
            color: '#f59e0b',
            data: this.thetaHistory,
            min: -60,
            max: 60,
            unit: '°',
          },
        ],
      },
    };
  }

  public handleControl(id: string, value: number | boolean | string): void {
    if (id === 'length') {
      this.length = Number(value);
      this.measuredPeriod = 0;
      this.halfPeriodCount = 0;
      this.lastPassTime = -1;
    } else if (id === 'gravity') {
      this.gravity = Number(value);
      this.measuredPeriod = 0;
      this.halfPeriodCount = 0;
      this.lastPassTime = -1;
      this.sound.playClick(640);
    } else if (id === 'bobType') {
      this.bobType = value as BobMaterialType;
      this.sound.playDropMetal();
    } else if (id === 'damping') {
      this.damping = Number(value);
    } else if (id === 'togglePause') {
      this.paused = !this.paused;
      this.sound.playSwitch(!this.paused);
    } else if (id === 'release') {
      this.theta = (30 * Math.PI) / 180;
      this.omega = 0;
      this.paused = false;
      this.measuredPeriod = 0;
      this.halfPeriodCount = 0;
      this.lastPassTime = -1;
      this.sound.playClick(760);
    }
  }
}

