import type { ReactNode } from 'react';

/** One bump: radius x and y, and how far it goes. */
type Arc = readonly [rx: number, ry: number, dx: number, dy: number];

/** Three layers of paper clouds, each the height it starts at and its bumps; the front one has the colour of the page, so the sky ends in it. */
const LAYERS: readonly { start: number; arcs: readonly Arc[] }[] = [
  {
    start: 120,
    arcs: [
      [101, 90, 201, 3],
      [102, 80, 204, -3],
      [77, 61, 153, 0],
      [131, 92, 263, -22],
      [68, 56, 136, 37],
      [64, 58, 128, 9],
      [119, 77, 238, -19],
      [61, 38, 123, -5],
      [77, 47, 154, -15],
      [102, 88, 204, 10],
      [107, 81, 213, 10],
    ],
  },
  {
    start: 158,
    arcs: [
      [95, 81, 190, 11],
      [120, 108, 241, 0],
      [47, 43, 95, -12],
      [97, 62, 194, 19],
      [83, 64, 165, -29],
      [91, 61, 182, -10],
      [67, 57, 135, 40],
      [58, 37, 116, -5],
      [94, 57, 189, -29],
      [115, 77, 229, 4],
      [124, 86, 247, 29],
    ],
  },
  {
    start: 200,
    arcs: [
      [81, 71, 162, -5],
      [62, 44, 123, 5],
      [71, 45, 142, 15],
      [73, 52, 147, -24],
      [115, 91, 230, 3],
      [71, 53, 143, 13],
      [53, 39, 106, -9],
      [99, 66, 199, 4],
      [91, 69, 181, -8],
      [56, 48, 113, 4],
      [79, 66, 157, 11],
      [84, 61, 168, -3],
      [86, 55, 173, 4],
    ],
  },
];

/** Tiles on each side of the middle one: enough for a wide, low window. Even, so that the outline starts at `start`. */
const BESIDE = 2;

/** One outline: the drawing in the middle, and mirrored and plain copies of it beside, which meet without a step. */
function outline({ start, arcs }: (typeof LAYERS)[number]): string {
  const width = arcs.reduce((sum, [, , dx]) => sum + dx, 0);
  const mirrored: Arc[] = [...arcs].reverse().map(([rx, ry, dx, dy]) => [rx, ry, dx, -dy]);
  const tiles = Array.from({ length: 2 * BESIDE + 1 }, (_, i) => ((i - BESIDE) % 2 ? mirrored : arcs));
  const bumps = tiles.flat().map(([rx, ry, dx, dy]) => `a${rx} ${ry} 0 0 1 ${dx} ${dy}`);
  return `M${-60 - BESIDE * width} 260V${start}${bumps.join('')}V260z`;
}

const PATHS = LAYERS.map(outline);

interface CloudsProps {
  className?: string;
  /** What looks out from behind the front layer. */
  children?: ReactNode;
}

export function Clouds({ className = '', children }: CloudsProps) {
  const layers = PATHS.map((path, index) => (
    <svg
      key={path}
      className={`clouds__layer clouds__layer--${index + 1}`}
      // Two units wide: the height alone sets the scale, so the top never leaves the box. x = 900 stays in its middle.
      viewBox="899 0 2 260"
      preserveAspectRatio="xMidYMax meet"
    >
      <path d={path} />
    </svg>
  ));
  return (
    <div className={`clouds ${className}`.trim()} aria-hidden="true">
      {layers.slice(0, -1)}
      {children}
      {layers.slice(-1)}
    </div>
  );
}
