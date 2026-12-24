import React from 'react';

export interface ExperimentGuideProps {
  objective: string;
  theory: string;
  equation: string;
  equationCaption?: string;
  controlsDescription: string;
  graphDescription: string;
  expectedObservation: string;
  actualResult: string;
  interpretation: string;
}

/**
 * Standardized 8-point educational guide displayed beneath every experiment,
 * structured for undergraduate Chapter 9 DSP instruction.
 */
export const ExperimentGuide: React.FC<ExperimentGuideProps> = ({
  objective,
  theory,
  equation,
  equationCaption,
  controlsDescription,
  graphDescription,
  expectedObservation,
  actualResult,
  interpretation,
}) => {
  const items = [
    { num: '1', label: 'Objective', body: objective },
    { num: '2', label: 'Relevant theory', body: theory },
    { num: '4', label: 'What the controls do', body: controlsDescription },
    { num: '5', label: 'What the graph shows', body: graphDescription },
    { num: '6', label: 'Expected observation', body: expectedObservation },
    { num: '7', label: 'Actual numerical result', body: actualResult, mono: true },
    { num: '8', label: 'Short interpretation', body: interpretation },
  ];

  return (
    <section
      aria-label="Experiment explanation guide"
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Experiment Guide &amp; Interpretation
        </h3>
      </div>

      {/* Item 3: Mathematical equation prominently separated */}
      <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
          3. Mathematical equation
        </div>
        <div className="font-mono text-sm font-medium text-slate-900 dark:text-slate-100 overflow-x-auto">
          {equation}
        </div>
        {equationCaption && (
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {equationCaption}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-x-8 px-5 py-4 gap-y-4">
        {items.map((item) => (
          <div key={item.num} className="pt-3 md:pt-0 first:pt-0 md:pb-2 md:border-b md:border-slate-100 dark:md:border-slate-800/70 md:last:border-b-0">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
              {item.num}. {item.label}
            </div>
            <p
              className={`text-xs leading-relaxed text-slate-600 dark:text-slate-400 ${
                item.mono ? 'font-mono tabular-nums text-slate-800 dark:text-slate-200' : ''
              }`}
            >
              {item.body}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
};
