import {
  Check,
  MessageSquarePlus,
  Pencil,
  Pin,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { getAiMode } from '../data/modes';
import type { Conversation } from '../types/chat';
import { ModeIcon } from './ModeIcon';

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  searchQuery: string;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onSearchChange: (q: string) => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onTogglePin: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}

function formatArabicDate(ts: number): string {
  return new Intl.DateTimeFormat('ar', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(ts));
}

export function Sidebar({
  conversations,
  activeId,
  searchQuery,
  isOpenMobile,
  onCloseMobile,
  onSearchChange,
  onNewChat,
  onSelectConversation,
  onTogglePin,
  onRename,
  onDelete,
}: SidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const commitRename = (id: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRename(id, trimmed);
    }
    setEditingId(null);
  };

  const sidebarBody = (
    <aside className="flex h-full w-72 flex-col border-e border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
        <span className="font-display text-lg font-bold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0">
          نُهى
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 dark:bg-teal-400 px-3 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-teal-800 dark:hover:bg-teal-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>محادثة جديدة</span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="إغلاق القائمة"
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="px-3 py-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="ابحث في المحادثات..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 ps-9 pe-8 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="مسح البحث"
              className="absolute end-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-1">
        {conversations.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {searchQuery ? 'لا توجد نتائج مطابقة لبحثك' : 'لا توجد محادثات محفوظة بعد'}
            </p>
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeId;
            const mode = getAiMode(conv.modeId);
            const isEditing = editingId === conv.id;

            return (
              <div
                key={conv.id}
                className={`group rounded-xl px-2.5 py-2 transition-colors ${
                  isActive
                    ? 'bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/60'
                    : 'border border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                }`}
              >
                {isEditing ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(conv.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      autoFocus
                      className="flex-1 min-w-0 rounded border border-teal-500 bg-white dark:bg-slate-950 px-2 py-1 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => commitRename(conv.id)}
                      aria-label="حفظ الاسم"
                      className="p-1.5 rounded text-teal-700 dark:text-teal-400 hover:bg-teal-100 dark:hover:bg-teal-900/40 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(conv.id);
                        onCloseMobile();
                      }}
                      className="flex-1 min-w-0 flex items-start gap-2.5 text-start cursor-pointer"
                    >
                      <span
                        className={`mt-0.5 shrink-0 ${
                          isActive
                            ? 'text-teal-700 dark:text-teal-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        <ModeIcon modeId={mode.id} className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {conv.title}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="truncate">{mode.title}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums shrink-0">{formatArabicDate(conv.updatedAt)}</span>
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0 opacity-80 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => onTogglePin(conv.id)}
                        title={conv.isPinned ? 'إلغاء التثبيت' : 'تثبيت'}
                        aria-label={conv.isPinned ? 'إلغاء التثبيت' : 'تثبيت'}
                        className={`p-1.5 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-700/70 cursor-pointer ${
                          conv.isPinned
                            ? 'text-teal-700 dark:text-teal-400 opacity-100'
                            : 'text-slate-400'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startRename(conv)}
                        title="إعادة تسمية"
                        aria-label="إعادة تسمية"
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(conv.id)}
                        title="حذف"
                        aria-label="حذف"
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full shrink-0">{sidebarBody}</div>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
