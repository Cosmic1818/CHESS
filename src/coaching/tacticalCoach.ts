import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { scoreToCentipawns, uciMoveToSan } from '../engine/StockfishController';
import type {
  AnnotatedMove,
  CapturedPieces,
  EngineScore,
  MoveGrade,
  PrincipalVariation,
} from '../types/chess';

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

const CENTER_SQUARES: Square[] = ['d4', 'd5', 'e4', 'e5'];

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'];

export interface MoveGradeMeta {
  grade: MoveGrade;
  symbol: string;
  label: string;
  colorClass: string;
  bgClass: string;
}

export const GRADE_META: Record<MoveGrade, MoveGradeMeta> = {
  brilliant: {
    grade: 'brilliant',
    symbol: '!!',
    label: 'Brilliant',
    colorClass: 'text-[#38BDF8]',
    bgClass: 'bg-[#38BDF8]/15',
  },
  great: {
    grade: 'great',
    symbol: '!',
    label: 'Great',
    colorClass: 'text-[#60A5FA]',
    bgClass: 'bg-[#60A5FA]/15',
  },
  best: {
    grade: 'best',
    symbol: '✓',
    label: 'Best',
    colorClass: 'text-[#22A06B]',
    bgClass: 'bg-[#22A06B]/15',
  },
  good: {
    grade: 'good',
    symbol: '·',
    label: 'Good',
    colorClass: 'text-[#A3C9A8]',
    bgClass: 'bg-[#A3C9A8]/12',
  },
  book: {
    grade: 'book',
    symbol: 'B',
    label: 'Book',
    colorClass: 'text-[#C89B3C]',
    bgClass: 'bg-[#C89B3C]/15',
  },
  inaccuracy: {
    grade: 'inaccuracy',
    symbol: '?!',
    label: 'Inaccuracy',
    colorClass: 'text-[#E09F3E]',
    bgClass: 'bg-[#E09F3E]/15',
  },
  mistake: {
    grade: 'mistake',
    symbol: '?',
    label: 'Mistake',
    colorClass: 'text-[#F07144]',
    bgClass: 'bg-[#F07144]/15',
  },
  blunder: {
    grade: 'blunder',
    symbol: '??',
    label: 'Blunder',
    colorClass: 'text-[#D64545]',
    bgClass: 'bg-[#D64545]/18',
  },
};

/**
 * Exact formula requested: 103.1668 * exp(-0.04354 * avgCPL) - 3.1669
 */
export function calculateAccuracy(moves: AnnotatedMove[], color: Color): number | null {
  const cpls = moves
    .filter((m) => m.color === color && m.cpl !== null)
    .map((m) => Math.min(m.cpl as number, 600));

  if (cpls.length === 0) return null;
  const avgCPL = cpls.reduce((acc, v) => acc + v, 0) / cpls.length;
  const raw = 103.1668 * Math.exp(-0.04354 * avgCPL) - 3.1669;
  return Math.max(0, Math.min(100, Number(raw.toFixed(1))));
}

/**
 * Computes material captured & material balance from a FEN.
 */
export function computeCapturedPieces(fen: string): CapturedPieces {
  const initial: Record<Color, Record<PieceSymbol, number>> = {
    w: { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 },
    b: { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 },
  };
  const current: Record<Color, Record<PieceSymbol, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };

  const chess = new Chess(fen);
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq) {
        current[sq.color][sq.type] += 1;
      }
    }
  }

  const order: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
  // Pieces captured BY White (missing Black pieces)
  const capturedByWhite: PieceSymbol[] = [];
  // Pieces captured BY Black (missing White pieces)
  const capturedByBlack: PieceSymbol[] = [];

  let whiteMaterial = 0;
  let blackMaterial = 0;

  for (const p of order) {
    whiteMaterial += current.w[p] * PIECE_VALUES[p];
    blackMaterial += current.b[p] * PIECE_VALUES[p];

    const missingBlack = Math.max(0, initial.b[p] - current.b[p]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(p);

    const missingWhite = Math.max(0, initial.w[p] - current.w[p]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(p);
  }

  return {
    w: capturedByWhite,
    b: capturedByBlack,
    advantage: whiteMaterial - blackMaterial,
  };
}

/**
 * Finds hanging or poorly defended pieces belonging to `color` on the current board.
 */
export function findHangingPieces(
  chess: Chess,
  color: Color
): Array<{ square: Square; piece: PieceSymbol; attackers: number; defenders: number }> {
  const enemy: Color = color === 'w' ? 'b' : 'w';
  const hanging: Array<{ square: Square; piece: PieceSymbol; attackers: number; defenders: number }> = [];

  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== color || cell.type === 'k') continue;
      const attackers = chess.attackers(cell.square, enemy);
      if (attackers.length === 0) continue;
      const defenders = chess.attackers(cell.square, color);

      // Hanging if completely undefended OR attacked by a strictly lower-value piece
      const attackedByLower = attackers.some((sq) => {
        const p = chess.get(sq);
        return p && PIECE_VALUES[p.type] < PIECE_VALUES[cell.type];
      });

      if (defenders.length === 0 || attackedByLower) {
        hanging.push({
          square: cell.square,
          piece: cell.type,
          attackers: attackers.length,
          defenders: defenders.length,
        });
      }
    }
  }

  return hanging.sort((a, b) => PIECE_VALUES[b.piece] - PIECE_VALUES[a.piece]);
}

/**
 * Checks if a moved piece on `targetSquare` forks >= 2 high-value enemy pieces (or King + piece).
 */
function detectFork(chess: Chess, moverColor: Color, targetSquare: Square): string | null {
  const enemy: Color = moverColor === 'w' ? 'b' : 'w';
  const movedPiece = chess.get(targetSquare);
  if (!movedPiece) return null;

  const attackedTargets: Array<{ square: Square; piece: PieceSymbol }> = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== enemy) continue;
      const attackers = chess.attackers(cell.square, moverColor);
      if (attackers.includes(targetSquare)) {
        const isHighValue =
          cell.type === 'k' ||
          PIECE_VALUES[cell.type] > PIECE_VALUES[movedPiece.type] ||
          (PIECE_VALUES[cell.type] >= 3 && chess.attackers(cell.square, enemy).length === 0);
        if (isHighValue) {
          attackedTargets.push({ square: cell.square, piece: cell.type });
        }
      }
    }
  }

  if (attackedTargets.length >= 2) {
    const names = attackedTargets
      .slice(0, 2)
      .map((t) => `${PIECE_NAMES[t.piece]} on ${t.square}`);
    return `${PIECE_NAMES[movedPiece.type]} on ${targetSquare} creates a double attack against the ${names[0]} and ${names[1]}`;
  }
  return null;
}

/**
 * Detects absolute pins along ranks, files, and diagonals against the enemy King.
 */
function detectPinAgainstEnemyKing(chess: Chess, moverColor: Color): string | null {
  const enemy: Color = moverColor === 'w' ? 'b' : 'w';
  let enemyKingSq: Square | null = null;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === enemy && cell.type === 'k') {
        enemyKingSq = cell.square;
        break;
      }
    }
  }
  if (!enemyKingSq) return null;

  const kf = FILES.indexOf(enemyKingSq[0]);
  const kr = RANKS.indexOf(enemyKingSq[1]);
  const directions = [
    { df: 1, dr: 0, sliders: ['r', 'q'] },
    { df: -1, dr: 0, sliders: ['r', 'q'] },
    { df: 0, dr: 1, sliders: ['r', 'q'] },
    { df: 0, dr: -1, sliders: ['r', 'q'] },
    { df: 1, dr: 1, sliders: ['b', 'q'] },
    { df: -1, dr: 1, sliders: ['b', 'q'] },
    { df: 1, dr: -1, sliders: ['b', 'q'] },
    { df: -1, dr: -1, sliders: ['b', 'q'] },
  ];

  for (const dir of directions) {
    let firstEnemy: { sq: Square; type: PieceSymbol } | null = null;
    let f = kf + dir.df;
    let r = kr + dir.dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const sq = `${FILES[f]}${RANKS[r]}` as Square;
      const p = chess.get(sq);
      if (p) {
        if (!firstEnemy) {
          if (p.color === enemy) {
            firstEnemy = { sq, type: p.type };
          } else {
            break;
          }
        } else {
          if (p.color === moverColor && dir.sliders.includes(p.type)) {
            return `Your ${PIECE_NAMES[p.type]} on ${sq} pins the ${PIECE_NAMES[firstEnemy.type]} on ${firstEnemy.sq} to the King`;
          }
          break;
        }
      }
      f += dir.df;
      r += dir.dr;
    }
  }
  return null;
}

/**
 * Counts how many central squares (d4, d5, e4, e5) a side controls.
 */
function countCenterControl(chess: Chess, color: Color): number {
  let score = 0;
  for (const sq of CENTER_SQUARES) {
    const p = chess.get(sq);
    if (p && p.color === color) score += 2;
    if (chess.attackers(sq, color).length > 0) score += 1;
  }
  return score;
}

export interface MoveEvaluationResult {
  cpl: number;
  grade: MoveGrade;
  movePlainText: string;
  summary: string;
  betterIdeaText?: string;
  tacticalTags: string[];
  shouldIntervene: boolean;
  pawnsLost: number;
  missedMate: boolean;
  allowedMate: boolean;
}

/**
 * Translates any UCI move into clear, beginner-friendly English (e.g. "Knight to f3", "Bishop captures f7").
 */
export function describeMovePlainly(fenBefore: string, moveUci: string): string {
  if (!moveUci || moveUci.length < 4) return moveUci;
  try {
    const chess = new Chess(fenBefore);
    const from = moveUci.slice(0, 2) as Square;
    const to = moveUci.slice(2, 4) as Square;
    const promo = moveUci.length > 4 ? (moveUci[4] as PieceSymbol) : undefined;
    const piece = chess.get(from);
    if (!piece) return `${from} to ${to}`;

    const target = chess.get(to);
    if (piece.type === 'k' && Math.abs(FILES.indexOf(from[0]) - FILES.indexOf(to[0])) === 2) {
      return to[0] === 'g' ? 'Castled kingside' : 'Castled queenside';
    }

    const pieceName = PIECE_NAMES[piece.type];
    if (promo) {
      return `Pawn promoted to ${PIECE_NAMES[promo]} on ${to}`;
    }
    if (target) {
      return `${pieceName} captured ${PIECE_NAMES[target.type]} on ${to}`;
    }
    return `${pieceName} from ${from} to ${to}`;
  } catch {
    return `${moveUci.slice(0, 2)} to ${moveUci.slice(2, 4)}`;
  }
}

/**
 * Explains in one clear sentence what the opponent just did and whether any of your pieces are in danger.
 */
export function describeOpponentThreat(
  fenBefore: string,
  fenAfter: string,
  moveUci: string,
  opponentColor: Color
): string {
  const playerColor: Color = opponentColor === 'w' ? 'b' : 'w';
  const plain = describeMovePlainly(fenBefore, moveUci);

  try {
    const afterBoard = new Chess(fenAfter);
    const to = moveUci.slice(2, 4) as Square;

    if (afterBoard.isCheckmate()) {
      return `Opponent played ${plain} for checkmate.`;
    }
    if (afterBoard.inCheck()) {
      return `Opponent played ${plain} — your King is in check! Move your King, block, or capture the attacker.`;
    }

    // Check if any of the player's pieces are now undefended / hanging
    const playerHanging = findHangingPieces(afterBoard, playerColor);
    if (playerHanging.length > 0) {
      const top = playerHanging[0];
      if (top.defenders === 0) {
        return `Opponent played ${plain}. Watch out: your ${PIECE_NAMES[top.piece]} on ${top.square} is unprotected and can be taken!`;
      }
      return `Opponent played ${plain}. Watch out: your ${PIECE_NAMES[top.piece]} on ${top.square} is under attack by a smaller piece.`;
    }

    // Check if the piece the opponent just moved attacks any of the player's pieces
    for (const row of afterBoard.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== playerColor || cell.type === 'k') continue;
        if (afterBoard.attackers(cell.square, opponentColor).includes(to)) {
          return `Opponent played ${plain}, putting pressure on your ${PIECE_NAMES[cell.type]} on ${cell.square}.`;
        }
      }
    }

    return `Opponent played ${plain}. Your pieces are safe for now.`;
  } catch {
    return `Opponent played ${plain}.`;
  }
}

/**
 * Evaluates a player's move against Stockfish's before/after evaluations and explains it in clear, everyday English.
 */
export function evaluatePlayerMove(params: {
  fenBefore: string;
  fenAfter: string;
  moveSan: string;
  moveUci: string;
  moverColor: Color;
  evalBefore: EngineScore | null;
  evalAfter: EngineScore | null;
  pvsBefore: PrincipalVariation[];
  isBookPosition?: boolean;
}): MoveEvaluationResult {
  const {
    fenBefore,
    fenAfter,
    moveSan,
    moveUci,
    moverColor,
    evalBefore,
    evalAfter,
    pvsBefore,
    isBookPosition,
  } = params;

  const mult = moverColor === 'w' ? 1 : -1;
  const bestPv = pvsBefore[0];
  const secondPv = pvsBefore[1];
  const bestMoveUci = bestPv?.uciMoves[0] ?? null;
  const bestMoveSan = bestMoveUci ? uciMoveToSan(fenBefore, bestMoveUci) : null;
  const bestMovePlain = bestMoveUci ? describeMovePlainly(fenBefore, bestMoveUci) : null;
  const movePlainText = describeMovePlainly(fenBefore, moveUci);

  const beforeCp = evalBefore ? scoreToCentipawns(evalBefore) * mult : 0;
  const afterCp = evalAfter ? scoreToCentipawns(evalAfter) * mult : beforeCp;
  const rawCpl = Math.max(0, Math.round(beforeCp - afterCp));

  const hadForcedMate = Boolean(evalBefore && evalBefore.type === 'mate' && evalBefore.value * mult > 0);
  const keepsForcedMate = Boolean(evalAfter && evalAfter.type === 'mate' && evalAfter.value * mult > 0);
  const missedMate = hadForcedMate && !keepsForcedMate;
  const allowedMate =
    Boolean(evalAfter && evalAfter.type === 'mate' && evalAfter.value * mult < 0) &&
    !(evalBefore && evalBefore.type === 'mate' && evalBefore.value * mult < 0);

  const beforeBoard = new Chess(fenBefore);
  const afterBoard = new Chess(fenAfter);
  const targetSq = moveUci.slice(2, 4) as Square;
  const fromSq = moveUci.slice(0, 2) as Square;
  const movedPiece = beforeBoard.get(fromSq);
  const capturedPiece = beforeBoard.get(targetSq);

  const hangingAfter = findHangingPieces(afterBoard, moverColor);
  const forkNote = detectFork(afterBoard, moverColor, targetSq);
  const pinNote = detectPinAgainstEnemyKing(afterBoard, moverColor);
  const centerDelta =
    countCenterControl(afterBoard, moverColor) - countCenterControl(beforeBoard, moverColor);

  const tacticalTags: string[] = [];
  if (afterBoard.isCheckmate()) tacticalTags.push('Checkmate');
  else if (afterBoard.isCheck()) tacticalTags.push('Check');
  if (moveSan === 'O-O' || moveSan === 'O-O-O') tacticalTags.push('King Safe');
  if (forkNote) tacticalTags.push('Double Attack');
  if (pinNote) tacticalTags.push('Pin');
  if (centerDelta >= 2) tacticalTags.push('Strong Center');
  if (hangingAfter.length > 0) tacticalTags.push('Piece in Danger');

  const beforeCastling = fenBefore.split(' ')[2] || '-';
  const afterCastling = fenAfter.split(' ')[2] || '-';
  const lostCastlingRights =
    moveSan !== 'O-O' &&
    moveSan !== 'O-O-O' &&
    ((moverColor === 'w' && /[KQ]/.test(beforeCastling) && !/[KQ]/.test(afterCastling)) ||
      (moverColor === 'b' && /[kq]/.test(beforeCastling) && !/[kq]/.test(afterCastling)));

  // Determine Move Grade
  let grade: MoveGrade = 'good';
  const matchesEngineBest = bestMoveUci === moveUci;
  const secondBestGap =
    bestPv && secondPv
      ? (scoreToCentipawns(bestPv.score) - scoreToCentipawns(secondPv.score)) * mult
      : 0;

  if (isBookPosition && rawCpl <= 25) {
    grade = 'book';
  } else if (missedMate || allowedMate || rawCpl >= 200) {
    grade = 'blunder';
  } else if (rawCpl >= 100) {
    grade = 'mistake';
  } else if (rawCpl >= 50) {
    grade = 'inaccuracy';
  } else if (
    (matchesEngineBest || rawCpl <= 10) &&
    hangingAfter.some((h) => h.square === targetSq && PIECE_VALUES[h.piece] >= 3) &&
    afterCp >= -30
  ) {
    grade = 'brilliant';
    tacticalTags.push('Sacrifice');
  } else if ((matchesEngineBest || rawCpl <= 15) && secondBestGap >= 120) {
    grade = 'great';
  } else if (matchesEngineBest || rawCpl <= 18) {
    grade = 'best';
  } else {
    grade = 'good';
  }

  // Build plain-English explanation (zero jargon!)
  let summary = '';
  let betterIdeaText: string | undefined;

  if (afterBoard.isCheckmate()) {
    summary = 'Checkmate! You trapped the opponent’s King and won the game.';
  } else if (grade === 'blunder' || grade === 'mistake' || grade === 'inaccuracy') {
    if (allowedMate) {
      summary = 'This move leaves your King exposed and lets your opponent force checkmate.';
    } else if (missedMate) {
      summary = 'You had a forced checkmate available here, and this move lets the opponent escape.';
    } else if (hangingAfter.length > 0) {
      const top = hangingAfter[0];
      if (top.defenders === 0) {
        summary = `Careful — your ${PIECE_NAMES[top.piece]} on ${top.square} has no defender and can be captured for free.`;
      } else {
        summary = `Careful — your ${PIECE_NAMES[top.piece]} on ${top.square} is attacked by a less valuable piece and will lose material.`;
      }
    } else if (lostCastlingRights) {
      summary = 'Moving your King early gives up the right to castle and leaves it less safe.';
    } else if (grade === 'blunder') {
      summary = 'This move gives away a big advantage and lets your opponent take over the game.';
    } else if (grade === 'mistake') {
      summary = 'This move puts you on the back foot and gives your opponent an easier attack.';
    } else {
      summary = 'This move is playable, but it slows down your plan and gives up a small edge.';
    }

    if (bestMovePlain && bestMoveUci !== moveUci) {
      betterIdeaText = `Better idea: Move your ${bestMovePlain}${bestMoveSan ? ` (${bestMoveSan})` : ''}.`;
    }
  } else if (grade === 'brilliant') {
    summary = 'Brilliant sacrifice! You offered material to open a winning attack against your opponent.';
  } else if (grade === 'great') {
    summary = 'Great find! That was the only strong move to keep control of this position.';
  } else if (grade === 'book') {
    summary = 'Classic opening move — this is one of the strongest ways Grandmasters start the game.';
  } else {
    const isDevelopingMinor =
      movedPiece &&
      (movedPiece.type === 'n' || movedPiece.type === 'b') &&
      ((moverColor === 'w' && fromSq[1] === '1') || (moverColor === 'b' && fromSq[1] === '8'));

    if (forkNote) {
      summary = `Nice tactic! ${forkNote}.`;
    } else if (pinNote) {
      summary = `Clever pin! ${pinNote}.`;
    } else if (moveSan === 'O-O' || moveSan === 'O-O-O') {
      summary = 'Smart move! Castling protects your King behind your pawns and activates your Rook.';
    } else if (capturedPiece) {
      summary = `Good capture! Taking the ${PIECE_NAMES[capturedPiece.type]} on ${targetSq} keeps you in strong shape.`;
    } else if (afterBoard.isCheck()) {
      summary = 'Good forcing check! You keep your opponent reacting to your threats.';
    } else if (isDevelopingMinor) {
      summary = `Nice development! Bringing your ${PIECE_NAMES[movedPiece.type]} to ${targetSq} activates it toward the action.`;
    } else if (centerDelta >= 2) {
      summary = 'Strong move! Controlling the center squares gives your pieces more room to attack.';
    } else if (grade === 'best') {
      summary = `Top choice! Moving your ${movedPiece ? PIECE_NAMES[movedPiece.type] : 'piece'} to ${targetSq} puts it on its most active square.`;
    } else {
      summary = `Solid move! Your ${movedPiece ? PIECE_NAMES[movedPiece.type] : 'piece'} is safe on ${targetSq} and keeps your position healthy.`;
    }
  }

  const pawnsLost = Number((Math.min(rawCpl, 1500) / 100).toFixed(1));
  const shouldIntervene = rawCpl >= 180 || missedMate || allowedMate;

  return {
    cpl: rawCpl,
    grade,
    movePlainText,
    summary,
    betterIdeaText,
    tacticalTags,
    shouldIntervene,
    pawnsLost,
    missedMate,
    allowedMate,
  };
}

export interface HintPieceInfo {
  pieceName: string;
  pieceType: PieceSymbol;
  color: Color;
  from: Square;
  to: Square;
  san: string | null;
}

/**
 * Extracts exact piece metadata for the engine's recommended move.
 */
export function describeHintPiece(fen: string, bestMoveUci: string): HintPieceInfo | null {
  if (!bestMoveUci || bestMoveUci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const from = bestMoveUci.slice(0, 2) as Square;
    const to = bestMoveUci.slice(2, 4) as Square;
    const piece = chess.get(from);
    if (!piece) return null;
    const san = uciMoveToSan(fen, bestMoveUci);
    return {
      pieceName: PIECE_NAMES[piece.type],
      pieceType: piece.type,
      color: piece.color,
      from,
      to,
      san,
    };
  } catch {
    return null;
  }
}

/**
 * Generates Tier 1 strategic text clue explicitly identifying which piece to move and why.
 */
export function buildTier1HintClue(fen: string, bestMoveUci: string): string {
  const chess = new Chess(fen);
  const from = bestMoveUci.slice(0, 2) as Square;
  const to = bestMoveUci.slice(2, 4) as Square;
  const piece = chess.get(from);
  if (!piece) return 'Look for your most active forcing move in this position.';

  const targetPiece = chess.get(to);
  const fileIndex = FILES.indexOf(to[0]);
  const zone =
    fileIndex <= 2 ? 'the queenside' : fileIndex >= 5 ? 'the kingside' : 'the center';

  // Check if castling
  if (piece.type === 'k' && Math.abs(FILES.indexOf(from[0]) - fileIndex) === 2) {
    return `Castle with your King on ${from} to tuck it into safety and activate your Rook.`;
  }

  // Test if the move gives check
  const testChess = new Chess(fen);
  let givesCheck = false;
  try {
    const m = testChess.move({
      from,
      to,
      promotion: bestMoveUci.length > 4 ? bestMoveUci[4] : undefined,
    });
    if (m) givesCheck = testChess.isCheck();
  } catch {
    // ignore
  }

  const name = PIECE_NAMES[piece.type];
  if (givesCheck) {
    return `Move your ${name} on ${from} — look for a forcing check aiming toward ${zone}.`;
  }
  if (targetPiece) {
    return `Move your ${name} on ${from} — spot a tactical capture toward ${zone} to win material or disrupt coordination.`;
  }
  if (piece.type === 'p') {
    return `Move your Pawn on ${from} — advance it in ${zone} to claim space or challenge your opponent's structure.`;
  }
  return `Move your ${name} on ${from} — activate it toward ${zone} to increase pressure.`;
}

/**
 * Lightweight Web Audio synthesizer for crisp tactile chess feedback (no external audio assets).
 */
class ChessAudio {
  private ctx: AudioContext | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  play(type: 'move' | 'capture' | 'check' | 'blunder' | 'castle', enabled: boolean) {
    if (!enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'move') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.055);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now);
      osc.stop(now + 0.065);
    } else if (type === 'capture') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.09);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === 'castle') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.setValueAtTime(270, now + 0.06);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.start(now);
      osc.stop(now + 0.135);
    } else if (type === 'check') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(740, now + 0.12);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.16);
    } else if (type === 'blunder') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.linearRampToValueAtTime(185, now + 0.18);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    }
  }
}

export const chessAudio = new ChessAudio();
