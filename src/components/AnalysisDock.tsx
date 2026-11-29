import React from 'react';
import {
  BookOpen,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { GRADE_META, calculateAccuracy } from '../coaching/tacticalCoach';
import { formatScore } from '../engine/StockfishController';
import type { Color } from 'chess.js';
import type {
  AnnotatedMove,
  CloudEvalData,
  EngineTelemetry,
  OpeningExplorerData,
  StudyPosition,
  TablebaseData,
} from '../types/chess';

export type DockTab = 'coach' | 'engine' | 'opening';

interface AnalysisDockProps {
  activeTab: DockTab;
  onTabChange: (tab: DockTab) => void;
  telemetry: EngineTelemetry;
  cloudEval: CloudEvalData | null;
  openingData: OpeningExplorerData | null;
  tablebaseData: TablebaseData | null;
  pieceCount: number;
  moves: AnnotatedMove[];
  viewPly: number;
  onSelectPly: (ply: number) => void;
  activeStudy: StudyPosition | null;
  onClearStudy: () => void;
  opponentElo: number;
  onEloChange: (elo: number) => void;
  playMode: 'vs-engine' | 'analysis';
  playerColor: Color;
  onPlayUciMove: (uci: string) => void;
  onPreviewUciArrow: (uci: string | null) => void;
  gmExplanation: string | null;
  gmError: string | null;
  gmLoading: boolean;
  onAskGmCoach: () => void;
  isEvaluatingMove: boolean;
}

function formatNps(nps: number): string {
  if (!nps) return '—';
  if (nps >= 1_000_000) return `${(nps / 1_000_000).toFixed(2)}M/s`;
  if (nps >= 1_000) return `${Math.round(nps / 1_000)}k/s`;
  return `${nps}/s`;
}

function describeElo(elo: number): string {
  if (elo >= 3200) return '3200+ Uncapped GM';
  if (elo >= 2600) return `${elo} · GM`;
  if (elo >= 2200) return `${elo} · Master`;
  if (elo >= 1800) return `${elo} · Expert`;
  if (elo >= 1320) return `${elo} · Club`;
  if (elo >= 800) return `${elo} · Casual`;
  return `${elo} · Beginner`;
}

export const AnalysisDock: React.FC<AnalysisDockProps> = ({
  activeTab,
  onTabChange,
  telemetry,
  cloudEval,
  openingData,
  tablebaseData,
  pieceCount,
  moves,
  viewPly,
  onSelectPly,
  activeStudy,
  onClearStudy,
  opponentElo,
  onEloChange,
  playMode,
  playerColor,
  onPlayUciMove,
  onPreviewUciArrow,
  gmExplanation,
  gmError,
  gmLoading,
  onAskGmCoach,
  isEvaluatingMove,
}) => {
  const viewedMove = viewPly > 0 ? moves[viewPly - 1] ?? null : null;
  // In vs-engine mode at the latest ply, keep showing YOUR last graded move even after Stockfish replies!
  const isAtLatestBotReply =
    playMode === 'vs-engine' &&
    viewPly === moves.length &&
    viewedMove !== null &&
    viewedMove.color !== playerColor;

  const focusMove: AnnotatedMove | null = isAtLatestBotReply
    ? moves[viewPly - 2] ?? null
    : viewedMove;
  const opponentReplyMove: AnnotatedMove | null = isAtLatestBotReply ? viewedMove : null;

  const whiteAcc = calculateAccuracy(moves, 'w');
  const blackAcc = calculateAccuracy(moves, 'b');

  // Group moves into full-move pairs for standard 2-column PGN sheet
  const moveRows: Array<{ moveNumber: number; white?: AnnotatedMove; black?: AnnotatedMove }> = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m.color === 'w') {
      moveRows.push({ moveNumber: m.moveNumber, white: m });
    } else {
      const last = moveRows[moveRows.length - 1];
      if (last && !last.black && last.moveNumber === m.moveNumber) {
        last.black = m;
      } else {
        moveRows.push({ moveNumber: m.moveNumber, black: m });
      }
    }
  }

  const tabs: Array<{ id: DockTab; label: string }> = [
    { id: 'coach', label: 'Coach & Moves' },
    { id: 'engine', label: pieceCount <= 7 ? 'Engine & TB' : 'Engine Lines' },
    { id: 'opening', label: 'Opening Book' },
  ];

  const totalMasterGames = openingData
    ? openingData.white + openingData.draws + openingData.black
    : 0;

  return (
    <section
      aria-label="Coaching and analysis panel"
      className="flex flex-col rounded-2xl border border-[#F4EFE6]/10 bg-[#1A1815] overflow-hidden"
    >
      {/* Clean 3-Tab Segmented Bar */}
      <div className="p-2 border-b border-[#F4EFE6]/8 bg-[#151411]">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#100F0D]" role="tablist">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(tab.id)}
                className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#282520] text-[#F4EFE6] shadow-sm'
                    : 'text-[#9C968B] hover:text-[#F4EFE6]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 max-h-[540px] lg:max-h-[660px]">
        {/* ==================== TAB 1: COACH & MOVES ==================== */}
        {activeTab === 'coach' && (
          <div className="space-y-5">
            {/* Active Study Briefing */}
            {activeStudy && (
              <div className="pb-4 border-b border-[#F4EFE6]/8 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#E5C16C]">
                    Study · {activeStudy.category}
                  </span>
                  <button
                    type="button"
                    onClick={onClearStudy}
                    className="text-xs text-[#9C968B] hover:text-[#F4EFE6] underline underline-offset-4 cursor-pointer"
                  >
                    Exit Study
                  </button>
                </div>
                <h3 className="font-display text-base font-semibold text-[#F4EFE6]">
                  {activeStudy.title}
                </h3>
                <p className="text-xs leading-relaxed text-[#D6CFC2]">{activeStudy.coachBrief}</p>
              </div>
            )}

            {/* Move Feedback + Single Ask GM Coach Action */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-[#F4EFE6]">
                  Coach Feedback
                </h3>
                <button
                  type="button"
                  disabled={gmLoading}
                  onClick={onAskGmCoach}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-[#F4EFE6]/14 bg-[#24211D] px-3 text-xs font-medium text-[#F4EFE6] hover:bg-[#2E2A25] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {gmLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C89B3C]" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#C89B3C]" />
                  )}
                  <span>{gmLoading ? 'Thinking...' : 'Ask GM Coach'}</span>
                </button>
              </div>

              {focusMove ? (
                <div className="space-y-3">
                  {/* Your Move Verdict in Plain English */}
                  <div className="rounded-xl bg-[#141311] border border-[#F4EFE6]/8 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-[#F4EFE6]">
                        {playMode === 'vs-engine' && focusMove.color === playerColor
                          ? 'Your last move: '
                          : ''}
                        {focusMove.movePlainText || focusMove.san}
                      </div>
                      {focusMove.grade && (
                        <span
                          className={`text-xs font-semibold ${GRADE_META[focusMove.grade].colorClass}`}
                        >
                          {GRADE_META[focusMove.grade].symbol} {GRADE_META[focusMove.grade].label}
                        </span>
                      )}
                      {isEvaluatingMove && !focusMove.grade && (
                        <span className="inline-flex items-center gap-1 text-xs text-[#A8A297]">
                          <Loader2 className="w-3 h-3 animate-spin text-[#C89B3C]" />
                          Checking move...
                        </span>
                      )}
                    </div>

                    <p className="text-sm leading-relaxed text-[#E2DDD3]">
                      {focusMove.coachSummary ||
                        'Checking how strong this move is with Stockfish 19...'}
                    </p>

                    {focusMove.betterIdeaText && (
                      <div className="pt-2 border-t border-[#F4EFE6]/8 flex items-center justify-between gap-2">
                        <p className="text-xs leading-relaxed text-[#E5C16C]">
                          {focusMove.betterIdeaText}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Opponent's Latest Reply & Any Threat Warning */}
                  {opponentReplyMove && (
                    <div className="rounded-xl bg-[#1F1C18] border border-[#F4EFE6]/8 px-3.5 py-2.5 space-y-1">
                      <div className="text-[11px] font-semibold text-[#A8A297]">
                        Opponent’s reply ({opponentReplyMove.san})
                      </div>
                      <p className="text-xs leading-relaxed text-[#E4DFD5]">
                        {opponentReplyMove.threatNote || opponentReplyMove.coachSummary}
                      </p>
                    </div>
                  )}
                </div>
              ) : opponentReplyMove ? (
                <div className="rounded-xl bg-[#1F1C18] border border-[#F4EFE6]/8 px-3.5 py-3 space-y-1">
                  <div className="text-xs font-semibold text-[#E5C16C]">
                    Opponent’s opening move ({opponentReplyMove.san})
                  </div>
                  <p className="text-sm leading-relaxed text-[#E4DFD5]">
                    {opponentReplyMove.threatNote || opponentReplyMove.coachSummary}
                  </p>
                </div>
              ) : (
                <p className="text-sm leading-relaxed text-[#A8A297]">
                  Make a move on the board to see plain-English coaching on whether your move was
                  strong, why it worked, and if any of your pieces are in danger.
                </p>
              )}

              {gmExplanation && (
                <div className="rounded-xl bg-[#141311] border border-[#C89B3C]/25 p-3.5 space-y-1">
                  <div className="text-[11px] font-semibold text-[#E5C16C]">GM Coach Plan</div>
                  <p className="text-xs sm:text-sm leading-relaxed text-[#E4DFD5]">
                    {gmExplanation}
                  </p>
                </div>
              )}

              {gmError && (
                <p className="text-xs leading-relaxed text-[#F0A07C] bg-[#241916] rounded-xl p-3 border border-[#D64545]/30">
                  {gmError}
                </p>
              )}
            </div>

            {/* Integrated Move History & Accuracy (no extra tab switching needed) */}
            <div className="pt-4 border-t border-[#F4EFE6]/8 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-[#F4EFE6]">Moves</h4>
                {(whiteAcc !== null || blackAcc !== null) && (
                  <div className="font-mono text-xs text-[#A8A297] tabular-nums">
                    W {whiteAcc !== null ? `${whiteAcc.toFixed(1)}%` : '—'} · B{' '}
                    {blackAcc !== null ? `${blackAcc.toFixed(1)}%` : '—'}
                  </div>
                )}
              </div>

              {/* Compact Replay Controls */}
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  aria-label="First move"
                  disabled={viewPly === 0}
                  onClick={() => onSelectPly(0)}
                  className="min-h-[38px] flex items-center justify-center rounded-lg bg-[#23201C] text-[#F4EFE6] hover:bg-[#2E2A25] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronFirst className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Previous move"
                  disabled={viewPly === 0}
                  onClick={() => onSelectPly(Math.max(0, viewPly - 1))}
                  className="min-h-[38px] flex items-center justify-center rounded-lg bg-[#23201C] text-[#F4EFE6] hover:bg-[#2E2A25] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next move"
                  disabled={viewPly >= moves.length}
                  onClick={() => onSelectPly(Math.min(moves.length, viewPly + 1))}
                  className="min-h-[38px] flex items-center justify-center rounded-lg bg-[#23201C] text-[#F4EFE6] hover:bg-[#2E2A25] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Latest move"
                  disabled={viewPly >= moves.length}
                  onClick={() => onSelectPly(moves.length)}
                  className="min-h-[38px] flex items-center justify-center rounded-lg bg-[#23201C] text-[#F4EFE6] hover:bg-[#2E2A25] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLast className="w-4 h-4" />
                </button>
              </div>

              {moveRows.length > 0 ? (
                <div className="max-h-[220px] overflow-y-auto divide-y divide-[#F4EFE6]/6 font-mono text-xs tabular-nums pr-1">
                  {moveRows.map((row) => (
                    <div
                      key={row.moveNumber}
                      className="grid grid-cols-[34px_1fr_1fr] items-center py-0.5"
                    >
                      <span className="text-[#857F75]">{row.moveNumber}.</span>
                      {row.white ? (
                        <button
                          type="button"
                          onClick={() => onSelectPly(row.white!.ply)}
                          className={`text-left px-2 py-1.5 rounded-md flex items-center justify-between gap-1 cursor-pointer ${
                            viewPly === row.white.ply
                              ? 'bg-[#C89B3C]/22 text-[#F4EFE6] font-semibold'
                              : 'text-[#E4DFD5] hover:bg-white/[0.05]'
                          }`}
                        >
                          <span>{row.white.san}</span>
                          {row.white.grade && (
                            <span className={GRADE_META[row.white.grade].colorClass}>
                              {GRADE_META[row.white.grade].symbol}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span className="px-2 text-[#6B665D]">...</span>
                      )}

                      {row.black ? (
                        <button
                          type="button"
                          onClick={() => onSelectPly(row.black!.ply)}
                          className={`text-left px-2 py-1.5 rounded-md flex items-center justify-between gap-1 cursor-pointer ${
                            viewPly === row.black.ply
                              ? 'bg-[#C89B3C]/22 text-[#F4EFE6] font-semibold'
                              : 'text-[#E4DFD5] hover:bg-white/[0.05]'
                          }`}
                        >
                          <span>{row.black.san}</span>
                          {row.black.grade && (
                            <span className={GRADE_META[row.black.grade].colorClass}>
                              {GRADE_META[row.black.grade].symbol}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span />
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#857F75] py-2">
                  Moves appear here with accuracy and move grades as you play.
                </p>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 2: ENGINE LINES & TABLEBASE ==================== */}
        {activeTab === 'engine' && (
          <div className="space-y-5">
            {/* Opponent Elo Slider (400 to 3200+ Uncapped) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <label htmlFor="elo-slider-dock" className="font-semibold text-[#F4EFE6]">
                  {playMode === 'vs-engine' ? 'Opponent Strength' : 'Target Bot Elo'}
                </label>
                <span className="font-mono font-semibold text-[#E5C16C] tabular-nums">
                  {describeElo(opponentElo)}
                </span>
              </div>
              <input
                id="elo-slider-dock"
                type="range"
                min={400}
                max={3200}
                step={50}
                value={opponentElo}
                onChange={(e) => onEloChange(Number(e.target.value))}
                className="elo-slider w-full"
              />
              <div className="flex justify-between font-mono text-[10px] text-[#857F75] tabular-nums">
                <span>400 Beginner</span>
                <span>1500 Club</span>
                <span>2400 IM</span>
                <span>3200+ GM</span>
              </div>
            </div>

            {/* Live UCI Telemetry */}
            <div className="pt-3 border-t border-[#F4EFE6]/8 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#C89B3C]" />
                  <span className="text-xs font-semibold text-[#F4EFE6]">
                    {telemetry.engineName}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#9C968B] tabular-nums">
                  {telemetry.depth > 0 ? `d${telemetry.depth}` : 'Ready'} · {formatNps(telemetry.nps)} ·{' '}
                  {formatScore(telemetry.pvs[0]?.score ?? cloudEval?.pvs[0]?.score ?? null)}
                </span>
              </div>

              {/* Top 3 MultiPV Lines */}
              {telemetry.pvs.length > 0 ? (
                <div className="divide-y divide-[#F4EFE6]/6">
                  {telemetry.pvs.slice(0, 3).map((pv) => {
                    const firstUci = pv.uciMoves[0];
                    return (
                      <button
                        key={pv.multipv}
                        type="button"
                        onClick={() => firstUci && onPlayUciMove(firstUci)}
                        onMouseEnter={() => onPreviewUciArrow(firstUci || null)}
                        onMouseLeave={() => onPreviewUciArrow(null)}
                        className="w-full text-left py-2.5 px-2 -mx-2 rounded-lg hover:bg-white/[0.04] transition-colors flex items-baseline gap-3 cursor-pointer"
                      >
                        <span className="font-mono text-xs font-semibold text-[#E5C16C] w-11 shrink-0 tabular-nums">
                          {formatScore(pv.score)}
                        </span>
                        <span className="font-mono text-xs text-[#E4DFD5] leading-relaxed break-words">
                          {pv.sanLine || pv.uciMoves.slice(0, 6).join(' ')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#9C968B] py-1">Calculating top lines...</p>
              )}
            </div>

            {/* Lichess Cloud Eval (Depth 40+ when cached) */}
            {cloudEval && cloudEval.pvs.length > 0 && (
              <div className="pt-4 border-t border-[#F4EFE6]/8 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#F4EFE6]">Lichess Cloud Eval</span>
                  <span className="font-mono text-[11px] text-[#9C968B] tabular-nums">
                    Depth {cloudEval.depth}
                  </span>
                </div>
                <div className="divide-y divide-[#F4EFE6]/6">
                  {cloudEval.pvs.slice(0, 3).map((pv, idx) => {
                    const firstUci = pv.moves.split(/\s+/)[0];
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => firstUci && onPlayUciMove(firstUci)}
                        onMouseEnter={() => onPreviewUciArrow(firstUci || null)}
                        onMouseLeave={() => onPreviewUciArrow(null)}
                        className="w-full text-left py-2 px-2 -mx-2 rounded-lg hover:bg-white/[0.04] transition-colors flex items-baseline gap-3 cursor-pointer"
                      >
                        <span className="font-mono text-xs font-semibold text-[#38BDF8] w-11 shrink-0 tabular-nums">
                          {formatScore(pv.score)}
                        </span>
                        <span className="font-mono text-xs text-[#CFC9BE] leading-relaxed break-words">
                          {pv.sanLine}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Syzygy 7-Piece Tablebase (Auto-active when <= 7 pieces) */}
            {pieceCount <= 7 && (
              <div className="pt-4 border-t border-[#C89B3C]/25 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-[#C89B3C]" />
                    <h4 className="text-xs font-semibold text-[#F4EFE6]">
                      Syzygy 7-Piece Tablebase
                    </h4>
                  </div>
                  {tablebaseData && (
                    <span className="font-mono text-xs font-semibold text-[#E5C16C] capitalize">
                      {tablebaseData.category.replace('-', ' ')}
                      {tablebaseData.dtz !== null ? ` · DTZ ${Math.abs(tablebaseData.dtz)}` : ''}
                    </span>
                  )}
                </div>

                {tablebaseData && tablebaseData.moves.length > 0 ? (
                  <div className="divide-y divide-[#F4EFE6]/6">
                    {tablebaseData.moves.slice(0, 6).map((m) => (
                      <button
                        key={m.uci}
                        type="button"
                        onClick={() => onPlayUciMove(m.uci)}
                        onMouseEnter={() => onPreviewUciArrow(m.uci)}
                        onMouseLeave={() => onPreviewUciArrow(null)}
                        className="w-full py-2 px-2 -mx-2 rounded-lg hover:bg-white/[0.04] flex items-center justify-between text-xs cursor-pointer"
                      >
                        <span className="font-mono font-semibold text-[#F4EFE6]">{m.san}</span>
                        <span className="font-mono text-[#A8A297] tabular-nums">
                          {m.checkmate
                            ? 'Checkmate'
                            : m.category === 'loss'
                              ? 'Wins for mover'
                              : m.category === 'win'
                                ? 'Loses for mover'
                                : 'Draw'}
                          {m.dtz !== null ? ` · DTZ ${Math.abs(m.dtz)}` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#9C968B]">
                    {tablebaseData
                      ? 'Terminal endgame position.'
                      : 'Querying Syzygy tablebase...'}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: OPENING BOOK ==================== */}
        {activeTab === 'opening' && (
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#C89B3C]" />
                <h3 className="font-display text-base font-semibold text-[#F4EFE6]">
                  Masters Opening Explorer
                </h3>
              </div>
              {openingData?.name ? (
                <div className="text-sm text-[#E4DFD5]">
                  <span className="font-mono text-xs font-semibold text-[#E5C16C] mr-2">
                    {openingData.eco}
                  </span>
                  <span>{openingData.name}</span>
                </div>
              ) : (
                <p className="text-xs text-[#9C968B]">
                  {totalMasterGames > 0
                    ? 'Master tournament position'
                    : 'Outside the Lichess Masters database.'}
                </p>
              )}
            </div>

            {openingData && totalMasterGames > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#A8A297] tabular-nums">
                  <span>{totalMasterGames.toLocaleString()} master games</span>
                  <span>
                    W {Math.round((openingData.white / totalMasterGames) * 100)}% · D{' '}
                    {Math.round((openingData.draws / totalMasterGames) * 100)}% · B{' '}
                    {Math.round((openingData.black / totalMasterGames) * 100)}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-[#2B2823]">
                  <div
                    className="h-full bg-[#EAE2D3]"
                    style={{ width: `${(openingData.white / totalMasterGames) * 100}%` }}
                  />
                  <div
                    className="h-full bg-[#857F75]"
                    style={{ width: `${(openingData.draws / totalMasterGames) * 100}%` }}
                  />
                  <div
                    className="h-full bg-[#3A352F]"
                    style={{ width: `${(openingData.black / totalMasterGames) * 100}%` }}
                  />
                </div>
              </div>
            )}

            {openingData && openingData.moves.length > 0 ? (
              <div className="pt-2 border-t border-[#F4EFE6]/8 divide-y divide-[#F4EFE6]/6">
                {openingData.moves.map((m) => {
                  const total = m.white + m.draws + m.black || 1;
                  const wPct = Math.round((m.white / total) * 100);
                  const dPct = Math.round((m.draws / total) * 100);
                  const bPct = Math.max(0, 100 - wPct - dPct);

                  return (
                    <button
                      key={m.uci}
                      type="button"
                      onClick={() => onPlayUciMove(m.uci)}
                      onMouseEnter={() => onPreviewUciArrow(m.uci)}
                      onMouseLeave={() => onPreviewUciArrow(null)}
                      className="w-full py-2.5 px-2 -mx-2 rounded-lg hover:bg-white/[0.04] transition-colors flex items-center gap-3 cursor-pointer"
                    >
                      <span className="font-mono text-sm font-semibold text-[#F4EFE6] w-14 text-left shrink-0">
                        {m.san}
                      </span>
                      <span className="font-mono text-[11px] text-[#9C968B] w-16 text-right shrink-0 tabular-nums">
                        {total.toLocaleString()}
                      </span>
                      <div className="flex-1 flex flex-col gap-1">
                        <div className="h-2 rounded-full overflow-hidden flex bg-[#2A2722]">
                          <div className="bg-[#EAE2D3]" style={{ width: `${wPct}%` }} />
                          <div className="bg-[#857F75]" style={{ width: `${dPct}%` }} />
                          <div className="bg-[#38332D]" style={{ width: `${bPct}%` }} />
                        </div>
                        <div className="flex justify-between font-mono text-[10px] text-[#9C968B] tabular-nums">
                          <span>{wPct}%</span>
                          <span>{dPct}%</span>
                          <span>{bPct}%</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#9C968B] pt-2">
                No master games recorded for this exact position. Check Engine Lines for Stockfish 19
                analysis.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
