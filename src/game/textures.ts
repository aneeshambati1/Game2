import * as THREE from 'three';

export interface ProceduralTextureSet {
  rockMap: THREE.Texture;
  rockBump: THREE.CanvasTexture;
  concreteMap: THREE.Texture;
  concreteBump: THREE.CanvasTexture;
  hullMap: THREE.Texture;
  hullBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  mistCloud: THREE.CanvasTexture;
  glowFlare: THREE.CanvasTexture;
  dispose: () => void;
}

const ROCK_URL = '/src/assets/images/rock_strata_tex_1798201246576.jpg';
const CONCRETE_URL = '/src/assets/images/brutalist_concrete_tex_1798201248427.jpg';
const HULL_URL = '/src/assets/images/aero_hull_tex_1798201247283.jpg';

function makeSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createProceduralBump(
  mode: 'rock' | 'concrete' | 'hull',
  maxAniso: number,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeSeededRandom(mode === 'rock' ? 4217 : mode === 'concrete' ? 7731 : 9901);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (mode === 'rock') {
    for (let y = 0; y < size; y += 3) {
      const h = 2 + Math.floor(rand() * 7);
      const v = 40 + Math.floor(rand() * 175);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, h);
    }
    for (let x = 0; x < size; x += 22 + Math.floor(rand() * 20)) {
      ctx.fillStyle = 'rgba(10,10,10,0.85)';
      ctx.fillRect(x, 0, 2, size);
    }
  } else if (mode === 'concrete') {
    for (let y = 0; y < size; y += 64) {
      ctx.fillStyle = 'rgba(20,20,20,0.9)';
      ctx.fillRect(0, y, size, 3);
    }
    for (let i = 0; i < 2400; i++) {
      const v = 70 + Math.floor(rand() * 120);
      ctx.fillStyle = `rgba(${v},${v},${v},0.3)`;
      ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 2);
    }
    // Tie holes
    for (let y = 16; y < size; y += 64) {
      for (let x = 16; x < size; x += 64) {
        ctx.fillStyle = '#181818';
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    ctx.strokeStyle = 'rgba(20,20,20,0.92)';
    ctx.lineWidth = 2;
    [32, 96, 160, 224].forEach((l) => {
      ctx.beginPath();
      ctx.moveTo(0, l);
      ctx.lineTo(size, l);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(l, 0);
      ctx.lineTo(l, size);
      ctx.stroke();
    });
    for (let i = 0; i < 500; i++) {
      const v = 100 + Math.floor(rand() * 80);
      ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
      ctx.fillRect(0, Math.floor(rand() * size), size, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createRadialTexture(inner: string, mid: string, outer: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.42, mid);
  grad.addColorStop(1, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMistTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeSeededRandom(31337);
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 16; i++) {
    const cx = size * (0.28 + rand() * 0.44);
    const cy = size * (0.35 + rand() * 0.3);
    const r = size * (0.18 + rand() * 0.24);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(135, 108, 96, 0.16)');
    g.addColorStop(0.55, 'rgba(72, 56, 52, 0.06)');
    g.addColorStop(1, 'rgba(40, 32, 34, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const loader = new THREE.TextureLoader();

  const loadTiled = (url: string, rx: number, ry: number): THREE.Texture => {
    const tex = loader.load(url);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };

  const rockMap = loadTiled(ROCK_URL, 2.2, 2.8);
  const concreteMap = loadTiled(CONCRETE_URL, 1.5, 3.2);
  const hullMap = loadTiled(HULL_URL, 1.6, 1.6);

  const rockBump = createProceduralBump('rock', maxAniso, 2.2, 2.8);
  const concreteBump = createProceduralBump('concrete', maxAniso, 1.5, 3.2);
  const hullBump = createProceduralBump('hull', maxAniso, 1.6, 1.6);

  const contactShadow = createRadialTexture(
    'rgba(2, 6, 12, 0.72)',
    'rgba(2, 6, 12, 0.26)',
    'rgba(2, 6, 12, 0.0)',
  );
  const mistCloud = createMistTexture();
  const glowFlare = createRadialTexture(
    'rgba(255, 248, 232, 1.0)',
    'rgba(255, 190, 110, 0.36)',
    'rgba(255, 190, 110, 0.0)',
  );

  return {
    rockMap,
    rockBump,
    concreteMap,
    concreteBump,
    hullMap,
    hullBump,
    contactShadow,
    mistCloud,
    glowFlare,
    dispose() {
      rockMap.dispose();
      rockBump.dispose();
      concreteMap.dispose();
      concreteBump.dispose();
      hullMap.dispose();
      hullBump.dispose();
      contactShadow.dispose();
      mistCloud.dispose();
      glowFlare.dispose();
    },
  };
}
