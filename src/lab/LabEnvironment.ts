import * as THREE from 'three';
import {
  BENCH_POSITIONS,
  BENCH_TOP_Y,
  ROOM_DEPTH,
  ROOM_HEIGHT,
  ROOM_WIDTH,
} from './constants';
import {
  createChalkboardTexture,
  createConstantsPosterTexture,
  createLabFloorTextures,
  createLaserSafetySignTexture,
  createOakWoodTextures,
  createWallTexture,
} from './ProceduralTextures';
import { LightingMode } from '../types';
import logoUrl from '../../logo.jpg';

export interface LabLightingRig {
  ambient: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  ceilingFixtures: { emissiveMat: THREE.MeshStandardMaterial; light: THREE.PointLight }[];
  deskLamps: { bulbMat: THREE.MeshStandardMaterial; spot: THREE.SpotLight }[];
  windowBackdropMat: THREE.MeshBasicMaterial;
  setMode: (mode: LightingMode, scene: THREE.Scene) => void;
}

export class LabEnvironment {
  public readonly group = new THREE.Group();
  public readonly lighting: LabLightingRig;
  private clockHourHand!: THREE.Mesh;
  private clockMinuteHand!: THREE.Mesh;
  private clockSecondHand!: THREE.Mesh;

  private woodTextures = createOakWoodTextures();

  constructor(scene: THREE.Scene) {
    this.buildFloorAndCeiling();
    this.buildWallsAndWindows();
    this.buildChalkboardAndPosters();
    this.buildWallClock();
    this.buildStorageRackAndGlassware();
    this.buildSinkAndSafetyGear();

    const deskLamps: { bulbMat: THREE.MeshStandardMaterial; spot: THREE.SpotLight }[] = [];
    const benches = [
      { pos: BENCH_POSITIONS.mechanics, lampSide: -1, hasRiser: false },
      { pos: BENCH_POSITIONS.circuits, lampSide: 1, hasRiser: true },
      { pos: BENCH_POSITIONS.optics, lampSide: -1, hasRiser: false },
      { pos: BENCH_POSITIONS.thermo, lampSide: 1, hasRiser: false },
    ];

    for (const b of benches) {
      const bench = this.createWorkbench(b.pos.x, b.pos.z, b.lampSide, b.hasRiser);
      this.group.add(bench.group);
      deskLamps.push(bench.lamp);
    }

    // Lab stools near the front benches
    this.group.add(this.createLabStool(-2.15, 1.72));
    this.group.add(this.createLabStool(2.15, 1.72));

    this.lighting = this.setupLighting(scene, deskLamps);
    scene.add(this.group);
  }

  private buildFloorAndCeiling(): void {
    const floorTex = createLabFloorTextures();
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex.map,
      roughnessMap: floorTex.roughnessMap,
      roughness: 0.48,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_WIDTH, ROOM_DEPTH), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Anti-fatigue rubber mats in front of each bench
    const matGeo = new THREE.BoxGeometry(1.45, 0.014, 0.54);
    const matMat = new THREE.MeshStandardMaterial({ color: 0x171c24, roughness: 0.88, metalness: 0.04 });
    for (const pos of Object.values(BENCH_POSITIONS)) {
      const mat = new THREE.Mesh(matGeo, matMat);
      mat.position.set(pos.x, 0.007, pos.z + 0.78);
      mat.receiveShadow = true;
      this.group.add(mat);
    }

    // Ceiling
    const ceilingMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.9,
      metalness: 0.02,
    });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_WIDTH, ROOM_DEPTH), ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = ROOM_HEIGHT;
    this.group.add(ceiling);

    // Exposed dark steel structural ceiling beams
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x2a3342, roughness: 0.55, metalness: 0.65 });
    for (let z = -2.6; z <= 2.7; z += 2.6) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(ROOM_WIDTH, 0.16, 0.14), beamMat);
      beam.position.set(0, ROOM_HEIGHT - 0.08, z);
      beam.castShadow = true;
      this.group.add(beam);
    }
  }

  private buildWallsAndWindows(): void {
    const wallTex = createWallTexture();
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.82,
      metalness: 0.02,
    });

    const halfW = ROOM_WIDTH / 2;
    const halfD = ROOM_DEPTH / 2;

    // Back wall (Chalkboard wall)
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_WIDTH, ROOM_HEIGHT), wallMat);
    backWall.position.set(0, ROOM_HEIGHT / 2, -halfD);
    backWall.receiveShadow = true;
    this.group.add(backWall);

    // Front entrance wall (behind overview camera)
    const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_WIDTH, ROOM_HEIGHT), wallMat);
    frontWall.rotation.y = Math.PI;
    frontWall.position.set(0, ROOM_HEIGHT / 2, halfD);
    frontWall.receiveShadow = true;
    this.group.add(frontWall);

    // Double laboratory entrance door on front wall
    const doorGroup = new THREE.Group();
    doorGroup.position.set(0, 0, halfD - 0.04);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.5 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.2 });
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.35, 0.08), frameMat);
    doorFrame.position.y = 1.175;
    doorGroup.add(doorFrame);
    const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.25, 0.09), doorMat);
    doorLeaf.position.y = 1.125;
    doorGroup.add(doorLeaf);
    const doorWindowMat = new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.35,
      roughness: 0.1,
    });
    for (const sx of [-0.38, 0.38]) {
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.1), doorWindowMat);
      pane.position.set(sx, 1.55, 0);
      doorGroup.add(pane);
    }
    this.group.add(doorGroup);

    // Right wall (solid + equipment rack)
    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_DEPTH, ROOM_HEIGHT), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(halfW, ROOM_HEIGHT / 2, 0);
    rightWall.receiveShadow = true;
    this.group.add(rightWall);

    // Left wall with two window openings (built from wall segments around windows)
    const leftGroup = new THREE.Group();
    leftGroup.position.set(-halfW, 0, 0);
    leftGroup.rotation.y = Math.PI / 2;

    // Lower wall below sill (y: 0..1.05)
    const lowerWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_DEPTH, 1.05), wallMat);
    lowerWall.position.set(0, 0.525, 0);
    lowerWall.receiveShadow = true;
    leftGroup.add(lowerWall);

    // Upper wall above windows (y: 2.95..ROOM_HEIGHT)
    const upperH = ROOM_HEIGHT - 2.95;
    const upperWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_DEPTH, upperH), wallMat);
    upperWall.position.set(0, 2.95 + upperH / 2, 0);
    upperWall.receiveShadow = true;
    leftGroup.add(upperWall);

    // Wall pillars between and beside the 2 windows
    // Window 1 centered at xLocal = -1.65 (width 2.0), Window 2 at xLocal = +1.65 (width 2.0)
    const endPillarW = halfD - 2.65;
    const endPillarCenter = 2.65 + endPillarW / 2;
    const pillarSpecs = [
      { x: -endPillarCenter, w: endPillarW },
      { x: 0.0, w: 1.3 },
      { x: endPillarCenter, w: endPillarW },
    ];
    for (const p of pillarSpecs) {
      const pillar = new THREE.Mesh(new THREE.PlaneGeometry(p.w, 1.9), wallMat);
      pillar.position.set(p.x, 2.0, 0);
      pillar.receiveShadow = true;
      leftGroup.add(pillar);
    }

    // Industrial steel window frames, sills, mullions, and glass
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.18,
      roughness: 0.06,
      metalness: 0.05,
    });

    for (const wx of [-1.65, 1.65]) {
      const win = new THREE.Group();
      win.position.set(wx, 2.0, 0);

      const sill = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.06, 0.24), steelMat);
      sill.position.set(0, -0.95, 0.08);
      win.add(sill);

      const topBar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.06, 0.12), steelMat);
      topBar.position.set(0, 0.95, 0.02);
      win.add(topBar);

      for (const sx of [-1.0, 0, 1.0]) {
        const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.9, 0.09), steelMat);
        vBar.position.set(sx, 0, 0.02);
        win.add(vBar);
      }
      const midBar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.04, 0.07), steelMat);
      midBar.position.set(0, 0.15, 0.02);
      win.add(midBar);

      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.98, 1.88), glassMat);
      pane.position.z = -0.02;
      win.add(pane);

      leftGroup.add(win);
    }

    this.group.add(leftGroup);

    // Baseboard trim around room
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const baseBack = new THREE.Mesh(new THREE.BoxGeometry(ROOM_WIDTH, 0.1, 0.03), baseMat);
    baseBack.position.set(0, 0.05, -halfD + 0.015);
    this.group.add(baseBack);

    const baseLeft = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, ROOM_DEPTH), baseMat);
    baseLeft.position.set(-halfW + 0.015, 0.05, 0);
    this.group.add(baseLeft);

    const baseRight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, ROOM_DEPTH), baseMat);
    baseRight.position.set(halfW - 0.015, 0.05, 0);
    this.group.add(baseRight);

    // Galvanized electrical conduit pipes on back and right walls
    const conduitMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.85 });
    for (const xPos of [-3.6, 3.6]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, ROOM_HEIGHT - 0.4, 10), conduitMat);
      pipe.position.set(xPos, (ROOM_HEIGHT - 0.4) / 2, -halfD + 0.03);
      this.group.add(pipe);
    }
  }

  private buildChalkboardAndPosters(): void {
    const zWall = -ROOM_DEPTH / 2 + 0.03;

    // Chalkboard
    const boardGroup = new THREE.Group();
    boardGroup.position.set(0, 1.86, zWall);

    const boardMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.45, 1.38),
      new THREE.MeshStandardMaterial({ map: createChalkboardTexture(), roughness: 0.86, metalness: 0.02 }),
    );
    boardMesh.position.z = 0.022;
    boardGroup.add(boardMesh);

    const oakFrameMat = new THREE.MeshStandardMaterial({
      map: this.woodTextures.map,
      roughness: 0.55,
      metalness: 0.05,
    });
    const frameH = new THREE.Mesh(new THREE.BoxGeometry(3.58, 0.06, 0.05), oakFrameMat);
    frameH.position.y = 0.72;
    boardGroup.add(frameH);

    const tray = new THREE.Mesh(new THREE.BoxGeometry(3.58, 0.06, 0.14), oakFrameMat);
    tray.position.set(0, -0.72, 0.045);
    tray.castShadow = true;
    boardGroup.add(tray);

    for (const sx of [-1.755, 1.755]) {
      const sideFrame = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.46, 0.05), oakFrameMat);
      sideFrame.position.x = sx;
      boardGroup.add(sideFrame);
    }

    // Chalk sticks & eraser on tray
    const chalkColors = [0xf8fafc, 0xfef08a, 0x7dd3fc];
    chalkColors.forEach((col, i) => {
      const chalk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 0.07, 10),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.95 }),
      );
      chalk.rotation.z = Math.PI / 2;
      chalk.position.set(-0.85 + i * 0.12, -0.68, 0.07);
      boardGroup.add(chalk);
    });

    const eraser = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.036, 0.055),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 }),
    );
    eraser.position.set(0.55, -0.675, 0.07);
    boardGroup.add(eraser);

    this.group.add(boardGroup);

    // 3D Backlit Architectural Logo Plaque ("TURON 1995") mounted above chalkboard
    this.buildLogoPlaqueAboveBoard(zWall, oakFrameMat);

    // Physical Constants Poster (Left of Chalkboard)
    const posterFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 1.22, 0.025),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
    );
    posterFrame.position.set(-2.55, 1.9, zWall);
    this.group.add(posterFrame);

    const poster = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 1.16),
      new THREE.MeshStandardMaterial({ map: createConstantsPosterTexture(), roughness: 0.65 }),
    );
    poster.position.set(-2.55, 1.9, zWall + 0.014);
    this.group.add(poster);

    // Safety Warning Sign (Right of Chalkboard)
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.5),
      new THREE.MeshStandardMaterial({ map: createLaserSafetySignTexture(), roughness: 0.5 }),
    );
    sign.position.set(2.52, 1.66, zWall + 0.01);
    this.group.add(sign);
  }

  private buildLogoPlaqueAboveBoard(zWall: number, oakFrameMat: THREE.Material): void {
    const plaqueGroup = new THREE.Group();
    plaqueGroup.position.set(0, 3.04, zWall);

    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.9 });
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.5 });

    // Subtle warm-blue LED halo panel behind frame
    const haloPanel = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.74, 0.012),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.75,
        roughness: 0.4,
      }),
    );
    haloPanel.position.z = 0.002;
    plaqueGroup.add(haloPanel);

    // Outer stepped oak backing frame
    const outerFrame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.7, 0.028), oakFrameMat);
    outerFrame.position.z = 0.016;
    outerFrame.castShadow = true;
    plaqueGroup.add(outerFrame);

    // Inner dark metallic bezel
    const innerBezel = new THREE.Mesh(new THREE.BoxGeometry(0.69, 0.63, 0.032), slateMat);
    innerBezel.position.z = 0.018;
    plaqueGroup.add(innerBezel);

    // Crisp logo.jpg canvas texture mounted inside the bezel
    const logoTex = new THREE.TextureLoader().load(logoUrl);
    logoTex.colorSpace = THREE.SRGBColorSpace;
    logoTex.anisotropy = 8;

    const logoFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.64, 0.58),
      new THREE.MeshStandardMaterial({
        map: logoTex,
        roughness: 0.32,
        metalness: 0.04,
      }),
    );
    logoFace.position.z = 0.036;
    plaqueGroup.add(logoFace);

    // Thin anti-reflective protective glass front & 4 brass corner standoff pins
    const glassCover = new THREE.Mesh(
      new THREE.PlaneGeometry(0.66, 0.6),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.08,
        roughness: 0.06,
        metalness: 0.05,
      }),
    );
    glassCover.position.z = 0.042;
    plaqueGroup.add(glassCover);

    for (const sx of [-0.31, 0.31]) {
      for (const sy of [-0.28, 0.28]) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.016, 12), brassMat);
        pin.rotation.x = Math.PI / 2;
        pin.position.set(sx, sy, 0.041);
        plaqueGroup.add(pin);
      }
    }

    // Flanking symmetrical brushed-brass architectural trim wings
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.024, 0.018), brassMat);
      wing.position.set(side * 0.74, 0, 0.012);
      plaqueGroup.add(wing);

      const endCap = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.058, 0.024), slateMat);
      endCap.position.set(side * 1.07, 0, 0.014);
      plaqueGroup.add(endCap);
    }

    // Brass gallery picture lamp mounted above plaque
    const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 12), brassMat);
    lampArm.rotation.x = Math.PI / 2;
    lampArm.position.set(0, 0.38, 0.07);
    plaqueGroup.add(lampArm);

    const lampHood = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.36, 16), brassMat);
    lampHood.rotation.z = Math.PI / 2;
    lampHood.position.set(0, 0.38, 0.14);
    plaqueGroup.add(lampHood);

    const lampStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.018),
      new THREE.MeshBasicMaterial({ color: 0xfffbeb }),
    );
    lampStrip.rotation.x = Math.PI / 2.6;
    lampStrip.position.set(0, 0.363, 0.135);
    plaqueGroup.add(lampStrip);

    const plaqueLight = new THREE.PointLight(0xfff5e0, 0.85, 2.2, 1.8);
    plaqueLight.position.set(0, 0.32, 0.22);
    plaqueGroup.add(plaqueLight);

    this.group.add(plaqueGroup);
  }

  private buildWallClock(): void {
    const clockGroup = new THREE.Group();
    clockGroup.position.set(2.52, 2.58, -ROOM_DEPTH / 2 + 0.03);

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.05, 36),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.75 }),
    );
    rim.rotation.x = Math.PI / 2;
    clockGroup.add(rim);

    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.21, 36),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }),
    );
    face.position.z = 0.027;
    clockGroup.add(face);

    // Hour tick marks
    const tickMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.01, i % 3 === 0 ? 0.032 : 0.018, 0.004), tickMat);
      tick.position.set(Math.sin(ang) * 0.175, Math.cos(ang) * 0.175, 0.029);
      tick.rotation.z = -ang;
      clockGroup.add(tick);
    }

    const handMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const hourGeo = new THREE.BoxGeometry(0.014, 0.11, 0.005);
    hourGeo.translate(0, 0.045, 0);
    this.clockHourHand = new THREE.Mesh(hourGeo, handMat);
    this.clockHourHand.position.z = 0.033;
    clockGroup.add(this.clockHourHand);

    const minGeo = new THREE.BoxGeometry(0.01, 0.155, 0.005);
    minGeo.translate(0, 0.068, 0);
    this.clockMinuteHand = new THREE.Mesh(minGeo, handMat);
    this.clockMinuteHand.position.z = 0.036;
    clockGroup.add(this.clockMinuteHand);

    const secGeo = new THREE.BoxGeometry(0.005, 0.17, 0.004);
    secGeo.translate(0, 0.072, 0);
    this.clockSecondHand = new THREE.Mesh(secGeo, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    this.clockSecondHand.position.z = 0.039;
    clockGroup.add(this.clockSecondHand);

    this.group.add(clockGroup);
  }

  private buildStorageRackAndGlassware(): void {
    const rack = new THREE.Group();
    rack.position.set(ROOM_WIDTH / 2 - 0.34, 0, -0.35);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.7 });
    const shelfMat = new THREE.MeshStandardMaterial({
      map: this.woodTextures.map,
      roughness: 0.6,
    });

    // 4 vertical steel posts
    for (const sx of [-0.22, 0.22]) {
      for (const sz of [-1.05, 1.05]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.25, 0.04), frameMat);
        post.position.set(sx, 1.125, sz);
        post.castShadow = true;
        rack.add(post);
      }
    }

    const shelfHeights = [0.22, 0.82, 1.42, 2.02];
    for (const sy of shelfHeights) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.035, 2.14), shelfMat);
      plank.position.set(0, sy, 0);
      plank.castShadow = true;
      plank.receiveShadow = true;
      rack.add(plank);
    }

    // Glassware & flasks on shelf 2 & 3
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.55,
      ior: 1.47,
    });

    const liquids = [0x0ea5e9, 0x10b981, 0xf59e0b, 0xec4899];
    liquids.forEach((col, i) => {
      const flask = this.createErlenmeyerFlask(glassMat, col);
      flask.position.set(-0.04, 1.438, -0.75 + i * 0.28);
      rack.add(flask);
    });

    // Graduated cylinders & reagent bottles
    for (let i = 0; i < 3; i++) {
      const bottle = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.16, 18), glassMat);
      body.position.y = 0.08;
      bottle.add(body);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.028, 0.04, 16),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 }),
      );
      cap.position.y = 0.18;
      bottle.add(cap);
      const liq = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.044, 0.09, 16),
        new THREE.MeshStandardMaterial({ color: liquids[(i + 1) % liquids.length], roughness: 0.2 }),
      );
      liq.position.y = 0.05;
      bottle.add(liq);
      bottle.position.set(0.02, 2.038, -0.6 + i * 0.26);
      rack.add(bottle);
    }

    // Copper wire spools & physics books on lower shelf
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xb87333, roughness: 0.3, metalness: 0.85 });
    for (let i = 0; i < 2; i++) {
      const spool = new THREE.Group();
      const flangeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
      const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.015, 20), flangeMat);
      const b2 = b1.clone();
      b1.position.y = 0.008;
      b2.position.y = 0.12;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.105, 20), copperMat);
      core.position.y = 0.064;
      spool.add(b1, b2, core);
      spool.position.set(0, 0.838, 0.45 + i * 0.25);
      rack.add(spool);
    }

    const bookColors = [0x1d4ed8, 0x991b1b, 0x065f46, 0x7c2d12, 0x3730a3];
    bookColors.forEach((col, i) => {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.28, 0.042),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.72 }),
      );
      book.position.set(0, 0.98, -0.78 + i * 0.055);
      rack.add(book);
    });

    this.group.add(rack);
  }

  private createErlenmeyerFlask(glassMat: THREE.Material, liquidColor: number): THREE.Group {
    const g = new THREE.Group();
    const pts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.065, 0),
      new THREE.Vector2(0.068, 0.02),
      new THREE.Vector2(0.022, 0.14),
      new THREE.Vector2(0.022, 0.19),
      new THREE.Vector2(0.028, 0.196),
    ];
    const flaskGeo = new THREE.LatheGeometry(pts, 24);
    const flask = new THREE.Mesh(flaskGeo, glassMat);
    g.add(flask);

    const liqPts = [
      new THREE.Vector2(0.001, 0.005),
      new THREE.Vector2(0.058, 0.005),
      new THREE.Vector2(0.042, 0.065),
      new THREE.Vector2(0.001, 0.065),
    ];
    const liq = new THREE.Mesh(
      new THREE.LatheGeometry(liqPts, 20),
      new THREE.MeshStandardMaterial({ color: liquidColor, roughness: 0.15, transparent: true, opacity: 0.85 }),
    );
    g.add(liq);
    return g;
  }

  private buildSinkAndSafetyGear(): void {
    // Ceramic laboratory sink cabinet against left wall (rear corner)
    const sinkGroup = new THREE.Group();
    sinkGroup.position.set(-ROOM_WIDTH / 2 + 0.38, 0, -3.45);

    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.84, 1.02),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }),
    );
    cabinet.position.y = 0.42;
    cabinet.castShadow = true;
    sinkGroup.add(cabinet);

    const basin = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.08, 0.88),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25 }),
    );
    basin.position.set(0.02, 0.88, 0);
    sinkGroup.add(basin);

    const innerBasin = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.03, 0.62),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3 }),
    );
    innerBasin.position.set(0.03, 0.908, 0);
    sinkGroup.add(innerBasin);

    // Chrome gooseneck faucet
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.15, metalness: 0.95 });
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.18, 0.91, 0),
      new THREE.Vector3(-0.18, 1.15, 0),
      new THREE.Vector3(-0.08, 1.21, 0),
      new THREE.Vector3(-0.02, 1.12, 0),
    ]);
    const faucet = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.014, 10, false), chromeMat);
    sinkGroup.add(faucet);

    this.group.add(sinkGroup);

    // Wall-mounted Red Fire Extinguisher near back-right corner
    const extGroup = new THREE.Group();
    extGroup.position.set(ROOM_WIDTH / 2 - 0.16, 0.95, -3.85);

    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32, metalness: 0.35 });
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.48, 20), redMat);
    extGroup.add(tank);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), redMat);
    dome.position.y = 0.24;
    extGroup.add(dome);
    const valve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.09, 12),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.3 }),
    );
    valve.position.y = 0.35;
    extGroup.add(valve);

    this.group.add(extGroup);
  }

  private createWorkbench(
    x: number,
    z: number,
    lampSide: number,
    hasRiser: boolean,
  ): { group: THREE.Group; lamp: { bulbMat: THREE.MeshStandardMaterial; spot: THREE.SpotLight } } {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const width = 2.12;
    const depth = 0.96;
    const topThick = 0.055;

    // Solid oak tabletop
    const topMat = new THREE.MeshStandardMaterial({
      map: this.woodTextures.map,
      bumpMap: this.woodTextures.bumpMap,
      bumpScale: 0.004,
      roughness: 0.48,
      metalness: 0.04,
    });
    const tabletop = new THREE.Mesh(new THREE.BoxGeometry(width, topThick, depth), topMat);
    tabletop.position.y = BENCH_TOP_Y - topThick / 2;
    tabletop.castShadow = true;
    tabletop.receiveShadow = true;
    g.add(tabletop);

    // Phenolic edge trim
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
    const apron = new THREE.Mesh(new THREE.BoxGeometry(width - 0.14, 0.09, depth - 0.14), trimMat);
    apron.position.y = BENCH_TOP_Y - topThick - 0.045;
    apron.castShadow = true;
    g.add(apron);

    // Powder-coated steel legs
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.42, metalness: 0.65 });
    const legH = BENCH_TOP_Y - topThick;
    for (const lx of [-width / 2 + 0.09, width / 2 - 0.09]) {
      for (const lz of [-depth / 2 + 0.09, depth / 2 - 0.09]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.052, legH, 0.052), steelMat);
        leg.position.set(lx, legH / 2, lz);
        leg.castShadow = true;
        g.add(leg);
      }
      // Side stretcher bar
      const sideBar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, depth - 0.18), steelMat);
      sideBar.position.set(lx, 0.22, 0);
      g.add(sideBar);
    }

    // Back crossbar
    const backBar = new THREE.Mesh(new THREE.BoxGeometry(width - 0.18, 0.04, 0.04), steelMat);
    backBar.position.set(0, 0.22, -depth / 2 + 0.09);
    g.add(backBar);

    // Under-bench drawer unit on left side
    const drawerCab = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.66), steelMat);
    drawerCab.position.set(-width / 2 + 0.42, BENCH_TOP_Y - topThick - 0.23, 0.02);
    drawerCab.castShadow = true;
    g.add(drawerCab);

    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.28, metalness: 0.9 });
    for (const dy of [0.56, 0.72]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, 0.028), brassMat);
      handle.position.set(-width / 2 + 0.42, dy, 0.365);
      g.add(handle);
    }

    // Bench power strip at back edge
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.036, 0.065),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }),
    );
    strip.position.set(0, BENCH_TOP_Y + 0.018, -depth / 2 + 0.07);
    g.add(strip);

    const rocker = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.014, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.7 }),
    );
    rocker.position.set(-0.21, BENCH_TOP_Y + 0.038, -depth / 2 + 0.07);
    g.add(rocker);

    // Optional instrument riser shelf (for circuits bench oscilloscope & power supply)
    if (hasRiser) {
      const riserTop = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.028, 0.32), topMat);
      riserTop.position.set(-0.1, BENCH_TOP_Y + 0.22, -0.28);
      riserTop.castShadow = true;
      riserTop.receiveShadow = true;
      g.add(riserTop);
      for (const rx of [-0.76, 0.56]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.21, 0.26), steelMat);
        post.position.set(rx, BENCH_TOP_Y + 0.105, -0.28);
        g.add(post);
      }
    }

    // Articulated Desk Lamp
    const lamp = this.createDeskLamp(lampSide * (width / 2 - 0.15), -depth / 2 + 0.14, x, z);
    g.add(lamp.group);

    return { group: g, lamp: { bulbMat: lamp.bulbMat, spot: lamp.spot } };
  }

  private createDeskLamp(
    localX: number,
    localZ: number,
    benchX: number,
    benchZ: number,
  ): { group: THREE.Group; bulbMat: THREE.MeshStandardMaterial; spot: THREE.SpotLight } {
    const g = new THREE.Group();
    g.position.set(localX, BENCH_TOP_Y, localZ);

    const lampMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.75 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.85 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.025, 24), lampMetal);
    base.position.y = 0.0125;
    base.castShadow = true;
    g.add(base);

    const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.38, 12), lampMetal);
    arm1.position.set(0, 0.2, 0.05);
    arm1.rotation.x = 0.26;
    g.add(arm1);

    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 12), brass);
    joint.position.set(0, 0.38, 0.1);
    g.add(joint);

    const dirToCenter = localX < 0 ? 1 : -1;
    const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.32, 12), lampMetal);
    arm2.position.set(dirToCenter * 0.12, 0.48, 0.18);
    arm2.rotation.z = -dirToCenter * 0.85;
    arm2.rotation.x = 0.45;
    g.add(arm2);

    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.085, 0.13, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.7, side: THREE.DoubleSide }),
    );
    shade.position.set(dirToCenter * 0.22, 0.55, 0.24);
    shade.rotation.z = dirToCenter * 0.4;
    shade.rotation.x = 0.35;
    g.add(shade);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfde68a,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 14), bulbMat);
    bulb.position.set(dirToCenter * 0.22, 0.52, 0.25);
    g.add(bulb);

    const spot = new THREE.SpotLight(0xfff1d0, 2.4, 3.6, Math.PI / 3.2, 0.55, 1.4);
    spot.position.set(dirToCenter * 0.22, 0.51, 0.26);
    spot.target.position.set(-localX * 0.35, 0.02, 0.35);
    g.add(spot);
    g.add(spot.target);

    // Unused benchX/benchZ kept clean for future shadow tuning if needed
    void benchX;
    void benchZ;

    return { group: g, bulbMat, spot };
  }

  private createLabStool(x: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const chrome = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.2, metalness: 0.92 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.48, 16), chrome);
    stem.position.y = 0.29;
    g.add(stem);

    const footRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.011, 10, 28), chrome);
    footRing.rotation.x = Math.PI / 2;
    footRing.position.y = 0.2;
    g.add(footRing);

    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.24), chrome);
      leg.position.set(Math.sin(ang) * 0.12, 0.04, Math.cos(ang) * 0.12);
      leg.rotation.y = ang;
      leg.rotation.x = 0.2;
      g.add(leg);
    }

    const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.18, 0.075, 28), seatMat);
    cushion.position.y = 0.56;
    cushion.castShadow = true;
    g.add(cushion);

    return g;
  }

  private setupLighting(
    scene: THREE.Scene,
    deskLamps: { bulbMat: THREE.MeshStandardMaterial; spot: THREE.SpotLight }[],
  ): LabLightingRig {
    const ambient = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.65);
    scene.add(ambient);

    const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
    sunLight.position.set(-7.5, 4.8, 2.2);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 20;
    sunLight.shadow.camera.left = -5.5;
    sunLight.shadow.camera.right = 5.5;
    sunLight.shadow.camera.top = 4.5;
    sunLight.shadow.camera.bottom = -4.5;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    // Exterior window sky backdrop plane outside left wall
    const windowBackdropMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd });
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_DEPTH + 4, 6), windowBackdropMat);
    backdrop.rotation.y = Math.PI / 2;
    backdrop.position.set(-ROOM_WIDTH / 2 - 1.2, 2.2, 0);
    scene.add(backdrop);

    // 4 Suspended ceiling LED linear light fixtures
    const ceilingFixtures: { emissiveMat: THREE.MeshStandardMaterial; light: THREE.PointLight }[] = [];
    const fixturePositions: [number, number][] = [
      [-2.15, 0.85],
      [2.15, 0.85],
      [-2.15, -1.55],
      [2.15, -1.55],
    ];
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.7 });

    for (const [fx, fz] of fixturePositions) {
      const fixGroup = new THREE.Group();
      fixGroup.position.set(fx, ROOM_HEIGHT - 0.34, fz);

      const housing = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.05, 0.24), bodyMat);
      fixGroup.add(housing);

      const emissiveMat = new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0xe0f2fe,
        emissiveIntensity: 1.4,
      });
      const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.02, 0.2), emissiveMat);
      diffuser.position.y = -0.03;
      fixGroup.add(diffuser);

      for (const sx of [-0.62, 0.62]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 8), bodyMat);
        rod.position.set(sx, 0.17, 0);
        fixGroup.add(rod);
      }

      const pt = new THREE.PointLight(0xf0f9ff, 1.8, 7.5, 1.5);
      pt.position.set(0, -0.15, 0);
      fixGroup.add(pt);

      this.group.add(fixGroup);
      ceilingFixtures.push({ emissiveMat, light: pt });
    }

    const setMode = (mode: LightingMode, targetScene: THREE.Scene) => {
      if (mode === 'daylight') {
        targetScene.background = new THREE.Color(0x0c1322);
        ambient.intensity = 0.72;
        sunLight.intensity = 1.75;
        sunLight.color.setHex(0xfff7ed);
        windowBackdropMat.color.setHex(0xbae6fd);
        ceilingFixtures.forEach((f) => {
          f.light.intensity = 1.5;
          f.emissiveMat.emissiveIntensity = 1.2;
        });
        deskLamps.forEach((d) => {
          d.spot.intensity = 2.0;
          d.bulbMat.emissiveIntensity = 1.4;
        });
      } else if (mode === 'lab') {
        targetScene.background = new THREE.Color(0x080d18);
        ambient.intensity = 0.45;
        sunLight.intensity = 0.35;
        sunLight.color.setHex(0x93c5fd);
        windowBackdropMat.color.setHex(0x1e293b);
        ceilingFixtures.forEach((f) => {
          f.light.intensity = 2.6;
          f.emissiveMat.emissiveIntensity = 1.8;
        });
        deskLamps.forEach((d) => {
          d.spot.intensity = 2.9;
          d.bulbMat.emissiveIntensity = 2.0;
        });
      } else {
        // darkroom mode for dramatic laser optics & glowing oscilloscope
        targetScene.background = new THREE.Color(0x03050a);
        ambient.intensity = 0.16;
        sunLight.intensity = 0.08;
        windowBackdropMat.color.setHex(0x090f1d);
        ceilingFixtures.forEach((f) => {
          f.light.intensity = 0.18;
          f.emissiveMat.emissiveIntensity = 0.18;
        });
        deskLamps.forEach((d) => {
          d.spot.intensity = 1.1;
          d.bulbMat.emissiveIntensity = 0.9;
        });
      }
    };

    return { ambient, sunLight, ceilingFixtures, deskLamps, windowBackdropMat, setMode };
  }

  public update(): void {
    const now = new Date();
    const sec = now.getSeconds() + now.getMilliseconds() / 1000;
    const min = now.getMinutes() + sec / 60;
    const hr = (now.getHours() % 12) + min / 60;

    this.clockSecondHand.rotation.z = -(sec / 60) * Math.PI * 2;
    this.clockMinuteHand.rotation.z = -(min / 60) * Math.PI * 2;
    this.clockHourHand.rotation.z = -(hr / 12) * Math.PI * 2;
  }
}

