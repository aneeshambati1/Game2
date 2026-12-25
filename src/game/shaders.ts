import * as THREE from 'three';

export interface SkyUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uTopColor: THREE.IUniform<THREE.Color>;
  uHorizonColor: THREE.IUniform<THREE.Color>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
}

export function createSkyMaterial(): THREE.ShaderMaterial {
  const uniforms: SkyUniforms = {
    uTime: { value: 0 },
    uTopColor: { value: new THREE.Color(0x040920) },
    uHorizonColor: { value: new THREE.Color(0xd93a1a) },
    uSunColor: { value: new THREE.Color(0xffd15c) },
    uSunDir: { value: new THREE.Vector3(0.34, 0.16, -1.0).normalize() },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.52);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        mat2 rot = mat2(0.82, 0.57, -0.57, 0.82);
        for (int i = 0; i < 5; i++) {
          v += amp * noise(p);
          p = rot * p * 2.06;
          amp *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        vec3 sDir = normalize(uSunDir);
        float elev = clamp(dir.y, -0.2, 1.0);

        // Rich saturated Rayleigh twilight gradient (electric sapphire -> molten crimson/amber)
        float horizonBlend = pow(1.0 - max(elev, 0.0), 3.6);
        vec3 sky = mix(uTopColor, uHorizonColor, horizonBlend);

        // Intense solar scatter glow + atmospheric crepuscular shimmer
        float sunDot = max(dot(dir, sDir), 0.0);
        float mie = pow(sunDot, 6.0) * 0.62 + pow(sunDot, 32.0) * 0.85;
        float horizonGlow = exp(-abs(dir.y - 0.01) * 16.0) * (0.32 + pow(sunDot, 2.2) * 0.8);
        sky += uHorizonColor * horizonGlow * 0.52;
        sky += uSunColor * mie * 0.72;

        // Sharp HDR blazing solar disc (drives bloom cleanly!)
        float disc = smoothstep(0.9968, 0.9990, sunDot);
        sky = mix(sky, uSunColor * 2.8, disc);

        // High-contrast fiery storm clouds rim-lit from below
        if (dir.y > 0.012) {
          vec2 uv1 = dir.xz / (dir.y + 0.14);
          uv1 *= 1.42;
          uv1.x += uTime * 0.008;
          uv1.y += uTime * 0.013;
          float c1 = fbm(uv1);
          float c2 = fbm(uv1 * 2.4 - vec2(uTime * 0.015, 0.0));
          float density = smoothstep(0.40, 0.78, c1 * 0.72 + c2 * 0.38);
          density *= smoothstep(0.012, 0.11, dir.y) * (1.0 - smoothstep(0.64, 0.96, dir.y));

          vec3 cloudShadow = uTopColor * 0.28;
          vec3 cloudLit = mix(uHorizonColor * 1.25, uSunColor * 1.5, pow(sunDot, 2.8));
          float lightMix = smoothstep(0.16, 0.84, pow(sunDot, 2.0) * 0.95 + (1.0 - c2) * 0.38);
          vec3 cloudCol = mix(cloudShadow, cloudLit, lightMix);
          sky = mix(sky, cloudCol, density * 0.84);
        } else {
          sky = mix(sky, uTopColor * 0.2, clamp(-dir.y * 5.0, 0.0, 1.0));
        }

        // Crisp high-altitude aurora ribbon in upper sky for luminous 3D depth
        if (dir.y > 0.18) {
          float wave = sin(dir.x * 5.2 + uTime * 0.25) * 0.05 + cos(dir.z * 3.8 - uTime * 0.18) * 0.04;
          float band = exp(-pow(dir.y - 0.34 - wave, 2.0) * 90.0);
          vec3 auroraCol = mix(uSunColor, vec3(0.08, 0.85, 1.0), 0.65);
          sky += auroraCol * band * 0.18;
        }

        // Crisp zenith stars only in cool dark night sectors (never speckle orange sunset clouds)
        float isNight = 1.0 - smoothstep(0.28, 0.55, uHorizonColor.r);
        float starMask = smoothstep(0.32, 0.72, dir.y) * isNight;
        if (starMask > 0.01) {
          vec2 st = floor(dir.xz / max(dir.y, 0.05) * 165.0);
          float star = pow(hash21(st), 48.0) * 1.15;
          sky += vec3(0.82, 0.92, 1.0) * star * starMask;
        }

        sky = pow(max(sky, vec3(0.0)), vec3(1.05));
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}

export interface WaterUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uScrollZ: THREE.IUniform<number>;
  uDeepColor: THREE.IUniform<THREE.Color>;
  uShallowColor: THREE.IUniform<THREE.Color>;
  uGlintColor: THREE.IUniform<THREE.Color>;
  uAccentColor: THREE.IUniform<THREE.Color>;
  uSkyTop: THREE.IUniform<THREE.Color>;
  uSkyHorizon: THREE.IUniform<THREE.Color>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uFogDensity: THREE.IUniform<number>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
}

export function createWaterMaterial(): THREE.ShaderMaterial {
  const uniforms: WaterUniforms = {
    uTime: { value: 0 },
    uScrollZ: { value: 0 },
    uDeepColor: { value: new THREE.Color(0x03142e) },
    uShallowColor: { value: new THREE.Color(0x0a446e) },
    uGlintColor: { value: new THREE.Color(0xffa834) },
    uAccentColor: { value: new THREE.Color(0x00f6ff) },
    uSkyTop: { value: new THREE.Color(0x040920) },
    uSkyHorizon: { value: new THREE.Color(0xd93a1a) },
    uFogColor: { value: new THREE.Color(0x1c1018) },
    uFogDensity: { value: 0.0038 },
    uSunDir: { value: new THREE.Vector3(0.34, 0.16, -1.0).normalize() },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.FrontSide,
    fog: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uScrollZ;
      varying vec3 vWorldPos;
      varying vec2 vWaveUv;
      varying float vFogDepth;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float wz = worldPos.z - uScrollZ;
        float w1 = sin(worldPos.x * 0.13 + wz * 0.09 + uTime * 1.45) * 0.36;
        float w2 = cos(worldPos.x * 0.08 - wz * 0.15 + uTime * 1.18) * 0.28;
        float w3 = sin(worldPos.x * 0.29 + wz * 0.21 - uTime * 2.1) * 0.12;
        worldPos.y += w1 + w2 + w3;

        vWorldPos = worldPos.xyz;
        vWaveUv = vec2(worldPos.x, wz);

        vec4 mvPos = viewMatrix * worldPos;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uGlintColor;
      uniform vec3 uAccentColor;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uSunDir;

      varying vec3 vWorldPos;
      varying vec2 vWaveUv;
      varying float vFogDepth;

      float waveHeight(vec2 p) {
        float h = 0.0;
        h += sin(p.x * 0.26 + p.y * 0.19 + uTime * 2.0) * 0.4;
        h += cos(p.x * 0.18 - p.y * 0.34 + uTime * 1.55) * 0.35;
        h += sin(p.x * 0.62 + p.y * 0.48 - uTime * 2.8) * 0.2;
        h += cos(p.x * 1.18 - p.y * 0.94 + uTime * 3.4) * 0.12;
        h += sin(p.x * 2.25 + p.y * 1.75 - uTime * 4.2) * 0.06;
        return h;
      }

      void main() {
        vec2 p = vWaveUv * 0.68;
        float eps = 0.22;
        float hC = waveHeight(p);
        float hX = waveHeight(p + vec2(eps, 0.0));
        float hZ = waveHeight(p + vec2(0.0, eps));
        vec3 N = normalize(vec3(hC - hX, 0.84, hC - hZ));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        // Rich saturated cobalt-teal water body with vibrant crest caustics
        float ndotv = max(dot(N, V), 0.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 4.4);
        float crest = smoothstep(-0.28, 0.72, hC);
        float channel = exp(-abs(vWorldPos.x) * 0.042);
        vec3 waterBody = mix(uDeepColor, uShallowColor, channel * 0.68 + crest * 0.42);

        // Bioluminescent cyan-aqua wake energy lines guiding eyes down the canyon
        float lane = exp(-pow(abs(vWorldPos.x) - 21.5, 2.0) * 0.25);
        float pulse = 0.55 + 0.45 * sin(vWaveUv.y * 0.18 + uTime * 4.5);
        waterBody += uAccentColor * lane * pulse * 0.34;

        // Crisp electric-tinted cliff shoreline foam
        float shoreDist = abs(vWorldPos.x);
        float shoreFoam = exp(-pow(shoreDist - 31.0, 2.0) * 0.18) * smoothstep(0.32, 0.76, hC + 0.42);
        float wakeLine = exp(-pow(shoreDist - 26.5, 2.0) * 0.42) * smoothstep(0.4, 0.82, hC + 0.4);

        vec3 R = reflect(-V, N);
        float horizonAlign = pow(1.0 - clamp(R.y, 0.0, 1.0), 7.2);
        vec3 skyRefl = mix(uSkyTop * 2.6, uSkyHorizon * 0.82, horizonAlign);
        float sunRefl = pow(max(dot(R, L), 0.0), 10.0);
        vec3 reflCol = mix(skyRefl, uGlintColor * 1.15, sunRefl * 0.74);
        vec3 col = mix(waterBody, reflCol, clamp(fresnel * 0.66, 0.0, 0.85));

        // Razor-sharp molten sun glitter path across obsidian-cobalt waves
        float ndoth = max(dot(N, H), 0.0);
        float specSheen = pow(ndoth, 40.0) * 0.32;
        float specRazor = pow(ndoth, 460.0) * 3.8;
        float sparkle = pow(ndoth, 110.0) * smoothstep(0.20, 0.68, hC) * 1.35;
        col += uGlintColor * (specSheen + specRazor + sparkle);

        // Cool electric foam edges
        vec3 foamCol = mix(uAccentColor * 0.55, uGlintColor * 0.85, 0.32);
        col = mix(col, foamCol, clamp((shoreFoam + wakeLine * 0.6) * 0.58, 0.0, 0.72));

        // Rich exponential distance fog
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        col = pow(max(col, vec3(0.0)), vec3(1.02));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Swirling translucent plasma energy membrane filling the interior of each Solar Gate.
 */
export function createGatePortalMaterial(colorHex = 0x00f6ff): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.48 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float angle = atan(vUv.y, vUv.x);
        // Layered harmonic neon plasma rings + soft radial light falloff
        float ringA = smoothstep(0.06, 0.0, abs(fract(r * 2.6 - uTime * 0.72) - 0.5) - 0.02);
        float rimGlow = exp(-pow(1.0 - r, 2.0) * 18.0);
        float outerHalo = smoothstep(1.0, 0.52, r) * pow(r, 2.1);
        float iris = 0.5 + 0.5 * sin(angle * 8.0 + r * 7.0 - uTime * 4.2);
        float vortex = 0.5 + 0.5 * sin(angle * 3.0 - r * 11.0 + uTime * 2.8);
        // Precision golden bullseye light core
        float bullseye = exp(-r * r * 30.0) * 1.4;
        float bullRing = exp(-pow(r - 0.24, 2.0) * 180.0) * 0.75;
        float alpha = (rimGlow * 0.92 + outerHalo * 0.34 + ringA * iris * 0.28 + vortex * 0.08 * (1.0 - r * 0.4) + bullseye * 0.65 + bullRing * 0.55) * uOpacity;
        vec3 col = mix(uColor, vec3(1.0, 0.95, 0.72), clamp(bullseye * 0.8 + bullRing * 0.45, 0.0, 1.0));
        col += vec3(0.9, 0.98, 1.0) * rimGlow * 0.42;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Smooth radial circular glow disc for volumetric halos around gates, lights, coins, and muzzle flares.
 */
export function createHaloGlowMaterial(colorHex = 0x3ef8ff, opacity = 0.55): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float core = exp(-r * r * 6.5);
        float ring = exp(-pow(r - 0.62, 2.0) * 42.0) * 0.65;
        float falloff = smoothstep(1.0, 0.15, r);
        vec3 col = mix(uColor, vec3(1.0, 0.98, 0.92), core * 0.55);
        gl_FragColor = vec4(col, (core + ring) * falloff * uOpacity);
      }
    `,
  });
}

/**
 * Subtle volumetric searchlight cone slicing diagonally through twilight sky.
 */
export function createSearchlightMaterial(colorHex = 0x52f2ff): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.14 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float across = sin(vUv.x * 3.14159265);
        across = pow(max(across, 0.0), 2.8);
        float along = smoothstep(0.0, 0.08, vUv.y) * pow(1.0 - vUv.y, 1.6);
        gl_FragColor = vec4(uColor, across * along * uOpacity);
      }
    `,
  });
}

/**
 * Subtle additive volumetric sun shaft slicing through deep canyon shadow.
 */
export function createLightShaftMaterial(colorHex = 0xffb354): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.068 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float across = sin(vUv.x * 3.14159265);
        across = pow(max(across, 0.0), 2.6);
        float along = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        float alpha = across * along * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/**
 * Lightweight cinema color-grading post pass (S-curve contrast, vibrance boost,
 * cool-shadow / warm-highlight split tone, and faint edge vignette).
 */
export const CinemaGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.38 },
    uContrast: { value: 1.23 },
    uVignette: { value: 0.32 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      vec3 shadowTint = vec3(0.92, 0.98, 1.08);
      vec3 highlightTint = vec3(1.06, 1.0, 0.92);
      col *= mix(shadowTint, highlightTint, smoothstep(0.12, 0.72, luma));

      vec2 d = vUv - 0.5;
      float vig = 1.0 - dot(d, d) * uVignette * 2.0;
      col *= clamp(vig, 0.45, 1.0);

      gl_FragColor = vec4(col, tex.a);
    }
  `,
};
