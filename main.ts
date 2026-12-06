// main.ts — the Rubik's Cube solver entry: read every scrambled cube under the
// input directory, solve each with the two-phase search of solver.ts over the
// tables of tables.ts, and write its move string to the output directory.
// The search budgets nodes, never time, so two runs answer byte for byte alike.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelet } from './cube.ts';
import { Tables } from './tables.ts';
import { Solver } from './solver.ts';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Nodes of search one cube may spend, first solution and shortening passes
// together. Sized so ten cubes stay far inside the set's wall on one CPU.
const NODE_BUDGET_PER_CUBE = 26_000_000;

const tables = new Tables();
const solver = new Solver(tables);

for (const id of readdirSync(INPUT).sort()) {
  const facelets = readFileSync(join(INPUT, id, 'cube.txt'), 'utf8').trim();
  const solution = solver.solve(fromFacelet(facelets), NODE_BUDGET_PER_CUBE);
  mkdirSync(join(OUTPUT, id), { recursive: true });
  writeFileSync(join(OUTPUT, id, 'solution.txt'), solution + '\n');
}
