import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BALL_RADIUS,
  Ball,
  MAX_BALLS,
  Paddle,
} from './types';

export interface BounceResult {
  vx: number;
  vy: number;
  speed: number;
  hitNorm: number;
}

export interface RectHit {
  hit: boolean;
  nx: number;
  ny: number;
  overlapX: number;
  overlapY: number;
}

export const MIN_BALL_SPEED = 430;
export const MAX_BALL_SPEED = 780;
export const MAX_PADDLE_BOUNCE_ANGLE = (66 * Math.PI) / 180; // radians from vertical

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function baseBallSpeedForStage(stage: number): number {
  // Smooth progressive ramp across stages while staying crisp and playable
  return clamp(460 + (stage - 1) * 18, MIN_BALL_SPEED, 690);
}

/**
 * Computes responsive paddle reflection with positional angle control
 * and paddle velocity spin ("English").
 */
export function computePaddleBounce(
  ballX: number,
  paddle: Pick<Paddle, 'x' | 'w' | 'vx'>,
  currentSpeed: number,
  maxSpeed: number = MAX_BALL_SPEED
): BounceResult {
  const paddleCenter = paddle.x + paddle.w * 0.5;
  const hitNorm = clamp((ballX - paddleCenter) / (paddle.w * 0.5), -1, 1);

  // Subtle nonlinear curve gives crisp center control and sharp corner cuts
  const curvedHit = Math.sign(hitNorm) * Math.pow(Math.abs(hitNorm), 0.92);
  const spinOffset = clamp(paddle.vx / 950, -0.35, 0.35) * 0.28;
  const angle = clamp(
    curvedHit * MAX_PADDLE_BOUNCE_ANGLE + spinOffset,
    -MAX_PADDLE_BOUNCE_ANGLE,
    MAX_PADDLE_BOUNCE_ANGLE
  );

  // Slight edge-strike speed reward
  const speedBoost = Math.abs(hitNorm) > 0.65 ? 1.022 : 1.006;
  const speed = clamp(currentSpeed * speedBoost, MIN_BALL_SPEED, maxSpeed);

  return {
    vx: Math.sin(angle) * speed,
    vy: -Math.cos(angle) * speed,
    speed,
    hitNorm,
  };
}

/**
 * Prevents flat horizontal infinite-bounce loops by ensuring a minimum vertical component.
 */
export function enforceMinimumVerticalVelocity(
  vx: number,
  vy: number,
  speed: number,
  minRatio: number = 0.24
): { vx: number; vy: number } {
  const mag = Math.hypot(vx, vy) || 1;
  let nx = vx / mag;
  let ny = vy / mag;

  if (Math.abs(ny) < minRatio) {
    const signY = ny === 0 ? -1 : Math.sign(ny);
    const signX = nx === 0 ? 1 : Math.sign(nx);
    ny = signY * minRatio;
    nx = signX * Math.sqrt(Math.max(0.01, 1 - ny * ny));
  }

  return {
    vx: nx * speed,
    vy: ny * speed,
  };
}

/**
 * Circle vs axis-aligned rectangle intersection with clean surface normal.
 */
export function intersectCircleRect(
  cx: number,
  cy: number,
  radius: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): RectHit {
  const closestX = clamp(cx, rx, rx + rw);
  const closestY = clamp(cy, ry, ry + rh);
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq > radius * radius) {
    return { hit: false, nx: 0, ny: 0, overlapX: 0, overlapY: 0 };
  }

  // If center is strictly inside the rect, push out along shallowest axis
  if (dx === 0 && dy === 0) {
    const leftPen = cx - rx;
    const rightPen = rx + rw - cx;
    const topPen = cy - ry;
    const bottomPen = ry + rh - cy;
    const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
    if (minPen === topPen) return { hit: true, nx: 0, ny: -1, overlapX: 0, overlapY: topPen + radius };
    if (minPen === bottomPen) return { hit: true, nx: 0, ny: 1, overlapX: 0, overlapY: bottomPen + radius };
    if (minPen === leftPen) return { hit: true, nx: -1, ny: 0, overlapX: leftPen + radius, overlapY: 0 };
    return { hit: true, nx: 1, ny: 0, overlapX: rightPen + radius, overlapY: 0 };
  }

  const dist = Math.sqrt(distSq);
  const pen = radius - dist;

  if (Math.abs(dx) > Math.abs(dy)) {
    const nx = Math.sign(dx);
    return { hit: true, nx, ny: 0, overlapX: pen, overlapY: 0 };
  }
  const ny = Math.sign(dy);
  return { hit: true, nx: 0, ny, overlapX: 0, overlapY: pen };
}

/**
 * Splits active balls into fanned multi-ball triplets up to MAX_BALLS.
 */
export function spawnMultiBalls(
  existingBalls: Ball[],
  nextIdFn: () => number,
  maxBalls: number = MAX_BALLS
): Ball[] {
  if (existingBalls.length === 0 || existingBalls.length >= maxBalls) {
    return [];
  }

  const created: Ball[] = [];
  const spreadAngles = [-0.36, 0.36]; // ~ +/- 20.6 degrees

  for (const src of existingBalls) {
    const baseAngle = src.stuckToPaddle
      ? -Math.PI * 0.5
      : Math.atan2(src.vy, src.vx);
    const speed = Math.max(src.speed, MIN_BALL_SPEED);

    for (const delta of spreadAngles) {
      if (existingBalls.length + created.length >= maxBalls) break;
      const angle = baseAngle + delta;
      const fixed = enforceMinimumVerticalVelocity(
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        speed
      );
      created.push({
        id: nextIdFn(),
        x: clamp(src.x, BALL_RADIUS + 4, ARENA_WIDTH - BALL_RADIUS - 4),
        y: clamp(src.y, BALL_RADIUS + 4, ARENA_HEIGHT - BALL_RADIUS - 20),
        vx: fixed.vx,
        vy: fixed.vy,
        radius: src.radius,
        speed,
        stuckToPaddle: false,
        stuckOffset: 0,
        trail: Array.from({ length: 12 }, () => ({ x: src.x, y: src.y })),
        trailIdx: 0,
        trailCount: 0,
      });
    }
    if (existingBalls.length + created.length >= maxBalls) break;
  }

  return created;
}

/**
 * Combo multiplier & score calculation:
 * 1x base, +1x every 4 consecutive hits, capped at 8x.
 */
export function getComboMultiplier(combo: number): number {
  if (combo <= 1) return 1;
  return clamp(1 + Math.floor((combo - 1) / 4), 1, 8);
}

export function calculateBrickScore(basePoints: number, combo: number): number {
  return Math.round(basePoints * getComboMultiplier(combo));
}
