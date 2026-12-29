export type GameState = 'title' | 'playing' | 'paused' | 'gameover';

export type BrickKind = 'standard' | 'armored' | 'explosive' | 'carrier' | 'bumper';

export type PowerUpKind = 'multiball' | 'laser' | 'wide' | 'plasma' | 'shield';

export type BossArchetype = 'aegis_prism' | 'twin_vector' | 'hyperion_lattice';

export interface Brick {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: BrickKind;
  hp: number;
  maxHp: number;
  color: string;
  glowColor: string;
  points: number;
  hitFlash: number;
  guaranteedDrop?: PowerUpKind;
}

export interface ShatterFragment {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  angle: number;
  vAngle: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface BallTrailPoint {
  x: number;
  y: number;
}

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  speed: number;
  stuckToPaddle: boolean;
  stuckOffset: number;
  trail: BallTrailPoint[];
  trailIdx: number;
  trailCount: number;
}

export interface Paddle {
  x: number; // left edge
  y: number;
  w: number;
  baseW: number;
  h: number;
  vx: number;
  squashX: number;
  squashY: number;
  hitFlash: number;
  invulnTimer: number;
}

export interface PowerUpDrop {
  id: number;
  kind: PowerUpKind;
  x: number;
  y: number;
  vy: number;
  radius: number;
  pulse: number;
}

export interface LaserBolt {
  id: number;
  x: number;
  y: number;
  vy: number;
  w: number;
  h: number;
}

export interface BossTelegraph {
  id: number;
  kind: 'bolt' | 'beam' | 'spread';
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  angles: number[];
  timer: number;
  duration: number;
}

export interface BossProjectile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  isBeam?: boolean;
  beamWidth?: number;
  life?: number;
}

export interface BossShieldPlate {
  angleOffset: number;
  orbitRadius: number;
  w: number;
  h: number;
  x: number;
  y: number;
}

export interface Boss {
  archetype: BossArchetype;
  name: string;
  subtitle: string;
  stage: number;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  ghostHp: number;
  phase: 1 | 2;
  moveTime: number;
  attackCooldown: number;
  hitFlash: number;
  hitsSinceDrop: number;
  dyingTimer: number;
  shields: BossShieldPlate[];
  telegraphs: BossTelegraph[];
}

export interface FloatingScore {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface ActivePowerUpStatus {
  kind: PowerUpKind;
  label: string;
  remaining: number;
  maxDuration: number;
  charges?: number;
}

export interface BossHudInfo {
  name: string;
  hp: number;
  maxHp: number;
  ghostHp: number;
  phase: 1 | 2;
}

export interface HudSnapshot {
  state: GameState;
  score: number;
  bestScore: number;
  stage: number;
  isBossStage: boolean;
  lives: number;
  maxLives: number;
  combo: number;
  maxCombo: number;
  bricksBroken: number;
  bossesDefeated: number;
  activePowerUps: ActivePowerUpStatus[];
  boss: BossHudInfo | null;
  ballStuck: boolean;
  stageBanner: { title: string; subtitle: string; isBoss: boolean } | null;
  muted: boolean;
  endOutcome: 'defeat' | 'victory' | null;
  runSnapshot: RunSummary | null;
}

export interface RunSummary {
  score: number;
  bestScore: number;
  stageReached: number;
  bricksBroken: number;
  maxCombo: number;
  bossesDefeated: number;
  isNewBest: boolean;
  bossHpRemainingPct: number | null;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  stage: number;
  maxCombo: number;
  createdAt: string;
}

export const ARENA_WIDTH = 900;
export const ARENA_HEIGHT = 680;
export const PADDLE_BASE_WIDTH = 132;
export const PADDLE_WIDE_WIDTH = 192;
export const PADDLE_HEIGHT = 16;
export const PADDLE_Y = ARENA_HEIGHT - 44;
export const BALL_RADIUS = 8;
export const MAX_BALLS = 9;
export const MAX_LIVES = 3;
