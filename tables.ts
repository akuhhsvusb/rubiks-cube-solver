// tables.ts — the search's map of the cube: for every coordinate, where each move
// takes it, and two kinds of pruning tables that say how far a coordinate pair is
// from home. All of it is derived at startup by turning the cubie cube of cube.ts —
// nothing is shipped as data, and the build is pure arithmetic, so every run of the
// program builds exactly the same tables.

import { Cubie, MOVES, twistCoord, flipCoord, sliceCoord, cornerPermCoord, udEdgePermCoord, slicePermCoord, comb } from './cube.ts';

export const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_CORN = 40320, N_UDEDGE = 40320, N_UDSLICE = 11880;
// The slice coordinate of the solved cube: its slice edges sit at positions 8..11,
// whose combination ranks C(8,1)+C(9,2)+C(10,3)+C(11,4) = 494. Pruning tables are
// distances from the home state, so their BFS starts at slice 494, not at 0.
export const SLICE_HOME = 494;
export const UDSLICE_HOME = SLICE_HOME * 24;
// The ten moves that keep the cube in the phase-2 subgroup: U and D turns of any
// power, and half turns of the side faces.
export const G1_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];

// ---------- representative cubies for each coordinate ----------

function cubieForTwist(v: number): Cubie {
  const c = new Cubie();
  let sum = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = v % 3; sum += c.co[i]; v = Math.floor(v / 3); }
  c.co[7] = (3 - (sum % 3)) % 3;
  return c;
}
function cubieForFlip(v: number): Cubie {
  const c = new Cubie();
  let sum = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = v % 2; sum += c.eo[i]; v = Math.floor(v / 2); }
  c.eo[11] = (2 - (sum % 2)) % 2;
  return c;
}
// Edge permutation whose slice edges occupy exactly the positions of combination v.
function edgesForSlice(v: number): Int8Array {
  const ep = new Int8Array(12).fill(-1);
  let rest = v;
  let placed = 0;
  // walk positions from the top, choosing which hold slice edges (rank by C(p, j+1))
  const positions: number[] = [];
  let j = 4;
  for (let p = 11; p >= 0 && j > 0; p--) {
    if (rest >= comb(p, j)) { rest -= comb(p, j); positions.push(p); j--; }
  }
  positions.reverse();
  for (const p of positions) { ep[p] = 8 + placed; placed++; }
  let next = 0;
  for (let i = 0; i < 12; i++) if (ep[i] < 0) ep[i] = next++;
  return ep;
}
function cubieForSlice(v: number): Cubie {
  const c = new Cubie();
  c.ep.set(edgesForSlice(v));
  return c;
}
function permDecode(v: number, n: number): number[] {
  const items = Array.from({ length: n }, (_, i) => i);
  const out = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const f = fact(i);
    const idx = Math.floor(v / f);
    v -= idx * f;
    out[n - 1 - i] = items.splice(idx, 1)[0];
  }
  return out;
}
const FACTS = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function fact(n: number): number { return FACTS[n]; }

function cubieForCornerPerm(v: number): Cubie {
  const c = new Cubie();
  c.cp.set(permDecode(v, 8));
  return c;
}
function cubieForUDEdgePerm(v: number): Cubie {
  const c = new Cubie();
  const p = permDecode(v, 8);
  for (let i = 0; i < 8; i++) c.ep[i] = p[i];
  for (let i = 0; i < 4; i++) c.ep[8 + i] = 8 + i;
  return c;
}
// Combined phase-2 slice coordinate: slice * 24 + slice-edge permutation.
export function udSliceCoord(c: Cubie): number { return sliceCoord(c) * 24 + slicePermCoord(c); }
function cubieForUDSlice(v: number): Cubie {
  const c = new Cubie();
  const slice = Math.floor(v / 24), perm = permDecode(v % 24, 4);
  const ep = edgesForSlice(slice);
  let k = 0;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) ep[i] = 8 + perm[k++];
  c.ep.set(ep);
  return c;
}

// ---------- move tables ----------

function buildMoveTable(n: number, make: (v: number) => Cubie, coord: (c: Cubie) => number, moves: number[]): Int32Array {
  const table = new Int32Array(n * moves.length);
  for (let v = 0; v < n; v++) {
    for (let mi = 0; mi < moves.length; mi++) {
      const c = make(v);
      c.multiply(MOVES[moves[mi]]);
      table[v * moves.length + mi] = coord(c);
    }
  }
  return table;
}

const ALL = Array.from({ length: 18 }, (_, i) => i);

export class Tables {
  twistMove = buildMoveTable(N_TWIST, cubieForTwist, twistCoord, ALL);
  flipMove = buildMoveTable(N_FLIP, cubieForFlip, flipCoord, ALL);
  sliceMove = buildMoveTable(N_SLICE, cubieForSlice, sliceCoord, ALL);
  cornerMove = buildMoveTable(N_CORN, cubieForCornerPerm, cornerPermCoord, ALL);
  udEdgeMove = buildMoveTable(N_UDEDGE, cubieForUDEdgePerm, udEdgePermCoord, G1_MOVES);
  cornerMoveG1 = buildMoveTable(N_CORN, cubieForCornerPerm, cornerPermCoord, G1_MOVES);
  sliceMoveG1 = buildMoveTable(N_SLICE, cubieForSlice, sliceCoord, G1_MOVES);
  udSliceMove = buildMoveTable(N_UDSLICE, cubieForUDSlice, udSliceCoord, G1_MOVES);
  // Note: the UD-edge and slice permutations are only coordinates inside the
  // phase-2 subgroup — under arbitrary moves their next value depends on more
  // than their current one — so phase 1 carries only twist, flip, slice and the
  // corner permutation (all true coordinates under every move), and the solver
  // reads the two edge permutations off the cubie when phase 1 lands.

  pruneTwistSlice = this.buildPrune(N_TWIST, this.twistMove, 18);
  pruneFlipSlice = this.buildPrune(N_FLIP, this.flipMove, 18);
  pruneCornerSlice = this.buildPruneG1(N_CORN, this.cornerMoveG1);
  pruneUDEdgeSlice = this.buildPruneG1(N_UDEDGE, this.udEdgeMove);
  pruneUDSlice = this.buildPruneSingle(N_UDSLICE, this.udSliceMove, 10);

  // Phase 1: distance of (coord, slice) pairs, coord moved by coordMove, slice by sliceMove.
  private buildPrune(nCoord: number, coordMove: Int32Array, nMoves: number): Int8Array {
    const size = nCoord * N_SLICE;
    const dist = new Int8Array(size).fill(-1);
    dist[SLICE_HOME] = 0;
    let frontier = [SLICE_HOME];
    let depth = 0;
    while (frontier.length) {
      const next: number[] = [];
      for (const state of frontier) {
        const coord = Math.floor(state / N_SLICE), slice = state % N_SLICE;
        for (let m = 0; m < nMoves; m++) {
          const ns = coordMove[coord * nMoves + m] * N_SLICE + this.sliceMove[slice * 18 + m];
          if (dist[ns] < 0) { dist[ns] = depth + 1; next.push(ns); }
        }
      }
      frontier = next; depth++;
    }
    return dist;
  }

  // Phase 2: distance of (perm, slice) pairs under the ten subgroup moves.
  // One pass over a preallocated ring queue, so the twenty million states cost
  // array writes, not allocations.
  private buildPruneG1(nCoord: number, coordMoveG1: Int32Array): Int8Array {
    const size = nCoord * N_SLICE;
    const dist = new Int8Array(size).fill(-1);
    const queue = new Int32Array(size);
    let head = 0, tail = 0;
    dist[SLICE_HOME] = 0;
    queue[tail++] = SLICE_HOME;
    while (head < tail) {
      const state = queue[head++];
      const depth = dist[state] + 1;
      const coord = Math.floor(state / N_SLICE), slice = state % N_SLICE;
      const cBase = coord * 10, sBase = slice * 10;
      for (let m = 0; m < 10; m++) {
        const ns = coordMoveG1[cBase + m] * N_SLICE + this.sliceMoveG1[sBase + m];
        if (dist[ns] < 0) { dist[ns] = depth; queue[tail++] = ns; }
      }
    }
    return dist;
  }

  private buildPruneSingle(n: number, move: Int32Array, nMoves: number): Int8Array {
    const dist = new Int8Array(n).fill(-1);
    dist[UDSLICE_HOME] = 0;
    let frontier = [UDSLICE_HOME];
    let depth = 0;
    while (frontier.length) {
      const next: number[] = [];
      for (const state of frontier) {
        for (let m = 0; m < nMoves; m++) {
          const ns = move[state * nMoves + m];
          if (dist[ns] < 0) { dist[ns] = depth + 1; next.push(ns); }
        }
      }
      frontier = next; depth++;
    }
    return dist;
  }
}
