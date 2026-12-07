import { AudioLines, ChevronDown, Globe, Menu, Moon, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AI_MODES } from '../data/modes';
import type { AiModeConfig, AiModeId, ThinkingDepth } from '../types/chat';
import { ModeIcon } from './ModeIcon';

interface TopBarProps {
  selectedMode: AiModeConfig;
  thinkingDepth: ThinkingDepth;
  useSearch: boolean;
  isDark: boolean;
  onOpenSidebar: () => void;
  onSelectMode: (modeId: AiModeId) => void;
  onChangeThinkingDepth: (depth: ThinkingDepth) => void;
  onToggleSearch: () => void;
  onToggleTheme: () => void;
  onOpenVoiceMode: () => void;
}

export function TopBar({
  selectedMode,
  thinkingDepth,
  useSearch,
  isDark,
  onOpenSidebar,
  onSelectMode,
  onChangeThinkingDepth,
  onToggleSearch,
  onToggleTheme,
  onOpenVoiceMode,
}: TopBarProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-4 lg:px-6 h-14 shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="فتح سجل المحادثات"
          className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setDropdownOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="text-teal-700 dark:text-teal-400">
              <ModeIcon modeId={selectedMode.id} className="w-4 h-4" />
            </span>
            <span>{selectedMode.title}</span>
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </button>

          {dropdownOpen && (
            <div className="absolute start-0 mt-2 w-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg p-1.5 z-50">
              {AI_MODES.map((mode) => {
                const active = mode.id === selectedMode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      onSelectMode(mode.id);
                      setDropdownOpen(false);
                    }}
                    className={`w-full flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-start transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-100'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <span
                      className={`mt-0.5 shrink-0 ${
                        active ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'
                      }`}
                    >
                      <ModeIcon modeId={mode.id} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{mode.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                        {mode.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div
          className="hidden sm:flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1"
          role="group"
          aria-label="عمق التفكير"
        >
          <button
            type="button"
            onClick={() => onChangeThinkingDepth('LOW')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              thinkingDepth === 'LOW'
                ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            سريع
          </button>
          <button
            type="button"
            onClick={() => onChangeThinkingDepth('HIGH')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              thinkingDepth === 'HIGH'
                ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            تفكير عميق
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenVoiceMode}
          title="التحدث بالصوت المباشر مع Gemini"
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 dark:bg-teal-400 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-teal-800 dark:hover:bg-teal-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <AudioLines className="w-3.5 h-3.5" />
          <span>تحدث بالصوت</span>
        </button>

        <button
          type="button"
          onClick={onToggleSearch}
          title="تفعيل أو تعطيل البحث المباشر في الويب"
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            useSearch
              ? 'border-teal-600 dark:border-teal-400 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span className="hidden md:inline">بحث الويب</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'التبديل للوضع الفاتح' : 'التبديل للوضع الداكن'}
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
