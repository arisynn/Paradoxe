/**
 * Pastel Paradox — Procedural Puzzle Engine v2
 *
 * Features:
 * - 7 D4-symmetric 8-direction movement rules (Normal, Reverse, Rot90R, Rot90L, MirrorX, MirrorY, DiagFlip)
 * - 8 distinct architectural wall archetypes (with random symmetry transforms + 8-way connectivity validation)
 * - Flat-array TypedArray BFS solver (25^k integer state space, precomputed cell transition LUT)
 * - Forward Graph-Mining generator: explores thousands of reachable states per board,
 *   then scores & selects the highest-quality puzzle with guaranteed wall-desync ("Paradox Tension"),
 *   multi-direction diversity (orthogonal + diagonal mix), non-triviality, and exact optimal Par.
 */

export const BOARD_SIZE = 5;
export const CELL_COUNT = BOARD_SIZE * BOARD_SIZE;

export const MOVES_8 = [
  { dx: 0, dy: -1 },  // 0: N
  { dx: 1, dy: -1 },  // 1: NE
  { dx: 1, dy: 0 },   // 2: E
  { dx: 1, dy: 1 },   // 3: SE
  { dx: 0, dy: 1 },   // 4: S
  { dx: -1, dy: 1 },  // 5: SW
  { dx: -1, dy: 0 },  // 6: W
  { dx: -1, dy: -1 }, // 7: NW
];

const DIR_INDEX_MAP = new Map(MOVES_8.map((m, i) => [`${m.dx},${m.dy}`, i]));

export const RULES = {
  normal: {
    name: 'Normal (Lurus)',
    short: 'Lurus',
    calc: (dx, dy) => ({ x: dx, y: dy }),
  },
  reverse: {
    name: 'Reverse (Mundur)',
    short: 'Mundur',
    calc: (dx, dy) => ({ x: -dx, y: -dy }),
  },
  rotateRight: {
    name: 'Belok Kanan 90°',
    short: 'Kanan 90°',
    calc: (dx, dy) => ({ x: -dy, y: dx }),
  },
  rotateLeft: {
    name: 'Belok Kiri 90°',
    short: 'Kiri 90°',
    calc: (dx, dy) => ({ x: dy, y: -dx }),
  },
  mirrorX: {
    name: 'Cermin Kiri↔Kanan',
    short: 'Cermin X',
    calc: (dx, dy) => ({ x: -dx, y: dy }),
  },
  mirrorY: {
    name: 'Cermin Atas↔Bawah',
    short: 'Cermin Y',
    calc: (dx, dy) => ({ x: dx, y: -dy }),
  },
  diagFlip: {
    name: 'Tukar Sumbu (X↔Y)',
    short: 'Tukar X↔Y',
    calc: (dx, dy) => ({ x: dy, y: dx }),
  },
};

// Precompute direction mapping table: ruleDirMap[ruleKey][moveDirIdx] -> mappedMoveDirIdx
const RULE_DIR_MAP = {};
for (const [key, rule] of Object.entries(RULES)) {
  RULE_DIR_MAP[key] = MOVES_8.map((m) => {
    const out = rule.calc(m.dx, m.dy);
    return DIR_INDEX_MAP.get(`${out.x},${out.y}`);
  });
}

// =========================================================================
// 🏛️ WALL ARCHETYPES (8 DISTINCT PUZZLE STRUCTURES)
// =========================================================================
const WALL_ARCHETYPES = [
  {
    id: 'pillars',
    label: 'PILAR KLASIK',
    minLevel: 1,
    build: (rng, density) => {
      const base = [
        { x: 1, y: 1 },
        { x: 3, y: 3 },
      ];
      if (density >= 3) base.push(rng() < 0.5 ? { x: 3, y: 1 } : { x: 1, y: 3 });
      if (density >= 4) base.push({ x: 2, y: 2 });
      if (density >= 5) base.push(rng() < 0.5 ? { x: 0, y: 2 } : { x: 4, y: 2 });
      return base;
    },
  },
  {
    id: 'cross',
    label: 'PALANG TENGAH',
    minLevel: 2,
    build: (rng, density) => {
      const base = [
        { x: 2, y: 2 },
        { x: 2, y: 1 },
        { x: 1, y: 2 },
      ];
      if (density >= 4) base.push({ x: 3, y: 2 });
      if (density >= 5) base.push(rng() < 0.5 ? { x: 2, y: 3 } : { x: 0, y: 4 });
      return base;
    },
  },
  {
    id: 'corridor',
    label: 'LORONG PARALEL',
    minLevel: 2,
    build: (rng, density) => {
      const base = [
        { x: 1, y: 1 },
        { x: 1, y: 2 },
        { x: 3, y: 2 },
        { x: 3, y: 3 },
      ];
      if (density <= 3) base.pop();
      if (density >= 5) base.push(rng() < 0.5 ? { x: 2, y: 0 } : { x: 2, y: 4 });
      return base;
    },
  },
  {
    id: 'vault',
    label: 'BRANKAS SUDUT',
    minLevel: 1,
    build: (rng, density) => {
      const base = [
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 3, y: 3 },
      ];
      if (density >= 4) base.push({ x: 2, y: 3 });
      if (density >= 5) base.push(rng() < 0.5 ? { x: 3, y: 1 } : { x: 0, y: 3 });
      return base;
    },
  },
  {
    id: 'diagonal',
    label: 'SEKAT DIAGONAL',
    minLevel: 2,
    build: (rng, density) => {
      const base = [
        { x: 1, y: 3 },
        { x: 2, y: 2 },
        { x: 3, y: 1 },
      ];
      if (density >= 4) base.push(rng() < 0.5 ? { x: 0, y: 1 } : { x: 4, y: 3 });
      if (density >= 5) base.push(rng() < 0.5 ? { x: 1, y: 0 } : { x: 3, y: 4 });
      return base;
    },
  },
  {
    id: 'courtyard',
    label: 'BENTENG TENGAH',
    minLevel: 3,
    build: (rng, density) => {
      const base = [
        { x: 2, y: 1 },
        { x: 1, y: 2 },
        { x: 3, y: 2 },
        { x: 2, y: 3 },
      ];
      if (density >= 5) base.push(rng() < 0.5 ? { x: 0, y: 0 } : { x: 4, y: 4 });
      return base;
    },
  },
  {
    id: 'slalom',
    label: 'SLALOM ZIG-ZAG',
    minLevel: 3,
    build: (rng, density) => {
      const base = [
        { x: 0, y: 1 },
        { x: 1, y: 1 },
        { x: 3, y: 3 },
        { x: 4, y: 3 },
      ];
      if (density >= 5) base.push({ x: 2, y: 2 });
      if (density <= 3) base.pop();
      return base;
    },
  },
  {
    id: 'island',
    label: 'PULAU PARADOX',
    minLevel: 4,
    build: (rng, density) => {
      const count = Math.max(3, Math.min(6, density));
      const picked = [];
      let guard = 0;
      while (picked.length < count && guard < 80) {
        guard++;
        const x = Math.floor(rng() * BOARD_SIZE);
        const y = Math.floor(rng() * BOARD_SIZE);
        if (!picked.some((w) => w.x === x && w.y === y)) {
          picked.push({ x, y });
        }
      }
      return picked;
    },
  },
];

function transformWalls(walls, rng) {
  const rot = Math.floor(rng() * 4);
  const flipX = rng() < 0.5;
  const seen = new Set();
  const out = [];
  for (const w of walls) {
    let { x, y } = w;
    if (flipX) x = BOARD_SIZE - 1 - x;
    for (let r = 0; r < rot; r++) {
      const nx = BOARD_SIZE - 1 - y;
      const ny = x;
      x = nx;
      y = ny;
    }
    const key = x * BOARD_SIZE + y;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ x, y });
    }
  }
  return out;
}

/**
 * Ensures all non-wall cells form a single 8-way connected component
 * and no open cell is trapped with < 2 valid exits.
 */
function isBoardWellConnected(walls) {
  let wallMask = 0;
  for (const w of walls) wallMask |= 1 << (w.x * BOARD_SIZE + w.y);

  const openCells = [];
  for (let c = 0; c < CELL_COUNT; c++) {
    if (!(wallMask & (1 << c))) openCells.push(c);
  }
  if (openCells.length < 16) return false;

  const visited = new Uint8Array(CELL_COUNT);
  const queue = [openCells[0]];
  visited[openCells[0]] = 1;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const cx = Math.floor(cur / BOARD_SIZE);
    const cy = cur % BOARD_SIZE;
    let exits = 0;
    for (const m of MOVES_8) {
      const nx = cx + m.dx;
      const ny = cy + m.dy;
      if (nx < 0 || nx >= BOARD_SIZE || ny < 0 || ny >= BOARD_SIZE) continue;
      const nc = nx * BOARD_SIZE + ny;
      if (wallMask & (1 << nc)) continue;
      exits++;
      if (!visited[nc]) {
        visited[nc] = 1;
        queue.push(nc);
      }
    }
    if (exits < 2) return false;
  }
  return queue.length === openCells.length;
}

// =========================================================================
// ⚡ ULTRA-FAST FLAT-ARRAY BFS SOLVER & GRAPH MINER
// =========================================================================
function buildTransitionTable(walls) {
  let wallMask = 0;
  for (const w of walls) wallMask |= 1 << (w.x * BOARD_SIZE + w.y);
  // lut[cell * 8 + dir] = nextCell
  // wallHitLut[cell * 8 + dir] = 1 if blocked specifically by an interior gray wall
  const lut = new Uint8Array(CELL_COUNT * 8);
  const wallHitLut = new Uint8Array(CELL_COUNT * 8);
  for (let c = 0; c < CELL_COUNT; c++) {
    const cx = Math.floor(c / BOARD_SIZE);
    const cy = c % BOARD_SIZE;
    for (let d = 0; d < 8; d++) {
      const nx = cx + MOVES_8[d].dx;
      const ny = cy + MOVES_8[d].dy;
      if (nx < 0 || nx >= BOARD_SIZE || ny < 0 || ny >= BOARD_SIZE) {
        lut[c * 8 + d] = c;
      } else {
        const nc = nx * BOARD_SIZE + ny;
        if (wallMask & (1 << nc)) {
          lut[c * 8 + d] = c;
          wallHitLut[c * 8 + d] = 1;
        } else {
          lut[c * 8 + d] = nc;
        }
      }
    }
  }
  return { lut, wallHitLut, wallMask };
}

function encodeCells(cells) {
  let code = 0;
  let mult = 1;
  for (let i = 0; i < cells.length; i++) {
    code += cells[i] * mult;
    mult *= CELL_COUNT;
  }
  return code;
}

function decodeCells(code, count, out) {
  let rem = code;
  for (let i = 0; i < count; i++) {
    out[i] = rem % CELL_COUNT;
    rem = (rem - out[i]) / CELL_COUNT;
  }
}

/**
 * Exact shortest-path BFS solver using TypedArrays.
 * Returns array of `{ dx, dy }` moves or `null` if unsolvable within `maxStates`.
 */
export function solveParadox(initEntities, walls, targets, entityConfig, maxStates = 65000) {
  const k = entityConfig.length;
  const totalSpace = Math.pow(CELL_COUNT, k);
  const { lut } = buildTransitionTable(walls);
  const ruleMaps = entityConfig.map((cfg) => RULE_DIR_MAP[cfg.rule] || RULE_DIR_MAP.normal);

  const startCells = initEntities.map((e) => e.x * BOARD_SIZE + e.y);
  const targetCells = targets.map((t) => t.x * BOARD_SIZE + t.y);
  const startCode = encodeCells(startCells);
  const targetCode = encodeCells(targetCells);

  if (startCode === targetCode) return [];

  const visited = new Uint8Array(totalSpace);
  const limit = Math.min(totalSpace, maxStates);
  const queue = new Int32Array(limit);
  const parentIdx = new Int32Array(limit);
  const parentMove = new Uint8Array(limit);

  visited[startCode] = 1;
  queue[0] = startCode;
  parentIdx[0] = -1;

  let head = 0;
  let tail = 1;
  const curCells = new Uint8Array(k);

  while (head < tail) {
    const stateCode = queue[head];
    decodeCells(stateCode, k, curCells);

    for (let dir = 0; dir < 8; dir++) {
      let nextCode = 0;
      let mult = 1;
      for (let i = 0; i < k; i++) {
        const mappedDir = ruleMaps[i][dir];
        const nc = lut[curCells[i] * 8 + mappedDir];
        nextCode += nc * mult;
        mult *= CELL_COUNT;
      }

      if (nextCode === targetCode) {
        // Reconstruct optimal path
        const path = [MOVES_8[dir]];
        let ptr = head;
        while (parentIdx[ptr] !== -1) {
          path.push(MOVES_8[parentMove[ptr]]);
          ptr = parentIdx[ptr];
        }
        path.reverse();
        return path;
      }

      if (!visited[nextCode] && tail < limit) {
        visited[nextCode] = 1;
        queue[tail] = nextCode;
        parentIdx[tail] = head;
        parentMove[tail] = dir;
        tail++;
      }
    }
    head++;
  }

  return null;
}

// =========================================================================
// 🎯 CAMPAIGN BLUEPRINT & RULE VARIETY SELECTOR
// =========================================================================
let lastArchetypeId = null;
let lastRuleSignature = null;

function pickRandom(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function selectCampaignBlueprint(lvl, rng = Math.random) {
  // 1. Progressive Block Count & Rule Pool
  let entityCount = 3;
  let rulePool = ['normal', 'reverse', 'rotateRight', 'rotateLeft'];
  let minPar = 4;
  let maxPar = 6;
  let minBumps = 1;
  let wallDensity = 3;

  if (lvl === 1) {
    entityCount = 2;
    rulePool = ['normal', 'reverse'];
    minPar = 3;
    maxPar = 3;
    minBumps = 1;
    wallDensity = 2;
  } else if (lvl === 2) {
    entityCount = 2;
    rulePool = ['normal', 'rotateRight'];
    minPar = 4;
    maxPar = 4;
    minBumps = 1;
    wallDensity = 3;
  } else if (lvl <= 5) {
    entityCount = 3;
    rulePool = ['normal', 'reverse', 'rotateRight', 'rotateLeft'];
    minPar = lvl === 3 ? 4 : 5;
    maxPar = lvl === 3 ? 5 : 6;
    minBumps = 1;
    wallDensity = 3 + (lvl >= 5 ? 1 : 0);
  } else if (lvl <= 8) {
    entityCount = 3;
    rulePool = ['normal', 'reverse', 'rotateRight', 'rotateLeft', 'mirrorX', 'mirrorY'];
    minPar = 5;
    maxPar = 7;
    minBumps = 2;
    wallDensity = 4;
  } else if (lvl <= 11) {
    entityCount = 3;
    rulePool = ['normal', 'reverse', 'rotateRight', 'rotateLeft', 'mirrorX', 'mirrorY', 'diagFlip'];
    minPar = 6;
    maxPar = 8;
    minBumps = 2;
    wallDensity = 4 + (lvl % 2);
  } else if (lvl <= 19) {
    const isQuad = lvl % 3 === 0;
    entityCount = isQuad ? 4 : 3;
    rulePool = ['normal', 'reverse', 'rotateRight', 'rotateLeft', 'mirrorX', 'mirrorY', 'diagFlip'];
    minPar = isQuad ? 5 : 6;
    maxPar = isQuad ? 7 : 8;
    minBumps = 2;
    wallDensity = isQuad ? 4 : 4 + (lvl % 2);
  } else {
    const isQuad = lvl % 2 === 0;
    entityCount = isQuad ? 4 : 3;
    rulePool = ['normal', 'reverse', 'rotateRight', 'rotateLeft', 'mirrorX', 'mirrorY', 'diagFlip'];
    minPar = isQuad ? 6 : 7;
    maxPar = isQuad ? 8 : 9;
    minBumps = isQuad ? 2 : 3;
    wallDensity = isQuad ? 4 : 5;
  }

  // 2. Pick a varied distinct rule set (never repeating exact same set twice in a row)
  let chosenRules = [];
  if (lvl <= 2) {
    chosenRules = [...rulePool];
  } else {
    for (let tries = 0; tries < 10; tries++) {
      const poolCopy = shuffleInPlace([...rulePool], rng);
      // Bias toward including newly introduced exotic rules on milestone levels
      if (lvl === 6 && !poolCopy.slice(0, entityCount).includes('mirrorX')) {
        poolCopy[entityCount - 1] = 'mirrorX';
      } else if (lvl === 8 && !poolCopy.slice(0, entityCount).includes('mirrorY')) {
        poolCopy[entityCount - 1] = 'mirrorY';
      } else if (lvl === 9 && !poolCopy.slice(0, entityCount).includes('diagFlip')) {
        poolCopy[entityCount - 1] = 'diagFlip';
      }
      const candidate = poolCopy.slice(0, entityCount);
      const sig = [...candidate].sort().join('|');
      if (sig !== lastRuleSignature || tries === 9) {
        chosenRules = candidate;
        lastRuleSignature = sig;
        break;
      }
    }
  }

  // 3. Pick a varied wall archetype (never repeating the last archetype)
  const eligibleArch = WALL_ARCHETYPES.filter((a) => a.minLevel <= lvl && a.id !== lastArchetypeId);
  const arch = pickRandom(eligibleArch.length ? eligibleArch : WALL_ARCHETYPES, rng);
  lastArchetypeId = arch.id;

  return {
    entityConfig: chosenRules.map((rule) => ({ rule })),
    archetype: arch,
    minPar,
    maxPar,
    minBumps,
    wallDensity,
  };
}

// =========================================================================
// 💎 GRAPH-MINING QUALITY SCORER & PUZZLE GENERATOR
// =========================================================================
function mineBestPuzzleFromBoard(walls, startCells, entityConfig, opts, rng) {
  const k = entityConfig.length;
  const totalSpace = Math.pow(CELL_COUNT, k);
  const { lut, wallHitLut } = buildTransitionTable(walls);
  const ruleMaps = entityConfig.map((cfg) => RULE_DIR_MAP[cfg.rule] || RULE_DIR_MAP.normal);

  const startCode = encodeCells(startCells);
  const maxStates = k >= 4 ? 36000 : totalSpace;
  const visited = new Uint8Array(totalSpace);
  const queue = new Int32Array(maxStates);
  const depth = new Uint8Array(maxStates);
  const parentIdx = new Int32Array(maxStates);
  const parentMove = new Uint8Array(maxStates);
  const bumpAccum = new Uint8Array(maxStates);
  const interiorBumpAccum = new Uint8Array(maxStates);

  visited[startCode] = 1;
  queue[0] = startCode;
  depth[0] = 0;
  parentIdx[0] = -1;
  bumpAccum[0] = 0;
  interiorBumpAccum[0] = 0;

  let head = 0;
  let tail = 1;
  const curCells = new Uint8Array(k);
  const nextCells = new Uint8Array(k);

  const candidates = [];
  const { minPar, maxPar, minBumps } = opts;

  while (head < tail) {
    const d = depth[head];
    if (d >= maxPar) {
      head++;
      continue;
    }

    const stateCode = queue[head];
    decodeCells(stateCode, k, curCells);
    const curBumps = bumpAccum[head];
    const curInteriorBumps = interiorBumpAccum[head];

    for (let dir = 0; dir < 8; dir++) {
      let nextCode = 0;
      let mult = 1;
      let movedCount = 0;
      let blockedCount = 0;
      let hitInteriorWall = 0;

      for (let i = 0; i < k; i++) {
        const mappedDir = ruleMaps[i][dir];
        const lutIdx = curCells[i] * 8 + mappedDir;
        const nc = lut[lutIdx];
        nextCells[i] = nc;
        if (nc !== curCells[i]) movedCount++;
        else {
          blockedCount++;
          if (wallHitLut[lutIdx]) hitInteriorWall = 1;
        }
        nextCode += nc * mult;
        mult *= CELL_COUNT;
      }

      if (visited[nextCode] || tail >= maxStates) continue;

      const nd = d + 1;
      const isBumpDesync = movedCount > 0 && blockedCount > 0 ? 1 : 0;
      const nb = curBumps + isBumpDesync;
      const nib = curInteriorBumps + (isBumpDesync && hitInteriorWall ? 1 : 0);

      visited[nextCode] = 1;
      queue[tail] = nextCode;
      depth[tail] = nd;
      parentIdx[tail] = head;
      parentMove[tail] = dir;
      bumpAccum[tail] = nb;
      interiorBumpAccum[tail] = nib;

      // Filter candidate targets inside desired Par window
      if (nd >= minPar && nd <= maxPar && nb >= minBumps) {
        // Ensure all targets are on distinct cells and no entity starts on its own target
        let valid = true;
        for (let i = 0; i < k; i++) {
          if (nextCells[i] === startCells[i]) {
            valid = false;
            break;
          }
          for (let j = i + 1; j < k; j++) {
            if (nextCells[i] === nextCells[j]) {
              valid = false;
              break;
            }
          }
          if (!valid) break;
        }
        if (valid) {
          candidates.push(tail);
        }
      }

      tail++;
    }
    head++;
  }

  if (candidates.length === 0) return null;

  // Sample up to 60 candidates to evaluate full path diversity & quality cleanly
  const sampleSize = Math.min(60, candidates.length);
  let best = null;
  const decodedTarget = new Uint8Array(k);

  for (let s = 0; s < sampleSize; s++) {
    const idx =
      candidates.length <= sampleSize
        ? candidates[s]
        : candidates[Math.floor(rng() * candidates.length)];

    const par = depth[idx];
    const bumps = bumpAccum[idx];
    const interiorBumps = interiorBumpAccum[idx];

    // Reconstruct move indices to score move variety & anti-spam
    const moveDirs = [];
    let ptr = idx;
    while (parentIdx[ptr] !== -1) {
      moveDirs.push(parentMove[ptr]);
      ptr = parentIdx[ptr];
    }
    moveDirs.reverse();

    const uniqueDirSet = new Set(moveDirs);
    let hasOrtho = false;
    let hasDiag = false;
    let consecutiveRepeats = 0;
    for (let i = 0; i < moveDirs.length; i++) {
      if (moveDirs[i] % 2 === 0) hasOrtho = true;
      else hasDiag = true;
      if (i > 0 && moveDirs[i] === moveDirs[i - 1]) consecutiveRepeats++;
    }

    // Spatial spread of targets & displacement from start
    decodeCells(queue[idx], k, decodedTarget);
    let minTargetPairDist = 99;
    let totalDisplacement = 0;
    for (let i = 0; i < k; i++) {
      const tx = Math.floor(decodedTarget[i] / BOARD_SIZE);
      const ty = decodedTarget[i] % BOARD_SIZE;
      const sx = Math.floor(startCells[i] / BOARD_SIZE);
      const sy = startCells[i] % BOARD_SIZE;
      totalDisplacement += Math.abs(tx - sx) + Math.abs(ty - sy);
      for (let j = i + 1; j < k; j++) {
        const tx2 = Math.floor(decodedTarget[j] / BOARD_SIZE);
        const ty2 = decodedTarget[j] % BOARD_SIZE;
        const dist = Math.abs(tx - tx2) + Math.abs(ty - ty2);
        if (dist < minTargetPairDist) minTargetPairDist = dist;
      }
    }

    // Composite Puzzle Quality Score (sweet-spot interior wall utilization + mixed open moves)
    const idealBumps = Math.max(1, Math.round(par * 0.65));
    const bumpFit = Math.max(0, 12 - Math.abs(bumps - idealBumps) * 3.5);
    let score = 0;
    score += par * 3.0;                                 // Gentle preference for fuller depth
    score += bumpFit;                                   // Sweet-spot desync ratio (not border-hugging spam)
    score += Math.min(interiorBumps, Math.ceil(par * 0.6)) * 11.0; // Strongly reward using gray interior walls!
    score += uniqueDirSet.size * 5.5;                   // Reward diverse swipe directions
    if (hasOrtho && hasDiag) score += 13.0;             // Reward true 8-way Queen's Move play!
    score -= consecutiveRepeats * 8.5;                  // Penalize boring repeated same-direction swipes
    score += Math.min(minTargetPairDist, 4) * 3.5;      // Visually clear target spacing
    score += Math.min(totalDisplacement, k * 6) * 1.2;
    score += rng() * 3.0;                               // Subtle variation within Par window

    if (!best || score > best.score) {
      best = {
        score,
        par,
        bumps,
        interiorBumps,
        uniqueDirs: uniqueDirSet.size,
        hasOrtho,
        hasDiag,
        targets: Array.from(decodedTarget, (c) => ({
          x: Math.floor(c / BOARD_SIZE),
          y: c % BOARD_SIZE,
        })),
        path: moveDirs.map((d) => MOVES_8[d]),
      };
    }
  }

  return best;
}

function pickSpreadStartCells(walls, count, rng) {
  let wallMask = 0;
  for (const w of walls) wallMask |= 1 << (w.x * BOARD_SIZE + w.y);
  const open = [];
  for (let c = 0; c < CELL_COUNT; c++) {
    if (!(wallMask & (1 << c))) open.push(c);
  }
  shuffleInPlace(open, rng);

  // Pick cells with at least Manhattan distance 2 when possible for crisp starting visuals
  const chosen = [open[0]];
  for (let i = 1; i < open.length && chosen.length < count; i++) {
    const c = open[i];
    const cx = Math.floor(c / BOARD_SIZE);
    const cy = c % BOARD_SIZE;
    const farEnough = chosen.every((p) => {
      const px = Math.floor(p / BOARD_SIZE);
      const py = p % BOARD_SIZE;
      return Math.abs(cx - px) + Math.abs(cy - py) >= 2;
    });
    if (farEnough) chosen.push(c);
  }
  // Fallback if tight board
  for (let i = 0; i < open.length && chosen.length < count; i++) {
    if (!chosen.includes(open[i])) chosen.push(open[i]);
  }
  return chosen;
}

/**
 * Generates a high-quality, mathematically verified Paradoxe puzzle.
 * - Campaign mode (`isCustomMode = false`): picks progressive entity count, varied rule combo,
 *   rotating wall archetype, and runs multi-seed graph mining to pick the best puzzle.
 * - Custom Lab mode (`isCustomMode = true`): honors `customEntityConfig` and builds an optimal puzzle.
 */
export function generateParadoxLevel({
  lvl = 1,
  isCustomMode = false,
  customEntityConfig = null,
  rng = Math.random,
} = {}) {
  let entityConfig;
  let archetype;
  let minPar;
  let maxPar;
  let minBumps;
  let wallDensity;

  if (isCustomMode && Array.isArray(customEntityConfig) && customEntityConfig.length >= 2) {
    entityConfig = customEntityConfig.map((e) => ({ rule: e.rule }));
    archetype = pickRandom(WALL_ARCHETYPES, rng);
    const k = entityConfig.length;
    minPar = k >= 4 ? 4 : 5;
    maxPar = k >= 4 ? 7 : 8;
    minBumps = 1;
    wallDensity = k >= 4 ? 4 : 4;
  } else {
    const bp = selectCampaignBlueprint(lvl, rng);
    entityConfig = bp.entityConfig;
    archetype = bp.archetype;
    minPar = bp.minPar;
    maxPar = bp.maxPar;
    minBumps = bp.minBumps;
    wallDensity = bp.wallDensity;
  }

  const k = entityConfig.length;
  const boardTrials = k >= 4 ? 4 : 7;
  let bestOverall = null;

  for (let attempt = 0; attempt < boardTrials; attempt++) {
    // Build a valid connected wall layout from the chosen archetype
    let walls = null;
    for (let wTry = 0; wTry < 12; wTry++) {
      const candidateWalls = transformWalls(archetype.build(rng, wallDensity), rng);
      if (isBoardWellConnected(candidateWalls)) {
        walls = candidateWalls;
        break;
      }
    }
    if (!walls) walls = [{ x: 1, y: 1 }, { x: 3, y: 3 }, { x: 2, y: 2 }];

    const startCells = pickSpreadStartCells(walls, k, rng);
    const mined = mineBestPuzzleFromBoard(
      walls,
      startCells,
      entityConfig,
      { minPar, maxPar, minBumps },
      rng,
    );

    if (mined && (!bestOverall || mined.score > bestOverall.score)) {
      bestOverall = {
        ...mined,
        walls,
        entitiesInit: startCells.map((c) => ({
          x: Math.floor(c / BOARD_SIZE),
          y: c % BOARD_SIZE,
        })),
        entityConfig,
        archetypeId: archetype.id,
        archetypeLabel: archetype.label,
      };
    }
  }

  // Graceful relaxed fallback if a custom config (e.g. duplicate rules) had strict bump constraints
  if (!bestOverall) {
    for (let fallback = 0; fallback < 12 && !bestOverall; fallback++) {
      const walls = transformWalls(WALL_ARCHETYPES[0].build(rng, 3), rng);
      const startCells = pickSpreadStartCells(walls, k, rng);
      const mined = mineBestPuzzleFromBoard(
        walls,
        startCells,
        entityConfig,
        { minPar: 2, maxPar: 8, minBumps: 0 },
        rng,
      );
      if (mined) {
        bestOverall = {
          ...mined,
          walls,
          entitiesInit: startCells.map((c) => ({
            x: Math.floor(c / BOARD_SIZE),
            y: c % BOARD_SIZE,
          })),
          entityConfig,
          archetypeId: archetype.id,
          archetypeLabel: archetype.label,
        };
      }
    }
  }

  return {
    walls: bestOverall.walls,
    targets: bestOverall.targets,
    entitiesInit: bestOverall.entitiesInit,
    parScore: bestOverall.par,
    path: bestOverall.path,
    entityConfig: bestOverall.entityConfig,
    archetypeId: bestOverall.archetypeId,
    archetypeLabel: bestOverall.archetypeLabel,
    quality: {
      score: Math.round(bestOverall.score),
      bumps: bestOverall.bumps,
      interiorBumps: bestOverall.interiorBumps || 0,
      uniqueDirs: bestOverall.uniqueDirs,
      hasOrtho: bestOverall.hasOrtho,
      hasDiag: bestOverall.hasDiag,
    },
  };
}


// =========================================================================
// 🪞 CERMIN SLIDE (DUNIA CERMIN HARDCORE) — DUAL-BOARD ICE-SLIDE ENGINE
// =========================================================================
export const MOVES_4 = [
  { dx: 0, dy: -1 }, // 0: Up
  { dx: 1, dy: 0 },  // 1: Right
  { dx: 0, dy: 1 },  // 2: Down
  { dx: -1, dy: 0 }, // 3: Left
];
const INV_4 = [2, 3, 0, 1];

function buildSlideTable(walls) {
  let wallMask = 0;
  for (const w of walls) wallMask |= 1 << (w.x * BOARD_SIZE + w.y);
  const lut = new Uint8Array(CELL_COUNT * 4);
  const wallStop = new Uint8Array(CELL_COUNT * 4);

  for (let c = 0; c < CELL_COUNT; c++) {
    if (wallMask & (1 << c)) continue;
    for (let d = 0; d < 4; d++) {
      let cx = Math.floor(c / BOARD_SIZE);
      let cy = c % BOARD_SIZE;
      const { dx, dy } = MOVES_4[d];
      let stoppedByInterior = 0;
      while (true) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= BOARD_SIZE || ny < 0 || ny >= BOARD_SIZE) break;
        const nc = nx * BOARD_SIZE + ny;
        if (wallMask & (1 << nc)) {
          stoppedByInterior = 1;
          break;
        }
        cx = nx;
        cy = ny;
      }
      lut[c * 4 + d] = cx * BOARD_SIZE + cy;
      wallStop[c * 4 + d] = stoppedByInterior;
    }
  }
  return { lut, wallStop, wallMask };
}

export function simulateMirrorSlide(pos, dx, dy, walls) {
  let nx = pos.x;
  let ny = pos.y;
  while (true) {
    const tx = nx + dx;
    const ty = ny + dy;
    if (tx < 0 || tx >= BOARD_SIZE || ty < 0 || ty >= BOARD_SIZE) break;
    if (walls.some((w) => w.x === tx && w.y === ty)) break;
    nx = tx;
    ny = ty;
  }
  return { x: nx, y: ny };
}

/**
 * Exact shortest-path BFS solver for Dual-Board Mirror Slide (625 states max).
 */
export function solveMirror(topPos, bottomPos, topWalls, bottomWalls, topTarget, bottomTarget, maxDepth = 30) {
  const topTab = buildSlideTable(topWalls);
  const botTab = buildSlideTable(bottomWalls);

  const sTop = topPos.x * BOARD_SIZE + topPos.y;
  const sBot = bottomPos.x * BOARD_SIZE + bottomPos.y;
  const gTop = topTarget.x * BOARD_SIZE + topTarget.y;
  const gBot = bottomTarget.x * BOARD_SIZE + bottomTarget.y;

  const startCode = sTop + CELL_COUNT * sBot;
  const goalCode = gTop + CELL_COUNT * gBot;
  if (startCode === goalCode) return [];

  const visited = new Uint8Array(CELL_COUNT * CELL_COUNT);
  const queue = new Int16Array(CELL_COUNT * CELL_COUNT);
  const depth = new Uint8Array(CELL_COUNT * CELL_COUNT);
  const parentIdx = new Int16Array(CELL_COUNT * CELL_COUNT);
  const parentMove = new Uint8Array(CELL_COUNT * CELL_COUNT);

  visited[startCode] = 1;
  queue[0] = startCode;
  depth[0] = 0;
  parentIdx[0] = -1;

  let head = 0;
  let tail = 1;

  while (head < tail) {
    const d = depth[head];
    if (d >= maxDepth) {
      head++;
      continue;
    }
    const code = queue[head];
    const ct = code % CELL_COUNT;
    const cb = (code - ct) / CELL_COUNT;

    for (let dir = 0; dir < 4; dir++) {
      const nt = topTab.lut[ct * 4 + dir];
      const nb = botTab.lut[cb * 4 + INV_4[dir]];
      if (nt === ct && nb === cb) continue;

      const nextCode = nt + CELL_COUNT * nb;
      if (nextCode === goalCode) {
        const path = [MOVES_4[dir]];
        let ptr = head;
        while (parentIdx[ptr] !== -1) {
          path.push(MOVES_4[parentMove[ptr]]);
          ptr = parentIdx[ptr];
        }
        path.reverse();
        return path;
      }

      if (!visited[nextCode]) {
        visited[nextCode] = 1;
        queue[tail] = nextCode;
        depth[tail] = d + 1;
        parentIdx[tail] = head;
        parentMove[tail] = dir;
        tail++;
      }
    }
    head++;
  }
  return null;
}

function buildMirrorWalls(rng, count) {
  const walls = [];
  let guard = 0;
  while (walls.length < count && guard < 80) {
    guard++;
    const x = Math.floor(rng() * BOARD_SIZE);
    const y = Math.floor(rng() * BOARD_SIZE);
    if (!walls.some((w) => w.x === x && w.y === y)) {
      walls.push({ x, y });
    }
  }
  return walls;
}

/**
 * Generates a mathematically verified, varied Dual-Board Mirror Slide puzzle.
 */
export function generateMirrorLevel({ lvl = 1, rng = Math.random } = {}) {
  let minPar = 3;
  let maxPar = 4;
  let wallMin = 4;
  let wallMax = 5;

  if (lvl === 1) { minPar = 3; maxPar = 4; wallMin = 4; wallMax = 5; }
  else if (lvl === 2) { minPar = 4; maxPar = 5; wallMin = 4; wallMax = 6; }
  else if (lvl <= 4) { minPar = 5; maxPar = 6; wallMin = 5; wallMax = 6; }
  else if (lvl <= 7) { minPar = 6; maxPar = 8; wallMin = 5; wallMax = 7; }
  else if (lvl <= 12) { minPar = 8; maxPar = 10; wallMin = 5; wallMax = 7; }
  else if (lvl <= 18) { minPar = 9; maxPar = 12; wallMin = 5; wallMax = 7; }
  else { minPar = 11; maxPar = 15; wallMin = 5; wallMax = 7; }

  let best = null;
  const maxTrials = lvl >= 12 ? 90 : 45;

  for (let trial = 0; trial < maxTrials; trial++) {
    const tCount = wallMin + Math.floor(rng() * (wallMax - wallMin + 1));
    const bCount = wallMin + Math.floor(rng() * (wallMax - wallMin + 1));
    const topWalls = buildMirrorWalls(rng, tCount);
    const botWalls = buildMirrorWalls(rng, bCount);

    const topTab = buildSlideTable(topWalls);
    const botTab = buildSlideTable(botWalls);

    const openTop = [];
    const openBot = [];
    for (let c = 0; c < CELL_COUNT; c++) {
      if (!(topTab.wallMask & (1 << c))) openTop.push(c);
      if (!(botTab.wallMask & (1 << c))) openBot.push(c);
    }
    const sTop = openTop[Math.floor(rng() * openTop.length)];
    const sBot = openBot[Math.floor(rng() * openBot.length)];
    const startCode = sTop + CELL_COUNT * sBot;

    const visited = new Uint8Array(CELL_COUNT * CELL_COUNT);
    const queue = new Int16Array(CELL_COUNT * CELL_COUNT);
    const depth = new Uint8Array(CELL_COUNT * CELL_COUNT);
    const parentIdx = new Int16Array(CELL_COUNT * CELL_COUNT);
    const parentMove = new Uint8Array(CELL_COUNT * CELL_COUNT);
    const topMoved = new Uint8Array(CELL_COUNT * CELL_COUNT);
    const botMoved = new Uint8Array(CELL_COUNT * CELL_COUNT);
    const wallStops = new Uint8Array(CELL_COUNT * CELL_COUNT);

    visited[startCode] = 1;
    queue[0] = startCode;
    depth[0] = 0;
    parentIdx[0] = -1;

    let head = 0;
    let tail = 1;

    while (head < tail) {
      const d = depth[head];
      if (d >= maxPar) {
        head++;
        continue;
      }
      const code = queue[head];
      const ct = code % CELL_COUNT;
      const cb = (code - ct) / CELL_COUNT;

      for (let dir = 0; dir < 4; dir++) {
        const inv = INV_4[dir];
        const nt = topTab.lut[ct * 4 + dir];
        const nb = botTab.lut[cb * 4 + inv];
        if (nt === ct && nb === cb) continue;

        const nextCode = nt + CELL_COUNT * nb;
        if (visited[nextCode]) continue;

        const nd = d + 1;
        const tm = topMoved[head] + (nt !== ct ? 1 : 0);
        const bm = botMoved[head] + (nb !== cb ? 1 : 0);
        const ws = wallStops[head] + (nt !== ct && topTab.wallStop[ct * 4 + dir] ? 1 : 0) + (nb !== cb && botTab.wallStop[cb * 4 + inv] ? 1 : 0);

        visited[nextCode] = 1;
        queue[tail] = nextCode;
        depth[tail] = nd;
        parentIdx[tail] = head;
        parentMove[tail] = dir;
        topMoved[tail] = tm;
        botMoved[tail] = bm;
        wallStops[tail] = ws;

        if (nd >= minPar && nd <= maxPar && nt !== sTop && nb !== sBot && tm >= 2 && bm >= 2) {
          // Score candidate
          const dirsUsed = new Set();
          let ptr = tail;
          const moveDirs = [];
          while (parentIdx[ptr] !== -1) {
            const mv = parentMove[ptr];
            dirsUsed.add(mv);
            moveDirs.push(mv);
            ptr = parentIdx[ptr];
          }
          moveDirs.reverse();

          const score =
            nd * 5.0 +
            dirsUsed.size * 8.0 +
            Math.min(ws, nd) * 4.5 +
            Math.min(tm, bm) * 3.0 +
            rng() * 3.0;

          if (!best || score > best.score) {
            best = {
              score,
              minSteps: nd,
              top: {
                start: { x: Math.floor(sTop / BOARD_SIZE), y: sTop % BOARD_SIZE },
                target: { x: Math.floor(nt / BOARD_SIZE), y: nt % BOARD_SIZE },
                walls: topWalls,
              },
              bottom: {
                start: { x: Math.floor(sBot / BOARD_SIZE), y: sBot % BOARD_SIZE },
                target: { x: Math.floor(nb / BOARD_SIZE), y: nb % BOARD_SIZE },
                walls: botWalls,
              },
              path: moveDirs.map((m) => MOVES_4[m]),
              uniqueDirs: dirsUsed.size,
              wallStops: ws,
            };
          }
        }
        tail++;
      }
      head++;
    }

    if (best && trial >= 12 && best.minSteps >= minPar && best.uniqueDirs >= 3) break;
  }

  // Fallback if high-depth target needed extra reach
  if (!best) {
    return generateMirrorLevel({ lvl: Math.max(1, lvl - 2), rng });
  }

  return best;
}
