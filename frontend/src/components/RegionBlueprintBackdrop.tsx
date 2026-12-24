import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { RegionTheme, RegionThemeKey } from '../lib/regions';

interface Props {
  theme: RegionTheme;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface PathSpec {
  d: string;
  opacity?: number;
  width?: number;
  dash?: string;
}

function BlueprintPaths({
  paths,
  stroke,
  reducedMotion,
}: {
  paths: PathSpec[];
  stroke: string;
  reducedMotion: boolean;
}) {
  return (
    <>
      {paths.map((p, idx) => (
        <motion.path
          key={idx}
          d={p.d}
          fill="none"
          stroke={stroke}
          strokeWidth={p.width ?? 1}
          strokeOpacity={p.opacity ?? 0.16}
          strokeDasharray={p.dash}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reducedMotion ? { opacity: 0 } : { pathLength: 0, opacity: 0 }}
          animate={reducedMotion ? { opacity: 1 } : { pathLength: 1, opacity: 1 }}
          transition={
            reducedMotion
              ? { duration: 0.25 }
              : {
                  pathLength: {
                    duration: 0.65,
                    delay: Math.min(idx * 0.018, 0.22),
                    ease: EASE_OUT_EXPO,
                  },
                  opacity: {
                    duration: 0.35,
                    delay: Math.min(idx * 0.012, 0.16),
                  },
                }
          }
        />
      ))}
    </>
  );
}

/* global consolidated drafting grid and subtle meridian arcs */
const GLOBAL_PATHS: PathSpec[] = [
  { d: 'M 40 120 H 860', opacity: 0.06, width: 0.7 },
  { d: 'M 40 240 H 860', opacity: 0.07, width: 0.7 },
  { d: 'M 40 360 H 860', opacity: 0.08, width: 0.7 },
  { d: 'M 40 480 H 860', opacity: 0.07, width: 0.7 },
  { d: 'M 40 600 H 860', opacity: 0.05, width: 0.7 },
  { d: 'M 180 40 V 720', opacity: 0.06, width: 0.7 },
  { d: 'M 360 40 V 720', opacity: 0.07, width: 0.7 },
  { d: 'M 540 40 V 720', opacity: 0.08, width: 0.7 },
  { d: 'M 720 40 V 720', opacity: 0.07, width: 0.7 },
  // concentric coordinate rings anchored upper-right
  { d: 'M 620 80 A 220 220 0 1 0 840 300', opacity: 0.14, width: 0.9 },
  { d: 'M 560 40 A 300 300 0 1 0 860 340', opacity: 0.1, width: 0.8, dash: '4 6' },
  { d: 'M 480 20 A 390 390 0 1 0 870 410', opacity: 0.07, width: 0.7 },
  // crosshairs and drafting ticks
  { d: 'M 530 360 H 550 M 540 350 V 370', opacity: 0.22, width: 1 },
  { d: 'M 710 240 H 730 M 720 230 V 250', opacity: 0.22, width: 1 },
  { d: 'M 350 480 H 370 M 360 470 V 490', opacity: 0.16, width: 1 },
  { d: 'M 180 600 L 720 120', opacity: 0.07, width: 0.7, dash: '3 8' },
];

/* statue of liberty wireframe: torch, 7-ray crown, tablet, neoclassical drapery, pedestal */
const US_PATHS: PathSpec[] = [
  // drafting construction grid
  { d: 'M 140 660 H 840', opacity: 0.08, width: 0.7 },
  { d: 'M 530 40 V 720', opacity: 0.07, width: 0.7, dash: '4 8' },
  { d: 'M 300 180 H 780', opacity: 0.06, width: 0.7, dash: '2 6' },
  // torch flame and gallery balcony
  { d: 'M 432 74 C 424 52 442 36 446 22 C 454 38 466 50 456 74 Z', opacity: 0.22, width: 1.2 },
  { d: 'M 438 72 C 436 58 446 48 446 38 C 450 50 454 58 450 72', opacity: 0.16, width: 0.9 },
  { d: 'M 424 76 H 466 L 460 92 H 430 Z', opacity: 0.2, width: 1.1 },
  { d: 'M 418 92 H 472 M 426 92 V 104 M 445 92 V 104 M 464 92 V 104', opacity: 0.16, width: 0.9 },
  { d: 'M 432 104 L 438 148 H 454 L 458 104', opacity: 0.18, width: 1.0 },
  // raised right arm
  { d: 'M 438 148 L 462 246 L 484 264', opacity: 0.2, width: 1.2 },
  { d: 'M 456 148 L 484 236 L 502 252', opacity: 0.18, width: 1.1 },
  // 7-ray diadem crown
  { d: 'M 505 212 L 474 176', opacity: 0.2, width: 1.1 },
  { d: 'M 514 202 L 496 154', opacity: 0.2, width: 1.1 },
  { d: 'M 526 196 L 522 142', opacity: 0.22, width: 1.1 },
  { d: 'M 538 196 L 548 144', opacity: 0.22, width: 1.1 },
  { d: 'M 550 202 L 574 156', opacity: 0.2, width: 1.1 },
  { d: 'M 560 212 L 596 178', opacity: 0.2, width: 1.1 },
  { d: 'M 566 224 L 610 204', opacity: 0.18, width: 1.0 },
  { d: 'M 498 222 Q 534 196 570 222', opacity: 0.22, width: 1.2 },
  { d: 'M 504 230 Q 534 210 564 230', opacity: 0.16, width: 0.9 },
  // head and neck profile
  { d: 'M 512 228 C 510 250 518 268 534 270 C 550 268 558 250 556 228', opacity: 0.2, width: 1.1 },
  { d: 'M 522 268 V 286 M 546 268 V 286', opacity: 0.16, width: 0.9 },
  // shoulders, draped torso, and left arm holding tablet
  { d: 'M 484 264 L 516 286 L 552 286 L 586 306 L 598 378 L 574 404', opacity: 0.2, width: 1.2 },
  { d: 'M 576 318 L 622 330 L 608 412 L 564 402 Z', opacity: 0.2, width: 1.1 },
  { d: 'M 584 342 L 608 348 M 580 364 L 604 370 M 576 384 L 600 390', opacity: 0.12, width: 0.8 },
  // neoclassical robe drapery folds
  { d: 'M 484 264 L 468 420 L 456 560 H 612 L 596 420 L 574 404', opacity: 0.2, width: 1.2 },
  { d: 'M 512 288 Q 524 410 492 560', opacity: 0.14, width: 0.9 },
  { d: 'M 534 290 Q 542 420 534 560', opacity: 0.15, width: 0.9 },
  { d: 'M 556 292 Q 560 415 576 560', opacity: 0.14, width: 0.9 },
  { d: 'M 482 350 Q 536 378 582 342', opacity: 0.13, width: 0.8 },
  { d: 'M 472 440 Q 534 466 594 434', opacity: 0.12, width: 0.8 },
  // granite pedestal and fort wood star base
  { d: 'M 442 560 H 626 V 584 H 442 Z', opacity: 0.18, width: 1.0 },
  { d: 'M 456 584 L 444 660 H 624 L 612 584', opacity: 0.18, width: 1.1 },
  { d: 'M 476 598 V 646 M 506 598 V 646 M 534 598 V 646 M 562 598 V 646 M 592 598 V 646', opacity: 0.11, width: 0.8 },
  { d: 'M 380 660 L 430 688 H 638 L 688 660 Z', opacity: 0.14, width: 0.9 },
  { d: 'M 340 688 H 728 L 760 716 H 308 Z', opacity: 0.1, width: 0.8 },
];

/* obelisco de buenos aires wireframe: tapered shaft, pyramidion, avenida 9 de julio plaza axes */
const ARG_PATHS: PathSpec[] = [
  // avenue 9 de julio perspective grid
  { d: 'M 80 640 H 860', opacity: 0.09, width: 0.8 },
  { d: 'M 540 640 L 180 740', opacity: 0.1, width: 0.8 },
  { d: 'M 540 640 L 860 728', opacity: 0.1, width: 0.8 },
  { d: 'M 540 640 L 340 740', opacity: 0.08, width: 0.7 },
  { d: 'M 540 640 L 740 740', opacity: 0.08, width: 0.7 },
  { d: 'M 220 676 H 840', opacity: 0.07, width: 0.7, dash: '4 8' },
  { d: 'M 140 710 H 860', opacity: 0.06, width: 0.7, dash: '4 8' },
  // vertical architectural elevation axis and ticks
  { d: 'M 540 30 V 660', opacity: 0.08, width: 0.7, dash: '3 7' },
  { d: 'M 650 80 V 630', opacity: 0.1, width: 0.7 },
  { d: 'M 644 80 H 656 M 644 190 H 656 M 644 300 H 656 M 644 410 H 656 M 644 520 H 656 M 644 630 H 656', opacity: 0.15, width: 0.8 },
  // pyramidal apex (pyramidion) with 3d corner edge
  { d: 'M 540 58 L 516 124 L 540 132 L 564 124 Z', opacity: 0.24, width: 1.3 },
  { d: 'M 540 58 V 132', opacity: 0.2, width: 1.1 },
  // iconic twin apex windows
  { d: 'M 524 108 H 532 V 120 H 524 Z', opacity: 0.18, width: 0.9 },
  { d: 'M 548 108 H 556 V 120 H 548 Z', opacity: 0.18, width: 0.9 },
  // tapered shaft with sunlit left face and shaded right face
  { d: 'M 516 124 L 490 618 L 540 630 L 590 618 L 564 124', opacity: 0.23, width: 1.3 },
  { d: 'M 540 132 V 630', opacity: 0.2, width: 1.1 },
  // subtle horizontal masonry divisions along shaft
  { d: 'M 512 200 L 540 207 L 568 200', opacity: 0.12, width: 0.8 },
  { d: 'M 508 280 L 540 288 L 572 280', opacity: 0.12, width: 0.8 },
  { d: 'M 504 360 L 540 369 L 576 360', opacity: 0.12, width: 0.8 },
  { d: 'M 499 440 L 540 450 L 581 440', opacity: 0.12, width: 0.8 },
  { d: 'M 495 520 L 540 531 L 585 520', opacity: 0.12, width: 0.8 },
  // entry portal and plaza de la republica stepped plinth
  { d: 'M 528 576 V 626 M 552 576 V 626 M 528 576 L 540 580 L 552 576', opacity: 0.17, width: 0.9 },
  { d: 'M 464 618 L 540 638 L 616 618 L 628 638 L 540 658 L 452 638 Z', opacity: 0.18, width: 1.1 },
  // circular roundabout ring around plaza
  { d: 'M 360 644 A 180 42 0 1 0 720 644 A 180 42 0 1 0 360 644', opacity: 0.14, width: 0.9 },
  { d: 'M 310 648 A 230 56 0 1 0 770 648 A 230 56 0 1 0 310 648', opacity: 0.09, width: 0.8, dash: '5 7' },
];

/* cristo redentor wireframe: outstretched arms, art deco robe, pedestal, corcovado ridges */
const BR_PATHS: PathSpec[] = [
  // drafting axes
  { d: 'M 540 60 V 720', opacity: 0.07, width: 0.7, dash: '4 8' },
  { d: 'M 220 226 H 860', opacity: 0.07, width: 0.7, dash: '3 7' },
  // sculpted head slightly inclined
  { d: 'M 526 154 C 524 134 556 134 554 154 C 554 172 548 184 540 186 C 532 184 526 172 526 154 Z', opacity: 0.22, width: 1.2 },
  { d: 'M 532 184 V 202 M 548 184 V 202', opacity: 0.16, width: 0.9 },
  // outstretched arms span
  { d: 'M 524 204 L 310 214 L 288 222 L 308 232 L 346 232 L 420 256 L 492 268', opacity: 0.22, width: 1.3 },
  { d: 'M 556 204 L 770 214 L 792 222 L 772 232 L 734 232 L 660 256 L 588 268', opacity: 0.22, width: 1.3 },
  // inner sleeve art deco folds
  { d: 'M 352 226 L 494 246', opacity: 0.14, width: 0.9 },
  { d: 'M 728 226 L 586 246', opacity: 0.14, width: 0.9 },
  { d: 'M 390 238 L 494 258', opacity: 0.12, width: 0.8 },
  { d: 'M 690 238 L 586 258', opacity: 0.12, width: 0.8 },
  // torso and fluted art deco vertical drapery
  { d: 'M 492 268 L 484 508 H 596 L 588 268', opacity: 0.22, width: 1.3 },
  { d: 'M 514 218 L 506 508', opacity: 0.15, width: 0.9 },
  { d: 'M 540 206 V 508', opacity: 0.16, width: 0.9 },
  { d: 'M 566 218 L 574 508', opacity: 0.15, width: 0.9 },
  { d: 'M 504 282 Q 540 310 576 282', opacity: 0.15, width: 0.9 },
  { d: 'M 498 342 Q 540 364 582 342', opacity: 0.12, width: 0.8 },
  // tapered pedestal and chapel arch
  { d: 'M 466 508 H 614 V 532 H 466 Z', opacity: 0.2, width: 1.1 },
  { d: 'M 476 532 L 462 630 H 618 L 604 532', opacity: 0.2, width: 1.2 },
  { d: 'M 522 630 V 586 A 18 18 0 0 1 558 586 V 630', opacity: 0.16, width: 1.0 },
  { d: 'M 436 630 H 644 V 650 H 436 Z', opacity: 0.16, width: 1.0 },
  // corcovado mountain ridge contours
  { d: 'M 140 724 Q 320 648 436 650 L 644 650 Q 750 660 870 728', opacity: 0.16, width: 1.1 },
  { d: 'M 200 740 Q 370 676 540 678 Q 700 680 840 740', opacity: 0.1, width: 0.8, dash: '4 6' },
  { d: 'M 260 698 Q 410 662 540 666 Q 670 662 810 704', opacity: 0.1, width: 0.8 },
];

/* el castillo / piramide de kukulkan wireframe: 9 stepped terraces, central stairway, top temple */
const MEX_PATHS: PathSpec[] = [
  // geometric plaza perspective guidelines
  { d: 'M 100 636 H 860', opacity: 0.1, width: 0.8 },
  { d: 'M 540 160 V 720', opacity: 0.07, width: 0.7, dash: '4 8' },
  { d: 'M 540 220 L 140 680', opacity: 0.07, width: 0.7, dash: '3 7' },
  { d: 'M 540 220 L 860 636', opacity: 0.07, width: 0.7, dash: '3 7' },
  // upper temple sanctuary with frieze and portal
  { d: 'M 484 220 H 596 V 286 H 484 Z', opacity: 0.24, width: 1.3 },
  { d: 'M 476 220 H 604 V 234 H 476 Z', opacity: 0.2, width: 1.0 },
  { d: 'M 484 244 H 596', opacity: 0.14, width: 0.8 },
  { d: 'M 518 286 V 252 H 562 V 286', opacity: 0.2, width: 1.0 },
  { d: 'M 532 252 V 286 M 548 252 V 286', opacity: 0.13, width: 0.8 },
  // 9 stepped terraces tapering down
  { d: 'M 464 286 H 616 V 324 H 464 Z', opacity: 0.2, width: 1.1 },
  { d: 'M 434 324 H 646 V 362 H 434 Z', opacity: 0.2, width: 1.1 },
  { d: 'M 404 362 H 676 V 400 H 404 Z', opacity: 0.2, width: 1.1 },
  { d: 'M 374 400 H 706 V 438 H 374 Z', opacity: 0.19, width: 1.1 },
  { d: 'M 344 438 H 736 V 476 H 344 Z', opacity: 0.19, width: 1.1 },
  { d: 'M 314 476 H 766 V 514 H 314 Z', opacity: 0.18, width: 1.1 },
  { d: 'M 284 514 H 796 V 552 H 284 Z', opacity: 0.18, width: 1.1 },
  { d: 'M 254 552 H 826 V 592 H 254 Z', opacity: 0.17, width: 1.1 },
  { d: 'M 224 592 H 856 V 636 H 224 Z', opacity: 0.17, width: 1.2 },
  // central ascending staircase (alfardas balustrades)
  { d: 'M 508 286 L 468 636', opacity: 0.24, width: 1.4 },
  { d: 'M 572 286 L 612 636', opacity: 0.24, width: 1.4 },
  { d: 'M 516 286 L 480 636', opacity: 0.16, width: 0.9 },
  { d: 'M 564 286 L 600 636', opacity: 0.16, width: 0.9 },
  // horizontal step hatching inside stairway
  { d: 'M 514 316 H 566 M 510 348 H 570 M 506 380 H 574 M 502 412 H 578 M 498 444 H 582', opacity: 0.14, width: 0.8 },
  { d: 'M 494 476 H 586 M 490 508 H 590 M 486 540 H 594 M 482 572 H 598 M 478 604 H 602', opacity: 0.14, width: 0.8 },
  // serpent-head balustrade plinths at base of stairway
  { d: 'M 462 636 H 486 V 650 H 462 Z', opacity: 0.18, width: 1.0 },
  { d: 'M 594 636 H 618 V 650 H 594 Z', opacity: 0.18, width: 1.0 },
];

const LANDMARK_MAP: Record<RegionThemeKey, PathSpec[]> = {
  GLOBAL: GLOBAL_PATHS,
  US: US_PATHS,
  ARG: ARG_PATHS,
  BR: BR_PATHS,
  MEX: MEX_PATHS,
};

export function RegionBlueprintBackdrop({ theme }: Props) {
  const reducedMotion = Boolean(useReducedMotion());
  const paths = LANDMARK_MAP[theme.key];

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* diffuse ambient upper-right glow interpolating smoothly across region switches */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 68% 58% at 82% 14%, rgba(${theme.glowRgb}, 0.20) 0%, rgba(${theme.glowRgb}, 0.07) 38%, rgba(5, 5, 7, 0) 76%)`,
          transition: reducedMotion ? 'none' : 'background 600ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />

      {/* subtle architectural wireframe svg masked cleanly into obsidian */}
      <div
        className="absolute inset-0 flex items-center justify-end pr-0 sm:pr-6 lg:pr-12"
        style={{
          maskImage:
            'radial-gradient(ellipse 75% 75% at 72% 46%, rgba(0,0,0,1) 25%, rgba(0,0,0,0.45) 62%, rgba(0,0,0,0) 92%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 75% 75% at 72% 46%, rgba(0,0,0,1) 25%, rgba(0,0,0,0.45) 62%, rgba(0,0,0,0) 92%)',
        }}
      >
        <AnimatePresence mode="wait">
          <motion.svg
            key={theme.key}
            viewBox="0 0 900 760"
            className="h-[88vh] w-auto max-w-[92vw] will-change-transform"
            initial={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.97, filter: 'blur(0px)' }
            }
            animate={
              reducedMotion
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, filter: 'blur(0px)' }
            }
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0.2 } }
                : {
                    opacity: 0,
                    scale: 1.03,
                    filter: 'blur(6px)',
                    transition: { duration: 0.28, ease: [0.4, 0, 1, 1] },
                  }
            }
            transition={{ duration: 0.65, ease: EASE_OUT_EXPO }}
          >
            <BlueprintPaths
              paths={paths}
              stroke={theme.strokeColor}
              reducedMotion={reducedMotion}
            />
          </motion.svg>
        </AnimatePresence>
      </div>
    </div>
  );
}
