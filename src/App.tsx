/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { GenerationLab } from './labs/GenerationLab';
import { DistributionsLab } from './labs/DistributionsLab';
import { CorrelationLab } from './labs/CorrelationLab';
import { PsdLab } from './labs/PsdLab';
import { NoiseRemovalLab } from './labs/NoiseRemovalLab';
import { IntegratedAnalysisLab } from './labs/IntegratedAnalysisLab';
import { ChallengesLab } from './labs/ChallengesLab';
import { SIGNAL_COLOR_LEGEND } from './components/signalColors';

type LabRoute = 'inv1' | 'inv2' | 'inv3' | 'inv4' | 'inv5' | 'synthesis' | 'challenges';

const NAV_ITEMS: { id: LabRoute; label: string }[] = [
  { id: 'inv1', label: '1. Signals' },
  { id: 'inv2', label: '2. Distributions' },
  { id: 'inv3', label: '3. Correlation' },
  { id: 'inv4', label: '4. PSD' },
  { id: 'inv5', label: '5. Practical' },
  { id: 'synthesis', label: 'Synthesis' },
  { id: 'challenges', label: 'Quiz' },
];

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('dsp_lab_theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'light';
}

export default function App() {
  const [activeLab, setActiveLab] = useState<LabRoute>('inv1');
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('dsp_lab_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const handleSelectLab = (lab: LabRoute) => {
    setActiveLab(lab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const mapChallengeTarget = (target: 'correlation' | 'psd' | 'noise-removal' | 'concepts'): LabRoute => {
    if (target === 'correlation') return 'inv3';
    if (target === 'psd') return 'inv4';
    if (target === 'noise-removal') return 'inv5';
    return 'inv2';
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-sm">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
          {/* Zone 1: Single-line wordmark */}
          <button
            type="button"
            onClick={() => handleSelectLab('inv1')}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Random Signals Lab
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary lab navigation"
            className="hidden lg:flex items-center gap-5 text-[13px] font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeLab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectLab(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                    active
                      ? 'border-sky-600 dark:border-sky-400 text-slate-900 dark:text-white'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Theme Toggle + mobile menu trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden inline-flex items-center justify-center p-2 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Nav Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile lab navigation"
            className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-2 grid grid-cols-2 sm:grid-cols-4 gap-1.5"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeLab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectLab(item.id)}
                  className={`text-left px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {activeLab === 'inv1' && <GenerationLab />}
        {activeLab === 'inv2' && <DistributionsLab />}
        {activeLab === 'inv3' && <CorrelationLab />}
        {activeLab === 'inv4' && <PsdLab />}
        {activeLab === 'inv5' && <NoiseRemovalLab />}
        {activeLab === 'synthesis' && (
          <IntegratedAnalysisLab onNavigate={(target) => handleSelectLab(target)} />
        )}
        {activeLab === 'challenges' && (
          <ChallengesLab onNavigateLab={(lab) => handleSelectLab(mapChallengeTarget(lab))} />
        )}
      </main>

      {/* Quiet Color Legend Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div>Chapter 9 · Group 9 Discrete-Time Random Signals Laboratory</div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {SIGNAL_COLOR_LEGEND.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
              </span>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
