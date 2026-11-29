import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import type { BoardArrow, BoardTheme, BoardThemeId } from '../types/chess';
import { ChessPieceSvg } from './ChessPieces';

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  walnut: {
    id: 'walnut',
    label: 'Tournament Walnut',
    light: '#EBD7B7',
    dark: '#A67C52',
    coordLight: '#845D39',
    coordDark: '#F2E5CF',
  },
  slate: {
    id: 'slate',
    label: 'Emerald Slate',
    light: '#E6EBD8',
    dark: '#6D8C6B',
    coordLight: '#4F6A4D',
    coordDark: '#F0F4E8',
  },
  tournament: {
    id: 'tournament',
    label: 'Classic Blue',
    light: '#E3E9EE',
    dark: '#6E88A1',
    coordLight: '#4F667C',
    coordDark: '#EDF2F7',
  },
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

interface ChessBoardProps {
  fen: string;
  orientation: Color;
  interactive: boolean;
  playerColor?: Color | 'both';
  lastMove?: { from: Square; to: Square } | null;
  hintOriginSquare?: Square | null;
  hintTargetSquare?: Square | null;
  arrows?: BoardArrow[];
  themeId?: BoardThemeId;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => boolean;
}

interface ActiveDrag {
  from: Square;
  piece: { color: Color; type: PieceSymbol };
  initialX: number;
  initialY: number;
  isTouch: boolean;
}

interface PendingPromotion {
  from: Square;
  to: Square;
  color: Color;
}

function squareToCoords(sq: Square, orientation: Color): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = RANKS.indexOf(sq[1]);
  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? rankIdx : 7 - rankIdx;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

const ARROW_COLORS: Record<BoardArrow['color'], string> = {
  emerald: '#22A06B',
  gold: '#D9A94B',
  crimson: '#D64545',
  sky: '#38BDF8',
};

function buildGhostTransform(x: number, y: number, isTouch: boolean): string {
  // Lift piece higher above thumb on touchscreens so the destination square stays visible
  const yOffset = isTouch ? '-84%' : '-55%';
  const scale = isTouch ? '1.16' : '1.1';
  return `translate3d(${x}px, ${y}px, 0) translate(-50%, ${yOffset}) scale(${scale})`;
}

/**
 * Memoized interactive chessboard tuned for smooth Android touch + desktop mouse play:
 * - Zero-re-render GPU transform dragging with frame-1 positioning (zero top-left flash).
 * - Board-level pointer capture + single-pointer lock (ignores stray palm touches).
 * - Adaptive 12px touch drag threshold so Android taps never accidentally cancel tap-to-move.
 */
export const ChessBoard: React.FC<ChessBoardProps> = memo(
  ({
    fen,
    orientation,
    interactive,
    playerColor = 'both',
    lastMove,
    hintOriginSquare,
    hintTargetSquare,
    arrows = [],
    themeId = 'walnut',
    onMove,
  }) => {
    const boardRef = useRef<HTMLDivElement | null>(null);
    const dragGhostRef = useRef<HTMLDivElement | null>(null);
    const dragMetaRef = useRef<{
      pointerId: number;
      from: Square;
      startX: number;
      startY: number;
      moved: boolean;
      isTouch: boolean;
      wasAlreadySelected: boolean;
      boardRect: DOMRect;
    } | null>(null);

    const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
    const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);
    const [isDraggingMoved, setIsDraggingMoved] = useState(false);
    const [pendingPromo, setPendingPromo] = useState<PendingPromotion | null>(null);
    const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
    const [rightDragFrom, setRightDragFrom] = useState<Square | null>(null);

    const theme = BOARD_THEMES[themeId];

    // Reset transient drag/selection state cleanly whenever the FEN updates externally
    useEffect(() => {
      dragMetaRef.current = null;
      setActiveDrag(null);
      setIsDraggingMoved(false);
      setPendingPromo(null);
      setSelectedSquare(null);
    }, [fen]);

    const chess = useMemo(() => {
      try {
        return new Chess(fen);
      } catch {
        return new Chess();
      }
    }, [fen]);

    // Precompute 64-square map once per FEN change
    const pieceMap = useMemo(() => {
      const map = new Map<Square, { color: Color; type: PieceSymbol }>();
      for (const row of chess.board()) {
        for (const cell of row) {
          if (cell) map.set(cell.square, { color: cell.color, type: cell.type });
        }
      }
      return map;
    }, [chess]);

    const checkedKingSquare = useMemo<Square | null>(() => {
      if (!chess.inCheck()) return null;
      const turn = chess.turn();
      for (const [sq, piece] of pieceMap.entries()) {
        if (piece.type === 'k' && piece.color === turn) return sq;
      }
      return null;
    }, [chess, pieceMap]);

    const legalTargets = useMemo(() => {
      const active = activeDrag?.from || selectedSquare;
      if (!active || !interactive) return new Map<Square, boolean>();
      const moves = chess.moves({ square: active, verbose: true });
      const map = new Map<Square, boolean>();
      for (const m of moves) {
        map.set(m.to, Boolean(m.captured));
      }
      return map;
    }, [chess, activeDrag?.from, selectedSquare, interactive]);

    const canControlPiece = useCallback(
      (pieceColor: Color): boolean => {
        if (!interactive) return false;
        if (chess.turn() !== pieceColor) return false;
        if (playerColor === 'both') return true;
        return pieceColor === playerColor;
      },
      [interactive, chess, playerColor]
    );

    const getSquareFromClientPoint = useCallback(
      (clientX: number, clientY: number, cachedRect?: DOMRect): Square | null => {
        const rect = cachedRect || boardRef.current?.getBoundingClientRect();
        if (!rect || rect.width === 0 || rect.height === 0) return null;
        const relX = clientX - rect.left;
        const relY = clientY - rect.top;
        if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) return null;
        const col = Math.min(7, Math.max(0, Math.floor((relX / rect.width) * 8)));
        const row = Math.min(7, Math.max(0, Math.floor((relY / rect.height) * 8)));
        const file = orientation === 'w' ? FILES[col] : FILES[7 - col];
        const rank = orientation === 'w' ? RANKS[row] : RANKS[7 - row];
        return `${file}${rank}` as Square;
      },
      [orientation]
    );

    const attemptMove = useCallback(
      (from: Square, to: Square): boolean => {
        if (from === to) return false;
        const legal = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
        if (legal.length === 0) return false;

        const isPromotion = legal.some((m) => m.isPromotion());
        if (isPromotion) {
          setPendingPromo({ from, to, color: chess.turn() });
          setSelectedSquare(null);
          return true;
        }

        const ok = onMove(from, to);
        if (ok) {
          setSelectedSquare(null);
          setUserArrows([]);
        }
        return ok;
      },
      [chess, onMove]
    );

    const releasePointerSafely = (pointerId: number) => {
      try {
        if (boardRef.current?.hasPointerCapture?.(pointerId)) {
          boardRef.current.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore if pointer already released by browser
      }
    };

    const clearActiveDrag = () => {
      if (dragMetaRef.current) {
        releasePointerSafely(dragMetaRef.current.pointerId);
      }
      dragMetaRef.current = null;
      setActiveDrag(null);
      setIsDraggingMoved(false);
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>, sq: Square) => {
      if (pendingPromo) return;

      // Right-click desktop arrows
      if (e.button === 2) {
        e.preventDefault();
        setRightDragFrom(sq);
        return;
      }

      if (e.button !== 0 && e.pointerType === 'mouse') return;

      // Ignore secondary simultaneous touch pointers (e.g., palm resting on screen)
      if (dragMetaRef.current && dragMetaRef.current.pointerId !== e.pointerId) {
        return;
      }

      if (userArrows.length > 0) setUserArrows([]);

      // Tap-to-move when a legal destination is tapped
      if (selectedSquare && legalTargets.has(sq)) {
        attemptMove(selectedSquare, sq);
        return;
      }

      const piece = pieceMap.get(sq);
      if (piece && canControlPiece(piece.color)) {
        const rect = boardRef.current?.getBoundingClientRect();
        if (!rect) return;

        try {
          boardRef.current?.setPointerCapture?.(e.pointerId);
        } catch {
          // Safe fallback if capture is unavailable
        }

        const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
        const initialX = e.clientX - rect.left;
        const initialY = e.clientY - rect.top;
        const wasAlreadySelected = selectedSquare === sq;

        setSelectedSquare(sq);
        setActiveDrag({ from: sq, piece, initialX, initialY, isTouch });
        setIsDraggingMoved(false);

        dragMetaRef.current = {
          pointerId: e.pointerId,
          from: sq,
          startX: e.clientX,
          startY: e.clientY,
          moved: false,
          isTouch,
          wasAlreadySelected,
          boardRect: rect,
        };
      } else {
        setSelectedSquare(null);
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const meta = dragMetaRef.current;
      if (!meta || meta.pointerId !== e.pointerId) return;

      if (!meta.moved) {
        // Larger 12px deadzone on Android touchscreens prevents thumb jitter from breaking tap-to-move
        const threshold = meta.isTouch ? 12 : 5;
        const dist = Math.hypot(e.clientX - meta.startX, e.clientY - meta.startY);
        if (dist >= threshold) {
          meta.moved = true;
          setIsDraggingMoved(true);
        }
      }

      if (meta.moved && dragGhostRef.current) {
        const x = e.clientX - meta.boardRect.left;
        const y = e.clientY - meta.boardRect.top;
        dragGhostRef.current.style.transform = buildGhostTransform(x, y, meta.isTouch);
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (rightDragFrom) {
        const target = getSquareFromClientPoint(e.clientX, e.clientY);
        if (target && target !== rightDragFrom) {
          setUserArrows((prev) => {
            const exists = prev.some((a) => a.from === rightDragFrom && a.to === target);
            if (exists) {
              return prev.filter((a) => !(a.from === rightDragFrom && a.to === target));
            }
            return [...prev, { from: rightDragFrom, to: target, color: 'gold' }];
          });
        }
        setRightDragFrom(null);
        return;
      }

      const meta = dragMetaRef.current;
      if (!meta || meta.pointerId !== e.pointerId) return;

      releasePointerSafely(e.pointerId);
      dragMetaRef.current = null;
      setActiveDrag(null);
      setIsDraggingMoved(false);

      if (meta.moved) {
        // On touch, sample slightly above fingertip matching the visual lift offset
        const sampleY = meta.isTouch
          ? e.clientY - meta.boardRect.height * 0.035
          : e.clientY;
        const dropSquare = getSquareFromClientPoint(e.clientX, sampleY, meta.boardRect);
        if (dropSquare && dropSquare !== meta.from) {
          attemptMove(meta.from, dropSquare);
        }
      } else {
        // Pure tap: toggle off if user tapped the already-selected piece again
        setSelectedSquare(meta.wasAlreadySelected ? null : meta.from);
      }
    };

    const displayFiles = orientation === 'w' ? FILES : [...FILES].reverse();
    const displayRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
    const allArrows = useMemo(() => [...arrows, ...userArrows], [arrows, userArrows]);
    const promoChoices: PieceSymbol[] = ['q', 'r', 'b', 'n'];

    return (
      <div
        ref={boardRef}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          clearActiveDrag();
          setRightDragFrom(null);
        }}
        onLostPointerCapture={() => {
          if (dragMetaRef.current) {
            clearActiveDrag();
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
        className="chess-board-lock relative w-full aspect-square rounded-xl overflow-hidden shadow-[0_12px_32px_rgba(0,0,0,0.48)] ring-1 ring-[#F4EFE6]/12 select-none touch-none"
        role="grid"
        aria-label="Interactive chessboard"
      >
        {/* 8x8 Board Grid */}
        <div className="grid grid-cols-8 grid-rows-8 w-full h-full touch-none">
          {displayRanks.map((rank, rIdx) =>
            displayFiles.map((file, fIdx) => {
              const sq = `${file}${rank}` as Square;
              const isLight = (FILES.indexOf(file) + RANKS.indexOf(rank)) % 2 === 0;
              const piece = pieceMap.get(sq);
              const isSelected = selectedSquare === sq;
              const isLastFrom = lastMove?.from === sq;
              const isLastTo = lastMove?.to === sq;
              const isHintOrigin = hintOriginSquare === sq;
              const isHintTarget = hintTargetSquare === sq;
              const isCheckedKing = checkedKingSquare === sq;
              const isLegalTarget = legalTargets.has(sq);
              const isCaptureTarget = legalTargets.get(sq) === true;
              const isBeingDragged = isDraggingMoved && activeDrag?.from === sq;

              return (
                <div
                  key={sq}
                  role="gridcell"
                  draggable={false}
                  aria-label={`Square ${sq}${piece ? ` ${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}` : ''}`}
                  onPointerDown={(e) => handlePointerDown(e, sq)}
                  className="relative w-full h-full flex items-center justify-center cursor-pointer touch-none"
                  style={{
                    backgroundColor: isLight ? theme.light : theme.dark,
                  }}
                >
                  {(isLastFrom || isLastTo) && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        backgroundColor: isLastTo
                          ? 'rgba(217, 169, 75, 0.42)'
                          : 'rgba(217, 169, 75, 0.25)',
                      }}
                    />
                  )}

                  {isSelected && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{ backgroundColor: 'rgba(34, 160, 107, 0.34)' }}
                    />
                  )}

                  {isHintOrigin && (
                    <div
                      className="absolute inset-0 pointer-events-none ring-4 ring-inset ring-[#F0C451]"
                      style={{
                        backgroundColor: 'rgba(240, 196, 81, 0.48)',
                        boxShadow: 'inset 0 0 18px rgba(240, 196, 81, 0.85)',
                      }}
                    />
                  )}

                  {isHintTarget && (
                    <div
                      className="absolute inset-0 pointer-events-none ring-4 ring-inset ring-[#22A06B]"
                      style={{
                        backgroundColor: 'rgba(34, 160, 107, 0.34)',
                        boxShadow: 'inset 0 0 16px rgba(34, 160, 107, 0.65)',
                      }}
                    />
                  )}

                  {isCheckedKing && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(220,38,38,0.85) 0%, rgba(220,38,38,0.45) 55%, rgba(220,38,38,0) 80%)',
                      }}
                    />
                  )}

                  {fIdx === 0 && (
                    <span
                      className="absolute top-0.5 left-1 font-mono text-[10px] sm:text-[11px] font-semibold leading-none pointer-events-none"
                      style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                    >
                      {rank}
                    </span>
                  )}

                  {rIdx === 7 && (
                    <span
                      className="absolute bottom-0.5 right-1 font-mono text-[10px] sm:text-[11px] font-semibold leading-none pointer-events-none"
                      style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                    >
                      {file}
                    </span>
                  )}

                  {isLegalTarget && !isCaptureTarget && (
                    <div className="w-[28%] h-[28%] rounded-full bg-[#141311]/30 pointer-events-none z-10" />
                  )}
                  {isLegalTarget && isCaptureTarget && (
                    <div className="absolute inset-1 rounded-full border-[4px] sm:border-[5px] border-[#141311]/35 pointer-events-none z-10" />
                  )}

                  {piece && (
                    <div
                      className={`w-[86%] h-[86%] z-10 pointer-events-none ${
                        isBeingDragged ? 'opacity-20' : 'opacity-100'
                      }`}
                    >
                      <ChessPieceSvg color={piece.color} type={piece.type} />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* SVG Tactical Arrow Overlay */}
        {allArrows.length > 0 && (
          <svg
            viewBox="0 0 800 800"
            className="absolute inset-0 w-full h-full pointer-events-none z-20"
            aria-hidden="true"
          >
            <defs>
              {(Object.keys(ARROW_COLORS) as Array<BoardArrow['color']>).map((key) => (
                <marker
                  key={key}
                  id={`arrow-head-${key}`}
                  markerWidth="4.2"
                  markerHeight="4.2"
                  refX="2.7"
                  refY="2.1"
                  orient="auto"
                >
                  <polygon points="0 0, 4.2 2.1, 0 4.2" fill={ARROW_COLORS[key]} />
                </marker>
              ))}
            </defs>
            {allArrows.map((arrow, idx) => {
              const start = squareToCoords(arrow.from, orientation);
              const end = squareToCoords(arrow.to, orientation);
              const dx = end.x - start.x;
              const dy = end.y - start.y;
              const len = Math.hypot(dx, dy) || 1;
              const ux = dx / len;
              const uy = dy / len;
              const x1 = start.x + ux * 16;
              const y1 = start.y + uy * 16;
              const x2 = end.x - ux * 20;
              const y2 = end.y - uy * 20;
              const strokeColor = ARROW_COLORS[arrow.color];

              return (
                <line
                  key={`${arrow.from}-${arrow.to}-${arrow.color}-${idx}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={strokeColor}
                  strokeWidth="15"
                  strokeLinecap="round"
                  opacity="0.88"
                  markerEnd={`url(#arrow-head-${arrow.color})`}
                />
              );
            })}
          </svg>
        )}

        {/* GPU-Composited Floating Dragged Piece (frame-1 exact coordinates, no expensive software drop-shadow) */}
        {activeDrag && (
          <div
            ref={dragGhostRef}
            className={`absolute top-0 left-0 z-30 pointer-events-none will-change-transform ${
              isDraggingMoved ? 'opacity-100' : 'opacity-0'
            }`}
            style={{
              width: '13.5%',
              height: '13.5%',
              transform: buildGhostTransform(
                activeDrag.initialX,
                activeDrag.initialY,
                activeDrag.isTouch
              ),
            }}
          >
            <ChessPieceSvg color={activeDrag.piece.color} type={activeDrag.piece.type} />
          </div>
        )}

        {/* Promotion Picker Overlay */}
        {pendingPromo && (
          <div
            className="absolute inset-0 z-40 bg-black/65 flex items-center justify-center p-4"
            onClick={() => setPendingPromo(null)}
          >
            <div
              className="rounded-2xl border border-[#F4EFE6]/15 bg-[#1C1A17] p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-xs font-medium text-[#A8A297] text-center mb-3">
                Promote pawn on {pendingPromo.to}
              </p>
              <div className="grid grid-cols-4 gap-2">
                {promoChoices.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      onMove(pendingPromo.from, pendingPromo.to, p);
                      setPendingPromo(null);
                    }}
                    aria-label={`Promote to ${p}`}
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-[#2A2722] hover:bg-[#C89B3C]/25 border border-[#F4EFE6]/10 flex items-center justify-center p-1.5 transition-colors cursor-pointer"
                  >
                    <ChessPieceSvg color={pendingPromo.color} type={p} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);

ChessBoard.displayName = 'ChessBoard';
