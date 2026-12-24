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

// composite left + vertical fade mask: stays visible up to/behind ending cash, dissolves before bottom
const FULL_BLEED_LANDMARK_MASK =
  'linear-gradient(90deg, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.42) 26%, rgba(0, 0, 0, 0.92) 48%, rgba(0, 0, 0, 1) 62%, rgba(0, 0, 0, 1) 100%), linear-gradient(180deg, rgba(0, 0, 0, 0.35) 0%, rgba(0, 0, 0, 1) 10%, rgba(0, 0, 0, 1) 72%, rgba(0, 0, 0, 0) 100%)';

// smooth vertical mask on the ambient glow so it dissolves invisibly above the chart bars
const GLOW_BOTTOM_FADE_MASK =
  'linear-gradient(180deg, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 1) 54%, rgba(0, 0, 0, 0) 96%)';

function FullBleedLandmarkLayer({
  theme,
  reducedMotion,
}: {
  theme: RegionTheme;
  reducedMotion: boolean;
}) {
  const baseScale = theme.stageScale ?? 1.12;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-0 right-0 bottom-0 left-[20%] z-10 hidden select-none lg:block"
      style={{
        maskImage: FULL_BLEED_LANDMARK_MASK,
        WebkitMaskImage: FULL_BLEED_LANDMARK_MASK,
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
            initial={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: baseScale * 1.03 }
            }
            animate={
              reducedMotion
                ? { opacity: 1 }
                : { opacity: 1, scale: baseScale }
            }
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0.2 } }
                : {
                    opacity: 0,
                    scale: baseScale * 1.015,
                    filter: 'blur(5px)',
                    transition: { duration: 0.26, ease: [0.4, 0, 1, 1] },
                  }
            }
            transition={{
              duration: reducedMotion ? 0.22 : 0.6,
              ease: EASE_OUT_EXPO,
            }}
          >
            <img
              src={theme.bgImage}
              alt=""
              decoding="async"
              className="h-full w-full object-cover"
              style={{
                objectPosition: theme.stagePosition ?? '72% 30%',
                opacity: 0.96,
                filter: 'saturate(0.86) contrast(1.08)',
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
                'linear-gradient(to right, rgba(255,255,255,0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.055) 1px, transparent 1px)',
              backgroundSize: '44px 44px',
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
                  'radial-gradient(ellipse 60% 70% at 68% 46%, rgba(200, 29, 24, 0.22) 0%, rgba(200, 29, 24, 0.05) 46%, transparent 76%)',
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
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

  // track scroll progress as the top stage passes beneath the sticky header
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
  const chartOpacity = useTransform(smoothProgress, [0, 0.5], [0.82, 1]);
  const chartY = useTransform(smoothProgress, [0, 0.5], [28, 0]);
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
    <div className="relative w-full bg-[#050507] overflow-x-clip">
      {/* top stage: edge-to-edge tall landmark behind left bento kpi cards, zero bottom clip */}
      <div ref={topBandRef} className="relative w-full">
        {/* seamless ambient glow extending softly past the bottom edge with zero cut line */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 right-0 -bottom-28 left-0 z-0"
          style={{
            background: theme.ambientSecondaryRgb
              ? `radial-gradient(ellipse 56% 74% at 72% 40%, rgba(${theme.glowRgb}, 0.28) 0%, rgba(${theme.glowRgb}, 0.10) 44%, rgba(5,5,7,0) 76%), radial-gradient(ellipse 40% 60% at 28% 38%, rgba(${theme.glowRgb}, 0.13) 0%, rgba(5,5,7,0) 70%), radial-gradient(ellipse 28% 38% at 78% 22%, rgba(${theme.ambientSecondaryRgb}, 0.11) 0%, rgba(5,5,7,0) 68%)`
              : `radial-gradient(ellipse 58% 76% at 72% 40%, rgba(${theme.glowRgb}, 0.26) 0%, rgba(${theme.glowRgb}, 0.09) 46%, rgba(5,5,7,0) 76%), radial-gradient(ellipse 42% 60% at 28% 38%, rgba(${theme.glowRgb}, 0.13) 0%, rgba(5,5,7,0) 70%)`,
            maskImage: GLOW_BOTTOM_FADE_MASK,
            WebkitMaskImage: GLOW_BOTTOM_FADE_MASK,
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
          className="relative flex w-full items-center will-change-transform lg:min-h-[390px] xl:min-h-[430px]"
        >
          {/* edge-to-edge full-height landmark layer reaching behind ending cash */}
          <FullBleedLandmarkLayer theme={theme} reducedMotion={reducedMotion} />

          {/* foreground liquid-glass kpi cards anchored cleanly on the left */}
          <div className="relative z-20 w-full px-5 py-7 sm:px-6 lg:w-[56%] lg:px-8 lg:py-9 xl:w-[53%]">
            {kpiContent}
          </div>
        </motion.div>
      </div>

      {/* bottom full-width chart stage sitting cleanly over the pure obsidian canvas */}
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
        className="relative z-20 w-full origin-top px-5 pt-3 pb-12 will-change-transform sm:px-6 lg:px-8"
      >
        {children}
      </motion.div>
    </div>
  );
}
