import type { ChessComPlayer, ChessComGame, GameWithMeta } from '../types/chess';

const API_ROOT = 'https://api.chess.com/pub';

export class ChessComNotFoundError extends Error {
  constructor() {
    super('Player not found on chess.com');
    this.name = 'ChessComNotFoundError';
  }
}

export class ChessComApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ChessComApiError';
    this.status = status;
  }
}

/**
 * Accepts a plain username or a pasted profile URL
 * (https://www.chess.com/member/foo) and returns the username.
 */
export function sanitizeUsername(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/chess\.com\/(?:member|player)\/([^/?#]+)/i);
  const name = urlMatch ? urlMatch[1] : trimmed;
  return decodeURIComponent(name).replace(/^@/, '').trim();
}

/**
 * Try the chess.com public API directly first (it supports CORS), then fall
 * back to the local Express proxy. This means the app works even if the
 * local server is not running â€” the proxy is only a safety net.
 */
async function requestJson<T>(path: string): Promise<T> {
  const attempts = [`${API_ROOT}${path}`, `/api${path}`];
  let lastError: unknown = null;

  for (const url of attempts) {
    try {
      const response = await fetch(url, { headers: { Accept: 'application/json' } });
      if (response.status === 404) throw new ChessComNotFoundError();
      if (!response.ok) {
        throw new ChessComApiError(`chess.com responded with HTTP ${response.status}`, response.status);
      }
      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof ChessComNotFoundError) throw error;
      lastError = error;
    }
  }

  if (lastError instanceof ChessComApiError) throw lastError;
  throw new ChessComApiError('Could not reach the chess.com API. Check your internet connection and try again.');
}

function archivePath(archiveUrl: string): string {
  try {
    return new URL(archiveUrl).pathname.replace(/^\/pub/, '');
  } catch {
    return archiveUrl.replace(API_ROOT, '');
  }
}

export async function fetchPlayer(username: string): Promise<ChessComPlayer> {
  return requestJson<ChessComPlayer>(`/player/${encodeURIComponent(username.toLowerCase())}`);
}

export async function fetchArchives(username: string): Promise<string[]> {
  const data = await requestJson<{ archives?: string[] }>(`/player/${encodeURIComponent(username.toLowerCase())}/games/archives`);
  return data.archives ?? [];
}

export async function fetchGamesByArchive(archiveUrl: string): Promise<ChessComGame[]> {
  const data = await requestJson<{ games?: ChessComGame[] }>(archivePath(archiveUrl));
  return data.games ?? [];
}

export async function fetchMonthlyGames(username: string, year: number, month: number): Promise<ChessComGame[]> {
  return fetchGamesByArchive(`${API_ROOT}/player/${encodeURIComponent(username.toLowerCase())}/games/${year}/${String(month).padStart(2, '0')}`);
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;

  async function worker(): Promise<void> {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await mapper(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Fetch recent standard-chess games with month metadata, newest first.
 * Calls `onPartial` whenever another month has finished loading so the UI
 * can show games as they arrive.
 */
export async function fetchAllGamesWithMeta(
  username: string,
  limitMonths = 12,
  onPartial?: (games: GameWithMeta[]) => void,
): Promise<GameWithMeta[]> {
  const archives = await fetchArchives(username);
  const recentArchives = archives.slice(-limitMonths);
  const allGames: GameWithMeta[] = [];

  if (recentArchives.length === 0 && onPartial) onPartial([]);

  await mapWithConcurrency(recentArchives, 4, async (archiveUrl) => {
    const urlParts = archiveUrl.split('/');
    const year = urlParts[urlParts.length - 2] ?? '';
    const month = urlParts[urlParts.length - 1] ?? '';

    try {
      const games = await fetchGamesByArchive(archiveUrl);
      for (const game of games) {
        // Skip variants (960, bughouse, etc.) â€” the review board assumes standard chess.
        if (game.rules && game.rules !== 'chess') continue;
        allGames.push({ ...game, archiveUrl, month, year });
      }
      if (onPartial) {
        onPartial([...allGames].sort((a, b) => b.end_time - a.end_time));
      }
    } catch (error) {
      if (error instanceof ChessComNotFoundError) return;
      console.warn(`Failed to fetch archive ${archiveUrl}`, error);
    }
  });

  return allGames.sort((a, b) => b.end_time - a.end_time);
}


