import React, { useEffect, useState } from 'react';
import { Download, Menu, Moon, Sun, X } from 'lucide-react';
import { SIGNAL_COLOR_LEGEND } from './components/signalColors';
import { COLAB_NOTEBOOK_FILENAME, COLAB_NOTEBOOK_URL } from './dsp/colabSnippets';
import { CourseIntroTheory } from './labs/CourseIntroTheory';
import { CourseExp1Generation } from './labs/CourseExp1Generation';
import { CourseExp2Distributions } from './labs/CourseExp2Distributions';
import { CourseExp3Autocorrelation } from './labs/CourseExp3Autocorrelation';
import { CourseExp4Psd } from './labs/CourseExp4Psd';
import {
  CourseExp5Investigation,
  type Exp5SubLabId,
} from './labs/CourseExp5Investigation';
import { CourseApplications } from './labs/CourseApplications';
import { CourseReportLab } from './labs/CourseReportLab';

type LabId = 'intro' | 'exp1' | 'exp2' | 'exp3' | 'exp4' | 'exp5' | 'apps' | 'report';

const NAV_ITEMS: { id: LabId; label: string; title: string }[] = [
  { id: 'intro', label: 'Intro', title: 'Introduction & Theory' },
  { id: 'exp1', label: 'Exp 1', title: 'Random-Signal Generation' },
  { id: 'exp2', label: 'Exp 2', title: 'Probability Distributions & Statistics' },
  { id: 'exp3', label: 'Exp 3', title: 'Autocorrelation Analysis' },
  { id: 'exp4', label: 'Exp 4', title: 'Power Spectral Density (Welch)' },
  { id: 'exp5', label: 'Exp 5', title: 'Independent Practical Investigation (5A/5B/5C)' },
  { id: 'apps', label: 'Apps', title: 'Real-World Applications' },
  { id: 'report', label: 'Report', title: 'Results, Conclusions & Colab Download' },
];

export function App() {
  const [activeLab, setActiveLab] = useState<LabId>('intro');
  const [exp5SubLab, setExp5SubLab] = useState<Exp5SubLabId>('audio');
  const [exp5Key, setExp5Key] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('dsp-group9-theme');
      return saved === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('dsp-group9-theme', dark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [dark]);

  const handleSelectLab = (id: LabId, subLab?: Exp5SubLabId) => {
    setActiveLab(id);
    if (id === 'exp5' && subLab) {
      setExp5SubLab(subLab);
      setExp5Key((k) => k + 1);
    }
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Single-row, 3-zone sticky header (56px tall) */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm print:hidden">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3 lg:gap-6">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => handleSelectLab('intro')}
            className="text-sm font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            DSP Group 9
          </button>

          {/* Zone 2: Primary navigation (desktop) */}
          <nav aria-label="Course sections" className="hidden md:flex items-center gap-0.5 lg:gap-1">
            {NAV_ITEMS.map((item) => {
              const active = activeLab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectLab(item.id)}
                  title={item.title}
                  aria-current={active ? 'page' : undefined}
                  className={`px-2.5 lg:px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Right actions */}
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={COLAB_NOTEBOOK_URL}
              download={COLAB_NOTEBOOK_FILENAME}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Colab .ipynb
            </a>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={dark ? 'Light mode' : 'Dark mode'}
              className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              {dark ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden inline-flex items-center justify-center w-8 h-8 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" aria-hidden="true" /> : <Menu className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] px-4 py-3 space-y-1 shadow-md">
            {NAV_ITEMS.map((item) => {
              const active = activeLab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectLab(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-md text-left cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="font-normal opacity-80 truncate ml-3">{item.title}</span>
                </button>
              );
            })}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <a
                href={COLAB_NOTEBOOK_URL}
                download={COLAB_NOTEBOOK_FILENAME}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
              >
                <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                Download Colab Notebook (.ipynb)
              </a>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 min-w-0">
        {activeLab === 'intro' && (
          <CourseIntroTheory onNavigate={(id) => handleSelectLab(id)} />
        )}
        {activeLab === 'exp1' && <CourseExp1Generation />}
        {activeLab === 'exp2' && <CourseExp2Distributions />}
        {activeLab === 'exp3' && <CourseExp3Autocorrelation />}
        {activeLab === 'exp4' && <CourseExp4Psd />}
        {activeLab === 'exp5' && (
          <CourseExp5Investigation key={exp5Key} initialSubLab={exp5SubLab} />
        )}
        {activeLab === 'apps' && (
          <CourseApplications onNavigate={(id, subLab) => handleSelectLab(id, subLab)} />
        )}
        {activeLab === 'report' && <CourseReportLab />}
      </main>

      {/* Quiet footer with required 4-color legend */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] py-4 px-4 sm:px-6 print:hidden">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {SIGNAL_COLOR_LEGEND.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span>{item.label}</span>
              </span>
            ))}
          </div>

          <a
            href={COLAB_NOTEBOOK_URL}
            download={COLAB_NOTEBOOK_FILENAME}
            className="inline-flex items-center gap-1.5 font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {COLAB_NOTEBOOK_FILENAME}
          </a>
        </div>
      </footer>
    </div>
  );
}

export default App;
