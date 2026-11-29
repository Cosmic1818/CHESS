import { uciLineToSan } from '../engine/StockfishController';
import type {
  CloudEvalData,
  EngineScore,
  OpeningExplorerData,
  TablebaseData,
} from '../types/chess';

const cloudEvalCache = new Map<string, CloudEvalData | null>();
const explorerCache = new Map<string, OpeningExplorerData | null>();
const tablebaseCache = new Map<string, TablebaseData | null>();

/**
 * Counts the total number of pieces currently on the board from a FEN string.
 */
export function countPieces(fen: string): number {
  const placement = fen.split(' ')[0] || '';
  let count = 0;
  for (const ch of placement) {
    if (/[pnbrqkPNBRQK]/.test(ch)) count += 1;
  }
  return count;
}

/**
 * Lichess Cloud Eval API (free, no API key): returns depth 40+ cached evaluations.
 */
export async function fetchLichessCloudEval(
  fen: string,
  signal?: AbortSignal
): Promise<CloudEvalData | null> {
  if (cloudEvalCache.has(fen)) {
    return cloudEvalCache.get(fen) ?? null;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }

  try {
    const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=3`;
    const res = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
    });

    if (res.status === 404) {
      cloudEvalCache.set(fen, null);
      return null;
    }
    if (!res.ok) return null;

    const raw = (await res.json()) as {
      fen?: string;
      depth?: number;
      knodes?: number;
      pvs?: Array<{ moves?: string; cp?: number; mate?: number }>;
    };

    if (!raw || !Array.isArray(raw.pvs) || raw.pvs.length === 0) {
      cloudEvalCache.set(fen, null);
      return null;
    }

    const pvs = raw.pvs.map((pv) => {
      const moves = pv.moves || '';
      const uciArr = moves.split(/\s+/).filter(Boolean);
      const { sanLine } = uciLineToSan(fen, uciArr, 8);
      // Lichess Cloud Eval already reports scores from White's perspective!
      const score: EngineScore =
        typeof pv.mate === 'number'
          ? { type: 'mate', value: pv.mate }
          : { type: 'cp', value: pv.cp ?? 0 };
      return { moves, sanLine, score };
    });

    const data: CloudEvalData = {
      fen: raw.fen || fen,
      depth: raw.depth ?? 0,
      knodes: raw.knodes ?? 0,
      pvs,
    };

    cloudEvalCache.set(fen, data);
    return data;
  } catch {
    return null;
  }
}

/**
 * Lichess Masters Opening Explorer API (free, no API key): ECO, opening name, master W/D/L stats.
 */
export async function fetchOpeningExplorer(
  fen: string,
  signal?: AbortSignal
): Promise<OpeningExplorerData | null> {
  if (explorerCache.has(fen)) {
    return explorerCache.get(fen) ?? null;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }

  try {
    const url = `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}`;
    const res = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
    });

    if (!res.ok) return null;

    const raw = (await res.json()) as {
      opening?: { eco?: string; name?: string } | null;
      white?: number;
      draws?: number;
      black?: number;
      moves?: Array<{
        uci: string;
        san: string;
        white: number;
        draws: number;
        black: number;
        averageRating: number;
      }>;
    };

    const data: OpeningExplorerData = {
      eco: raw.opening?.eco ?? null,
      name: raw.opening?.name ?? null,
      white: raw.white ?? 0,
      draws: raw.draws ?? 0,
      black: raw.black ?? 0,
      moves: Array.isArray(raw.moves) ? raw.moves.slice(0, 8) : [],
    };

    explorerCache.set(fen, data);
    return data;
  } catch {
    return null;
  }
}

/**
 * Lichess 7-Piece Syzygy Tablebase API (free, no API key): mathematically solved DTZ/WDL moves.
 */
export async function fetchSyzygyTablebase(
  fen: string,
  signal?: AbortSignal
): Promise<TablebaseData | null> {
  if (countPieces(fen) > 7) return null;
  if (tablebaseCache.has(fen)) {
    return tablebaseCache.get(fen) ?? null;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }

  try {
    const url = `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`;
    const res = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
    });

    if (!res.ok) return null;

    const raw = (await res.json()) as TablebaseData;
    if (!raw || typeof raw.category !== 'string') return null;

    const normalized: TablebaseData = {
      category: raw.category,
      dtz: raw.dtz ?? null,
      dtm: raw.dtm ?? null,
      checkmate: Boolean(raw.checkmate),
      stalemate: Boolean(raw.stalemate),
      insufficient_material: Boolean(raw.insufficient_material),
      moves: Array.isArray(raw.moves) ? raw.moves.slice(0, 8) : [],
    };

    tablebaseCache.set(fen, normalized);
    return normalized;
  } catch {
    return null;
  }
}
