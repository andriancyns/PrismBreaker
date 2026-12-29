import {
  ARENA_WIDTH,
  Boss,
  BossArchetype,
  Brick,
  BrickKind,
  PowerUpKind,
} from './types';

export interface StageDefinition {
  stage: number;
  title: string;
  subtitle: string;
  isBoss: boolean;
  bricks: Brick[];
  boss: Boss | null;
}

const NEON_PALETTE = [
  { color: '#22D3EE', glow: '#67E8F9' }, // Electric Cyan
  { color: '#38BDF8', glow: '#7DD3FC' }, // Sky Volt
  { color: '#818CF8', glow: '#A5B4FC' }, // Cobalt Indigo
  { color: '#F59E0B', glow: '#FCD34D' }, // Solar Amber
  { color: '#FB3B6B', glow: '#FDA4AF' }, // Laser Rose
  { color: '#A3E635', glow: '#D9F99D' }, // Acid Lime
];

export function isBossStage(stage: number): boolean {
  return stage >= 5 && stage % 5 === 0;
}

export function getBossArchetypeForStage(stage: number): BossArchetype {
  const bossTier = Math.max(0, Math.floor(stage / 5) - 1) % 3;
  if (bossTier === 0) return 'aegis_prism';
  if (bossTier === 1) return 'twin_vector';
  return 'hyperion_lattice';
}

export function createBossForStage(stage: number): Boss {
  const archetype = getBossArchetypeForStage(stage);
  const cycle = Math.floor((stage - 5) / 15);
  const hpScale = 1 + cycle * 0.45;

  if (archetype === 'aegis_prism') {
    const maxHp = Math.round(32 * hpScale);
    return {
      archetype,
      name: 'AEGIS PRISM',
      subtitle: 'Shielded Lance Sentinel',
      stage,
      x: ARENA_WIDTH * 0.5,
      y: 165,
      w: 148,
      h: 54,
      hp: maxHp,
      maxHp,
      ghostHp: maxHp,
      phase: 1,
      moveTime: 0,
      attackCooldown: 1.9,
      hitFlash: 0,
      hitsSinceDrop: 0,
      dyingTimer: 0,
      shields: [
        { angleOffset: 0, orbitRadius: 112, w: 54, h: 14, x: 0, y: 0 },
        { angleOffset: Math.PI, orbitRadius: 112, w: 54, h: 14, x: 0, y: 0 },
      ],
      telegraphs: [],
    };
  }

  if (archetype === 'twin_vector') {
    const maxHp = Math.round(44 * hpScale);
    return {
      archetype,
      name: 'TWIN VECTOR CORE',
      subtitle: 'Harmonic Beam Matrix',
      stage,
      x: ARENA_WIDTH * 0.5,
      y: 175,
      w: 164,
      h: 58,
      hp: maxHp,
      maxHp,
      ghostHp: maxHp,
      phase: 1,
      moveTime: 0,
      attackCooldown: 1.7,
      hitFlash: 0,
      hitsSinceDrop: 0,
      dyingTimer: 0,
      shields: [
        { angleOffset: 0, orbitRadius: 118, w: 48, h: 14, x: 0, y: 0 },
        { angleOffset: (Math.PI * 2) / 3, orbitRadius: 118, w: 48, h: 14, x: 0, y: 0 },
        { angleOffset: (Math.PI * 4) / 3, orbitRadius: 118, w: 48, h: 14, x: 0, y: 0 },
      ],
      telegraphs: [],
    };
  }

  const maxHp = Math.round(56 * hpScale);
  return {
    archetype: 'hyperion_lattice',
    name: 'HYPERION LATTICE',
    subtitle: 'Tri-Beam Sovereign',
    stage,
    x: ARENA_WIDTH * 0.5,
    y: 168,
    w: 176,
    h: 62,
    hp: maxHp,
    maxHp,
    ghostHp: maxHp,
    phase: 1,
    moveTime: 0,
    attackCooldown: 1.5,
    hitFlash: 0,
    hitsSinceDrop: 0,
    dyingTimer: 0,
    shields: [
      { angleOffset: 0, orbitRadius: 126, w: 56, h: 14, x: 0, y: 0 },
      { angleOffset: Math.PI * 0.5, orbitRadius: 126, w: 56, h: 14, x: 0, y: 0 },
      { angleOffset: Math.PI, orbitRadius: 126, w: 56, h: 14, x: 0, y: 0 },
      { angleOffset: Math.PI * 1.5, orbitRadius: 126, w: 56, h: 14, x: 0, y: 0 },
    ],
    telegraphs: [],
  };
}

function makeBrick(
  id: number,
  x: number,
  y: number,
  w: number,
  h: number,
  kind: BrickKind,
  rowIdx: number,
  stage: number,
  guaranteedDrop?: PowerUpKind
): Brick {
  const palette = NEON_PALETTE[rowIdx % NEON_PALETTE.length];
  if (kind === 'armored') {
    const hp = stage >= 8 ? 3 : 2;
    return {
      id,
      x,
      y,
      w,
      h,
      kind,
      hp,
      maxHp: hp,
      color: '#94A3B8',
      glow: '#E2E8F0',
      glowColor: '#CBD5E1',
      points: 180,
      hitFlash: 0,
    } as Brick;
  }
  if (kind === 'explosive') {
    return {
      id,
      x,
      y,
      w,
      h,
      kind,
      hp: 1,
      maxHp: 1,
      color: '#FB3B6B',
      glowColor: '#FDA4AF',
      points: 220,
      hitFlash: 0,
    };
  }
  if (kind === 'carrier') {
    return {
      id,
      x,
      y,
      w,
      h,
      kind,
      hp: 1,
      maxHp: 1,
      color: '#F59E0B',
      glowColor: '#FDE68A',
      points: 160,
      hitFlash: 0,
      guaranteedDrop,
    };
  }
  if (kind === 'bumper') {
    return {
      id,
      x,
      y,
      w,
      h,
      kind,
      hp: 999,
      maxHp: 999,
      color: '#334155',
      glowColor: '#64748B',
      points: 0,
      hitFlash: 0,
    };
  }

  return {
    id,
    x,
    y,
    w,
    h,
    kind: 'standard',
    hp: 1,
    maxHp: 1,
    color: palette.color,
    glowColor: palette.glow,
    points: 100,
    hitFlash: 0,
  };
}

/**
 * Generates hand-crafted neon geometric formations for stages 1..infinity,
 * placing dedicated boss arenas every 5th stage (5, 10, 15, ...).
 */
export function buildStage(stage: number): StageDefinition {
  const bricks: Brick[] = [];
  let nextId = 1;

  if (isBossStage(stage)) {
    const boss = createBossForStage(stage);
    // Flank support bricks on boss stages (including explosive & carrier power-up cells)
    const flankY = 278;
    const brickW = 66;
    const brickH = 22;
    const leftPositions = [64, 140, 216];
    const rightPositions = [ARENA_WIDTH - 64 - brickW, ARENA_WIDTH - 140 - brickW, ARENA_WIDTH - 216 - brickW];

    leftPositions.forEach((bx, idx) => {
      const kind: BrickKind = idx === 1 ? 'carrier' : idx === 2 ? 'explosive' : 'standard';
      const drop: PowerUpKind | undefined = idx === 1 ? 'multiball' : undefined;
      bricks.push(makeBrick(nextId++, bx, flankY, brickW, brickH, kind, idx, stage, drop));
    });
    rightPositions.forEach((bx, idx) => {
      const kind: BrickKind = idx === 1 ? 'carrier' : idx === 2 ? 'explosive' : 'standard';
      const drop: PowerUpKind | undefined = idx === 1 ? 'laser' : undefined;
      bricks.push(makeBrick(nextId++, bx, flankY, brickW, brickH, kind, idx + 3, stage, drop));
    });

    return {
      stage,
      title: `STAGE ${String(stage).padStart(2, '0')} · BOSS`,
      subtitle: `${boss.name} — ${boss.subtitle}`,
      isBoss: true,
      bricks,
      boss,
    };
  }

  const cols = 11;
  const rows = Math.min(8, 5 + Math.floor((stage - 1) / 3));
  const marginX = 56;
  const gapX = 8;
  const gapY = 8;
  const brickW = (ARENA_WIDTH - marginX * 2 - gapX * (cols - 1)) / cols;
  const brickH = 24;
  const startY = 86;

  // Pick a distinct geometric formation pattern per non-boss stage
  const nonBossIdx = stage - Math.floor(stage / 5) - 1;
  const pattern = nonBossIdx % 6;

  const stageTitles = [
    'PRISM GATE',
    'VOLT CHEVRON',
    'SHARD DIAMOND',
    'REACTOR TWIN',
    'LATTICE FORTRESS',
    'NEON CITADEL',
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const centerDist = Math.abs(c - (cols - 1) / 2);
      let present = true;
      let kind: BrickKind = 'standard';
      let drop: PowerUpKind | undefined;

      if (pattern === 0) {
        // Stage 1: Clean arcade prism terrace with guaranteed Multi-Ball & Laser carriers
        present = !(r === rows - 1 && (c === 0 || c === cols - 1));
        if (r === 1 && c === 3) {
          kind = 'carrier';
          drop = 'multiball';
        } else if (r === 1 && c === 7) {
          kind = 'carrier';
          drop = 'laser';
        } else if (r === 2 && c === 5) {
          kind = 'explosive';
        } else if (r === 0 && (c === 2 || c === 5 || c === 8)) {
          kind = 'armored';
        }
      } else if (pattern === 1) {
        // Chevron wave
        const wave = Math.floor(centerDist * 0.65);
        present = r >= wave && r < rows - Math.max(0, 1 - wave);
        if (r === 2 && (c === 2 || c === 8)) kind = 'explosive';
        else if (r === 1 && c === 5) {
          kind = 'carrier';
          drop = 'multiball';
        } else if (r === 3 && c === 5) {
          kind = 'carrier';
          drop = 'laser';
        } else if (r === wave) kind = 'armored';
      } else if (pattern === 2) {
        // Diamond prism core
        present = centerDist + Math.abs(r - (rows - 1) / 2) <= 5.4;
        if (c === 5 && r === Math.floor(rows / 2)) kind = 'explosive';
        else if ((c === 3 || c === 7) && r === 2) {
          kind = 'carrier';
          drop = c === 3 ? 'laser' : 'multiball';
        } else if (r === 0 || r === rows - 1) kind = 'armored';
      } else if (pattern === 3) {
        // Twin reactor towers with central bumper gate
        present = c !== 5 || r < 2;
        if (r === rows - 1 && (c === 3 || c === 7)) kind = 'bumper';
        else if (r === 2 && (c === 2 || c === 8)) kind = 'explosive';
        else if (r === 1 && c === 2) {
          kind = 'carrier';
          drop = 'multiball';
        } else if (r === 1 && c === 8) {
          kind = 'carrier';
          drop = 'laser';
        } else if (r === 0) kind = 'armored';
      } else if (pattern === 4) {
        // Checkerboard fortress
        present = (r + c) % 2 === 0 || r === 0 || r === rows - 1;
        if (r === 2 && (c === 1 || c === 5 || c === 9)) kind = 'explosive';
        else if (r === 3 && c === 3) {
          kind = 'carrier';
          drop = 'multiball';
        } else if (r === 3 && c === 7) {
          kind = 'carrier';
          drop = 'laser';
        } else if (r === 0 || (r === rows - 1 && (c === 2 || c === 8))) kind = 'armored';
      } else {
        // Citadel arch with armored outer wall
        present = !(r > 2 && centerDist < 1.6);
        if (r === 1 && (c === 3 || c === 7)) kind = 'explosive';
        else if (r === 2 && c === 5) {
          kind = 'carrier';
          drop = 'multiball';
        } else if (r === 4 && (c === 1 || c === 9)) {
          kind = 'carrier';
          drop = 'laser';
        } else if (r === 0 || c === 0 || c === cols - 1) kind = 'armored';
      }

      // Higher stages upgrade some standard bricks to armored
      if (present && kind === 'standard' && stage >= 6 && (r + c * 3 + stage) % 9 === 0) {
        kind = 'armored';
      }

      if (present) {
        const x = marginX + c * (brickW + gapX);
        const y = startY + r * (brickH + gapY);
        bricks.push(makeBrick(nextId++, x, y, brickW, brickH, kind, r, stage, drop));
      }
    }
  }

  return {
    stage,
    title: `STAGE ${String(stage).padStart(2, '0')}`,
    subtitle: stageTitles[pattern],
    isBoss: false,
    bricks,
    boss: null,
  };
}

export function countClearableBricks(bricks: Brick[]): number {
  let count = 0;
  for (const b of bricks) {
    if (b.kind !== 'bumper') count++;
  }
  return count;
}
