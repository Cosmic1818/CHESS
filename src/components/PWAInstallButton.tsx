import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#C89B3C]/40 bg-[#C89B3C]/12 text-[#E5C16C] hover:bg-[#C89B3C]/22 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'min-h-[40px] px-3 text-xs font-medium' : 'min-h-[44px] px-3.5 text-xs font-semibold'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg border border-[#F4EFE6]/15 bg-[#22201C] px-3 text-xs font-medium text-[#F4EFE6] hover:bg-[#2C2924] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0 text-[#C89B3C]" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl border border-[#F4EFE6]/12 bg-[#1C1A17] p-6 shadow-2xl">
              <div className="flex items-center justify-between gap-4">
                <h3 className="font-display text-lg font-semibold text-[#F4EFE6]">
                  Install Grandmaster Mentor
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#A8A297] hover:text-[#F4EFE6] hover:bg-white/5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#A8A297]">
                Play offline with Stockfish 19 directly from your home screen:
              </p>
              <ol className="mt-3 space-y-2 text-sm text-[#F4EFE6]">
                <li>1. Tap the <strong className="text-[#C89B3C]">Share</strong> button in Safari’s toolbar.</li>
                <li>2. Scroll down and select <strong className="text-[#C89B3C]">Add to Home Screen</strong>.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-[#C89B3C] text-[#141311] text-sm font-semibold hover:bg-[#D9A94B] transition-colors cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 lg:bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl border border-[#E09F3E]/35 bg-[#1C1A17]/95 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-[#F4EFE6] shadow-xl"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#E09F3E] shrink-0" />
      <span>Offline Mode — Local Stockfish 19 active</span>
    </div>
  );
};
