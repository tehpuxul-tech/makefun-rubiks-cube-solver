// Rubik's Cube solver — Kociemba two-phase, written from scratch in-session.
// Reads /input/<id>/cube.txt (54-letter Kociemba facelet strings, one scrambled
// 3x3 per instance) and writes /output/<id>/solution.txt per instance.
// Run locally on the practice set:
//   mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
// (Node 22, erasable TypeScript only: plain JS with type annotations.)
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------- cube model (cubie form) ----------
// Faces in Kociemba order. A move is face*3 + power: power 0 quarter turn,
// 1 half turn, 2 counter-quarter turn (half-turn metric: each counts 1).
const FACES = 'URFDLB';

// The six basic quarter-turns as cubie permutations + orientation deltas.
// cp/co: corners URF UFL ULB UBR DFR DLF DBL DRB (0..7).
// ep/eo: edges UR UF UL UB DR DF DL DB FR FL BL BR (0..11).
// new[to] = old[m.cp[to]] with orientation delta m.co[to] (corners),
// new[to] = old[m.ep[to]] with orientation delta m.eo[to] (edges).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

// Facelet indices (Kociemba order: U 0-8, R 9-17, F 18-26, D 27-35, L 36-44, B 45-53).
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Apply one basic quarter-turn (face 0..5) to cubie arrays; returns new arrays.
function applyBasic(cp: number[], co: number[], ep: number[], eo: number[], f: number): [number[], number[], number[], number[]] {
  const m = BASIC[f];
  const ncp = new Array(8);
  const nco = new Array(8);
  const nep = new Array(12);
  const neo = new Array(12);
  for (let to = 0; to < 8; to++) {
    const from = m.cp[to];
    ncp[to] = cp[from];
    nco[to] = (co[from] + m.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = m.ep[to];
    nep[to] = ep[from];
    neo[to] = (eo[from] + m.eo[to]) % 2;
  }
  return [ncp, nco, nep, neo];
}

// Apply move m (0..17) to cubie arrays; returns new arrays.
function applyMove(cp: number[], co: number[], ep: number[], eo: number[], m: number): [number[], number[], number[], number[]] {
  const f = (m / 3) | 0;
  const p = m % 3;
  let c: [number[], number[], number[], number[]] = [cp, co, ep, eo];
  for (let k = 0; k <= p; k++) c = applyBasic(c[0], c[1], c[2], c[3], f);
  return c;
}

// Parse a 54-letter facelet string into cubie form, or null if invalid.
function fromFacelets(s: string): { cp: number[]; co: number[]; ep: number[]; eo: number[] } | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex(
      (cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2,
    );
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

// ---------- coordinates ----------
// twist: corner orientation, base-3 of co[0..6] (co[7] is forced). 0..2186.
// flip: edge orientation, base-2 of eo[0..10] (eo[11] is forced). 0..2047.
// slice: which 4 edge positions hold the UD-slice edges (FR FL BL BR, edges
// 8..11), ranked so the solved position {8,9,10,11} is 0. 0..494.
// cp: corner permutation, Lehmer code. 0..40319.
// ep: permutation of the 8 U/D edges over positions 0..7 (only meaningful
// inside the G1 subgroup). 0..40319.
// sp: permutation of the 4 slice edges over positions 8..11 (inside G1). 0..23.
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

function binom(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

function twistEncode(co: number[]): number {
  let t = 0;
  for (let i = 6; i >= 0; i--) t = t * 3 + co[i];
  return t;
}
function twistDecode(t: number, co: number[]): void {
  let s = 0;
  for (let i = 0; i < 7; i++) {
    co[i] = t % 3;
    s += co[i];
    t = (t / 3) | 0;
  }
  co[7] = (3 - (s % 3)) % 3;
}
function flipEncode(eo: number[]): number {
  let f = 0;
  for (let i = 10; i >= 0; i--) f = f * 2 + eo[i];
  return f;
}
function flipDecode(f: number, eo: number[]): void {
  let s = 0;
  for (let i = 0; i < 11; i++) {
    eo[i] = f % 2;
    s += eo[i];
    f = (f / 2) | 0;
  }
  eo[11] = s % 2;
}
function sliceEncodePos(pos: number[]): number {
  const q = [11 - pos[3], 11 - pos[2], 11 - pos[1], 11 - pos[0]];
  return binom(q[0], 1) + binom(q[1], 2) + binom(q[2], 3) + binom(q[3], 4);
}
function sliceEncode(ep: number[]): number {
  const pos: number[] = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) pos.push(i);
  return sliceEncodePos(pos);
}
function sliceDecode(s: number): number[] {
  const q = [0, 0, 0, 0];
  let rem = s;
  for (let i = 3; i >= 0; i--) {
    let c = i;
    while (binom(c + 1, i + 1) <= rem) c++;
    q[i] = c;
    rem -= binom(c, i + 1);
  }
  return [11 - q[3], 11 - q[2], 11 - q[1], 11 - q[0]];
}
function permEncode(p: number[]): number {
  let code = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    code += c * FACT[n - 1 - i];
  }
  return code;
}
function permDecode(code: number, n: number, out: number[]): void {
  const avail: number[] = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const idx = (code / f) | 0;
    out[i] = avail[idx];
    avail.splice(idx, 1);
    code %= f;
  }
}

// ---------- move transforms and tables ----------
// The 18 moves as cubie transforms (applying a move to the solved cube).
const MOVE_CP: number[][] = [];
const MOVE_CO: number[][] = [];
const MOVE_EP: number[][] = [];
const MOVE_EO: number[][] = [];
for (let m = 0; m < 18; m++) {
  let cp = [0, 1, 2, 3, 4, 5, 6, 7];
  let co = [0, 0, 0, 0, 0, 0, 0, 0];
  let ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  let eo = new Array(12).fill(0);
  const f = (m / 3) | 0;
  const p = m % 3;
  for (let k = 0; k <= p; k++) {
    const r = applyBasic(cp, co, ep, eo, f);
    cp = r[0];
    co = r[1];
    ep = r[2];
    eo = r[3];
  }
  MOVE_CP.push(cp);
  MOVE_CO.push(co);
  MOVE_EP.push(ep);
  MOVE_EO.push(eo);
}

// Phase-2 moves (the G1 subgroup): U U2 U' D D2 D' R2 L2 F2 B2.
const G1 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const G1_FACE = [0, 0, 0, 3, 3, 3, 1, 4, 2, 5];
// Opposite face of each face (U<->D, R<->L, F<->B).
const OPP = [3, 4, 5, 0, 1, 2];

// Move tables: twistMove[2187][18], flipMove[2048][18], sliceMove[495][18],
// cpMove[40320][10], epMove[40320][10], spMove[24][10] (G1 moves only).
let twistMove: Int32Array;
let flipMove: Int32Array;
let sliceMove: Int32Array;
let cpMove: Int32Array;
let epMove: Int32Array;
let spMove: Int32Array;
// Pruning tables (BFS depth from solved): flip 2048, twist 2187, slice 495,
// cp 40320, ep 40320, sp 24.
let flipPrune: Uint8Array;
let twistPrune: Uint8Array;
let slicePrune: Uint8Array;
let cpPrune: Uint8Array;
let epPrune: Uint8Array;
let spPrune: Uint8Array;
// Combined phase-1 pruning tables (much tighter heuristic than the three
// separate tables): flip+slice (2048*495) and twist+slice (2187*495).
let flipSlicePrune: Uint8Array;
let twistSlicePrune: Uint8Array;
// Combined phase-2 pruning tables (same idea): corner perm + slice perm
// (40320*24) and edge perm + slice perm (40320*24). The separate cp/ep
// tables are too weak on their own (a state can read 6/6 while the true
// phase-2 distance is 15).
let cpSlicePrune: Uint8Array;
let epSlicePrune: Uint8Array;

function buildPrune(size: number, moveTable: Int32Array, numMoves: number): Uint8Array {
  const d = new Uint8Array(size).fill(255);
  d[0] = 0;
  const q = new Int32Array(size);
  let head = 0;
  let tail = 0;
  q[tail++] = 0;
  while (head < tail) {
    const s = q[head++];
    const ds = d[s] + 1;
    for (let m = 0; m < numMoves; m++) {
      const ns = moveTable[s * numMoves + m];
      if (d[ns] === 255) {
        d[ns] = ds;
        q[tail++] = ns;
      }
    }
  }
  return d;
}

function buildPruneCombined(sizeA: number, sizeB: number, moveA: Int32Array, moveB: Int32Array): Uint8Array {
  const size = sizeA * sizeB;
  const d = new Uint8Array(size).fill(255);
  d[0] = 0;
  const q = new Int32Array(size);
  let head = 0;
  let tail = 0;
  q[tail++] = 0;
  while (head < tail) {
    const s = q[head++];
    const a = (s / sizeB) | 0;
    const b = s % sizeB;
    const ds = d[s] + 1;
    for (let m = 0; m < 18; m++) {
      const ns = moveA[a * 18 + m] * sizeB + moveB[b * 18 + m];
      if (d[ns] === 255) {
        d[ns] = ds;
        q[tail++] = ns;
      }
    }
  }
  return d;
}

function buildPruneCombined2(sizeA: number, sizeB: number, moveA: Int32Array, moveB: Int32Array, numMoves: number): Uint8Array {
  const size = sizeA * sizeB;
  const d = new Uint8Array(size).fill(255);
  d[0] = 0;
  const q = new Int32Array(size);
  let head = 0;
  let tail = 0;
  q[tail++] = 0;
  while (head < tail) {
    const s = q[head++];
    const a = (s / sizeB) | 0;
    const b = s % sizeB;
    const ds = d[s] + 1;
    for (let m = 0; m < numMoves; m++) {
      const ns = moveA[a * numMoves + m] * sizeB + moveB[b * numMoves + m];
      if (d[ns] === 255) {
        d[ns] = ds;
        q[tail++] = ns;
      }
    }
  }
  return d;
}

function buildTables(): void {
  twistMove = new Int32Array(2187 * 18);
  {
    const co = new Array(8);
    for (let t = 0; t < 2187; t++) {
      twistDecode(t, co);
      for (let m = 0; m < 18; m++) {
        const nco = new Array(8);
        for (let to = 0; to < 8; to++) nco[to] = (co[MOVE_CP[m][to]] + MOVE_CO[m][to]) % 3;
        twistMove[t * 18 + m] = twistEncode(nco);
      }
    }
  }
  flipMove = new Int32Array(2048 * 18);
  {
    const eo = new Array(12);
    for (let f = 0; f < 2048; f++) {
      flipDecode(f, eo);
      for (let m = 0; m < 18; m++) {
        const neo = new Array(12);
        for (let to = 0; to < 12; to++) neo[to] = (eo[MOVE_EP[m][to]] + MOVE_EO[m][to]) % 2;
        flipMove[f * 18 + m] = flipEncode(neo);
      }
    }
  }
  sliceMove = new Int32Array(495 * 18);
  for (let s = 0; s < 495; s++) {
    const pos = sliceDecode(s);
    const set = new Set(pos);
    for (let m = 0; m < 18; m++) {
      const npos: number[] = [];
      for (let to = 0; to < 12; to++) if (set.has(MOVE_EP[m][to])) npos.push(to);
      sliceMove[s * 18 + m] = sliceEncodePos(npos);
    }
  }
  cpMove = new Int32Array(40320 * 10);
  {
    const cp = new Array(8);
    for (let c = 0; c < 40320; c++) {
      permDecode(c, 8, cp);
      for (let g = 0; g < 10; g++) {
        const m = G1[g];
        const ncp = new Array(8);
        for (let to = 0; to < 8; to++) ncp[to] = cp[MOVE_CP[m][to]];
        cpMove[c * 10 + g] = permEncode(ncp);
      }
    }
  }
  epMove = new Int32Array(40320 * 10);
  {
    const ep = new Array(8);
    for (let e = 0; e < 40320; e++) {
      permDecode(e, 8, ep);
      for (let g = 0; g < 10; g++) {
        const m = G1[g];
        const nep = new Array(8);
        for (let to = 0; to < 8; to++) nep[to] = ep[MOVE_EP[m][to]];
        epMove[e * 10 + g] = permEncode(nep);
      }
    }
  }
  spMove = new Int32Array(24 * 10);
  {
    const sp = new Array(4);
    for (let s = 0; s < 24; s++) {
      permDecode(s, 4, sp);
      for (let g = 0; g < 10; g++) {
        const m = G1[g];
        const nsp = new Array(4);
        for (let to = 0; to < 4; to++) nsp[to] = sp[MOVE_EP[m][8 + to] - 8];
        spMove[s * 10 + g] = permEncode(nsp);
      }
    }
  }
  flipPrune = buildPrune(2048, flipMove, 18);
  twistPrune = buildPrune(2187, twistMove, 18);
  slicePrune = buildPrune(495, sliceMove, 18);
  cpPrune = buildPrune(40320, cpMove, 10);
  epPrune = buildPrune(40320, epMove, 10);
  spPrune = buildPrune(24, spMove, 10);
  flipSlicePrune = buildPruneCombined(2048, 495, flipMove, sliceMove);
  twistSlicePrune = buildPruneCombined(2187, 495, twistMove, sliceMove);
  cpSlicePrune = buildPruneCombined2(40320, 24, cpMove, spMove, 10);
  epSlicePrune = buildPruneCombined2(40320, 24, epMove, spMove, 10);
}

// ---------- search ----------
// Node budgets keep the search deterministic (same node counts => same
// output on both grading runs) and inside the 60 s wall budget.
const NODE_BUDGET_P1 = 20000000; // phase-1 enumeration nodes per depth
const NODE_BUDGET_P2 = 300000; // phase-2 search nodes per phase-1 solution
const P1_SOLUTIONS = 3000; // phase-1 solutions collected per depth
const P2_ATTEMPTS = 60; // phase-2 attempts per depth (lowest phase-2 heuristic first)
// Generous total cap while no solution exists yet (guarantee a solution
// for hard cubes); tightens to best-1 once one is found.
const TOTAL_CAP_FIRST = 26;
// Phase-1 depths tried: minimal depth through minimal + 3. Deeper phase-1
// paths reach G1 states with a shorter phase 2, so the best total is
// usually found one or two depths above the minimum.

// Phase 1: enumerate move sequences that bring the cube into the G1 subgroup
// (twist=0, flip=0, slice=0) at exactly maxDepth. Collects up to `limit`
// solutions, within `budget` search nodes. `stopped` means the node budget
// ran out (partial results); `limited` means the solution limit was hit.
function phase1Enum(
  t: number, f: number, s: number, maxDepth: number, limit: number, budget: number,
): { sols: number[][]; nodes: number; stopped: boolean; limited: boolean } {
  const sols: number[][] = [];
  const path = new Int8Array(24);
  let nodes = 0;
  let stopped = false;
  let limited = false;
  const dfs = (tt: number, ff: number, ss: number, d: number, prevFace: number): void => {
    if (stopped || limited) return;
    if (++nodes > budget) {
      stopped = true;
      return;
    }
    const h = Math.max(flipSlicePrune[ff * 495 + ss], twistSlicePrune[tt * 495 + ss]);
    if (d + h > maxDepth) return;
    if (d === maxDepth) {
      if (tt === 0 && ff === 0 && ss === 0) {
        sols.push(Array.from(path.subarray(0, d)));
        if (sols.length >= limit) limited = true;
      }
      return;
    }
    for (let m = 0; m < 18; m++) {
      const face = (m / 3) | 0;
      if (face === prevFace) continue;
      if (prevFace >= 0 && OPP[face] === prevFace && face < prevFace) continue;
      path[d] = m;
      dfs(twistMove[tt * 18 + m], flipMove[ff * 18 + m], sliceMove[ss * 18 + m], d + 1, face);
      if (stopped || limited) return;
    }
  };
  dfs(t, f, s, 0, -1);
  return { sols, nodes, stopped, limited };
}

// Phase 2: IDA* inside G1 (10 moves) to depth <= maxDepth. Returns the
// shortest solution found (iterative deepening), or null.
function phase2Search(
  cp: number, ep: number, sp: number, maxDepth: number, budget: number,
): { sol: number[] | null; nodes: number; stopped: boolean } {
  const h0 = Math.max(cpSlicePrune[cp * 24 + sp], epSlicePrune[ep * 24 + sp], spPrune[sp]);
  const path = new Int8Array(24);
  let nodes = 0;
  let found: number[] | null = null;
  let stopped = false;
  for (let target = h0; target <= maxDepth; target++) {
    const dfs = (c: number, e: number, p: number, d: number, prevFace: number): void => {
      if (found || stopped) return;
      if (++nodes > budget) {
        stopped = true;
        return;
      }
      const h = Math.max(cpSlicePrune[c * 24 + p], epSlicePrune[e * 24 + p], spPrune[p]);
      if (d + h > target) return;
      if (d === target) {
        if (c === 0 && e === 0 && p === 0) found = Array.from(path.subarray(0, d));
        return;
      }
      for (let g = 0; g < 10; g++) {
        const face = G1_FACE[g];
        if (face === prevFace) continue;
        if (prevFace >= 0 && OPP[face] === prevFace && face < prevFace) continue;
        path[d] = g;
        dfs(cpMove[c * 10 + g], epMove[e * 10 + g], spMove[p * 10 + g], d + 1, face);
        if (found || stopped) return;
      }
    };
    dfs(cp, ep, sp, 0, -1);
    if (found || stopped) break;
  }
  return { sol: found, nodes, stopped };
}

// Merge adjacent same-face moves (stack-based); also shortens the
// phase-1/phase-2 junction, e.g. R + R2 -> R'.
function mergeMoves(moves: number[]): number[] {
  const out: number[] = [];
  for (const m of moves) {
    const face = (m / 3) | 0;
    const top = out[out.length - 1];
    if (top !== undefined && ((top / 3) | 0) === face) {
      const q = (((top % 3) + 1 + ((m % 3) + 1)) % 4);
      out.pop();
      if (q !== 0) out.push(face * 3 + (q - 1));
    } else {
      out.push(m);
    }
  }
  return out;
}

function moveName(m: number): string {
  return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
}

// Solve one cube. Returns the move list (0..17), or null if unsolved.
// Strategy: for each phase-1 depth from the minimum through minimum + 3,
// enumerate many phase-1 solutions, rank them by the phase-2 heuristic
// (cheap table lookups), and run phase 2 only on the lowest-heuristic
// ones. The phase-2 heuristic is a strong predictor of the true phase-2
// length, and the lowest-heuristic phase-1 solutions are rare (~0.3%),
// so ranking is what finds the short totals.
function solveCube(facelets: string, wallDeadline: number): number[] | null {
  const cube = fromFacelets(facelets);
  if (!cube) return null;
  const t0 = twistEncode(cube.co);
  const f0 = flipEncode(cube.eo);
  const s0 = sliceEncode(cube.ep);
  const h0 = Math.max(flipSlicePrune[f0 * 495 + s0], twistSlicePrune[t0 * 495 + s0]);
  // Phase-2 start coordinates + heuristic for a phase-1 solution.
  const phase2Start = (p1: number[]): { cp: number; ep: number; sp: number; h: number } => {
    let cp = cube.cp.slice();
    let co = cube.co.slice();
    let ep = cube.ep.slice();
    let eo = cube.eo.slice();
    for (const m of p1) {
      const r = applyMove(cp, co, ep, eo, m);
      cp = r[0];
      co = r[1];
      ep = r[2];
      eo = r[3];
    }
    const cp1 = permEncode(cp);
    const ep1 = permEncode(ep.slice(0, 8));
    const sp1 = permEncode(ep.slice(8).map((v) => v - 8));
    const h = Math.max(cpSlicePrune[cp1 * 24 + sp1], epSlicePrune[ep1 * 24 + sp1], spPrune[sp1]);
    return { cp: cp1, ep: ep1, sp: sp1, h };
  };
  let best: number[] | null = null;
  // Run phase 2 on one phase-1 solution.
  const tryPhase1 = (p1: number[], d1: number, st: { cp: number; ep: number; sp: number }): void => {
    const cap = best ? best.length - 1 : TOTAL_CAP_FIRST;
    const maxD2 = cap - d1;
    if (maxD2 < st.h) return; // heuristic alone rules this depth out
    const r2 = phase2Search(st.cp, st.ep, st.sp, maxD2, NODE_BUDGET_P2);
    if (r2.sol) {
      const total = mergeMoves([...p1, ...r2.sol.map((g) => G1[g])]);
      if (!best || total.length < best.length) best = total;
    }
  };
  // Find the minimal phase-1 depth.
  let d1min = -1;
  for (let d1 = h0; d1 <= 18; d1++) {
    const r = phase1Enum(t0, f0, s0, d1, 1, NODE_BUDGET_P1);
    if (r.sols.length > 0) {
      d1min = d1;
      break;
    }
    if (r.stopped) break;
    if (Date.now() > wallDeadline) break;
  }
  if (d1min < 0) return null;
  // Try depths d1min .. d1min + 3, lowest phase-2 heuristic first.
  for (let d1 = d1min; d1 <= d1min + 3; d1++) {
    const r1 = phase1Enum(t0, f0, s0, d1, P1_SOLUTIONS, NODE_BUDGET_P1);
    const ranked = r1.sols
      .map((p1) => ({ p1, st: phase2Start(p1) }))
      .sort((a, b) => a.st.h - b.st.h);
    const take = Math.min(ranked.length, P2_ATTEMPTS);
    for (let i = 0; i < take; i++) tryPhase1(ranked[i].p1, d1, ranked[i].st);
    if (Date.now() > wallDeadline) break;
  }
  return best;
}

// ---------- driver ----------
function main(): void {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const t0 = Date.now();
  buildTables();
  const tableMs = Date.now() - t0;
  const ids = readdirSync(I).sort();
  const totalMs = 56000; // 60 s wall budget, 4 s margin
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    const elapsed = Date.now() - t0;
    const remaining = totalMs - elapsed;
    const left = ids.length - i;
    const wallMs = Math.max(800, Math.min(5500, remaining / left));
    const sol = solveCube(facelets, Date.now() + wallMs);
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), sol ? sol.map(moveName).join(' ') + '\n' : '\n');
    console.error(`${id}: ${sol ? sol.length + ' moves' : 'UNSOLVED'} (elapsed ${Date.now() - t0}ms)`);
  }
  console.error(`tables ${tableMs}ms, total ${Date.now() - t0}ms`);
}
main();
