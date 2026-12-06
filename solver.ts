// solver.ts — the two-phase search. Phase 1 turns the cube into the subgroup
// where every edge is oriented, every corner is oriented and the four slice
// edges sit in the middle layer; phase 2 finishes the job using only the moves
// that keep it there. Both phases are IDA* walks over the coordinates of
// tables.ts, pruned by its distance tables, and the driver keeps deepening and
// re-splitting the two phases to shorten the total — all against a fixed node
// budget, never the clock, so the same cube always earns the same answer.
//
// Both walks write their path into a shared array instead of building lists,
// which keeps a node cheap. When phase 1 lands in the subgroup, the path is
// replayed on the cubie once to read off the phase-2 edge coordinates (they
// are only coordinates inside the subgroup, so they cannot be carried).

import { Cubie, MOVES, MOVE_NAMES, twistCoord, flipCoord, sliceCoord, cornerPermCoord, udEdgePermCoord } from './cube.ts';
import { Tables, G1_MOVES, N_SLICE, SLICE_HOME, UDSLICE_HOME, udSliceCoord } from './tables.ts';

const OPPOSITE = [3, 4, 5, 0, 1, 2]; // face -> opposite face
const GOOD_ENOUGH = 17; // a solution this short is within a move or two of par

export class Solver {
  private t: Tables;
  private nodes = 0;
  private nodeBudget = 0;
  private callBudget = 0; // per-endpoint cap, set by tryFinish
  private best: number[] = [];
  private bestLen = 99;
  private path = new Int8Array(40);

  constructor(t: Tables) { this.t = t; }

  private h1(twist: number, flip: number, slice: number): number {
    const a = this.t.pruneTwistSlice[twist * N_SLICE + slice];
    const b = this.t.pruneFlipSlice[flip * N_SLICE + slice];
    return a > b ? a : b;
  }

  private h2(corn: number, udEdge: number, udSlice: number): number {
    const slice = (udSlice / 24) | 0;
    const a = this.t.pruneCornerSlice[corn * N_SLICE + slice];
    const b = this.t.pruneUDEdgeSlice[udEdge * N_SLICE + slice];
    const c = this.t.pruneUDSlice[udSlice];
    return a > b ? (a > c ? a : c) : (b > c ? b : c);
  }

  // Phase 2 IDA* at exactly `depth` moves: does a finish exist? The winning
  // sequence is left in this.path2. Returns its length or -1.
  private path2 = new Int8Array(24);
  private phase2(corn: number, udEdge: number, udSlice: number, depth: number): number {
    const t = this.t;
    const dfs = (cn: number, ue: number, us: number, d: number, prevFace: number, at: number): boolean => {
      if (this.nodes > this.callBudget || this.nodes > this.nodeBudget) return false;
      this.nodes++;
      if (d === 0) return cn === 0 && ue === 0 && us === UDSLICE_HOME;
      if (this.h2(cn, ue, us) > d) return false;
      const cB = cn * 10, uB = ue * 10, sB = us * 10;
      for (let mi = 0; mi < 10; mi++) {
        const move = G1_MOVES[mi];
        const face = (move / 3) | 0;
        if (face === prevFace) continue;
        if (OPPOSITE[face] === prevFace && face < prevFace) continue;
        this.path2[at] = move;
        if (dfs(t.cornerMoveG1[cB + mi], t.udEdgeMove[uB + mi], t.udSliceMove[sB + mi], d - 1, face, at + 1)) return true;
        if (this.nodes > this.callBudget || this.nodes > this.nodeBudget) return false;
      }
      return false;
    };
    return dfs(corn, udEdge, udSlice, depth, -1, 0) ? depth : -1;
  }

  // Phase 1 DFS to exactly `target` depth; every subgroup state reached is
  // offered to phase 2 through tryFinish.
  private phase1(start: Cubie, twist: number, flip: number, slice: number, target: number): void {
    const t = this.t;
    const dfs = (tw: number, fl: number, sl: number, d: number, prevFace: number, at: number): void => {
      if (this.nodes > this.nodeBudget) return;
      this.nodes++;
      if (d === 0) {
        if (tw === 0 && fl === 0 && sl === SLICE_HOME) {
          const c = start.clone();
          for (let i = 0; i < at; i++) c.multiply(MOVES[this.path[i]]);
          this.tryFinish(at, cornerPermCoord(c), udEdgePermCoord(c), udSliceCoord(c));
        }
        return;
      }
      if (this.h1(tw, fl, sl) > d) return;
      const twB = tw * 18, flB = fl * 18, slB = sl * 18;
      for (let m = 0; m < 18; m++) {
        const face = (m / 3) | 0;
        if (face === prevFace) continue;
        if (OPPOSITE[face] === prevFace && face < prevFace) continue;
        this.path[at] = m;
        dfs(t.twistMove[twB + m], t.flipMove[flB + m], t.sliceMove[slB + m], d - 1, face, at + 1);
        if (this.nodes > this.nodeBudget) return;
      }
    };
    dfs(twist, flip, slice, target, -1, 0);
  }

  // Given a phase-1 prefix of length `at` ending in the subgroup, look for a
  // phase-2 finish that beats the incumbent solution. The attempt is capped:
  // an endpoint whose finish is long can eat the whole budget in one search,
  // so it is abandoned past the cap and phase 1 offers another instead.
  private tryFinish(at: number, corn: number, udEdge: number, udSlice: number): void {
    const lb2 = this.h2(corn, udEdge, udSlice);
    const limit = Math.min(this.bestLen - at - 1, 20);
    if (lb2 > limit) return;
    this.callBudget = this.nodes + (this.bestLen === 99 ? 120_000 : 400_000);
    for (let d2 = lb2; d2 <= limit; d2++) {
      if (this.phase2(corn, udEdge, udSlice, d2) >= 0) {
        const total: number[] = [];
        for (let i = 0; i < at; i++) total.push(this.path[i]);
        for (let i = 0; i < d2; i++) total.push(this.path2[i]);
        const merged = mergeAdjacent(total);
        if (merged.length < this.bestLen) {
          this.bestLen = merged.length;
          this.best = merged;
        }
        return;
      }
      if (this.nodes > this.callBudget || this.nodes > this.nodeBudget) return;
    }
  }

  // Solve one cube. nodeBudget bounds the whole search, first solution and all
  // shortening passes together; the best solution found within it is returned.
  solve(cube: Cubie, nodeBudget: number): string {
    // The budget is split on purpose: the forward tree gets the first share,
    // and the inverse cube — a different tree that often hides a shorter walk —
    // is guaranteed the rest, instead of whatever the forward pass happened
    // to leave. A solution of GOOD_ENOUGH or fewer is already near the
    // scramble's own length; neither pass burns more nodes on it.
    const forwardShare = Math.floor(nodeBudget * 0.55);
    const forward = this.solveMoves(cube, forwardShare);
    let best = forward;
    if (best.length > GOOD_ENOUGH) {
      const inv = this.solveMoves(cube.inverse(), nodeBudget - forwardShare);
      if (inv.length && (!best.length || inv.length < best.length)) {
        best = inv.slice().reverse().map(invertMove);
      }
    }
    return best.map(m => MOVE_NAMES[m]).join(' ');
  }

  private solveMoves(cube: Cubie, nodeBudget: number): number[] {
    this.nodes = 0;
    this.nodeBudget = nodeBudget;
    this.best = [];
    this.bestLen = 99;
    const twist = twistCoord(cube), flip = flipCoord(cube), slice = sliceCoord(cube);
    const lb1 = this.h1(twist, flip, slice);
    for (let d1 = lb1; d1 <= 12 && d1 < this.bestLen && this.bestLen > GOOD_ENOUGH; d1++) {
      this.phase1(cube, twist, flip, slice, d1);
      if (this.nodes > this.nodeBudget) break;
    }
    return this.best;
  }
}

// Undo a single move: same face, the power that totals four quarter turns.
export function invertMove(m: number): number {
  const face = (m / 3) | 0, power = (m % 3) + 1;
  return face * 3 + (power === 2 ? 1 : power === 1 ? 2 : 0);
}

// Fold neighbours on the same face into one turn (U then U' cancels, U2 then U
// becomes U', and so on). The phase boundary is where these hide.
export function mergeAdjacent(moves: number[]): number[] {
  const out: number[] = [];
  for (const m of moves) {
    const face = (m / 3) | 0, power = (m % 3) + 1;
    const last = out[out.length - 1];
    if (last !== undefined && ((last / 3) | 0) === face) {
      const sum = ((last % 3) + 1 + power) % 4;
      out.pop();
      if (sum !== 0) out.push(face * 3 + sum - 1);
    } else out.push(m);
  }
  return out;
}
