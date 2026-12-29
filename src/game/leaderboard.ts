import { LeaderboardEntry } from './types';

export const LEADERBOARD_STORAGE_KEY = 'prism_breaker_leaderboard_v1';
export const MAX_LEADERBOARD_ENTRIES = 8;

export const DEFAULT_LEADERBOARD: LeaderboardEntry[] = [
  {
    id: 'seed-1',
    name: 'VEX',
    score: 28400,
    stage: 10,
    maxCombo: 24,
    createdAt: '2026-01-12T18:00:00.000Z',
  },
  {
    id: 'seed-2',
    name: 'KAIRO',
    score: 19650,
    stage: 7,
    maxCombo: 19,
    createdAt: '2026-01-18T14:30:00.000Z',
  },
  {
    id: 'seed-3',
    name: 'NOVA',
    score: 14200,
    stage: 5,
    maxCombo: 15,
    createdAt: '2026-02-02T20:15:00.000Z',
  },
  {
    id: 'seed-4',
    name: 'RYU',
    score: 9850,
    stage: 4,
    maxCombo: 12,
    createdAt: '2026-02-11T11:40:00.000Z',
  },
  {
    id: 'seed-5',
    name: 'ECHO',
    score: 5400,
    stage: 2,
    maxCombo: 9,
    createdAt: '2026-02-19T09:10:00.000Z',
  },
];

export function sanitizeCallsign(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 10);
}

export function validateCallsign(raw: string): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = sanitizeCallsign(raw);
  if (cleaned.length === 0) {
    return { valid: false, cleaned, error: 'Enter a callsign (1–10 letters or numbers).' };
  }
  return { valid: true, cleaned };
}

export function sortLeaderboard(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.stage !== a.stage) return b.stage - a.stage;
      return b.maxCombo - a.maxCombo;
    })
    .slice(0, MAX_LEADERBOARD_ENTRIES);
}

export function qualifiesForLeaderboard(
  score: number,
  entries: LeaderboardEntry[]
): boolean {
  if (score <= 0) return false;
  if (entries.length < MAX_LEADERBOARD_ENTRIES) return true;
  const sorted = sortLeaderboard(entries);
  const lowest = sorted[sorted.length - 1];
  return score > lowest.score;
}

export function insertLeaderboardScore(
  entries: LeaderboardEntry[],
  candidate: { name: string; score: number; stage: number; maxCombo: number }
): { entries: LeaderboardEntry[]; insertedId: string } {
  const check = validateCallsign(candidate.name);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid callsign');
  }
  const insertedId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const nextEntry: LeaderboardEntry = {
    id: insertedId,
    name: check.cleaned,
    score: Math.max(0, Math.round(candidate.score)),
    stage: Math.max(1, Math.round(candidate.stage)),
    maxCombo: Math.max(0, Math.round(candidate.maxCombo)),
    createdAt: new Date().toISOString(),
  };
  return {
    entries: sortLeaderboard([...entries, nextEntry]),
    insertedId,
  };
}

export function loadLeaderboard(): LeaderboardEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return sortLeaderboard(DEFAULT_LEADERBOARD);
    }
    const raw = window.localStorage.getItem(LEADERBOARD_STORAGE_KEY);
    if (!raw) {
      return sortLeaderboard(DEFAULT_LEADERBOARD);
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return sortLeaderboard(DEFAULT_LEADERBOARD);
    }
    const validEntries = parsed.filter(
      (item): item is LeaderboardEntry =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.score === 'number' &&
        typeof item.stage === 'number'
    );
    return sortLeaderboard(validEntries);
  } catch {
    return sortLeaderboard(DEFAULT_LEADERBOARD);
  }
}

export function saveLeaderboard(entries: LeaderboardEntry[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(LEADERBOARD_STORAGE_KEY, JSON.stringify(sortLeaderboard(entries)));
  } catch {
    // Ignore storage quota or private mode failures safely
  }
}

export function getBestScore(entries: LeaderboardEntry[]): number {
  const sorted = sortLeaderboard(entries);
  return sorted.length > 0 ? sorted[0].score : 0;
}
