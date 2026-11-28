'use client';

import type { AspectRatio, TemplateVisualKind } from '@/types/studio';

interface TemplateThumbnailProps {
  kind: TemplateVisualKind;
  aspectRatio: Extract<AspectRatio, '9:16' | '16:9'>;
  durationLabel: string;
}

export function TemplateThumbnail({
  kind,
  aspectRatio,
  durationLabel,
}: TemplateThumbnailProps) {
  return (
    <div className="relative h-44 w-full overflow-hidden bg-[#0B0D12] border-b border-[#232938] select-none">
      {/* Subtle Cartographic / Studio Grid */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(148,163,184,0.22) 1px, transparent 0)',
          backgroundSize: '18px 18px',
        }}
      />

      <div
        aria-hidden="true"
        className="absolute -top-12 -right-12 h-40 w-40 rounded-full bg-gradient-to-br from-[#6366F1]/20 to-[#F59E0B]/10 blur-2xl"
      />

      {/* Aspect Ratio & Duration Indicators */}
      <div className="absolute top-3 right-3 z-10 rounded-lg bg-[#0B0D12]/85 border border-[#232938] px-2.5 py-1 text-[11px] font-mono tabular-nums text-slate-200 backdrop-blur-sm">
        {aspectRatio}
      </div>

      <div className="absolute bottom-3 left-3 z-10 rounded-md bg-[#0B0D12]/80 border border-[#232938] px-2 py-0.5 text-[11px] font-mono tabular-nums text-slate-300">
        {durationLabel}
      </div>

      {/* Documentary Motion Preview Compositions */}
      <div className="relative z-0 flex h-full w-full items-center justify-center p-4">
        {kind === 'historical-map' && (
          <div className="relative h-28 w-52 rounded-xl border border-[#2A3245] bg-[#0F1422] p-3 overflow-hidden shadow-lg transition-transform duration-300 group-hover:scale-[1.03]">
            <svg viewBox="0 0 200 100" className="h-full w-full" aria-hidden="true">
              <path
                d="M 22 72 Q 78 18, 122 52 T 178 28"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="2.5"
                strokeDasharray="5 4"
              />
              <circle cx="22" cy="72" r="4" fill="#F59E0B" />
              <circle cx="122" cy="52" r="4" fill="#6366F1" />
              <circle cx="178" cy="28" r="5" fill="#EF4444" />
            </svg>
            <span className="absolute bottom-2 right-2.5 text-[9px] font-mono text-amber-300">
              800 MI ROUTE
            </span>
          </div>
        )}

        {kind === 'closed-file' && (
          <div className="relative h-32 w-24 rounded-xl border border-rose-500/35 bg-[#121622] p-2.5 flex flex-col justify-between shadow-lg transition-transform duration-300 group-hover:scale-105">
            <span className="font-mono text-[8px] tracking-wider text-slate-400">
              FILE 305
            </span>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[8px] font-mono text-slate-300">
                <span className="px-1 py-0.5 rounded bg-[#1B2130]">Clue A</span>
                <span className="h-px flex-1 mx-1 bg-rose-500/60" />
                <span className="px-1 py-0.5 rounded bg-[#1B2130]">Log</span>
              </div>
              <div className="border border-rose-500/70 rounded px-1 py-0.5 text-center text-[8px] font-mono font-bold text-rose-400 -rotate-3">
                UNCONFIRMED
              </div>
            </div>
            <div className="h-1 w-full rounded bg-[#232938]" />
          </div>
        )}

        {kind === 'two-theories' && (
          <div className="flex h-28 w-52 items-stretch gap-2 transition-transform duration-300 group-hover:scale-[1.03]">
            <div className="flex-1 rounded-xl border border-[#6366F1]/45 bg-[#131829] p-2.5 flex flex-col justify-between">
              <span className="text-[9px] font-mono text-[#A5B4FC]">THEORY A</span>
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded bg-[#2B3554]" />
                <div className="h-1.5 w-3/4 rounded bg-[#2B3554]" />
              </div>
            </div>
            <div className="self-center text-[10px] font-mono font-bold text-slate-400">
              VS
            </div>
            <div className="flex-1 rounded-xl border border-amber-500/45 bg-[#1C1814] p-2.5 flex flex-col justify-between">
              <span className="text-[9px] font-mono text-amber-300">THEORY B</span>
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded bg-[#3A3124]" />
                <div className="h-1.5 w-2/3 rounded bg-[#3A3124]" />
              </div>
            </div>
          </div>
        )}

        {kind === 'tech-numbers' && (
          <div className="flex h-32 w-24 flex-col items-center justify-center rounded-xl border border-[#2A3245] bg-[#111521] p-2.5 text-center shadow-lg transition-transform duration-300 group-hover:scale-105">
            <span className="font-mono text-xl font-bold text-white tabular-nums">
              25%
            </span>
            <span className="mt-1 text-[9px] text-slate-400 leading-tight">
              Traffic Drop
            </span>
            <span className="mt-2 rounded border border-emerald-500/60 px-1.5 py-0.5 font-mono text-[8px] font-bold text-emerald-400">
              CONFIRMED
            </span>
          </div>
        )}

        {kind === 'timeline-points' && (
          <div className="flex h-28 w-52 flex-col justify-between rounded-xl border border-[#2A3245] bg-[#111521] p-3.5 shadow-lg transition-transform duration-300 group-hover:scale-[1.03]">
            <span className="text-[9px] font-mono text-slate-400">CHRONICLE</span>
            <div className="relative flex items-center justify-between my-auto">
              <div className="absolute left-2 right-2 h-0.5 bg-[#232938]" />
              <div className="absolute left-2 w-2/3 h-0.5 bg-[#6366F1]" />
              {['1957', '1962', '1969'].map((yr, idx) => (
                <div key={yr} className="relative z-10 flex flex-col items-center gap-1">
                  <span
                    className={`h-2.5 w-2.5 rounded-full border ${
                      idx < 2
                        ? 'bg-[#6366F1] border-[#A5B4FC]'
                        : 'bg-[#141821] border-slate-500'
                    }`}
                  />
                  <span className="font-mono text-[9px] text-slate-300 tabular-nums">
                    {yr}
                  </span>
                </div>
              ))}
            </div>
            <div className="h-1 w-20 rounded bg-[#232938]" />
          </div>
        )}

        {kind === 'investigative-reel' && (
          <div className="flex h-32 w-24 flex-col justify-between rounded-xl border border-[#6366F1]/45 bg-gradient-to-b from-[#171B2B] to-[#0E1118] p-2.5 shadow-lg transition-transform duration-300 group-hover:scale-105">
            <span className="font-mono text-[8px] text-[#A5B4FC]">CHAPTER 01</span>
            <p className="font-display text-[11px] font-bold leading-tight text-white">
              One Typo. $18.5M Lost.
            </p>
            <div className="rounded bg-[#0B0D12]/90 border border-[#232938] px-1.5 py-1 text-[8px] text-slate-300 text-center">
              293 Seconds
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
