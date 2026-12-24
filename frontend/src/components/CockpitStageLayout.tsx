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

// composite radial + vertical linear mask so every edge and building base dissolves smoothly
const FEATHERED_LANDMARK_MASK =
  'radial-gradient(ellipse 68% 66% at 54% 46%, rgba(0, 0, 0, 1) 24%, rgba(0, 0, 0, 0.52) 56%, rgba(0, 0, 0, 0) 90%), linear-gradient(180deg, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 1) 14%, rgba(0, 0, 0, 1) 66%, rgba(0, 0, 0, 0) 96%)';

function FeatheredLandmarkStage({
  theme,
  reducedMotion,
}: {
  theme: RegionTheme;
  reducedMotion: boolean;
}) {
  return (
    <div className="relative hidden lg:flex lg:items-center lg:justify-center">
      <div
        className="relative h-[330px] w-full xl:h-[360px]"
        style={{
          maskImage: FEATHERED_LANDMARK_MASK,
          WebkitMaskImage: FEATHERED_LANDMARK_MASK,
          maskComposite: 'intersect',
          WebkitMaskComposite: 'source-in',
        }}
      >
        <AnimatePresence mode="wait">
          {theme.bgImage ? (
            <motion.div
              key={theme.key}
              className="h-full w-full"
              style={{ mixBlendMode: 'screen' }}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 1.04 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
              exit={
                reducedMotion
                  ? { opacity: 0, transition: { duration: 0.2 } }
                  : {
                      opacity: 0,
                      scale: 1.02,
                      filter: 'blur(5px)',
                      transition: { duration: 0.26, ease: [0.4, 0, 1, 1] },
                    }
              }
              transition={{
                duration: reducedMotion ? 0.22 : 0.58,
                ease: EASE_OUT_EXPO,
              }}
            >
              <img
                src={theme.bgImage}
                alt=""
                decoding="async"
                className="h-full w-full object-cover"
                style={{
                  objectPosition: theme.vignettePosition ?? '65% 30%',
                  opacity: 0.94,
                  filter: 'saturate(0.84) contrast(1.08)',
                }}
              />
            </motion.div>
          ) : (
            <motion.div
              key="GLOBAL"
              className="relative h-full w-full"
              style={{
                mixBlendMode: 'screen',
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
                backgroundSize: '40px 40px',
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.2 } }}
              transition={{ duration: reducedMotion ? 0.2 : 0.5, ease: EASE_OUT_EXPO }}
            >
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 55% 48%, rgba(200, 29, 24, 0.24) 0%, rgba(200, 29, 24, 0.06) 44%, transparent 74%)',
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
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
  const chartOpacity = useTransform(smoothProgress, [0, 0.5], [0.8, 1]);
  const chartY = useTransform(smoothProgress, [0, 0.5], [32, 0]);
  const chartScale = useTransform(smoothProgress, [0, 0.5], [0.96, 1]);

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
      {/* top 2-column asymmetric stage with unified ambient glow tying both sides together */}
      <div ref={topBandRef} className="relative w-full overflow-hidden px-5 pt-5 pb-3 sm:px-6 lg:px-8">
        {/* unified atmospheric glow behind monument bleeding softly toward kpi glass cards */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: theme.ambientSecondaryRgb
              ? `radial-gradient(ellipse 52% 82% at 78% 48%, rgba(${theme.glowRgb}, 0.28) 0%, rgba(${theme.glowRgb}, 0.10) 45%, rgba(5,5,7,0) 78%), radial-gradient(ellipse 38% 68% at 28% 46%, rgba(${theme.glowRgb}, 0.14) 0%, rgba(5,5,7,0) 72%), radial-gradient(ellipse 26% 42% at 84% 26%, rgba(${theme.ambientSecondaryRgb}, 0.12) 0%, rgba(5,5,7,0) 70%)`
              : `radial-gradient(ellipse 54% 84% at 78% 48%, rgba(${theme.glowRgb}, 0.26) 0%, rgba(${theme.glowRgb}, 0.09) 46%, rgba(5,5,7,0) 78%), radial-gradient(ellipse 40% 68% at 28% 46%, rgba(${theme.glowRgb}, 0.14) 0%, rgba(5,5,7,0) 72%)`,
            transition: reducedMotion ? 'none' : 'background 600ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />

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
          className="relative z-10 grid w-full grid-cols-1 items-center gap-6 will-change-transform lg:grid-cols-[minmax(0,1.25fr)_minmax(380px,1fr)] xl:gap-8"
        >
          {/* left column: flush bento liquid-glass kpi cards catching the ambient glow */}
          <div className="min-w-0">{kpiContent}</div>

          {/* right column: generously scaled feathered landmark stage */}
          <FeatheredLandmarkStage theme={theme} reducedMotion={reducedMotion} />
        </motion.div>
      </div>

      {/* bottom full-width chart stage strictly over pure obsidian #050507 */}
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
        className="relative z-10 w-full origin-top bg-[#050507] px-5 pt-4 pb-12 will-change-transform sm:px-6 lg:px-8"
      >
        {children}
      </motion.div>
    </div>
  );
}
