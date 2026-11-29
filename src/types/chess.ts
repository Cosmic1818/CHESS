import type { Color, PieceSymbol, Square } from 'chess.js';

export type MoveGrade =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'book';

export interface EngineScore {
  type: 'cp' | 'mate';
  /** Always normalized to White's perspective (+ favors White, - favors Black). */
  value: number;
}

export interface PrincipalVariation {
  multipv: number;
  depth: number;
  seldepth?: number;
  score: EngineScore;
  uciMoves: string[];
  sanMoves: string[];
  /** Formatted SAN string with move numbers, e.g. "12. Nxd5 exd5 13. Bb5+" */
  sanLine: string;
}

export interface EngineTelemetry {
  depth: number;
  seldepth: number;
  nodes: number;
  nps: number;
  timeMs: number;
  pvs: PrincipalVariation[];
  bestMoveUci: string | null;
  engineName: string;
  isSearching: boolean;
}

export interface AnnotatedMove {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  fenBefore: string;
  fenAfter: string;
  evalBefore: EngineScore | null;
  evalAfter: EngineScore | null;
  cpl: number | null;
  grade: MoveGrade | null;
  bestMoveUci?: string;
  bestMoveSan?: string;
  movePlainText?: string;
  coachSummary?: string;
  betterIdeaText?: string;
  threatNote?: string;
  tacticalTags?: string[];
}

export interface BlunderAlert {
  moveSan: string;
  moveUci: string;
  from: Square;
  to: Square;
  pawnsLost: number;
  cpl: number;
  missedMate: boolean;
  allowedMate: boolean;
  reason: string;
  bestMoveSan: string | null;
  bestMoveUci: string | null;
  fenBefore: string;
}

export interface CloudEvalPV {
  moves: string;
  sanLine: string;
  score: EngineScore;
}

export interface CloudEvalData {
  fen: string;
  depth: number;
  knodes: number;
  pvs: CloudEvalPV[];
}

export interface OpeningMoveStat {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating: number;
}

export interface OpeningExplorerData {
  eco: string | null;
  name: string | null;
  white: number;
  draws: number;
  black: number;
  moves: OpeningMoveStat[];
}

export interface TablebaseMove {
  uci: string;
  san: string;
  category: string;
  dtz: number | null;
  dtm: number | null;
  zeroing: boolean;
  checkmate: boolean;
  stalemate: boolean;
}

export interface TablebaseData {
  category: string;
  dtz: number | null;
  dtm: number | null;
  checkmate: boolean;
  stalemate: boolean;
  insufficient_material: boolean;
  moves: TablebaseMove[];
}

export interface StudyPosition {
  id: string;
  title: string;
  category: 'Endgame' | 'Tactics' | 'Opening Defense';
  difficulty: 'Intermediate' | 'Advanced' | 'Master';
  playerColor: Color;
  fen: string;
  objective: string;
  coachBrief: string;
  keyIdea: string;
}

export interface BoardArrow {
  from: Square;
  to: Square;
  color: 'emerald' | 'gold' | 'crimson' | 'sky';
}

export type BoardThemeId = 'walnut' | 'slate' | 'tournament';

export interface BoardTheme {
  id: BoardThemeId;
  label: string;
  light: string;
  dark: string;
  coordLight: string;
  coordDark: string;
}

export interface CapturedPieces {
  w: PieceSymbol[];
  b: PieceSymbol[];
  advantage: number; // + favors White, - favors Black
}
