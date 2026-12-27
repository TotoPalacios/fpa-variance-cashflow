import {
  geoArea,
  geoGraticule10,
  geoOrthographic,
  geoPath,
} from 'd3-geo';
import { useReducedMotion } from 'framer-motion';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { useEffect, useRef } from 'react';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { RegionTheme, RegionThemeKey } from '../lib/regions';

interface HeroWorldGlobeProps {
  theme: RegionTheme;
}

type HighlightKey = 'US' | 'ARG' | 'BR' | 'MEX';

const HIGHLIGHT_COLORS: Record<HighlightKey, string> = {
  ARG: '#74ACDF',
  BR: '#009739',
  MEX: '#FFFFFF',
  US: '#B31942',
};

// considerably darker country outlines (~45% darker) for crisp border definition
const HIGHLIGHT_STROKES: Record<HighlightKey, string> = {
  ARG: '#3B5B78',
  BR: '#004D1D',
  MEX: '#7A828F',
  US: '#5C0C21',
};

const DIMMED_COLORS: Record<HighlightKey, string> = {
  ARG: 'rgba(116, 172, 223, 0.28)',
  BR: 'rgba(0, 151, 57, 0.28)',
  MEX: 'rgba(255, 255, 255, 0.28)',
  US: 'rgba(179, 25, 66, 0.28)',
};

const DIMMED_STROKES: Record<HighlightKey, string> = {
  ARG: 'rgba(59, 91, 120, 0.55)',
  BR: 'rgba(0, 77, 29, 0.55)',
  MEX: 'rgba(122, 130, 143, 0.55)',
  US: 'rgba(92, 12, 33, 0.55)',
};

// target orthographic rotations [lambda, phi] framing each country cleanly
const TARGET_ROTATIONS: Record<HighlightKey, [number, number]> = {
  US: [97, -38],
  MEX: [102, -23],
  BR: [52, 14],
  ARG: [58, 48],
};

// smooth oscillation endpoints framing the americas between us and argentina
const ALL_SWEEP_US: [number, number] = [94, -34];
const ALL_SWEEP_ARG: [number, number] = [58, 44];
const ALL_SWEEP_PERIOD_SEC = 18;
const ALL_INITIAL_ROTATION: [number, number] = [74, 10];
const TRANSITION_MS = 900;

// map iso numeric ids in world-atlas countries-50m to target country keys
const ISO_TO_HIGHLIGHT: Record<string, HighlightKey> = {
  '032': 'ARG', // argentina mainland + tierra del fuego
  '238': 'ARG', // islas malvinas
  '239': 'ARG', // south georgia and south sandwich islands
  '076': 'BR',  // brazil
  '484': 'MEX', // mexico
  '840': 'US',  // united states
};

// construct exact spherical wedge for the argentine antarctic sector (25W to 74W, 60S to 90S)
function buildArgentineAntarcticWedge(): Feature<Geometry> {
  const ring: [number, number][] = [];
  // trace 60S parallel from 74W eastward to 25W in 1-degree increments
  for (let lon = -74; lon <= -25; lon += 1) {
    ring.push([lon, -60]);
  }
  // descend 25W meridian to south pole
  for (let lat = -61; lat >= -89; lat -= 1) {
    ring.push([-25, lat]);
  }
  ring.push([-25, -89.95]);
  ring.push([-74, -89.95]);
  // ascend 74W meridian back to 60S
  for (let lat = -89; lat <= -60; lat += 1) {
    ring.push([-74, lat]);
  }

  const candidate: Feature<Geometry> = {
    type: 'Feature',
    properties: { name: 'Argentine Antarctic Sector' },
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
  };

  // enforce small spherical interior winding for d3-geo
  if (geoArea(candidate) > 2 * Math.PI) {
    ring.reverse();
  }
  return candidate;
}

interface GlobeGeometryCache {
  otherCountries: Feature<Geometry>[];
  highlighted: Record<HighlightKey, Feature<Geometry>[]>;
  antarctica: Feature<Geometry> | null;
  antarcticWedge: Feature<Geometry>;
  graticule: ReturnType<typeof geoGraticule10>;
}

let cachedGeometry: GlobeGeometryCache | null = null;
let geometryPromise: Promise<GlobeGeometryCache> | null = null;

// dynamically load world-atlas topojson so the 739kb dataset never blocks initial mount
function loadGlobeGeometry(): Promise<GlobeGeometryCache> {
  if (cachedGeometry) return Promise.resolve(cachedGeometry);
  if (geometryPromise) return geometryPromise;

  geometryPromise = import('world-atlas/countries-50m.json').then((mod) => {
    const topo = (mod.default ?? mod) as unknown as Topology<{
      countries: GeometryCollection;
    }>;
    const fc = feature(topo, topo.objects.countries) as FeatureCollection<Geometry>;

    const otherCountries: Feature<Geometry>[] = [];
    const highlighted: Record<HighlightKey, Feature<Geometry>[]> = {
      US: [],
      ARG: [],
      BR: [],
      MEX: [],
    };
    let antarctica: Feature<Geometry> | null = null;

    for (const f of fc.features) {
      const id = String(f.id ?? '').padStart(3, '0');
      if (id === '010') {
        antarctica = f;
      }
      const key = ISO_TO_HIGHLIGHT[id];
      if (key) {
        highlighted[key].push(f);
      } else {
        otherCountries.push(f);
      }
    }

    cachedGeometry = {
      otherCountries,
      highlighted,
      antarctica,
      antarcticWedge: buildArgentineAntarcticWedge(),
      graticule: geoGraticule10(),
    };
    return cachedGeometry;
  });

  return geometryPromise;
}

function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function HeroWorldGlobe({ theme }: HeroWorldGlobeProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wakeRef = useRef<(() => void) | null>(null);

  // mutable animation state kept outside react renders for smooth 60fps frames
  const stateRef = useRef<{
    lambda: number;
    phi: number;
    mode: RegionThemeKey;
    glowRgb: string;
    animStartMs: number | null;
    fromLambda: number;
    fromPhi: number;
    toLambda: number;
    toPhi: number;
    locked: boolean;
    sweepPhase: number;
  }>({
    lambda: ALL_INITIAL_ROTATION[0],
    phi: ALL_INITIAL_ROTATION[1],
    mode: theme.key,
    glowRgb: theme.glowRgb,
    animStartMs: null,
    fromLambda: ALL_INITIAL_ROTATION[0],
    fromPhi: ALL_INITIAL_ROTATION[1],
    toLambda: ALL_INITIAL_ROTATION[0],
    toPhi: ALL_INITIAL_ROTATION[1],
    locked: false,
    sweepPhase: Math.PI * 0.56,
  });

  // update target mode and trigger smooth rotation transition on hero pill clicks
  useEffect(() => {
    const st = stateRef.current;
    st.mode = theme.key;
    st.glowRgb = theme.glowRgb;

    if (theme.key === 'GLOBAL') {
      st.locked = false;
      st.animStartMs = null;
      if (reducedMotion) {
        st.lambda = ALL_INITIAL_ROTATION[0];
        st.phi = ALL_INITIAL_ROTATION[1];
      } else {
        // resume smoothly from closest point along the us <-> argentina arc
        const u = Math.max(
          0,
          Math.min(1, (st.phi - ALL_SWEEP_US[1]) / (ALL_SWEEP_ARG[1] - ALL_SWEEP_US[1])),
        );
        st.sweepPhase = Math.acos(1 - 2 * u);
      }
      wakeRef.current?.();
      return;
    }

    const [targetLambda, targetPhi] = TARGET_ROTATIONS[theme.key];
    if (reducedMotion) {
      st.lambda = targetLambda;
      st.phi = targetPhi;
      st.locked = true;
      st.animStartMs = null;
      wakeRef.current?.();
      return;
    }

    st.fromLambda = st.lambda;
    st.fromPhi = st.phi;
    st.toLambda = targetLambda;
    st.toPhi = targetPhi;
    st.animStartMs = performance.now();
    st.locked = false;
    wakeRef.current?.();
  }, [theme.key, theme.glowRgb, reducedMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let geom: GlobeGeometryCache | null = cachedGeometry;
    const projection = geoOrthographic().clipAngle(90).precision(0.35);
    const path = geoPath(projection, ctx);

    let width = 0;
    let height = 0;
    let dpr = 1;
    let disposed = false;
    let isInView = true;
    let isDocVisible = !document.hidden;
    let rafId = 0;
    let lastMs = performance.now();

    const resize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(Math.round(rect.width), 300);
      height = Math.max(Math.round(rect.height), 300);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    resize();

    const drawFrame = () => {
      if (!geom) return;
      const st = stateRef.current;
      const cx = width * 0.5;
      const cy = height * 0.5;
      const radius = Math.min(width, height) * 0.45;

      projection.translate([cx, cy]).scale(radius).rotate([st.lambda, st.phi, 0]);

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // soft outer atmospheric rim glow tuned to active selection
      const rimGlow = ctx.createRadialGradient(
        cx,
        cy,
        radius * 0.88,
        cx,
        cy,
        radius * 1.16,
      );
      rimGlow.addColorStop(0, `rgba(${st.glowRgb}, 0.22)`);
      rimGlow.addColorStop(0.45, `rgba(${st.glowRgb}, 0.08)`);
      rimGlow.addColorStop(1, 'rgba(5, 5, 7, 0)');
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.16, 0, Math.PI * 2);
      ctx.fillStyle = rimGlow;
      ctx.fill();

      // clip all globe layers cleanly to the sphere
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      // deep obsidian ocean base with subtle spherical radial gradient
      const oceanGrad = ctx.createRadialGradient(
        cx - radius * 0.28,
        cy - radius * 0.28,
        radius * 0.1,
        cx,
        cy,
        radius,
      );
      oceanGrad.addColorStop(0, '#0B0E16');
      oceanGrad.addColorStop(0.65, '#07090E');
      oceanGrad.addColorStop(1, '#050507');
      ctx.fillStyle = oceanGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      // faint latitude/longitude graticule lines
      ctx.beginPath();
      path(geom.graticule);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 0.6;
      ctx.stroke();

      // all unhighlighted countries worldwide in matte dark charcoal
      ctx.beginPath();
      for (const f of geom.otherCountries) {
        path(f);
      }
      ctx.fillStyle = '#131720';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 0.55;
      ctx.stroke();

      // draw the 4 highlighted target territories (full intensity on ALL or active country)
      const keys: HighlightKey[] = ['US', 'MEX', 'BR', 'ARG'];
      for (const k of keys) {
        const isFull = st.mode === 'GLOBAL' || st.mode === k;
        const fill = isFull ? HIGHLIGHT_COLORS[k] : DIMMED_COLORS[k];
        const stroke = isFull ? HIGHLIGHT_STROKES[k] : DIMMED_STROKES[k];

        ctx.beginPath();
        for (const f of geom.highlighted[k]) {
          path(f);
        }
        ctx.fillStyle = fill;
        ctx.fill();

        ctx.strokeStyle = stroke;
        ctx.lineWidth = isFull ? 1.35 : 0.9;
        ctx.stroke();

        // clip real antarctica landmass to the 25W-74W, 60S-90S argentine sector (keeping oceans dark)
        if (k === 'ARG' && geom.antarctica) {
          ctx.save();
          ctx.beginPath();
          path(geom.antarcticWedge);
          ctx.clip();

          ctx.beginPath();
          path(geom.antarctica);
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = isFull ? 1.35 : 0.9;
          ctx.stroke();
          ctx.restore();

          // ultra-subtle dashed sector boundary along 25W-74W, 60S-90S without filling ocean
          ctx.save();
          ctx.beginPath();
          path(geom.antarcticWedge);
          ctx.setLineDash([2.5, 3.5]);
          ctx.strokeStyle = isFull
            ? 'rgba(116, 172, 223, 0.28)'
            : 'rgba(116, 172, 223, 0.10)';
          ctx.lineWidth = 0.7;
          ctx.stroke();
          ctx.restore();
        }
      }

      // subtle 3d spherical limb darkening so white mexico and edges feel grounded
      const limbShade = ctx.createRadialGradient(
        cx - radius * 0.22,
        cy - radius * 0.22,
        radius * 0.35,
        cx,
        cy,
        radius,
      );
      limbShade.addColorStop(0, 'rgba(255, 255, 255, 0.03)');
      limbShade.addColorStop(0.72, 'rgba(5, 5, 7, 0.05)');
      limbShade.addColorStop(1, 'rgba(5, 5, 7, 0.48)');
      ctx.fillStyle = limbShade;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      // crisp subtle sphere rim line
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.restore();

      // expose rotation telemetry for deterministic inspection
      container.dataset.globeMode = st.mode;
      container.dataset.globeLocked = st.locked ? 'true' : 'false';
      container.dataset.globeRotation = `${st.lambda.toFixed(2)},${st.phi.toFixed(2)}`;
    };

    const shouldAnimate = () => {
      const st = stateRef.current;
      if (disposed || !geom || !isInView || !isDocVisible) return false;
      if (st.mode === 'GLOBAL') return !reducedMotion;
      return !st.locked;
    };

    const tick = (nowMs: number) => {
      rafId = 0;
      if (disposed || !geom) return;

      const dtSec = Math.min((nowMs - lastMs) / 1000, 0.1);
      lastMs = nowMs;
      const st = stateRef.current;

      if (st.mode === 'GLOBAL') {
        if (!reducedMotion) {
          // smooth sinusoidal pan strictly between us and argentina camera angles
          st.sweepPhase =
            (st.sweepPhase + (dtSec * Math.PI * 2) / ALL_SWEEP_PERIOD_SEC) % (Math.PI * 2);
          const u = 0.5 - 0.5 * Math.cos(st.sweepPhase);
          const targetLambda = ALL_SWEEP_US[0] + (ALL_SWEEP_ARG[0] - ALL_SWEEP_US[0]) * u;
          const targetPhi = ALL_SWEEP_US[1] + (ALL_SWEEP_ARG[1] - ALL_SWEEP_US[1]) * u;
          const blend = Math.min(dtSec * 4.0, 1);
          st.lambda += shortestAngleDelta(st.lambda, targetLambda) * blend;
          st.phi += (targetPhi - st.phi) * blend;
        }
      } else if (st.animStartMs !== null) {
        const elapsed = nowMs - st.animStartMs;
        const progress = Math.min(elapsed / TRANSITION_MS, 1);
        const eased = easeOutCubic(progress);
        const dLambda = shortestAngleDelta(st.fromLambda, st.toLambda);
        const dPhi = st.toPhi - st.fromPhi;
        st.lambda = st.fromLambda + dLambda * eased;
        st.phi = st.fromPhi + dPhi * eased;
        if (progress >= 1) {
          st.lambda = st.toLambda;
          st.phi = st.toPhi;
          st.animStartMs = null;
          st.locked = true;
        }
      }

      drawFrame();
      if (shouldAnimate()) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const wake = () => {
      if (disposed || !geom) return;
      drawFrame();
      if (shouldAnimate() && rafId === 0) {
        lastMs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      } else if (!shouldAnimate() && rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    wakeRef.current = wake;

    const ro = new ResizeObserver(() => {
      resize();
      wake();
    });
    ro.observe(container);

    // pause raf loop when globe scrolls offscreen or browser tab is hidden
    const io = new IntersectionObserver(
      (entries) => {
        isInView = entries.some((entry) => entry.isIntersecting);
        wake();
      },
      { threshold: 0.01 },
    );
    io.observe(container);

    const onVisibility = () => {
      isDocVisible = !document.hidden;
      wake();
    };
    document.addEventListener('visibilitychange', onVisibility);

    if (geom) {
      wake();
    } else {
      void loadGlobeGeometry().then((loaded) => {
        if (disposed) return;
        geom = loaded;
        wake();
      });
    }

    return () => {
      disposed = true;
      wakeRef.current = null;
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [reducedMotion]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none relative flex h-[480px] w-[480px] items-center justify-center select-none sm:h-[580px] sm:w-[580px] lg:h-[760px] lg:w-[760px] xl:h-[840px] xl:w-[840px]"
    >
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}
