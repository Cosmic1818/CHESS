import React from 'react';
import type { Color } from 'chess.js';
import { X } from 'lucide-react';
import { BOARD_THEMES } from './ChessBoard';
import type { BoardThemeId } from '../types/chess';

interface NewGameModalProps {
  isOpen: boolean;
  onClose: () => void;
  playMode: 'vs-engine' | 'analysis';
  playerColor: Color;
  opponentElo: number;
  blunderGuardEnabled: boolean;
  boardTheme: BoardThemeId;
  onChangeTheme: (theme: BoardThemeId) => void;
  onToggleBlunderGuard: (enabled: boolean) => void;
  onStartNewGame: (config: {
    mode: 'vs-engine' | 'analysis';
    playerColor: Color;
    elo: number;
  }) => void;
}

const ELO_PRESETS = [
  { label: 'Beginner', elo: 600 },
  { label: 'Club', elo: 1400 },
  { label: 'Expert', elo: 2000 },
  { label: 'Master', elo: 2500 },
  { label: 'GM 3200+', elo: 3200 },
];

export const NewGameModal: React.FC<NewGameModalProps> = ({
  isOpen,
  onClose,
  playMode,
  playerColor,
  opponentElo,
  blunderGuardEnabled,
  boardTheme,
  onChangeTheme,
  onToggleBlunderGuard,
  onStartNewGame,
}) => {
  const [mode, setMode] = React.useState<'vs-engine' | 'analysis'>(playMode);
  const [color, setColor] = React.useState<Color>(playerColor);
  const [elo, setElo] = React.useState<number>(opponentElo);

  React.useEffect(() => {
    if (isOpen) {
      setMode(playMode);
      setColor(playerColor);
      setElo(opponentElo);
    }
  }, [isOpen, playMode, playerColor, opponentElo]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New game and engine settings"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#F4EFE6]/12 bg-[#1A1815] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#F4EFE6]/8">
          <h2 className="font-display text-xl font-semibold text-[#F4EFE6]">
            New Game &amp; Board Setup
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#A8A297] hover:text-[#F4EFE6] hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[78vh] overflow-y-auto">
          {/* Mode */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#D6CFC2]">Session Mode</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('vs-engine')}
                className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'vs-engine'
                    ? 'border-[#C89B3C] bg-[#C89B3C]/16 text-[#F4EFE6]'
                    : 'border-[#F4EFE6]/10 bg-[#221F1B] text-[#A8A297] hover:text-[#F4EFE6]'
                }`}
              >
                Play vs Stockfish 19
              </button>
              <button
                type="button"
                onClick={() => setMode('analysis')}
                className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'analysis'
                    ? 'border-[#C89B3C] bg-[#C89B3C]/16 text-[#F4EFE6]'
                    : 'border-[#F4EFE6]/10 bg-[#221F1B] text-[#A8A297] hover:text-[#F4EFE6]'
                }`}
              >
                Analysis Sandbox
              </button>
            </div>
          </div>

          {/* Side Selection */}
          {mode === 'vs-engine' && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#D6CFC2]">Play As</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setColor('w')}
                  className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    color === 'w'
                      ? 'border-[#C89B3C] bg-[#EAE2D3] text-[#141311]'
                      : 'border-[#F4EFE6]/10 bg-[#221F1B] text-[#A8A297] hover:text-[#F4EFE6]'
                  }`}
                >
                  White (First Move)
                </button>
                <button
                  type="button"
                  onClick={() => setColor('b')}
                  className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    color === 'b'
                      ? 'border-[#C89B3C] bg-[#2D2A26] text-[#F4EFE6]'
                      : 'border-[#F4EFE6]/10 bg-[#221F1B] text-[#A8A297] hover:text-[#F4EFE6]'
                  }`}
                >
                  Black
                </button>
              </div>
            </div>
          )}

          {/* Elo Strength Calibration */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#D6CFC2]">Stockfish 19 Opponent Elo</span>
              <span className="font-mono font-semibold text-[#E5C16C] tabular-nums">
                {elo >= 3200 ? '3200+ Uncapped NNUE' : `${elo} Elo`}
              </span>
            </div>
            <input
              type="range"
              min={400}
              max={3200}
              step={50}
              value={elo}
              onChange={(e) => setElo(Number(e.target.value))}
              className="elo-slider w-full"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {ELO_PRESETS.map((p) => (
                <button
                  key={p.elo}
                  type="button"
                  onClick={() => setElo(p.elo)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    elo === p.elo
                      ? 'bg-[#C89B3C] text-[#141311] font-semibold'
                      : 'bg-[#24211D] text-[#CFC9BE] hover:bg-[#302C26]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Blunder Intervention Toggle */}
          <div className="flex items-center justify-between gap-4 py-3 border-y border-[#F4EFE6]/8">
            <div>
              <div className="text-xs font-semibold text-[#F4EFE6]">Blunder Intervention</div>
              <p className="text-[11px] text-[#9C968B]">
                Pause engine reply and offer a takeback when a move drops 1.8+ pawns
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={blunderGuardEnabled}
              onClick={() => onToggleBlunderGuard(!blunderGuardEnabled)}
              className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                blunderGuardEnabled ? 'bg-[#C89B3C]' : 'bg-[#35312B]'
              }`}
            >
              <span
                className={`block w-6 h-6 rounded-full bg-[#141311] transition-transform ${
                  blunderGuardEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Board Theme */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#D6CFC2]">Board Surface</div>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
                const t = BOARD_THEMES[id];
                const active = boardTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeTheme(id)}
                    className={`min-h-[44px] px-2.5 py-2 rounded-xl border flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[#C89B3C] bg-[#28241D] text-[#F4EFE6]'
                        : 'border-[#F4EFE6]/10 bg-[#201D19] text-[#A8A297]'
                    }`}
                  >
                    <span className="grid grid-cols-2 w-5 h-5 rounded overflow-hidden shrink-0">
                      <span style={{ backgroundColor: t.light }} />
                      <span style={{ backgroundColor: t.dark }} />
                      <span style={{ backgroundColor: t.dark }} />
                      <span style={{ backgroundColor: t.light }} />
                    </span>
                    <span className="truncate">{t.label.split(' ')[1] || t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onStartNewGame({ mode, playerColor: color, elo });
              onClose();
            }}
            className="w-full min-h-[48px] rounded-xl bg-[#C89B3C] hover:bg-[#D9A94B] text-[#141311] text-sm font-semibold transition-colors cursor-pointer"
          >
            Start Game
          </button>
        </div>
      </div>
    </div>
  );
};
