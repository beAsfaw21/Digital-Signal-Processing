import React, { useState } from 'react';
import { AudioWaveform, Film, Radar } from 'lucide-react';
import { CourseExp5Audio } from './CourseExp5Audio';
import { CourseExp5Video } from './CourseExp5Video';
import { CourseExp5Radar } from './CourseExp5Radar';

export type Exp5SubLabId = 'audio' | 'video' | 'radar';

export interface CourseExp5InvestigationProps {
  initialSubLab?: Exp5SubLabId;
}

const SUB_LABS: {
  id: Exp5SubLabId;
  code: string;
  label: string;
  detail: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'audio',
    code: '5A',
    label: 'Audio & Noise',
    detail: 'Waveform, Welch PSD & LPF',
    icon: AudioWaveform,
  },
  {
    id: 'video',
    code: '5B',
    label: 'Video Brightness',
    detail: '1D luminance & autocorrelation',
    icon: Film,
  },
  {
    id: 'radar',
    code: '5C',
    label: 'Radar Echo',
    detail: 'Cross-correlation delay & range',
    icon: Radar,
  },
];

export const CourseExp5Investigation: React.FC<CourseExp5InvestigationProps> = ({
  initialSubLab = 'audio',
}) => {
  const [activeSubLab, setActiveSubLab] = useState<Exp5SubLabId>(initialSubLab);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Experiment 5 · Independent Practical Investigation (3 Chapter 9 Case Studies)
            </p>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Select an investigation below — all strictly scoped to Chapter 9 methods.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Experiment 5 practical investigations"
          className="grid grid-cols-1 sm:grid-cols-3 gap-2"
        >
          {SUB_LABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeSubLab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                data-testid={`exp5-tab-${tab.id}`}
                aria-selected={active}
                onClick={() => setActiveSubLab(tab.id)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-sky-600 bg-sky-50/80 dark:border-sky-500 dark:bg-sky-950/40 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-md shrink-0 ${
                    active
                      ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold truncate">
                    {tab.code} · {tab.label}
                  </span>
                  <span className="block text-[11px] opacity-80 truncate">{tab.detail}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {activeSubLab === 'audio' && <CourseExp5Audio />}
      {activeSubLab === 'video' && <CourseExp5Video />}
      {activeSubLab === 'radar' && <CourseExp5Radar />}
    </div>
  );
};
