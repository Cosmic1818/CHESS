import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import {
  AlertTriangle,
  FlipVertical2,
  Lightbulb,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnalysisDock, type DockTab } from './components/AnalysisDock';
import { ChessBoard } from './components/ChessBoard';
import { ChessPieceSvg } from './components/ChessPieces';
import { EvalBar } from './components/EvalBar';
import { NewGameModal } from './components/NewGameModal';
import { PgnFenModal } from './components/PgnFenModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { StudyLibraryModal } from './components/StudyLibraryModal';
import {
  buildTier1HintClue,
  calculateAccuracy,
  chessAudio,
  computeCapturedPieces,
  describeHintPiece,
  describeMovePlainly,
  describeOpponentThreat,
  evaluatePlayerMove,
  type HintPieceInfo,
} from './coaching/tacticalCoach';
import {
  StockfishController,
  formatScore,
  uciMoveToSan,
} from './engine/StockfishController';
import {
  countPieces,
  fetchLichessCloudEval,
  fetchOpeningExplorer,
  fetchSyzygyTablebase,
} from './services/lichessApi';
import type {
  AnnotatedMove,
  BlunderAlert,
  BoardArrow,
  BoardThemeId,
  CloudEvalData,
  EngineScore,
  EngineTelemetry,
  OpeningExplorerData,
  PrincipalVariation,
  StudyPosition,
  TablebaseData,
} from './types/chess';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const EMPTY_TELEMETRY: EngineTelemetry = {
  depth: 0,
  seldepth: 0,
  nodes: 0,
  nps: 0,
  timeMs: 0,
  pvs: [],
  bestMoveUci: null,
  engineName: 'Stockfish 19 Lite WASM',
  isSearching: false,
};

function getGameResultText(chess: Chess): { title: string; subtitle: string } | null {
  if (chess.isCheckmate()) {
    const winner = chess.turn() === 'w' ? 'Black' : 'White';
    return { title: `${winner} wins by checkmate`, subtitle: 'Game complete' };
  }
  if (chess.isStalemate()) {
    return { title: 'Draw by stalemate', subtitle: 'No legal moves available' };
  }
  if (chess.isThreefoldRepetition()) {
    return { title: 'Draw by threefold repetition', subtitle: 'Position repeated three times' };
  }
  if (chess.isInsufficientMaterial()) {
    return { title: 'Draw by insufficient material', subtitle: 'Checkmate is no longer possible' };
  }
  if (chess.isDraw()) {
    return { title: 'Draw by 50-move rule', subtitle: 'Game complete' };
  }
  return null;
}

export default function App() {
  // Core Chess State
  const [initialFen, setInitialFen] = useState<string>(START_FEN);
  const [moves, setMoves] = useState<AnnotatedMove[]>([]);
  const [viewPly, setViewPly] = useState<number>(0);

  // Game Configuration
  const [playMode, setPlayMode] = useState<'vs-engine' | 'analysis'>('vs-engine');
  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [orientation, setOrientation] = useState<Color>('w');
  const [opponentElo, setOpponentElo] = useState<number>(1500);
  const [blunderGuardEnabled, setBlunderGuardEnabled] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [boardTheme, setBoardTheme] = useState<BoardThemeId>('walnut');
  const [activeStudy, setActiveStudy] = useState<StudyPosition | null>(null);

  // UI Navigation & Modals
  const [dockTab, setDockTab] = useState<DockTab>('coach');
  const [showStudyModal, setShowStudyModal] = useState<boolean>(false);
  const [showPgnModal, setShowPgnModal] = useState<boolean>(false);
  const [showNewGameModal, setShowNewGameModal] = useState<boolean>(false);

  // Engine Telemetry & Lichess Cloud Data
  const [engineReady, setEngineReady] = useState<boolean>(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<EngineTelemetry>(EMPTY_TELEMETRY);
  const [cloudEval, setCloudEval] = useState<CloudEvalData | null>(null);
  const [openingData, setOpeningData] = useState<OpeningExplorerData | null>(null);
  const [tablebaseData, setTablebaseData] = useState<TablebaseData | null>(null);
  const [botThinking, setBotThinking] = useState<boolean>(false);
  const [isEvaluatingMove, setIsEvaluatingMove] = useState<boolean>(false);

  // Coaching, Blunder Intervention & 3-Tier Hints
  const [blunderAlert, setBlunderAlert] = useState<BlunderAlert | null>(null);
  const [hintTier, setHintTier] = useState<0 | 1 | 2 | 3>(0);
  const [hintPieceInfo, setHintPieceInfo] = useState<HintPieceInfo | null>(null);
  const [hintClue, setHintClue] = useState<string | null>(null);
  const [hintOrigin, setHintOrigin] = useState<Square | null>(null);
  const [hintTarget, setHintTarget] = useState<Square | null>(null);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [hintContinuation, setHintContinuation] = useState<string | null>(null);
  const [previewArrow, setPreviewArrow] = useState<BoardArrow | null>(null);

  // Gemini GM Coach State
  const [gmExplanation, setGmExplanation] = useState<string | null>(null);
  const [gmError, setGmError] = useState<string | null>(null);
  const [gmLoading, setGmLoading] = useState<boolean>(false);

  // Single Serialized Stockfish 19 Worker (halves Android RAM usage & eliminates CPU contention)
  const engineRef = useRef<StockfishController | null>(null);
  const isMobileRef = useRef<boolean>(
    typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches ||
        (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 4) <= 4))
  );
  const preMoveCacheRef = useRef<{
    fen: string;
    score: EngineScore | null;
    pvs: PrincipalVariation[];
  } | null>(null);
  const sessionGenerationRef = useRef<number>(0);

  // Derived FENs
  const latestFen = useMemo(
    () => (moves.length > 0 ? moves[moves.length - 1].fenAfter : initialFen),
    [moves, initialFen]
  );

  const displayFen = useMemo(
    () => (viewPly === 0 ? initialFen : moves[viewPly - 1]?.fenAfter ?? latestFen),
    [viewPly, initialFen, moves, latestFen]
  );

  const isViewingLatest = viewPly === moves.length;

  const displayChess = useMemo(() => {
    try {
      return new Chess(displayFen);
    } catch {
      return new Chess();
    }
  }, [displayFen]);

  const latestChess = useMemo(() => {
    try {
      return new Chess(latestFen);
    } catch {
      return new Chess();
    }
  }, [latestFen]);

  const gameResult = useMemo(() => getGameResultText(latestChess), [latestChess]);
  const captured = useMemo(() => computeCapturedPieces(displayFen), [displayFen]);
  const pieceCount = useMemo(() => countPieces(displayFen), [displayFen]);

  const lastMoveHighlight = useMemo(() => {
    if (viewPly === 0) return null;
    const m = moves[viewPly - 1];
    return m ? { from: m.from, to: m.to } : null;
  }, [moves, viewPly]);

  const currentPgn = useMemo(() => {
    const c = new Chess(initialFen === START_FEN ? undefined : initialFen);
    for (const m of moves) {
      try {
        c.move(m.san);
      } catch {
        break;
      }
    }
    return c.pgn();
  }, [initialFen, moves]);

  const whiteAccuracy = useMemo(() => calculateAccuracy(moves, 'w'), [moves]);
  const blackAccuracy = useMemo(() => calculateAccuracy(moves, 'b'), [moves]);

  const activeScore = useMemo<EngineScore | null>(() => {
    if (telemetry.pvs[0]?.score && telemetry.depth >= 6) {
      return telemetry.pvs[0].score;
    }
    if (cloudEval?.pvs[0]?.score) {
      return cloudEval.pvs[0].score;
    }
    return telemetry.pvs[0]?.score ?? null;
  }, [telemetry, cloudEval]);

  const resetHints = useCallback(() => {
    setHintTier(0);
    setHintPieceInfo(null);
    setHintClue(null);
    setHintOrigin(null);
    setHintTarget(null);
    setHintArrow(null);
    setHintContinuation(null);
    setPreviewArrow(null);
  }, []);

  // Initialize a single Stockfish 19 WASM Worker once on mount (lean RAM for Android)
  useEffect(() => {
    const engine = new StockfishController('gm-engine');
    engineRef.current = engine;

    let cancelled = false;
    engine
      .init()
      .then(() => {
        if (!cancelled) {
          setEngineReady(true);
          setEngineError(null);
          setTelemetry((prev) => ({ ...prev, engineName: engine.getEngineName() }));
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setEngineError(
            err instanceof Error ? err.message : 'Failed to initialize Stockfish 19 WASM worker.'
          );
        }
      });

    return () => {
      cancelled = true;
      engine.terminate();
      engineRef.current = null;
    };
  }, []);

  // Trigger Live MultiPV Analysis whenever displayed position changes (lightweight & throttled)
  useEffect(() => {
    if (!engineReady || !engineRef.current) return;
    if (isEvaluatingMove || botThinking) return;

    const chess = new Chess(displayFen);
    if (chess.isGameOver()) {
      setTelemetry((prev) => ({ ...prev, isSearching: false, pvs: [] }));
      return;
    }

    let active = true;
    const engine = engineRef.current;
    const analysisMovetime = isMobileRef.current ? 520 : 880;

    engine
      .analyzePosition(displayFen, {
        movetime: analysisMovetime,
        multiPv: 3,
        onUpdate: (info) => {
          if (!active) return;
          setTelemetry(info);
          if (info.pvs.length > 0 && isViewingLatest) {
            preMoveCacheRef.current = {
              fen: displayFen,
              score: info.pvs[0].score,
              pvs: info.pvs,
            };
          }
        },
      })
      .then((finalInfo) => {
        if (!active) return;
        if (finalInfo.pvs.length > 0 || finalInfo.depth > 0) {
          setTelemetry(finalInfo);
        }
        if (finalInfo.pvs.length > 0 && isViewingLatest) {
          preMoveCacheRef.current = {
            fen: displayFen,
            score: finalInfo.pvs[0].score,
            pvs: finalInfo.pvs,
          };
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [displayFen, engineReady, isEvaluatingMove, botThinking, isViewingLatest]);

  // Query Lichess Cloud Eval, Masters Opening Explorer, and 7-Piece Syzygy Tablebase
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    setCloudEval(null);
    setTablebaseData(null);

    fetchLichessCloudEval(displayFen, signal).then((data) => {
      if (!signal.aborted) setCloudEval(data);
    });

    fetchOpeningExplorer(displayFen, signal).then((data) => {
      if (!signal.aborted) setOpeningData(data);
    });

    if (countPieces(displayFen) <= 7) {
      fetchSyzygyTablebase(displayFen, signal).then((data) => {
        if (!signal.aborted) setTablebaseData(data);
      });
    }

    return () => controller.abort();
  }, [displayFen]);

  // Keyboard navigation for move history
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowLeft') {
        setViewPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        setViewPly((p) => Math.min(moves.length, p + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moves.length]);

  // Execute Stockfish Opponent Reply on the single serialized worker
  const triggerBotReply = useCallback(
    async (fenForBot: string, expectedGen: number, currentPlyCount: number) => {
      if (!engineRef.current || !engineReady) return;
      const checkBoard = new Chess(fenForBot);
      if (checkBoard.isGameOver()) return;

      setBotThinking(true);
      const startedAt = performance.now();

      try {
        const bestUci = await engineRef.current.getBotMove(
          fenForBot,
          opponentElo,
          isMobileRef.current
        );
        if (sessionGenerationRef.current !== expectedGen || !bestUci) {
          return;
        }

        const elapsed = performance.now() - startedAt;
        if (elapsed < 180) {
          await new Promise((r) => window.setTimeout(r, 180 - elapsed));
        }
        if (sessionGenerationRef.current !== expectedGen) {
          return;
        }

        const board = new Chess(fenForBot);
        const from = bestUci.slice(0, 2) as Square;
        const to = bestUci.slice(2, 4) as Square;
        const promotion = (bestUci.length > 4 ? bestUci[4] : undefined) as PieceSymbol | undefined;

        let moveObj = null;
        try {
          moveObj = board.move({ from, to, promotion });
        } catch {
          moveObj = null;
        }
        if (!moveObj) {
          return;
        }

        const nextFen = board.fen();
        if (board.inCheck()) chessAudio.play('check', soundEnabled);
        else if (moveObj.san === 'O-O' || moveObj.san === 'O-O-O')
          chessAudio.play('castle', soundEnabled);
        else if (moveObj.captured) chessAudio.play('capture', soundEnabled);
        else chessAudio.play('move', soundEnabled);

        const botPlain = describeMovePlainly(fenForBot, bestUci);
        const threatNote = describeOpponentThreat(fenForBot, nextFen, bestUci, moveObj.color);

        const botMoveEntry: AnnotatedMove = {
          ply: currentPlyCount + 1,
          moveNumber: Math.floor(currentPlyCount / 2) + 1,
          color: moveObj.color,
          san: moveObj.san,
          uci: bestUci,
          from: moveObj.from,
          to: moveObj.to,
          fenBefore: fenForBot,
          fenAfter: nextFen,
          evalBefore: null,
          evalAfter: null,
          cpl: null,
          grade: null,
          movePlainText: botPlain,
          coachSummary: threatNote,
          threatNote,
        };

        setMoves((prev) => {
          const next = [...prev, botMoveEntry];
          setViewPly(next.length);
          return next;
        });
        setGmExplanation(null);
        setGmError(null);
        resetHints();
      } finally {
        if (sessionGenerationRef.current === expectedGen) {
          setBotThinking(false);
        }
      }
    },
    [engineReady, opponentElo, soundEnabled, resetHints]
  );

  // Start / Reset Game Helper
  const startSession = useCallback(
    (opts: {
      fen?: string;
      mode: 'vs-engine' | 'analysis';
      color: Color;
      elo?: number;
      study?: StudyPosition | null;
      initialMoves?: AnnotatedMove[];
    }) => {
      sessionGenerationRef.current += 1;
      const gen = sessionGenerationRef.current;

      engineRef.current?.stop();

      const targetFen = opts.fen || START_FEN;
      const targetMoves = opts.initialMoves || [];

      setInitialFen(targetFen);
      setMoves(targetMoves);
      setViewPly(targetMoves.length);
      setPlayMode(opts.mode);
      setPlayerColor(opts.color);
      setOrientation(opts.color);
      if (typeof opts.elo === 'number') setOpponentElo(opts.elo);
      setActiveStudy(opts.study ?? null);
      setBlunderAlert(null);
      setBotThinking(false);
      setIsEvaluatingMove(false);
      setGmExplanation(null);
      setGmError(null);
      preMoveCacheRef.current = null;
      resetHints();

      const board = new Chess(
        targetMoves.length > 0 ? targetMoves[targetMoves.length - 1].fenAfter : targetFen
      );
      if (opts.mode === 'vs-engine' && !board.isGameOver() && board.turn() !== opts.color) {
        window.setTimeout(() => {
          if (sessionGenerationRef.current === gen) {
            triggerBotReply(board.fen(), gen, targetMoves.length);
          }
        }, 200);
      }
    },
    [resetHints, triggerBotReply]
  );

  // Core Player Move Handler with snappy 240ms CPL check & Blunder Intervention
  const handlePlayerMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
      if (botThinking || blunderAlert) return false;

      const baseMoves = isViewingLatest ? moves : moves.slice(0, viewPly);
      const fenBefore = baseMoves.length > 0 ? baseMoves[baseMoves.length - 1].fenAfter : initialFen;

      const board = new Chess(fenBefore);
      let moveObj;
      try {
        moveObj = board.move({ from, to, promotion: promotion || 'q' });
      } catch {
        return false;
      }
      if (!moveObj) return false;

      const fenAfter = board.fen();
      const moveUci = `${moveObj.from}${moveObj.to}${moveObj.promotion || ''}`;
      const ply = baseMoves.length + 1;
      const moveNumber = Number(fenBefore.split(' ')[5]) || Math.floor((ply - 1) / 2) + 1;

      if (board.inCheck()) chessAudio.play('check', soundEnabled);
      else if (moveObj.san === 'O-O' || moveObj.san === 'O-O-O')
        chessAudio.play('castle', soundEnabled);
      else if (moveObj.captured) chessAudio.play('capture', soundEnabled);
      else chessAudio.play('move', soundEnabled);

      const newEntry: AnnotatedMove = {
        ply,
        moveNumber,
        color: moveObj.color,
        san: moveObj.san,
        uci: moveUci,
        from: moveObj.from,
        to: moveObj.to,
        fenBefore,
        fenAfter,
        evalBefore: null,
        evalAfter: null,
        cpl: null,
        grade: null,
        movePlainText: describeMovePlainly(fenBefore, moveUci),
      };

      const updatedMoves = [...baseMoves, newEntry];
      setMoves(updatedMoves);
      setViewPly(updatedMoves.length);
      resetHints();
      setGmExplanation(null);
      setGmError(null);

      const isBookMove = Boolean(
        openingData?.moves.some(
          (m) => m.uci === moveUci && m.white + m.draws + m.black >= 25
        )
      );

      const expectedGen = sessionGenerationRef.current;

      const runEvaluation = async () => {
        const engine = engineRef.current;
        if (!engine || !engineReady) {
          if (playMode === 'vs-engine' && !board.isGameOver() && board.turn() !== playerColor) {
            triggerBotReply(fenAfter, expectedGen, updatedMoves.length);
          }
          return;
        }

        setIsEvaluatingMove(true);
        const quickBeforeMs = isMobileRef.current ? 140 : 180;
        const quickAfterMs = isMobileRef.current ? 180 : 230;

        try {
          let evalBefore: EngineScore | null = null;
          let pvsBefore: PrincipalVariation[] = [];

          if (
            preMoveCacheRef.current &&
            preMoveCacheRef.current.fen === fenBefore &&
            preMoveCacheRef.current.score
          ) {
            evalBefore = preMoveCacheRef.current.score;
            pvsBefore = preMoveCacheRef.current.pvs;
          } else if (cloudEval?.fen === fenBefore && cloudEval.pvs[0]) {
            evalBefore = cloudEval.pvs[0].score;
          } else {
            const beforeRes = await engine.analyzePosition(fenBefore, {
              movetime: quickBeforeMs,
              multiPv: 2,
            });
            evalBefore = beforeRes.pvs[0]?.score ?? null;
            pvsBefore = beforeRes.pvs;
          }

          if (sessionGenerationRef.current !== expectedGen) return;

          let evalAfter: EngineScore | null = null;
          if (board.isCheckmate()) {
            evalAfter = { type: 'mate', value: moveObj.color === 'w' ? 1 : -1 };
          } else if (board.isDraw()) {
            evalAfter = { type: 'cp', value: 0 };
          } else {
            const afterRes = await engine.analyzePosition(fenAfter, {
              movetime: quickAfterMs,
              multiPv: 1,
            });
            evalAfter = afterRes.pvs[0]?.score ?? null;
          }

          if (sessionGenerationRef.current !== expectedGen) return;

          const graded = evaluatePlayerMove({
            fenBefore,
            fenAfter,
            moveSan: moveObj.san,
            moveUci,
            moverColor: moveObj.color,
            evalBefore,
            evalAfter,
            pvsBefore,
            isBookPosition: isBookMove,
          });

          const bestBeforeUci = pvsBefore[0]?.uciMoves[0];
          const bestBeforeSan = bestBeforeUci ? uciMoveToSan(fenBefore, bestBeforeUci) : undefined;

          setMoves((prev) =>
            prev.map((m) =>
              m.ply === ply && m.fenAfter === fenAfter
                ? {
                    ...m,
                    evalBefore,
                    evalAfter,
                    cpl: graded.cpl,
                    grade: graded.grade,
                    bestMoveUci: bestBeforeUci,
                    bestMoveSan: bestBeforeSan || undefined,
                    movePlainText: graded.movePlainText,
                    coachSummary: graded.summary,
                    betterIdeaText: graded.betterIdeaText,
                    tacticalTags: graded.tacticalTags,
                  }
                : m
            )
          );

          if (
            blunderGuardEnabled &&
            playMode === 'vs-engine' &&
            !board.isGameOver() &&
            graded.shouldIntervene
          ) {
            chessAudio.play('blunder', soundEnabled);
            setBlunderAlert({
              moveSan: moveObj.san,
              moveUci,
              from: moveObj.from,
              to: moveObj.to,
              pawnsLost: graded.pawnsLost,
              cpl: graded.cpl,
              missedMate: graded.missedMate,
              allowedMate: graded.allowedMate,
              reason: graded.summary,
              bestMoveSan: bestBeforeSan || null,
              bestMoveUci: bestBeforeUci || null,
              fenBefore,
            });
            return;
          }

          if (playMode === 'vs-engine' && !board.isGameOver() && board.turn() !== playerColor) {
            triggerBotReply(fenAfter, expectedGen, updatedMoves.length);
          }
        } finally {
          if (sessionGenerationRef.current === expectedGen) {
            setIsEvaluatingMove(false);
          }
        }
      };

      runEvaluation();
      return true;
    },
    [
      botThinking,
      blunderAlert,
      isViewingLatest,
      moves,
      viewPly,
      initialFen,
      soundEnabled,
      resetHints,
      openingData,
      engineReady,
      playMode,
      playerColor,
      cloudEval,
      blunderGuardEnabled,
      triggerBotReply,
    ]
  );

  // Blunder Intervention handlers
  const handleTakeBackBlunder = useCallback(() => {
    if (!blunderAlert) return;
    setBlunderAlert(null);
    setMoves((prev) => {
      const next = prev.slice(0, -1);
      setViewPly(next.length);
      return next;
    });
    resetHints();
  }, [blunderAlert, resetHints]);

  const handleKeepBlunder = useCallback(() => {
    if (!blunderAlert) return;
    setBlunderAlert(null);
    const gen = sessionGenerationRef.current;
    if (playMode === 'vs-engine' && !latestChess.isGameOver() && latestChess.turn() !== playerColor) {
      triggerBotReply(latestFen, gen, moves.length);
    }
  }, [blunderAlert, playMode, latestChess, playerColor, triggerBotReply, latestFen, moves.length]);

  const handleManualTakeBack = useCallback(() => {
    if (moves.length === 0) return;
    if (blunderAlert) {
      handleTakeBackBlunder();
      return;
    }

    sessionGenerationRef.current += 1;
    engineRef.current?.stop();
    setBotThinking(false);
    setIsEvaluatingMove(false);

    setMoves((prev) => {
      if (prev.length === 0) return prev;
      let removeCount = 1;
      if (playMode === 'vs-engine' && prev.length >= 2 && prev[prev.length - 1].color !== playerColor) {
        removeCount = 2;
      }
      const next = prev.slice(0, Math.max(0, prev.length - removeCount));
      setViewPly(next.length);
      return next;
    });
    resetHints();
    setGmExplanation(null);
    setGmError(null);
  }, [moves.length, blunderAlert, handleTakeBackBlunder, playMode, playerColor, resetHints]);

  // 3-Tier Progressive Hint Handler (immediately shows WHICH piece to move on Click 1)
  const handleRequestHint = useCallback(() => {
    const bestPv = telemetry.pvs[0];
    const tablebaseTop = tablebaseData?.moves[0];
    const bestUci =
      tablebaseTop?.uci ||
      bestPv?.uciMoves[0] ||
      cloudEval?.pvs[0]?.moves.split(/\s+/)[0] ||
      telemetry.bestMoveUci;

    if (!bestUci || bestUci.length < 4) {
      setHintPieceInfo(null);
      setHintClue('Stockfish 19 is still evaluating this position—tap Hint again in a moment.');
      setHintTier(1);
      return;
    }

    const from = bestUci.slice(0, 2) as Square;
    const to = bestUci.slice(2, 4) as Square;
    const pieceInfo = describeHintPiece(displayFen, bestUci);

    if (hintTier === 0 || !hintPieceInfo) {
      setHintPieceInfo(pieceInfo);
      setHintClue(buildTier1HintClue(displayFen, bestUci));
      setHintOrigin(from);
      setHintTarget(null);
      setHintArrow(null);
      setHintContinuation(null);
      setHintTier(1);
    } else if (hintTier === 1) {
      setHintPieceInfo(pieceInfo);
      setHintOrigin(from);
      setHintTarget(to);
      setHintArrow(null);
      setHintTier(2);
    } else if (hintTier === 2) {
      setHintPieceInfo(pieceInfo);
      setHintOrigin(from);
      setHintTarget(to);
      setHintArrow({ from, to, color: 'emerald' });
      const sanLine =
        bestPv?.sanLine ||
        cloudEval?.pvs[0]?.sanLine ||
        uciMoveToSan(displayFen, bestUci) ||
        bestUci;
      setHintContinuation(sanLine);
      setHintTier(3);
    } else {
      resetHints();
    }
  }, [telemetry, tablebaseData, cloudEval, hintTier, hintPieceInfo, displayFen, resetHints]);

  const handlePlayUciMove = useCallback(
    (uci: string) => {
      if (!uci || uci.length < 4) return;
      const from = uci.slice(0, 2) as Square;
      const to = uci.slice(2, 4) as Square;
      const promo = (uci.length > 4 ? uci[4] : undefined) as PieceSymbol | undefined;
      setPreviewArrow(null);
      handlePlayerMove(from, to, promo);
    },
    [handlePlayerMove]
  );

  const handlePreviewUciArrow = useCallback((uci: string | null) => {
    if (!uci || uci.length < 4) {
      setPreviewArrow(null);
      return;
    }
    setPreviewArrow({
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
      color: 'sky',
    });
  }, []);

  const handleAskGmCoach = useCallback(async () => {
    setDockTab('coach');
    setGmLoading(true);
    setGmError(null);

    const viewedMove = viewPly > 0 ? moves[viewPly - 1] : null;
    const bestLineSan =
      telemetry.pvs[0]?.sanLine || cloudEval?.pvs[0]?.sanLine || undefined;
    const secondLineSan =
      telemetry.pvs[1]?.sanLine || cloudEval?.pvs[1]?.sanLine || undefined;

    try {
      const res = await fetch('/api/gm-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fen: displayFen,
          sideToMove: displayChess.turn() === 'w' ? 'White' : 'Black',
          evalText: formatScore(activeScore),
          bestLineSan,
          secondLineSan,
          lastMoveSan: viewedMove?.san,
          lastMoveGrade: viewedMove?.grade,
          openingName: openingData?.name
            ? `${openingData.eco || ''} ${openingData.name}`.trim()
            : activeStudy?.title,
          tacticalNotes: viewedMove?.tacticalTags || [],
          sanHistory: currentPgn,
        }),
      });

      const data = (await res.json()) as { explanation?: string; error?: string };
      if (!res.ok || !data.explanation) {
        setGmError(data.error || 'GM Coach could not generate an explanation right now.');
      } else {
        setGmExplanation(data.explanation);
      }
    } catch {
      setGmError(
        'Offline or unable to reach the server. Local Stockfish 19 coaching remains active.'
      );
    } finally {
      setGmLoading(false);
    }
  }, [
    viewPly,
    moves,
    telemetry.pvs,
    cloudEval,
    displayFen,
    displayChess,
    activeScore,
    openingData,
    activeStudy,
    currentPgn,
  ]);

  const handleImportFen = useCallback(
    (fen: string): string | null => {
      try {
        const test = new Chess(fen);
        startSession({
          fen: test.fen(),
          mode: 'analysis',
          color: test.turn(),
          study: null,
        });
        return null;
      } catch {
        return 'Invalid FEN string. Check piece placement, turn, castling rights, and counters.';
      }
    },
    [startSession]
  );

  const handleImportPgn = useCallback(
    (pgn: string): string | null => {
      try {
        const loader = new Chess();
        loader.loadPgn(pgn);
        const verbose = loader.history({ verbose: true });
        if (verbose.length === 0) {
          return 'No valid chess moves found in PGN.';
        }

        const headerFen = loader.header()['FEN'];
        const baseFen = headerFen || START_FEN;
        const replay = new Chess(baseFen);
        const importedMoves: AnnotatedMove[] = [];

        verbose.forEach((m, index) => {
          const fenBefore = replay.fen();
          replay.move(m.san);
          const fenAfter = replay.fen();
          importedMoves.push({
            ply: index + 1,
            moveNumber: Math.floor(index / 2) + 1,
            color: m.color,
            san: m.san,
            uci: `${m.from}${m.to}${m.promotion || ''}`,
            from: m.from,
            to: m.to,
            fenBefore,
            fenAfter,
            evalBefore: null,
            evalAfter: null,
            cpl: null,
            grade: null,
          });
        });

        startSession({
          fen: baseFen,
          mode: 'analysis',
          color: 'w',
          study: null,
          initialMoves: importedMoves,
        });
        setDockTab('coach');
        return null;
      } catch {
        return 'Could not parse PGN. Ensure moves use standard algebraic notation (e.g. 1. e4 e5 2. Nf3).';
      }
    },
    [startSession]
  );

  const handleSelectStudy = useCallback(
    (study: StudyPosition) => {
      startSession({
        fen: study.fen,
        mode: 'vs-engine',
        color: study.playerColor,
        elo: Math.max(opponentElo, 2200),
        study,
      });
      setDockTab('coach');
    },
    [startSession, opponentElo]
  );

  const boardArrows = useMemo<BoardArrow[]>(() => {
    const list: BoardArrow[] = [];
    if (hintArrow) list.push(hintArrow);
    if (previewArrow) list.push(previewArrow);
    if (blunderAlert?.bestMoveUci && blunderAlert.bestMoveUci.length >= 4) {
      list.push({
        from: blunderAlert.bestMoveUci.slice(0, 2) as Square,
        to: blunderAlert.bestMoveUci.slice(2, 4) as Square,
        color: 'emerald',
      });
    }
    return list;
  }, [hintArrow, previewArrow, blunderAlert]);

  const topColor: Color = orientation === 'w' ? 'b' : 'w';
  const bottomColor: Color = orientation;

  const isBoardInteractive =
    !botThinking &&
    !blunderAlert &&
    !displayChess.isGameOver() &&
    (playMode === 'analysis' || (isViewingLatest && displayChess.turn() === playerColor));

  const renderPlayerStrip = (side: Color, isTop: boolean) => {
    const isBot = playMode === 'vs-engine' && side !== playerColor;
    const isTurn = displayChess.turn() === side && !displayChess.isGameOver();
    const capturedList = side === 'w' ? captured.w : captured.b;
    const matDiff = side === 'w' ? captured.advantage : -captured.advantage;
    const acc = side === 'w' ? whiteAccuracy : blackAccuracy;

    return (
      <div className="flex items-center justify-between gap-3 py-1 px-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-6 h-6 rounded-md flex items-center justify-center border shrink-0 ${
              side === 'w'
                ? 'bg-[#EAE2D3] border-[#F4EFE6]/30 text-[#141311]'
                : 'bg-[#26231F] border-[#F4EFE6]/15 text-[#F4EFE6]'
            }`}
          >
            <span className="font-mono text-[11px] font-bold">{side === 'w' ? 'W' : 'B'}</span>
          </div>
          <span className="text-sm font-semibold text-[#F4EFE6] truncate">
            {isBot
              ? `Stockfish 19 · ${opponentElo >= 3200 ? '3200+ GM' : opponentElo}`
              : playMode === 'analysis'
                ? side === 'w'
                  ? 'White'
                  : 'Black'
                : 'You'}
          </span>
          {isBot && botThinking && isTop ? (
            <span className="text-xs text-[#E5C16C] font-medium">Thinking...</span>
          ) : !botThinking && isTurn ? (
            <span className="text-xs text-[#C89B3C] font-medium">To move</span>
          ) : null}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {capturedList.length > 0 && (
            <div className="hidden sm:flex items-center gap-0.5">
              {capturedList.slice(0, 10).map((p, idx) => (
                <span key={`${p}-${idx}`} className="w-3.5 h-3.5 inline-block opacity-85">
                  <ChessPieceSvg color={side === 'w' ? 'b' : 'w'} type={p} />
                </span>
              ))}
              {matDiff > 0 && (
                <span className="font-mono text-[11px] font-semibold text-[#A8A297] ml-1 tabular-nums">
                  +{matDiff}
                </span>
              )}
            </div>
          )}
          {acc !== null && (
            <span className="font-mono text-xs text-[#A8A297] tabular-nums">
              {acc.toFixed(0)}%
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-[100dvh] bg-[#141311] text-[#F4EFE6] flex flex-col">
      {/* ==================== CLEAN 3-ZONE TOP HEADER (Solid opaque for 60fps Android scrolling) ==================== */}
      <header className="sticky top-0 z-30 h-14 bg-[#141311] border-b border-[#F4EFE6]/8">
        <div className="max-w-[1280px] mx-auto h-full px-4 lg:px-6 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-lg font-semibold tracking-tight text-[#F4EFE6] whitespace-nowrap shrink-0"
          >
            Grandmaster Mentor
          </a>

          {/* Zone 2: Clean Modal Links (no duplicate tab controls) */}
          <nav
            aria-label="Primary tools"
            className="flex items-center gap-5 sm:gap-7 text-xs sm:text-sm font-medium text-[#A8A297]"
          >
            <button
              type="button"
              onClick={() => setShowStudyModal(true)}
              className="hover:text-[#F4EFE6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Studies
            </button>
            <button
              type="button"
              onClick={() => setShowPgnModal(true)}
              className="hover:text-[#F4EFE6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              PGN / FEN
            </button>
            <button
              type="button"
              onClick={() => setShowNewGameModal(true)}
              className="hidden sm:inline-block hover:text-[#F4EFE6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Settings
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowNewGameModal(true)}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#C89B3C] hover:bg-[#D9A94B] text-[#141311] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Game
            </button>
          </div>
        </div>
      </header>

      {/* Engine Load Error Notice */}
      {engineError && (
        <div className="max-w-[1280px] w-full mx-auto px-4 lg:px-6 pt-3">
          <div className="rounded-xl border border-[#D64545]/40 bg-[#2A1918] px-4 py-3 text-xs text-[#F8B4B4]">
            Engine error: {engineError}
          </div>
        </div>
      )}

      {/* ==================== MAIN 2-COLUMN WORKSPACE ==================== */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 lg:px-6 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px] xl:grid-cols-[minmax(0,1fr)_450px] gap-6 lg:gap-8 items-start">
          {/* LEFT: CHESSBOARD FOCAL AREA */}
          <div className="flex flex-col items-center w-full">
            <div className="w-full max-w-[620px] space-y-2.5">
              {/* Quiet Single-Line Context Caption */}
              <div className="flex items-center justify-between gap-3 text-xs text-[#9C968B]">
                <div className="truncate">
                  <span className="text-[#E4DFD5] font-medium">
                    {activeStudy
                      ? `Study: ${activeStudy.title}`
                      : openingData?.name
                        ? `${openingData.eco ? `${openingData.eco} ` : ''}${openingData.name}`
                        : playMode === 'vs-engine'
                          ? 'Play vs Stockfish 19'
                          : 'Analysis Board'}
                  </span>
                  {pieceCount <= 7 && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[#E5C16C]">Syzygy 7-Piece</span>
                    </>
                  )}
                  {!engineReady && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span>Starting engine...</span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!isViewingLatest && (
                    <button
                      type="button"
                      onClick={() => setViewPly(moves.length)}
                      className="text-[#E5C16C] underline underline-offset-4 cursor-pointer whitespace-nowrap"
                    >
                      Live
                    </button>
                  )}
                  <PWAInstallButton compact />
                </div>
              </div>

              {/* Mobile Eval Bar */}
              <div className="lg:hidden">
                <EvalBar score={activeScore} orientation={orientation} variant="horizontal" />
              </div>

              {/* Top Player */}
              {renderPlayerStrip(topColor, true)}

              {/* Board + Desktop Vertical Eval Bar */}
              <div className="flex items-stretch gap-3">
                <div className="hidden lg:flex">
                  <EvalBar score={activeScore} orientation={orientation} variant="vertical" />
                </div>
                <div className="flex-1 min-w-0">
                  <ChessBoard
                    fen={displayFen}
                    orientation={orientation}
                    interactive={isBoardInteractive}
                    playerColor={playMode === 'vs-engine' ? playerColor : 'both'}
                    lastMove={lastMoveHighlight}
                    hintOriginSquare={hintOrigin}
                    hintTargetSquare={hintTarget}
                    arrows={boardArrows}
                    themeId={boardTheme}
                    onMove={handlePlayerMove}
                  />
                </div>
              </div>

              {/* Bottom Player */}
              {renderPlayerStrip(bottomColor, false)}

              {/* Unified Blunder Intervention Card (Single Source of Truth — no duplicates!) */}
              {blunderAlert && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#D64545]/50 bg-[#2A1918] p-3.5 space-y-3"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" />
                    <p className="text-xs sm:text-sm leading-relaxed text-[#F4EFE6]">
                      <strong className="text-[#F87171]">
                        Hold on ({blunderAlert.moveSan}):
                      </strong>{' '}
                      {blunderAlert.allowedMate
                        ? 'Allows forced checkmate.'
                        : blunderAlert.missedMate
                          ? 'Misses forced checkmate.'
                          : `Drops ${blunderAlert.pawnsLost.toFixed(1)} pawns.`}{' '}
                      {blunderAlert.reason}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleTakeBackBlunder}
                      className="flex-1 min-h-[42px] rounded-xl bg-[#C89B3C] hover:bg-[#D9A94B] text-[#141311] text-xs font-semibold cursor-pointer"
                    >
                      Take Back Move
                    </button>
                    <button
                      type="button"
                      onClick={handleKeepBlunder}
                      className="min-h-[42px] px-4 rounded-xl border border-[#F4EFE6]/15 bg-[#1A1815] hover:bg-[#25221E] text-xs font-medium text-[#F4EFE6] cursor-pointer"
                    >
                      Keep Move
                    </button>
                  </div>
                </div>
              )}

              {/* Unified Inline Hint Banner (Immediately shows WHICH piece to move) */}
              {hintTier >= 1 && (hintPieceInfo || hintClue) && (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-xl border border-[#C89B3C]/45 bg-[#221E17] px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {hintPieceInfo ? (
                      <span className="w-8 h-8 rounded-lg bg-[#C89B3C]/22 border border-[#C89B3C]/50 flex items-center justify-center p-0.5 shrink-0">
                        <ChessPieceSvg
                          color={hintPieceInfo.color}
                          type={hintPieceInfo.pieceType}
                        />
                      </span>
                    ) : (
                      <Lightbulb className="w-4 h-4 text-[#E5C16C] shrink-0" />
                    )}
                    <div className="min-w-0">
                      {hintPieceInfo && (
                        <div className="text-xs sm:text-sm font-semibold text-[#F4EFE6]">
                          Move your {hintPieceInfo.pieceName} on{' '}
                          <span className="font-mono text-[#E5C16C]">{hintPieceInfo.from}</span>
                          {hintTier >= 2 && (
                            <>
                              {' '}
                              → <span className="font-mono text-[#4ADE80]">{hintPieceInfo.to}</span>
                              {hintPieceInfo.san && (
                                <span className="font-mono text-xs text-[#A8A297] ml-1">
                                  ({hintPieceInfo.san})
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      )}
                      {hintClue && (
                        <p className="text-xs text-[#CFC9BE] leading-snug">
                          {hintTier === 3 && hintContinuation
                            ? `Line: ${hintContinuation}`
                            : hintClue}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRequestHint}
                    className="min-h-[36px] px-3 rounded-lg bg-[#C89B3C]/18 hover:bg-[#C89B3C]/30 text-[#E5C16C] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {hintTier === 1
                      ? 'Show Target'
                      : hintTier === 2
                        ? 'Show Arrow'
                        : 'Clear'}
                  </button>
                </div>
              )}

              {/* Game Over Summary */}
              {gameResult && isViewingLatest && (
                <div className="rounded-xl border border-[#C89B3C]/40 bg-[#221E18] p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#F4EFE6]">
                      {gameResult.title}
                    </h2>
                    <p className="text-xs text-[#A8A297] tabular-nums mt-0.5">
                      {gameResult.subtitle}
                      {whiteAccuracy !== null ? ` · White ${whiteAccuracy.toFixed(1)}%` : ''}
                      {blackAccuracy !== null ? ` · Black ${blackAccuracy.toFixed(1)}%` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      startSession({
                        fen: activeStudy ? activeStudy.fen : START_FEN,
                        mode: playMode,
                        color: playerColor,
                        study: activeStudy,
                      })
                    }
                    className="min-h-[42px] px-4 rounded-xl bg-[#C89B3C] hover:bg-[#D9A94B] text-[#141311] text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Play Again
                  </button>
                </div>
              )}

              {/* Clean 4-Button Board Action Bar (Zero Redundancy) */}
              <div className="grid grid-cols-4 gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleRequestHint}
                  className={`min-h-[44px] rounded-xl border flex items-center justify-center gap-1.5 px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    hintTier > 0
                      ? 'border-[#C89B3C]/60 bg-[#C89B3C]/18 text-[#E5C16C]'
                      : 'border-[#F4EFE6]/10 bg-[#1B1916] text-[#F4EFE6] hover:bg-[#25221E]'
                  }`}
                >
                  <Lightbulb className="w-4 h-4 shrink-0 text-[#C89B3C]" />
                  <span>{hintTier === 0 ? 'Hint' : `Hint ${hintTier}/3`}</span>
                </button>

                <button
                  type="button"
                  onClick={handleManualTakeBack}
                  disabled={moves.length === 0}
                  className="min-h-[44px] rounded-xl border border-[#F4EFE6]/10 bg-[#1B1916] hover:bg-[#25221E] disabled:opacity-35 flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-[#E4DFD5] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>Undo</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                  aria-label="Flip board"
                  className="min-h-[44px] rounded-xl border border-[#F4EFE6]/10 bg-[#1B1916] hover:bg-[#25221E] flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-[#E4DFD5] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FlipVertical2 className="w-4 h-4 shrink-0" />
                  <span>Flip</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSoundEnabled((s) => !s)}
                  aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
                  className="min-h-[44px] rounded-xl border border-[#F4EFE6]/10 bg-[#1B1916] hover:bg-[#25221E] flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-[#E4DFD5] transition-colors whitespace-nowrap cursor-pointer"
                >
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 shrink-0 text-[#857F75]" />
                  )}
                  <span>{soundEnabled ? 'Sound' : 'Muted'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT: STREAMLINED 3-TAB COACH & ANALYSIS DOCK */}
          <div className="w-full">
            <AnalysisDock
              activeTab={dockTab}
              onTabChange={setDockTab}
              telemetry={telemetry}
              cloudEval={cloudEval}
              openingData={openingData}
              tablebaseData={tablebaseData}
              pieceCount={pieceCount}
              moves={moves}
              viewPly={viewPly}
              onSelectPly={setViewPly}
              activeStudy={activeStudy}
              onClearStudy={() =>
                startSession({
                  fen: START_FEN,
                  mode: 'vs-engine',
                  color: 'w',
                  study: null,
                })
              }
              opponentElo={opponentElo}
              onEloChange={setOpponentElo}
              playMode={playMode}
              playerColor={playerColor}
              onPlayUciMove={handlePlayUciMove}
              onPreviewUciArrow={handlePreviewUciArrow}
              gmExplanation={gmExplanation}
              gmError={gmError}
              gmLoading={gmLoading}
              onAskGmCoach={handleAskGmCoach}
              isEvaluatingMove={isEvaluatingMove}
            />
          </div>
        </div>
      </main>

      {/* ==================== MODALS & OFFLINE INDICATOR ==================== */}
      <StudyLibraryModal
        isOpen={showStudyModal}
        onClose={() => setShowStudyModal(false)}
        onSelectStudy={handleSelectStudy}
        activeStudyId={activeStudy?.id ?? null}
      />

      <PgnFenModal
        isOpen={showPgnModal}
        onClose={() => setShowPgnModal(false)}
        currentFen={displayFen}
        currentPgn={currentPgn}
        onImportFen={handleImportFen}
        onImportPgn={handleImportPgn}
      />

      <NewGameModal
        isOpen={showNewGameModal}
        onClose={() => setShowNewGameModal(false)}
        playMode={playMode}
        playerColor={playerColor}
        opponentElo={opponentElo}
        blunderGuardEnabled={blunderGuardEnabled}
        boardTheme={boardTheme}
        onChangeTheme={setBoardTheme}
        onToggleBlunderGuard={setBlunderGuardEnabled}
        onStartNewGame={({ mode, playerColor: nextColor, elo }) =>
          startSession({
            fen: START_FEN,
            mode,
            color: nextColor,
            elo,
            study: null,
          })
        }
      />

      <OfflineIndicator />
    </div>
  );
}
