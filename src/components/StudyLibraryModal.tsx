import React, { useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { STUDY_POSITIONS } from '../data/studyPositions';
import type { StudyPosition } from '../types/chess';

interface StudyLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectStudy: (study: StudyPosition) => void;
  activeStudyId: string | null;
}

type CategoryFilter = 'All' | 'Endgame' | 'Tactics' | 'Opening Defense';

export const StudyLibraryModal: React.FC<StudyLibraryModalProps> = ({
  isOpen,
  onClose,
  onSelectStudy,
  activeStudyId,
}) => {
  const [filter, setFilter] = useState<CategoryFilter>('All');

  if (!isOpen) return null;

  const filtered =
    filter === 'All'
      ? STUDY_POSITIONS
      : STUDY_POSITIONS.filter((s) => s.category === filter);

  const categories: CategoryFilter[] = ['All', 'Endgame', 'Tactics', 'Opening Defense'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Grandmaster study library"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[#F4EFE6]/12 bg-[#1A1815] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#F4EFE6]/8">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#F4EFE6]">
              Grandmaster Study Library
            </h2>
            <p className="text-xs text-[#9C968B] mt-0.5">
              6 classic positions playable against Stockfish 19 with live coaching &amp; Syzygy tablebases
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close study library"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#A8A297] hover:text-[#F4EFE6] hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-3 border-b border-[#F4EFE6]/8 flex items-center gap-1.5 overflow-x-auto">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === cat
                  ? 'bg-[#C89B3C] text-[#141311] font-semibold'
                  : 'bg-[#24211D] text-[#CFC9BE] hover:bg-[#2F2B25]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Study Grid */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {filtered.map((study) => {
            const isSelected = activeStudyId === study.id;
            return (
              <div
                key={study.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                  isSelected
                    ? 'border-[#C89B3C]/60 bg-[#25211A]'
                    : 'border-[#F4EFE6]/10 bg-[#201D19] hover:border-[#F4EFE6]/22'
                }`}
              >
                <div className="space-y-2">
                  <div className="text-xs text-[#A8A297]">
                    {study.category} · {study.difficulty} · Play as{' '}
                    {study.playerColor === 'w' ? 'White' : 'Black'}
                  </div>
                  <h3 className="font-display text-lg font-semibold text-[#F4EFE6]">
                    {study.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-[#CFC9BE]">{study.objective}</p>
                  <p className="font-mono text-[11px] text-[#E5C16C] pt-1">{study.keyIdea}</p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onSelectStudy(study);
                    onClose();
                  }}
                  className="mt-4 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#2C2822] hover:bg-[#C89B3C] text-[#F4EFE6] hover:text-[#141311] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span>{isSelected ? 'Restart Study' : 'Train Position'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
