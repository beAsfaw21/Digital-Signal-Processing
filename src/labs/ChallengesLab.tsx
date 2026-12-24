import React, { useState } from 'react';
import { ArrowUpRight, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { CHALLENGES, type ChallengeItem } from '../dsp/challenges';

interface ChallengesLabProps {
  onNavigateLab: (lab: 'correlation' | 'psd' | 'noise-removal' | 'concepts') => void;
}

const STORAGE_KEY = 'dsp_ch9_challenge_answers';

function loadSavedAnswers(): Record<string, string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export const ChallengesLab: React.FC<ChallengesLabProps> = ({ onNavigateLab }) => {
  const [answers, setAnswers] = useState<Record<string, string>>(loadSavedAnswers);

  const handleSelect = (challengeId: string, optionId: string) => {
    const next = { ...answers, [challengeId]: optionId };
    setAnswers(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failures
    }
  };

  const handleResetAll = () => {
    setAnswers({});
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const answeredCount = CHALLENGES.filter((c) => answers[c.id] !== undefined).length;
  const correctCount = CHALLENGES.filter((c) => answers[c.id] === c.correctId).length;

  return (
    <section className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Concept Check · Chapter 9
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Learning Challenges
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Test your intuition across autocorrelation, delay estimation, Welch PSD, digital filtering, and statistical noise properties with immediate feedback.
          </p>
        </div>

        <div className="flex items-center gap-4 self-start md:self-auto">
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">{correctCount}</span> /{' '}
            {CHALLENGES.length} correct · {answeredCount} answered
          </div>
          <button
            type="button"
            onClick={handleResetAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset Progress
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {CHALLENGES.map((item: ChallengeItem) => {
          const picked = answers[item.id];
          const isAnswered = picked !== undefined;
          const isCorrect = picked === item.correctId;

          return (
            <article
              key={item.id}
              data-testid={`challenge-${item.id}`}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Challenge {item.number} · {item.topic}
                </div>
                {isAnswered && (
                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      isCorrect
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {isCorrect ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Correct
                      </>
                    ) : (
                      <>
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Incorrect — review explanation
                      </>
                    )}
                  </div>
                )}
              </div>

              <h2 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                {item.question}
              </h2>

              {item.codeSnippet && (
                <div className="font-mono text-xs rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 text-sky-700 dark:text-sky-400 overflow-x-auto">
                  {item.codeSnippet}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {item.options.map((opt) => {
                  const selected = picked === opt.id;
                  const showAsCorrect = isAnswered && opt.id === item.correctId;
                  const showAsWrong = isAnswered && selected && !isCorrect;

                  let style =
                    'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 text-slate-800 dark:text-slate-200 hover:border-sky-400 dark:hover:border-sky-600';
                  if (showAsCorrect) {
                    style =
                      'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 font-medium';
                  } else if (showAsWrong) {
                    style =
                      'border-rose-500 bg-rose-50 dark:bg-rose-950/35 text-rose-900 dark:text-rose-200';
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelect(item.id, opt.id)}
                      className={`text-left px-3.5 py-2.5 rounded-md border text-xs leading-relaxed transition-colors cursor-pointer ${style}`}
                    >
                      <span className="font-mono font-semibold mr-2 uppercase">{opt.id}.</span>
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {isAnswered && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                    <span className="font-semibold text-slate-900 dark:text-white mr-1">
                      Explanation:
                    </span>
                    {item.explanation}
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigateLab(item.tryLabId)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                  >
                    Try it in the lab
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};
