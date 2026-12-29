import { ArcadeAudio } from './audio';
import { buildStage, countClearableBricks, isBossStage } from './levels';
import {
  baseBallSpeedForStage,
  calculateBrickScore,
  clamp,
  computePaddleBounce,
  enforceMinimumVerticalVelocity,
  getComboMultiplier,
  intersectCircleRect,
  MAX_BALL_SPEED,
  spawnMultiBalls,
} from './physics';
import {
  ActivePowerUpStatus,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BALL_RADIUS,
  Ball,
  Boss,
  BossProjectile,
  Brick,
  FloatingScore,
  GameState,
  HudSnapshot,
  LaserBolt,
  MAX_LIVES,
  PADDLE_BASE_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_WIDE_WIDTH,
  PADDLE_Y,
  Paddle,
  PowerUpDrop,
  PowerUpKind,
  RunSummary,
  ShatterFragment,
} from './types';

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  drag: number;
  shape: 'square' | 'spark';
}

interface ShockwaveRing {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

const PARTICLE_POOL_SIZE = 320;
const SHATTER_POOL_SIZE = 96;
const SHOCKWAVE_POOL_SIZE = 16;

const POWERUP_COLORS: Record<PowerUpKind, { fill: string; glow: string; label: string; glyph: string }> = {
  multiball: { fill: '#F59E0B', glow: '#FDE68A', label: 'MULTI-BALL', glyph: 'M' },
  laser: { fill: '#FB3B6B', glow: '#FDA4AF', label: 'PULSE LASER', glyph: 'L' },
  wide: { fill: '#A3E635', glow: '#D9F99D', label: 'WIDE PADDLE', glyph: 'W' },
  plasma: { fill: '#C084FC', glow: '#E9D5FF', label: 'PLASMA CORE', glyph: 'P' },
  shield: { fill: '#22D3EE', glow: '#A5F3FC', label: 'FLOOR SHIELD', glyph: 'S' },
};

export interface EngineCallbacks {
  onHudChange: (snapshot: HudSnapshot) => void;
}

export class PrismBreakerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private audio: ArcadeAudio;
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastFrameTime = 0;
  private resizeObserver: ResizeObserver | null = null;

  // Viewport transform (full-bleed canvas with centered logical arena)
  private viewW = 1440;
  private viewH = 900;
  private dpr = 1;
  private arenaScale = 1;
  private arenaOffsetX = 0;
  private arenaOffsetY = 0;

  // State machine
  private state: GameState = 'title';
  private stage = 1;
  private score = 0;
  private bestScore = 0;
  private lives = MAX_LIVES;
  private combo = 0;
  private maxCombo = 0;
  private bricksBroken = 0;
  private bossesDefeated = 0;
  private nextEntityId = 1;

  // Timers & Juice
  private elapsed = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private redVignette = 0;
  private stageBanner: { title: string; subtitle: string; isBoss: boolean } | null = null;
  private stageBannerTimer = 0;
  private stageClearDelay = 0;
  private defeatDelay = 0;
  private endOutcome: 'defeat' | 'victory' | null = null;
  private runSnapshot: RunSummary | null = null;

  // Power-up timers
  private laserTimer = 0;
  private laserCooldown = 0;
  private wideTimer = 0;
  private plasmaTimer = 0;
  private shieldCharges = 0;
  private shieldFlash = 0;

  // Entities
  private paddle: Paddle;
  private balls: Ball[] = [];
  private bricks: Brick[] = [];
  private boss: Boss | null = null;
  private bossProjectiles: BossProjectile[] = [];
  private powerUps: PowerUpDrop[] = [];
  private lasers: LaserBolt[] = [];
  private floatingScores: FloatingScore[] = [];

  // Zero-GC Pools
  private particles: PooledParticle[] = [];
  private particleCursor = 0;
  private shatters: (ShatterFragment & { active: boolean })[] = [];
  private shatterCursor = 0;
  private shockwaves: ShockwaveRing[] = [];
  private shockwaveCursor = 0;

  // Input state (separated held vs edge-triggered)
  private keysHeld = new Set<string>();
  private pointerActive = false;
  private pointerArenaX = ARENA_WIDTH * 0.5;
  private pointerDown = false;
  private actionJustPressed = false;
  private actionBufferTimer = 0;

  // HUD throttle
  private lastHudPush = 0;
  private hudDirty = true;
  private modalOpen = false;
  private backdropCanvas: HTMLCanvasElement | null = null;
  private backdropDirty = true;

  // Bound event listeners
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerUp: () => void;
  private boundBlur: () => void;
  private boundVisibility: () => void;

  constructor(canvas: HTMLCanvasElement, initialBestScore: number, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.audio = new ArcadeAudio();
    this.bestScore = initialBestScore;
    this.callbacks = callbacks;

    this.paddle = this.createDefaultPaddle();
    this.initPools();

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundBlur = this.clearHeldInputs.bind(this);
    this.boundVisibility = () => {
      if (document.hidden) this.clearHeldInputs();
    };

    this.setupAttractMode();
  }

  private initPools(): void {
    this.particles = Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 2,
      color: '#22D3EE',
      life: 0,
      maxLife: 0.4,
      drag: 0.96,
      shape: 'square',
    }));

    this.shatters = Array.from({ length: SHATTER_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      w: 10,
      h: 8,
      angle: 0,
      vAngle: 0,
      color: '#22D3EE',
      life: 0,
      maxLife: 0.45,
    }));

    this.shockwaves = Array.from({ length: SHOCKWAVE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      radius: 10,
      maxRadius: 110,
      color: '#FB3B6B',
      life: 0,
      maxLife: 0.35,
    }));
  }

  private createDefaultPaddle(): Paddle {
    return {
      x: (ARENA_WIDTH - PADDLE_BASE_WIDTH) * 0.5,
      y: PADDLE_Y,
      w: PADDLE_BASE_WIDTH,
      baseW: PADDLE_BASE_WIDTH,
      h: PADDLE_HEIGHT,
      vx: 0,
      squashX: 1,
      squashY: 1,
      hitFlash: 0,
      invulnTimer: 0,
    };
  }

  public mount(): void {
    this.syncCanvasSize();
    this.resizeObserver = new ResizeObserver(() => this.syncCanvasSize());
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibility);

    this.canvas.addEventListener('pointermove', this.boundPointerMove);
    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointerup', this.boundPointerUp);

    this.setBodyState(this.state);
    this.pushHud(true);

    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public unmount(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibility);
    this.canvas.removeEventListener('pointermove', this.boundPointerMove);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointerup', this.boundPointerUp);
  }

  public setBestScore(best: number): void {
    if (best > this.bestScore) {
      this.bestScore = best;
      this.hudDirty = true;
    }
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (!open) {
      this.lastFrameTime = performance.now();
    }
  }

  private setBodyState(next: GameState): void {
    this.state = next;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = next;
    }
    this.hudDirty = true;
  }

  public startNewGame(startStage: number = 1): void {
    this.audio.unlock();
    this.clearHeldInputs();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    this.stage = Math.max(1, Math.floor(startStage));
    this.score = 0;
    this.lives = MAX_LIVES;
    this.combo = 0;
    this.maxCombo = 0;
    this.bricksBroken = 0;
    this.bossesDefeated = 0;
    this.endOutcome = null;
    this.runSnapshot = null;
    this.defeatDelay = 0;
    this.stageClearDelay = 0;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.redVignette = 0;

    this.resetPowerUps();
    this.clearPools();
    this.loadStage(this.stage);
    this.setBodyState('playing');
    this.pushHud(true);
  }

  public togglePause(): void {
    if (this.state === 'playing') {
      this.clearHeldInputs();
      this.setBodyState('paused');
      this.pushHud(true);
    } else if (this.state === 'paused') {
      this.clearHeldInputs();
      this.setBodyState('playing');
      this.pushHud(true);
    }
  }

  public returnToTitle(): void {
    this.clearHeldInputs();
    this.setupAttractMode();
    this.setBodyState('title');
    this.pushHud(true);
  }

  public toggleMute(): void {
    this.audio.toggleMute();
    this.hudDirty = true;
    this.pushHud(true);
  }

  public triggerGameOverForTest(): void {
    if (this.state !== 'playing') return;
    this.lives = 0;
    this.finalizeGameOver('defeat');
  }

  private setupAttractMode(): void {
    this.clearPools();
    this.resetPowerUps();
    const def = buildStage(1);
    this.bricks = def.bricks;
    this.boss = null;
    this.bossProjectiles = [];
    this.powerUps = [];
    this.lasers = [];
    this.floatingScores = [];
    this.paddle = this.createDefaultPaddle();

    const speed = 500;
    const angle = -Math.PI * 0.37;
    this.balls = [
      {
        id: this.nextEntityId++,
        x: ARENA_WIDTH * 0.5,
        y: PADDLE_Y - BALL_RADIUS - 18,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: BALL_RADIUS,
        speed,
        stuckToPaddle: false,
        stuckOffset: 0,
        trail: Array.from({ length: 12 }, () => ({ x: ARENA_WIDTH * 0.5, y: PADDLE_Y - 26 })),
        trailIdx: 0,
        trailCount: 0,
      },
    ];
  }

  private resetPowerUps(): void {
    this.laserTimer = 0;
    this.laserCooldown = 0;
    this.wideTimer = 0;
    this.plasmaTimer = 0;
    this.shieldCharges = 0;
    this.shieldFlash = 0;
  }

  private clearPools(): void {
    for (const p of this.particles) p.active = false;
    for (const s of this.shatters) s.active = false;
    for (const w of this.shockwaves) w.active = false;
  }

  private loadStage(stageNum: number): void {
    const def = buildStage(stageNum);
    this.bricks = def.bricks;
    this.boss = def.boss;
    this.bossProjectiles = [];
    this.powerUps = [];
    this.lasers = [];
    this.floatingScores = [];
    this.combo = 0;

    // Keep active shield & brief paddle centering between stages
    const curW = this.wideTimer > 0 ? PADDLE_WIDE_WIDTH : PADDLE_BASE_WIDTH;
    this.paddle = {
      ...this.createDefaultPaddle(),
      w: curW,
      x: (ARENA_WIDTH - curW) * 0.5,
    };

    this.spawnStuckBall();

    this.stageBanner = {
      title: def.title,
      subtitle: def.subtitle,
      isBoss: def.isBoss,
    };
    this.stageBannerTimer = def.isBoss ? 2.6 : 1.75;
    this.hudDirty = true;
  }

  private spawnStuckBall(): void {
    const speed = baseBallSpeedForStage(this.stage);
    const bx = this.paddle.x + this.paddle.w * 0.5;
    const by = this.paddle.y - BALL_RADIUS - 2;
    this.balls = [
      {
        id: this.nextEntityId++,
        x: bx,
        y: by,
        vx: speed * 0.24,
        vy: -speed * 0.97,
        radius: BALL_RADIUS,
        speed,
        stuckToPaddle: true,
        stuckOffset: 0,
        trail: Array.from({ length: 12 }, () => ({ x: bx, y: by })),
        trailIdx: 0,
        trailCount: 0,
      },
    ];
  }

  private syncCanvasSize(): void {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight };
    this.viewW = Math.max(320, rect.width);
    this.viewH = Math.max(320, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.canvas.style.width = `${this.viewW}px`;
    this.canvas.style.height = `${this.viewH}px`;

    // Reserve clean top HUD band so playfield is >= 85% unobstructed
    const isNarrow = this.viewW < 640;
    const topMargin = isNarrow ? 84 : 74;
    const bottomMargin = isNarrow ? 26 : 22;
    const sideMargin = isNarrow ? 10 : 28;

    const availW = Math.max(240, this.viewW - sideMargin * 2);
    const availH = Math.max(240, this.viewH - topMargin - bottomMargin);

    this.arenaScale = Math.min(availW / ARENA_WIDTH, availH / ARENA_HEIGHT);
    const renderedW = ARENA_WIDTH * this.arenaScale;
    const renderedH = ARENA_HEIGHT * this.arenaScale;

    this.arenaOffsetX = Math.round((this.viewW - renderedW) * 0.5);
    this.arenaOffsetY = Math.round(topMargin + (availH - renderedH) * 0.5);
    this.backdropDirty = true;
  }

  private screenToArenaX(clientX: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    return (localX - this.arenaOffsetX) / Math.max(0.001, this.arenaScale);
  }

  private clearHeldInputs(): void {
    this.keysHeld.clear();
    this.pointerDown = false;
    this.actionJustPressed = false;
    this.actionBufferTimer = 0;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    // Do not hijack text inputs (e.g. leaderboard callsign entry)
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }

    const code = e.code;
    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (code === 'KeyM' && !e.repeat) {
      this.toggleMute();
      return;
    }

    if (this.state === 'playing' || this.state === 'paused') {
      if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
        this.togglePause();
        return;
      }
      if (code === 'KeyR' && !e.repeat) {
        this.startNewGame(1);
        return;
      }
    }

    if (!this.keysHeld.has(code)) {
      if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
        this.actionJustPressed = true;
        this.actionBufferTimer = 0.14;
      }
    }
    this.keysHeld.add(code);
    if (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD') {
      this.pointerActive = false;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keysHeld.delete(e.code);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.state !== 'playing') return;
    this.pointerActive = true;
    this.pointerArenaX = this.screenToArenaX(e.clientX);
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.state !== 'playing') return;
    this.audio.unlock();
    this.pointerActive = true;
    this.pointerArenaX = this.screenToArenaX(e.clientX);
    this.pointerDown = true;
    this.actionJustPressed = true;
    this.actionBufferTimer = 0.14;
  }

  private handlePointerUp(): void {
    this.pointerDown = false;
  }

  private loop = (now: number): void => {
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    const frozenByModal = this.modalOpen || this.state === 'paused' || this.state === 'gameover';
    if (!frozenByModal) {
      this.update(dt);
      this.render();
    } else if (this.backdropDirty) {
      this.render();
    }

    if (this.hudDirty || (!frozenByModal && now - this.lastHudPush > 90)) {
      this.pushHud(false, now);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    this.elapsed += dt;

    // Trauma, vignette, and hit flashes always decay in real time
    this.trauma = Math.max(0, this.trauma - dt * 2.05);
    this.redVignette = Math.max(0, this.redVignette - dt * 1.9);
    this.shieldFlash = Math.max(0, this.shieldFlash - dt * 3.5);

    if (this.state === 'title') {
      this.updateAttractMode(dt);
      this.updateVisualFX(dt);
      return;
    }

    if (this.state === 'paused' || this.state === 'gameover') {
      this.updateVisualFX(dt * 0.25);
      return;
    }

    // Banner countdown
    if (this.stageBannerTimer > 0) {
      this.stageBannerTimer = Math.max(0, this.stageBannerTimer - dt);
      if (this.stageBannerTimer === 0) {
        this.stageBanner = null;
        this.hudDirty = true;
      }
    }

    // Defeat brief cinematic beat before showing Game Over modal
    if (this.defeatDelay > 0) {
      this.defeatDelay -= dt;
      this.updateVisualFX(dt);
      if (this.defeatDelay <= 0) {
        this.finalizeGameOver('defeat');
      }
      return;
    }

    // Sim-level hitstop freezes physics briefly while shake/flash still tick
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateVisualFX(dt * 0.45);
      return;
    }

    // Stage clear transition beat
    if (this.stageClearDelay > 0) {
      this.stageClearDelay -= dt;
      this.updateVisualFX(dt);
      if (this.stageClearDelay <= 0) {
        this.stage += 1;
        this.loadStage(this.stage);
      }
      return;
    }

    this.updatePaddle(dt);
    this.updatePowerUpTimers(dt);
    this.handleActions(dt);
    this.updateBalls(dt);
    this.updateLasers(dt);
    this.updatePowerUpDrops(dt);
    this.updateBoss(dt);
    this.updateBossProjectiles(dt);
    this.updateVisualFX(dt);
    this.checkStageClear();

    this.actionJustPressed = false;
  }

  private updateAttractMode(dt: number): void {
    const ball = this.balls[0];
    if (!ball) {
      this.setupAttractMode();
      return;
    }

    // Autonomous smooth demo paddle tracking
    const targetX = clamp(
      ball.x - this.paddle.w * 0.5 + Math.sin(this.elapsed * 2.1) * 24,
      16,
      ARENA_WIDTH - this.paddle.w - 16
    );
    const prevX = this.paddle.x;
    this.paddle.x += (targetX - this.paddle.x) * Math.min(1, dt * 9.5);
    this.paddle.vx = (this.paddle.x - prevX) / Math.max(0.001, dt);
    this.dampPaddleSquash(dt);

    // Move demo ball
    this.recordTrail(ball);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    if (ball.x - ball.radius < 12) {
      ball.x = 12 + ball.radius;
      ball.vx = Math.abs(ball.vx);
    } else if (ball.x + ball.radius > ARENA_WIDTH - 12) {
      ball.x = ARENA_WIDTH - 12 - ball.radius;
      ball.vx = -Math.abs(ball.vx);
    }
    if (ball.y - ball.radius < 12) {
      ball.y = 12 + ball.radius;
      ball.vy = Math.abs(ball.vy);
    }

    // Demo paddle bounce
    if (
      ball.vy > 0 &&
      ball.y + ball.radius >= this.paddle.y &&
      ball.y - ball.radius <= this.paddle.y + this.paddle.h &&
      ball.x + ball.radius >= this.paddle.x &&
      ball.x - ball.radius <= this.paddle.x + this.paddle.w
    ) {
      const res = computePaddleBounce(ball.x, this.paddle, ball.speed, 560);
      ball.vx = res.vx;
      ball.vy = res.vy;
      ball.y = this.paddle.y - ball.radius - 1;
      this.paddle.squashX = 1.1;
      this.paddle.squashY = 0.82;
      this.spawnBurst(ball.x, this.paddle.y, '#22D3EE', 6, 170);
    }

    // Keep demo ball alive forever
    if (ball.y > ARENA_HEIGHT + 20) {
      ball.x = this.paddle.x + this.paddle.w * 0.5;
      ball.y = this.paddle.y - 24;
      ball.vy = -Math.abs(ball.vy);
    }

    // Brick sparks in attract mode
    for (let i = this.bricks.length - 1; i >= 0; i--) {
      const brick = this.bricks[i];
      if (brick.hitFlash > 0) brick.hitFlash = Math.max(0, brick.hitFlash - dt * 6);
      const hit = intersectCircleRect(ball.x, ball.y, ball.radius, brick.x, brick.y, brick.w, brick.h);
      if (hit.hit) {
        if (hit.nx !== 0) {
          ball.x += hit.nx * hit.overlapX;
          ball.vx = Math.abs(ball.vx) * hit.nx;
        } else {
          ball.y += hit.ny * hit.overlapY;
          ball.vy = Math.abs(ball.vy) * hit.ny;
        }
        const fixed = enforceMinimumVerticalVelocity(ball.vx, ball.vy, ball.speed);
        ball.vx = fixed.vx;
        ball.vy = fixed.vy;
        this.spawnBurst(brick.x + brick.w * 0.5, brick.y + brick.h * 0.5, brick.color, 8, 210);
        this.spawnShatter(brick);
        this.bricks.splice(i, 1);
        break;
      }
    }

    if (this.bricks.length < 10) {
      this.bricks = buildStage(1).bricks;
    }
  }

  private updatePaddle(dt: number): void {
    const p = this.paddle;
    const prevX = p.x;

    // Smoothly animate paddle width toward target (Wide power-up)
    const targetW = this.wideTimer > 0 ? PADDLE_WIDE_WIDTH : PADDLE_BASE_WIDTH;
    if (Math.abs(p.w - targetW) > 0.5) {
      const center = p.x + p.w * 0.5;
      p.w += (targetW - p.w) * Math.min(1, dt * 12);
      p.x = clamp(center - p.w * 0.5, 14, ARENA_WIDTH - p.w - 14);
    }

    const leftHeld = this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA');
    const rightHeld = this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD');
    const moveDir = (rightHeld ? 1 : 0) - (leftHeld ? 1 : 0);

    if (moveDir !== 0) {
      this.pointerActive = false;
      const accel = Math.sign(p.vx) !== 0 && Math.sign(p.vx) !== moveDir ? 4800 : 3800;
      p.vx = clamp(p.vx + moveDir * accel * dt, -780, 780);
      p.x = clamp(p.x + p.vx * dt, 14, ARENA_WIDTH - p.w - 14);
      if (p.x <= 14 || p.x >= ARENA_WIDTH - p.w - 14) {
        p.vx = 0;
      }
    } else if (this.pointerActive) {
      const desiredX = clamp(this.pointerArenaX - p.w * 0.5, 14, ARENA_WIDTH - p.w - 14);
      const step = (desiredX - p.x) * Math.min(1, dt * 28);
      p.x = clamp(p.x + step, 14, ARENA_WIDTH - p.w - 14);
      p.vx = clamp((p.x - prevX) / Math.max(0.001, dt), -950, 950);
    } else {
      // Crisp friction stop
      const decel = 4400 * dt;
      if (Math.abs(p.vx) <= decel) {
        p.vx = 0;
      } else {
        p.vx -= Math.sign(p.vx) * decel;
      }
      p.x = clamp(p.x + p.vx * dt, 14, ARENA_WIDTH - p.w - 14);
    }

    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt * 5);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    this.dampPaddleSquash(dt);
  }

  private dampPaddleSquash(dt: number): void {
    const k = Math.min(1, dt * 16);
    this.paddle.squashX += (1 - this.paddle.squashX) * k;
    this.paddle.squashY += (1 - this.paddle.squashY) * k;
  }

  private updatePowerUpTimers(dt: number): void {
    if (this.laserTimer > 0) {
      this.laserTimer = Math.max(0, this.laserTimer - dt);
    }
    if (this.laserCooldown > 0) {
      this.laserCooldown = Math.max(0, this.laserCooldown - dt);
    }
    if (this.wideTimer > 0) {
      this.wideTimer = Math.max(0, this.wideTimer - dt);
    }
    if (this.plasmaTimer > 0) {
      this.plasmaTimer = Math.max(0, this.plasmaTimer - dt);
    }
  }

  private handleActions(dt: number): void {
    if (this.actionBufferTimer > 0) {
      this.actionBufferTimer = Math.max(0, this.actionBufferTimer - dt);
    }

    const hasStuckBall = this.balls.some((b) => b.stuckToPaddle);
    if (hasStuckBall && (this.actionJustPressed || this.actionBufferTimer > 0)) {
      this.launchStuckBalls();
      this.actionBufferTimer = 0;
      return;
    }

    const fireHeld =
      this.keysHeld.has('Space') ||
      this.keysHeld.has('ArrowUp') ||
      this.keysHeld.has('KeyW') ||
      this.pointerDown;

    if (this.laserTimer > 0 && this.laserCooldown <= 0 && (this.actionJustPressed || fireHeld)) {
      this.fireLasers();
      this.actionBufferTimer = 0;
    }
  }

  private launchStuckBalls(): void {
    const p = this.paddle;
    for (const ball of this.balls) {
      if (!ball.stuckToPaddle) continue;
      ball.stuckToPaddle = false;
      const aimBias = clamp(p.vx / 900, -0.35, 0.35);
      const launchAngle = -Math.PI * 0.5 + aimBias + (Math.random() - 0.5) * 0.14;
      const speed = baseBallSpeedForStage(this.stage);
      ball.speed = speed;
      ball.vx = Math.cos(launchAngle) * speed;
      ball.vy = Math.sin(launchAngle) * speed;
      this.spawnBurst(ball.x, ball.y, '#22D3EE', 10, 200);
    }
    p.squashX = 1.14;
    p.squashY = 0.78;
    if (this.stageBannerTimer > 0.25) {
      this.stageBannerTimer = 0.25;
    }
    this.audio.playPaddleHit(0.2);
    this.hudDirty = true;
  }

  private fireLasers(): void {
    const p = this.paddle;
    const leftX = p.x + 12;
    const rightX = p.x + p.w - 12;
    const y = p.y - 10;

    this.lasers.push(
      { id: this.nextEntityId++, x: leftX, y, vy: -960, w: 4, h: 18 },
      { id: this.nextEntityId++, x: rightX, y, vy: -960, w: 4, h: 18 }
    );
    this.laserCooldown = 0.21;
    p.squashX = 1.04;
    p.squashY = 0.9;
    this.spawnBurst(leftX, y, '#FB3B6B', 3, 120);
    this.spawnBurst(rightX, y, '#FB3B6B', 3, 120);
    this.audio.playLaser();
  }

  private updateBalls(dt: number): void {
    const p = this.paddle;
    const subSteps = 2;
    const subDt = dt / subSteps;

    for (let bi = this.balls.length - 1; bi >= 0; bi--) {
      const ball = this.balls[bi];
      if (ball.stuckToPaddle) {
        ball.x = clamp(
          p.x + p.w * 0.5 + ball.stuckOffset,
          14 + ball.radius,
          ARENA_WIDTH - 14 - ball.radius
        );
        ball.y = p.y - ball.radius - 2;
        continue;
      }

      this.recordTrail(ball);

      let lost = false;
      for (let step = 0; step < subSteps; step++) {
        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        // Arena walls
        if (ball.x - ball.radius < 12) {
          ball.x = 12 + ball.radius;
          ball.vx = Math.abs(ball.vx);
          this.spawnBurst(12, ball.y, '#38BDF8', 4, 140);
          this.audio.playWallHit();
        } else if (ball.x + ball.radius > ARENA_WIDTH - 12) {
          ball.x = ARENA_WIDTH - 12 - ball.radius;
          ball.vx = -Math.abs(ball.vx);
          this.spawnBurst(ARENA_WIDTH - 12, ball.y, '#38BDF8', 4, 140);
          this.audio.playWallHit();
        }

        if (ball.y - ball.radius < 12) {
          ball.y = 12 + ball.radius;
          ball.vy = Math.abs(ball.vy);
          this.spawnBurst(ball.x, 12, '#38BDF8', 4, 140);
          this.audio.playWallHit();
        }

        // Paddle collision
        if (
          ball.vy > 0 &&
          ball.y + ball.radius >= p.y &&
          ball.y - ball.radius <= p.y + p.h + 4 &&
          ball.x + ball.radius >= p.x - 2 &&
          ball.x - ball.radius <= p.x + p.w + 2
        ) {
          const bounce = computePaddleBounce(ball.x, p, ball.speed, MAX_BALL_SPEED);
          ball.vx = bounce.vx;
          ball.vy = bounce.vy;
          ball.speed = bounce.speed;
          ball.y = p.y - ball.radius - 0.5;
          p.squashX = 1.13;
          p.squashY = 0.78;
          p.hitFlash = 0.7;
          this.combo = 0; // Reset rally combo on paddle return? Wait: arcade fun feels better keeping combo or resetting on paddle! Actually classic brick-breaker resets combo on paddle catch so massive aerial multi-hit chains feel rewarding!
          this.spawnBurst(ball.x, p.y, '#22D3EE', 7, 190);
          this.addTrauma(0.08);
          this.audio.playPaddleHit(bounce.hitNorm);
          this.hudDirty = true;
        }

        // Shield floor bounce
        if (ball.y + ball.radius >= ARENA_HEIGHT - 12 && this.shieldCharges > 0 && ball.vy > 0) {
          ball.y = ARENA_HEIGHT - 12 - ball.radius;
          ball.vy = -Math.abs(ball.vy);
          const fixed = enforceMinimumVerticalVelocity(ball.vx, ball.vy, ball.speed);
          ball.vx = fixed.vx;
          ball.vy = fixed.vy;
          this.shieldCharges -= 1;
          this.shieldFlash = 1;
          this.addTrauma(0.24);
          this.spawnBurst(ball.x, ARENA_HEIGHT - 12, '#22D3EE', 16, 260);
          this.audio.playShieldBounce();
          this.hudDirty = true;
        }

        // Bottom drain
        if (ball.y - ball.radius > ARENA_HEIGHT + 12) {
          lost = true;
          break;
        }

        // Brick collisions
        this.collideBallWithBricks(ball);

        // Boss & Boss shield collisions
        if (this.boss && this.boss.dyingTimer <= 0) {
          this.collideBallWithBoss(ball, this.boss);
        }
      }

      if (lost) {
        this.balls.splice(bi, 1);
      }
    }

    // Check if all balls lost
    if (this.balls.length === 0 && this.stageClearDelay <= 0) {
      this.loseLife();
    }
  }

  private collideBallWithBricks(ball: Ball): void {
    const isPlasma = this.plasmaTimer > 0;
    for (let i = this.bricks.length - 1; i >= 0; i--) {
      const brick = this.bricks[i];
      const hit = intersectCircleRect(ball.x, ball.y, ball.radius, brick.x, brick.y, brick.w, brick.h);
      if (!hit.hit) continue;

      const shouldPierce = isPlasma && brick.kind !== 'bumper' && brick.hp <= 1;
      if (!shouldPierce) {
        if (hit.nx !== 0) {
          ball.x += hit.nx * hit.overlapX;
          ball.vx = Math.abs(ball.vx) * hit.nx;
        } else {
          ball.y += hit.ny * hit.overlapY;
          ball.vy = Math.abs(ball.vy) * hit.ny;
        }
        const fixed = enforceMinimumVerticalVelocity(ball.vx, ball.vy, ball.speed);
        ball.vx = fixed.vx;
        ball.vy = fixed.vy;
      }

      this.damageBrick(i, isPlasma ? 2 : 1, ball.x, ball.y);
      if (!shouldPierce) break;
    }
  }

  private damageBrick(index: number, damage: number, impactX: number, impactY: number): void {
    const brick = this.bricks[index];
    if (!brick) return;

    if (brick.kind === 'bumper') {
      brick.hitFlash = 1;
      this.spawnBurst(impactX, impactY, '#94A3B8', 6, 170);
      this.addTrauma(0.08);
      this.audio.playBrickHit(1, true);
      return;
    }

    brick.hp -= damage;
    brick.hitFlash = 1;

    if (brick.hp > 0) {
      this.spawnBurst(impactX, impactY, '#E2E8F0', 7, 190);
      this.addTrauma(0.11);
      this.audio.playBrickHit(Math.max(1, this.combo), true);
      return;
    }

    // Brick destroyed!
    this.bricks.splice(index, 1);
    this.bricksBroken += 1;
    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const gained = calculateBrickScore(brick.points, this.combo);
    this.addScore(gained);

    const cx = brick.x + brick.w * 0.5;
    const cy = brick.y + brick.h * 0.5;

    this.spawnBurst(cx, cy, brick.color, 12, 240);
    this.spawnShatter(brick);
    this.spawnFloatingText(
      cx,
      cy,
      this.combo >= 4 ? `+${gained} ×${getComboMultiplier(this.combo)}` : `+${gained}`,
      brick.glowColor,
      this.combo >= 8 ? 1.15 : 1
    );

    if (brick.kind === 'explosive') {
      this.triggerBrickExplosion(cx, cy);
    } else {
      this.addTrauma(0.14);
      this.audio.playBrickHit(this.combo, false);
    }

    // Power-up drop chance
    if (brick.kind === 'carrier') {
      this.spawnPowerUp(cx, cy, brick.guaranteedDrop ?? this.rollPowerUpKind(true));
    } else if (Math.random() < 0.17) {
      this.spawnPowerUp(cx, cy, this.rollPowerUpKind(false));
    }

    this.hudDirty = true;
  }

  private triggerBrickExplosion(cx: number, cy: number): void {
    const blastRadius = 118;
    this.spawnShockwave(cx, cy, blastRadius, '#FB3B6B');
    this.spawnBurst(cx, cy, '#FB3B6B', 22, 340);
    this.spawnBurst(cx, cy, '#F59E0B', 14, 280);
    this.addTrauma(0.46);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
    this.audio.playExplosion();

    // Chain-damage neighboring bricks
    for (let i = this.bricks.length - 1; i >= 0; i--) {
      const nb = this.bricks[i];
      if (nb.kind === 'bumper') continue;
      const ncx = nb.x + nb.w * 0.5;
      const ncy = nb.y + nb.h * 0.5;
      if (Math.hypot(ncx - cx, ncy - cy) <= blastRadius) {
        this.damageBrick(i, 2, ncx, ncy);
      }
    }

    // Also blast boss if within range!
    if (this.boss && this.boss.dyingTimer <= 0) {
      if (Math.hypot(this.boss.x - cx, this.boss.y - cy) <= blastRadius + 75) {
        this.damageBoss(4, cx, cy);
      }
    }
  }

  private rollPowerUpKind(favorOffensive: boolean): PowerUpKind {
    const r = Math.random();
    if (favorOffensive) {
      if (r < 0.45) return 'multiball';
      if (r < 0.85) return 'laser';
      return 'plasma';
    }
    if (r < 0.30) return 'multiball';
    if (r < 0.58) return 'laser';
    if (r < 0.74) return 'wide';
    if (r < 0.88) return 'plasma';
    return 'shield';
  }

  private spawnPowerUp(x: number, y: number, kind: PowerUpKind): void {
    this.powerUps.push({
      id: this.nextEntityId++,
      kind,
      x: clamp(x, 34, ARENA_WIDTH - 34),
      y,
      vy: 175,
      radius: 15,
      pulse: 0,
    });
  }

  private updatePowerUpDrops(dt: number): void {
    const p = this.paddle;
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const drop = this.powerUps[i];
      drop.y += drop.vy * dt;
      drop.pulse += dt * 6;

      if (drop.y - drop.radius > ARENA_HEIGHT + 16) {
        this.powerUps.splice(i, 1);
        continue;
      }

      // Catch check
      if (
        drop.x + drop.radius >= p.x &&
        drop.x - drop.radius <= p.x + p.w &&
        drop.y + drop.radius >= p.y &&
        drop.y - drop.radius <= p.y + p.h
      ) {
        this.applyPowerUp(drop);
        this.powerUps.splice(i, 1);
      }
    }
  }

  private applyPowerUp(drop: PowerUpDrop): void {
    const meta = POWERUP_COLORS[drop.kind];
    this.addScore(150);
    this.spawnBurst(drop.x, this.paddle.y, meta.fill, 16, 250);
    this.spawnFloatingText(drop.x, this.paddle.y - 16, meta.label, meta.glow, 1.05);
    this.paddle.squashX = 1.16;
    this.paddle.squashY = 0.76;
    this.addTrauma(0.16);
    this.audio.playPowerUp(drop.kind);

    switch (drop.kind) {
      case 'multiball': {
        if (this.balls.some((b) => b.stuckToPaddle)) {
          this.launchStuckBalls();
        }
        const extra = spawnMultiBalls(this.balls, () => this.nextEntityId++);
        this.balls.push(...extra);
        this.spawnShockwave(this.paddle.x + this.paddle.w * 0.5, this.paddle.y, 90, '#F59E0B');
        break;
      }
      case 'laser': {
        this.laserTimer = Math.min(16, this.laserTimer + 11);
        break;
      }
      case 'wide': {
        this.wideTimer = Math.min(20, this.wideTimer + 14);
        break;
      }
      case 'plasma': {
        this.plasmaTimer = Math.min(14, this.plasmaTimer + 8.5);
        break;
      }
      case 'shield': {
        this.shieldCharges = Math.min(3, this.shieldCharges + 2);
        this.shieldFlash = 0.9;
        break;
      }
    }

    this.hudDirty = true;
  }

  private updateLasers(dt: number): void {
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const bolt = this.lasers[i];
      bolt.y += bolt.vy * dt;

      if (bolt.y + bolt.h < 12) {
        this.lasers.splice(i, 1);
        continue;
      }

      // Check bricks
      let hitSomething = false;
      for (let bi = this.bricks.length - 1; bi >= 0; bi--) {
        const brick = this.bricks[bi];
        if (
          bolt.x + bolt.w * 0.5 >= brick.x &&
          bolt.x - bolt.w * 0.5 <= brick.x + brick.w &&
          bolt.y <= brick.y + brick.h &&
          bolt.y + bolt.h >= brick.y
        ) {
          this.damageBrick(bi, 1, bolt.x, bolt.y);
          hitSomething = true;
          break;
        }
      }

      if (hitSomething) {
        this.lasers.splice(i, 1);
        continue;
      }

      // Check boss shields & hull
      if (this.boss && this.boss.dyingTimer <= 0) {
        let blocked = false;
        for (const sh of this.boss.shields) {
          if (
            bolt.x >= sh.x - sh.w * 0.5 &&
            bolt.x <= sh.x + sh.w * 0.5 &&
            bolt.y <= sh.y + sh.h * 0.5 &&
            bolt.y + bolt.h >= sh.y - sh.h * 0.5
          ) {
            this.spawnBurst(bolt.x, bolt.y, '#38BDF8', 5, 160);
            blocked = true;
            break;
          }
        }
        if (blocked) {
          this.lasers.splice(i, 1);
          continue;
        }

        const bx = this.boss.x - this.boss.w * 0.5;
        const by = this.boss.y - this.boss.h * 0.5;
        if (
          bolt.x >= bx &&
          bolt.x <= bx + this.boss.w &&
          bolt.y <= by + this.boss.h &&
          bolt.y + bolt.h >= by
        ) {
          this.damageBoss(1, bolt.x, bolt.y);
          this.lasers.splice(i, 1);
        }
      }
    }
  }

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss) return;

    // Smooth ghost HP bar trail
    if (boss.ghostHp > boss.hp) {
      boss.ghostHp = Math.max(boss.hp, boss.ghostHp - dt * boss.maxHp * 0.35);
    }

    if (boss.hitFlash > 0) {
      boss.hitFlash = Math.max(0, boss.hitFlash - dt * 6.5);
    }

    // Dying explosion sequence (0.65s KO dissolve)
    if (boss.dyingTimer > 0) {
      boss.dyingTimer -= dt;
      if (Math.random() < dt * 26) {
        const rx = boss.x + (Math.random() - 0.5) * boss.w;
        const ry = boss.y + (Math.random() - 0.5) * boss.h;
        this.spawnBurst(rx, ry, Math.random() < 0.5 ? '#FB3B6B' : '#F59E0B', 10, 290);
      }
      if (boss.dyingTimer <= 0) {
        this.spawnShockwave(boss.x, boss.y, 190, '#22D3EE');
        this.spawnBurst(boss.x, boss.y, '#22D3EE', 36, 420);
        this.spawnBurst(boss.x, boss.y, '#F59E0B', 24, 360);
        this.boss = null;
        this.bossProjectiles = [];
        this.bossesDefeated += 1;
        this.addScore(2500 + this.stage * 200);
        this.addTrauma(0.75);
        this.hitstopTimer = 0.065;
        this.audio.playBossDefeat();
        this.stageClearDelay = 1.1;
        this.hudDirty = true;
      }
      return;
    }

    // Distinct movement policies per boss archetype
    const speedMul = boss.phase === 2 ? 1.38 : 1.0;
    boss.moveTime += dt * speedMul;

    if (boss.archetype === 'aegis_prism') {
      boss.x = ARENA_WIDTH * 0.5 + Math.sin(boss.moveTime * 1.15) * 245;
      boss.y = 152 + Math.sin(boss.moveTime * 2.3) * 22;
    } else if (boss.archetype === 'twin_vector') {
      // Lissajous figure-8 sweep
      boss.x = ARENA_WIDTH * 0.5 + Math.sin(boss.moveTime * 1.25) * 265;
      boss.y = 165 + Math.sin(boss.moveTime * 2.5) * 44;
    } else {
      // Hyperion Lattice diamond patrol
      boss.x = ARENA_WIDTH * 0.5 + Math.cos(boss.moveTime * 1.1) * 250;
      boss.y = 160 + Math.sin(boss.moveTime * 2.2) * 38;
    }

    // Update orbiting shield plates
    const orbitSpeed = boss.phase === 2 ? 1.45 : 0.95;
    for (const sh of boss.shields) {
      const a = boss.moveTime * orbitSpeed + sh.angleOffset;
      sh.x = boss.x + Math.cos(a) * sh.orbitRadius;
      sh.y = boss.y + Math.sin(a) * (sh.orbitRadius * 0.52);
    }

    // Advance active attack telegraphs -> fire on completion
    for (let i = boss.telegraphs.length - 1; i >= 0; i--) {
      const t = boss.telegraphs[i];
      t.x = boss.x;
      t.y = boss.y + boss.h * 0.45;
      t.timer -= dt;
      if (t.timer <= 0) {
        this.executeBossTelegraph(t, boss);
        boss.telegraphs.splice(i, 1);
      }
    }

    // Schedule next telegraphed attack (never fire while ball is stuck before launch!)
    const ballActive = this.balls.some((b) => !b.stuckToPaddle);
    if (!ballActive) return;

    boss.attackCooldown -= dt;
    if (boss.attackCooldown <= 0 && boss.telegraphs.length === 0) {
      this.queueBossTelegraph(boss);
      boss.attackCooldown = boss.phase === 2 ? 2.1 : 2.85;
    }
  }

  private queueBossTelegraph(boss: Boss): void {
    const paddleCenterX = this.paddle.x + this.paddle.w * 0.5;
    const originX = boss.x;
    const originY = boss.y + boss.h * 0.45;
    const aimAngle = Math.atan2(PADDLE_Y - originY, paddleCenterX - originX);

    if (boss.archetype === 'aegis_prism') {
      const angles = boss.phase === 2 ? [aimAngle - 0.24, aimAngle, aimAngle + 0.24] : [aimAngle];
      boss.telegraphs.push({
        id: this.nextEntityId++,
        kind: boss.phase === 2 ? 'spread' : 'bolt',
        x: originX,
        y: originY,
        targetX: paddleCenterX,
        targetY: PADDLE_Y,
        angles,
        timer: 0.62,
        duration: 0.62,
      });
    } else if (boss.archetype === 'twin_vector') {
      boss.telegraphs.push({
        id: this.nextEntityId++,
        kind: 'beam',
        x: originX,
        y: originY,
        targetX: originX,
        targetY: ARENA_HEIGHT,
        angles: [Math.PI * 0.5],
        timer: 0.68,
        duration: 0.68,
      });
    } else {
      // Hyperion Lattice tri-fan + optional explosive brick summon in Phase 2
      const angles =
        boss.phase === 2
          ? [aimAngle - 0.34, aimAngle - 0.14, aimAngle + 0.14, aimAngle + 0.34]
          : [aimAngle - 0.24, aimAngle, aimAngle + 0.24];
      boss.telegraphs.push({
        id: this.nextEntityId++,
        kind: 'spread',
        x: originX,
        y: originY,
        targetX: paddleCenterX,
        targetY: PADDLE_Y,
        angles,
        timer: 0.65,
        duration: 0.65,
      });

      if (boss.phase === 2 && this.bricks.length < 4) {
        const bx = clamp(boss.x + (Math.random() > 0.5 ? 160 : -220), 60, ARENA_WIDTH - 130);
        this.bricks.push({
          id: this.nextEntityId++,
          x: bx,
          y: 274,
          w: 66,
          h: 22,
          kind: 'explosive',
          hp: 1,
          maxHp: 1,
          color: '#FB3B6B',
          glowColor: '#FDA4AF',
          points: 220,
          hitFlash: 0.8,
        });
      }
    }

    this.audio.playBossTelegraph();
  }

  private executeBossTelegraph(t: Boss['telegraphs'][number], boss: Boss): void {
    if (t.kind === 'beam') {
      this.bossProjectiles.push({
        id: this.nextEntityId++,
        x: boss.x,
        y: boss.y + boss.h * 0.5,
        vx: 0,
        vy: 0,
        radius: 14,
        color: '#FB3B6B',
        isBeam: true,
        beamWidth: boss.phase === 2 ? 32 : 24,
        life: 0.36,
      });
      this.addTrauma(0.28);
      this.audio.playLaser();
      return;
    }

    const speed = boss.phase === 2 ? 360 : 300;
    for (const a of t.angles) {
      this.bossProjectiles.push({
        id: this.nextEntityId++,
        x: t.x,
        y: t.y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: 7,
        color: '#FB3B6B',
      });
    }
    this.spawnBurst(t.x, t.y, '#FB3B6B', 8, 170);
    this.audio.playLaser();
  }

  private updateBossProjectiles(dt: number): void {
    const p = this.paddle;
    for (let i = this.bossProjectiles.length - 1; i >= 0; i--) {
      const proj = this.bossProjectiles[i];

      if (proj.isBeam) {
        if (this.boss) {
          proj.x = this.boss.x;
          proj.y = this.boss.y + this.boss.h * 0.5;
        }
        proj.life = (proj.life ?? 0) - dt;
        const halfW = (proj.beamWidth ?? 24) * 0.5;
        if (
          p.invulnTimer <= 0 &&
          proj.x + halfW >= p.x + 6 &&
          proj.x - halfW <= p.x + p.w - 6
        ) {
          this.handlePaddleHazardHit(proj.x, p.y);
        }
        if ((proj.life ?? 0) <= 0) {
          this.bossProjectiles.splice(i, 1);
        }
        continue;
      }

      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;

      if (proj.x < -20 || proj.x > ARENA_WIDTH + 20 || proj.y > ARENA_HEIGHT + 20) {
        this.bossProjectiles.splice(i, 1);
        continue;
      }

      if (
        p.invulnTimer <= 0 &&
        proj.x + proj.radius >= p.x + 4 &&
        proj.x - proj.radius <= p.x + p.w - 4 &&
        proj.y + proj.radius >= p.y &&
        proj.y - proj.radius <= p.y + p.h
      ) {
        this.bossProjectiles.splice(i, 1);
        this.handlePaddleHazardHit(proj.x, p.y);
      }
    }
  }

  private handlePaddleHazardHit(hx: number, hy: number): void {
    if (this.shieldCharges > 0) {
      this.shieldCharges -= 1;
      this.shieldFlash = 1;
      this.paddle.invulnTimer = 0.85;
      this.spawnBurst(hx, hy, '#22D3EE', 16, 260);
      this.spawnFloatingText(hx, hy - 18, 'SHIELD BLOCK', '#67E8F9', 1.0);
      this.addTrauma(0.28);
      this.audio.playShieldBounce();
      this.hudDirty = true;
      return;
    }

    this.paddle.invulnTimer = 1.45;
    this.paddle.hitFlash = 1;
    this.lives -= 1;
    this.combo = 0;
    this.redVignette = 0.9;
    this.addTrauma(0.62);
    this.hitstopTimer = 0.055;
    this.spawnBurst(hx, hy, '#FB3B6B', 22, 310);
    this.spawnFloatingText(hx, hy - 20, 'HULL HIT', '#FDA4AF', 1.1);
    this.audio.playLifeLost();
    this.hudDirty = true;

    if (this.lives <= 0) {
      this.defeatDelay = 0.52;
    }
  }

  private collideBallWithBoss(ball: Ball, boss: Boss): void {
    // First check orbiting shield plates
    for (const sh of boss.shields) {
      const hit = intersectCircleRect(
        ball.x,
        ball.y,
        ball.radius,
        sh.x - sh.w * 0.5,
        sh.y - sh.h * 0.5,
        sh.w,
        sh.h
      );
      if (hit.hit) {
        if (hit.nx !== 0) {
          ball.x += hit.nx * hit.overlapX;
          ball.vx = Math.abs(ball.vx) * hit.nx;
        } else {
          ball.y += hit.ny * hit.overlapY;
          ball.vy = Math.abs(ball.vy) * hit.ny;
        }
        const fixed = enforceMinimumVerticalVelocity(ball.vx, ball.vy, ball.speed);
        ball.vx = fixed.vx;
        ball.vy = fixed.vy;
        this.spawnBurst(ball.x, ball.y, '#38BDF8', 8, 200);
        this.addTrauma(0.1);
        this.audio.playBrickHit(2, true);
        return;
      }
    }

    // Core hull collision
    const bx = boss.x - boss.w * 0.5;
    const by = boss.y - boss.h * 0.5;
    const hit = intersectCircleRect(ball.x, ball.y, ball.radius, bx, by, boss.w, boss.h);
    if (!hit.hit) return;

    if (hit.nx !== 0) {
      ball.x += hit.nx * hit.overlapX;
      ball.vx = Math.abs(ball.vx) * hit.nx;
    } else {
      ball.y += hit.ny * hit.overlapY;
      ball.vy = Math.abs(ball.vy) * hit.ny;
    }
    const fixed = enforceMinimumVerticalVelocity(ball.vx, ball.vy, ball.speed);
    ball.vx = fixed.vx;
    ball.vy = fixed.vy;

    const dmg = this.plasmaTimer > 0 ? 2 : 1;
    this.damageBoss(dmg, ball.x, ball.y);
  }

  private damageBoss(dmg: number, ix: number, iy: number): void {
    const boss = this.boss;
    if (!boss || boss.dyingTimer > 0) return;

    const prevRatio = boss.hp / boss.maxHp;
    boss.hp = Math.max(0, boss.hp - dmg);
    boss.hitFlash = 1;
    boss.hitsSinceDrop += 1;

    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    const gained = calculateBrickScore(140 * dmg, this.combo);
    this.addScore(gained);

    this.spawnBurst(ix, iy, boss.phase === 2 ? '#FB3B6B' : '#F59E0B', 14, 270);
    this.spawnFloatingText(ix, iy - 12, `+${gained}`, '#FDE68A', 1.0);

    // Periodic power-up drop from boss so fights stay fast and dynamic
    if (boss.hitsSinceDrop >= 5 && boss.hp > 0) {
      boss.hitsSinceDrop = 0;
      const dropKind = Math.random() < 0.5 ? 'multiball' : 'laser';
      this.spawnPowerUp(boss.x, boss.y + boss.h * 0.5, dropKind);
    }

    // Phase 2 break at <= 50% HP
    const nextRatio = boss.hp / boss.maxHp;
    if (boss.phase === 1 && prevRatio > 0.5 && nextRatio <= 0.5 && boss.hp > 0) {
      boss.phase = 2;
      boss.telegraphs = [];
      this.spawnShockwave(boss.x, boss.y, 165, '#FB3B6B');
      this.spawnBurst(boss.x, boss.y, '#FB3B6B', 28, 360);
      this.spawnFloatingText(boss.x, boss.y - 36, 'OVERDRIVE PHASE', '#FDA4AF', 1.25);
      this.addTrauma(0.55);
      this.hitstopTimer = 0.06;
      this.audio.playBossHit(true);
    } else if (boss.hp <= 0) {
      boss.dyingTimer = 0.68;
      boss.telegraphs = [];
      this.addTrauma(0.65);
      this.hitstopTimer = 0.065;
      this.audio.playBossHit(true);
    } else {
      this.addTrauma(0.2);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.028);
      this.audio.playBossHit(false);
    }

    this.hudDirty = true;
  }

  private checkStageClear(): void {
    if (this.stageClearDelay > 0 || this.defeatDelay > 0) return;

    if (isBossStage(this.stage)) {
      // Cleared when boss finishes dying sequence (handled in updateBoss)
      return;
    }

    if (countClearableBricks(this.bricks) === 0) {
      this.stageClearDelay = 0.9;
      this.addScore(500 + this.stage * 100);
      this.spawnShockwave(ARENA_WIDTH * 0.5, ARENA_HEIGHT * 0.4, 240, '#22D3EE');
      this.audio.playStageClear();
      this.hudDirty = true;
    }
  }

  private loseLife(): void {
    this.lives -= 1;
    this.combo = 0;
    this.redVignette = 0.95;
    this.addTrauma(0.58);
    this.hitstopTimer = 0.05;
    this.audio.playLifeLost();
    this.hudDirty = true;

    if (this.lives <= 0) {
      this.defeatDelay = 0.52;
      return;
    }

    // Clear enemy projectiles on respawn for fairness and dock a fresh ball
    this.bossProjectiles = [];
    this.spawnStuckBall();
  }

  private finalizeGameOver(outcome: 'defeat' | 'victory'): void {
    this.clearHeldInputs();
    this.endOutcome = outcome;
    const isNewBest = this.score > this.bestScore && this.score > 0;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }

    this.runSnapshot = {
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      stageReached: this.stage,
      bricksBroken: this.bricksBroken,
      maxCombo: this.maxCombo,
      bossesDefeated: this.bossesDefeated,
      isNewBest,
      bossHpRemainingPct:
        this.boss && this.boss.maxHp > 0
          ? Math.max(0, Math.round((this.boss.hp / this.boss.maxHp) * 100))
          : null,
    };

    this.audio.playGameOver();
    this.setBodyState('gameover');
    this.pushHud(true);
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }
  }

  private addTrauma(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  private recordTrail(ball: Ball): void {
    const slot = ball.trail[ball.trailIdx];
    if (slot) {
      slot.x = ball.x;
      slot.y = ball.y;
    }
    ball.trailIdx = (ball.trailIdx + 1) % ball.trail.length;
    ball.trailCount = Math.min(ball.trail.length, ball.trailCount + 1);
  }

  private spawnBurst(x: number, y: number, color: string, count: number, maxSpeed: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.25 + Math.random() * 0.75) * maxSpeed;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.size = 2.2 + Math.random() * 3.4;
      p.color = color;
      p.maxLife = 0.24 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.drag = 0.93;
      p.shape = i % 3 === 0 ? 'spark' : 'square';
    }
  }

  private spawnShatter(brick: Brick): void {
    const pieces = 4;
    for (let i = 0; i < pieces; i++) {
      const s = this.shatters[this.shatterCursor];
      this.shatterCursor = (this.shatterCursor + 1) % SHATTER_POOL_SIZE;
      const col = i % 2;
      const row = Math.floor(i / 2);
      s.active = true;
      s.w = brick.w * 0.45;
      s.h = brick.h * 0.45;
      s.x = brick.x + (col === 0 ? brick.w * 0.25 : brick.w * 0.75);
      s.y = brick.y + (row === 0 ? brick.h * 0.25 : brick.h * 0.75);
      s.vx = (col === 0 ? -1 : 1) * (50 + Math.random() * 110);
      s.vy = -60 + Math.random() * 140;
      s.angle = (Math.random() - 0.5) * 0.4;
      s.vAngle = (Math.random() - 0.5) * 10;
      s.color = brick.color;
      s.maxLife = 0.36 + Math.random() * 0.16;
      s.life = s.maxLife;
    }
  }

  private spawnShockwave(x: number, y: number, maxRadius: number, color: string): void {
    const w = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % SHOCKWAVE_POOL_SIZE;
    w.active = true;
    w.x = x;
    w.y = y;
    w.radius = 12;
    w.maxRadius = maxRadius;
    w.color = color;
    w.maxLife = 0.34;
    w.life = w.maxLife;
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, scale: number): void {
    if (this.floatingScores.length > 18) {
      this.floatingScores.shift();
    }
    this.floatingScores.push({
      x: clamp(x, 60, ARENA_WIDTH - 60),
      y,
      vy: -54,
      text,
      color,
      life: 0.72,
      maxLife: 0.72,
      scale,
    });
  }

  private updateVisualFX(dt: number): void {
    for (const b of this.bricks) {
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 7);
    }

    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const damp = Math.pow(p.drag, dt * 60);
      p.vx *= damp;
      p.vy *= damp;
    }

    for (const s of this.shatters) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        continue;
      }
      s.vy += 420 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.angle += s.vAngle * dt;
    }

    for (const w of this.shockwaves) {
      if (!w.active) continue;
      w.life -= dt;
      if (w.life <= 0) {
        w.active = false;
        continue;
      }
      const progress = 1 - w.life / w.maxLife;
      w.radius = 12 + (w.maxRadius - 12) * (1 - Math.pow(1 - progress, 3));
    }

    for (let i = this.floatingScores.length - 1; i >= 0; i--) {
      const f = this.floatingScores[i];
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= Math.pow(0.95, dt * 60);
      if (f.life <= 0) {
        this.floatingScores.splice(i, 1);
      }
    }
  }

  private pushHud(force: boolean, now: number = performance.now()): void {
    if (!force && !this.hudDirty && now - this.lastHudPush < 90) return;
    this.hudDirty = false;
    this.lastHudPush = now;

    const activePowerUps: ActivePowerUpStatus[] = [];
    if (this.laserTimer > 0) {
      activePowerUps.push({
        kind: 'laser',
        label: 'LASER',
        remaining: this.laserTimer,
        maxDuration: 16,
      });
    }
    if (this.wideTimer > 0) {
      activePowerUps.push({
        kind: 'wide',
        label: 'WIDE',
        remaining: this.wideTimer,
        maxDuration: 20,
      });
    }
    if (this.plasmaTimer > 0) {
      activePowerUps.push({
        kind: 'plasma',
        label: 'PLASMA',
        remaining: this.plasmaTimer,
        maxDuration: 14,
      });
    }
    if (this.shieldCharges > 0) {
      activePowerUps.push({
        kind: 'shield',
        label: 'SHIELD',
        remaining: this.shieldCharges,
        maxDuration: 3,
        charges: this.shieldCharges,
      });
    }

    this.callbacks.onHudChange({
      state: this.state,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      stage: this.stage,
      isBossStage: isBossStage(this.stage),
      lives: Math.max(0, this.lives),
      maxLives: MAX_LIVES,
      combo: this.combo,
      maxCombo: this.maxCombo,
      bricksBroken: this.bricksBroken,
      bossesDefeated: this.bossesDefeated,
      activePowerUps,
      boss: this.boss
        ? {
            name: this.boss.name,
            hp: Math.max(0, Math.round(this.boss.hp)),
            maxHp: Math.round(this.boss.maxHp),
            ghostHp: Math.max(0, Math.round(this.boss.ghostHp)),
            phase: this.boss.phase,
          }
        : null,
      ballStuck: this.balls.some((b) => b.stuckToPaddle),
      stageBanner: this.stageBanner,
      muted: this.audio.isMuted(),
      endOutcome: this.endOutcome,
      runSnapshot: this.runSnapshot,
    });
  }

  // =========================================================================
  // RENDERING
  // =========================================================================

  private ensureBackdropCache(): void {
    if (!this.backdropDirty && this.backdropCanvas) return;
    if (typeof document === 'undefined') return;

    if (!this.backdropCanvas) {
      this.backdropCanvas = document.createElement('canvas');
    }
    this.backdropCanvas.width = Math.round(this.viewW * this.dpr);
    this.backdropCanvas.height = Math.round(this.viewH * this.dpr);

    const bctx = this.backdropCanvas.getContext('2d', { alpha: false });
    if (!bctx) return;

    bctx.save();
    bctx.scale(this.dpr, this.dpr);
    bctx.fillStyle = '#060811';
    bctx.fillRect(0, 0, this.viewW, this.viewH);

    // Subtle ambient cabinet grid outside arena
    bctx.strokeStyle = 'rgba(56, 189, 248, 0.032)';
    bctx.lineWidth = 1;
    const bgStep = 44;
    bctx.beginPath();
    for (let x = this.arenaOffsetX % bgStep; x < this.viewW; x += bgStep) {
      bctx.moveTo(x, 0);
      bctx.lineTo(x, this.viewH);
    }
    for (let y = this.arenaOffsetY % bgStep; y < this.viewH; y += bgStep) {
      bctx.moveTo(0, y);
      bctx.lineTo(this.viewW, y);
    }
    bctx.stroke();
    bctx.restore();

    this.backdropDirty = false;
  }

  private render(): void {
    this.ensureBackdropCache();
    const ctx = this.ctx;
    ctx.save();

    // 1. Blit pre-rendered full-bleed cabinet background (single fast copy)
    if (this.backdropCanvas) {
      ctx.drawImage(this.backdropCanvas, 0, 0);
    } else {
      ctx.fillStyle = '#060811';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    ctx.scale(this.dpr, this.dpr);

    // 2. Camera shake transform
    const shakeMag = this.trauma * this.trauma;
    const shakeX = (Math.random() * 2 - 1) * 14 * shakeMag;
    const shakeY = (Math.random() * 2 - 1) * 14 * shakeMag;
    const shakeRot = (Math.random() * 2 - 1) * 0.011 * shakeMag;

    ctx.translate(
      this.arenaOffsetX + ARENA_WIDTH * this.arenaScale * 0.5 + shakeX,
      this.arenaOffsetY + ARENA_HEIGHT * this.arenaScale * 0.5 + shakeY
    );
    ctx.rotate(shakeRot);
    ctx.scale(this.arenaScale, this.arenaScale);
    ctx.translate(-ARENA_WIDTH * 0.5, -ARENA_HEIGHT * 0.5);

    this.renderArenaBackdrop(ctx);
    this.renderShieldFloor(ctx);
    this.renderBricks(ctx);
    this.renderShatters(ctx);
    if (this.boss) {
      this.renderBoss(ctx, this.boss);
    }
    this.renderBossProjectiles(ctx);
    this.renderPowerUps(ctx);
    this.renderLasers(ctx);
    this.renderPaddle(ctx);
    this.renderBalls(ctx);
    this.renderShockwaves(ctx);
    this.renderParticles(ctx);
    this.renderFloatingScores(ctx);
    this.renderArenaRails(ctx);

    ctx.restore();

    // Critical damage red vignette around screen perimeter
    if (this.redVignette > 0.01) {
      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      const grad = ctx.createRadialGradient(
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.min(this.viewW, this.viewH) * 0.34,
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.max(this.viewW, this.viewH) * 0.65
      );
      grad.addColorStop(0, 'rgba(251, 59, 107, 0)');
      grad.addColorStop(1, `rgba(251, 59, 107, ${(this.redVignette * 0.38).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }
  }

  private renderArenaBackdrop(ctx: CanvasRenderingContext2D): void {
    // Deep recessed playfield surface
    ctx.fillStyle = '#090E1C';
    ctx.fillRect(10, 10, ARENA_WIDTH - 20, ARENA_HEIGHT - 10);

    // Crisp recessed geometric grid inside playfield
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 50; x < ARENA_WIDTH - 10; x += 50) {
      ctx.moveTo(x, 12);
      ctx.lineTo(x, ARENA_HEIGHT);
    }
    for (let y = 50; y < ARENA_HEIGHT; y += 50) {
      ctx.moveTo(12, y);
      ctx.lineTo(ARENA_WIDTH - 12, y);
    }
    ctx.stroke();

    // Subtle center lane guide line
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.08)';
    ctx.setLineDash([6, 10]);
    ctx.beginPath();
    ctx.moveTo(ARENA_WIDTH * 0.5, 20);
    ctx.lineTo(ARENA_WIDTH * 0.5, ARENA_HEIGHT - 20);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private renderArenaRails(ctx: CanvasRenderingContext2D): void {
    // Left, Top, Right neon energy rails (bottom open drain)
    const accent = this.boss?.phase === 2 ? '#FB3B6B' : '#22D3EE';
    ctx.save();
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';

    const traceRails = () => {
      ctx.beginPath();
      ctx.moveTo(11, ARENA_HEIGHT);
      ctx.lineTo(11, 11);
      ctx.lineTo(ARENA_WIDTH - 11, 11);
      ctx.lineTo(ARENA_WIDTH - 11, ARENA_HEIGHT);
    };

    // Soft layered outer glow (fast, zero shadowBlur)
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 10;
    traceRails();
    ctx.stroke();

    ctx.globalAlpha = 0.36;
    ctx.lineWidth = 5;
    traceRails();
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.lineWidth = 2.5;
    traceRails();
    ctx.stroke();

    // Inner precision white hairline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1;
    traceRails();
    ctx.stroke();

    // Corner chamfers
    ctx.fillStyle = accent;
    ctx.fillRect(6, 6, 12, 12);
    ctx.fillRect(ARENA_WIDTH - 18, 6, 12, 12);
    ctx.restore();
  }

  private renderShieldFloor(ctx: CanvasRenderingContext2D): void {
    if (this.shieldCharges <= 0 && this.shieldFlash <= 0.01) return;
    ctx.save();
    const alpha = this.shieldCharges > 0 ? 0.55 + Math.sin(this.elapsed * 8) * 0.15 : this.shieldFlash;
    const boost = Math.min(1, alpha + this.shieldFlash * 0.5);

    ctx.strokeStyle = '#22D3EE';
    ctx.globalAlpha = boost * 0.25;
    ctx.lineWidth = 12 + this.shieldFlash * 6;
    ctx.beginPath();
    ctx.moveTo(14, ARENA_HEIGHT - 10);
    ctx.lineTo(ARENA_WIDTH - 14, ARENA_HEIGHT - 10);
    ctx.stroke();

    ctx.globalAlpha = boost;
    ctx.lineWidth = 3 + this.shieldFlash * 3;
    ctx.beginPath();
    ctx.moveTo(14, ARENA_HEIGHT - 10);
    ctx.lineTo(ARENA_WIDTH - 14, ARENA_HEIGHT - 10);
    ctx.stroke();

    ctx.globalAlpha = 1;
    // Charge pips along bottom rail
    for (let i = 0; i < this.shieldCharges; i++) {
      const px = ARENA_WIDTH * 0.5 + (i - (this.shieldCharges - 1) * 0.5) * 32;
      ctx.fillStyle = '#A5F3FC';
      ctx.fillRect(px - 8, ARENA_HEIGHT - 13, 16, 6);
    }
    ctx.restore();
  }

  private renderBricks(ctx: CanvasRenderingContext2D): void {
    for (const b of this.bricks) {
      ctx.save();
      const flash = b.hitFlash > 0.05;

      // Crisp chamfered brick body
      ctx.fillStyle = flash ? '#FFFFFF' : b.color;
      ctx.globalAlpha = b.kind === 'bumper' ? 0.95 : 0.92;
      this.fillChamferedRect(ctx, b.x, b.y, b.w, b.h, 4);

      // Dark machined interior inset for arcade depth
      if (!flash) {
        ctx.fillStyle =
          b.kind === 'bumper'
            ? '#0F172A'
            : b.kind === 'armored'
              ? 'rgba(15, 23, 42, 0.58)'
              : 'rgba(6, 8, 17, 0.34)';
        this.fillChamferedRect(ctx, b.x + 3, b.y + 3, b.w - 6, b.h - 6, 2);

        // Top bevel specular highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
        ctx.fillRect(b.x + 5, b.y + 2, b.w - 10, 2);
      }

      // Archetype distinctive silhouettes (non-hue-only visual signaling)
      if (!flash && b.kind === 'explosive') {
        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 2;
        const cx = b.x + b.w * 0.5;
        const cy = b.y + b.h * 0.5;
        ctx.beginPath();
        ctx.moveTo(cx - 7, cy - 5);
        ctx.lineTo(cx + 7, cy + 5);
        ctx.moveTo(cx + 7, cy - 5);
        ctx.lineTo(cx - 7, cy + 5);
        ctx.stroke();
      } else if (!flash && b.kind === 'carrier') {
        // Golden diamond core icon
        const cx = b.x + b.w * 0.5;
        const cy = b.y + b.h * 0.5;
        ctx.fillStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.moveTo(cx, cy - 6);
        ctx.lineTo(cx + 6, cy);
        ctx.lineTo(cx, cy + 6);
        ctx.lineTo(cx - 6, cy);
        ctx.closePath();
        ctx.fill();
      } else if (!flash && b.kind === 'armored') {
        // Rivets + fracture cracks when damaged
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(b.x + 6, b.y + b.h * 0.5 - 2, 4, 4);
        ctx.fillRect(b.x + b.w - 10, b.y + b.h * 0.5 - 2, 4, 4);
        if (b.hp < b.maxHp) {
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(b.x + b.w * 0.3, b.y + 3);
          ctx.lineTo(b.x + b.w * 0.48, b.y + b.h * 0.55);
          ctx.lineTo(b.x + b.w * 0.65, b.y + b.h - 3);
          ctx.stroke();
        }
      } else if (!flash && b.kind === 'bumper') {
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(b.x + 4, b.y + 4, b.w - 8, b.h - 8);
      }

      ctx.restore();
    }
  }

  private renderBoss(ctx: CanvasRenderingContext2D, boss: Boss): void {
    // 1. Render attack telegraphs first (high-visibility sightlines!)
    for (const t of boss.telegraphs) {
      const progress = 1 - t.timer / t.duration;
      const pulse = 0.55 + Math.sin(this.elapsed * 32) * 0.35;
      ctx.save();
      if (t.kind === 'beam') {
        const laneW = boss.phase === 2 ? 32 : 24;
        ctx.fillStyle = `rgba(251, 59, 107, ${(0.08 + progress * 0.22).toFixed(2)})`;
        ctx.fillRect(boss.x - laneW * 0.5, boss.y + boss.h * 0.5, laneW, ARENA_HEIGHT - boss.y);
        ctx.strokeStyle = `rgba(253, 164, 175, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(boss.x - laneW * 0.5, boss.y + boss.h * 0.5);
        ctx.lineTo(boss.x - laneW * 0.5, ARENA_HEIGHT);
        ctx.moveTo(boss.x + laneW * 0.5, boss.y + boss.h * 0.5);
        ctx.lineTo(boss.x + laneW * 0.5, ARENA_HEIGHT);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = `rgba(251, 59, 107, ${(0.35 + progress * 0.6).toFixed(2)})`;
        ctx.lineWidth = 1.5 + progress * 1.5;
        ctx.setLineDash([6, 6]);
        for (const a of t.angles) {
          ctx.beginPath();
          ctx.moveTo(t.x, t.y);
          ctx.lineTo(t.x + Math.cos(a) * 560, t.y + Math.sin(a) * 560);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      // Charging core reticle
      ctx.strokeStyle = '#FDA4AF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 6 + (1 - progress) * 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Orbiting shield plates
    for (const sh of boss.shields) {
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
      this.fillChamferedRect(ctx, sh.x - sh.w * 0.5 - 3, sh.y - sh.h * 0.5 - 3, sh.w + 6, sh.h + 6, 4);
      ctx.fillStyle = '#0EA5E9';
      this.fillChamferedRect(ctx, sh.x - sh.w * 0.5, sh.y - sh.h * 0.5, sh.w, sh.h, 3);
      ctx.fillStyle = '#E0F2FE';
      ctx.fillRect(sh.x - sh.w * 0.35, sh.y - 2, sh.w * 0.7, 3);
      ctx.restore();
    }

    // 3. Boss geometric hull
    ctx.save();
    const primary = boss.phase === 2 ? '#FB3B6B' : '#F59E0B';
    const core = boss.hitFlash > 0.05 ? '#FFFFFF' : boss.phase === 2 ? '#FDA4AF' : '#FEF3C7';
    const bx = boss.x - boss.w * 0.5;
    const by = boss.y - boss.h * 0.5;

    const traceHull = () => {
      ctx.beginPath();
      ctx.moveTo(bx + 18, by);
      ctx.lineTo(bx + boss.w - 18, by);
      ctx.lineTo(bx + boss.w, by + boss.h * 0.5);
      ctx.lineTo(bx + boss.w - 22, by + boss.h);
      ctx.lineTo(bx + 22, by + boss.h);
      ctx.lineTo(bx, by + boss.h * 0.5);
      ctx.closePath();
    };

    // Fast outer neon halo stroke
    ctx.strokeStyle = primary;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 10;
    traceHull();
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.fillStyle = boss.hitFlash > 0.05 ? '#FFFFFF' : '#111827';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 3;
    traceHull();
    ctx.fill();
    ctx.stroke();

    // Inner glowing reactor core
    ctx.fillStyle = primary;
    ctx.globalAlpha = 0.32;
    ctx.beginPath();
    ctx.moveTo(boss.x, boss.y - 20);
    ctx.lineTo(boss.x + 30, boss.y);
    ctx.lineTo(boss.x, boss.y + 20);
    ctx.lineTo(boss.x - 30, boss.y);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.moveTo(boss.x, boss.y - 14);
    ctx.lineTo(boss.x + 22, boss.y);
    ctx.lineTo(boss.x, boss.y + 14);
    ctx.lineTo(boss.x - 22, boss.y);
    ctx.closePath();
    ctx.fill();

    // Twin emitter wings
    ctx.fillStyle = primary;
    ctx.fillRect(bx + 18, by + boss.h * 0.5 - 4, 24, 8);
    ctx.fillRect(bx + boss.w - 42, by + boss.h * 0.5 - 4, 24, 8);

    ctx.restore();
  }

  private renderBossProjectiles(ctx: CanvasRenderingContext2D): void {
    for (const proj of this.bossProjectiles) {
      ctx.save();
      if (proj.isBeam) {
        const w = proj.beamWidth ?? 24;
        ctx.fillStyle = 'rgba(251, 59, 107, 0.28)';
        ctx.fillRect(proj.x - w * 0.8, proj.y, w * 1.6, ARENA_HEIGHT - proj.y);
        ctx.fillStyle = 'rgba(251, 59, 107, 0.88)';
        ctx.fillRect(proj.x - w * 0.5, proj.y, w, ARENA_HEIGHT - proj.y);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(proj.x - w * 0.2, proj.y, w * 0.4, ARENA_HEIGHT - proj.y);
      } else {
        ctx.fillStyle = 'rgba(251, 59, 107, 0.28)';
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, proj.radius * 1.85, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FB3B6B';
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFF1F2';
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, proj.radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private renderPowerUps(ctx: CanvasRenderingContext2D): void {
    for (const drop of this.powerUps) {
      const meta = POWERUP_COLORS[drop.kind];
      ctx.save();
      const s = 1 + Math.sin(drop.pulse) * 0.08;
      ctx.translate(drop.x, drop.y);
      ctx.scale(s, s);

      // Soft neon halo ring
      ctx.fillStyle = meta.fill;
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      ctx.arc(0, 0, drop.radius * 1.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#090D1A';
      ctx.strokeStyle = meta.fill;
      ctx.lineWidth = 2.4;

      // Hexagonal power-up prism capsule
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 - Math.PI / 6;
        const px = Math.cos(a) * drop.radius;
        const py = Math.sin(a) * drop.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = meta.glow;
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.glyph, 0, 0.5);
      ctx.restore();
    }
  }

  private renderLasers(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const bolt of this.lasers) {
      ctx.fillStyle = 'rgba(251, 59, 107, 0.32)';
      ctx.fillRect(bolt.x - bolt.w * 1.25, bolt.y - 2, bolt.w * 2.5, bolt.h + 4);
      ctx.fillStyle = '#FB3B6B';
      ctx.fillRect(bolt.x - bolt.w * 0.5, bolt.y, bolt.w, bolt.h);
      ctx.fillStyle = '#FFF1F2';
      ctx.fillRect(bolt.x - 1, bolt.y + 2, 2, bolt.h - 4);
    }
    ctx.restore();
  }

  private renderPaddle(ctx: CanvasRenderingContext2D): void {
    const p = this.paddle;
    const blinkOff = p.invulnTimer > 0 && Math.floor(this.elapsed * 20) % 2 === 0;
    if (blinkOff) return;

    ctx.save();
    const cx = p.x + p.w * 0.5;
    const cy = p.y + p.h * 0.5;
    ctx.translate(cx, cy);
    ctx.scale(p.squashX, p.squashY);

    const accent = this.laserTimer > 0 ? '#FB3B6B' : this.wideTimer > 0 ? '#A3E635' : '#22D3EE';

    // Crisp outer glow halo
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.rect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Main paddle chassis
    ctx.fillStyle = p.hitFlash > 0.1 ? '#FFFFFF' : '#0F172A';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    this.strokeFillChamferedRect(ctx, -p.w * 0.5, -p.h * 0.5, p.w, p.h, 6);

    // Core energy bar
    ctx.fillStyle = accent;
    ctx.fillRect(-p.w * 0.32, -3, p.w * 0.64, 6);

    // White specular highlight along top edge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillRect(-p.w * 0.36, -p.h * 0.5 + 2, p.w * 0.72, 2);

    // Laser emitter barrels when Laser power-up active
    if (this.laserTimer > 0) {
      ctx.fillStyle = '#FB3B6B';
      ctx.fillRect(-p.w * 0.5 + 8, -p.h * 0.5 - 8, 6, 9);
      ctx.fillRect(p.w * 0.5 - 14, -p.h * 0.5 - 8, 6, 9);
      ctx.fillStyle = '#FFF1F2';
      ctx.fillRect(-p.w * 0.5 + 10, -p.h * 0.5 - 9, 2, 4);
      ctx.fillRect(p.w * 0.5 - 12, -p.h * 0.5 - 9, 2, 4);
    }

    ctx.restore();

    // Launch aim chevron if ball is docked
    const stuckBall = this.balls.find((b) => b.stuckToPaddle);
    if (stuckBall && this.state === 'playing') {
      ctx.save();
      const pulse = 0.5 + Math.sin(this.elapsed * 7) * 0.35;
      ctx.strokeStyle = `rgba(34, 211, 238, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(stuckBall.x, stuckBall.y - 12);
      ctx.lineTo(stuckBall.x, stuckBall.y - 68);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  private renderBalls(ctx: CanvasRenderingContext2D): void {
    const isPlasma = this.plasmaTimer > 0;
    const trailColor = isPlasma ? '#C084FC' : '#22D3EE';

    for (const ball of this.balls) {
      // Motion trail from ring buffer
      if (!ball.stuckToPaddle && ball.trailCount > 1) {
        const len = ball.trail.length;
        for (let i = 0; i < ball.trailCount; i++) {
          const idx = (ball.trailIdx - 1 - i + len) % len;
          const pt = ball.trail[idx];
          const t = 1 - i / ball.trailCount;
          ctx.fillStyle = trailColor;
          ctx.globalAlpha = t * 0.34;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, ball.radius * (0.35 + t * 0.6), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Fast luminous halo + core orb
      ctx.save();
      ctx.fillStyle = trailColor;
      ctx.globalAlpha = isPlasma ? 0.32 : 0.24;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius * (isPlasma ? 2.1 : 1.75), 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = isPlasma ? '#E9D5FF' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = trailColor;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderShatters(ctx: CanvasRenderingContext2D): void {
    for (const s of this.shatters) {
      if (!s.active) continue;
      const alpha = clamp(s.life / s.maxLife, 0, 1);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = s.color;
      ctx.fillRect(-s.w * 0.5, -s.h * 0.5, s.w, s.h);
      ctx.restore();
    }
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D): void {
    for (const w of this.shockwaves) {
      if (!w.active) continue;
      const alpha = clamp(w.life / w.maxLife, 0, 1);
      ctx.save();
      ctx.strokeStyle = w.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 3 * alpha + 1;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.shape === 'spark') {
        ctx.fillRect(p.x - p.size * 0.7, p.y - p.size * 0.35, p.size * 1.4, p.size * 0.7);
      } else {
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      }
    }
    ctx.globalAlpha = 1;
  }

  private renderFloatingScores(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of this.floatingScores) {
      const alpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(14 * f.scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#060811';
      ctx.fillText(f.text, f.x + 1.5, f.y + 1.5);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  private fillChamferedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    c: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
    ctx.fill();
  }

  private strokeFillChamferedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    c: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}
