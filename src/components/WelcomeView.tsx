import { ArrowUpLeft, AudioLines } from 'lucide-react';
import { AI_MODES } from '../data/modes';
import type { AiModeConfig, AiModeId } from '../types/chat';
import { ModeIcon } from './ModeIcon';

interface WelcomeViewProps {
  selectedMode: AiModeConfig;
  onSelectMode: (id: AiModeId) => void;
  onSelectPrompt: (prompt: string) => void;
  onOpenVoiceMode: () => void;
}

export function WelcomeView({
  selectedMode,
  onSelectMode,
  onSelectPrompt,
  onOpenVoiceMode,
}: WelcomeViewProps) {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white text-balance">
            مرحباً بك في نُهى، مساحة الذكاء الاصطناعي الخاصة بك
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400 max-w-2xl">
            اختر التخصص المناسب لمهمتك أو اكتب سؤالك مباشرة. يمكنك إرفاق الصور أو التحدث بالصوت مباشرة مع Gemini.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenVoiceMode}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 dark:bg-teal-400 px-4 py-2.5 text-sm font-semibold text-white dark:text-slate-950 hover:bg-teal-800 dark:hover:bg-teal-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <AudioLines className="w-4 h-4" />
          <span>تحدث مع Gemini بالصوت</span>
        </button>
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
          التخصصات الذكية
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {AI_MODES.map((mode) => {
            const isSelected = mode.id === selectedMode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => onSelectMode(mode.id)}
                className={`group rounded-2xl border p-4 text-start transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-teal-600 dark:border-teal-400 bg-teal-50/70 dark:bg-teal-950/35'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex items-center justify-center w-9 h-9 rounded-xl shrink-0 ${
                      isSelected
                        ? 'bg-teal-700 text-white dark:bg-teal-400 dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <ModeIcon modeId={mode.id} className="w-4 h-4" />
                  </span>
                  <span className="font-display text-base font-semibold text-slate-950 dark:text-white">
                    {mode.title}
                  </span>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {mode.subtitle}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
          اقتراحات سريعة لوضع {selectedMode.title}
        </h2>
        <div className="grid grid-cols-1 gap-2.5">
          {selectedMode.starterPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectPrompt(prompt)}
              className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5 text-start text-sm font-medium text-slate-800 dark:text-slate-200 hover:border-teal-600/50 dark:hover:border-teal-400/50 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
            >
              <span>{prompt}</span>
              <ArrowUpLeft className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
