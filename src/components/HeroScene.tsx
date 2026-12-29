import { useEffect, useRef, useState } from 'react';
import type * as THREE_NS from 'three';

type HeroSceneProps = {
  className?: string;
};

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isDarkMode(): boolean {
  if (typeof document === 'undefined') return true;
  return document.documentElement.classList.contains('dark');
}

function isWebGLAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    const gl =
      probe.getContext('webgl2') ||
      probe.getContext('webgl') ||
      probe.getContext('experimental-webgl');
    if (!gl) return false;
    const ext = (gl as WebGLRenderingContext).getExtension?.('WEBGL_lose_context');
    ext?.loseContext?.();
    return true;
  } catch {
    return false;
  }
}

const QUAD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Original aurora-ribbon & iridescent nebula domain-warped FBM shader.
const AURORA_FRAGMENT = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 vUv;
uniform float uTime;
uniform float uAspect;
uniform float uTheme; // 0.0 = light pearl editorial, 1.0 = dark midnight editorial
uniform vec2 uPointer; // normalized 0..1
uniform vec2 uResolution;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Precomputed rot2(0.56) (column-major: cos(a), -sin(a), sin(a), cos(a))
const mat2 FBM_ROT = mat2(0.8472551, -0.5311862, 0.5311862, 0.8472551);

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * vnoise(p);
    p = FBM_ROT * p * 2.03 + vec2(11.7, 4.3);
    amp *= 0.5;
  }
  return sum;
}

vec3 iridescence(float t) {
  // Smooth violet -> cyan -> magenta harmonic spectrum
  vec3 cViolet = vec3(0.49, 0.24, 0.94);
  vec3 cCyan = vec3(0.11, 0.80, 0.95);
  vec3 cMagenta = vec3(0.93, 0.26, 0.62);
  vec3 cIndigo = vec3(0.32, 0.26, 0.92);
  float k = fract(t);
  vec3 a = mix(cViolet, cCyan, smoothstep(0.0, 0.36, k));
  vec3 b = mix(a, cMagenta, smoothstep(0.34, 0.68, k));
  vec3 c = mix(b, cIndigo, smoothstep(0.66, 0.92, k));
  return mix(c, cViolet, smoothstep(0.90, 1.0, k));
}

void main() {
  float safeAspect = max(uAspect, 0.35);
  vec2 p = (vUv - 0.5) * vec2(safeAspect, 1.0);
  vec2 ptr = (uPointer - 0.5) * vec2(safeAspect, 1.0);
  float t = uTime * 0.22;

  // Pointer-reactive warp field
  vec2 dp = p - ptr;
  float pDist2 = dot(dp, dp);
  float ptrPull = exp(-pDist2 * 3.2);
  vec2 warpedP = p + dp * (ptrPull * 0.14) + ptr * 0.06;

  // Two-stage domain warp for fluid silk ribbons
  vec2 q = vec2(
    fbm(warpedP * 1.45 + vec2(t * 0.42, -t * 0.18)),
    fbm(warpedP * 1.45 + vec2(4.6, -2.4) + vec2(-t * 0.24, t * 0.31))
  );

  vec2 r = vec2(
    fbm(warpedP * 1.95 + 1.9 * q + vec2(1.8, 6.7) + vec2(t * 0.19, t * 0.11)),
    fbm(warpedP * 1.95 + 1.85 * q + vec2(7.9, 3.1) + vec2(-t * 0.16, -t * 0.21))
  );

  float neb = fbm(warpedP * 1.55 + 1.65 * r + vec2(0.0, t * 0.15));

  // Layered silk aurora ribbon sheets sweeping gracefully across the canvas
  float phase1 = (warpedP.x * 0.96 - warpedP.y * 0.62) * 2.55 + r.x * 2.9 + t * 0.95;
  float phase2 = (warpedP.x * 0.72 + warpedP.y * 0.78) * 2.15 - q.y * 2.6 - t * 0.78 + 1.4;
  float phase3 = (warpedP.x * 1.24 - warpedP.y * 0.18) * 1.95 + (r.y + q.x) * 1.95 + t * 0.58 + 3.0;

  float band1 = exp(-abs(sin(phase1)) * 2.65);
  float band2 = exp(-abs(sin(phase2)) * 3.35);
  float band3 = exp(-abs(sin(phase3)) * 4.20);

  // Subtle spatial weighting so drama blooms strongly on the right half while wrapping the whole frame
  float focal = mix(0.54, 1.04, smoothstep(-0.78 * safeAspect, 0.45 * safeAspect, p.x));
  float verticalFade = 1.0 - smoothstep(0.18, 0.95, abs(p.y + 0.04));
  float ribbonEnergy = clamp((band1 * 0.52 + band2 * 0.42 + band3 * 0.28) * focal, 0.0, 0.95);
  float filament = pow(clamp(band1 * 0.48 + band2 * 0.44 + band3 * 0.30, 0.0, 1.0), 2.8) * focal;

  // Iridescent shifting colors
  vec3 tint1 = iridescence(neb * 0.9 + warpedP.x * 0.22 + t * 0.14);
  vec3 tint2 = iridescence(q.x * 0.8 + 0.38 - warpedP.y * 0.24 + t * 0.10);
  vec3 ribbonCol = mix(tint1, tint2, clamp(band2 * 0.85, 0.0, 1.0));

  // ---------- DARK MIDNIGHT THEME ----------
  vec3 dBase = vec3(0.031, 0.025, 0.068);
  vec3 dDeep = vec3(0.105, 0.042, 0.225);
  vec3 dNeb = mix(dBase, dDeep, smoothstep(0.16, 0.86, neb) * (0.68 + 0.32 * verticalFade));
  vec3 dCol = dNeb;
  dCol += ribbonCol * ribbonEnergy * 0.72;
  dCol += mix(vec3(0.18, 0.84, 0.98), vec3(0.96, 0.40, 0.78), q.y) * filament * 0.36;
  // Soft pearlescent crest highlight without harsh white clipping
  dCol += vec3(0.76, 0.82, 1.0) * pow(clamp(band1 * band2 * 1.15, 0.0, 1.0), 2.2) * 0.20 * focal;
  // Soft pointer glow
  dCol += mix(vec3(0.45, 0.32, 0.98), vec3(0.16, 0.84, 0.98), r.x) * ptrPull * 0.22;
  // Gentle horizon rim light at bottom
  dCol += vec3(0.30, 0.11, 0.56) * smoothstep(0.38, 0.0, vUv.y) * 0.24;
  // Soft shoulder roll-off so highlights stay velvety and legible under glass pills
  dCol = dCol / (vec3(1.0) + max(dCol - vec3(0.68), vec3(0.0)) * 0.75);
  // Subtle scrim on left to keep oversized typography effortlessly legible
  float dLeftScrim = smoothstep(0.62, 0.04, vUv.x);
  dCol = mix(dCol, dCol * 0.58 + dBase * 0.42, dLeftScrim * 0.56);
  // Cinematic vignette
  float vigDist = length((vUv - 0.5) * vec2(1.25, 1.35));
  dCol *= 1.0 - smoothstep(0.48, 1.24, vigDist) * 0.48;

  // ---------- LIGHT PEARL THEME ----------
  vec3 lBase = vec3(0.976, 0.972, 0.996);
  vec3 lTint = mix(vec3(0.928, 0.896, 0.994), vec3(0.892, 0.962, 0.996), smoothstep(0.2, 0.85, q.x));
  vec3 lNeb = mix(lBase, lTint, smoothstep(0.16, 0.88, neb) * 0.78);
  vec3 lRibbon = mix(vec3(0.97, 0.96, 1.0), ribbonCol, 0.46);
  vec3 lCol = mix(lNeb, lRibbon, clamp(ribbonEnergy * 0.42, 0.0, 0.54));
  lCol = mix(lCol, mix(vec3(0.62, 0.46, 0.98), vec3(0.95, 0.48, 0.78), q.y), clamp(filament * 0.26, 0.0, 0.28));
  // Soft prismatic pearl glow near pointer
  lCol = mix(lCol, mix(vec3(0.78, 0.93, 1.0), vec3(0.98, 0.84, 0.95), r.y), ptrPull * 0.22);
  // Airy left wash so ink editorial typography has razor contrast
  float lLeftScrim = smoothstep(0.58, 0.02, vUv.x);
  lCol = mix(lCol, lBase, lLeftScrim * 0.52);
  // Whisper vignette
  lCol *= 1.0 - smoothstep(0.62, 1.35, vigDist) * 0.04;

  vec3 col = mix(lCol, dCol, clamp(uTheme, 0.0, 1.0));

  // Fine animated organic film grain (stronger on dark midnight, delicate paper tooth on light pearl)
  float grain = hash21(vUv * max(uResolution, vec2(320.0)) * 0.9 + fract(uTime * 7.31) * 97.0) - 0.5;
  float grainAmp = mix(0.012, 0.032, clamp(uTheme, 0.0, 1.0));
  col += grain * grainAmp;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const STAR_VERTEX = /* glsl */ `
attribute float aSeed;
attribute float aSize;
attribute float aHue;

uniform float uTime;
uniform float uPixelRatio;
uniform vec2 uPointer;

varying float vAlpha;
varying float vHue;
varying float vTwinkle;

void main() {
  vec3 pos = position;
  float depth = mix(0.28, 1.0, pos.z);
  float t = uTime * mix(0.04, 0.14, aSeed);

  // Organic orbital drift
  pos.x += sin(t + aSeed * 18.0) * 0.035 * depth;
  pos.y += cos(t * 0.85 + aSeed * 14.0) * 0.03 * depth;

  // Gentle vertical wrap-around rise
  pos.y = mod(pos.y + 1.08 + uTime * 0.008 * depth, 2.16) - 1.08;

  // Pointer parallax scaled by depth
  vec2 ptr = (uPointer - 0.5) * 2.0;
  pos.xy -= ptr * 0.045 * depth;

  float tw = 0.55 + 0.45 * sin(uTime * (1.2 + aSeed * 2.6) + aSeed * 43.0);
  vTwinkle = tw;
  vAlpha = mix(0.22, 0.92, depth) * tw;
  vHue = aHue;

  gl_PointSize = aSize * uPixelRatio * (0.72 + 0.55 * tw);
  gl_Position = vec4(pos.xy, 0.0, 1.0);
}
`;

const STAR_FRAGMENT = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform float uTheme;
varying float vAlpha;
varying float vHue;
varying float vTwinkle;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  if (d > 0.5) discard;

  float core = exp(-d * d * 24.0);
  float halo = exp(-d * d * 7.0) * 0.42;
  float shape = core + halo;

  // Dark theme palette: pearl starlight + iridescent cyan/violet/magenta embers
  vec3 dCol = mix(vec3(0.68, 0.92, 1.0), vec3(0.84, 0.62, 1.0), smoothstep(0.0, 0.55, vHue));
  dCol = mix(dCol, vec3(1.0, 0.56, 0.84), smoothstep(0.55, 0.92, vHue));
  dCol = mix(dCol, vec3(1.0, 0.99, 1.0), clamp(core * 0.8, 0.0, 1.0));

  // Light theme palette: delicate jewel prism motes
  vec3 lCol = mix(vec3(0.46, 0.24, 0.88), vec3(0.06, 0.62, 0.82), smoothstep(0.0, 0.5, vHue));
  lCol = mix(lCol, vec3(0.84, 0.20, 0.56), smoothstep(0.5, 1.0, vHue));

  vec3 col = mix(lCol, dCol, clamp(uTheme, 0.0, 1.0));
  float alphaMul = mix(0.42, 0.95, clamp(uTheme, 0.0, 1.0));
  float alpha = clamp(shape * vAlpha * alphaMul, 0.0, 1.0);

  gl_FragColor = vec4(col, alpha);
}
`;

function HeroFallback({ className = '' }: { className?: string }) {
  return (
    <div
      className={`hero-shader-fallback pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      aria-hidden="true"
    />
  );
}

export function HeroShader({ className = '' }: HeroSceneProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return prefersReducedMotion() || !isWebGLAvailable();
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => {
      if (mq.matches) setFallback(true);
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (fallback) return;
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return;

    let disposed = false;
    let nearViewport = false;
    let inViewport = true;
    let pageVisible = !document.hidden;
    let loaded = false;
    let cleanupScene: (() => void) | null = null;

    const triggerLoad = async () => {
      if (loaded || disposed) return;
      loaded = true;

      let THREE: typeof THREE_NS;
      try {
        THREE = await import('three');
      } catch {
        if (!disposed) setFallback(true);
        return;
      }
      if (disposed || prefersReducedMotion()) {
        if (!disposed) setFallback(true);
        return;
      }

      let renderer: THREE_NS.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: false,
          antialias: false,
          powerPreference: 'high-performance',
          stencil: false,
          depth: false,
        });
      } catch {
        if (!disposed) setFallback(true);
        return;
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.NoToneMapping;

      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

      let themeCurrent = isDarkMode() ? 1.0 : 0.0;
      let themeTarget = themeCurrent;
      let pointerTargetX = 0.68;
      let pointerTargetY = 0.56;
      let pointerCurrentX = pointerTargetX;
      let pointerCurrentY = pointerTargetY;

      const quadGeo = new THREE.PlaneGeometry(2, 2);
      const quadMat = new THREE.ShaderMaterial({
        vertexShader: QUAD_VERTEX,
        fragmentShader: AURORA_FRAGMENT,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uAspect: { value: 1.6 },
          uTheme: { value: themeCurrent },
          uPointer: { value: new THREE.Vector2(pointerCurrentX, pointerCurrentY) },
          uResolution: { value: new THREE.Vector2(1280, 720) },
        },
      });
      const quadMesh = new THREE.Mesh(quadGeo, quadMat);
      quadMesh.frustumCulled = false;
      quadMesh.renderOrder = 0;
      scene.add(quadMesh);

      // Particle starfield specimen layer
      const isNarrowInit = window.innerWidth < 640;
      const baseParticleCount = isNarrowInit ? 110 : 260;
      const positions = new Float32Array(baseParticleCount * 3);
      const seeds = new Float32Array(baseParticleCount);
      const sizes = new Float32Array(baseParticleCount);
      const hues = new Float32Array(baseParticleCount);

      // Deterministic pseudo-random helper so initial constellation composition is balanced
      let rng = 133791;
      const rand = () => {
        rng = (rng * 16807) % 2147483647;
        return (rng - 1) / 2147483646;
      };

      for (let i = 0; i < baseParticleCount; i++) {
        // Weight slightly more stars across mid-to-right hero focal zone
        const rx = rand();
        const x = (rx < 0.65 ? rx * 1.15 + 0.12 : rand()) * 2.1 - 1.05;
        const y = rand() * 2.1 - 1.05;
        const z = rand();
        positions[i * 3] = Math.max(-1.05, Math.min(1.05, x));
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;
        seeds[i] = rand();
        // Mix of crisp tiny stardust and occasional larger luminous bokeh particles
        const sizePick = rand();
        sizes[i] = sizePick > 0.92 ? 9.0 + rand() * 7.0 : sizePick > 0.65 ? 4.2 + rand() * 3.5 : 1.8 + rand() * 2.2;
        hues[i] = rand();
      }

      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      starGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
      starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      starGeo.setAttribute('aHue', new THREE.BufferAttribute(hues, 1));
      starGeo.setDrawRange(0, baseParticleCount);

      const starMat = new THREE.ShaderMaterial({
        vertexShader: STAR_VERTEX,
        fragmentShader: STAR_FRAGMENT,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NormalBlending,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uTheme: { value: themeCurrent },
          uPointer: { value: new THREE.Vector2(pointerCurrentX, pointerCurrentY) },
        },
      });
      const stars = new THREE.Points(starGeo, starMat);
      stars.frustumCulled = false;
      stars.renderOrder = 1;
      scene.add(stars);

      // Reduced internal render scale (CSS-upscaled via h-full w-full).
      // Auto-degrade steps down resolution within ~1s while keeping all particles.
      const DEGRADE_SCALES_DESKTOP = [0.55, 0.4, 0.3];
      const DEGRADE_SCALES_MOBILE = [0.6, 0.45, 0.32];
      const SLOW_FRAME_MS = 38;
      let degradeStage = 0;
      let degradeDone = false;

      const resize = () => {
        const rect = wrapper.getBoundingClientRect();
        const w = Math.max(1, Math.round(rect.width));
        const h = Math.max(1, Math.round(rect.height));
        const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
        const scales = w < 640 || coarse ? DEGRADE_SCALES_MOBILE : DEGRADE_SCALES_DESKTOP;
        const scale = scales[Math.min(degradeStage, scales.length - 1)];
        const rw = Math.max(1, Math.round(w * scale));
        const rh = Math.max(1, Math.round(h * scale));

        renderer.setPixelRatio(1);
        renderer.setSize(rw, rh, false);

        quadMat.uniforms.uAspect.value = w / h;
        quadMat.uniforms.uResolution.value.set(rw, rh);
        starMat.uniforms.uPixelRatio.value = Math.max(0.45, scale);

        renderer.render(scene, camera);
      };

      const onPointerMove = (e: PointerEvent) => {
        const rect = wrapper.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const nx = (e.clientX - rect.left) / rect.width;
        const ny = 1.0 - (e.clientY - rect.top) / rect.height;
        pointerTargetX = Math.max(0, Math.min(1, nx));
        pointerTargetY = Math.max(0, Math.min(1, ny));
      };
      window.addEventListener('pointermove', onPointerMove, { passive: true });

      // Watch document root class so light/dark theme transitions blend smoothly inside the shader
      const themeObserver = new MutationObserver(() => {
        themeTarget = isDarkMode() ? 1.0 : 0.0;
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });

      const onContextLost = (e: Event) => {
        e.preventDefault();
        stopLoop();
        if (!disposed) setFallback(true);
      };
      canvas.addEventListener('webglcontextlost', onContextLost, false);

      let rafId: number | null = null;
      let elapsed = 0;
      let lastTime = 0;
      let warmupFrames = 1;
      let sampleFrames = 0;
      let sampleSum = 0;

      const renderFrame = (dt: number) => {
        elapsed += dt;

        const lerpPtr = Math.min(1, dt * 2.8);
        pointerCurrentX += (pointerTargetX - pointerCurrentX) * lerpPtr;
        pointerCurrentY += (pointerTargetY - pointerCurrentY) * lerpPtr;

        const lerpTheme = Math.min(1, dt * 5.2);
        if (Math.abs(themeTarget - themeCurrent) > 0.001) {
          themeCurrent += (themeTarget - themeCurrent) * lerpTheme;
        } else {
          themeCurrent = themeTarget;
        }

        quadMat.uniforms.uTime.value = elapsed;
        quadMat.uniforms.uTheme.value = themeCurrent;
        quadMat.uniforms.uPointer.value.set(pointerCurrentX, pointerCurrentY);

        starMat.uniforms.uTime.value = elapsed;
        starMat.uniforms.uTheme.value = themeCurrent;
        starMat.uniforms.uPointer.value.set(pointerCurrentX, pointerCurrentY);

        renderer.render(scene, camera);
      };

      const stopLoop = () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        lastTime = 0;
      };

      const tick = (now: number) => {
        rafId = null;
        if (disposed || !inViewport || !pageVisible) return;

        if (lastTime > 0) {
          const rawDeltaMs = now - lastTime;
          if (rawDeltaMs < 15) {
            rafId = requestAnimationFrame(tick);
            return;
          }
          const dt = Math.min(0.1, Math.max(0.001, rawDeltaMs / 1000));
          renderFrame(dt);

          // Fast adaptive degrade: evaluate within ~1s and step resolution down (particles kept)
          if (!degradeDone) {
            if (warmupFrames > 0) {
              warmupFrames -= 1;
            } else {
              sampleFrames += 1;
              sampleSum += Math.min(rawDeltaMs, 2000);
              if (sampleSum >= 750 && sampleFrames >= 2) {
                const avgMs = sampleSum / sampleFrames;
                sampleFrames = 0;
                sampleSum = 0;
                if (avgMs > SLOW_FRAME_MS && degradeStage < 2) {
                  degradeStage += 1;
                  resize();
                } else {
                  degradeDone = true;
                }
              }
            }
          }
        } else {
          renderFrame(0.016);
        }

        lastTime = now;
        rafId = requestAnimationFrame(tick);
      };

      const syncLoop = () => {
        if (disposed) return;
        if (inViewport && pageVisible) {
          if (rafId === null) {
            lastTime = 0;
            rafId = requestAnimationFrame(tick);
          }
        } else {
          stopLoop();
        }
      };

      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(wrapper);

      const onVisibility = () => {
        pageVisible = !document.hidden;
        syncLoop();
      };
      document.addEventListener('visibilitychange', onVisibility);

      const pauseObserver = new IntersectionObserver(
        (entries) => {
          inViewport = entries.some((e) => e.isIntersecting);
          syncLoop();
        },
        { threshold: 0 }
      );
      pauseObserver.observe(wrapper);

      resize();
      syncLoop();

      cleanupScene = () => {
        stopLoop();
        resizeObserver.disconnect();
        pauseObserver.disconnect();
        themeObserver.disconnect();
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('webglcontextlost', onContextLost);
        quadGeo.dispose();
        quadMat.dispose();
        starGeo.dispose();
        starMat.dispose();
        renderer.dispose();
      };
    };

    if (typeof IntersectionObserver === 'undefined') {
      void triggerLoad();
    } else {
      const loadObserver = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting) && !nearViewport) {
            nearViewport = true;
            loadObserver.disconnect();
            void triggerLoad();
          }
        },
        { rootMargin: '200px' }
      );
      loadObserver.observe(wrapper);

      return () => {
        disposed = true;
        loadObserver.disconnect();
        cleanupScene?.();
      };
    }

    return () => {
      disposed = true;
      cleanupScene?.();
    };
  }, [fallback]);

  if (fallback) {
    return <HeroFallback className={className} />;
  }

  return (
    <div
      ref={wrapperRef}
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      <div className="hero-shader-fallback absolute inset-0" aria-hidden="true" />
      <canvas
        ref={canvasRef}
        data-hero-3d=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
    </div>
  );
}

export default HeroShader;
