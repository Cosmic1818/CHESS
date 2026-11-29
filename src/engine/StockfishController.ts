import { Chess } from 'chess.js';
import type { EngineScore, EngineTelemetry, PrincipalVariation } from '../types/chess';

const STOCKFISH_WORKER_PATH = '/engine/stockfish-19-lite-single.js';

export interface AnalyzeOptions {
  movetime?: number;
  depth?: number;
  multiPv?: number;
  onUpdate?: (telemetry: EngineTelemetry) => void;
}

interface RawPvEntry {
  multipv: number;
  depth: number;
  seldepth: number;
  score: EngineScore;
  uciMoves: string[];
}

interface ActiveOptionState {
  multiPv: number;
  limitStrength: boolean;
  uciElo: number;
  skillLevel: number;
}

/**
 * Converts a sequence of UCI moves from a starting FEN into formatted SAN notation.
 */
export function uciLineToSan(
  fen: string,
  uciMoves: string[],
  maxPlies = 8
): { sanMoves: string[]; sanLine: string } {
  const chess = new Chess(fen);
  const sanMoves: string[] = [];
  const parts: string[] = [];
  let moveNum = chess.moveNumber();
  let turn = chess.turn();

  const limit = Math.min(uciMoves.length, maxPlies);
  for (let i = 0; i < limit; i++) {
    const uci = uciMoves[i];
    if (!uci || uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const moved = chess.move({ from, to, promotion });
      if (!moved) break;
      sanMoves.push(moved.san);
      if (turn === 'w') {
        parts.push(`${moveNum}. ${moved.san}`);
      } else {
        if (i === 0) {
          parts.push(`${moveNum}... ${moved.san}`);
        } else {
          parts.push(moved.san);
        }
        moveNum += 1;
      }
      turn = chess.turn();
    } catch {
      break;
    }
  }

  return { sanMoves, sanLine: parts.join(' ') };
}

/**
 * Converts a single UCI move on a FEN into SAN.
 */
export function uciMoveToSan(fen: string, uci: string): string | null {
  if (!uci || uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const moved = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    return moved ? moved.san : null;
  } catch {
    return null;
  }
}

/**
 * Formats an EngineScore (White perspective) into standard display string (+1.4, -0.3, M3, -M2).
 */
export function formatScore(score: EngineScore | null | undefined): string {
  if (!score) return '0.0';
  if (score.type === 'mate') {
    if (score.value === 0) return '#';
    return score.value > 0 ? `M${score.value}` : `-M${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  const sign = pawns > 0.04 ? '+' : '';
  return `${sign}${pawns.toFixed(1)}`;
}

/**
 * Converts EngineScore (White perspective) to numeric centipawns for CPL math.
 */
export function scoreToCentipawns(score: EngineScore): number {
  if (score.type === 'cp') return score.value;
  if (score.value > 0) return 10000 - Math.min(score.value, 50) * 100;
  if (score.value < 0) return -10000 + Math.min(Math.abs(score.value), 50) * 100;
  return 0;
}

/**
 * Single-Worker Serialized UCI Controller for genuine Stockfish 19 Lite WASM.
 *
 * Designed for smooth Android & desktop execution:
 * - Strict async mutex queue guarantees zero UCI stop/bestmove race conditions.
 * - Keeps WASM memory lean (16 MB Hash) so mobile devices never stutter or OOM.
 * - Safety timeouts guarantee the UI can never hang in "Thinking...".
 * - Defers SAN conversion to throttled UI snapshots (~4Hz) for 60fps rendering.
 */
export class StockfishController {
  private worker: Worker | null = null;
  private isReady = false;
  private readyPromise: Promise<void> | null = null;
  private engineName = 'Stockfish 19 Lite WASM';
  private listeners = new Set<(line: string) => void>();
  private terminated = false;

  // Strict serialization queue & cancellation tracking
  private queue: Promise<void> = Promise.resolve();
  private latestRequestId = 0;
  private abortCurrentSearch: (() => void) | null = null;

  // Track last-applied UCI options to avoid redundant hash resets
  private appliedOptions: ActiveOptionState = {
    multiPv: 1,
    limitStrength: false,
    uciElo: 3190,
    skillLevel: 20,
  };

  constructor(private readonly label = 'engine') {}

  async init(): Promise<void> {
    if (this.terminated) {
      throw new Error('StockfishController was terminated.');
    }
    if (this.isReady) return;
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      try {
        const worker = new Worker(STOCKFISH_WORKER_PATH);
        this.worker = worker;

        let uciOk = false;
        const timeout = window.setTimeout(() => {
          if (!this.isReady) {
            reject(new Error(`Stockfish (${this.label}) initialization timed out.`));
          }
        }, 18000);

        worker.onerror = (err) => {
          window.clearTimeout(timeout);
          reject(new Error(`Stockfish worker error: ${err.message || 'Failed to load WASM'}`));
        };

        worker.onmessage = (ev: MessageEvent) => {
          const raw = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
          const lines = raw.split(/\r?\n/);
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;

            if (trimmed.startsWith('id name ')) {
              this.engineName = trimmed.replace('id name ', '').trim();
            }

            if (trimmed === 'uciok' && !uciOk) {
              uciOk = true;
              // Keep hash compact (16 MB) for fast, low-memory Android WASM execution
              this.send('setoption name Hash value 16');
              this.send('setoption name MultiPV value 1');
              this.send('setoption name UCI_LimitStrength value false');
              this.send('setoption name Skill Level value 20');
              this.send('isready');
            } else if (trimmed === 'readyok' && !this.isReady) {
              this.isReady = true;
              window.clearTimeout(timeout);
              resolve();
            }

            if (this.listeners.size > 0) {
              this.listeners.forEach((fn) => fn(trimmed));
            }
          }
        };

        this.send('uci');
      } catch (err) {
        reject(err);
      }
    });

    return this.readyPromise;
  }

  getEngineName(): string {
    return this.engineName;
  }

  private send(command: string): void {
    if (!this.worker || this.terminated) return;
    this.worker.postMessage(command);
  }

  /**
   * Immediately interrupts any running search and invalidates queued older searches.
   */
  stop(): void {
    this.latestRequestId += 1;
    this.abortCurrentSearch?.();
  }

  private waitForReady(timeoutMs = 5000): Promise<void> {
    if (!this.worker || this.terminated) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.listeners.delete(handler);
        resolve();
      };
      const timer = window.setTimeout(done, timeoutMs);
      const handler = (line: string) => {
        if (line === 'readyok') done();
      };
      this.listeners.add(handler);
      this.send('isready');
    });
  }

  private async applyOptionsIfChanged(next: ActiveOptionState): Promise<void> {
    let changed = false;

    if (next.multiPv !== this.appliedOptions.multiPv) {
      this.send(`setoption name MultiPV value ${next.multiPv}`);
      changed = true;
    }
    if (next.limitStrength !== this.appliedOptions.limitStrength) {
      this.send(`setoption name UCI_LimitStrength value ${next.limitStrength ? 'true' : 'false'}`);
      changed = true;
    }
    if (next.limitStrength && next.uciElo !== this.appliedOptions.uciElo) {
      this.send(`setoption name UCI_Elo value ${next.uciElo}`);
      changed = true;
    }
    if (next.skillLevel !== this.appliedOptions.skillLevel) {
      this.send(`setoption name Skill Level value ${next.skillLevel}`);
      changed = true;
    }

    this.appliedOptions = { ...next };
    if (changed) {
      await this.waitForReady();
    }
  }

  /**
   * Enqueues a serialized engine task. Any older in-flight search is stopped first
   * and awaited until its `bestmove` drains cleanly before the new task begins.
   */
  private enqueue<T>(
    preempt: boolean,
    fallbackValue: T,
    runner: (requestId: number) => Promise<T>
  ): Promise<T> {
    const requestId = ++this.latestRequestId;
    if (preempt) {
      this.abortCurrentSearch?.();
    }

    const taskPromise = this.queue.then(async () => {
      if (this.terminated || (preempt && requestId !== this.latestRequestId)) {
        return fallbackValue;
      }
      await this.init();
      if (this.terminated || (preempt && requestId !== this.latestRequestId)) {
        return fallbackValue;
      }
      return runner(requestId);
    });

    // Keep queue chain alive regardless of rejection
    this.queue = taskPromise.then(
      () => undefined,
      () => undefined
    );

    return taskPromise;
  }

  private createEmptyTelemetry(): EngineTelemetry {
    return {
      depth: 0,
      seldepth: 0,
      nodes: 0,
      nps: 0,
      timeMs: 0,
      pvs: [],
      bestMoveUci: null,
      engineName: this.engineName,
      isSearching: false,
    };
  }

  /**
   * Runs a full MultiPV analysis on a FEN at uncapped GM strength.
   * Serialized to prevent UCI races; aborts smoothly if a newer request arrives.
   */
  async analyzePosition(
    fen: string,
    options: AnalyzeOptions = {}
  ): Promise<EngineTelemetry> {
    const empty = this.createEmptyTelemetry();

    return this.enqueue(true, empty, async (requestId) => {
      const multiPv = options.multiPv ?? 3;
      const movetime = options.movetime ?? 750;
      const targetDepth = options.depth;

      let turnMultiplier = 1;
      try {
        const chess = new Chess(fen);
        if (chess.isGameOver()) return empty;
        turnMultiplier = chess.turn() === 'w' ? 1 : -1;
      } catch {
        return empty;
      }

      await this.applyOptionsIfChanged({
        multiPv,
        limitStrength: false,
        uciElo: 3190,
        skillLevel: 20,
      });

      if (this.terminated || requestId !== this.latestRequestId) {
        return empty;
      }

      const rawPvMap = new Map<number, RawPvEntry>();
      let depth = 0;
      let seldepth = 0;
      let nodes = 0;
      let nps = 0;
      let timeMs = 0;
      let bestMoveUci: string | null = null;

      const buildSnapshot = (isSearching: boolean, convertSan: boolean): EngineTelemetry => {
        const entries = Array.from(rawPvMap.values()).sort((a, b) => a.multipv - b.multipv);
        const pvs: PrincipalVariation[] = entries.map((e) => {
          if (!convertSan) {
            return {
              multipv: e.multipv,
              depth: e.depth,
              seldepth: e.seldepth,
              score: e.score,
              uciMoves: e.uciMoves,
              sanMoves: [],
              sanLine: '',
            };
          }
          const { sanMoves, sanLine } = uciLineToSan(fen, e.uciMoves, 8);
          return {
            multipv: e.multipv,
            depth: e.depth,
            seldepth: e.seldepth,
            score: e.score,
            uciMoves: e.uciMoves,
            sanMoves,
            sanLine,
          };
        });

        return {
          depth,
          seldepth,
          nodes,
          nps,
          timeMs,
          pvs,
          bestMoveUci: bestMoveUci || pvs[0]?.uciMoves[0] || null,
          engineName: this.engineName,
          isSearching,
        };
      };

      return new Promise<EngineTelemetry>((resolve) => {
        let settled = false;
        let lastEmit = 0;
        let stopSent = false;

        const cleanupAndResolve = (bestMove: string | null) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(safetyTimer);
          this.listeners.delete(onLine);
          if (this.abortCurrentSearch === requestAbort) {
            this.abortCurrentSearch = null;
          }
          if (bestMove && bestMove !== '(none)') {
            bestMoveUci = bestMove;
          }
          const isStillLatest = requestId === this.latestRequestId && !this.terminated;
          const finalSnap = buildSnapshot(false, isStillLatest && (Boolean(options.onUpdate) || multiPv > 1));
          if (isStillLatest && options.onUpdate) {
            options.onUpdate(finalSnap);
          }
          resolve(finalSnap);
        };

        const requestAbort = () => {
          if (settled || stopSent) return;
          stopSent = true;
          this.send('stop');
          // Wait briefly for Stockfish's bestmove drain, then force resolve if unresponsive
          window.setTimeout(() => cleanupAndResolve(null), 1200);
        };

        const safetyMs = Math.max(movetime + 3500, 6500);
        const safetyTimer = window.setTimeout(() => {
          if (!settled) {
            if (!stopSent) {
              stopSent = true;
              this.send('stop');
            }
            window.setTimeout(() => cleanupAndResolve(bestMoveUci), 600);
          }
        }, safetyMs);

        const onLine = (line: string) => {
          if (line.startsWith('bestmove ')) {
            const best = line.split(/\s+/)[1] || null;
            cleanupAndResolve(best);
            return;
          }

          if (stopSent || requestId !== this.latestRequestId) return;

          if (line.startsWith('info ') && line.includes(' pv ')) {
            const parsed = this.parseRawInfoLine(line, turnMultiplier);
            if (parsed) {
              if (parsed.depth >= depth) depth = parsed.depth;
              if (parsed.seldepth > seldepth) seldepth = parsed.seldepth;
              if (parsed.nodes) nodes = parsed.nodes;
              if (parsed.nps) nps = parsed.nps;
              if (parsed.timeMs) timeMs = parsed.timeMs;

              rawPvMap.set(parsed.pv.multipv, parsed.pv);
              if (parsed.pv.multipv === 1 && parsed.pv.uciMoves[0]) {
                bestMoveUci = parsed.pv.uciMoves[0];
              }

              if (options.onUpdate) {
                const now = performance.now();
                if (now - lastEmit >= 260) {
                  lastEmit = now;
                  options.onUpdate(buildSnapshot(true, true));
                }
              }
            }
          }
        };

        this.abortCurrentSearch = requestAbort;
        this.listeners.add(onLine);
        this.send(`position fen ${fen}`);
        if (targetDepth) {
          this.send(`go depth ${targetDepth}`);
        } else {
          this.send(`go movetime ${movetime}`);
        }
      });
    });
  }

  /**
   * Computes an opponent reply calibrated to the requested Elo (400 to 3200+ uncapped).
   * Strictly serialized on the same worker and guarded by a safety timeout.
   */
  async getBotMove(fen: string, elo: number, isMobile = false): Promise<string | null> {
    return this.enqueue(true, null, async (requestId) => {
      try {
        const chess = new Chess(fen);
        if (chess.isGameOver()) return null;
      } catch {
        return null;
      }

      const isUncapped = elo >= 3200;
      const clampedUciElo = Math.max(1320, Math.min(3190, Math.round(elo)));
      const skillLevel = isUncapped
        ? 20
        : elo < 1320
          ? Math.max(0, Math.min(3, Math.floor((elo - 400) / 260)))
          : 20;

      await this.applyOptionsIfChanged({
        multiPv: 1,
        limitStrength: !isUncapped,
        uciElo: clampedUciElo,
        skillLevel,
      });

      if (this.terminated || requestId !== this.latestRequestId) {
        return null;
      }

      const maxMoveTime = isMobile ? 420 : 620;
      let goCmd = `go movetime ${maxMoveTime}`;
      if (elo < 650) {
        goCmd = 'go depth 1';
      } else if (elo < 950) {
        goCmd = 'go depth 2';
      } else if (elo < 1180) {
        goCmd = 'go depth 3';
      } else if (elo < 1320) {
        goCmd = 'go depth 4';
      } else if (!isUncapped) {
        const scaled = Math.round(160 + ((elo - 1320) / (3190 - 1320)) * (maxMoveTime - 160));
        goCmd = `go movetime ${scaled}`;
      }

      return new Promise<string | null>((resolve) => {
        let settled = false;
        let stopSent = false;
        let fallbackBest: string | null = null;

        const finish = (best: string | null) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(safetyTimer);
          this.listeners.delete(onLine);
          if (this.abortCurrentSearch === requestAbort) {
            this.abortCurrentSearch = null;
          }
          if (requestId !== this.latestRequestId || this.terminated) {
            resolve(null);
            return;
          }
          const finalMove = best && best !== '(none)' ? best : fallbackBest;
          resolve(finalMove);
        };

        const requestAbort = () => {
          if (settled || stopSent) return;
          stopSent = true;
          this.send('stop');
          window.setTimeout(() => finish(null), 1000);
        };

        const safetyTimer = window.setTimeout(() => {
          if (!settled) {
            if (!stopSent) {
              stopSent = true;
              this.send('stop');
            }
            window.setTimeout(() => finish(fallbackBest), 600);
          }
        }, 5500);

        const onLine = (line: string) => {
          if (line.startsWith('bestmove ')) {
            const best = line.split(/\s+/)[1] || null;
            finish(best);
            return;
          }
          if (!stopSent && line.startsWith('info ') && line.includes(' pv ')) {
            const pvIdx = line.indexOf(' pv ');
            const firstMove = line.slice(pvIdx + 4).trim().split(/\s+/)[0];
            if (firstMove && firstMove.length >= 4) {
              fallbackBest = firstMove;
            }
          }
        };

        this.abortCurrentSearch = requestAbort;
        this.listeners.add(onLine);
        this.send(`position fen ${fen}`);
        this.send(goCmd);
      });
    });
  }

  private parseRawInfoLine(
    line: string,
    turnMultiplier: number
  ): {
    depth: number;
    seldepth: number;
    nodes: number;
    nps: number;
    timeMs: number;
    pv: RawPvEntry;
  } | null {
    const pvIndex = line.indexOf(' pv ');
    if (pvIndex === -1) return null;

    const header = line.slice(0, pvIndex);
    const pvStr = line.slice(pvIndex + 4).trim();
    const uciMoves = pvStr.split(/\s+/).filter(Boolean);
    if (uciMoves.length === 0) return null;

    const depthMatch = header.match(/\bdepth (\d+)/);
    const scoreMatch = header.match(/\bscore (cp|mate) (-?\d+)/);
    if (!depthMatch || !scoreMatch) return null;

    const seldepthMatch = header.match(/\bseldepth (\d+)/);
    const multipvMatch = header.match(/\bmultipv (\d+)/);
    const nodesMatch = header.match(/\bnodes (\d+)/);
    const npsMatch = header.match(/\bnps (\d+)/);
    const timeMatch = header.match(/\btime (\d+)/);

    const depth = Number(depthMatch[1]);
    const seldepth = seldepthMatch ? Number(seldepthMatch[1]) : depth;
    const multipv = multipvMatch ? Number(multipvMatch[1]) : 1;
    const scoreType = scoreMatch[1] as 'cp' | 'mate';
    const rawScore = Number(scoreMatch[2]);

    return {
      depth,
      seldepth,
      nodes: nodesMatch ? Number(nodesMatch[1]) : 0,
      nps: npsMatch ? Number(npsMatch[1]) : 0,
      timeMs: timeMatch ? Number(timeMatch[1]) : 0,
      pv: {
        multipv,
        depth,
        seldepth,
        score: {
          type: scoreType,
          value: rawScore * turnMultiplier,
        },
        uciMoves,
      },
    };
  }

  terminate(): void {
    this.terminated = true;
    this.latestRequestId += 1;
    this.abortCurrentSearch = null;
    this.listeners.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.isReady = false;
  }
}
