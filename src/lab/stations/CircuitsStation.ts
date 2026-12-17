import * as THREE from 'three';
import { BENCH_TOP_Y } from '../constants';
import {
  createAnalogDialTexture,
  DynamicOLEDDisplay,
  DynamicOscilloscopeScreen,
} from '../ProceduralTextures';
import { SoundEngine } from '../SoundEngine';
import { InteractiveHandle, StationSnapshot } from '../../types';
import { LabStation } from './LabStation';

export class CircuitsStation implements LabStation {
  public readonly id = 'circuits' as const;
  public readonly group = new THREE.Group();
  public readonly labelPosition = new THREE.Vector3(2.15, BENCH_TOP_Y + 0.68, 0.85);

  private psuOled = new DynamicOLEDDisplay('#06111e', '#f59e0b');
  private scopeScreen = new DynamicOscilloscopeScreen();
  private voltageKnob!: THREE.Mesh;
  private knifeBladePivot = new THREE.Group();
  private knifeHitbox!: THREE.Mesh;
  private rheostatWiper = new THREE.Group();
  private filamentMat!: THREE.MeshStandardMaterial;
  private bulbLight!: THREE.PointLight;
  private voltNeedle!: THREE.Mesh;
  private ampNeedle!: THREE.Mesh;
  private galvNeedle!: THREE.Mesh;
  private magnetGroup = new THREE.Group();
  private posLedMat!: THREE.MeshStandardMaterial;
  private negLedMat!: THREE.MeshStandardMaterial;
  private electronDots: { mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; offset: number }[] = [];
  private electronGroup = new THREE.Group();

  // Circuit state
  private switchClosed = true;
  private acMode = false;
  private voltageSetting = 12.0; // Volts (0..24)
  private rheostatOhms = 14.0; // Ohms (4..50)
  private readonly bulbOhms = 6.0;

  // Faraday Induction state
  private magnetX = 0.78; // 0.40..0.90 local X (coil centered at 0.54)
  private prevMagnetX = 0.78;
  private magnetDragging = false;
  private autoOscillateMagnet = true;
  private inducedEmf = 0;

  // Smoothed physical needle angles & scope buffers
  private voltReading = 0;
  private ampReading = 0;
  private galvReading = 0;
  private waveCh1: number[] = new Array(80).fill(0);
  private waveCh2: number[] = new Array(80).fill(0);
  private scopeSampleAcc = 0;

  private readonly origin = new THREE.Vector3(2.15, BENCH_TOP_Y, 0.85);
  private readonly riserY = 0.234;
  private readonly coilCenterX = 0.54;

  constructor(private sound: SoundEngine) {
    this.group.position.copy(this.origin);
    this.buildApparatus();
  }

  private buildApparatus(): void {
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.6 });
    const brushedAl = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.85 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.9 });
    const copper = new THREE.MeshStandardMaterial({ color: 0xb87333, roughness: 0.26, metalness: 0.88 });
    const bakelite = new THREE.MeshStandardMaterial({ color: 0x231712, roughness: 0.42, metalness: 0.1 });

    // 1. Cathode-Ray Oscilloscope on riser shelf (left)
    const scopeGroup = new THREE.Group();
    scopeGroup.position.set(-0.42, this.riserY, -0.27);
    this.group.add(scopeGroup);

    const scopeChassis = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.22, 0.25),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.45 }),
    );
    scopeChassis.position.y = 0.11;
    scopeChassis.castShadow = true;
    scopeGroup.add(scopeChassis);

    const scopeFace = new THREE.Mesh(new THREE.BoxGeometry(0.345, 0.205, 0.01), darkMetal);
    scopeFace.position.set(0, 0.11, 0.126);
    scopeGroup.add(scopeFace);

    const crtMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.185, 0.145),
      new THREE.MeshBasicMaterial({ map: this.scopeScreen.texture }),
    );
    crtMesh.position.set(-0.06, 0.115, 0.133);
    scopeGroup.add(crtMesh);

    // Rotary knobs on right side of oscilloscope
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 2; c++) {
        const k = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.016, 14), brushedAl);
        k.rotation.x = Math.PI / 2;
        k.position.set(0.078 + c * 0.048, 0.165 - r * 0.048, 0.136);
        scopeGroup.add(k);
      }
    }

    // 2. Benchtop DC/AC Power Supply on riser shelf (right)
    const psuGroup = new THREE.Group();
    psuGroup.position.set(0.16, this.riserY, -0.27);
    this.group.add(psuGroup);

    const psuBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.175, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.55 }),
    );
    psuBody.position.y = 0.0875;
    psuBody.castShadow = true;
    psuGroup.add(psuBody);

    const psuScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 0.068),
      new THREE.MeshBasicMaterial({ map: this.psuOled.texture }),
    );
    psuScreen.position.set(-0.045, 0.115, 0.112);
    psuGroup.add(psuScreen);

    this.voltageKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.022, 20), brushedAl);
    this.voltageKnob.rotation.x = Math.PI / 2;
    this.voltageKnob.position.set(0.085, 0.11, 0.12);
    psuGroup.add(this.voltageKnob);

    const knobMarker = new THREE.Mesh(
      new THREE.BoxGeometry(0.004, 0.016, 0.006),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    );
    knobMarker.position.set(0, 0.01, 0.012);
    this.voltageKnob.add(knobMarker);

    // Banana posts (+ red, - black)
    const redPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.024, 12),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }),
    );
    redPost.rotation.x = Math.PI / 2;
    redPost.position.set(0.055, 0.04, 0.12);
    psuGroup.add(redPost);

    const blackPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.024, 12),
      new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.5 }),
    );
    blackPost.rotation.x = Math.PI / 2;
    blackPost.position.set(0.105, 0.04, 0.12);
    psuGroup.add(blackPost);

    // 3. Analog Meters (Voltmeter, Ammeter, Galvanometer)
    this.voltNeedle = this.createAnalogMeter(-0.54, 0.02, 'VOLTMETR', 'V', 0, 24, 6, false, bakelite);
    this.ampNeedle = this.createAnalogMeter(-0.18, 0.02, 'AMPERMETR', 'A', 0, 2.5, 5, false, bakelite);
    this.galvNeedle = this.createAnalogMeter(this.coilCenterX, 0.02, 'GALVANOMETR', 'mV', -30, 30, 6, true, bakelite);

    // 4. Brass Knife Switch (left front)
    const swGroup = new THREE.Group();
    swGroup.position.set(-0.54, 0, 0.27);
    this.group.add(swGroup);

    const swBase = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.085), bakelite);
    swBase.position.y = 0.01;
    swBase.castShadow = true;
    swGroup.add(swBase);

    const hingePost = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.028, 0.022), brass);
    hingePost.position.set(-0.052, 0.032, 0);
    swGroup.add(hingePost);

    const catchJaw = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.028, 0.022), brass);
    catchJaw.position.set(0.052, 0.032, 0);
    swGroup.add(catchJaw);

    this.knifeBladePivot.position.set(-0.052, 0.038, 0);
    swGroup.add(this.knifeBladePivot);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.01, 0.006), copper);
    blade.position.set(0.056, 0, 0);
    this.knifeBladePivot.add(blade);

    const swHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.009, 0.038, 12),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }),
    );
    swHandle.rotation.z = -Math.PI / 2;
    swHandle.position.set(0.125, 0.004, 0);
    this.knifeBladePivot.add(swHandle);

    this.knifeHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.11, 0.11),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.knifeHitbox.position.y = 0.05;
    swGroup.add(this.knifeHitbox);

    // 5. Slide-Wire Rheostat (center front)
    const rheoGroup = new THREE.Group();
    rheoGroup.position.set(-0.14, 0, 0.27);
    this.group.add(rheoGroup);

    for (const sx of [-0.125, 0.125]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.078, 0.072), darkMetal);
      leg.position.set(sx, 0.039, 0);
      leg.castShadow = true;
      rheoGroup.add(leg);
    }

    const coilTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.22, 20),
      new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.38, metalness: 0.65 }),
    );
    coilTube.rotation.z = Math.PI / 2;
    coilTube.position.y = 0.052;
    coilTube.castShadow = true;
    rheoGroup.add(coilTube);

    const slideRail = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.008, 0.008), brushedAl);
    slideRail.position.y = 0.092;
    rheoGroup.add(slideRail);

    this.rheostatWiper.position.set(0, 0.092, 0);
    rheoGroup.add(this.rheostatWiper);

    const wiperKnob = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.028, 0.038), bakelite);
    wiperKnob.position.y = 0.012;
    this.rheostatWiper.add(wiperKnob);

    const wiperContact = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.03, 0.016), brass);
    wiperContact.position.y = -0.018;
    this.rheostatWiper.add(wiperContact);

    // 6. Incandescent Glass Lamp Bulb in Brass Socket
    const lampGroup = new THREE.Group();
    lampGroup.position.set(0.2, 0, 0.27);
    this.group.add(lampGroup);

    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.02, 24), bakelite);
    lampBase.position.y = 0.01;
    lampBase.castShadow = true;
    lampGroup.add(lampBase);

    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.036, 20), brass);
    socket.position.y = 0.036;
    lampGroup.add(socket);

    const bulbGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.034, 24, 24),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.32,
        roughness: 0.06,
        transmission: 0.78,
      }),
    );
    bulbGlass.position.y = 0.078;
    lampGroup.add(bulbGlass);

    this.filamentMat = new THREE.MeshStandardMaterial({
      color: 0x451a03,
      emissive: 0xffaa33,
      emissiveIntensity: 0,
      roughness: 0.3,
    });
    const filament = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0022, 8, 18, Math.PI * 1.4), this.filamentMat);
    filament.position.y = 0.076;
    lampGroup.add(filament);

    this.bulbLight = new THREE.PointLight(0xffb74d, 0, 1.4, 2);
    this.bulbLight.position.set(0, 0.09, 0);
    lampGroup.add(this.bulbLight);

    // 7. Faraday Copper Solenoid Coil + Sliding N-S Magnet
    const coilStand = new THREE.Group();
    coilStand.position.set(this.coilCenterX, 0, 0.25);
    this.group.add(coilStand);

    const coilBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.13), bakelite);
    coilBase.position.y = 0.01;
    coilBase.castShadow = true;
    coilStand.add(coilBase);

    // Acrylic hollow core tube
    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.15, 24, 1, true),
      new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.38, roughness: 0.1, side: THREE.DoubleSide }),
    );
    bore.rotation.z = Math.PI / 2;
    bore.position.y = 0.068;
    coilStand.add(bore);

    // Helical Copper Solenoid Windings via TubeGeometry
    const coilPts: THREE.Vector3[] = [];
    const turns = 20;
    const totalPts = 220;
    for (let i = 0; i <= totalPts; i++) {
      const t = i / totalPts;
      const a = t * turns * Math.PI * 2;
      coilPts.push(new THREE.Vector3((t - 0.5) * 0.135, 0.068 + Math.cos(a) * 0.035, Math.sin(a) * 0.035));
    }
    const coilMesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 220, 0.0028, 6, false),
      copper,
    );
    coilMesh.castShadow = true;
    coilStand.add(coilMesh);

    // Bidirectional Induction LEDs on coil base
    this.posLedMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.1 });
    this.negLedMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.1 });
    const ledP = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 10), this.posLedMat);
    ledP.position.set(-0.08, 0.025, 0.045);
    const ledN = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 10), this.negLedMat);
    ledN.position.set(0.08, 0.025, 0.045);
    coilStand.add(ledP, ledN);

    // Guide rail extending rightward for the bar magnet
    const magTrack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.008, 0.04), darkMetal);
    magTrack.position.set(this.coilCenterX + 0.14, 0.022, 0.25);
    this.group.add(magTrack);

    // N-S Bar Magnet
    this.magnetGroup.position.set(this.magnetX, 0.068, 0.25);
    this.group.add(this.magnetGroup);

    const nPole = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, 0.028, 0.028),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38, metalness: 0.2 }),
    );
    nPole.position.x = -0.0325;
    nPole.castShadow = true;

    const sPole = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, 0.028, 0.028),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.38, metalness: 0.2 }),
    );
    sPole.position.x = 0.0325;
    sPole.castShadow = true;

    const magHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.042, 12), brass);
    magHandle.position.set(0.045, 0.026, 0);
    this.magnetGroup.add(nPole, sPole, magHandle);

    // 8. Connecting 3D Banana Wires + animated electron dots
    const wireSpecs: { pts: THREE.Vector3[]; color: number; isCircuitLoop: boolean }[] = [
      {
        color: 0xdc2626,
        isCircuitLoop: true,
        pts: [
          new THREE.Vector3(0.215, this.riserY + 0.04, -0.15),
          new THREE.Vector3(0.02, 0.12, 0.12),
          new THREE.Vector3(-0.59, 0.025, 0.27),
        ],
      },
      {
        color: 0xdc2626,
        isCircuitLoop: true,
        pts: [
          new THREE.Vector3(-0.48, 0.025, 0.27),
          new THREE.Vector3(-0.37, 0.02, 0.28),
          new THREE.Vector3(-0.26, 0.04, 0.27),
        ],
      },
      {
        color: 0xf59e0b,
        isCircuitLoop: true,
        pts: [
          new THREE.Vector3(-0.02, 0.04, 0.27),
          new THREE.Vector3(0.07, 0.015, 0.27),
          new THREE.Vector3(0.16, 0.02, 0.27),
        ],
      },
      {
        color: 0x111827,
        isCircuitLoop: true,
        pts: [
          new THREE.Vector3(0.24, 0.02, 0.27),
          new THREE.Vector3(0.32, 0.04, 0.05),
          new THREE.Vector3(0.265, this.riserY + 0.04, -0.15),
        ],
      },
      // Solenoid to Galvanometer wires
      {
        color: 0x0284c7,
        isCircuitLoop: false,
        pts: [
          new THREE.Vector3(this.coilCenterX - 0.07, 0.02, 0.21),
          new THREE.Vector3(this.coilCenterX - 0.05, 0.012, 0.12),
          new THREE.Vector3(this.coilCenterX - 0.03, 0.025, 0.06),
        ],
      },
      {
        color: 0x0284c7,
        isCircuitLoop: false,
        pts: [
          new THREE.Vector3(this.coilCenterX + 0.07, 0.02, 0.21),
          new THREE.Vector3(this.coilCenterX + 0.05, 0.012, 0.12),
          new THREE.Vector3(this.coilCenterX + 0.03, 0.025, 0.06),
        ],
      },
    ];

    this.group.add(this.electronGroup);
    const dotGeo = new THREE.SphereGeometry(0.0055, 8, 8);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    for (const w of wireSpecs) {
      const curve = new THREE.CatmullRomCurve3(w.pts);
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.0038, 8, false),
        new THREE.MeshStandardMaterial({ color: w.color, roughness: 0.55 }),
      );
      mesh.castShadow = true;
      this.group.add(mesh);

      if (w.isCircuitLoop) {
        for (let k = 0; k < 4; k++) {
          const dot = new THREE.Mesh(dotGeo, dotMat);
          this.electronGroup.add(dot);
          this.electronDots.push({ mesh: dot, curve, offset: k / 4 });
        }
      }
    }
  }

  private createAnalogMeter(
    x: number,
    z: number,
    title: string,
    unit: string,
    minVal: number,
    maxVal: number,
    majorTicks: number,
    centerZero: boolean,
    caseMat: THREE.Material,
  ): THREE.Mesh {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.x = -0.35; // Sloped back slightly toward viewer

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.145, 0.095), caseMat);
    box.position.y = 0.072;
    box.castShadow = true;
    g.add(box);

    const dialPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.132, 0.092),
      new THREE.MeshStandardMaterial({
        map: createAnalogDialTexture(title, unit, minVal, maxVal, majorTicks, centerZero),
        roughness: 0.4,
      }),
    );
    dialPlane.position.set(0, 0.088, 0.049);
    g.add(dialPlane);

    // Physical rotating 3D needle
    const needleGeo = new THREE.BoxGeometry(0.003, 0.056, 0.003);
    needleGeo.translate(0, 0.025, 0);
    const needle = new THREE.Mesh(needleGeo, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    needle.position.set(0, 0.054, 0.052);
    g.add(needle);

    const pivotCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, 0.006, 14),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 }),
    );
    pivotCap.rotation.x = Math.PI / 2;
    pivotCap.position.set(0, 0.054, 0.053);
    g.add(pivotCap);

    // Clear glass face cover
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.138, 0.098),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, roughness: 0.05 }),
    );
    glass.position.set(0, 0.088, 0.056);
    g.add(glass);

    this.group.add(g);
    return needle;
  }

  private setNeedleAngle(needle: THREE.Mesh, tNorm: number): void {
    // Map normalized [0..1] across [-56 deg .. +56 deg]
    const clamped = THREE.MathUtils.clamp(tNorm, 0, 1);
    const angle = (0.5 - clamped) * 1.95;
    needle.rotation.z = angle;
  }

  public getInteractiveHandles(): InteractiveHandle[] {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(this.origin.y + 0.05));

    return [
      {
        mesh: this.knifeHitbox,
        stationId: 'circuits',
        cursor: 'pointer',
        tooltip: 'Rubilnik — zanjirni ulash / uzish',
        onClick: () => {
          this.switchClosed = !this.switchClosed;
          this.sound.playSwitch(this.switchClosed);
        },
      },
      {
        mesh: this.rheostatWiper,
        stationId: 'circuits',
        cursor: 'grab',
        tooltip: 'Reostat sirg‘anchig‘i — qarshilikni o‘zgartirish uchun suring',
        onDrag: (_hit, ray) => {
          const target = new THREE.Vector3();
          if (ray.intersectPlane(plane, target)) {
            const localX = target.x - (this.origin.x - 0.14);
            const t = THREE.MathUtils.clamp((localX + 0.1) / 0.2, 0, 1);
            this.rheostatOhms = 4 + t * 46;
          }
        },
      },
      {
        mesh: this.magnetGroup,
        stationId: 'circuits',
        cursor: 'grab',
        tooltip: 'Doimiy magnit — g‘altak ichidan tortib o‘tkazing!',
        onDragStart: () => {
          this.magnetDragging = true;
          this.autoOscillateMagnet = false;
        },
        onDrag: (_hit, ray) => {
          const target = new THREE.Vector3();
          if (ray.intersectPlane(plane, target)) {
            this.magnetX = THREE.MathUtils.clamp(target.x - this.origin.x, 0.4, 0.9);
          }
        },
        onDragEnd: () => {
          this.magnetDragging = false;
        },
      },
    ];
  }

  public update(dt: number, elapsed: number, showVectors: boolean): void {
    const clampedDt = Math.max(0.001, Math.min(dt, 0.04));

    // Animate knife switch blade
    const targetBladeAngle = this.switchClosed ? 0 : 0.95;
    this.knifeBladePivot.rotation.z = THREE.MathUtils.lerp(this.knifeBladePivot.rotation.z, targetBladeAngle, 0.25);

    // Update rheostat wiper visual position
    const rheoNorm = (this.rheostatOhms - 4) / 46;
    this.rheostatWiper.position.x = -0.1 + rheoNorm * 0.2;

    // Update PSU knob rotation
    this.voltageKnob.rotation.z = -(this.voltageSetting / 24) * 4.4 + 2.2;

    // Compute Instantaneous Circuit Voltage & Current
    const instVoltage = this.acMode ? this.voltageSetting * Math.sin(elapsed * Math.PI * 3.0) : this.voltageSetting;
    const totalR = this.rheostatOhms + this.bulbOhms;
    const instCurrent = this.switchClosed ? instVoltage / totalR : 0;
    const instBulbPower = instCurrent * instCurrent * this.bulbOhms;

    // Lamp glow proportional to instantaneous power
    const glowFactor = THREE.MathUtils.clamp(instBulbPower / 18, 0, 1.4);
    this.filamentMat.emissiveIntensity = glowFactor * 3.8;
    this.bulbLight.intensity = glowFactor * 1.4;

    // Auto-oscillate magnet if enabled and not dragging
    if (this.autoOscillateMagnet && !this.magnetDragging) {
      this.magnetX = 0.65 + Math.sin(elapsed * 2.6) * 0.2;
    }
    this.magnetGroup.position.x = this.magnetX;

    // Faraday's Law: EMF = -N * dPhi/dt where Phi(x) = Phi_0 * exp(-(x - x_coil)^2 / (2*sigma^2))
    const vx = (this.magnetX - this.prevMagnetX) / clampedDt;
    this.prevMagnetX = this.magnetX;
    const dx = this.magnetX - this.coilCenterX;
    const sigma = 0.085;
    const dPhiDx = -(dx / (sigma * sigma)) * Math.exp(-(dx * dx) / (2 * sigma * sigma));
    const rawEmfMv = -4.2 * dPhiDx * vx; // millivolts scale (-30..+30 mV)
    this.inducedEmf = THREE.MathUtils.lerp(this.inducedEmf, THREE.MathUtils.clamp(rawEmfMv, -30, 30), 0.35);

    // Smooth meter needles
    const targetVolt = this.switchClosed ? Math.abs(instVoltage) : this.voltageSetting;
    this.voltReading = THREE.MathUtils.lerp(this.voltReading, targetVolt, 0.22);
    this.ampReading = THREE.MathUtils.lerp(this.ampReading, Math.abs(instCurrent), 0.22);
    this.galvReading = THREE.MathUtils.lerp(this.galvReading, this.inducedEmf, 0.3);

    this.setNeedleAngle(this.voltNeedle, this.voltReading / 24);
    this.setNeedleAngle(this.ampNeedle, this.ampReading / 2.5);
    this.setNeedleAngle(this.galvNeedle, (this.galvReading + 30) / 60);

    // Induction LEDs
    this.posLedMat.emissiveIntensity = this.galvReading > 1.2 ? Math.min(3, this.galvReading * 0.18) : 0.08;
    this.negLedMat.emissiveIntensity = this.galvReading < -1.2 ? Math.min(3, -this.galvReading * 0.18) : 0.08;

    // Power Supply OLED
    this.psuOled.update(
      this.acMode ? 'MANBA: AC (~)' : 'MANBA: DC (=)',
      `U = ${this.voltageSetting.toFixed(1)} V`,
      `I = ${Math.abs(instCurrent).toFixed(2)} A | R = ${totalR.toFixed(0)}Ω`,
    );

    // Electron flow dots along wires
    this.electronGroup.visible = showVectors && Math.abs(instCurrent) > 0.02;
    if (this.electronGroup.visible) {
      const speed = instCurrent * 0.32;
      for (const dot of this.electronDots) {
        dot.offset = (((dot.offset + speed * clampedDt) % 1) + 1) % 1;
        dot.curve.getPointAt(dot.offset, dot.mesh.position);
      }
    }

    // Update Oscilloscope screen
    this.scopeSampleAcc += clampedDt;
    if (this.scopeSampleAcc >= 0.025) {
      this.scopeSampleAcc = 0;
      this.waveCh1.push((this.switchClosed ? instVoltage : 0) / 24);
      this.waveCh2.push(this.inducedEmf / 25);
      if (this.waveCh1.length > 80) this.waveCh1.shift();
      if (this.waveCh2.length > 80) this.waveCh2.shift();
      this.scopeScreen.update(
        this.waveCh1,
        this.waveCh2,
        `CH1: ${(this.switchClosed ? instVoltage : 0).toFixed(1)}V | CH2: ${this.inducedEmf.toFixed(1)}mV`,
      );
    }
  }

  public getSnapshot(): StationSnapshot {
    const totalR = this.rheostatOhms + this.bulbOhms;
    const current = this.switchClosed ? this.voltageSetting / totalR : 0;
    const power = current * current * totalR;

    return {
      hint: 'Rubilnikni bosib zanjirni uzing/ulang, reostatni suring yoki magnitni mis g‘altak ichidan tortib o‘tkazing!',
      telemetry: [
        { label: 'Kuchlanish (U)', value: this.voltageSetting.toFixed(1), unit: 'V', highlight: true },
        { label: 'Tok kuchi (I)', value: current.toFixed(2), unit: 'A', highlight: true },
        { label: 'Umumiy qarshilik (R)', value: totalR.toFixed(1), unit: 'Ω' },
        { label: 'Quvvat (P = U·I)', value: power.toFixed(2), unit: 'W' },
        { label: 'Induksiya EYuK (ε)', value: this.galvReading.toFixed(1), unit: 'mV', highlight: Math.abs(this.galvReading) > 2 },
        { label: 'Zanjir holati', value: this.switchClosed ? 'YOPUQ' : 'OCHIQ' },
      ],
      controls: [
        {
          id: 'switchClosed',
          type: 'toggle',
          label: 'Zanjir rubilnigi',
          value: this.switchClosed,
        },
        {
          id: 'acMode',
          type: 'toggle',
          label: 'O‘zgaruvchan tok (AC)',
          value: this.acMode,
        },
        {
          id: 'voltage',
          type: 'slider',
          label: 'Manba kuchlanishi (U)',
          value: this.voltageSetting,
          min: 0,
          max: 24,
          step: 0.5,
          unit: 'V',
        },
        {
          id: 'rheostat',
          type: 'slider',
          label: 'Reostat qarshiligi (R_r)',
          value: this.rheostatOhms,
          min: 4,
          max: 50,
          step: 1,
          unit: 'Ω',
        },
        {
          id: 'autoMagnet',
          type: 'toggle',
          label: 'Magnitni avtomatik tebratish',
          value: this.autoOscillateMagnet,
        },
      ],
      graph: {
        title: 'Ossillograf: Zanjir kuchlanishi va Induksiya',
        series: [
          { label: 'U/24V', color: '#34d399', data: this.waveCh1, min: -1, max: 1, unit: '' },
          { label: 'ε (mV)', color: '#facc15', data: this.waveCh2, min: -1, max: 1, unit: '' },
        ],
      },
    };
  }

  public handleControl(id: string, value: number | boolean | string): void {
    if (id === 'switchClosed') {
      this.switchClosed = Boolean(value);
      this.sound.playSwitch(this.switchClosed);
    } else if (id === 'acMode') {
      this.acMode = Boolean(value);
      this.sound.playClick(640);
    } else if (id === 'voltage') {
      this.voltageSetting = Number(value);
    } else if (id === 'rheostat') {
      this.rheostatOhms = Number(value);
    } else if (id === 'autoMagnet') {
      this.autoOscillateMagnet = Boolean(value);
      this.sound.playSwitch(this.autoOscillateMagnet);
    }
  }
}
