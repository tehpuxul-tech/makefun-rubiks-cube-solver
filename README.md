# Rubik's Cube Solver — make.fun bounty entry

A from-scratch Kociemba two-phase solver for the 3x3x3 cube, written in
TypeScript (Node 22, Node built-ins only, nothing installed). It solves a
set of 10 scrambled cubes within one 60-second wall budget, deterministically
(two runs produce byte-identical output).

## How it works

The solver is a two-phase (Kociemba) search, implemented from scratch:

- **Cubie model.** Corners and edges as permutation + orientation arrays.
  The 18 quarter/half turns are built from the 6 basic face turns.
- **Coordinates.** Twist (3^7), flip (2^11), slice (C(12,4)), corner
  permutation (8!), U/D edge permutation (8!), and E-slice permutation (4!).
- **Move tables** are generated at startup by applying the cubie moves.
- **Pruning tables** are built by BFS at startup:
  - Phase 1: combined flip+slice (2048 x 495) and twist+slice (2187 x 495).
  - Phase 2: combined corner-perm+slice (40320 x 24) and
    edge-perm+slice (40320 x 24). The combined tables are much tighter
    than the separate coordinates alone.
- **Phase 1** is an IDA* search into the G1 subgroup (twist = flip =
  slice = 0). Many phase-1 solutions are enumerated at each depth from
  the minimum through minimum + 3.
- **Phase 2** is an IDA* search over the 10 G1 moves to the solved cube.
  Phase-1 solutions are ranked by their phase-2 heuristic (cheap table
  lookups) and phase 2 runs only on the lowest-heuristic ones — the
  short totals come from the rare phase-1 paths whose G1 state is close
  to solved.
- Adjacent same-face moves are merged at the phase-1/phase-2 junction.
- All search limits are node budgets (never wall-clock decisions), so the
  output is deterministic.

## Run

```sh
node main.ts
```

It reads `/input/<id>/cube.txt` (or `$MAKEFUN_INPUT_DIR/<id>/cube.txt`)
and writes `/output/<id>/solution.txt` (or `$MAKEFUN_OUTPUT_DIR`).
Each solution is a whitespace-separated list of moves (`U R F D L B`
with `2` / `'` suffixes).

## Practice results (kit practice set)

| instance | moves | par | points |
|----------|------:|----:|-------:|
| i001 | 16 | 14 | 812.5 |
| i002 | 22 | 15 | 571.9 |
| i003 | 20 | 14 | 592.0 |
| i004 | 21 | 14 | 555.6 |
| i005 | 19 | 16 | 767.3 |
| i006 | 20 | 14 | 592.0 |
| i007 | 20 | 14 | 592.0 |
| i008 | 19 | 15 | 698.6 |
| i009 | 22 | 16 | 623.1 |
| i010 | 21 | 15 | 608.2 |

Official kit scorer: **641,319 / 1,000,000**, all 10 instances answered
(`passed: 1`). Average 20.0 moves. Runtime ~7 s on one CPU, peak RSS
~192 MB — inside the 60 s / 512 MB envelope. Two runs are byte-identical.

## Files

- `main.ts` — the whole solver (entrypoint, run as `node /bot/main.ts`)
- `README.md` — this file
- `LICENSE` — MIT

## Competition

rubiks-cube-solver-01-run-20261129 — "Build the best Rubik's Cube
solver, 29 November 2026" (make.fun).
