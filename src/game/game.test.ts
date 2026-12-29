import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBrickScore,
  computePaddleBounce,
  enforceMinimumVerticalVelocity,
  getComboMultiplier,
  intersectCircleRect,
  MAX_BALL_SPEED,
  MIN_BALL_SPEED,
  spawnMultiBalls,
} from './physics';
import {
  buildStage,
  countClearableBricks,
  getBossArchetypeForStage,
  isBossStage,
} from './levels';
import {
  DEFAULT_LEADERBOARD,
  insertLeaderboardScore,
  MAX_LEADERBOARD_ENTRIES,
  qualifiesForLeaderboard,
  validateCallsign,
} from './leaderboard';
import { BALL_RADIUS, Ball, MAX_BALLS } from './types';

test('paddle bounce deflects left, center, and right accurately with spin', () => {
  const paddle = { x: 400, w: 120, vx: 0 };

  // Center hit travels straight up
  const center = computePaddleBounce(460, paddle, 500);
  assert.ok(Math.abs(center.vx) < 1e-6);
  assert.ok(center.vy < 0);

  // Left edge hit travels up-left, right edge travels up-right
  const left = computePaddleBounce(410, paddle, 500);
  const right = computePaddleBounce(510, paddle, 500);
  assert.ok(left.vx < -100 && left.vy < 0);
  assert.ok(right.vx > 100 && right.vy < 0);

  // Moving paddle imparts English (spin)
  const spinRight = computePaddleBounce(460, { x: 400, w: 120, vx: 700 }, 500);
  assert.ok(spinRight.vx > 25);
  assert.ok(spinRight.speed >= MIN_BALL_SPEED && spinRight.speed <= MAX_BALL_SPEED);
});

test('enforceMinimumVerticalVelocity prevents flat horizontal traps', () => {
  const fixed = enforceMinimumVerticalVelocity(500, 5, 500, 0.25);
  const mag = Math.hypot(fixed.vx, fixed.vy);
  assert.ok(Math.abs(mag - 500) < 0.5);
  assert.ok(Math.abs(fixed.vy) >= 500 * 0.249);
});

test('circle-rect intersection returns accurate collision normal', () => {
  // Approaching from top
  const topHit = intersectCircleRect(120, 95, 8, 100, 100, 60, 24);
  assert.equal(topHit.hit, true);
  assert.equal(topHit.ny, -1);

  // Approaching from left
  const leftHit = intersectCircleRect(95, 112, 8, 100, 100, 60, 24);
  assert.equal(leftHit.hit, true);
  assert.equal(leftHit.nx, -1);

  // Clear miss
  const miss = intersectCircleRect(40, 40, 8, 100, 100, 60, 24);
  assert.equal(miss.hit, false);
});

test('spawnMultiBalls creates fanned triplets and respects MAX_BALLS cap', () => {
  let idCounter = 10;
  const baseBall: Ball = {
    id: 1,
    x: 450,
    y: 400,
    vx: 0,
    vy: -500,
    radius: BALL_RADIUS,
    speed: 500,
    stuckToPaddle: false,
    stuckOffset: 0,
    trail: [],
    trailIdx: 0,
    trailCount: 0,
  };

  const spawned = spawnMultiBalls([baseBall], () => ++idCounter);
  assert.equal(spawned.length, 2);
  assert.ok(spawned[0].vx < 0 && spawned[1].vx > 0);

  // Cap check
  const crowded = Array.from({ length: MAX_BALLS }, (_, i) => ({ ...baseBall, id: i + 1 }));
  assert.equal(spawnMultiBalls(crowded, () => ++idCounter).length, 0);
});

test('combo scoring scales up cleanly and caps at 8x', () => {
  assert.equal(getComboMultiplier(1), 1);
  assert.equal(getComboMultiplier(5), 2);
  assert.equal(getComboMultiplier(9), 3);
  assert.equal(getComboMultiplier(40), 8);
  assert.equal(calculateBrickScore(100, 5), 200);
});

test('boss stages trigger strictly every 5 stages with distinct archetypes', () => {
  assert.equal(isBossStage(1), false);
  assert.equal(isBossStage(4), false);
  assert.equal(isBossStage(5), true);
  assert.equal(isBossStage(10), true);
  assert.equal(isBossStage(15), true);
  assert.equal(isBossStage(16), false);

  assert.equal(getBossArchetypeForStage(5), 'aegis_prism');
  assert.equal(getBossArchetypeForStage(10), 'twin_vector');
  assert.equal(getBossArchetypeForStage(15), 'hyperion_lattice');

  const s1 = buildStage(1);
  assert.equal(s1.isBoss, false);
  assert.equal(s1.boss, null);
  assert.ok(countClearableBricks(s1.bricks) > 25);

  const s5 = buildStage(5);
  assert.equal(s5.isBoss, true);
  assert.ok(s5.boss !== null);
  assert.equal(s5.boss?.name, 'AEGIS PRISM');
  assert.ok((s5.boss?.hp ?? 0) > 20);
});

test('leaderboard validates callsigns, sorts descending, and trims to max capacity', () => {
  assert.equal(validateCallsign('   ').valid, false);
  assert.equal(validateCallsign('!!!').valid, false);
  const valid = validateCallsign(' neo_99 ');
  assert.equal(valid.valid, true);
  assert.equal(valid.cleaned, 'NEO_99');

  assert.equal(qualifiesForLeaderboard(0, DEFAULT_LEADERBOARD), false);
  assert.equal(qualifiesForLeaderboard(50000, DEFAULT_LEADERBOARD), true);

  let board = [...DEFAULT_LEADERBOARD];
  for (let i = 0; i < 6; i++) {
    const res = insertLeaderboardScore(board, {
      name: `PILOT${i}`,
      score: 12000 + i * 5000,
      stage: 4 + i,
      maxCombo: 10 + i,
    });
    board = res.entries;
  }

  assert.equal(board.length, MAX_LEADERBOARD_ENTRIES);
  assert.equal(board[0].name, 'PILOT5');
  assert.ok(board[0].score >= board[1].score);
});
