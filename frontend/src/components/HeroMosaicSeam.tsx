import { useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';

type TileKind = 'solid' | 'frosted-strong' | 'frosted' | 'frosted-soft' | 'empty';

interface TileSpec {
  id: string;
  row: number;
  col: number;
  kind: TileKind;
  delayMs: number;
  mobileVisible: boolean;
}

// exact background color of #cockpit directly below the hero
const NEXT_SECTION_BG = '#050507';

// deterministic 3x10 resting mosaic layout (row 0 = top sparse, row 1 = mixed frosted, row 2 = mostly solid)
const RESTING_GRID: TileKind[][] = [
  ['empty', 'frosted-soft', 'empty', 'empty', 'frosted-soft', 'empty', 'frosted', 'empty', 'frosted-soft', 'empty'],
  ['frosted', 'empty', 'frosted-strong', 'empty', 'frosted', 'frosted-soft', 'empty', 'frosted-strong', 'frosted', 'empty'],
  ['solid', 'solid', 'solid', 'frosted-strong', 'solid', 'solid', 'frosted', 'solid', 'solid', 'solid'],
];

// deterministic per-column jitter (ms) so tiles resolve organically instead of flat stripes
const COL_JITTER_MS = [40, 130, 15, 165, 75, 190, 50, 145, 95, 25];

const TILES: TileSpec[] = RESTING_GRID.flatMap((rowKinds, row) =>
  rowKinds.map((kind, col) => {
    // bottom-to-top bias: bottom row starts earliest, top row resolves last
    const rowBaseDelay = (2 - row) * 150;
    const delayMs = rowBaseDelay + COL_JITTER_MS[col];
    return {
      id: `r${row}-c${col}`,
      row,
      col,
      kind,
      delayMs,
      // show 5 chunky columns on mobile (cols 0, 2, 4, 6, 8) and all 10 on desktop
      mobileVisible: col % 2 === 0,
    };
  }),
);

function getRestingStyle(kind: TileKind, settled: boolean): React.CSSProperties {
  if (kind === 'solid') {
    return {
      backgroundColor: NEXT_SECTION_BG,
      // hairline shadow on solid tiles only to prevent sub-pixel gaps between adjacent solid blocks
      boxShadow: `0 0 0 0.6px ${NEXT_SECTION_BG}`,
      opacity: 1,
      backdropFilter: settled ? 'none' : undefined,
      WebkitBackdropFilter: settled ? 'none' : undefined,
      willChange: settled ? 'auto' : 'transform, opacity',
    };
  }
  if (kind === 'frosted-strong') {
    return {
      backgroundColor: 'rgba(14, 17, 24, 0.62)',
      backdropFilter: 'blur(12px)',
      WebkitBackdropFilter: 'blur(12px)',
      opacity: 1,
      willChange: settled ? 'auto' : 'transform, opacity',
    };
  }
  if (kind === 'frosted') {
    return {
      backgroundColor: 'rgba(18, 22, 32, 0.38)',
      backdropFilter: 'blur(10px)',
      WebkitBackdropFilter: 'blur(10px)',
      opacity: 1,
      willChange: settled ? 'auto' : 'transform, opacity',
    };
  }
  if (kind === 'frosted-soft') {
    return {
      backgroundColor: 'rgba(22, 26, 38, 0.22)',
      backdropFilter: 'blur(8px)',
      WebkitBackdropFilter: 'blur(8px)',
      opacity: 1,
      willChange: settled ? 'auto' : 'transform, opacity',
    };
  }
  // completely transparent resting slot: disable gpu layers once animation settles
  return {
    backgroundColor: 'transparent',
    backdropFilter: settled ? 'none' : 'blur(8px)',
    WebkitBackdropFilter: settled ? 'none' : 'blur(8px)',
    opacity: 0,
    willChange: settled ? 'auto' : 'transform, opacity',
  };
}

export function HeroMosaicSeam() {
  const reducedMotion = Boolean(useReducedMotion());
  const [settled, setSettled] = useState(reducedMotion);

  // release temporary gpu layers after the single on-load dissolve finishes (~1.5s)
  useEffect(() => {
    if (reducedMotion) {
      setSettled(true);
      return;
    }
    const timer = window.setTimeout(() => setSettled(true), 1550);
    return () => window.clearTimeout(timer);
  }, [reducedMotion]);

  return (
    <div
      aria-hidden="true"
      data-mosaic-settled={settled ? 'true' : 'false'}
      className="pointer-events-none absolute right-0 bottom-0 left-0 z-[5] overflow-hidden select-none"
    >
      <div className="grid w-full grid-cols-5 md:grid-cols-10">
        {TILES.map((tile) => {
          const resting = getRestingStyle(tile.kind, settled);
          const animClass = reducedMotion
            ? ''
            : tile.kind === 'empty'
              ? 'mosaic-tile-dissolve-out'
              : 'mosaic-tile-settle';

          return (
            <div
              key={tile.id}
              className={`aspect-square ${tile.mobileVisible ? 'block' : 'hidden md:block'} ${animClass}`}
              style={{
                ...resting,
                animationDelay: reducedMotion ? undefined : `${tile.delayMs}ms`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
