import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import { type ReactNode, useRef, useState } from 'react';
import type { RegionTheme } from '../lib/regions';

interface CockpitStageLayoutProps {
  theme: RegionTheme;
  kpiContent: ReactNode;
  children: ReactNode;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

const VIGNETTE_MASK =
  'radial-gradient(ellipse at center, black 38%, rgba(0, 0, 0, 0.65) 60%, transparent 92%)';

function CircularLandmarkVignette({
  theme,
  reducedMotion,
}: {
  theme: RegionTheme;
  reducedMotion: boolean;
}) {
  return (
    <div className="hidden lg:flex lg:flex-col lg:items-center lg:justify-center">
      <div className="relative flex h-[290px] w-full max-w-[440px] items-center justify-center xl:h-[320px]">
        {/* soft currency-tinted radial ambient glow behind the circular vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: theme.ambientSecondaryRgb
              ? `radial-gradient(ellipse 68% 68% at 50% 48%, rgba(${theme.glowRgb}, 0.28) 0%, rgba(${theme.glowRgb}, 0.08) 46%, rgba(5, 5, 7, 0) 76%), radial-gradient(ellipse 36% 36% at 56% 32%, rgba(${theme.ambientSecondaryRgb}, 0.10) 0%, rgba(5, 5, 7, 0) 68%)`
              : `radial-gradient(ellipse 68% 68% at 50% 48%, rgba(${theme.glowRgb}, 0.24) 0%, rgba(${theme.glowRgb}, 0.06) 46%, rgba(5, 5, 7, 0) 76%)`,
            transition: reducedMotion ? 'none' : 'background 550ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />

        {/* circular radial-masked landmark stage with smooth currency switch animation */}
        <div
          className="relative h-full w-full overflow-hidden"
          style={{
            maskImage: VIGNETTE_MASK,
            WebkitMaskImage: VIGNETTE_MASK,
          }}
        >
          <AnimatePresence mode="wait">
            {theme.bgImage ? (
              <motion.div
                key={theme.key}
                className="h-full w-full will-change-transform"
                initial={
                  reducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 1.04 }
                }
                animate={
                  reducedMotion
                    ? { opacity: 1 }
                    : { opacity: 1, scale: 1 }
                }
                exit={
                  reducedMotion
                    ? { opacity: 0, transition: { duration: 0.2 } }
                    : {
                        opacity: 0,
                        scale: 1.02,
                        filter: 'blur(4px)',
                        transition: { duration: 0.24, ease: [0.4, 0, 1, 1] },
                      }
                }
                transition={{
                  duration: reducedMotion ? 0.22 : 0.55,
                  ease: EASE_OUT_EXPO,
                }}
              >
                <img
                  src={theme.bgImage}
                  alt=""
                  decoding="async"
                  className="h-full w-full object-cover"
                  style={{
                    objectPosition: theme.vignettePosition ?? '66% 30%',
                    mixBlendMode: 'screen',
                    opacity: 0.88,
                    filter: 'saturate(0.72) contrast(1.06)',
                  }}
                />
              </motion.div>
            ) : (
              <motion.div
                key="GLOBAL"
                className="relative h-full w-full"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.2 } }}
                transition={{ duration: reducedMotion ? 0.2 : 0.5, ease: EASE_OUT_EXPO }}
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.055) 1px, transparent 1px)',
                  backgroundSize: '42px 42px',
                }}
              >
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 50%, rgba(200, 29, 24, 0.18) 0%, rgba(200, 29, 24, 0.04) 42%, transparent 72%)',
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* quiet monospace coordinate telemetry tucked cleanly beneath the vignette */}
      <div className="font-mono-num mt-1.5 flex items-center gap-2 text-[10px] tracking-[0.14em] uppercase text-zinc-500">
        <span
          className="accent-transition h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: theme.accent }}
        />
        <span>{theme.telemetry}</span>
      </div>
    </div>
  );
}

export function CockpitStageLayout({
  theme,
  kpiContent,
  children,
}: CockpitStageLayoutProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const topBandRef = useRef<HTMLDivElement | null>(null);
  const [topInteractive, setTopInteractive] = useState(true);

  // track scroll progress as the top 2-column stage passes beneath the sticky header
  const { scrollYProgress } = useScroll({
    target: topBandRef,
    offset: ['start 118px', 'end -40px'],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 28,
    mass: 0.4,
  });

  // top stage recedes cleanly: opacity 1 -> 0, y 0 -> -44px, scale 1 -> 0.94, blur 0 -> 6px
  const topOpacity = useTransform(smoothProgress, [0, 0.45], [1, 0]);
  const topY = useTransform(smoothProgress, [0, 0.45], [0, -44]);
  const topScale = useTransform(smoothProgress, [0, 0.45], [1, 0.94]);
  const topBlur = useTransform(smoothProgress, [0, 0.45], ['blur(0px)', 'blur(6px)']);

  // bottom full-width chart stage rises and pops into focus beneath the sticky nav
  const chartOpacity = useTransform(smoothProgress, [0, 0.5], [0.76, 1]);
  const chartY = useTransform(smoothProgress, [0, 0.5], [32, 0]);
  const chartScale = useTransform(smoothProgress, [0, 0.5], [0.955, 1]);

  // disable pointer events once top stage fades below 0.15 opacity so it never steals clicks
  useMotionValueEvent(topOpacity, 'change', (latest) => {
    if (reducedMotion) return;
    const nextInteractive = latest >= 0.15;
    if (nextInteractive !== topInteractive) {
      setTopInteractive(nextInteractive);
    }
  });

  return (
    <div className="w-full bg-[#050507]">
      {/* top 2-column asymmetric stage (no hard divider, ~60% kpi cards / ~40% circular landmark) */}
      <div ref={topBandRef} className="w-full px-5 pt-6 pb-4 sm:px-6 lg:px-8">
        <motion.div
          style={
            reducedMotion
              ? undefined
              : {
                  opacity: topOpacity,
                  y: topY,
                  scale: topScale,
                  filter: topBlur,
                  pointerEvents: topInteractive ? 'auto' : 'none',
                }
          }
          className="grid w-full grid-cols-1 items-center gap-8 will-change-transform lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)] lg:gap-10"
        >
          {/* left column: compact liquid-glass kpi cards and context */}
          <div className="min-w-0">{kpiContent}</div>

          {/* right column: dedicated circular landmark vignette */}
          <CircularLandmarkVignette theme={theme} reducedMotion={reducedMotion} />
        </motion.div>
      </div>

      {/* bottom full-width chart stage over pure obsidian #050507 */}
      <motion.div
        style={
          reducedMotion
            ? undefined
            : {
                opacity: chartOpacity,
                y: chartY,
                scale: chartScale,
              }
        }
        className="w-full origin-top bg-[#050507] px-5 pt-4 pb-10 will-change-transform sm:px-6 lg:px-8"
      >
        {children}
      </motion.div>
    </div>
  );
}
