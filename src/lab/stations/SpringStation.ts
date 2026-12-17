import * as THREE from 'three';
import { BENCH_TOP_Y } from '../constants';
import { createRulerTexture, DynamicKimografPaper } from '../ProceduralTextures';
import { SoundEngine } from '../SoundEngine';
import { InteractiveHandle, StationSnapshot } from '../../types';
import { LabStation } from './LabStation';

export class SpringStation implements LabStation {
  public readonly id = 'spring' as const;
  public readonly group = new THREE.Group();
  public readonly labelPosition = new THREE.Vector3(-1.62, BENCH_TOP_Y + 0.86, 0.85);

  private springGeo!: THREE.BufferGeometry;
  private springMesh!: THREE.Mesh;
  private hangerGroup = new THREE.Group();
  private weightDiscs: THREE.Mesh[] = [];
  private pointerNeedle!: THREE.Mesh;
  private kimografDrum!: THREE.Mesh;
  private kimograf = new DynamicKimografPaper();
  private stylusArm!: THREE.Mesh;
  private springForceArrow!: THREE.ArrowHelper;
  private gravityArrow!: THREE.ArrowHelper;

  // Physics state
  private stiffness = 28; // N/m
  private mass = 0.35; // kg
  private damping = 0.18; // N*s/m
  private readonly gravity = 9.81;

  // Extension from unstretched rest length (meters in physical space)
  private extension = (0.35 * 9.81) / 28 + 0.08;
  private velocity = 0;
  private dragging = false;
  private paused = false;

  private extHistory: number[] = [];
  private sampleAcc = 0;

  private readonly origin = new THREE.Vector3(-1.62, BENCH_TOP_Y, 0.85);
  private readonly hookLocalY = 0.72;
  private readonly hookLocalZ = 0.04;
  private readonly restSpringLen = 0.16; // visual unstretched length (m)
  private readonly helixTurns = 11;
  private readonly helixSegments = 120;
  private readonly radialSegments = 6;
  private readonly helixRadius = 0.024;
  private readonly wireRadius = 0.0028;

  constructor(private sound: SoundEngine) {
    this.group.position.copy(this.origin);
    this.buildApparatus();
    this.updateSpringMesh(this.getVisualSpan());
  }

  private buildApparatus(): void {
    const castIron = new THREE.MeshStandardMaterial({ color: 0x1f2733, roughness: 0.62, metalness: 0.68 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.18, metalness: 0.94 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.24, metalness: 0.92 });
    const steelSpring = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.9 });

    // Base plate
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.026, 0.26), castIron);
    base.position.set(0, 0.013, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    // Vertical main post at back-left
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.78, 16), chrome);
    post.position.set(-0.08, 0.405, -0.06);
    post.castShadow = true;
    this.group.add(post);

    // Cross-arm extending to spring anchor
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.038, 0.036), brass);
    clamp.position.set(-0.08, this.hookLocalY, -0.06);
    this.group.add(clamp);

    const topArm = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.15, 12), chrome);
    topArm.rotation.z = Math.PI / 2;
    topArm.rotation.y = -0.68;
    topArm.position.set(-0.04, this.hookLocalY, -0.01);
    this.group.add(topArm);

    const hookRing = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0025, 8, 16), brass);
    hookRing.position.set(0, this.hookLocalY - 0.008, this.hookLocalZ);
    this.group.add(hookRing);

    // Millimeter scale ruler mounted alongside spring
    const rulerBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.052, 0.48, 0.01),
      new THREE.MeshStandardMaterial({ map: createRulerTexture(40), roughness: 0.45 }),
    );
    rulerBoard.position.set(-0.068, 0.41, this.hookLocalZ - 0.015);
    rulerBoard.castShadow = true;
    this.group.add(rulerBoard);

    // Pre-allocated helical tube buffer geometry
    const vertCount = (this.helixSegments + 1) * (this.radialSegments + 1);
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const indices: number[] = [];

    for (let i = 0; i < this.helixSegments; i++) {
      for (let j = 0; j < this.radialSegments; j++) {
        const a = i * (this.radialSegments + 1) + j;
        const b = (i + 1) * (this.radialSegments + 1) + j;
        const c = (i + 1) * (this.radialSegments + 1) + (j + 1);
        const d = i * (this.radialSegments + 1) + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    this.springGeo = new THREE.BufferGeometry();
    this.springGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.springGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    this.springGeo.setIndex(indices);

    this.springMesh = new THREE.Mesh(this.springGeo, steelSpring);
    this.springMesh.castShadow = true;
    this.group.add(this.springMesh);

    // Hanger + stackable brass mass discs
    this.hangerGroup.position.set(0, this.hookLocalY - this.restSpringLen, this.hookLocalZ);
    this.group.add(this.hangerGroup);

    const hangerStem = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.095, 10), brass);
    hangerStem.position.y = -0.048;
    this.hangerGroup.add(hangerStem);

    const hangerPan = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.008, 24), brass);
    hangerPan.position.y = -0.095;
    hangerPan.castShadow = true;
    this.hangerGroup.add(hangerPan);

    // 8 stackable brass weight discs (representing 0.1kg..0.8kg)
    for (let i = 0; i < 8; i++) {
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.011, 24),
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? 0xd4af37 : 0xc29b27,
          metalness: 0.9,
          roughness: 0.25,
        }),
      );
      disc.position.y = -0.085 + i * 0.0115;
      disc.castShadow = true;
      this.hangerGroup.add(disc);
      this.weightDiscs.push(disc);
    }

    // Invisible larger grab hitbox around the mass stack so dragging in 3D is effortless
    const grabHitbox = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.052, 0.12, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    grabHitbox.position.y = -0.055;
    grabHitbox.name = 'spring-grab-target';
    this.hangerGroup.add(grabHitbox);

    // Horizontal red indicator pointer pointing to millimeter ruler
    this.pointerNeedle = new THREE.Mesh(
      new THREE.BoxGeometry(0.056, 0.004, 0.004),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 }),
    );
    this.pointerNeedle.position.set(-0.028, -0.005, 0);
    this.hangerGroup.add(this.pointerNeedle);

    // Stylus wire reaching to Kimograf drum
    this.stylusArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.088, 0.003, 0.003),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 }),
    );
    this.stylusArm.position.set(0.044, -0.01, 0);
    this.hangerGroup.add(this.stylusArm);

    // Rotating Kimograf strip chart drum on right side of base
    const drumStand = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.28, 12), chrome);
    drumStand.position.set(0.135, 0.15, this.hookLocalZ);
    this.group.add(drumStand);

    const paperMat = new THREE.MeshStandardMaterial({
      map: this.kimograf.texture,
      roughness: 0.72,
    });
    this.kimografDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.24, 28, 1, false), paperMat);
    this.kimografDrum.position.set(0.135, 0.34, this.hookLocalZ);
    this.kimografDrum.castShadow = true;
    this.group.add(this.kimografDrum);

    const drumCap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.012, 28), brass);
    drumCap.position.set(0.135, 0.465, this.hookLocalZ);
    this.group.add(drumCap);

    // Spare brass weights resting on front-left of base
    for (let i = 0; i < 3; i++) {
      const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 18), brass);
      spare.position.set(-0.11 + i * 0.052, 0.034, 0.088);
      spare.castShadow = true;
      this.group.add(spare);
    }

    // 3D Force Vectors
    this.springForceArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.15, 0x10b981, 0.028, 0.016);
    this.gravityArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 0.15, 0xf59e0b, 0.028, 0.016);
    this.group.add(this.springForceArrow, this.gravityArrow);
  }

  private updateSpringMesh(spanLen: number): void {
    const posAttr = this.springGeo.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = this.springGeo.getAttribute('normal') as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    const norm = normAttr.array as Float32Array;

    const topY = this.hookLocalY - 0.012;
    const turns = this.helixTurns;
    const R = this.helixRadius;
    const r = this.wireRadius;

    let ptr = 0;
    for (let i = 0; i <= this.helixSegments; i++) {
      const t = i / this.helixSegments;
      const angle = t * turns * Math.PI * 2;
      const cx = Math.cos(angle) * R;
      const cz = Math.sin(angle) * R + this.hookLocalZ;
      const cy = topY - t * spanLen;

      // Radial outward vector from helix center axis & tangent approx
      const rx = Math.cos(angle);
      const rz = Math.sin(angle);
      const dy = -spanLen;
      const tangentLen = Math.hypot(-rz * R * turns * Math.PI * 2, dy, rx * R * turns * Math.PI * 2) || 1;
      const tx = (-rz * R * turns * Math.PI * 2) / tangentLen;
      const ty = dy / tangentLen;
      const tz = (rx * R * turns * Math.PI * 2) / tangentLen;

      // Binormal B = T x N_radial (with N_radial = [rx, 0, rz])
      const bx = ty * rz - tz * 0;
      const by = tz * rx - tx * rz;
      const bz = tx * 0 - ty * rx;

      for (let j = 0; j <= this.radialSegments; j++) {
        const phi = (j / this.radialSegments) * Math.PI * 2;
        const cosP = Math.cos(phi);
        const sinP = Math.sin(phi);

        const nx = rx * cosP + bx * sinP;
        const ny = 0 * cosP + by * sinP;
        const nz = rz * cosP + bz * sinP;

        pos[ptr] = cx + nx * r;
        pos[ptr + 1] = cy + ny * r;
        pos[ptr + 2] = cz + nz * r;

        norm[ptr] = nx;
        norm[ptr + 1] = ny;
        norm[ptr + 2] = nz;
        ptr += 3;
      }
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
  }

  private getVisualSpan(): number {
    // Map physical extension (0..0.45 m) comfortably into 3D bench clearance
    return THREE.MathUtils.clamp(this.restSpringLen + this.extension * 0.65, 0.11, 0.44);
  }

  public getInteractiveHandles(): InteractiveHandle[] {
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(this.origin.z + this.hookLocalZ));
    const grabTarget = this.hangerGroup.getObjectByName('spring-grab-target') ?? this.hangerGroup;

    return [
      {
        mesh: grabTarget,
        stationId: 'spring',
        cursor: 'grab',
        tooltip: 'Yuk ilmog‘i — tebranish berish uchun pastga torting',
        onDragStart: () => {
          this.dragging = true;
          this.velocity = 0;
        },
        onDrag: (_hitPoint, ray) => {
          const target = new THREE.Vector3();
          if (ray.intersectPlane(plane, target)) {
            const localY = target.y - this.origin.y;
            const span = THREE.MathUtils.clamp(this.hookLocalY - localY - 0.04, 0.11, 0.44);
            this.extension = (span - this.restSpringLen) / 0.65;
            this.velocity = 0;
          }
        },
        onDragEnd: () => {
          this.dragging = false;
          this.sound.playDropMetal();
        },
      },
    ];
  }

  public update(dt: number, elapsed: number, showVectors: boolean): void {
    const clampedDt = Math.min(dt, 0.04);

    if (!this.paused && !this.dragging) {
      const substeps = 8;
      const h = clampedDt / substeps;
      for (let i = 0; i < substeps; i++) {
        const accel = (this.mass * this.gravity - this.stiffness * this.extension - this.damping * this.velocity) / this.mass;
        this.velocity += accel * h;
        this.extension += this.velocity * h;
        if (this.extension < -0.06) {
          this.extension = -0.06;
          this.velocity *= -0.35;
        }
        if (this.extension > 0.44) {
          this.extension = 0.44;
          this.velocity *= -0.35;
        }
      }
    }

    const span = this.getVisualSpan();
    this.updateSpringMesh(span);
    this.hangerGroup.position.set(0, this.hookLocalY - 0.012 - span, this.hookLocalZ);

    // Update visible stacked brass discs proportional to mass
    const visibleDiscs = Math.max(1, Math.min(8, Math.round(this.mass / 0.1)));
    this.weightDiscs.forEach((d, idx) => {
      d.visible = idx < visibleDiscs;
    });

    // Rotate Kimograf drum and push live chart trace
    if (!this.paused) {
      this.kimografDrum.rotation.y = elapsed * 0.6;
    }

    const eqExt = (this.mass * this.gravity) / this.stiffness;
    const relExt = this.extension - eqExt;

    this.sampleAcc += clampedDt;
    if (this.sampleAcc >= 0.03) {
      this.sampleAcc = 0;
      const cmVal = this.extension * 100;
      this.extHistory.push(cmVal);
      if (this.extHistory.length > 90) this.extHistory.shift();
      this.kimograf.pushSample(relExt / 0.14);
    }

    // Force vectors
    this.springForceArrow.visible = showVectors;
    this.gravityArrow.visible = showVectors;
    if (showVectors) {
      const originPos = new THREE.Vector3(0.055, this.hangerGroup.position.y - 0.06, this.hookLocalZ);
      const fSpring = Math.abs(this.stiffness * this.extension);
      const fGrav = this.mass * this.gravity;
      this.springForceArrow.position.copy(originPos);
      this.springForceArrow.setDirection(new THREE.Vector3(0, this.extension >= 0 ? 1 : -1, 0));
      this.springForceArrow.setLength(Math.min(0.24, Math.max(0.02, fSpring * 0.018)), 0.026, 0.015);

      this.gravityArrow.position.copy(originPos);
      this.gravityArrow.setLength(Math.min(0.24, Math.max(0.02, fGrav * 0.018)), 0.026, 0.015);
    }
  }

  public getSnapshot(): StationSnapshot {
    const eqExt = (this.mass * this.gravity) / this.stiffness;
    const period = 2 * Math.PI * Math.sqrt(this.mass / this.stiffness);
    const freq = 1 / period;
    const elasticEnergy = 0.5 * this.stiffness * this.extension * this.extension;

    return {
      hint: 'Yukni 3D da pastga tortib qo‘yib yuboring yoki prujina bikrligi va massani o‘zgartiring.',
      telemetry: [
        { label: 'Cho‘zilish (Δx)', value: (this.extension * 100).toFixed(1), unit: 'cm', highlight: true },
        { label: 'Muvozanat (x₀)', value: (eqExt * 100).toFixed(1), unit: 'cm' },
        { label: 'Tebranish davri (T)', value: period.toFixed(3), unit: 's', highlight: true },
        { label: 'Chastota (ν)', value: freq.toFixed(2), unit: 'Hz' },
        { label: 'Elastiklik kuchi', value: (this.stiffness * this.extension).toFixed(2), unit: 'N' },
        { label: 'Potensial energiya', value: elasticEnergy.toFixed(3), unit: 'J' },
      ],
      controls: [
        {
          id: 'stiffness',
          type: 'slider',
          label: 'Prujina bikrligi (k)',
          value: this.stiffness,
          min: 12,
          max: 80,
          step: 1,
          unit: 'N/m',
        },
        {
          id: 'mass',
          type: 'slider',
          label: 'Yuk massasi (m)',
          value: this.mass,
          min: 0.1,
          max: 0.8,
          step: 0.05,
          unit: 'kg',
        },
        {
          id: 'damping',
          type: 'slider',
          label: 'So‘nish koeffitsienti',
          value: this.damping,
          min: 0,
          max: 1.5,
          step: 0.05,
          unit: 'N·s/m',
        },
        {
          id: 'impulse',
          type: 'button',
          label: '↓ Pastga tortib tebratish',
          variant: 'primary',
        },
        {
          id: 'togglePause',
          type: 'button',
          label: this.paused ? '▶ Davom ettirish' : '⏸ To‘xtatib turish',
          variant: 'secondary',
        },
      ],
      graph: {
        title: 'Prujina cho‘zilishi Δx(t)',
        series: [
          {
            label: 'Δx (cm)',
            color: '#10b981',
            data: this.extHistory,
            min: 0,
            max: 40,
            unit: 'cm',
          },
        ],
      },
    };
  }

  public handleControl(id: string, value: number | boolean | string): void {
    if (id === 'stiffness') {
      this.stiffness = Number(value);
    } else if (id === 'mass') {
      this.mass = Number(value);
      this.sound.playDropMetal();
    } else if (id === 'damping') {
      this.damping = Number(value);
    } else if (id === 'impulse') {
      const eqExt = (this.mass * this.gravity) / this.stiffness;
      this.extension = Math.min(0.4, eqExt + 0.11);
      this.velocity = 0;
      this.paused = false;
      this.sound.playClick(520);
    } else if (id === 'togglePause') {
      this.paused = !this.paused;
      this.sound.playSwitch(!this.paused);
    }
  }
}

