/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { CorrelationLab } from './labs/CorrelationLab';
import { PsdLab } from './labs/PsdLab';
import { NoiseRemovalLab } from './labs/NoiseRemovalLab';
import { ConceptsLab } from './labs/ConceptsLab';
import { ChallengesLab } from './labs/ChallengesLab';
import { SIGNAL_COLOR_LEGEND } from './components/signalColors';

type LabRoute = 'correlation' | 'psd' | 'noise-removal' | 'concepts' | 'challenges';

const NAV_ITEMS: { id: LabRoute; label: string }[] = [
  { id: 'correlation', label: 'Correlation' },
  { id: 'psd', label: 'PSD' },
  { id: 'noise-removal', label: 'Noise Removal' },
  { id: 'concepts', label: 'Concepts' },
  { id: 'challenges', label: 'Challenges' },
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
  const [activeLab, setActiveLab] = useState<LabRoute>('correlation');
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

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-sm">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line wordmark */}
          <button
            type="button"
            onClick={() => handleSelectLab('correlation')}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Random Signals Lab
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary lab navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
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
              className="md:hidden inline-flex items-center justify-center p-2 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile lab navigation"
            className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-2 flex flex-col gap-1"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeLab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectLab(item.id)}
                  className={`text-left px-3 py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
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
        {activeLab === 'correlation' && <CorrelationLab />}
        {activeLab === 'psd' && <PsdLab />}
        {activeLab === 'noise-removal' && <NoiseRemovalLab />}
        {activeLab === 'concepts' && <ConceptsLab />}
        {activeLab === 'challenges' && (
          <ChallengesLab onNavigateLab={(lab) => handleSelectLab(lab)} />
        )}
      </main>

      {/* Quiet Color Legend Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div>Chapter 9 · Discrete-Time Random Signals Interactive Laboratory</div>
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
