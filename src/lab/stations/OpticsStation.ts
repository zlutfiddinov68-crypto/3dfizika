import * as THREE from 'three';
import { BENCH_TOP_Y } from '../constants';
import { createRulerTexture } from '../ProceduralTextures';
import { SoundEngine } from '../SoundEngine';
import { InteractiveHandle, StationSnapshot } from '../../types';
import { LabStation } from './LabStation';

type LaserMode = 'red' | 'green' | 'white';
type LensType = 'convex' | 'concave' | 'none';

interface RaySpec {
  color: number;
  wavelengthNm: number;
  nFlint: number;
}

const MONO_RAYS: Record<'red' | 'green', RaySpec> = {
  red: { color: 0xff2244, wavelengthNm: 632, nFlint: 1.62 },
  green: { color: 0x22ff66, wavelengthNm: 532, nFlint: 1.65 },
};

const SPECTRUM_RAYS: RaySpec[] = [
  { color: 0xff2222, wavelengthNm: 650, nFlint: 1.61 },
  { color: 0xff8800, wavelengthNm: 600, nFlint: 1.63 },
  { color: 0xffee00, wavelengthNm: 570, nFlint: 1.65 },
  { color: 0x22ee55, wavelengthNm: 520, nFlint: 1.68 },
  { color: 0x2299ff, wavelengthNm: 470, nFlint: 1.71 },
  { color: 0x9933ff, wavelengthNm: 420, nFlint: 1.75 },
];

export class OpticsStation implements LabStation {
  public readonly id = 'optics' as const;
  public readonly group = new THREE.Group();
  public readonly labelPosition = new THREE.Vector3(-2.15, BENCH_TOP_Y + 0.65, -1.55);

  private laserSwitchMesh!: THREE.Mesh;
  private laserLedMat!: THREE.MeshStandardMaterial;
  private lensCarriage = new THREE.Group();
  private lensGlassMesh!: THREE.Mesh;
  private prismStage = new THREE.Group();
  private prismMesh!: THREE.Mesh;
  private screenGroup = new THREE.Group();
  private rayContainer = new THREE.Group();
  private normalContainer = new THREE.Group();

  // State
  private laserOn = true;
  private laserMode: LaserMode = 'white';
  private lensType: LensType = 'convex';
  private lensX = -0.32; // local x along rail (-0.48..+0.15)
  private focalLength = 0.42; // meters
  private prismEnabled = true;
  private prismAngleDeg = 14; // -35..+35 deg
  private screenX = 0.72;

  // Measured outputs
  private lastDeviationDeg = 0;
  private lastSpotSizeMm = 4.0;
  private totalInternalReflection = false;
  private lastOpticsKey = '';

  private readonly origin = new THREE.Vector3(-2.15, BENCH_TOP_Y, -1.55);
  private readonly beamY = 0.21;
  private readonly laserExitX = -0.64;
  private readonly prismX = 0.34;
  private readonly prismRadius = 0.068;

  constructor(private sound: SoundEngine) {
    this.group.position.copy(this.origin);
    this.buildApparatus();
    this.rebuildOpticalPaths(false);
  }

  private buildApparatus(): void {
    const darkAnodized = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.55, metalness: 0.55 });
    const aluminum = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.85 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.9 });

    // Matte anti-reflection optical bench breadboard pad
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(1.86, 0.012, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x0f141c, roughness: 0.88, metalness: 0.2 }),
    );
    pad.position.y = 0.006;
    pad.receiveShadow = true;
    this.group.add(pad);

    // Extruded Aluminum Optical Rail
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.044, 0.088), darkAnodized);
    rail.position.set(0, 0.034, 0);
    rail.castShadow = true;
    rail.receiveShadow = true;
    this.group.add(rail);

    const railGroove = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.01, 0.035), aluminum);
    railGroove.position.set(0, 0.058, 0);
    this.group.add(railGroove);

    // Centimeter scale along front of rail
    const railScale = new THREE.Mesh(
      new THREE.PlaneGeometry(1.56, 0.028),
      new THREE.MeshStandardMaterial({ map: createRulerTexture(40), roughness: 0.4 }),
    );
    railScale.rotation.z = Math.PI / 2;
    railScale.position.set(0, 0.036, 0.045);
    this.group.add(railScale);

    // He-Ne Laser Emitter on left end of rail
    const laserGroup = new THREE.Group();
    laserGroup.position.set(-0.74, 0.058, 0);
    this.group.add(laserGroup);

    const laserCarriage = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.11), darkAnodized);
    laserCarriage.position.y = 0.02;
    laserGroup.add(laserCarriage);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 14), aluminum);
    post.position.y = 0.08;
    laserGroup.add(post);

    const laserBody = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.21, 24), darkAnodized);
    laserBody.rotation.z = Math.PI / 2;
    laserBody.position.set(0, this.beamY - 0.058, 0);
    laserBody.castShadow = true;
    laserGroup.add(laserBody);

    // Cooling fins
    for (let i = -3; i <= 2; i++) {
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.008, 24), aluminum);
      fin.rotation.z = Math.PI / 2;
      fin.position.set(i * 0.022, this.beamY - 0.058, 0);
      laserGroup.add(fin);
    }

    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.028, 16), brass);
    nozzle.rotation.z = Math.PI / 2;
    nozzle.position.set(0.11, this.beamY - 0.058, 0);
    laserGroup.add(nozzle);

    // Clickable power button & LED on top of laser
    this.laserSwitchMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.018, 0.024),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 }),
    );
    this.laserSwitchMesh.position.set(-0.04, this.beamY - 0.016, 0);
    laserGroup.add(this.laserSwitchMesh);

    this.laserLedMat = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff3b30,
      emissiveIntensity: 2.2,
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 10), this.laserLedMat);
    led.position.set(0.03, this.beamY - 0.022, 0.02);
    laserGroup.add(led);

    // Sliding Lens Carriage
    this.lensCarriage.position.set(this.lensX, 0.058, 0);
    this.group.add(this.lensCarriage);

    const lensBase = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.034, 0.115), darkAnodized);
    lensBase.position.y = 0.017;
    lensBase.castShadow = true;
    this.lensCarriage.add(lensBase);

    const lockKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.026, 12), brass);
    lockKnob.rotation.x = Math.PI / 2;
    lockKnob.position.set(0, 0.018, 0.068);
    this.lensCarriage.add(lockKnob);

    const lensStem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.095, 12), aluminum);
    lensStem.position.y = 0.075;
    this.lensCarriage.add(lensStem);

    const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.005, 12, 32), brass);
    lensRing.rotation.y = Math.PI / 2;
    lensRing.position.y = this.beamY - 0.058;
    this.lensCarriage.add(lensRing);

    const lensMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.45,
      roughness: 0.04,
      metalness: 0.05,
      transmission: 0.85,
      ior: 1.52,
      thickness: 0.02,
    });
    this.lensGlassMesh = new THREE.Mesh(new THREE.SphereGeometry(0.052, 24, 24), lensMat);
    this.lensGlassMesh.scale.set(0.28, 1, 1);
    this.lensGlassMesh.position.y = this.beamY - 0.058;
    this.lensCarriage.add(this.lensGlassMesh);

    // Rotatable Goniometer Stage & Equilateral Flint Glass Prism
    this.prismStage.position.set(this.prismX, 0.058, 0);
    this.group.add(this.prismStage);

    const stageBase = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.12), darkAnodized);
    stageBase.position.y = 0.015;
    this.prismStage.add(stageBase);

    const turntable = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.092, 0.02, 32), brass);
    turntable.position.y = this.beamY - 0.058 - 0.055;
    this.prismStage.add(turntable);

    // Triangular prism extruded vertically along Y
    const triShape = new THREE.Shape();
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3;
      const vx = Math.cos(a) * this.prismRadius;
      const vy = Math.sin(a) * this.prismRadius;
      if (i === 0) triShape.moveTo(vx, vy);
      else triShape.lineTo(vx, vy);
    }
    triShape.closePath();

    const prismGeo = new THREE.ExtrudeGeometry(triShape, { depth: 0.095, bevelEnabled: false });
    prismGeo.rotateX(Math.PI / 2);
    prismGeo.translate(0, 0.048, 0);
    const prismMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.52,
      roughness: 0.04,
      metalness: 0.05,
      transmission: 0.88,
      ior: 1.65,
      thickness: 0.04,
    });
    this.prismMesh = new THREE.Mesh(prismGeo, prismMat);
    this.prismMesh.position.y = this.beamY - 0.058;
    this.prismMesh.castShadow = true;
    this.prismStage.add(this.prismMesh);

    // Wide Arc Projection Screen at the right/back side to catch straight & refracted prism rays
    this.screenGroup.position.set(this.screenX, 0.058, 0);
    this.group.add(this.screenGroup);

    const screenMount = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.11), darkAnodized);
    screenMount.position.y = 0.015;
    this.screenGroup.add(screenMount);

    const screenPost = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 12), aluminum);
    screenPost.position.y = 0.08;
    this.screenGroup.add(screenPost);

    // Curved matte white screen spanning wide angle behind/around right end of rail
    const screenBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.24, 0.62),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 }),
    );
    screenBoard.position.set(0.03, 0.16, 0.05);
    screenBoard.receiveShadow = true;
    this.screenGroup.add(screenBoard);

    const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.255, 0.64), darkAnodized);
    screenFrame.position.set(0.036, 0.16, 0.05);
    this.screenGroup.add(screenFrame);

    // Storage box of spare glass lenses on front-left of pad
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.036, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.65 }),
    );
    box.position.set(-0.62, 0.03, 0.24);
    this.group.add(box);

    this.group.add(this.rayContainer, this.normalContainer);
  }

  private getPrismVerticesXZ(): [THREE.Vector2, THREE.Vector2, THREE.Vector2] {
    const rot = (this.prismAngleDeg * Math.PI) / 180;
    const verts: THREE.Vector2[] = [];
    for (let i = 0; i < 3; i++) {
      // Prism geometry extruded in X-Y then rotated +90 deg around X -> (x, z) = (vx, vy) rotated by -rot around Y
      const a = (i * 2 * Math.PI) / 3;
      const lx = Math.cos(a) * this.prismRadius;
      const lz = Math.sin(a) * this.prismRadius;
      const rx = lx * Math.cos(rot) + lz * Math.sin(rot) + this.prismX;
      const rz = -lx * Math.sin(rot) + lz * Math.cos(rot);
      verts.push(new THREE.Vector2(rx, rz));
    }
    return [verts[0], verts[1], verts[2]];
  }

  private intersectRaySegmentXZ(
    ro: THREE.Vector2,
    rd: THREE.Vector2,
    a: THREE.Vector2,
    b: THREE.Vector2,
    minT = 1e-4,
  ): { t: number; point: THREE.Vector2; normal: THREE.Vector2 } | null {
    const s = b.clone().sub(a);
    const denom = rd.x * s.y - rd.y * s.x;
    if (Math.abs(denom) < 1e-7) return null;
    const q = a.clone().sub(ro);
    const t = (q.x * s.y - q.y * s.x) / denom;
    const u = (q.x * rd.y - q.y * rd.x) / denom;
    if (t > minT && u >= 0 && u <= 1) {
      const point = ro.clone().addScaledVector(rd, t);
      // Outward edge normal for CCW polygon (x, z) -> check dot with midpoint
      const n = new THREE.Vector2(s.y, -s.x).normalize();
      if (n.dot(rd) > 0) n.negate(); // always point against incoming ray
      return { t, point, normal: n };
    }
    return null;
  }

  private refract2D(dir: THREE.Vector2, normal: THREE.Vector2, eta: number): THREE.Vector2 | null {
    const d = dir.clone().normalize();
    const n = normal.clone().normalize();
    const cosI = -n.dot(d);
    const sinT2 = eta * eta * (1 - cosI * cosI);
    if (sinT2 > 1.0) return null; // Total internal reflection
    const cosT = Math.sqrt(1 - sinT2);
    return d.multiplyScalar(eta).addScaledVector(n, eta * cosI - cosT).normalize();
  }

  private addBeamSegment(p1: THREE.Vector3, p2: THREE.Vector3, color: number, radius = 0.0022): void {
    const dist = p1.distanceTo(p2);
    if (dist < 0.002) return;
    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    const dir = p2.clone().sub(p1).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, dist, 8),
      new THREE.MeshBasicMaterial({ color }),
    );
    core.position.copy(mid);
    core.quaternion.copy(quat);
    this.rayContainer.add(core);

    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 2.9, radius * 2.9, dist, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.position.copy(mid);
    glow.quaternion.copy(quat);
    this.rayContainer.add(glow);
  }

  private addSpot(pos: THREE.Vector3, color: number, size = 0.007): void {
    const spot = new THREE.Mesh(
      new THREE.SphereGeometry(size, 10, 10),
      new THREE.MeshBasicMaterial({ color }),
    );
    spot.position.copy(pos);
    this.rayContainer.add(spot);
  }

  private rebuildOpticalPaths(showVectors: boolean): void {
    while (this.rayContainer.children.length > 0) {
      const ch = this.rayContainer.children[0] as THREE.Mesh;
      ch.geometry.dispose();
      (ch.material as THREE.Material).dispose();
      this.rayContainer.remove(ch);
    }
    while (this.normalContainer.children.length > 0) {
      this.normalContainer.remove(this.normalContainer.children[0]);
    }

    this.lensCarriage.position.x = this.lensX;
    this.lensCarriage.visible = this.lensType !== 'none';
    this.lensGlassMesh.scale.set(this.lensType === 'convex' ? 0.34 : 0.16, 1, 1);

    this.prismStage.visible = this.prismEnabled;
    this.prismMesh.rotation.y = (this.prismAngleDeg * Math.PI) / 180;
    this.laserLedMat.emissiveIntensity = this.laserOn ? 2.4 : 0.1;

    if (!this.laserOn) {
      this.lastDeviationDeg = 0;
      return;
    }

    const raySpecs: RaySpec[] =
      this.laserMode === 'white' ? SPECTRUM_RAYS : [MONO_RAYS[this.laserMode]];

    const screenPlaneX = this.screenX + 0.02;
    const prismVerts = this.getPrismVerticesXZ();
    const prismEdges: [THREE.Vector2, THREE.Vector2][] = [
      [prismVerts[0], prismVerts[1]],
      [prismVerts[1], prismVerts[2]],
      [prismVerts[2], prismVerts[0]],
    ];

    this.totalInternalReflection = false;

    // 1. Multi-ray vertical bundle through Lens (shows convergence/divergence clearly)
    const verticalOffsets = this.prismEnabled ? [0] : [-0.024, 0, 0.024];
    const mainSpec = raySpecs[Math.floor(raySpecs.length / 2)];

    if (!this.prismEnabled) {
      // Pure lens beam propagation onto screen
      const beamColor = this.laserMode === 'white' ? 0xf8fafc : mainSpec.color;
      for (const yOff of verticalOffsets) {
        const start = new THREE.Vector3(this.laserExitX, this.beamY + yOff, 0);
        if (this.lensType === 'none') {
          const end = new THREE.Vector3(screenPlaneX, this.beamY + yOff, 0);
          this.addBeamSegment(start, end, beamColor);
          this.addSpot(end, beamColor);
          this.lastSpotSizeMm = 24;
        } else {
          const atLens = new THREE.Vector3(this.lensX, this.beamY + yOff, 0);
          this.addBeamSegment(start, atLens, beamColor);

          const fSigned = this.lensType === 'convex' ? this.focalLength : -this.focalLength;
          const slopeY = -yOff / fSigned;
          const dxToScreen = screenPlaneX - this.lensX;
          const endY = this.beamY + yOff + slopeY * dxToScreen;
          const end = new THREE.Vector3(screenPlaneX, THREE.MathUtils.clamp(endY, 0.07, 0.34), 0);
          this.addBeamSegment(atLens, end, beamColor);
          this.addSpot(end, beamColor);

          if (yOff > 0) {
            this.lastSpotSizeMm = Math.abs(endY - this.beamY) * 1000 * 2;
          }
        }
      }
      this.lastDeviationDeg = 0;
      return;
    }

    // 2. Prism + Dispersion Optics (exact Snell's law in XZ plane, plus optional lens focusing in Y)
    for (let idx = 0; idx < raySpecs.length; idx++) {
      const spec = raySpecs[idx];
      const yStart = this.beamY;
      const start = new THREE.Vector3(this.laserExitX, yStart, 0);

      const ro = new THREE.Vector2(this.laserExitX, 0);
      const rd = new THREE.Vector2(1, 0);

      // Find entry edge on prism
      let bestHit: { t: number; point: THREE.Vector2; normal: THREE.Vector2; edgeIdx: number } | null = null;
      prismEdges.forEach(([a, b], eIdx) => {
        const hit = this.intersectRaySegmentXZ(ro, rd, a, b);
        if (hit && (!bestHit || hit.t < bestHit.t)) {
          bestHit = { ...hit, edgeIdx: eIdx };
        }
      });

      if (!bestHit) {
        const end = new THREE.Vector3(screenPlaneX, yStart, 0);
        this.addBeamSegment(start, end, spec.color);
        this.addSpot(end, spec.color);
        continue;
      }

      const hit1: { t: number; point: THREE.Vector2; normal: THREE.Vector2; edgeIdx: number } = bestHit;
      const pEnter = new THREE.Vector3(hit1.point.x, yStart, hit1.point.y);
      // Draw incoming beam once (white if white mode)
      if (idx === 0) {
        this.addBeamSegment(start, pEnter, this.laserMode === 'white' ? 0xf8fafc : spec.color, 0.0026);
      }

      // Refract into glass (n1 = 1.0 -> n2 = spec.nFlint)
      const dirIn = this.refract2D(rd, hit1.normal, 1.0 / spec.nFlint);
      if (!dirIn) continue;

      // Find exit face from inside prism
      let exitHit: { t: number; point: THREE.Vector2; normal: THREE.Vector2 } | null = null;
      prismEdges.forEach(([a, b], eIdx) => {
        if (eIdx === hit1.edgeIdx) return;
        const hit = this.intersectRaySegmentXZ(hit1.point, dirIn, a, b, 0.002);
        if (hit && (!exitHit || hit.t < exitHit.t)) {
          exitHit = hit;
        }
      });

      if (!exitHit) continue;
      const hit2: { t: number; point: THREE.Vector2; normal: THREE.Vector2 } = exitHit;
      const pExit = new THREE.Vector3(hit2.point.x, yStart, hit2.point.y);
      this.addBeamSegment(pEnter, pExit, spec.color, 0.0018);

      // Refract out into air (n1 = spec.nFlint -> n2 = 1.0)
      const dirOut = this.refract2D(dirIn, hit2.normal, spec.nFlint / 1.0);
      if (!dirOut) {
        // Total internal reflection inside prism!
        this.totalInternalReflection = true;
        const nOut = hit2.normal;
        const dot = dirIn.dot(nOut);
        const reflected = dirIn.clone().addScaledVector(nOut, -2 * dot).normalize();
        const pTir = pExit.clone().add(new THREE.Vector3(reflected.x * 0.14, 0, reflected.y * 0.14));
        this.addBeamSegment(pExit, pTir, spec.color, 0.0018);
        continue;
      }

      if (idx === Math.floor(raySpecs.length / 2)) {
        this.lastDeviationDeg = Math.abs((Math.atan2(dirOut.y, dirOut.x) * 180) / Math.PI);
        if (showVectors) {
          this.drawNormalHelper(pEnter, hit1.normal);
          this.drawNormalHelper(pExit, hit2.normal);
        }
      }

      // Trace outgoing ray to target screen (x = screenPlaneX) or side bound
      const tx = dirOut.x > 0.05 ? (screenPlaneX - hit2.point.x) / dirOut.x : 0.45;
      const tEnd = THREE.MathUtils.clamp(tx, 0.05, 0.65);
      const pEnd = new THREE.Vector3(
        hit2.point.x + dirOut.x * tEnd,
        yStart,
        hit2.point.y + dirOut.y * tEnd,
      );
      this.addBeamSegment(pExit, pEnd, spec.color, 0.002);
      this.addSpot(pEnd, spec.color, 0.0065);
    }
  }

  private drawNormalHelper(point: THREE.Vector3, n2d: THREE.Vector2): void {
    const n3 = new THREE.Vector3(n2d.x, 0, n2d.y).normalize();
    const pts = [point.clone().addScaledVector(n3, -0.06), point.clone().addScaledVector(n3, 0.06)];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x94a3b8 }));
    this.normalContainer.add(line);
  }

  public getInteractiveHandles(): InteractiveHandle[] {
    const railPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(this.origin.y + 0.1));

    return [
      {
        mesh: this.laserSwitchMesh,
        stationId: 'optics',
        cursor: 'pointer',
        tooltip: 'Lazer quvvat tugmasi (Yoqish / O‘chirish)',
        onClick: () => {
          this.laserOn = !this.laserOn;
          this.sound.playSwitch(this.laserOn);
        },
      },
      {
        mesh: this.lensCarriage,
        stationId: 'optics',
        cursor: 'grab',
        tooltip: 'Linza aravachasi — rels bo‘ylab suring',
        onDrag: (_hit, ray) => {
          const target = new THREE.Vector3();
          if (ray.intersectPlane(railPlane, target)) {
            this.lensX = THREE.MathUtils.clamp(target.x - this.origin.x, -0.48, 0.15);
          }
        },
      },
      {
        mesh: this.prismMesh,
        stationId: 'optics',
        cursor: 'grab',
        tooltip: 'Shisha prizma — burish burchagini o‘zgartiring',
        onDrag: (_hit, ray) => {
          const target = new THREE.Vector3();
          if (ray.intersectPlane(railPlane, target)) {
            const dz = target.z - this.origin.z;
            this.prismAngleDeg = THREE.MathUtils.clamp(dz * 140, -35, 35);
          }
        },
      },
    ];
  }

  public update(_dt: number, _elapsed: number, showVectors: boolean): void {
    const key = `${this.laserOn}|${this.laserMode}|${this.lensType}|${this.lensX.toFixed(4)}|${this.focalLength.toFixed(3)}|${this.prismEnabled}|${this.prismAngleDeg.toFixed(2)}|${showVectors}`;
    if (key === this.lastOpticsKey) return;
    this.lastOpticsKey = key;
    this.rebuildOpticalPaths(showVectors);
  }

  public getSnapshot(): StationSnapshot {
    const distToScreen = this.screenX - this.lensX;
    return {
      hint: 'Linzani rels bo‘ylab suring yoki prizmani burib ko‘ring. Yuqori paneldan "Qorong‘i xona" rejimini yoqsangiz lazer juda yorqin ko‘rinadi!',
      telemetry: [
        { label: 'Lazer holati', value: this.laserOn ? 'YONIQ' : 'O‘CHIQ', highlight: this.laserOn },
        {
          label: 'Burilish burchagi (δ)',
          value: this.prismEnabled ? (this.totalInternalReflection ? 'TIR!' : this.lastDeviationDeg.toFixed(1)) : '0.0',
          unit: this.totalInternalReflection ? '' : '°',
          highlight: true,
        },
        { label: 'Prizma burilishi', value: `${this.prismAngleDeg.toFixed(0)}`, unit: '°' },
        { label: 'Fokus masofasi (f)', value: `${(this.lensType === 'concave' ? -this.focalLength : this.focalLength).toFixed(2)}`, unit: 'm' },
        { label: 'Linza — Ekran (d)', value: distToScreen.toFixed(2), unit: 'm' },
        { label: 'Nur dog‘i diametri', value: this.prismEnabled ? 'Dispersiya' : this.lastSpotSizeMm.toFixed(1), unit: this.prismEnabled ? '' : 'mm' },
      ],
      controls: [
        {
          id: 'laserOn',
          type: 'toggle',
          label: 'Lazer / Nur manbai',
          value: this.laserOn,
        },
        {
          id: 'laserMode',
          type: 'button-group',
          label: 'Yorug‘lik turi',
          value: this.laserMode,
          options: [
            { value: 'white', label: 'Oq (Spektr)' },
            { value: 'red', label: 'Qizil 632nm' },
            { value: 'green', label: 'Yashil 532nm' },
          ],
        },
        {
          id: 'prismEnabled',
          type: 'toggle',
          label: 'Flint shisha prizma',
          value: this.prismEnabled,
        },
        {
          id: 'prismAngle',
          type: 'slider',
          label: 'Prizma burchagi',
          value: this.prismAngleDeg,
          min: -35,
          max: 35,
          step: 1,
          unit: '°',
        },
        {
          id: 'lensType',
          type: 'button-group',
          label: 'Linza turi',
          value: this.lensType,
          options: [
            { value: 'convex', label: 'Yig‘uvchi' },
            { value: 'concave', label: 'Sochuvchi' },
            { value: 'none', label: 'Yo‘q' },
          ],
        },
        {
          id: 'lensX',
          type: 'slider',
          label: 'Linza o‘rni (relsda)',
          value: this.lensX,
          min: -0.48,
          max: 0.15,
          step: 0.01,
          unit: 'm',
        },
        {
          id: 'focalLength',
          type: 'slider',
          label: 'Fokus masofasi |f|',
          value: this.focalLength,
          min: 0.2,
          max: 0.8,
          step: 0.02,
          unit: 'm',
        },
      ],
    };
  }

  public handleControl(id: string, value: number | boolean | string): void {
    if (id === 'laserOn') {
      this.laserOn = Boolean(value);
      this.sound.playSwitch(this.laserOn);
    } else if (id === 'laserMode') {
      this.laserMode = value as LaserMode;
      this.sound.playClick(680);
    } else if (id === 'prismEnabled') {
      this.prismEnabled = Boolean(value);
      this.sound.playSwitch(this.prismEnabled);
    } else if (id === 'prismAngle') {
      this.prismAngleDeg = Number(value);
    } else if (id === 'lensType') {
      this.lensType = value as LensType;
      this.sound.playClick(580);
    } else if (id === 'lensX') {
      this.lensX = Number(value);
    } else if (id === 'focalLength') {
      this.focalLength = Number(value);
    }
  }
}
