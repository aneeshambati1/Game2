import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  COIN_REWARDS,
  PLAY_BOUNDS,
  PLAYER_CONSTANTS,
  SCORE_VALUES,
  SECTORS,
} from './config';
import { SoundEngine } from './audio';
import {
  createCliffGeometry,
  createHunterDrone,
  createObeliskPylon,
  createPlayerCraft,
  createRepairCell,
  createShardMine,
  createSolarGate,
  createStarCoin,
  createSuspensionBridge,
  type BridgeRig,
  type HunterRig,
  type ObeliskRig,
  type PlayerCraftRig,
  type ShardRig,
  type SolarGateRig,
} from './models';
import {
  computeLevelFromDistance,
  createDefaultProgress,
  createInitialMissions,
  evaluateMissions,
  getEffectiveMaxHull,
  getLaserStats,
  getMagnetRadius,
  getPlaneDef,
  loadProgress,
  purchasePlane,
  purchaseUpgrade,
  saveProgress,
  selectPlane,
} from './progression';
import {
  applyPlayerDamage,
  awardScore,
  buildRunSummary,
  clamp,
  computeDifficulty,
  computePilotRank,
  createInitialPlayerState,
  evaluateSphereProximity,
  getSectorBlend,
  lerp,
  lerpColorHex,
  loadBestScore,
  repairHull,
  saveBestScore,
  stepEnemyPolicy,
  stepPlayerMovement,
  tryActivateOverdrive,
  tryBarrelRoll,
} from './rules';
import {
  CinemaGradeShader,
  createLightShaftMaterial,
  createSkyMaterial,
  createWaterMaterial,
} from './shaders';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type {
  EnemyKind,
  EnemyLogicState,
  GamePhase,
  HudSnapshot,
  HudToast,
  MissionState,
  PlaneId,
  PlayerState,
  ProgressSave,
  ReticleState,
  RunSummary,
  ToastTone,
  UpgradeKey,
} from './types';

// Reusable module-scope math helpers (zero GC inside render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

const MAX_PARTICLES = 240;
const MAX_SPEED_LINES = 52;
const MAX_EMBERS = 96;
const PILLAR_COUNT = 72;
const AQUEDUCT_COUNT = 3;

interface RepairCellEntity {
  x: number;
  y: number;
  z: number;
  group: THREE.Group;
  collected: boolean;
}

interface StarCoinEntity {
  x: number;
  y: number;
  z: number;
  group: THREE.Group;
  collected: boolean;
}

interface GateEntity {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  cleared: boolean;
  missed: boolean;
  rig: SolarGateRig;
}

interface EnemyEntity {
  logic: EnemyLogicState;
  hunter?: HunterRig;
  obelisk?: ObeliskRig;
  shard?: ShardRig;
  group: THREE.Group;
  telegraphSounded: boolean;
}

interface ProjectileEntity {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  friendly: boolean;
  life: number;
  mesh: THREE.Mesh;
}

interface ShockwaveEntity {
  active: boolean;
  life: number;
  maxLife: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  color: THREE.Color;
}

interface PillarData {
  x: number;
  z: number;
  height: number;
  radius: number;
  rotY: number;
  tint: THREE.Color;
}

export class SunbreakEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private isSoftwareGl: boolean;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private sound: SoundEngine;

  // Lighting & environment
  private skyMat: THREE.ShaderMaterial;
  private waterMat: THREE.ShaderMaterial;
  private shaftMat: THREE.ShaderMaterial;
  private fog: THREE.FogExp2;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  // Hero & landmarks
  private playerRig: PlayerCraftRig;
  private contactShadow: THREE.Mesh;
  private pillarMesh: THREE.InstancedMesh;
  private pillarMat: THREE.MeshStandardMaterial;
  private pillars: PillarData[] = [];
  private aqueducts: BridgeRig[] = [];
  private mistSprites: Array<{ sprite: THREE.Sprite; x: number; y: number; z: number; drift: number }> = [];
  private lightShafts: THREE.Mesh[] = [];

  // Dynamic tapered wingtip vapor ribbons
  private trailPointsL: THREE.Vector3[] = [];
  private trailPointsR: THREE.Vector3[] = [];
  private trailGeoL: THREE.BufferGeometry;
  private trailGeoR: THREE.BufferGeometry;
  private trailLineL: THREE.Mesh;
  private trailLineR: THREE.Mesh;

  // Particle, ember & speed line pools
  private particleMesh: THREE.InstancedMesh;
  private particlePool: ParticleSlot[] = [];
  private particleCursor = 0;

  private emberMesh: THREE.InstancedMesh;
  private emberMat: THREE.MeshBasicMaterial;
  private embers: Array<{ x: number; y: number; z: number; speedMul: number; phase: number; size: number }> = [];

  private speedLineMesh: THREE.InstancedMesh;
  private speedLines: Array<{ x: number; y: number; z: number; len: number; speedMul: number }> = [];

  private shockwaves: ShockwaveEntity[] = [];

  // Shared projectile geometries & materials (bold glowing plasma bolts)
  private friendlyBoltGeo = new THREE.CylinderGeometry(0.16, 0.24, 5.2, 8);
  private friendlyBoltMat = new THREE.MeshBasicMaterial({ color: 0x8efaff, toneMapped: false });
  private enemyBoltGeo = new THREE.SphereGeometry(0.56, 8, 8);
  private enemyBoltMat = new THREE.MeshBasicMaterial({ color: 0xff5a45, toneMapped: false });

  // Active gameplay entities
  private gates: GateEntity[] = [];
  private enemies: EnemyEntity[] = [];
  private repairCells: RepairCellEntity[] = [];
  private starCoins: StarCoinEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private nextEntityId = 1;
  private nextGateTimer = 0.8;
  private nextEnemyTimer = 1.6;
  private nextRepairTimer = 9.5;
  private nextCoinTimer = 1.4;
  private slalomRemaining = 0;
  private slalomAnchorX = 0;
  private slalomDir = 1;
  private lastTapLeft = 0;
  private lastTapRight = 0;
  private lastSectorIndex = 0;
  private lastLevel = 1;
  private coinPitchStreak = 0;
  private coinPitchResetTimer = 0;
  private muzzleFlash = 0;
  private runCoins = 0;
  private coinsPicked = 0;
  private progress: ProgressSave = createDefaultProgress();
  private missions: MissionState[] = createInitialMissions();

  // Simulation state
  private phase: GamePhase = 'title';
  private player: PlayerState = createInitialPlayerState();
  private bestScore = 0;
  private summary: RunSummary | null = null;
  private damageFlash = 0;
  private hitstopTimer = 0;
  private shakeTrauma = 0;
  private worldTime = 0;
  private scrollZ = 0;
  private frameId = 0;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;
  private toast: HudToast | null = null;
  private toastTimer = 0;
  private toastSeq = 1;
  private disposed = false;

  // Title camera blend
  private camPos = new THREE.Vector3(10, 12.5, 16);
  private camLook = new THREE.Vector3(0, 9.5, -30);

  // Unified input state
  private keysHeld = new Set<string>();
  private fireBuffered = false;
  private overdriveBuffered = false;
  private touchSteerX = 0;
  private touchSteerY = 0;
  private touchFiring = false;
  private touchActiveId: number | null = null;
  private touchOriginX = 0;
  private touchOriginY = 0;

  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    onSnapshot: (snap: HudSnapshot) => void,
    autostart: boolean,
  ) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.bestScore = loadBestScore();
    this.progress = loadProgress();
    this.sound = new SoundEngine();

    // Detect software WebGL strictly from renderer string (per threejs skill)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    const rect = container.getBoundingClientRect();
    const width = Math.max(1, rect.width || window.innerWidth);
    const height = Math.max(1, rect.height || window.innerHeight);
    this.renderer.setSize(width, height, false);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(SECTORS[0].fogColor, SECTORS[0].fogDensity);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(SECTORS[0].fogColor);

    // Subtle metallic reflection IBL — capped low so studio box NEVER whitewashes shadows!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.34;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.25, 960);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Post-processing HDR Bloom + Cinema Color Grading (GPU only; skipped safely on software WebGL)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.floor(width / 2), Math.floor(height / 2)),
        0.48,
        0.44,
        0.88,
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new ShaderPass(CinemaGradeShader));
      this.composer.addPass(new OutputPass());
    }

    this.textures = createProceduralTextures(this.renderer);

    // Sky Dome
    this.skyMat = createSkyMaterial();
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(680, 32, 22), this.skyMat);
    this.scene.add(skyDome);

    // Animated Mirror Sea
    this.waterMat = createWaterMaterial();
    const seaGeo = new THREE.PlaneGeometry(580, 620, this.isSoftwareGl ? 32 : 72, this.isSoftwareGl ? 32 : 72);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMesh = new THREE.Mesh(seaGeo, this.waterMat);
    seaMesh.position.set(0, 0, -230);
    this.scene.add(seaMesh);

    // Balanced warm/cool cinematic 3-point lighting rig
    this.hemiLight = new THREE.HemisphereLight(
      SECTORS[0].hemiSky,
      SECTORS[0].hemiGround,
      SECTORS[0].hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(SECTORS[0].sunColor, SECTORS[0].sunIntensity);
    this.sunLight.position.set(42, 34, -120);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.near = 2;
      this.sunLight.shadow.camera.far = 220;
      const d = 38;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x3a9cff, 0.72);
    this.rimLight.position.set(-28, 18, 42);
    this.scene.add(this.rimLight);

    // Shared bolt geometry orientation
    this.friendlyBoltGeo.rotateX(Math.PI / 2);

    // Player craft & dynamic plane livery
    this.playerRig = createPlayerCraft(
      this.textures,
      this.isSoftwareGl,
      getPlaneDef(this.progress.selectedPlane),
    );
    this.friendlyBoltMat.color.setHex(getPlaneDef(this.progress.selectedPlane).boltColor);
    this.playerRig.group.position.set(0, this.player.y, PLAY_BOUNDS.playerZ);
    this.scene.add(this.playerRig.group);

    // Dynamic tapered wingtip vapor ribbons (18 trailing samples each side, silky fade)
    const trailSegs = 18;
    const makeRibbon = (hex: number): { geo: THREE.BufferGeometry; mesh: THREE.Mesh; pts: THREE.Vector3[] } => {
      const pts: THREE.Vector3[] = [];
      const positions = new Float32Array(trailSegs * 2 * 3);
      const colors = new Float32Array(trailSegs * 2 * 3);
      const indices: number[] = [];
      const baseColor = new THREE.Color(hex);
      for (let i = 0; i < trailSegs; i++) {
        pts.push(new THREE.Vector3(0, this.player.y, i * 0.9));
        const fade = Math.pow(1 - i / (trailSegs - 1), 1.75);
        for (let side = 0; side < 2; side++) {
          const v = i * 2 + side;
          colors[v * 3] = baseColor.r * fade;
          colors[v * 3 + 1] = baseColor.g * fade;
          colors[v * 3 + 2] = baseColor.b * fade;
        }
        if (i < trailSegs - 1) {
          const a = i * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setIndex(indices);
      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.44,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      return { geo, mesh, pts };
    };
    const rL = makeRibbon(0x56f0ff);
    const rR = makeRibbon(0xffba63);
    this.trailPointsL = rL.pts;
    this.trailPointsR = rR.pts;
    this.trailGeoL = rL.geo;
    this.trailGeoR = rR.geo;
    this.trailLineL = rL.mesh;
    this.trailLineR = rR.mesh;
    this.scene.add(this.trailLineL, this.trailLineR);

    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(9.5, 9.5),
      new THREE.MeshBasicMaterial({
        map: this.textures.contactShadow,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
      }),
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(0, 0.4, 0);
    this.scene.add(this.contactShadow);

    // Organic sculpted FBM volcanic basalt canyon cliffs (photoreal rock_strata_tex!)
    const spireGeo = createCliffGeometry(2.7);
    this.pillarMat = new THREE.MeshStandardMaterial({
      color: SECTORS[0].rockColor,
      map: this.textures.rockMap,
      bumpMap: this.textures.rockBump,
      bumpScale: 0.55,
      roughness: 0.82,
      metalness: 0.12,
    });
    this.pillarMesh = new THREE.InstancedMesh(spireGeo, this.pillarMat, PILLAR_COUNT);
    this.pillarMesh.frustumCulled = false;
    this.initCanyonPillars();
    this.scene.add(this.pillarMesh);

    // Monumental Brutalist Suspension Dam-Bridge Megastructures w/ sweeping searchlights
    for (let i = 0; i < AQUEDUCT_COUNT; i++) {
      const bridge = createSuspensionBridge(this.textures);
      bridge.group.position.set(0, -1.5, -92 - i * 124);
      this.aqueducts.push(bridge);
      this.scene.add(bridge.group);
    }

    // Diagonal Volumetric God-Ray Sun Shafts slicing through the canyon
    this.shaftMat = createLightShaftMaterial(SECTORS[0].skySun);
    const shaftGeo = new THREE.PlaneGeometry(36, 130);
    for (let i = 0; i < 4; i++) {
      const shaft = new THREE.Mesh(shaftGeo, this.shaftMat);
      shaft.position.set(-18 + i * 18, 42, -68 - i * 52);
      shaft.rotation.z = -0.46;
      shaft.rotation.y = 0.2;
      this.lightShafts.push(shaft);
      this.scene.add(shaft);
    }

    // Low-altitude drifting smoky sea-mist banks (subtle depth, zero whitewash)
    for (let i = 0; i < 14; i++) {
      const spMat = new THREE.SpriteMaterial({
        map: this.textures.mistCloud,
        color: SECTORS[0].fogColor,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(spMat);
      const sx = (i % 2 === 0 ? -1 : 1) * (18 + Math.random() * 24);
      const sy = 2.8 + Math.random() * 6.5;
      const sz = -Math.random() * 280 + 20;
      sp.scale.set(42 + Math.random() * 26, 14 + Math.random() * 10, 1);
      sp.position.set(sx, sy, sz);
      this.mistSprites.push({ sprite: sp, x: sx, y: sy, z: sz, drift: (Math.random() - 0.5) * 1.4 });
      this.scene.add(sp);
    }

    // Zero-GC InstancedMesh particle ring buffer (sleek glowing streak needles, never blocky squares)
    const pGeo = new THREE.OctahedronGeometry(0.24, 0);
    pGeo.scale(0.38, 0.38, 2.2);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particlePool.push({
        active: false,
        life: 0,
        maxLife: 0.5,
        px: 0,
        py: -100,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.scene.add(this.particleMesh);

    // Floating 3D glowing atmospheric embers/sparks stream for visceral parallax depth
    const eGeo = new THREE.OctahedronGeometry(0.18, 0);
    this.emberMat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.emberMesh = new THREE.InstancedMesh(eGeo, this.emberMat, MAX_EMBERS);
    this.emberMesh.frustumCulled = false;
    for (let i = 0; i < MAX_EMBERS; i++) {
      this.embers.push({
        x: (Math.random() - 0.5) * 62,
        y: 1.5 + Math.random() * 26,
        z: -Math.random() * 190 + 18,
        speedMul: 0.55 + Math.random() * 0.75,
        phase: Math.random() * Math.PI * 2,
        size: 0.55 + Math.random() * 1.15,
      });
    }
    this.scene.add(this.emberMesh);

    // Speed-line slipstream pool
    const sGeo = new THREE.BoxGeometry(0.06, 0.06, 1);
    const sMat = new THREE.MeshBasicMaterial({
      color: 0xdaf8ff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.speedLineMesh = new THREE.InstancedMesh(sGeo, sMat, MAX_SPEED_LINES);
    this.speedLineMesh.frustumCulled = false;
    for (let i = 0; i < MAX_SPEED_LINES; i++) {
      this.speedLines.push({
        x: (Math.random() - 0.5) * 58,
        y: 3 + Math.random() * 22,
        z: -Math.random() * 190,
        len: 4 + Math.random() * 9,
        speedMul: 0.9 + Math.random() * 0.5,
      });
    }
    this.scene.add(this.speedLineMesh);

    // Razor-thin shockwave vapor pulse ring pool
    const ringGeo = new THREE.TorusGeometry(1.0, 0.042, 10, 40);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x5ef8ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockwaves.push({ active: false, life: 0, maxLife: 0.48, mesh, mat });
    }

    // Seed initial breathtaking vista gates right away on frame 0
    this.seedVistaGates();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Input & resize listeners
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    if (autostart) {
      this.startRun(false);
    } else {
      this.setPhase('title');
    }

    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private initCanyonPillars(): void {
    for (let i = 0; i < PILLAR_COUNT; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(i / 2) % 3;
      const baseDist = 37 + tier * 15 + Math.random() * 14;
      const z = -Math.random() * 340 + 40;
      const height = 22 + tier * 16 + Math.random() * 36;
      const radius = 0.85 + Math.random() * 1.45;
      const shade = 0.82 + Math.random() * 0.34;
      const tint = new THREE.Color(shade, shade * 0.98, shade * 0.94);

      this.pillars.push({
        x: side * baseDist,
        z,
        height,
        radius,
        rotY: Math.random() * Math.PI * 2,
        tint,
      });
      this.pillarMesh.setColorAt(i, tint);
    }
    this.updatePillarMatrices();
    if (this.pillarMesh.instanceColor) {
      this.pillarMesh.instanceColor.needsUpdate = true;
    }
  }

  private updatePillarMatrices(): void {
    for (let i = 0; i < this.pillars.length; i++) {
      const p = this.pillars[i];
      _euler.set(0, p.rotY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(p.radius, p.height, p.radius);
      _vecA.set(p.x, -4, p.z);
      _mat4.compose(_vecA, _quat, _scale);
      this.pillarMesh.setMatrixAt(i, _mat4);
    }
    this.pillarMesh.instanceMatrix.needsUpdate = true;
  }

  private seedVistaGates(): void {
    this.clearDynamicEntities();
    this.spawnGate(0, 9.5, -55, 5.4);
    this.spawnGate(5.8, 10.5, -118, 5.2);
    this.spawnGate(-6.5, 8.8, -180, 5.2);
  }

  private clearDynamicEntities(): void {
    for (const g of this.gates) {
      this.scene.remove(g.rig.group);
    }
    this.gates = [];

    for (const e of this.enemies) {
      this.scene.remove(e.group);
    }
    this.enemies = [];

    for (const pr of this.projectiles) {
      this.scene.remove(pr.mesh);
    }
    this.projectiles = [];

    for (const c of this.repairCells) {
      this.scene.remove(c.group);
    }
    this.repairCells = [];

    for (const s of this.starCoins) {
      this.scene.remove(s.group);
    }
    this.starCoins = [];
  }

  private rebuildPlayerCraft(): void {
    const pos = this.playerRig.group.position.clone();
    const rot = this.playerRig.group.rotation.clone();
    this.scene.remove(this.playerRig.group);
    const def = getPlaneDef(this.progress.selectedPlane);
    this.playerRig = createPlayerCraft(this.textures, this.isSoftwareGl, def);
    this.playerRig.group.position.copy(pos);
    this.playerRig.group.rotation.copy(rot);
    this.friendlyBoltMat.color.setHex(def.boltColor);
    this.scene.add(this.playerRig.group);
  }

  private spawnCoinRibbon(startX: number, startY: number, startZ: number, count = 5): void {
    for (let i = 0; i < count; i++) {
      const grp = createStarCoin();
      const cx = clamp(startX + Math.sin(i * 0.55) * 1.8, -16, 16);
      const cy = clamp(startY + Math.cos(i * 0.4) * 0.65, 4.5, 16.5);
      const cz = startZ - i * 8.5;
      grp.position.set(cx, cy, cz);
      this.scene.add(grp);
      this.starCoins.push({ x: cx, y: cy, z: cz, group: grp, collected: false });
    }
  }

  private awardCoins(amount: number): void {
    if (amount <= 0) return;
    this.runCoins += amount;
    this.progress = {
      ...this.progress,
      coins: this.progress.coins + amount,
    };
    saveProgress(this.progress);
  }

  private checkMissions(): void {
    const res = evaluateMissions(this.missions, {
      gatesCleared: this.player.gatesCleared,
      kills: this.player.kills,
      coinsPicked: this.coinsPicked,
      perfectGates: this.player.perfectGates,
      distance: this.player.distance,
    });
    this.missions = res.nextMissions;
    for (const r of res.completedRewards) {
      this.awardCoins(r.coins);
      this.sound.playLevelUp();
      this.showToast(`+${r.coins} STARS`, 'gold', `GOAL: ${r.label.toUpperCase()}`);
    }
  }

  private spawnGate(x: number, y: number, z: number, radius: number): void {
    const rig = createSolarGate(radius);
    rig.group.position.set(x, y, z);
    this.scene.add(rig.group);
    this.gates.push({
      id: this.nextEntityId++,
      x,
      y,
      z,
      radius,
      cleared: false,
      missed: false,
      rig,
    });
  }

  private spawnEnemy(kind: EnemyKind, zPos: number = PLAY_BOUNDS.spawnZ): void {
    const id = this.nextEntityId++;
    const x = (Math.random() - 0.5) * 32;
    const y = kind === 'obelisk' ? 6.5 + Math.random() * 5.0 : 5.5 + Math.random() * 11.5;

    const logic: EnemyLogicState = {
      id,
      kind,
      x,
      y,
      z: zPos,
      baseX: x,
      baseY: y,
      hp: kind === 'obelisk' ? 4 : kind === 'hunter' ? 3 : 2,
      maxHp: kind === 'obelisk' ? 4 : kind === 'hunter' ? 3 : 2,
      radius: kind === 'obelisk' ? 2.1 : kind === 'hunter' ? 1.85 : 1.7,
      age: 0,
      phase: 'approach',
      phaseTimer: 0,
      attackToken: false,
      orbitAngle: Math.random() * Math.PI * 2,
      sweepAngle: Math.random() * Math.PI * 2,
      hitFlash: 0,
      grazed: false,
      dead: false,
      deathTimer: 0,
      seed: Math.random(),
    };

    let entry: EnemyEntity;
    if (kind === 'hunter') {
      const hunter = createHunterDrone();
      hunter.group.position.set(x, y, zPos);
      this.scene.add(hunter.group);
      entry = { logic, hunter, group: hunter.group, telegraphSounded: false };
    } else if (kind === 'obelisk') {
      const obelisk = createObeliskPylon();
      obelisk.group.position.set(x, y, zPos);
      this.scene.add(obelisk.group);
      entry = { logic, obelisk, group: obelisk.group, telegraphSounded: false };
    } else {
      const shard = createShardMine();
      shard.group.position.set(x, y, zPos);
      this.scene.add(shard.group);
      entry = { logic, shard, group: shard.group, telegraphSounded: false };
    }

    this.enemies.push(entry);
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: number, count: number, speed = 18): void {
    for (let i = 0; i < count; i++) {
      const slot = this.particlePool[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const sp = speed * (0.35 + Math.random() * 0.95);

      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.28 + Math.random() * 0.36;
      slot.px = x;
      slot.py = y;
      slot.pz = z;
      slot.vx = Math.sin(phi) * Math.cos(theta) * sp;
      slot.vy = Math.sin(phi) * Math.sin(theta) * sp;
      slot.vz = Math.cos(phi) * sp;
      slot.scale = 0.45 + Math.random() * 0.95;
      slot.color.setHex(colorHex);
    }
  }

  private spawnShockwave(x: number, y: number, z: number, colorHex: number, scaleMax = 12): void {
    const sw = this.shockwaves.find((s) => !s.active) ?? this.shockwaves[0];
    sw.active = true;
    sw.life = 0;
    sw.maxLife = 0.42;
    sw.mesh.position.set(x, y, z);
    sw.mesh.scale.setScalar(1.0);
    sw.mesh.userData.scaleMax = scaleMax;
    sw.mat.color.setHex(colorHex);
    sw.mat.opacity = 0.9;
    sw.mesh.visible = true;
  }

  private showToast(label: string, tone: ToastTone, sublabel?: string): void {
    this.toast = { id: this.toastSeq++, label, sublabel, tone };
    this.toastTimer = 0.92;
  }

  private firePlayerCannons(): void {
    const laser = getLaserStats(this.progress);
    if (this.player.fireCooldown > 0) return;
    this.player.fireCooldown = laser.fireInterval;

    // Gentle auto-lead assist onto closest forward enemy in cone
    const lockTarget = this.findLockTarget();
    const offsets = laser.boltCount === 3 ? [-1.55, 0, 1.55] : [-1.45, 1.45];

    offsets.forEach((offsetX, idx) => {
      const mx = this.player.x + offsetX;
      const my = this.player.y - (laser.boltCount === 3 && idx === 1 ? 0.05 : 0.12);
      const mz = PLAY_BOUNDS.playerZ - (laser.boltCount === 3 && idx === 1 ? 2.8 : 1.75);
      let vx = 0;
      let vy = 0;
      const vz = -178;

      if (lockTarget) {
        const dtEst = Math.max(0.05, Math.abs(lockTarget.logic.z - mz) / 178);
        vx = clamp((lockTarget.logic.x - mx) / dtEst, -46, 46);
        vy = clamp((lockTarget.logic.y - my) / dtEst, -34, 34);
      }

      const mesh = new THREE.Mesh(this.friendlyBoltGeo, this.friendlyBoltMat);
      mesh.scale.set(laser.boltScale, laser.boltScale, 1.25 + (laser.boltScale - 1) * 0.7);
      mesh.position.set(mx, my, mz);
      this.scene.add(mesh);

      this.projectiles.push({ x: mx, y: my, z: mz, vx, vy, vz, friendly: true, life: 1.5, mesh });
    });

    // Punchy muzzle flash flare + dynamic wing lighting!
    this.muzzleFlash = 1.0;
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.04);
    this.sound.playLaser(laser.boltCount, clamp(this.player.x / 14, -0.7, 0.7));
    this.spawnBurst(this.player.x - 1.45, this.player.y - 0.1, -2.0, laser.boltColor, 3, 7);
    this.spawnBurst(this.player.x + 1.45, this.player.y - 0.1, -2.0, laser.boltColor, 3, 7);
    if (laser.boltCount === 3) {
      this.spawnBurst(this.player.x, this.player.y, -2.9, 0xffe885, 3, 9);
    }
  }

  private findLockTarget(): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestScore = Infinity;

    for (const e of this.enemies) {
      if (e.logic.dead) continue;
      if (e.logic.z >= -6 || e.logic.z < -145) continue;
      const dx = e.logic.x - this.player.x;
      const dy = e.logic.y - this.player.y;
      const lateral = Math.hypot(dx, dy);
      if (lateral > 12.5) continue;
      const metric = lateral * 2.2 + Math.abs(e.logic.z) * 0.12;
      if (metric < bestScore) {
        bestScore = metric;
        best = e;
      }
    }
    return best;
  }

  private fireEnemyLance(enemy: EnemyEntity): void {
    const dx = this.player.x - enemy.logic.x;
    const dy = this.player.y - enemy.logic.y;
    const dz = PLAY_BOUNDS.playerZ - enemy.logic.z;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const speed = 78;
    const mesh = new THREE.Mesh(this.enemyBoltGeo, this.enemyBoltMat);
    mesh.position.set(enemy.logic.x, enemy.logic.y, enemy.logic.z + 1.6);
    this.scene.add(mesh);

    this.projectiles.push({
      x: enemy.logic.x,
      y: enemy.logic.y,
      z: enemy.logic.z + 1.6,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      vz: (dz / dist) * speed,
      friendly: false,
      life: 3.0,
      mesh,
    });
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    document.body.dataset.state = phase;
    this.emitSnapshot();
  }

  public startRun(fromGesture = true): void {
    if (fromGesture) {
      this.sound.unlock();
    }
    this.releaseAllControls();

    this.player = createInitialPlayerState();
    const maxH = getEffectiveMaxHull(this.progress);
    this.player.maxHull = maxH;
    this.player.hull = maxH;
    this.summary = null;
    this.damageFlash = 0;
    this.hitstopTimer = 0;
    this.shakeTrauma = 0;
    this.lastSectorIndex = 0;
    this.lastLevel = 1;
    this.runCoins = 0;
    this.coinsPicked = 0;
    this.coinPitchStreak = 0;
    this.muzzleFlash = 0;
    this.missions = createInitialMissions();
    this.toast = null;
    this.toastTimer = 0;
    this.nextGateTimer = 2.4;
    this.nextEnemyTimer = 1.65;
    this.nextRepairTimer = 9.0;
    this.nextCoinTimer = 1.2;
    this.slalomRemaining = 0;

    this.seedVistaGates();
    this.spawnCoinRibbon(0, 9.2, -40, 5);
    this.spawnEnemy('shard', -135);
    this.playerRig.group.position.set(this.player.x, this.player.y, PLAY_BOUNDS.playerZ);
    this.playerRig.group.rotation.set(0, 0, 0);
    this.playerRig.group.updateMatrixWorld(true);
    this.playerRig.wingtipTrailLeft.getWorldPosition(_vecA);
    this.playerRig.wingtipTrailRight.getWorldPosition(_vecB);
    for (let i = 0; i < this.trailPointsL.length; i++) {
      this.trailPointsL[i].set(_vecA.x, _vecA.y, _vecA.z + i * 0.9);
      this.trailPointsR[i].set(_vecB.x, _vecB.y, _vecB.z + i * 0.9);
    }
    // Snap chase camera cleanly on run start (especially portrait mobile / autostart) so ship is never cropped off-edge
    this.trailLineL.visible = true;
    this.trailLineR.visible = true;
    const portraitPull = this.camera.aspect < 1 ? clamp((1 - this.camera.aspect) * 1.15, 0, 0.75) : 0;
    this.camPos.set(this.player.x * 0.72, this.player.y + 3.45 + portraitPull * 1.6, 13.4 + portraitPull * 9.5);
    this.camLook.set(this.player.x * 0.88, this.player.y + 0.55, -38);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.setPhase('playing');
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.releaseAllControls();
      this.sound.updateEngine(false, 0, false);
      this.setPhase('paused');
    } else if (this.phase === 'paused') {
      this.lastTimestamp = performance.now();
      this.setPhase('playing');
    }
  }

  public returnToTitle(): void {
    this.releaseAllControls();
    this.sound.updateEngine(false, 0, false);
    this.trailLineL.visible = true;
    this.trailLineR.visible = true;
    this.player = createInitialPlayerState();
    this.seedVistaGates();
    this.setPhase('title');
  }

  public openHangar(): void {
    this.keysHeld.clear();
    this.sound.unlock();
    this.sound.updateEngine(false, 0, false);
    this.sound.playUiOpen();
    this.player.x = -2.2;
    this.player.y = 9.4;
    this.player.bank = -0.22;
    this.player.pitch = 0.05;
    this.trailLineL.visible = false;
    this.trailLineR.visible = false;
    this.camPos.set(-4.2, 11.8, 10.6);
    this.camLook.set(2.2, 9.2, -16);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.setPhase('hangar');
  }

  public closeHangar(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.setPhase('title');
  }

  public buyOrSelectPlane(id: PlaneId): void {
    this.sound.unlock();
    const bought = purchasePlane(this.progress, id);
    if (bought) {
      this.progress = bought;
      saveProgress(this.progress);
      this.rebuildPlayerCraft();
      this.sound.playLevelUp();
      this.spawnShockwave(this.player.x, this.player.y, 0, getPlaneDef(id).boltColor, 9);
      this.spawnBurst(this.player.x, this.player.y, 0, getPlaneDef(id).boltColor, 24, 18);
      this.emitSnapshot();
      return;
    }
    const selected = selectPlane(this.progress, id);
    if (selected && selected !== this.progress) {
      this.progress = selected;
      saveProgress(this.progress);
      this.rebuildPlayerCraft();
      this.sound.playUiClick();
      this.spawnShockwave(this.player.x, this.player.y, 0, getPlaneDef(id).boltColor, 7);
      this.emitSnapshot();
    }
  }

  public buyUpgrade(key: UpgradeKey): void {
    this.sound.unlock();
    const updated = purchaseUpgrade(this.progress, key);
    if (updated) {
      this.progress = updated;
      saveProgress(this.progress);
      this.sound.playBuy();
      this.spawnBurst(this.player.x, this.player.y, 0, 0xffd029, 18, 16);
      this.emitSnapshot();
    }
  }

  public toggleMute(): void {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.isMuted());
    this.emitSnapshot();
  }

  public triggerOverdriveAction(): void {
    this.sound.unlock();
    this.overdriveBuffered = true;
  }

  public triggerDashAction(dir = 1): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    if (tryBarrelRoll(this.player, dir)) {
      this.sound.playBarrelRoll(dir);
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.22);
      this.spawnShockwave(this.player.x, this.player.y, PLAY_BOUNDS.playerZ, 0x00f6ff, 7.5);
      this.spawnBurst(this.player.x, this.player.y, 0.5, 0x52f8ff, 12, 16);
    }
  }

  public setTouchFire(firing: boolean): void {
    this.sound.unlock();
    this.touchFiring = firing;
  }

  public setTouchSteer(x: number, y: number): void {
    this.touchSteerX = clamp(x, -1, 1);
    this.touchSteerY = clamp(y, -1, 1);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startRun();
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (code === 'Enter' || code === 'Space' || code === 'KeyR') {
        this.startRun();
      }
      return;
    }

    const target = e.target;
    const interactiveTarget =
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.closest('button, input, select, textarea, [role="button"], [role="slider"]') !== null);
    if (interactiveTarget && code !== 'Escape' && code !== 'KeyP' && code !== 'KeyM') return;

    if (code === 'Escape' || code === 'KeyP') {
      this.togglePause();
      return;
    }

    if (code === 'KeyR') {
      this.startRun();
      return;
    }

    if (this.phase === 'playing') {
      this.sound.unlock();
      this.keysHeld.add(code);
      if (code === 'Space') {
        this.fireBuffered = true;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        this.overdriveBuffered = true;
      }
      if (code === 'KeyQ') {
        this.triggerDashAction(-1);
      } else if (code === 'KeyE') {
        this.triggerDashAction(1);
      } else if (code === 'KeyA' || code === 'ArrowLeft') {
        const now = performance.now();
        if (now - this.lastTapLeft < 240) {
          this.triggerDashAction(-1);
        }
        this.lastTapLeft = now;
      } else if (code === 'KeyD' || code === 'ArrowRight') {
        const now = performance.now();
        if (now - this.lastTapRight < 240) {
          this.triggerDashAction(1);
        }
        this.lastTapRight = now;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private releaseAllControls(): void {
    this.keysHeld.clear();
    this.fireBuffered = false;
    this.overdriveBuffered = false;
    this.touchFiring = false;
    this.touchSteerX = 0;
    this.touchSteerY = 0;
    this.touchActiveId = null;
  }

  private handleBlur = (): void => {
    this.releaseAllControls();
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.handleBlur();
      if (this.phase === 'playing') this.togglePause();
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    if (e.pointerType === 'mouse' && e.button === 0) {
      this.touchFiring = true;
      this.fireBuffered = true;
    } else if (e.pointerType === 'touch') {
      if (this.touchActiveId !== null) return;
      this.touchActiveId = e.pointerId;
      this.touchOriginX = e.clientX;
      this.touchOriginY = e.clientY;
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Pointer capture is unavailable in some embedded browsers.
      }
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.touchActiveId !== e.pointerId || this.phase !== 'playing') return;
    const dx = (e.clientX - this.touchOriginX) / 72;
    const dy = -(e.clientY - this.touchOriginY) / 72;
    this.touchSteerX = clamp(dx, -1, 1);
    this.touchSteerY = clamp(dy, -1, 1);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      this.touchFiring = false;
    }
    if (this.touchActiveId === e.pointerId) {
      this.touchActiveId = null;
      this.touchSteerX = 0;
      this.touchSteerY = 0;
    }
  };

  private handleResize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, rect.width || window.innerWidth);
    const height = Math.max(1, rect.height || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.floor(width / 2), Math.floor(height / 2));
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    const dt = Math.min(rawDt, 0.05);

    this.worldTime += dt;

    // Decay juice overlays even during hitstop
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    if (this.shakeTrauma > 0) this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.2);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toast = null;
      }
    }

    if (this.phase === 'title' || this.phase === 'hangar') {
      this.updateTitleTour(dt);
    } else if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        this.updatePlaying(dt);
      }
    }

    this.updateAtmosphereAndBiome();
    this.updateParticles(dt);
    this.updateShockwaves(dt);
    this.updateCamera(dt);

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.095) {
      this.hudEmitAccum = 0;
      this.emitSnapshot();
    }

    this.scheduleNextFrame();
  }

  private updateTitleTour(dt: number): void {
    const cruiseSpeed = 38;
    this.scrollZ += cruiseSpeed * dt;
    if (this.phase === 'hangar') {
      this.player.x = -2.2;
      this.player.y = 9.4 + Math.sin(this.worldTime * 1.6) * 0.35;
      this.player.bank = -0.18 + Math.sin(this.worldTime * 0.7) * 0.09;
      this.player.pitch = Math.cos(this.worldTime * 1.2) * 0.04;
    } else {
      this.player.x = Math.sin(this.worldTime * 0.42) * 5.2;
      this.player.y = 9.4 + Math.sin(this.worldTime * 0.72) * 0.9;
      this.player.bank = -Math.cos(this.worldTime * 0.42) * 0.28;
      this.player.pitch = Math.cos(this.worldTime * 0.72) * 0.08;
    }

    this.syncPlayerRig(dt, false);
    this.scrollScenery(cruiseSpeed, dt);
    this.sound.updateEngine(false, 0, false);

    // Recycle vista gates in title tour
    for (const g of this.gates) {
      g.z += cruiseSpeed * dt;
      g.rig.group.position.z = g.z;
      g.rig.haloGroup.rotation.z += dt * 0.45;
      g.rig.counterHalo.rotation.z -= dt * 0.9;
      g.rig.portalMat.uniforms.uTime.value = this.worldTime;
      if (g.z > PLAY_BOUNDS.despawnZ) {
        g.z -= 195;
        g.x = Math.sin(g.id * 1.9) * 6.5;
        g.y = 9.2 + Math.cos(g.id * 1.4) * 1.4;
        g.rig.group.position.set(g.x, g.y, g.z);
      }
    }
  }

  private updatePlaying(dt: number): void {
    let inputX = this.touchSteerX;
    let inputY = this.touchSteerY;
    if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) inputX -= 1;
    if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) inputX += 1;
    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) inputY += 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) inputY -= 1;

    if (this.overdriveBuffered) {
      this.overdriveBuffered = false;
      if (tryActivateOverdrive(this.player)) {
        this.sound.playOverdrive();
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
        this.spawnShockwave(this.player.x, this.player.y, PLAY_BOUNDS.playerZ, 0x62f8ff, 14);
        this.showToast('OVERDRIVE', 'cyan', 'PHASE SHIELD ACTIVE');
      }
    }

    const diff = computeDifficulty(this.player.distance, this.player.elapsedSec);
    const activePlane = getPlaneDef(this.progress.selectedPlane);
    stepPlayerMovement(this.player, inputX, inputY, dt, {
      ...diff,
      baseSpeed: diff.baseSpeed + activePlane.speedBonus,
    });

    // Check sector shift fanfare
    const sector = getSectorBlend(this.player.distance);
    if (sector.index !== this.lastSectorIndex) {
      this.lastSectorIndex = sector.index;
      this.sound.playSectorShift();
      this.showToast(sector.current.name, 'gold', `SECTOR ${sector.index + 1 + sector.cycleCount * SECTORS.length}`);
    }

    // Check Level Up celebration milestone!
    const lvInfo = computeLevelFromDistance(this.player.distance);
    if (lvInfo.level > this.lastLevel) {
      this.lastLevel = lvInfo.level;
      const bonusCoins = COIN_REWARDS.levelUpBase + lvInfo.level * 15;
      this.awardCoins(bonusCoins);
      if (lvInfo.level > this.progress.highestLevel) {
        this.progress = { ...this.progress, highestLevel: lvInfo.level };
        saveProgress(this.progress);
      }
      this.sound.playLevelUp();
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
      this.spawnShockwave(this.player.x, this.player.y, 0, 0xffd029, 15);
      this.spawnBurst(this.player.x, this.player.y, -2, 0xffd029, 28, 22);
      this.showToast(`LEVEL ${lvInfo.level}!`, 'gold', `+${bonusCoins} GOLD STARS`);
    }

    if (this.coinPitchResetTimer > 0) {
      this.coinPitchResetTimer = Math.max(0, this.coinPitchResetTimer - dt);
      if (this.coinPitchResetTimer === 0) this.coinPitchStreak = 0;
    }

    if (this.keysHeld.has('Space') || this.touchFiring || this.fireBuffered) {
      this.fireBuffered = false;
      this.firePlayerCannons();
    }

    this.scrollZ += this.player.speed * dt;
    this.syncPlayerRig(dt, this.player.overdriveTimer > 0);
    this.scrollScenery(this.player.speed, dt);
    this.sound.updateEngine(
      true,
      clamp((this.player.speed - 48) / 68, 0, 1),
      this.player.overdriveTimer > 0,
      this.player.combo >= 5 || this.player.gateStreak >= 4,
    );

    // Spawn gates (occasional curved 3-gate slalom chains for thrilling rhythm!)
    this.nextGateTimer -= dt;
    if (this.nextGateTimer <= 0) {
      if (this.slalomRemaining > 0) {
        this.slalomRemaining -= 1;
        this.nextGateTimer = 1.05;
        const stepIdx = 2 - this.slalomRemaining;
        const gx = clamp(this.slalomAnchorX + this.slalomDir * stepIdx * 7.2, -14, 14);
        const gy = clamp(8.5 + Math.sin(stepIdx * 1.4) * 3.2, 5.5, 14.5);
        this.spawnGate(gx, gy, PLAY_BOUNDS.spawnZ, diff.gateRadius);
      } else {
        const startSlalom = Math.random() < 0.36;
        if (startSlalom) {
          this.slalomRemaining = 2;
          this.slalomDir = Math.random() < 0.5 ? -1 : 1;
          this.slalomAnchorX = this.slalomDir < 0 ? 7.5 : -7.5;
          this.nextGateTimer = 1.05;
          this.spawnGate(this.slalomAnchorX, 8.8, PLAY_BOUNDS.spawnZ, diff.gateRadius);
        } else {
          this.nextGateTimer = lerp(2.7, 1.95, clamp(this.player.elapsedSec / 90, 0, 1));
          const gx = (Math.random() - 0.5) * 24;
          const gy = 6.2 + Math.random() * 9.5;
          this.spawnGate(gx, gy, PLAY_BOUNDS.spawnZ, diff.gateRadius);
        }
      }
    }

    // Spawn curved ribbons of glowing golden Star Coins for thrilling target lines!
    this.nextCoinTimer -= dt;
    if (this.nextCoinTimer <= 0 && this.starCoins.length < 18) {
      this.nextCoinTimer = 3.2;
      const cx = (Math.random() - 0.5) * 20;
      const cy = 6.2 + Math.random() * 8.5;
      this.spawnCoinRibbon(cx, cy, PLAY_BOUNDS.spawnZ + 20, 5);
    }

    // Update Star Coins with smooth Star Magnet pull!
    const magnetR = getMagnetRadius(this.progress);
    for (let i = this.starCoins.length - 1; i >= 0; i--) {
      const s = this.starCoins[i];
      s.z += this.player.speed * dt;
      const distToShip = Math.hypot(this.player.x - s.x, this.player.y - s.y, s.z);
      if (distToShip < magnetR && s.z > -45 && s.z < 6) {
        const pull = (1 - distToShip / magnetR) * 26 * dt;
        s.x += (this.player.x - s.x) * Math.min(1, pull);
        s.y += (this.player.y - s.y) * Math.min(1, pull);
      }
      s.group.position.set(s.x, s.y + Math.sin(this.worldTime * 4.5 + i) * 0.28, s.z);
      const body = s.group.getObjectByName('coin-body');
      const star = s.group.getObjectByName('coin-star');
      if (body) body.rotation.z += dt * 3.8;
      if (star) star.rotation.y += dt * 5.2;

      if (!s.collected && Math.hypot(this.player.x - s.x, this.player.y - s.y, s.z) < 2.8) {
        s.collected = true;
        this.coinsPicked += 1;
        this.awardCoins(COIN_REWARDS.starCoin);
        awardScore(this.player, SCORE_VALUES.coinPickup, false);
        this.sound.playCoin(this.coinPitchStreak, clamp(s.x / 13, -0.85, 0.85));
        this.coinPitchStreak = Math.min(10, this.coinPitchStreak + 1);
        this.coinPitchResetTimer = 1.6;
        this.spawnBurst(s.x, s.y, s.z, 0xffd747, 7, 10);
      }

      if (s.collected || s.z > PLAY_BOUNDS.despawnZ) {
        this.scene.remove(s.group);
        this.starCoins.splice(i, 1);
      }
    }

    // Spawn luminous emerald Shield Repair Cell periodically
    this.nextRepairTimer -= dt;
    if (this.nextRepairTimer <= 0 && this.repairCells.length < 1) {
      this.nextRepairTimer = this.player.hull < this.player.maxHull ? 10.5 : 17.0;
      const rx = (Math.random() - 0.5) * 24;
      const ry = 5.5 + Math.random() * 10;
      const grp = createRepairCell();
      grp.position.set(rx, ry, PLAY_BOUNDS.spawnZ - 15);
      this.scene.add(grp);
      this.repairCells.push({ x: rx, y: ry, z: PLAY_BOUNDS.spawnZ - 15, group: grp, collected: false });
    }

    // Update repair cells
    for (let i = this.repairCells.length - 1; i >= 0; i--) {
      const c = this.repairCells[i];
      c.z += this.player.speed * dt;
      c.group.position.set(c.x, c.y + Math.sin(this.worldTime * 3.8 + i) * 0.55, c.z);
      const core = c.group.getObjectByName('repair-core');
      const rA = c.group.getObjectByName('repair-ring-a');
      const rB = c.group.getObjectByName('repair-ring-b');
      if (core) core.rotation.y += dt * 2.8;
      if (rA) rA.rotation.z += dt * 2.2;
      if (rB) rB.rotation.x -= dt * 2.4;

      if (!c.collected && Math.hypot(this.player.x - c.x, this.player.y - c.y, c.z) < 3.4) {
        c.collected = true;
        this.sound.playHeal();
        const healed = repairHull(this.player, 1);
        this.player.overdrive = Math.min(100, this.player.overdrive + 25);
        this.spawnShockwave(c.x, c.y, c.z, 0x3dffb0, 10);
        this.spawnBurst(c.x, c.y, c.z, 0x3dffb0, 18, 18);
        if (healed) {
          this.showToast('SHIELD +1', 'emerald', `${this.player.hull}/${this.player.maxHull} HULL RESTORED`);
        } else {
          const pts = awardScore(this.player, SCORE_VALUES.repairOverhealBonus, true);
          this.showToast(`OVERCHARGE +${pts}`, 'emerald', 'FULL HULL BONUS');
        }
      }
      if (c.collected || c.z > PLAY_BOUNDS.despawnZ) {
        this.scene.remove(c.group);
        this.repairCells.splice(i, 1);
      }
    }

    // Spawn enemies
    this.nextEnemyTimer -= dt;
    if (this.nextEnemyTimer <= 0 && this.enemies.length < 9) {
      this.nextEnemyTimer = diff.spawnIntervalSec;
      const roll = Math.random();
      const kind: EnemyKind =
        roll < diff.shardChance
          ? 'shard'
          : roll < diff.shardChance + diff.hunterChance
            ? 'hunter'
            : 'obelisk';
      this.spawnEnemy(kind);
    }

    // Update gates & pass-through detection (with PERFECT bullseye bonus + 5-streak shield restore!)
    const sectorGlow = lerpColorHex(sector.current.gateGlow, sector.next.gateGlow, sector.blendT);
    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.z += this.player.speed * dt;
      g.rig.group.position.z = g.z;
      g.rig.haloGroup.rotation.z += dt * (g.cleared ? 3.2 : 0.72);
      g.rig.counterHalo.rotation.z -= dt * (g.cleared ? 4.4 : 1.35);
      g.rig.glowMat.color.setHex(g.cleared ? 0xffffff : sectorGlow);
      g.rig.glowMat.emissive.setHex(g.cleared ? 0xffd56e : sectorGlow);
      g.rig.portalMat.uniforms.uTime.value = this.worldTime;
      (g.rig.portalMat.uniforms.uColor.value as THREE.Color).setHex(g.cleared ? 0xffd56e : sectorGlow);
      g.rig.portalMat.uniforms.uOpacity.value = g.cleared ? 0.16 : 0.48;
      (g.rig.coronaMat.uniforms.uColor.value as THREE.Color).setHex(g.cleared ? 0xffd56e : sectorGlow);
      g.rig.coronaMat.uniforms.uOpacity.value = g.cleared ? 0.18 : 0.44;

      if (!g.cleared && !g.missed && g.z >= -1.8 && g.z <= 2.4) {
        const d = Math.hypot(this.player.x - g.x, this.player.y - g.y);
        if (d <= g.radius + 1.15) {
          g.cleared = true;
          this.player.gatesCleared += 1;
          this.player.gateStreak += 1;
          const isPerfect = d <= g.radius * PLAYER_CONSTANTS.perfectGateRadiusFrac;
          if (isPerfect) {
            this.player.perfectGates += 1;
            this.awardCoins(COIN_REWARDS.perfectGate);
            this.player.overdrive = Math.min(100, this.player.overdrive + 26);
            const pts = awardScore(this.player, SCORE_VALUES.gateClear + SCORE_VALUES.perfectGateBonus, true);
            this.sound.playPerfectGate(this.player.combo, clamp(g.x / 13, -0.8, 0.8));
            this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.25);
            this.spawnShockwave(g.x, g.y, g.z, 0xffd25c, g.radius * 2.8);
            this.spawnBurst(g.x, g.y, g.z, 0xffd25c, 22, 22);
            if (this.player.gateStreak % 5 === 0 && repairHull(this.player, 1)) {
              this.sound.playHeal();
              this.showToast(`PERFECT +${pts}`, 'emerald', `STREAK ×${this.player.gateStreak} · +1 HULL`);
            } else {
              this.showToast(`PERFECT +${pts}`, 'gold', `+${COIN_REWARDS.perfectGate} STARS · STREAK ×${this.player.gateStreak}`);
            }
          } else {
            this.awardCoins(COIN_REWARDS.gateClear);
            this.player.overdrive = Math.min(100, this.player.overdrive + 16);
            const pts = awardScore(this.player, SCORE_VALUES.gateClear, true);
            this.sound.playGateClear(this.player.combo, clamp(g.x / 13, -0.8, 0.8));
            this.spawnShockwave(g.x, g.y, g.z, sectorGlow, g.radius * 2.2);
            this.spawnBurst(g.x, g.y, g.z, sectorGlow, 14, 15);
            if (this.player.gateStreak % 5 === 0 && repairHull(this.player, 1)) {
              this.sound.playHeal();
              this.showToast(`GATE +${pts}`, 'emerald', `STREAK ×${this.player.gateStreak} · +1 HULL`);
            } else {
              this.showToast(`GATE +${pts}`, 'cyan', `COMBO ×${this.player.combo}`);
            }
          }
        } else if (g.z > 2.2) {
          g.missed = true;
          this.player.gateStreak = 0;
        }
      }

      if (g.z > PLAY_BOUNDS.despawnZ) {
        this.scene.remove(g.rig.group);
        this.gates.splice(i, 1);
      }
    }

    // Attack token budget for Hunters
    let activeTokens = 0;
    for (const e of this.enemies) {
      if (!e.logic.dead && e.logic.kind === 'hunter' && e.logic.attackToken) {
        activeTokens++;
      }
    }

    // Update enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const entry = this.enemies[i];
      const e = entry.logic;

      if (!e.dead && e.kind === 'hunter' && !e.attackToken && activeTokens < diff.maxActiveAttackers) {
        e.attackToken = true;
        activeTokens++;
      }

      const prevPhase = e.phase;
      const res = stepEnemyPolicy(
        e,
        this.player.x,
        this.player.y,
        this.player.speed,
        diff.enemySpeedScale,
        dt,
      );

      if (res.shouldFireProjectile && !e.dead) {
        this.fireEnemyLance(entry);
      }

      if (prevPhase !== 'telegraph' && e.phase === 'telegraph' && !entry.telegraphSounded) {
        entry.telegraphSounded = true;
        if (e.kind === 'hunter') this.sound.playTelegraph(clamp(e.x / 13, -0.85, 0.85));
      }

      // Apply visual rig animation
      entry.group.position.set(e.x, e.y, e.z);

      if (e.dead) {
        const t = e.deathTimer / 0.35;
        const shrink = Math.max(0.01, 1 - t);
        entry.group.scale.setScalar(shrink);
        entry.group.rotation.z += dt * 9;
        entry.group.rotation.x += dt * 5;
        if (e.deathTimer >= 0.35 || e.z > PLAY_BOUNDS.despawnZ) {
          this.scene.remove(entry.group);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (entry.hunter) {
        const h = entry.hunter;
        h.group.rotation.z = Math.sin(e.age * 2.5 + e.seed) * 0.28;
        const tele = e.phase === 'telegraph';
        h.telegraphBeam.visible = tele;
        h.telegraphRing.visible = tele;
        if (tele) {
          const pulse = 0.7 + Math.sin(this.worldTime * 34) * 0.35;
          h.telegraphRing.scale.setScalar(clamp(e.phaseTimer * 2.2, 0.4, 1.45));
          (h.telegraphBeam.material as THREE.MeshBasicMaterial).opacity = pulse * 0.85;
        }
        h.coreMat.emissive.setHex(e.hitFlash > 0.2 ? 0xffffff : tele ? 0xffbb33 : 0xff3b2f);
        h.coreMat.emissiveIntensity = e.hitFlash > 0.2 ? 3.5 : tele ? 2.8 : 1.7;
      } else if (entry.obelisk) {
        const o = entry.obelisk;
        o.coreMesh.rotation.y += dt * 2.4;
        o.ringUpper.rotation.z -= dt * 1.4;
        o.beamPivot.rotation.z = e.sweepAngle;
        o.beamMat.opacity = e.phase === 'telegraph' ? 0.3 + Math.sin(this.worldTime * 28) * 0.2 : 0.86;
        o.coreMat.emissive.setHex(e.hitFlash > 0.2 ? 0xffffff : 0xff9224);
      } else if (entry.shard) {
        const s = entry.shard;
        s.outerCage.rotation.x += dt * 1.6;
        s.outerCage.rotation.y += dt * 1.2;
        s.orbitRing.rotation.z -= dt * 2.5;
        s.coreMat.emissive.setHex(
          e.hitFlash > 0.2 ? 0xffffff : e.phase === 'telegraph' ? 0xff9933 : 0xe62943,
        );
      }

      // Check proximity against player
      const prox = evaluateSphereProximity(
        this.player.x,
        this.player.y,
        PLAY_BOUNDS.playerZ,
        PLAYER_CONSTANTS.hitRadius,
        e.x,
        e.y,
        e.z,
        e.radius,
      );

      if (prox === 'hit') {
        if (this.player.overdriveTimer > 0) {
          this.killEnemy(entry, true);
        } else {
          this.damagePlayer();
          this.killEnemy(entry, false, true);
        }
      } else if (prox === 'graze' && !e.grazed) {
        e.grazed = true;
        this.player.grazes += 1;
        this.player.overdrive = Math.min(100, this.player.overdrive + 14);
        const pts = awardScore(this.player, SCORE_VALUES.graze, true);
        this.sound.playGraze(clamp((e.x - this.player.x) / 6, -0.85, 0.85));
        this.spawnBurst((this.player.x + e.x) * 0.5, (this.player.y + e.y) * 0.5, 0, 0xffdd75, 10, 14);
        this.showToast(`GRAZE +${pts}`, 'gold', `COMBO ×${this.player.combo}`);
      }

      // Obelisk sweeping beam collision check
      if (entry.obelisk && e.phase === 'attack' && Math.abs(e.z - PLAY_BOUNDS.playerZ) < 1.8) {
        const dx = this.player.x - e.x;
        const dy = this.player.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1.8 && dist < 8.1) {
          const cos = Math.cos(e.sweepAngle);
          const sin = Math.sin(e.sweepAngle);
          const perp = Math.abs(-dx * sin + dy * cos);
          if (perp < 1.25) {
            this.damagePlayer();
          }
        }
      }

      if (e.z > PLAY_BOUNDS.despawnZ) {
        this.scene.remove(entry.group);
        this.enemies.splice(i, 1);
      }
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;
      pr.mesh.position.set(pr.x, pr.y, pr.z);

      let remove = pr.life <= 0 || pr.z < -230 || pr.z > 35;

      if (pr.friendly && !remove) {
        for (const entry of this.enemies) {
          if (entry.logic.dead) continue;
          const dist = Math.hypot(pr.x - entry.logic.x, pr.y - entry.logic.y, pr.z - entry.logic.z);
          if (dist < entry.logic.radius + 1.25) {
            const laserDmg = getLaserStats(this.progress).damage;
            entry.logic.hp -= laserDmg;
            entry.logic.hitFlash = 1.0;
            this.spawnBurst(pr.x, pr.y, pr.z, getPlaneDef(this.progress.selectedPlane).boltColor, 8, 14);
            if (entry.logic.hp <= 0) {
              this.killEnemy(entry, false);
            }
            remove = true;
            break;
          }
        }
      } else if (!pr.friendly && !remove) {
        const prox = evaluateSphereProximity(
          this.player.x,
          this.player.y,
          PLAY_BOUNDS.playerZ,
          PLAYER_CONSTANTS.hitRadius * 0.9,
          pr.x,
          pr.y,
          pr.z,
          0.75,
          1.9,
        );
        if (prox === 'hit') {
          this.damagePlayer();
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private killEnemy(entry: EnemyEntity, ramKill: boolean, silent = false): void {
    if (entry.logic.dead) return;
    entry.logic.dead = true;
    entry.logic.deathTimer = 0;

    if (entry.hunter) {
      entry.hunter.telegraphBeam.visible = false;
      entry.hunter.telegraphRing.visible = false;
    }

    const color = entry.logic.kind === 'obelisk' ? 0xffb347 : entry.logic.kind === 'hunter' ? 0xff6b3d : 0xff4858;
    this.spawnBurst(entry.logic.x, entry.logic.y, entry.logic.z, color, 20, 22);
    this.spawnShockwave(entry.logic.x, entry.logic.y, entry.logic.z, color, 9.5);

    if (!silent) {
      this.player.kills += 1;
      this.player.overdrive = Math.min(100, this.player.overdrive + 11);
      const coinAmt =
        entry.logic.kind === 'obelisk'
          ? COIN_REWARDS.obeliskKill
          : entry.logic.kind === 'hunter'
            ? COIN_REWARDS.hunterKill
            : COIN_REWARDS.shardKill;
      this.awardCoins(coinAmt);
      const base =
        entry.logic.kind === 'obelisk'
          ? SCORE_VALUES.obeliskCoreKill
          : entry.logic.kind === 'hunter'
            ? SCORE_VALUES.hunterKill
            : SCORE_VALUES.shardKill;
      const pts = awardScore(this.player, base + (ramKill ? SCORE_VALUES.overdriveRamBonus : 0), ramKill);
      this.sound.playExplosion(entry.logic.kind !== 'shard', clamp(entry.logic.x / 13, -0.85, 0.85));
      this.hitstopTimer = entry.logic.kind === 'obelisk' ? 0.055 : 0.036;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.34);
      if (ramKill) {
        this.showToast(`SHATTER +${pts}`, 'cyan', 'OVERDRIVE RAM');
      }
      this.checkMissions();
    }
  }

  private damagePlayer(): void {
    const res = applyPlayerDamage(this.player, 1);
    if (!res.damaged) return;

    this.sound.playPlayerHit();
    this.damageFlash = 1.0;
    this.hitstopTimer = 0.068;
    this.shakeTrauma = 0.92;
    this.spawnBurst(this.player.x, this.player.y, 0, 0xff5a45, 22, 20);
    this.spawnShockwave(this.player.x, this.player.y, 0, 0xff5a45, 11);

    if (res.dead) {
      const prevBest = this.bestScore;
      this.checkMissions();
      const baseSummary = buildRunSummary(this.player, prevBest);
      this.summary = {
        ...baseSummary,
        levelReached: computeLevelFromDistance(this.player.distance).level,
        coinsEarned: this.runCoins,
        totalCoins: this.progress.coins,
      };
      if (this.summary.bestScore > this.bestScore) {
        this.bestScore = this.summary.bestScore;
        saveBestScore(this.bestScore);
      }
      this.keysHeld.clear();
      this.sound.updateEngine(false, 0, false);
      this.setPhase('gameover');
    } else {
      this.showToast('SHIELD BREACH', 'danger', `${this.player.hull}/${this.player.maxHull} HULL`);
    }
  }

  private syncPlayerRig(dt: number, overdriveActive: boolean): void {
    this.playerRig.group.position.set(this.player.x, this.player.y, PLAY_BOUNDS.playerZ);
    this.playerRig.group.rotation.order = 'YXZ';

    // Crisp 360° barrel-roll visual spin during dodge dash
    let rollExtra = 0;
    if (this.player.barrelRollTimer > 0) {
      const p = 1 - this.player.barrelRollTimer / PLAYER_CONSTANTS.barrelRollDuration;
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      rollExtra = -this.player.barrelRollDir * eased * Math.PI * 2;
    }

    this.playerRig.group.rotation.z = this.player.bank + rollExtra;
    this.playerRig.group.rotation.x = this.player.pitch;
    this.playerRig.group.rotation.y = this.player.bank * 0.22;

    // Blink lightly when invulnerable after taking damage
    this.playerRig.group.visible =
      this.player.invulnTimer <= 0 || Math.floor(this.worldTime * 22) % 2 === 0;

    // Animated dual-layer shock-diamond afterburners
    const fever = this.player.combo >= PLAYER_CONSTANTS.feverComboThreshold;
    const flicker = 0.85 + Math.sin(this.worldTime * 52) * 0.15;
    const lenScale = (overdriveActive ? 2.25 : fever ? 1.55 : 1.05 + (this.player.speed - 48) * 0.012) * flicker;
    this.playerRig.exhaustLeft.scale.set(overdriveActive ? 1.42 : 1, overdriveActive ? 1.42 : 1, lenScale);
    this.playerRig.exhaustRight.scale.set(overdriveActive ? 1.42 : 1, overdriveActive ? 1.42 : 1, lenScale);
    this.playerRig.exhaustCoreLeft.scale.set(1, 1, lenScale * 0.92);
    this.playerRig.exhaustCoreRight.scale.set(1, 1, lenScale * 0.92);
    this.playerRig.thrusterLight.intensity = overdriveActive ? 18.0 : fever ? 13.5 * flicker : 10.0 * flicker;
    this.playerRig.thrusterLight.color.setHex(fever && !overdriveActive ? 0xffb84d : 0x24f0ff);

    // Overdrive phase shell & supersonic Mach vapor cone
    const shellMat = this.playerRig.shieldShell.material as THREE.MeshBasicMaterial;
    const targetOp = overdriveActive ? 0.36 : 0.0;
    shellMat.opacity += (targetOp - shellMat.opacity) * (1 - Math.exp(-10 * dt));
    this.playerRig.shieldShell.rotation.y += dt * 3.5;

    const machMat = this.playerRig.machCone.material as THREE.MeshBasicMaterial;
    const machTarget = overdriveActive ? 0.22 : this.player.barrelRollTimer > 0 ? 0.16 : fever ? 0.09 : 0.0;
    machMat.opacity += (machTarget - machMat.opacity) * (1 - Math.exp(-11 * dt));
    machMat.color.setHex(overdriveActive ? 0xffdc7a : 0x4ef6ff);
    this.playerRig.machCone.scale.setScalar(1 + Math.sin(this.worldTime * 38) * 0.05);

    // Dynamic glowing plasma muzzle flash decay & lighting
    if (this.muzzleFlash > 0) {
      this.muzzleFlash = Math.max(0, this.muzzleFlash - dt * 11);
    }
    const mOp = this.muzzleFlash * 0.92;
    const mScale = 0.75 + this.muzzleFlash * 0.85;
    (this.playerRig.muzzleLeft.material as THREE.ShaderMaterial).uniforms.uOpacity.value = mOp;
    (this.playerRig.muzzleRight.material as THREE.ShaderMaterial).uniforms.uOpacity.value = mOp;
    const isTri = getPlaneDef(this.progress.selectedPlane).boltCount === 3;
    (this.playerRig.muzzleCenter.material as THREE.ShaderMaterial).uniforms.uOpacity.value = isTri ? mOp : 0;
    this.playerRig.muzzleLeft.scale.setScalar(mScale);
    this.playerRig.muzzleRight.scale.setScalar(mScale);
    this.playerRig.muzzleCenter.scale.setScalar(mScale * 1.15);
    this.playerRig.muzzleLight.intensity = this.muzzleFlash * 14.0;

    // Low-altitude ocean rooster-tail spray + fever gold engine sparks
    if (this.phase === 'playing') {
      if (this.player.y < 8.4 && Math.random() < 0.65) {
        this.spawnBurst(this.player.x + (Math.random() - 0.5) * 2.2, 0.6, 1.5, 0x3ef0ff, 1, 9);
      }
      if (fever && Math.random() < 0.45) {
        this.spawnBurst(this.player.x + (Math.random() - 0.5) * 1.4, this.player.y, 2.2, 0xffcc59, 1, 6);
      }
      if (Math.random() < 0.14) this.checkMissions();
    }

    // Update smooth tapered wingtip vapor ribbon meshes
    const worldSpeed = this.phase === 'playing' ? this.player.speed : 38;
    const shiftZ = worldSpeed * dt * 0.44;
    this.playerRig.wingtipTrailLeft.getWorldPosition(_vecA);
    this.playerRig.wingtipTrailRight.getWorldPosition(_vecB);
    const updateRibbon = (pts: THREE.Vector3[], geo: THREE.BufferGeometry, tip: THREE.Vector3) => {
      for (let i = pts.length - 1; i > 0; i--) {
        pts[i].x = lerp(pts[i].x, pts[i - 1].x, 0.56);
        pts[i].y = lerp(pts[i].y, pts[i - 1].y, 0.56);
        pts[i].z = pts[i - 1].z + shiftZ;
      }
      pts[0].copy(tip);
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pts.length; i++) {
        const w = 0.11 * (1 - i / (pts.length - 1));
        const p = pts[i];
        posAttr.setXYZ(i * 2, p.x - w, p.y, p.z);
        posAttr.setXYZ(i * 2 + 1, p.x + w, p.y, p.z);
      }
      posAttr.needsUpdate = true;
    };
    updateRibbon(this.trailPointsL, this.trailGeoL, _vecA);
    updateRibbon(this.trailPointsR, this.trailGeoR, _vecB);

    // Sea contact shadow grounded on water surface beneath craft
    this.contactShadow.position.set(this.player.x, 0.38, PLAY_BOUNDS.playerZ + 0.5);
    const heightScale = clamp(1.3 - this.player.y * 0.032, 0.48, 1.15);
    this.contactShadow.scale.setScalar(heightScale);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = clamp(
      0.62 - this.player.y * 0.02,
      0.16,
      0.56,
    );
  }

  private scrollScenery(speed: number, dt: number): void {
    // Pillars
    let dirty = false;
    for (let i = 0; i < this.pillars.length; i++) {
      const p = this.pillars[i];
      p.z += speed * dt;
      if (p.z > 48) {
        p.z -= 340;
        dirty = true;
      }
      _euler.set(0, p.rotY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(p.radius, p.height, p.radius);
      _vecA.set(p.x, -4, p.z);
      _mat4.compose(_vecA, _quat, _scale);
      this.pillarMesh.setMatrixAt(i, _mat4);
    }
    this.pillarMesh.instanceMatrix.needsUpdate = true;
    void dirty;

    // Suspension Bridge Megastructures w/ sweeping twilight searchlights
    for (let bi = 0; bi < this.aqueducts.length; bi++) {
      const bridge = this.aqueducts[bi];
      bridge.group.position.z += speed * dt;
      if (bridge.group.position.z > 42) {
        bridge.group.position.z -= AQUEDUCT_COUNT * 124;
      }
      bridge.searchlights[0].rotation.z = -0.35 + Math.sin(this.worldTime * 0.65 + bi * 1.9) * 0.32;
      bridge.searchlights[1].rotation.z = 0.35 - Math.sin(this.worldTime * 0.65 + bi * 1.9) * 0.32;
    }

    // Coastal sea-mist parallax banks
    for (const m of this.mistSprites) {
      m.z += speed * 0.72 * dt;
      m.x += m.drift * dt;
      if (m.z > 32) {
        m.z -= 300;
      }
      m.sprite.position.set(m.x, m.y, m.z);
    }

    // Volumetric sun shafts glide softly forward
    for (const sh of this.lightShafts) {
      sh.position.z += speed * 0.35 * dt;
      if (sh.position.z > 24) {
        sh.position.z -= 210;
      }
    }

    // Floating 3D glowing embers/sparks rush past camera
    for (let i = 0; i < this.embers.length; i++) {
      const em = this.embers[i];
      em.z += speed * em.speedMul * dt;
      em.y += Math.sin(this.worldTime * 2.4 + em.phase) * dt * 1.4;
      if (em.z > 20) {
        em.z = -180 - Math.random() * 40;
        em.x = (Math.random() - 0.5) * 62;
        em.y = 1.5 + Math.random() * 26;
      }
      _euler.set(this.worldTime * 2.2 + em.phase, this.worldTime * 1.6, 0);
      _quat.setFromEuler(_euler);
      const pulse = em.size * (0.75 + 0.35 * Math.sin(this.worldTime * 6 + em.phase));
      _scale.setScalar(pulse);
      _vecA.set(em.x, em.y, em.z);
      _mat4.compose(_vecA, _quat, _scale);
      this.emberMesh.setMatrixAt(i, _mat4);
    }
    this.emberMesh.instanceMatrix.needsUpdate = true;

    // Slipstream speed lines
    for (let i = 0; i < this.speedLines.length; i++) {
      const sl = this.speedLines[i];
      sl.z += speed * 1.45 * sl.speedMul * dt;
      if (sl.z > 18) {
        sl.z = -180 - Math.random() * 40;
        sl.x = (Math.random() - 0.5) * 58;
        sl.y = 3 + Math.random() * 22;
      }
      _euler.set(0, 0, 0);
      _quat.identity();
      const stretch = sl.len * (this.player.overdriveTimer > 0 ? 1.8 : 1.0);
      _scale.set(1, 1, stretch);
      _vecA.set(sl.x, sl.y, sl.z);
      _mat4.compose(_vecA, _quat, _scale);
      this.speedLineMesh.setMatrixAt(i, _mat4);
    }
    this.speedLineMesh.instanceMatrix.needsUpdate = true;
  }

  private updateAtmosphereAndBiome(): void {
    const sector = getSectorBlend(this.player.distance);
    const cur = sector.current;
    const nxt = sector.next;
    const t = sector.blendT;

    const skyTop = lerpColorHex(cur.skyTop, nxt.skyTop, t);
    const skyHor = lerpColorHex(cur.skyHorizon, nxt.skyHorizon, t);
    const skySun = lerpColorHex(cur.skySun, nxt.skySun, t);
    const fogCol = lerpColorHex(cur.fogColor, nxt.fogColor, t);
    const waterDeep = lerpColorHex(cur.waterDeep, nxt.waterDeep, t);
    const waterShallow = lerpColorHex(cur.waterShallow, nxt.waterShallow, t);
    const waterGlint = lerpColorHex(cur.waterGlint, nxt.waterGlint, t);
    const sunCol = lerpColorHex(cur.sunColor, nxt.sunColor, t);
    const hemiSky = lerpColorHex(cur.hemiSky, nxt.hemiSky, t);
    const hemiGround = lerpColorHex(cur.hemiGround, nxt.hemiGround, t);
    const rockCol = lerpColorHex(cur.rockColor, nxt.rockColor, t);
    const accentCol = lerpColorHex(cur.accentColor, nxt.accentColor, t);
    const gateCol = lerpColorHex(cur.gateGlow, nxt.gateGlow, t);

    const sx = lerp(cur.sunDirection[0], nxt.sunDirection[0], t);
    const sy = lerp(cur.sunDirection[1], nxt.sunDirection[1], t);
    const sz = lerp(cur.sunDirection[2], nxt.sunDirection[2], t);
    _vecB.set(sx, sy, sz).normalize();

    this.skyMat.uniforms.uTime.value = this.worldTime;
    (this.skyMat.uniforms.uTopColor.value as THREE.Color).setHex(skyTop);
    (this.skyMat.uniforms.uHorizonColor.value as THREE.Color).setHex(skyHor);
    (this.skyMat.uniforms.uSunColor.value as THREE.Color).setHex(skySun);
    (this.skyMat.uniforms.uSunDir.value as THREE.Vector3).copy(_vecB);

    this.waterMat.uniforms.uTime.value = this.worldTime;
    this.waterMat.uniforms.uScrollZ.value = this.scrollZ;
    (this.waterMat.uniforms.uDeepColor.value as THREE.Color).setHex(waterDeep);
    (this.waterMat.uniforms.uShallowColor.value as THREE.Color).setHex(waterShallow);
    (this.waterMat.uniforms.uGlintColor.value as THREE.Color).setHex(waterGlint);
    (this.waterMat.uniforms.uAccentColor.value as THREE.Color).setHex(gateCol);
    (this.waterMat.uniforms.uSkyTop.value as THREE.Color).setHex(skyTop);
    (this.waterMat.uniforms.uSkyHorizon.value as THREE.Color).setHex(skyHor);
    (this.waterMat.uniforms.uFogColor.value as THREE.Color).setHex(fogCol);
    this.waterMat.uniforms.uFogDensity.value = lerp(cur.fogDensity, nxt.fogDensity, t);
    (this.waterMat.uniforms.uSunDir.value as THREE.Vector3).copy(_vecB);

    this.fog.color.setHex(fogCol);
    this.fog.density = lerp(cur.fogDensity, nxt.fogDensity, t);
    (this.scene.background as THREE.Color).setHex(fogCol);

    this.sunLight.color.setHex(sunCol);
    this.sunLight.intensity = lerp(cur.sunIntensity, nxt.sunIntensity, t);
    this.sunLight.position.copy(_vecB).multiplyScalar(140);

    this.hemiLight.color.setHex(hemiSky);
    this.hemiLight.groundColor.setHex(hemiGround);
    this.hemiLight.intensity = lerp(cur.hemiIntensity, nxt.hemiIntensity, t);

    (this.shaftMat.uniforms.uColor.value as THREE.Color).setHex(skySun);
    this.emberMat.color.setHex(accentCol);
    this.pillarMat.color.setHex(rockCol);
    for (const m of this.mistSprites) {
      (m.sprite.material as THREE.SpriteMaterial).color.setHex(fogCol);
    }
    for (const br of this.aqueducts) {
      br.stripMat.color.setHex(gateCol);
    }
  }

  private updateParticles(dt: number): void {
    let anyChange = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      anyChange = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.px += p.vx * dt;
      p.py += p.vy * dt;
      p.pz += (p.vz + this.player.speed * 0.25) * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.vz *= 0.94;
      const frac = 1 - p.life / p.maxLife;
      const sc = p.scale * frac;
      _euler.set(p.life * 8, p.life * 6, 0);
      _quat.setFromEuler(_euler);
      _scale.setScalar(sc);
      _vecA.set(p.px, p.py, p.pz);
      _mat4.compose(_vecA, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyChange) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private updateShockwaves(dt: number): void {
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const t = sw.life / sw.maxLife;
      const ease = 1 - (1 - t) * (1 - t);
      const maxS = (sw.mesh.userData.scaleMax as number) || 10;
      sw.mesh.scale.setScalar(1 + ease * maxS);
      sw.mat.opacity = (1 - t) * 0.50;
    }
  }

  private updateCamera(dt: number): void {
    const damp = 1 - Math.exp(-6.2 * dt);
    const portraitPull = this.camera.aspect < 1 ? clamp((1 - this.camera.aspect) * 1.15, 0, 0.75) : 0;

    if (this.phase === 'hangar') {
      // Dramatic rear-3/4 showcase framing the jet cleanly left of the right-side shop drawer, looking down the canyon
      const sway = Math.sin(this.worldTime * 0.65) * 1.4;
      _vecA.set(-4.2 + sway, this.player.y + 2.4 + Math.cos(this.worldTime * 0.5) * 0.45, 10.6);
      _vecB.set(2.2, this.player.y - 0.15, -16);
      this.camPos.lerp(_vecA, damp);
      this.camLook.lerp(_vecB, damp);
    } else if (this.phase === 'title') {
      // Dramatic low-angle cinema hero shot framing the jet cleanly right/lower of the left title lockup
      const targetX = this.player.x + 5.8 + Math.sin(this.worldTime * 0.25) * 0.8;
      const targetY = this.player.y + 0.35 + Math.cos(this.worldTime * 0.3) * 0.35;
      const targetZ = 14.5 + portraitPull * 10;
      _vecA.set(targetX, Math.max(4.4, targetY), targetZ);
      _vecB.set(this.player.x - 1.2, this.player.y + 1.2, -32);
      this.camPos.lerp(_vecA, damp);
      this.camLook.lerp(_vecB, damp);
    } else {
      const targetX = this.player.x * (0.72 + portraitPull * 0.34);
      const targetY = this.player.y + 3.45 + portraitPull * 1.6;
      const targetZ = (this.player.overdriveTimer > 0 ? 15.6 : 13.4) + portraitPull * 9.5;
      _vecA.set(targetX, targetY, targetZ);
      _vecB.set(this.player.x * 0.88, this.player.y + 0.55, -38);
      this.camPos.lerp(_vecA, damp);
      this.camLook.lerp(_vecB, damp);
    }

    // Dynamic FOV kick for speed surge & portrait readability
    const targetFov =
      (this.phase === 'title'
        ? 54
        : 60 + clamp((this.player.speed - 50) * 0.22, 0, 14) + (this.player.overdriveTimer > 0 ? 8 : 0)) +
      portraitPull * 16;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5.5 * dt));
      this.camera.updateProjectionMatrix();
    }

    // Trauma-squared decaying rotational shake
    const shake = this.shakeTrauma * this.shakeTrauma;
    const sx = shake * (Math.sin(this.worldTime * 71) * 0.85);
    const sy = shake * (Math.cos(this.worldTime * 89) * 0.65);

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
    this.camera.rotation.z += this.player.bank * 0.14 + shake * Math.sin(this.worldTime * 53) * 0.04;
  }

  private computeReticle(): ReticleState {
    if (this.phase !== 'playing') {
      return { locked: false, screenX: 0.5, screenY: 0.5, targetKind: null };
    }
    const lock = this.findLockTarget();
    if (!lock) {
      return { locked: false, screenX: 0.5, screenY: 0.5, targetKind: null };
    }
    _vecC.set(lock.logic.x, lock.logic.y, lock.logic.z).project(this.camera);
    if (_vecC.z < -1 || _vecC.z > 1) {
      return { locked: false, screenX: 0.5, screenY: 0.5, targetKind: null };
    }
    return {
      locked: true,
      screenX: clamp((_vecC.x + 1) * 0.5, 0.08, 0.92),
      screenY: clamp((1 - _vecC.y) * 0.5, 0.08, 0.92),
      targetKind: lock.logic.kind,
    };
  }

  private emitSnapshot(): void {
    const sector = getSectorBlend(this.player.distance);
    const best = Math.max(this.bestScore, Math.round(this.player.score));
    const rank = computePilotRank(best);
    const lv = computeLevelFromDistance(this.player.distance);
    const activePlane = getPlaneDef(this.progress.selectedPlane);
    this.onSnapshot({
      phase: this.phase,
      score: Math.round(this.player.score),
      bestScore: best,
      rankTitle: rank.title,
      coins: this.progress.coins,
      runCoins: this.runCoins,
      level: lv.level,
      levelProgress: lv.progress,
      selectedPlane: activePlane.id,
      planeName: activePlane.name,
      boltHex: activePlane.boltHex,
      distance: Math.round(this.player.distance),
      speedKmh: Math.round(this.player.speed * 14.5),
      combo: this.player.combo,
      comboTimerFrac: clamp(this.player.comboTimer / PLAYER_CONSTANTS.comboDuration, 0, 1),
      feverActive: this.player.combo >= PLAYER_CONSTANTS.feverComboThreshold,
      gateStreak: this.player.gateStreak,
      hull: this.player.hull,
      maxHull: this.player.maxHull,
      damageFlash: this.damageFlash,
      overdrive: Math.round(this.player.overdrive),
      overdriveActive: this.player.overdriveTimer > 0,
      dashReady: this.player.barrelRollCooldown <= 0,
      dashCooldownFrac: clamp(this.player.barrelRollCooldown / PLAYER_CONSTANTS.barrelRollCooldown, 0, 1),
      sectorIndex: sector.index + 1 + sector.cycleCount * SECTORS.length,
      sectorName: sector.current.name,
      sectorProgress: sector.progress,
      muted: this.sound.isMuted(),
      reticle: this.computeReticle(),
      toast: this.toast,
      summary: this.summary,
      lowHullDanger: this.phase === 'playing' && this.player.hull <= 2,
      firingActive: this.phase === 'playing' && (this.keysHeld.has('Space') || this.touchFiring),
      progress: this.progress,
      missions: this.missions,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.sound.dispose();
    this.textures.dispose();
    if (this.composer) {
      this.composer.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
