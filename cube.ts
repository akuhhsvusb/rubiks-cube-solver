// cube.ts — the 3x3x3 in cubie form, written for this solver: eight corners and twelve
// edges, each a permutation entry plus an orientation. The six face turns are the
// standard cubie tables of the two-phase method; every coordinate and move table the
// search uses is derived from them here, at startup, by turning the cube itself.
//
// Facelet strings follow the contest's order: U1..U9, R1..R9, F1..F9, D1..D9,
// L1..L9, B1..B9, each face row by row as it faces you, U on top with F toward you.

// Corner indices
export const URF = 0, UFL = 1, ULB = 2, UBR = 3, DFR = 4, DLF = 5, DBL = 6, DRB = 7;
// Edge indices
export const UR = 0, UF = 1, UL = 2, UB = 3, DR = 4, DF = 5, DL = 6, DB = 7, FR = 8, FL = 9, BL = 10, BR = 11;

export class Cubie {
  cp = new Int8Array([0, 1, 2, 3, 4, 5, 6, 7]);
  co = new Int8Array(8);
  ep = new Int8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  eo = new Int8Array(12);

  clone(): Cubie {
    const c = new Cubie();
    c.cp.set(this.cp); c.co.set(this.co); c.ep.set(this.ep); c.eo.set(this.eo);
    return c;
  }

  // this = this * m (apply m after this)
  multiply(m: Cubie): void {
    const cp = new Int8Array(8), co = new Int8Array(8), ep = new Int8Array(12), eo = new Int8Array(12);
    for (let i = 0; i < 8; i++) {
      cp[i] = this.cp[m.cp[i]];
      co[i] = (this.co[m.cp[i]] + m.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      ep[i] = this.ep[m.ep[i]];
      eo[i] = (this.eo[m.ep[i]] + m.eo[i]) % 2;
    }
    this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
  }

  // The inverse cube: solving it and reading the moves backwards, each one
  // undone, solves this one — a second, different search tree for the price of
  // a permutation inversion.
  inverse(): Cubie {
    const c = new Cubie();
    for (let i = 0; i < 8; i++) {
      c.cp[this.cp[i]] = i;
      c.co[this.cp[i]] = (3 - this.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      c.ep[this.ep[i]] = i;
      c.eo[this.ep[i]] = this.eo[i];
    }
    return c;
  }

  isSolved(): boolean {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
}

function baseMove(cp: number[], co: number[], ep: number[], eo: number[]): Cubie {
  const c = new Cubie();
  c.cp.set(cp); c.co.set(co); c.ep.set(ep); c.eo.set(eo);
  return c;
}

// The six quarter turns, in face order U, R, F, D, L, B.
export const BASE_MOVES: Cubie[] = [
  baseMove([UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], [0, 0, 0, 0, 0, 0, 0, 0],
           [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  baseMove([DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], [2, 0, 0, 1, 1, 0, 0, 2],
           [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  baseMove([UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], [1, 2, 0, 0, 2, 1, 0, 0],
           [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0]),
  baseMove([URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], [0, 0, 0, 0, 0, 0, 0, 0],
           [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  baseMove([URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], [0, 1, 2, 0, 0, 2, 1, 0],
           [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  baseMove([URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], [0, 0, 1, 2, 0, 0, 2, 1],
           [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1]),
];

// All 18 moves: index = face * 3 + (power - 1); power 1 = quarter, 2 = half, 3 = inverse quarter.
export const MOVES: Cubie[] = [];
for (let f = 0; f < 6; f++) {
  const once = BASE_MOVES[f];
  const twice = once.clone(); twice.multiply(once);
  const thrice = twice.clone(); thrice.multiply(once);
  MOVES.push(once, twice, thrice);
}
export const MOVE_NAMES = ['U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];

// The facelets of each cubie, in facelet-string positions, primary face first.
const CORNER_FACELET: number[][] = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET: number[][] = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
// The colours each cubie carries, primary colour first (U or D for corners and for
// the eight UD edges; F or B for the four slice edges).
const CORNER_COLORS: string[] = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLORS: string[] = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export function fromFacelet(s: string): Cubie {
  const c = new Cubie();
  for (let i = 0; i < 8; i++) {
    const faces = CORNER_FACELET[i];
    const cols = [s[faces[0]], s[faces[1]], s[faces[2]]];
    // orientation: position of the U/D-coloured facelet within this corner
    let ori = 0;
    while (ori < 3 && cols[ori] !== 'U' && cols[ori] !== 'D') ori++;
    // cubie identity: the corner whose three colours are exactly these
    let id = -1;
    for (let k = 0; k < 8; k++) {
      const cc = CORNER_COLORS[k];
      if (cols.includes(cc[0]) && cols.includes(cc[1]) && cols.includes(cc[2])) { id = k; break; }
    }
    c.cp[i] = id; c.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const faces = EDGE_FACELET[i];
    const cols = [s[faces[0]], s[faces[1]]];
    let id = -1, ori = 0;
    for (let k = 0; k < 12; k++) {
      const cc = EDGE_COLORS[k];
      if (cols[0] === cc[0] && cols[1] === cc[1]) { id = k; ori = 0; break; }
      if (cols[0] === cc[1] && cols[1] === cc[0]) { id = k; ori = 1; break; }
    }
    c.ep[i] = id; c.eo[i] = ori;
  }
  return c;
}

// ---------- coordinates ----------

export function twistCoord(c: Cubie): number {
  let v = 0;
  for (let i = 0; i < 7; i++) v = v * 3 + c.co[i];
  return v;
}
export function flipCoord(c: Cubie): number {
  let v = 0;
  for (let i = 0; i < 11; i++) v = v * 2 + c.eo[i];
  return v;
}
// Which four edge positions hold the slice edges (FR, FL, BL, BR): a combination,
// ranked as the sum of C(p, j+1) over the ascending slice-edge positions p. 0..494.
export function sliceCoord(c: Cubie): number {
  let v = 0, seen = 0;
  for (let i = 0; i < 12; i++) if (c.ep[i] >= FR) { v += comb(i, seen + 1); seen++; }
  return v;
}
const COMB: number[][] = [];
for (let n = 0; n < 13; n++) { COMB.push([]); for (let k = 0; k < 13; k++) COMB[n].push(k === 0 ? 1 : k > n ? 0 : COMB[n - 1][k - 1] + COMB[n - 1][k]); }
export function comb(n: number, k: number): number { return k < 0 ? 0 : COMB[n][k]; }

export function cornerPermCoord(c: Cubie): number {
  let v = 0;
  const used = new Array(8).fill(false);
  for (let i = 0; i < 8; i++) {
    let rank = 0;
    for (let j = 0; j < c.cp[i]; j++) if (!used[j]) rank++;
    used[c.cp[i]] = true;
    v = v * (8 - i) + rank;
  }
  return v;
}
// Permutation of the eight UD edges (their order among UD positions), 0..40319.
export function udEdgePermCoord(c: Cubie): number {
  const seq: number[] = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] < FR) seq.push(c.ep[i]);
  let v = 0;
  const used = new Array(8).fill(false);
  for (let i = 0; i < 8; i++) {
    let rank = 0;
    for (let j = 0; j < seq[i]; j++) if (!used[j]) rank++;
    used[seq[i]] = true;
    v = v * (8 - i) + rank;
  }
  return v;
}
// Permutation of the four slice edges among the slice positions, 0..23.
export function slicePermCoord(c: Cubie): number {
  const seq: number[] = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= FR) seq.push(c.ep[i] - FR);
  let v = 0;
  const used = new Array(4).fill(false);
  for (let i = 0; i < 4; i++) {
    let rank = 0;
    for (let j = 0; j < seq[i]; j++) if (!used[j]) rank++;
    used[seq[i]] = true;
    v = v * (4 - i) + rank;
  }
  return v;
}
