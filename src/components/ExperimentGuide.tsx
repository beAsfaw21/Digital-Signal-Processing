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
 * Standardized educational guide displayed beneath every experiment,
 * structured around the four required elements: Theory, Simulation,
 * Observation, and Interpretation.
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
  return (
    <section
      aria-label="Experiment explanation guide"
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Experiment Guide — Theory · Simulation · Observation · Interpretation
        </h3>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Chapter 9 Lab Notes
        </span>
      </div>

      {/* Prominent Equation Block */}
      <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
          Key Mathematical Equation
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

      {/* Four required labeled sections */}
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800/80">
        <div className="p-5 space-y-4">
          <div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 mb-1">
              Theory
            </h4>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              <strong className="text-slate-700 dark:text-slate-300">Objective:</strong> {objective}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {theory}
            </p>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/70">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 mb-1">
              Simulation
            </h4>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              <strong className="text-slate-700 dark:text-slate-300">Controls:</strong>{' '}
              {controlsDescription}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              <strong className="text-slate-700 dark:text-slate-300">Plots:</strong>{' '}
              {graphDescription}
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 mb-1">
              Observation
            </h4>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {expectedObservation}
            </p>
            <p className="mt-2 text-xs leading-relaxed font-mono tabular-nums text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded px-2.5 py-2">
              {actualResult}
            </p>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/70">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 mb-1">
              Interpretation
            </h4>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {interpretation}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
