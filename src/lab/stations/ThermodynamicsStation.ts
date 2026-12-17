import * as THREE from 'three';
import { BENCH_TOP_Y } from '../constants';
import { createAnalogDialTexture, createRulerTexture, DynamicOLEDDisplay } from '../ProceduralTextures';
import { SoundEngine } from '../SoundEngine';
import { InteractiveHandle, StationSnapshot } from '../../types';
import { LabStation } from './LabStation';

type ThermoProcess = 'isobaric' | 'isochoric';

interface GasParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
}

export class ThermodynamicsStation implements LabStation {
  public readonly id = 'thermodynamics' as const;
  public readonly group = new THREE.Group();
  public readonly labelPosition = new THREE.Vector3(2.15, BENCH_TOP_Y + 0.85, -1.55);

  private heaterGlowMat!: THREE.MeshStandardMaterial;
  private heaterLight!: THREE.PointLight;
  private pistonGroup = new THREE.Group();
  private weightDiscs: THREE.Mesh[] = [];
  private pressureNeedle!: THREE.Mesh;
  private lockPinMesh!: THREE.Mesh;
  private oled = new DynamicOLEDDisplay('#08121f', '#a855f7');
  private moleculeInstanced!: THREE.InstancedMesh;
  private particles: GasParticle[] = [];

  // Physics state (SI-inspired scale)
  private process: ThermoProcess = 'isobaric';
  private temperatureK = 310; // 150..650 K
  private moles = 0.045; // mol
  private pistonLoadCount = 2; // 1..5 weights -> sets external pressure
  private volumeLiters = 1.15; // 0.45..2.20 L
  private draggingPiston = false;

  private readonly origin = new THREE.Vector3(2.15, BENCH_TOP_Y, -1.55);
  private readonly chamberBaseY = 0.075;
  private readonly chamberMaxH = 0.48;
  private readonly chamberRadius = 0.132;
  private readonly particleCount = 54;
  private readonly dummyObj = new THREE.Object3D();
  private readonly tempColor = new THREE.Color();
  private pvHistory: number[] = [];
  private sampleAcc = 0;

  constructor(private sound: SoundEngine) {
    this.group.position.copy(this.origin);
    this.buildApparatus();
    this.initParticles();
  }

  private buildApparatus(): void {
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.24, metalness: 0.92 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.18, metalness: 0.94 });
    const copper = new THREE.MeshStandardMaterial({ color: 0xb87333, roughness: 0.28, metalness: 0.88 });

    // Ceramic Electric Heater Base
    const heaterCase = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.185, 0.052, 32), darkMetal);
    heaterCase.position.y = 0.026;
    heaterCase.castShadow = true;
    heaterCase.receiveShadow = true;
    this.group.add(heaterCase);

    this.heaterGlowMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0xff5500,
      emissiveIntensity: 0.2,
      roughness: 0.4,
    });
    const heaterPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.014, 32), this.heaterGlowMat);
    heaterPlate.position.y = 0.059;
    this.group.add(heaterPlate);

    this.heaterLight = new THREE.PointLight(0xff6b2b, 0, 1.1, 2);
    this.heaterLight.position.set(0, 0.11, 0);
    this.group.add(this.heaterLight);

    // Bottom & Top Brass Flanges + 4 Tie Rods with Hex Nuts
    const bottomFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.018, 32), brass);
    bottomFlange.position.y = this.chamberBaseY;
    bottomFlange.castShadow = true;
    this.group.add(bottomFlange);

    const topFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.018, 32), brass);
    topFlange.position.y = this.chamberBaseY + this.chamberMaxH + 0.02;
    topFlange.castShadow = true;
    this.group.add(topFlange);

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const rx = Math.cos(ang) * 0.152;
      const rz = Math.sin(ang) * 0.152;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, this.chamberMaxH + 0.05, 10), chrome);
      rod.position.set(rx, this.chamberBaseY + (this.chamberMaxH + 0.02) / 2, rz);
      this.group.add(rod);

      const topNut = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.012, 6), brass);
      topNut.position.set(rx, this.chamberBaseY + this.chamberMaxH + 0.035, rz);
      this.group.add(topNut);
    }

    // Borosilicate Glass Cylinder
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.24,
      roughness: 0.05,
      metalness: 0.04,
      transmission: 0.85,
      ior: 1.47,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const cylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(this.chamberRadius + 0.004, this.chamberRadius + 0.004, this.chamberMaxH, 36, 1, true),
      glassMat,
    );
    cylinder.position.y = this.chamberBaseY + this.chamberMaxH / 2 + 0.01;
    this.group.add(cylinder);

    // Vertical volume/height scale strip beside cylinder
    const scaleMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.038, this.chamberMaxH - 0.04),
      new THREE.MeshStandardMaterial({ map: createRulerTexture(30), roughness: 0.45 }),
    );
    scaleMesh.position.set(-this.chamberRadius - 0.032, this.chamberBaseY + this.chamberMaxH / 2 + 0.01, 0.04);
    this.group.add(scaleMesh);

    // Movable Piston Assembly
    this.group.add(this.pistonGroup);

    const pistonHead = new THREE.Mesh(new THREE.CylinderGeometry(this.chamberRadius - 0.002, this.chamberRadius - 0.002, 0.028, 32), chrome);
    pistonHead.castShadow = true;
    this.pistonGroup.add(pistonHead);

    const oRing = new THREE.Mesh(
      new THREE.TorusGeometry(this.chamberRadius - 0.002, 0.0045, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }),
    );
    oRing.rotation.x = Math.PI / 2;
    this.pistonGroup.add(oRing);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.48, 16), chrome);
    shaft.position.y = 0.25;
    this.pistonGroup.add(shaft);

    const platform = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.012, 24), brass);
    platform.position.y = 0.48;
    platform.castShadow = true;
    this.pistonGroup.add(platform);

    // 5 stackable weight discs on piston platform
    for (let i = 0; i < 5; i++) {
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.056, 0.056, 0.014, 24),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0x475569 : 0x64748b, roughness: 0.38, metalness: 0.8 }),
      );
      disc.position.y = 0.493 + i * 0.015;
      disc.castShadow = true;
      this.pistonGroup.add(disc);
      this.weightDiscs.push(disc);
    }

    // Grab hitbox for piston platform
    const grabBox = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.14, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    grabBox.position.y = 0.51;
    grabBox.name = 'piston-grab-target';
    this.pistonGroup.add(grabBox);

    // Locking Pin on top flange (engages in Isochoric mode)
    this.lockPinMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.06, 12),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 }),
    );
    this.lockPinMesh.rotation.z = Math.PI / 2;
    this.lockPinMesh.position.set(0.042, this.chamberBaseY + this.chamberMaxH + 0.036, 0);
    this.group.add(this.lockPinMesh);

    // Instanced 3D Gas Molecules
    const molGeo = new THREE.SphereGeometry(0.0075, 10, 10);
    const molMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1 });
    this.moleculeInstanced = new THREE.InstancedMesh(molGeo, molMat, this.particleCount);
    this.group.add(this.moleculeInstanced);

    // Analog Brass Bourdon Pressure Gauge (left of cylinder)
    const gaugeGroup = new THREE.Group();
    gaugeGroup.position.set(-0.34, 0, 0.06);
    gaugeGroup.rotation.y = 0.22;
    this.group.add(gaugeGroup);

    const gaugeFoot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 0.09), darkMetal);
    gaugeFoot.position.y = 0.01;
    gaugeGroup.add(gaugeFoot);

    const gaugeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 12), brass);
    gaugeStem.position.y = 0.08;
    gaugeGroup.add(gaugeStem);

    const gaugeHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.038, 32), brass);
    gaugeHousing.rotation.x = Math.PI / 2;
    gaugeHousing.position.y = 0.19;
    gaugeHousing.castShadow = true;
    gaugeGroup.add(gaugeHousing);

    const gaugeDial = new THREE.Mesh(
      new THREE.CircleGeometry(0.072, 32),
      new THREE.MeshStandardMaterial({
        map: createAnalogDialTexture('BOSIM', 'kPa', 0, 400, 4, false),
        roughness: 0.4,
      }),
    );
    gaugeDial.position.set(0, 0.19, 0.02);
    gaugeGroup.add(gaugeDial);

    const needleGeo = new THREE.BoxGeometry(0.003, 0.05, 0.003);
    needleGeo.translate(0, 0.02, 0);
    this.pressureNeedle = new THREE.Mesh(needleGeo, new THREE.MeshBasicMaterial({ color: 0xdc2626 }));
    this.pressureNeedle.position.set(0, 0.17, 0.023);
    gaugeGroup.add(this.pressureNeedle);

    // Copper capillary tube from bottom flange to pressure gauge
    const capCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.15, 0.075, 0),
      new THREE.Vector3(-0.24, 0.04, 0.03),
      new THREE.Vector3(-0.34, 0.07, 0.06),
    ]);
    const capTube = new THREE.Mesh(new THREE.TubeGeometry(capCurve, 16, 0.0045, 8, false), copper);
    this.group.add(capTube);

    // Digital Thermocouple Console (right of cylinder)
    const thermoBox = new THREE.Group();
    thermoBox.position.set(0.36, 0, 0.07);
    thermoBox.rotation.y = -0.24;
    this.group.add(thermoBox);

    const consoleBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.12), darkMetal);
    consoleBody.position.y = 0.05;
    consoleBody.castShadow = true;
    thermoBox.add(consoleBody);

    const oledScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.15, 0.068),
      new THREE.MeshBasicMaterial({ map: this.oled.texture }),
    );
    oledScreen.position.set(0, 0.055, 0.061);
    thermoBox.add(oledScreen);

    // Thermocouple wire probe into cylinder base
    const probeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.15, 0.075, 0),
      new THREE.Vector3(0.24, 0.05, 0.03),
      new THREE.Vector3(0.32, 0.06, 0.06),
    ]);
    const probeWire = new THREE.Mesh(
      new THREE.TubeGeometry(probeCurve, 14, 0.003, 8, false),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6 }),
    );
    this.group.add(probeWire);
  }

  private initParticles(): void {
    for (let i = 0; i < this.particleCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (this.chamberRadius - 0.015);
      const y = this.chamberBaseY + 0.02 + Math.random() * 0.22;
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      this.particles.push({
        pos: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r),
        vel: dir,
      });
    }
  }

  private getExternalPressureKpa(): number {
    // Atmospheric (101.3 kPa) + weight load (~22 kPa per disc)
    return 101.3 + this.pistonLoadCount * 22.0;
  }

  private computePressureKpa(): number {
    // Ideal Gas Law: P (kPa) = n * R * T / V(L) (since 1 kPa * 1 L = 1 J!)
    return (this.moles * 8.314 * this.temperatureK) / this.volumeLiters;
  }

  public getInteractiveHandles(): InteractiveHandle[] {
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -this.origin.z);
    const grabTarget = this.pistonGroup.getObjectByName('piston-grab-target') ?? this.pistonGroup;

    return [
      {
        mesh: grabTarget,
        stationId: 'thermodynamics',
        cursor: 'grab',
        tooltip: 'Porshen yuk maydonchasi — hajmni o‘zgartirish uchun yuqoriga/pastga torting',
        onDragStart: () => {
          this.draggingPiston = true;
        },
        onDrag: (_hit, ray) => {
          const target = new THREE.Vector3();
          if (ray.intersectPlane(plane, target)) {
            const pistonY = THREE.MathUtils.clamp(target.y - this.origin.y - 0.48, 0.16, 0.51);
            const norm = (pistonY - 0.16) / (0.51 - 0.16);
            this.volumeLiters = 0.45 + norm * 1.75;
          }
        },
        onDragEnd: () => {
          this.draggingPiston = false;
          this.sound.playClick(500);
        },
      },
    ];
  }

  public update(dt: number, _elapsed: number, _showVectors: boolean): void {
    const clampedDt = Math.min(dt, 0.04);

    // Update volume smoothly in Isobaric mode unless dragging or locked (Isochoric)
    if (this.process === 'isobaric' && !this.draggingPiston) {
      const targetP = this.getExternalPressureKpa();
      const targetV = THREE.MathUtils.clamp((this.moles * 8.314 * this.temperatureK) / targetP, 0.45, 2.2);
      this.volumeLiters = THREE.MathUtils.lerp(this.volumeLiters, targetV, 0.12);
    }

    const volNorm = THREE.MathUtils.clamp((this.volumeLiters - 0.45) / 1.75, 0, 1);
    const pistonY = this.chamberBaseY + 0.085 + volNorm * 0.36;
    this.pistonGroup.position.y = pistonY;

    // Show stacked weights
    this.weightDiscs.forEach((d, i) => {
      d.visible = i < this.pistonLoadCount;
    });

    // Lock pin visual
    this.lockPinMesh.position.x = this.process === 'isochoric' ? 0.015 : 0.055;

    // Pressure & heater visuals
    const pressureKpa = this.computePressureKpa();
    const pNorm = THREE.MathUtils.clamp(pressureKpa / 400, 0, 1);
    this.pressureNeedle.rotation.z = THREE.MathUtils.lerp(this.pressureNeedle.rotation.z, (0.5 - pNorm) * 1.95, 0.25);

    if (this.temperatureK >= 300) {
      const hot = (this.temperatureK - 300) / 350;
      this.heaterGlowMat.emissive.setHex(0xff4d00);
      this.heaterGlowMat.emissiveIntensity = hot * 2.4;
      this.heaterLight.color.setHex(0xff6b2b);
      this.heaterLight.intensity = hot * 1.1;
    } else {
      const cold = (300 - this.temperatureK) / 150;
      this.heaterGlowMat.emissive.setHex(0x0ea5e9);
      this.heaterGlowMat.emissiveIntensity = cold * 1.2;
      this.heaterLight.color.setHex(0x38bdf8);
      this.heaterLight.intensity = cold * 0.7;
    }

    // Update 3D Gas Molecules inside cylinder
    const speedScale = 0.22 * Math.sqrt(this.temperatureK / 300);
    const maxR = this.chamberRadius - 0.012;
    const minY = this.chamberBaseY + 0.018;
    const maxY = pistonY - 0.022;

    const heatT = THREE.MathUtils.clamp((this.temperatureK - 150) / 500, 0, 1);
    this.tempColor.setHSL(0.62 - heatT * 0.62, 0.9, 0.56);

    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      p.pos.addScaledVector(p.vel, speedScale * clampedDt);

      // Floor / Piston collisions
      if (p.pos.y < minY) {
        p.pos.y = minY;
        p.vel.y = Math.abs(p.vel.y);
      } else if (p.pos.y > maxY) {
        p.pos.y = maxY;
        p.vel.y = -Math.abs(p.vel.y);
      }

      // Cylindrical wall collision
      const rSq = p.pos.x * p.pos.x + p.pos.z * p.pos.z;
      if (rSq > maxR * maxR) {
        const r = Math.sqrt(rSq);
        const nx = p.pos.x / r;
        const nz = p.pos.z / r;
        p.pos.x = nx * maxR;
        p.pos.z = nz * maxR;
        const dot = p.vel.x * nx + p.vel.z * nz;
        if (dot > 0) {
          p.vel.x -= 2 * dot * nx;
          p.vel.z -= 2 * dot * nz;
        }
      }

      this.dummyObj.position.copy(p.pos);
      this.dummyObj.updateMatrix();
      this.moleculeInstanced.setMatrixAt(i, this.dummyObj.matrix);
      this.moleculeInstanced.setColorAt(i, this.tempColor);
    }
    this.moleculeInstanced.instanceMatrix.needsUpdate = true;
    if (this.moleculeInstanced.instanceColor) this.moleculeInstanced.instanceColor.needsUpdate = true;

    const celsius = this.temperatureK - 273.15;
    this.oled.update(
      this.process === 'isobaric' ? 'REJIM: IZOBARIK' : 'REJIM: IZOXORIK',
      `T = ${this.temperatureK.toFixed(0)} K`,
      `${celsius.toFixed(0)}°C | P=${pressureKpa.toFixed(0)} kPa`,
    );

    this.sampleAcc += clampedDt;
    if (this.sampleAcc >= 0.06) {
      this.sampleAcc = 0;
      this.pvHistory.push(pressureKpa);
      if (this.pvHistory.length > 70) this.pvHistory.shift();
    }
  }

  public getSnapshot(): StationSnapshot {
    const pressureKpa = this.computePressureKpa();
    const pressureAtm = pressureKpa / 101.325;
    const vRms = Math.sqrt((3 * 8.314 * this.temperatureK) / 0.029); // N2 air approx m/s
    const internalU = 1.5 * this.moles * 8.314 * this.temperatureK;

    return {
      hint: 'Haroratni o‘zgartiring yoki porshenni 3D da tortib ko‘ring. Izoxorik rejimda porshen qulflanadi va bosim keskin ortadi!',
      telemetry: [
        { label: 'Bosim (P)', value: pressureKpa.toFixed(1), unit: 'kPa', highlight: true },
        { label: 'Bosim (atm)', value: pressureAtm.toFixed(2), unit: 'atm' },
        { label: 'Hajm (V)', value: this.volumeLiters.toFixed(2), unit: 'L', highlight: true },
        { label: 'Harorat (T)', value: `${this.temperatureK.toFixed(0)}`, unit: 'K' },
        { label: 'Molekula tezligi', value: vRms.toFixed(0), unit: 'm/s' },
        { label: 'Ichki energiya (U)', value: internalU.toFixed(1), unit: 'J' },
      ],
      controls: [
        {
          id: 'process',
          type: 'button-group',
          label: 'Termodinamik jarayon',
          value: this.process,
          options: [
            { value: 'isobaric', label: 'Izobarik (P=const)' },
            { value: 'isochoric', label: 'Izoxorik (V=const)' },
          ],
        },
        {
          id: 'temperature',
          type: 'slider',
          label: 'Gaz harorati (T)',
          value: this.temperatureK,
          min: 150,
          max: 650,
          step: 5,
          unit: 'K',
        },
        {
          id: 'loads',
          type: 'slider',
          label: 'Porshendagi yuklar soni',
          value: this.pistonLoadCount,
          min: 1,
          max: 5,
          step: 1,
          unit: 'dona',
        },
        {
          id: 'moles',
          type: 'slider',
          label: 'Gaz miqdori (ν)',
          value: this.moles,
          min: 0.02,
          max: 0.08,
          step: 0.005,
          unit: 'mol',
        },
      ],
      graph: {
        title: 'Kamera bosimi P(t)',
        series: [
          { label: 'P (kPa)', color: '#a855f7', data: this.pvHistory, min: 0, max: 400, unit: 'kPa' },
        ],
      },
    };
  }

  public handleControl(id: string, value: number | boolean | string): void {
    if (id === 'process') {
      this.process = value as ThermoProcess;
      this.sound.playSwitch(this.process === 'isochoric');
    } else if (id === 'temperature') {
      this.temperatureK = Number(value);
    } else if (id === 'loads') {
      this.pistonLoadCount = Number(value);
      this.sound.playDropMetal();
    } else if (id === 'moles') {
      this.moles = Number(value);
    }
  }
}

