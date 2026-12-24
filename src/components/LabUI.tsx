import React from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';

export type LearningMode = 'learn' | 'experiment' | 'application';

export const ModeSwitcher: React.FC<{
  mode: LearningMode;
  onChange: (mode: LearningMode) => void;
  onReset: () => void;
  onNewRealization: () => void;
}> = ({ mode, onChange, onReset, onNewRealization }) => {
  const tabs: { id: LearningMode; label: string }[] = [
    { id: 'learn', label: 'Learn' },
    { id: 'experiment', label: 'Experiment' },
    { id: 'application', label: 'Application' },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div
        role="tablist"
        aria-label="Learning mode"
        className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80"
      >
        {tabs.map((tab) => {
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => onChange(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onNewRealization}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          New Realization
        </button>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset
        </button>
      </div>
    </div>
  );
};

export const SliderControl: React.FC<{
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  format?: (val: number) => string;
  onChange: (value: number) => void;
  helper?: string;
}> = ({ id, label, value, min, max, step, unit, format, onChange, helper }) => {
  const display = format ? format(value) : String(value);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {label}
        </label>
        <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
          {display}
          {unit ? <span className="text-slate-500 dark:text-slate-400 font-normal ml-1">{unit}</span> : null}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="dsp-slider w-full"
      />
      {helper && <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{helper}</p>}
    </div>
  );
};

export const MetricTile: React.FC<{
  label: string;
  value: string;
  unit?: string;
  sublabel?: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'accent';
}> = ({ label, value, unit, sublabel, tone = 'neutral' }) => {
  const valueColor =
    tone === 'positive'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'warning'
        ? 'text-amber-700 dark:text-amber-400'
        : tone === 'accent'
          ? 'text-sky-700 dark:text-sky-400'
          : 'text-slate-900 dark:text-slate-100';

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-3.5 py-2.5">
      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">{label}</div>
      <div className={`mt-0.5 font-mono text-lg font-semibold tabular-nums leading-tight ${valueColor}`}>
        {value}
        {unit && (
          <span className="ml-1 text-[11px] font-normal text-slate-500 dark:text-slate-400">{unit}</span>
        )}
      </div>
      {sublabel && (
        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">{sublabel}</div>
      )}
    </div>
  );
};

export const EquationBlock: React.FC<{
  equation: string;
  pythonCode?: string;
  caption?: string;
}> = ({ equation, pythonCode, caption }) => (
  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-3 space-y-1.5">
    <div className="font-mono text-sm font-medium text-slate-900 dark:text-slate-100 overflow-x-auto">
      {equation}
    </div>
    {pythonCode && (
      <div className="font-mono text-xs text-sky-700 dark:text-sky-400 overflow-x-auto">
        {pythonCode}
      </div>
    )}
    {caption && <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{caption}</p>}
  </div>
);

export const InsightCallout: React.FC<{
  title: string;
  children: React.ReactNode;
}> = ({ title, children }) => (
  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3">
    <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">{title}</h4>
    <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed space-y-1.5">
      {children}
    </div>
  </div>
);
