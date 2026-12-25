import * as THREE from 'three';
import { createGatePortalMaterial, createHaloGlowMaterial, createSearchlightMaterial } from './shaders';
import type { ProceduralTextureSet } from './textures';
import type { PlaneDef } from './types';

export interface PlayerCraftRig {
  group: THREE.Group;
  exhaustLeft: THREE.Mesh;
  exhaustRight: THREE.Mesh;
  exhaustCoreLeft: THREE.Mesh;
  exhaustCoreRight: THREE.Mesh;
  muzzleLeft: THREE.Mesh;
  muzzleRight: THREE.Mesh;
  muzzleCenter: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  shieldShell: THREE.Mesh;
  machCone: THREE.Mesh;
  thrusterLight: THREE.PointLight;
  wingtipTrailLeft: THREE.Object3D;
  wingtipTrailRight: THREE.Object3D;
}

export interface SolarGateRig {
  group: THREE.Group;
  innerRing: THREE.Mesh;
  haloGroup: THREE.Group;
  counterHalo: THREE.Group;
  glowMat: THREE.MeshStandardMaterial;
  portalMat: THREE.ShaderMaterial;
  coronaMat: THREE.ShaderMaterial;
}

export interface BridgeRig {
  group: THREE.Group;
  searchlights: THREE.Group[];
  beaconMat: THREE.MeshBasicMaterial;
  stripMat: THREE.MeshBasicMaterial;
}

export interface HunterRig {
  group: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  hullMat: THREE.MeshStandardMaterial;
  telegraphBeam: THREE.Mesh;
  telegraphRing: THREE.Mesh;
  thrusterCone: THREE.Mesh;
}

export interface ObeliskRig {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  beamPivot: THREE.Group;
  beamMat: THREE.MeshBasicMaterial;
  ringUpper: THREE.Mesh;
}

export interface ShardRig {
  group: THREE.Group;
  outerCage: THREE.Mesh;
  innerCore: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  orbitRing: THREE.Group;
}

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Generates an organic, jagged, stratified volcanic cliff spire with wide talus
 * base and terraced horizontal rock ledges (never a smooth straight cylinder).
 */
export function createCliffGeometry(seed = 1): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(3.2, 9.8, 1.0, 14, 12, false);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i); // 0..1 normalized height
    const vz = pos.getZ(i);
    const radial = Math.hypot(vx, vz);
    if (radial < 0.05) continue;

    const angle = Math.atan2(vz, vx);
    // Horizontal sedimentary strata shelves
    const strata = Math.sin(vy * 26.0 + seed * 3.1) * 0.14 + Math.cos(vy * 54.0 + seed) * 0.06;
    // Jagged angular basalt ridges around circumference
    const ridge =
      Math.sin(angle * 3.0 + seed * 2.0) * 0.24 +
      Math.cos(angle * 5.0 - vy * 5.0 + seed) * 0.18 +
      Math.sin(angle * 8.0 + vy * 12.0) * 0.09;
    // Deterministic surface roughness
    const crag = (hash3(vx * 0.8 + seed, vy * 4.0, vz * 0.8) - 0.5) * 0.28;
    // Dramatic flared talus foot near sea level
    const footFlare = vy < 0.25 ? Math.pow(1 - vy / 0.25, 2.0) * 0.48 : 0;

    // Subtle upper mesa overhang near crest
    const crown = vy > 0.86 ? -0.14 * ((vy - 0.86) / 0.14) : 0;

    const scaleR = Math.max(0.42, 1.0 + strata + ridge + crag + footFlare + crown);
    pos.setX(i, vx * scaleR);
    pos.setZ(i, vz * scaleR);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * 12-part dark anodized titanium Stealth Interceptor craft using real photoreal
 * panel-plated PBR texture, dual shock-diamond afterburners, and dynamic trail anchors.
 */
export function createPlayerCraft(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
  plane?: PlaneDef,
): PlayerCraftRig {
  const group = new THREE.Group();
  const hullColor = plane?.hullColor ?? 0x98a6bc;
  const trimColor = plane?.trimColor ?? 0xd99b42;
  const canopyColor = plane?.canopyColor ?? 0x182b3f;
  const plumeColor = plane?.plumeColor ?? 0x22d9ff;
  const plumeCoreColor = plane?.plumeCoreColor ?? 0xffe4ad;
  const boltColor = plane?.boltColor ?? 0x3ef8ff;
  const variant = plane?.id ?? 'vanguard';

  // Primary hull uses photoreal aero_hull_tex tinted subtly per unlockable jet livery
  const hullMat = new THREE.MeshStandardMaterial({
    color: hullColor,
    map: textures.hullMap,
    bumpMap: textures.hullBump,
    bumpScale: 0.055,
    roughness: variant === 'valkyrie-x' ? 0.18 : 0.25,
    metalness: variant === 'apex-nova' ? 0.88 : 0.82,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x141a24,
    roughness: 0.48,
    metalness: 0.68,
  });

  const brassMat = new THREE.MeshPhysicalMaterial({
    color: trimColor,
    roughness: 0.22,
    metalness: 0.94,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: canopyColor,
    roughness: 0.05,
    metalness: 0.28,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transmission: isSoftwareGl ? 0 : 0.42,
    transparent: true,
    opacity: isSoftwareGl ? 0.88 : 0.95,
    ior: 1.56,
  });

  const nozzleGlowMat = new THREE.MeshBasicMaterial({
    color: plumeCoreColor,
    toneMapped: false,
  });

  const outerPlumeMat = new THREE.MeshBasicMaterial({
    color: plumeColor,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const innerPlumeMat = new THREE.MeshBasicMaterial({
    color: plumeCoreColor,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  // 1. Sleek stealth chined fuselage
  const fuseShape = new THREE.Shape();
  fuseShape.moveTo(0, 3.6);
  fuseShape.lineTo(0.42, 1.3);
  fuseShape.lineTo(1.08, -0.8);
  fuseShape.lineTo(0.86, -2.05);
  fuseShape.lineTo(-0.86, -2.05);
  fuseShape.lineTo(-1.08, -0.8);
  fuseShape.lineTo(-0.42, 1.3);
  fuseShape.closePath();

  const fuseGeo = new THREE.ExtrudeGeometry(fuseShape, {
    depth: 0.48,
    bevelEnabled: true,
    bevelThickness: 0.16,
    bevelSize: 0.16,
    bevelSegments: 2,
  });
  fuseGeo.center();
  fuseGeo.rotateX(-Math.PI / 2);
  const fuselage = new THREE.Mesh(fuseGeo, hullMat);
  fuselage.castShadow = !isSoftwareGl;
  fuselage.receiveShadow = true;
  group.add(fuselage);

  // 2. Carbon rear heat-shield bulkhead & dorsal spine ridge
  const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.56, 0.42), carbonMat);
  bulkhead.position.set(0, 0.0, 2.02);
  group.add(bulkhead);

  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 3.8), carbonMat);
  spine.position.set(0, 0.4, 0.18);
  group.add(spine);

  const spineStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 3.3), brassMat);
  spineStrip.position.set(0, 0.54, 0.25);
  group.add(spineStrip);

  // 3. Smoked faceted stealth canopy
  const canopyGeo = new THREE.SphereGeometry(0.46, 16, 12);
  canopyGeo.scale(0.92, 0.62, 2.45);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.44, -0.45);
  group.add(canopy);

  // 4. Swept wings sculpted distinctly per unlockable plane silhouette
  const wingShape = new THREE.Shape();
  if (variant === 'solar-wasp') {
    // Aggressive forward-swept razor delta
    wingShape.moveTo(0, 1.35);
    wingShape.lineTo(3.7, 0.35);
    wingShape.lineTo(3.45, -0.65);
    wingShape.lineTo(0.25, -1.55);
  } else if (variant === 'valkyrie-x') {
    // Wide high-aspect interceptor wing
    wingShape.moveTo(0, 1.15);
    wingShape.lineTo(4.2, -0.45);
    wingShape.lineTo(4.1, -1.25);
    wingShape.lineTo(0.2, -1.55);
  } else if (variant === 'apex-nova') {
    // Futuristic crescent-blade flagship wing
    wingShape.moveTo(0, 1.55);
    wingShape.lineTo(2.4, 0.45);
    wingShape.lineTo(4.5, -1.15);
    wingShape.lineTo(3.9, -1.95);
    wingShape.lineTo(1.7, -1.1);
    wingShape.lineTo(0.2, -1.6);
  } else {
    // Classic Vanguard swept diamond-stealth wing
    wingShape.moveTo(0, 1.0);
    wingShape.lineTo(3.45, -0.95);
    wingShape.lineTo(3.55, -1.55);
    wingShape.lineTo(0.2, -1.45);
  }
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.06,
    bevelSegments: 1,
  });
  wingGeo.rotateX(-Math.PI / 2);

  const rWing = new THREE.Mesh(wingGeo, hullMat);
  rWing.position.set(0.55, -0.02, 0.35);
  rWing.rotation.z = variant === 'solar-wasp' ? -0.03 : -0.06;
  rWing.castShadow = !isSoftwareGl;
  group.add(rWing);

  const lWing = new THREE.Mesh(wingGeo, hullMat);
  lWing.scale.x = -1;
  lWing.position.set(-0.55, -0.02, 0.35);
  lWing.rotation.z = variant === 'solar-wasp' ? 0.03 : 0.06;
  lWing.castShadow = !isSoftwareGl;
  group.add(lWing);

  // Extra glowing wing-blade accents for unlockable tiers
  if (variant === 'valkyrie-x' || variant === 'apex-nova') {
    const finAccentMat = new THREE.MeshBasicMaterial({ color: boltColor, toneMapped: false });
    const arcGeo = new THREE.TorusGeometry(variant === 'apex-nova' ? 1.55 : 0.9, 0.06, 8, 22, Math.PI * 0.65);
    const dorsalHalo = new THREE.Mesh(arcGeo, finAccentMat);
    dorsalHalo.position.set(0, 0.85, 0.7);
    dorsalHalo.rotation.z = Math.PI * 0.175;
    group.add(dorsalHalo);
  }
  if (variant === 'apex-nova') {
    const centerPlume = new THREE.Mesh(new THREE.ConeGeometry(0.22, 2.4, 10, 1, true), outerPlumeMat);
    centerPlume.rotation.x = Math.PI / 2;
    centerPlume.position.set(0, 0.05, 3.85);
    group.add(centerPlume);
  }

  // 5. Burnished gold leading-edge intakes & trim bars
  const trimGeo = new THREE.BoxGeometry(3.05, 0.08, 0.13);
  const rTrim = new THREE.Mesh(trimGeo, brassMat);
  rTrim.position.set(2.15, -0.04, 0.45);
  rTrim.rotation.y = -0.5;
  group.add(rTrim);

  const lTrim = new THREE.Mesh(trimGeo, brassMat);
  lTrim.position.set(-2.15, -0.04, 0.45);
  lTrim.rotation.y = 0.5;
  group.add(lTrim);

  // 6. Forward swept canards
  const canardGeo = new THREE.BoxGeometry(1.25, 0.07, 0.46);
  const rCan = new THREE.Mesh(canardGeo, carbonMat);
  rCan.position.set(0.95, 0.02, -1.4);
  rCan.rotation.y = -0.38;
  group.add(rCan);

  const lCan = new THREE.Mesh(canardGeo, carbonMat);
  lCan.position.set(-0.95, 0.02, -1.4);
  lCan.rotation.y = 0.38;
  group.add(lCan);

  // 7. Twin canted F-22/F-35 stealth vertical stabilizers
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.85, 1.05);
  finShape.lineTo(1.28, 0.92);
  finShape.lineTo(0.75, 0);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.07, bevelEnabled: false });
  finGeo.rotateY(Math.PI / 2);

  const rFin = new THREE.Mesh(finGeo, carbonMat);
  rFin.position.set(1.02, 0.14, 1.85);
  rFin.rotation.z = -0.44;
  group.add(rFin);

  const lFin = new THREE.Mesh(finGeo, carbonMat);
  lFin.position.set(-1.08, 0.14, 1.85);
  lFin.rotation.z = 0.44;
  group.add(lFin);

  // 8. Sculpted vectoring afterburner nozzles
  const nozzlePts = [
    new THREE.Vector2(0.36, -0.9),
    new THREE.Vector2(0.46, -0.35),
    new THREE.Vector2(0.44, 0.55),
    new THREE.Vector2(0.34, 0.98),
    new THREE.Vector2(0.24, 0.98),
  ];
  const nozzleGeo = new THREE.LatheGeometry(nozzlePts, 16);
  nozzleGeo.rotateX(Math.PI / 2);

  const nacL = new THREE.Mesh(nozzleGeo, carbonMat);
  nacL.position.set(-0.66, -0.02, 1.86);
  group.add(nacL);

  const nacR = new THREE.Mesh(nozzleGeo, carbonMat);
  nacR.position.set(0.66, -0.02, 1.86);
  group.add(nacR);

  // 9. Brass exhaust rings + incandescent glowing turbine discs
  const collarGeo = new THREE.TorusGeometry(0.35, 0.04, 8, 16);
  const cL = new THREE.Mesh(collarGeo, brassMat);
  cL.position.set(-0.66, -0.02, 2.82);
  group.add(cL);

  const cR = new THREE.Mesh(collarGeo, brassMat);
  cR.position.set(0.66, -0.02, 2.82);
  group.add(cR);

  const discGeo = new THREE.CircleGeometry(0.28, 16);
  const dL = new THREE.Mesh(discGeo, nozzleGlowMat);
  dL.position.set(-0.66, -0.02, 2.84);
  group.add(dL);

  const dR = new THREE.Mesh(discGeo, nozzleGlowMat);
  dR.position.set(0.66, -0.02, 2.84);
  group.add(dR);

  // 10. Dual-layer afterburner plasma plumes (outer cyan sheath + inner amber shock diamond)
  const outerConeGeo = new THREE.ConeGeometry(0.29, 3.2, 12, 1, true);
  outerConeGeo.rotateX(Math.PI / 2);
  outerConeGeo.translate(0, 0, 1.6);

  const innerConeGeo = new THREE.ConeGeometry(0.15, 1.65, 10, 1, true);
  innerConeGeo.rotateX(Math.PI / 2);
  innerConeGeo.translate(0, 0, 0.82);

  const exhaustLeft = new THREE.Mesh(outerConeGeo, outerPlumeMat);
  exhaustLeft.position.set(-0.66, -0.02, 2.82);
  group.add(exhaustLeft);

  const exhaustRight = new THREE.Mesh(outerConeGeo, outerPlumeMat);
  exhaustRight.position.set(0.66, -0.02, 2.82);
  group.add(exhaustRight);

  const exhaustCoreLeft = new THREE.Mesh(innerConeGeo, innerPlumeMat);
  exhaustCoreLeft.position.set(-0.66, -0.02, 2.83);
  group.add(exhaustCoreLeft);

  const exhaustCoreRight = new THREE.Mesh(innerConeGeo, innerPlumeMat);
  exhaustCoreRight.position.set(0.66, -0.02, 2.83);
  group.add(exhaustCoreRight);

  // 11. Wingtip aviation strobes & dynamic trail ribbon anchors
  const strobeGeo = new THREE.SphereGeometry(0.11, 8, 8);
  const strobeR = new THREE.Mesh(
    strobeGeo,
    new THREE.MeshBasicMaterial({ color: 0xff9f40, toneMapped: false }),
  );
  strobeR.position.set(4.02, -0.18, 1.6);
  group.add(strobeR);

  const strobeL = new THREE.Mesh(
    strobeGeo,
    new THREE.MeshBasicMaterial({ color: 0x3ef0ff, toneMapped: false }),
  );
  strobeL.position.set(-4.02, -0.18, 1.6);
  group.add(strobeL);

  const wingtipTrailLeft = new THREE.Object3D();
  wingtipTrailLeft.position.set(-4.02, -0.18, 1.62);
  group.add(wingtipTrailLeft);

  const wingtipTrailRight = new THREE.Object3D();
  wingtipTrailRight.position.set(4.02, -0.18, 1.62);
  group.add(wingtipTrailRight);

  // 12. Ventral keel & overdrive phase wireframe aura
  const keel = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 3.0), carbonMat);
  keel.position.set(0, -0.34, 0.15);
  group.add(keel);

  const shieldGeo = new THREE.SphereGeometry(2.6, 16, 12);
  shieldGeo.scale(1.85, 0.55, 1.65);
  const shieldMat = new THREE.MeshBasicMaterial({
    color: 0x52f6ff,
    transparent: true,
    opacity: 0.0,
    wireframe: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const shieldShell = new THREE.Mesh(shieldGeo, shieldMat);
  shieldShell.position.set(0, 0.05, 0.15);
  group.add(shieldShell);

  // Translucent supersonic Mach vapor cone hugging fuselage during boost / overdrive / roll
  const machGeo = new THREE.ConeGeometry(2.15, 5.8, 28, 1, true);
  machGeo.rotateX(-Math.PI / 2);
  const machMat = new THREE.MeshBasicMaterial({
    color: 0x62f6ff,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const machCone = new THREE.Mesh(machGeo, machMat);
  machCone.position.set(0, 0.02, 0.55);
  group.add(machCone);

  // Intense afterburner point light reflecting off water & cliffs beneath!
  const thrusterLight = new THREE.PointLight(plumeColor, 12.5, 34, 1.65);
  thrusterLight.position.set(0, -0.1, 3.2);
  group.add(thrusterLight);

  // Dynamic glowing circular muzzle flashes + recoil light on cannons
  const muzzleMat = createHaloGlowMaterial(boltColor, 0.0);
  const muzzleGeo = new THREE.PlaneGeometry(1.75, 1.75);
  const muzzleLeft = new THREE.Mesh(muzzleGeo, muzzleMat);
  muzzleLeft.position.set(-1.45, -0.12, -1.85);
  group.add(muzzleLeft);

  const muzzleRight = new THREE.Mesh(muzzleGeo, muzzleMat);
  muzzleRight.position.set(1.45, -0.12, -1.85);
  group.add(muzzleRight);

  const muzzleCenter = new THREE.Mesh(muzzleGeo, muzzleMat);
  muzzleCenter.position.set(0, -0.05, -2.95);
  group.add(muzzleCenter);

  const muzzleLight = new THREE.PointLight(boltColor, 0, 18, 2.0);
  muzzleLight.position.set(0, 0.25, -2.5);
  group.add(muzzleLight);

  return {
    group,
    exhaustLeft,
    exhaustRight,
    exhaustCoreLeft,
    exhaustCoreRight,
    muzzleLeft,
    muzzleRight,
    muzzleCenter,
    muzzleLight,
    shieldShell,
    machCone,
    thrusterLight,
    wingtipTrailLeft,
    wingtipTrailRight,
  };
}

/**
 * Industrial dark-steel & glowing magnetic coil Solar Accelerator Gate.
 */
export function createSolarGate(radius: number): SolarGateRig {
  const group = new THREE.Group();

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1a2029,
    roughness: 0.42,
    metalness: 0.85,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xb8843c,
    roughness: 0.34,
    metalness: 0.88,
  });

  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x28f0ff,
    emissive: 0x28f0ff,
    emissiveIntensity: 2.6,
    roughness: 0.18,
    metalness: 0.1,
    toneMapped: false,
  });

  const outerTorus = new THREE.Mesh(new THREE.TorusGeometry(radius + 1.02, 0.42, 10, 40), steelMat);
  group.add(outerTorus);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.21, 10, 44), glowMat);
  group.add(innerRing);

  // Swirling holographic plasma membrane + center PERFECT bullseye target glow
  const portalMat = createGatePortalMaterial(0x00f6ff);
  const portalMesh = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.99, 36), portalMat);
  group.add(portalMesh);

  // Sleek low-profile bronze & steel magnetic field clamps
  const housingGeo = new THREE.BoxGeometry(0.68, 0.92, 1.08);
  const railGeo = new THREE.BoxGeometry(0.22, 1.4, 1.24);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const h = new THREE.Mesh(housingGeo, steelMat);
    h.position.set(Math.cos(a) * (radius + 1.02), Math.sin(a) * (radius + 1.02), 0);
    h.rotation.z = a + Math.PI / 2;
    group.add(h);

    const rail = new THREE.Mesh(railGeo, brassMat);
    rail.position.set(Math.cos(a) * (radius + 1.12), Math.sin(a) * (radius + 1.12), 0);
    rail.rotation.z = a + Math.PI / 2;
    group.add(rail);
  }

  // Outer rotating induction turbine fins
  const haloGroup = new THREE.Group();
  const finGeo = new THREE.BoxGeometry(0.18, 1.55, 0.3);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const fin = new THREE.Mesh(finGeo, i % 3 === 0 ? glowMat : steelMat);
    fin.position.set(Math.cos(a) * (radius + 1.92), Math.sin(a) * (radius + 1.92), 0);
    fin.rotation.z = a + Math.PI / 2;
    haloGroup.add(fin);
  }
  group.add(haloGroup);

  // Inner counter-rotating chevron target halo (draws eye cleanly through gate center!)
  const counterHalo = new THREE.Group();
  const segGeo = new THREE.TorusGeometry(radius * 0.46, 0.08, 6, 8, Math.PI * 0.45);
  for (let i = 0; i < 3; i++) {
    const arc = new THREE.Mesh(segGeo, glowMat);
    arc.rotation.z = (i * Math.PI * 2) / 3;
    counterHalo.add(arc);
  }
  counterHalo.position.z = 0.25;
  group.add(counterHalo);

  // Soft luminous circular corona halo around gate rim (zero blocky edges!)
  const coronaMat = createHaloGlowMaterial(0x00f6ff, 0.44);
  const coronaMesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 3.15, radius * 3.15), coronaMat);
  coronaMesh.position.z = -0.18;
  group.add(coronaMesh);

  return { group, innerRing, haloGroup, counterHalo, glowMat, portalMat, coronaMat };
}

/**
 * Gleaming rotating golden Star Coin collectible arranged in curved ribbons ahead of players.
 */
export function createStarCoin(): THREE.Group {
  const group = new THREE.Group();

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xffe066,
    emissive: 0xd48300,
    emissiveIntensity: 0.95,
    roughness: 0.14,
    metalness: 0.96,
    toneMapped: false,
  });

  const faceMat = new THREE.MeshStandardMaterial({
    color: 0xb86808,
    emissive: 0x703900,
    emissiveIntensity: 0.55,
    roughness: 0.28,
    metalness: 0.9,
  });

  const starMat = new THREE.MeshStandardMaterial({
    color: 0xfff8cc,
    emissive: 0xffd13b,
    emissiveIntensity: 1.5,
    roughness: 0.12,
    metalness: 0.85,
    toneMapped: false,
  });

  const body = new THREE.Group();
  body.name = 'coin-body';

  // Recessed burnished-gold medallion core disc
  const coreDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.14, 24), faceMat);
  coreDisc.rotation.x = Math.PI / 2;
  body.add(coreDisc);

  // Gleaming beveled outer rim torus
  const outerRim = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.14, 12, 28), rimMat);
  body.add(outerRim);

  // Delicate inner bead ring for coin detail
  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.045, 8, 24), rimMat);
  innerRim.position.z = 0.075;
  body.add(innerRim);
  const innerRimBack = innerRim.clone();
  innerRimBack.position.z = -0.075;
  body.add(innerRimBack);

  // Extruded 5-pointed sculpted gold star relief on both sides
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.56 : 0.25;
    const a = (i * Math.PI) / 5 + Math.PI / 2;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) starShape.moveTo(px, py);
    else starShape.lineTo(px, py);
  }
  starShape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  starGeo.center();
  const starRelief = new THREE.Mesh(starGeo, starMat);
  starRelief.name = 'coin-star';
  body.add(starRelief);

  group.add(body);

  // Tilted radiant gold sparkle ring orbiting the medallion
  const orbitRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.18, 0.028, 6, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffea8a,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  orbitRing.rotation.set(Math.PI * 0.36, Math.PI * 0.14, 0);
  group.add(orbitRing);

  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 3.4),
    createHaloGlowMaterial(0xffcb38, 0.48),
  );
  halo.position.z = -0.1;
  group.add(halo);

  return group;
}

/**
 * Luminous emerald-aqua floating Shield Repair Cell inside counter-rotating gold rings.
 */
export function createRepairCell(): THREE.Group {
  const group = new THREE.Group();
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x3dffb0,
    emissive: 0x1aff98,
    emissiveIntensity: 2.8,
    roughness: 0.14,
    metalness: 0.15,
    toneMapped: false,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffd268,
    emissive: 0xffa624,
    emissiveIntensity: 1.2,
    roughness: 0.25,
    metalness: 0.85,
  });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), coreMat);
  core.name = 'repair-core';
  group.add(core);

  const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.1, 8, 24), ringMat);
  ringA.name = 'repair-ring-a';
  ringA.rotation.x = Math.PI / 3;
  group.add(ringA);

  const ringB = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.07, 8, 24), coreMat);
  ringB.name = 'repair-ring-b';
  ringB.rotation.y = Math.PI / 4;
  group.add(ringB);

  return group;
}

/**
 * 7-part obsidian Hunter Drone with crisp crimson optical core & telegraph beam.
 */
export function createHunterDrone(): HunterRig {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e26,
    roughness: 0.36,
    metalness: 0.82,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x8f2d27,
    roughness: 0.34,
    metalness: 0.65,
  });

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xff5a3c,
    emissive: 0xff3b2f,
    emissiveIntensity: 3.0,
    roughness: 0.16,
    metalness: 0.1,
    toneMapped: false,
  });

  const body = new THREE.Mesh(new THREE.OctahedronGeometry(1.18, 0), hullMat);
  body.scale.set(1.25, 0.62, 1.65);
  group.add(body);

  const wingGeo = new THREE.BoxGeometry(1.85, 0.14, 0.72);
  const wL = new THREE.Mesh(wingGeo, trimMat);
  wL.position.set(-1.42, 0, 0.25);
  wL.rotation.y = 0.52;
  wL.rotation.z = -0.22;
  group.add(wL);

  const wR = new THREE.Mesh(wingGeo, trimMat);
  wR.position.set(1.42, 0, 0.25);
  wR.rotation.y = -0.52;
  wR.rotation.z = 0.22;
  group.add(wR);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, 1.15), trimMat);
  fin.position.set(0, 0.68, -0.25);
  fin.rotation.x = -0.3;
  group.add(fin);

  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), coreMat);
  eye.position.set(0, 0, 1.52);
  group.add(eye);

  const beamGeo = new THREE.CylinderGeometry(0.055, 0.055, 66, 6);
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(0, 0, 33);
  const telegraphBeam = new THREE.Mesh(
    beamGeo,
    new THREE.MeshBasicMaterial({
      color: 0xff3b2f,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  telegraphBeam.position.set(0, 0, 1.5);
  telegraphBeam.visible = false;
  group.add(telegraphBeam);

  const telegraphRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.1, 0.09, 6, 22),
    new THREE.MeshBasicMaterial({
      color: 0xff6e3b,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  telegraphRing.position.set(0, 0, 1.7);
  telegraphRing.visible = false;
  group.add(telegraphRing);

  const coneGeo = new THREE.ConeGeometry(0.32, 1.6, 8);
  coneGeo.rotateX(-Math.PI / 2);
  const thrusterCone = new THREE.Mesh(
    coneGeo,
    new THREE.MeshBasicMaterial({
      color: 0xff702b,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  thrusterCone.position.set(0, 0, -2.15);
  group.add(thrusterCone);

  return { group, coreMat, hullMat, telegraphBeam, telegraphRing, thrusterCone };
}

/**
 * 6-part industrial Obelisk Sweeper Pylon with glowing amber plasma blades.
 */
export function createObeliskPylon(): ObeliskRig {
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x222730,
    roughness: 0.72,
    metalness: 0.25,
  });

  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xb88438,
    roughness: 0.34,
    metalness: 0.86,
  });

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffb340,
    emissive: 0xff8a1c,
    emissiveIntensity: 2.8,
    roughness: 0.16,
    metalness: 0.1,
    toneMapped: false,
  });

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 2.5, 24, 6), stoneMat);
  lower.position.y = -12.5;
  group.add(lower);

  const upper = new THREE.Mesh(new THREE.ConeGeometry(1.45, 4.4, 6), stoneMat);
  upper.position.y = 4.3;
  group.add(upper);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.24, 8, 6), bronzeMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = -1.2;
  group.add(collar);

  const ringUpper = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.16, 8, 12), bronzeMat);
  ringUpper.rotation.x = Math.PI / 2;
  ringUpper.position.y = 1.4;
  group.add(ringUpper);

  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(1.12, 0), coreMat);
  coreMesh.position.y = 0.2;
  group.add(coreMesh);

  const beamPivot = new THREE.Group();
  beamPivot.position.y = 0.2;
  const beamGeo = new THREE.CylinderGeometry(0.24, 0.24, 16.0, 8);
  beamGeo.rotateZ(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xff9e2b,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  beamPivot.add(new THREE.Mesh(beamGeo, beamMat));
  group.add(beamPivot);

  return { group, coreMesh, coreMat, beamPivot, beamMat, ringUpper };
}

/**
 * 5-part Shard Mine with forged obsidian outer cage & volatile glowing core.
 */
export function createShardMine(): ShardRig {
  const group = new THREE.Group();

  const cageMat = new THREE.MeshStandardMaterial({
    color: 0x161a22,
    roughness: 0.36,
    metalness: 0.85,
  });

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xff3d50,
    emissive: 0xff213c,
    emissiveIntensity: 2.8,
    roughness: 0.18,
    metalness: 0.1,
    toneMapped: false,
  });

  const outerCage = new THREE.Mesh(new THREE.OctahedronGeometry(1.48, 0), cageMat);
  group.add(outerCage);

  const innerCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 0), coreMat);
  group.add(innerCore);

  const orbitRing = new THREE.Group();
  const rGeo = new THREE.TorusGeometry(1.9, 0.08, 6, 18);
  const r1 = new THREE.Mesh(rGeo, cageMat);
  r1.rotation.x = Math.PI / 3;
  orbitRing.add(r1);

  const r2 = new THREE.Mesh(rGeo, cageMat);
  r2.rotation.y = Math.PI / 3;
  r2.rotation.x = -Math.PI / 5;
  orbitRing.add(r2);

  const spikeGeo = new THREE.ConeGeometry(0.22, 0.95, 4);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const sp = new THREE.Mesh(spikeGeo, coreMat);
    sp.position.set(Math.cos(a) * 1.9, Math.sin(a) * 1.9, 0);
    sp.rotation.z = a - Math.PI / 2;
    orbitRing.add(sp);
  }
  group.add(orbitRing);

  return { group, outerCage, innerCore, coreMat, orbitRing };
}

/**
 * Colossal Brutalist Dam-Bridge & Suspension Sky-Gate megastructure using real
 * rain-streaked concrete PBR texture, steel tension cables, arched truss ribs,
 * and glowing amber aviation beacons.
 */
export function createSuspensionBridge(textures: ProceduralTextureSet): BridgeRig {
  const group = new THREE.Group();
  const searchlights: THREE.Group[] = [];

  // Photoreal rain-streaked dark brutalist concrete (color = 0xffffff!)
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x6c727c,
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.34,
    roughness: 0.78,
    metalness: 0.14,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x161b23,
    roughness: 0.45,
    metalness: 0.84,
  });

  const cableMat = new THREE.MeshBasicMaterial({
    color: 0x2c3442,
  });

  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0xffaa3b,
    toneMapped: false,
  });

  const stripMat = new THREE.MeshBasicMaterial({
    color: 0x3ef0ff,
    transparent: true,
    opacity: 0.85,
    toneMapped: false,
  });

  // Twin monumental tapered concrete suspension pylons anchored deep below sea
  const pierGeo = new THREE.BoxGeometry(14, 82, 10.5);
  const leftPier = new THREE.Mesh(pierGeo, concreteMat);
  leftPier.position.set(-35, 22, 0);
  group.add(leftPier);

  const rightPier = new THREE.Mesh(pierGeo, concreteMat);
  rightPier.position.set(35, 22, 0);
  group.add(rightPier);

  // Heavy lower arch-abutment piers rising from sea to fully swallow the arch ends
  const abutmentGeo = new THREE.BoxGeometry(15.5, 28, 12.2);
  [-32.5, 32.5].forEach((ax) => {
    const ab = new THREE.Mesh(abutmentGeo, concreteMat);
    ab.position.set(ax, 1.5, 0);
    group.add(ab);
  });

  // Tapered steel buttress fins framing each pylon
  const finGeo = new THREE.BoxGeometry(1.6, 76, 14.5);
  [-35, 35].forEach((px) => {
    const fin = new THREE.Mesh(finGeo, steelMat);
    fin.position.set(px, 24, 0);
    group.add(fin);

    // Tall upper spire masts with glowing aviation warning beacons
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.55, 16, 6), steelMat);
    mast.position.set(px, 70, 0);
    group.add(mast);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), beaconMat);
    beacon.position.set(px, 78, 0);
    group.add(beacon);

    // Sea-level amber navigation lights
    const nav = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.65, 10.8), beaconMat);
    nav.position.set(px + (px < 0 ? 5.8 : -5.8), 4.8, 0);
    group.add(nav);

    // Heavy stepped steel springing collar squarely catching arch feet at x=±28, y=13
    const corbel = new THREE.Mesh(new THREE.BoxGeometry(8.4, 5.2, 11.4), steelMat);
    corbel.position.set(px + (px < 0 ? 5.6 : -5.6), 13.2, 0);
    group.add(corbel);
  });

  // Overhead cantilevered highway/monorail deck spanning canyon
  const deck = new THREE.Mesh(new THREE.BoxGeometry(86, 4.2, 7.6), concreteMat);
  deck.position.set(0, 44.5, 0);
  // Adjust deck UVs so concrete panels stay crisp instead of stretched horizontally
  const deckUv = deck.geometry.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < deckUv.count; i++) {
    deckUv.setXY(i, deckUv.getX(i) * 4.5, deckUv.getY(i) * 0.65);
  }
  deckUv.needsUpdate = true;
  group.add(deck);

  // Under-deck steel box truss girder & cyan runway light strip
  const girder = new THREE.Mesh(new THREE.BoxGeometry(76, 1.5, 5.4), steelMat);
  girder.position.set(0, 41.8, 0);
  group.add(girder);

  const runwayStrip = new THREE.Mesh(new THREE.BoxGeometry(58, 0.24, 0.48), stripMat);
  runwayStrip.position.set(0, 41.0, 2.85);
  group.add(runwayStrip);

  const runwayStripBack = new THREE.Mesh(new THREE.BoxGeometry(58, 0.24, 0.48), stripMat);
  runwayStripBack.position.set(0, 41.0, -2.85);
  group.add(runwayStripBack);

  // Twin curved steel structural arch ribs springing cleanly from corbels (x=±28, y=13) to deck girder (y=41.6)
  const archGeo = new THREE.TorusGeometry(28.6, 1.45, 10, 40, Math.PI);
  const archFront = new THREE.Mesh(archGeo, steelMat);
  archFront.position.set(0, 13.0, 2.2);
  group.add(archFront);

  const archBack = new THREE.Mesh(archGeo, steelMat);
  archBack.position.set(0, 13.0, -2.2);
  group.add(archBack);

  // Fan of diagonal tension suspension cables anchoring the deck to pylon tops
  for (let side = -1; side <= 1; side += 2) {
    const anchorX = side * 35;
    const anchorY = 61;
    for (let i = 1; i <= 4; i++) {
      const targetX = side * (35 - i * 6.8);
      const targetY = 46.2;
      const dx = targetX - anchorX;
      const dy = targetY - anchorY;
      const len = Math.hypot(dx, dy);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, len, 4), cableMat);
      cable.position.set((anchorX + targetX) * 0.5, (anchorY + targetY) * 0.5, 2.6);
      cable.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
      group.add(cable);

      const cableB = cable.clone();
      cableB.position.z = -2.6;
      group.add(cableB);
    }
  }

  // Sleek recessed horizontal aviation beacon bar at deck center
  const centerBeacon = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.45, 0.4), beaconMat);
  centerBeacon.position.set(0, 44.5, 3.92);
  group.add(centerBeacon);

  const centerBeaconBack = centerBeacon.clone();
  centerBeaconBack.position.z = -3.92;
  group.add(centerBeaconBack);

  // Twin sweeping volumetric sky searchlights anchored on pylon crowns
  const beamMat = createSearchlightMaterial(0x45f0ff);
  const beamGeo = new THREE.PlaneGeometry(14, 118);
  beamGeo.translate(0, 59, 0);
  [-35, 35].forEach((px, idx) => {
    const pivot = new THREE.Group();
    pivot.position.set(px, 64, 0);
    pivot.rotation.z = idx === 0 ? -0.45 : 0.45;
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    pivot.add(beamMesh);
    searchlights.push(pivot);
    group.add(pivot);
  });

  return { group, searchlights, beaconMat, stripMat };
}
