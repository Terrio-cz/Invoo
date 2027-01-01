/**
 * An A4 sheet cut along the creases of a paper plane. Every piece knows which folds move it, so the shader folds the
 * sheet for any angle by turning the pieces round their creases. The sheet is 2 wide, centred, y up.
 */
export const HALF_WIDTH = 1;
export const HALF_HEIGHT = Math.SQRT2;

const NOSE = HALF_HEIGHT;
const TAN_22 = Math.SQRT2 - 1;
/** The wing crease: how far from the middle it starts at the nose, and how it opens towards the tail. */
export const WING_START = 0.035;
export const WING_SLOPE = 0.085;

const COLUMNS = 6;
const ROWS = 18;

interface Corner {
  /** On the flat, unfolded sheet. */
  x: number;
  y: number;
  /** Where the folds made so far put it, seen from above. */
  fx: number;
  fy: number;
}
interface Piece {
  corners: Corner[];
  folds: [boolean, boolean, boolean];
}

type Side = (corner: Corner) => number;

/** Splits a convex piece by the line where `side` is zero; positive corners are the moving part. */
function split(piece: Piece, side: Side): { still: Corner[]; moving: Corner[] } {
  const still: Corner[] = [];
  const moving: Corner[] = [];
  const EDGE = 1e-9;
  piece.corners.forEach((corner, index) => {
    const next = piece.corners[(index + 1) % piece.corners.length] ?? corner;
    const here = side(corner);
    const there = side(next);
    if (here <= EDGE) still.push(corner);
    if (here >= -EDGE) moving.push(corner);
    if ((here > EDGE && there < -EDGE) || (here < -EDGE && there > EDGE)) {
      const t = here / (here - there);
      const mix = (a: number, b: number) => a + (b - a) * t;
      const cut = {
        x: mix(corner.x, next.x),
        y: mix(corner.y, next.y),
        fx: mix(corner.fx, next.fx),
        fy: mix(corner.fy, next.fy),
      };
      still.push(cut);
      moving.push({ ...cut });
    }
  });
  return { still, moving };
}

/** Mirrors a corner over the line through the nose with this direction. */
function mirror(corner: Corner, angle: number): Corner {
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  const x = corner.fx;
  const y = corner.fy - NOSE;
  const along = x * dx + y * dy;
  return { ...corner, fx: 2 * along * dx - x, fy: 2 * along * dy - y + NOSE };
}

function fold(pieces: Piece[], index: 0 | 1 | 2, side: Side, move: (corner: Corner) => Corner): Piece[] {
  return pieces.flatMap((piece) => {
    const { still, moving } = split(piece, side);
    const moved: Piece['folds'] = [...piece.folds];
    moved[index] = true;
    return [
      ...(still.length > 2 ? [{ corners: still, folds: piece.folds }] : []),
      ...(moving.length > 2 ? [{ corners: moving.map(move), folds: moved }] : []),
    ];
  });
}

/** Triangles as x, y, and the three fold flags; the left half is the mirror of the right one. */
export function foldedSheet(): Float32Array {
  let pieces: Piece[] = [];
  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      const x0 = (column / COLUMNS) * HALF_WIDTH;
      const x1 = ((column + 1) / COLUMNS) * HALF_WIDTH;
      const y0 = -HALF_HEIGHT + (row / ROWS) * 2 * HALF_HEIGHT;
      const y1 = -HALF_HEIGHT + ((row + 1) / ROWS) * 2 * HALF_HEIGHT;
      const at = (x: number, y: number): Corner => ({ x, y, fx: x, fy: y });
      pieces.push({ corners: [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], folds: [false, false, false] });
    }
  }
  pieces = fold(
    pieces,
    0,
    (c) => c.fx - (NOSE - c.fy),
    (c) => mirror(c, Math.PI / 4),
  );
  pieces = fold(
    pieces,
    1,
    (c) => c.fx - TAN_22 * (NOSE - c.fy),
    (c) => mirror(c, Math.PI / 8),
  );
  pieces = fold(
    pieces,
    2,
    (c) => c.fx - WING_START - WING_SLOPE * (NOSE - c.fy),
    (c) => c,
  );

  const out: number[] = [];
  for (const { corners, folds } of pieces) {
    const flags = folds.map(Number);
    for (let i = 1; i + 1 < corners.length; i += 1) {
      const [a, b, c] = [corners[0], corners[i], corners[i + 1]];
      if (!a || !b || !c) continue;
      for (const sign of [1, -1]) {
        for (const corner of sign === 1 ? [a, b, c] : [a, c, b]) {
          out.push(corner.x * sign, corner.y, sign, flags[0] ?? 0, flags[1] ?? 0, flags[2] ?? 0);
        }
      }
    }
  }
  return new Float32Array(out);
}
