import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';

export interface TeachingGuideProps {
  title?: string;
  testing: string;
  concept: string;
  equation: string;
  graphRepresents: string;
  expectedObservation: string;
  actualInterpretation: string;
  application: string;
  defaultOpen?: boolean;
}

/**
 * Expandable 7-point undergraduate DSP teaching guide attached to every experiment.
 */
export const TeachingSection: React.FC<TeachingGuideProps> = ({
  title = 'Chapter 9 Study Guide — Concept, Equation & Interpretation',
  testing,
  concept,
  equation,
  graphRepresents,
  expectedObservation,
  actualInterpretation,
  application,
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen);

  const items = [
    { num: '1', label: 'What are we testing?', value: testing },
    { num: '2', label: 'Chapter 9 concept', value: concept },
    { num: '3', label: 'Mathematical equation', value: equation, mono: true },
    { num: '4', label: 'What the graph represents', value: graphRepresents },
    { num: '5', label: 'What to expect', value: expectedObservation },
    { num: '6', label: 'What the actual result means', value: actualInterpretation },
    { num: '7', label: 'Practical engineering application', value: application },
  ];

  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
      >
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
          <BookOpen className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
          <span>{title}</span>
        </span>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {items.map((item) => (
            <div key={item.num} className="space-y-1">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {item.num}. {item.label}
              </div>
              <p
                className={
                  item.mono
                    ? 'font-mono text-[11px] leading-relaxed text-sky-800 dark:text-sky-300 bg-slate-50 dark:bg-slate-900/70 rounded px-2.5 py-1.5 border border-slate-200 dark:border-slate-800 overflow-x-auto'
                    : 'text-slate-600 dark:text-slate-400 leading-relaxed'
                }
              >
                {item.value}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
