import React, { useState } from 'react';
import { Check, Copy, Upload, X } from 'lucide-react';

interface PgnFenModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentFen: string;
  currentPgn: string;
  onImportFen: (fen: string) => string | null;
  onImportPgn: (pgn: string) => string | null;
}

export const PgnFenModal: React.FC<PgnFenModalProps> = ({
  isOpen,
  onClose,
  currentFen,
  currentPgn,
  onImportFen,
  onImportPgn,
}) => {
  const [fenInput, setFenInput] = useState('');
  const [pgnInput, setPgnInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'fen' | 'pgn' | null>(null);

  if (!isOpen) return null;

  const handleCopy = async (text: string, field: 'fen' | 'pgn') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      setError('Clipboard access was denied by the browser.');
    }
  };

  const handleLoadFen = () => {
    setError(null);
    const err = onImportFen(fenInput.trim());
    if (err) {
      setError(err);
    } else {
      setFenInput('');
      onClose();
    }
  };

  const handleLoadPgn = () => {
    setError(null);
    const err = onImportPgn(pgnInput.trim());
    if (err) {
      setError(err);
    } else {
      setPgnInput('');
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import and export PGN or FEN"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[#F4EFE6]/12 bg-[#1A1815] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#F4EFE6]/8">
          <h2 className="font-display text-xl font-semibold text-[#F4EFE6]">
            PGN &amp; FEN Import / Export
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PGN and FEN modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#A8A297] hover:text-[#F4EFE6] hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="rounded-xl border border-[#D64545]/40 bg-[#2A1918] px-3.5 py-2.5 text-xs text-[#F8A5A5]">
              {error}
            </div>
          )}

          {/* Export Current FEN */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#D6CFC2]">Current Position FEN</label>
              <button
                type="button"
                onClick={() => handleCopy(currentFen, 'fen')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E5C16C] hover:underline cursor-pointer"
              >
                {copiedField === 'fen' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedField === 'fen' ? 'Copied' : 'Copy FEN'}</span>
              </button>
            </div>
            <input
              type="text"
              readOnly
              value={currentFen}
              className="w-full rounded-xl border border-[#F4EFE6]/10 bg-[#12110F] px-3.5 py-2.5 font-mono text-xs text-[#CFC9BE] focus:outline-none"
            />
          </div>

          {/* Export Current PGN */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#D6CFC2]">Current Game PGN</label>
              <button
                type="button"
                onClick={() => handleCopy(currentPgn || '*', 'pgn')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E5C16C] hover:underline cursor-pointer"
              >
                {copiedField === 'pgn' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedField === 'pgn' ? 'Copied' : 'Copy PGN'}</span>
              </button>
            </div>
            <textarea
              readOnly
              rows={3}
              value={currentPgn || 'No moves played yet.'}
              className="w-full rounded-xl border border-[#F4EFE6]/10 bg-[#12110F] px-3.5 py-2.5 font-mono text-xs text-[#CFC9BE] focus:outline-none resize-none"
            />
          </div>

          {/* Import FEN */}
          <div className="pt-4 border-t border-[#F4EFE6]/8 space-y-2.5">
            <label htmlFor="import-fen-input" className="text-xs font-semibold text-[#F4EFE6]">
              Load Custom FEN
            </label>
            <div className="flex gap-2">
              <input
                id="import-fen-input"
                type="text"
                placeholder="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
                value={fenInput}
                onChange={(e) => setFenInput(e.target.value)}
                className="flex-1 rounded-xl border border-[#F4EFE6]/12 bg-[#12110F] px-3.5 py-2.5 font-mono text-xs text-[#F4EFE6] placeholder:text-[#6B665D] focus:border-[#C89B3C] focus:outline-none"
              />
              <button
                type="button"
                disabled={!fenInput.trim()}
                onClick={handleLoadFen}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#C89B3C] px-4 text-xs font-semibold text-[#141311] hover:bg-[#D9A94B] disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Load FEN</span>
              </button>
            </div>
          </div>

          {/* Import PGN */}
          <div className="space-y-2.5">
            <label htmlFor="import-pgn-input" className="text-xs font-semibold text-[#F4EFE6]">
              Load Game PGN
            </label>
            <textarea
              id="import-pgn-input"
              rows={4}
              placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O"
              value={pgnInput}
              onChange={(e) => setPgnInput(e.target.value)}
              className="w-full rounded-xl border border-[#F4EFE6]/12 bg-[#12110F] px-3.5 py-2.5 font-mono text-xs text-[#F4EFE6] placeholder:text-[#6B665D] focus:border-[#C89B3C] focus:outline-none resize-none"
            />
            <button
              type="button"
              disabled={!pgnInput.trim()}
              onClick={handleLoadPgn}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#2A2722] border border-[#F4EFE6]/12 px-4 text-xs font-semibold text-[#F4EFE6] hover:bg-[#35312B] disabled:opacity-40 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#C89B3C]" />
              <span>Import PGN into Analysis Board</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
