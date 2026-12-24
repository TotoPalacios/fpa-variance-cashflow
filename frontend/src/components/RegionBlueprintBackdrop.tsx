import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect } from 'react';
import { REGION_BG_IMAGES, type RegionTheme } from '../lib/regions';

interface Props {
  theme: RegionTheme;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function RegionBlueprintBackdrop({ theme }: Props) {
  const reducedMotion = Boolean(useReducedMotion());

  // preload region backdrop images once so currency switches animate without delay
  useEffect(() => {
    REGION_BG_IMAGES.forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none bg-[#050507]"
    >
      {/* diffuse ambient upper-right glow interpolating smoothly across region switches */}
      <div
        className="absolute inset-0"
        style={{
          background: theme.ambientSecondaryRgb
            ? `radial-gradient(ellipse 64% 58% at 78% 26%, rgba(${theme.glowRgb}, 0.24) 0%, rgba(${theme.glowRgb}, 0.08) 42%, rgba(5, 5, 7, 0) 76%), radial-gradient(ellipse 36% 32% at 86% 18%, rgba(${theme.ambientSecondaryRgb}, 0.09) 0%, rgba(5, 5, 7, 0) 70%)`
            : `radial-gradient(ellipse 64% 56% at 78% 22%, rgba(${theme.glowRgb}, 0.20) 0%, rgba(${theme.glowRgb}, 0.06) 40%, rgba(5, 5, 7, 0) 76%)`,
          transition: reducedMotion ? 'none' : 'background 600ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />

      {/* animated architectural landmark backdrop or clean consolidated obsidian fallback */}
      <AnimatePresence mode="wait">
        {theme.bgImage ? (
          <motion.div
            key={theme.key}
            className="absolute inset-0 will-change-transform"
            initial={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 1.03, filter: 'blur(0px)' }
            }
            animate={
              reducedMotion
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, filter: 'blur(0px)' }
            }
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0.22 } }
                : {
                    opacity: 0,
                    scale: 1.015,
                    filter: 'blur(5px)',
                    transition: { duration: 0.28, ease: [0.4, 0, 1, 1] },
                  }
            }
            transition={{
              duration: reducedMotion ? 0.24 : 0.6,
              ease: EASE_OUT_EXPO,
            }}
            style={{
              maskImage:
                'radial-gradient(ellipse 84% 88% at 72% 48%, rgba(0,0,0,1) 38%, rgba(0,0,0,0.68) 68%, rgba(0,0,0,0) 96%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 84% 88% at 72% 48%, rgba(0,0,0,1) 38%, rgba(0,0,0,0.68) 68%, rgba(0,0,0,0) 96%)',
            }}
          >
            <img
              src={theme.bgImage}
              alt=""
              decoding="async"
              className="h-full w-full object-cover"
              style={{
                objectPosition: theme.bgPosition ?? 'right center',
                mixBlendMode: 'screen',
                opacity: theme.bgOpacity ?? 0.78,
              }}
            />
          </motion.div>
        ) : (
          <motion.div
            key="GLOBAL"
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.24 } }}
            transition={{ duration: reducedMotion ? 0.2 : 0.55, ease: EASE_OUT_EXPO }}
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.025) 1px, transparent 1px)',
              backgroundSize: '72px 72px',
              maskImage:
                'radial-gradient(ellipse 70% 72% at 76% 42%, rgba(0,0,0,0.9) 18%, rgba(0,0,0,0.35) 55%, rgba(0,0,0,0) 88%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 70% 72% at 76% 42%, rgba(0,0,0,0.9) 18%, rgba(0,0,0,0.35) 55%, rgba(0,0,0,0) 88%)',
            }}
          />
        )}
      </AnimatePresence>

      {/* subtle left-to-right scrim preserving text legibility without darkening right artwork */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(5,5,7,0.88) 0%, rgba(5,5,7,0.62) 34%, rgba(5,5,7,0.16) 58%, rgba(5,5,7,0) 82%)',
        }}
      />

      {/* soft top and bottom obsidian edge vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(5,5,7,0.45) 0%, rgba(5,5,7,0) 14%, rgba(5,5,7,0) 82%, rgba(5,5,7,0.78) 100%)',
        }}
      />
    </div>
  );
}
