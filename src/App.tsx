import { useEffect, useMemo, useRef, useState } from 'react';
import { Composer } from './components/Composer';
import { MessageList } from './components/MessageList';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { WelcomeView } from './components/WelcomeView';
import { VoiceModeModal } from './components/VoiceModeModal';
import type { VoiceTurn } from './components/VoiceModeModal';
import { getAiMode } from './data/modes';
import type {
  AiModeId,
  ChatMessage,
  Conversation,
  GroundingSource,
  ThemeMode,
  ThinkingDepth,
} from './types/chat';
import type { CompressedImage } from './utils/image';

const STORAGE_CONVERSATIONS_KEY = 'nuha_conversations_v1';
const STORAGE_ACTIVE_ID_KEY = 'nuha_active_id_v1';
const STORAGE_THEME_KEY = 'nuha_theme_v1';
const STORAGE_DEPTH_KEY = 'nuha_depth_v1';
const STORAGE_VOICE_KEY = 'nuha_voice_v1';

function loadStoredConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStoredConversations(convs: Conversation[]) {
  try {
    const compact = convs.slice(0, 40).map((c) => ({
      ...c,
      messages: c.messages.map((m) => ({
        ...m,
        // Keep base64 only in active session if storage quota is exceeded
        imagePreviewUrl: undefined,
      })),
    }));
    localStorage.setItem(STORAGE_CONVERSATIONS_KEY, JSON.stringify(compact));
  } catch {
    try {
      // Fallback: strip heavy inline images if quota exceeded
      const textOnly = convs.slice(0, 30).map((c) => ({
        ...c,
        messages: c.messages.map((m) => ({
          ...m,
          imageBase64: undefined,
          imagePreviewUrl: undefined,
        })),
      }));
      localStorage.setItem(STORAGE_CONVERSATIONS_KEY, JSON.stringify(textOnly));
    } catch {
      // Ignore storage failures
    }
  }
}

function makeTitle(prompt: string, hasImage: boolean): string {
  const clean = prompt.replace(/\s+/g, ' ').trim();
  if (!clean) return hasImage ? 'تحليل صورة' : 'محادثة جديدة';
  return clean.length <= 42 ? clean : `${clean.slice(0, 40).trimEnd()}…`;
}

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(loadStoredConversations);
  const [activeId, setActiveId] = useState<string | null>(() =>
    localStorage.getItem(STORAGE_ACTIVE_ID_KEY),
  );
  const [selectedModeId, setSelectedModeId] = useState<AiModeId>('general');
  const [thinkingDepth, setThinkingDepth] = useState<ThinkingDepth>(() => {
    const saved = localStorage.getItem(STORAGE_DEPTH_KEY);
    return saved === 'HIGH' ? 'HIGH' : 'LOW';
  });
  const [useSearch, setUseSearch] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    return saved === 'dark' || saved === 'light' ? saved : 'system';
  });
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceName, setVoiceName] = useState<string>(
    () => localStorage.getItem(STORAGE_VOICE_KEY) || 'Zephyr',
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem(STORAGE_THEME_KEY, themeMode);
  }, [isDark, themeMode]);

  useEffect(() => {
    localStorage.setItem(STORAGE_DEPTH_KEY, thinkingDepth);
  }, [thinkingDepth]);

  useEffect(() => {
    saveStoredConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    if (activeId) {
      localStorage.setItem(STORAGE_ACTIVE_ID_KEY, activeId);
    } else {
      localStorage.removeItem(STORAGE_ACTIVE_ID_KEY);
    }
  }, [activeId]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  const effectiveModeId = activeConversation?.modeId ?? selectedModeId;
  const selectedMode = getAiMode(effectiveModeId);

  const sortedFilteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...conversations]
      .filter((c) => !q || c.title.toLowerCase().includes(q))
      .sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
          return a.isPinned ? -1 : 1;
        }
        return b.updatedAt - a.updatedAt;
      });
  }, [conversations, searchQuery]);

  const stopGeneration = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsGenerating(false);
    setStreamingMessageId(null);
  };

  const handleNewChat = () => {
    stopGeneration();
    setActiveId(null);
  };

  const handleSelectConversation = (id: string) => {
    if (id === activeId) return;
    stopGeneration();
    setActiveId(id);
    const found = conversations.find((c) => c.id === id);
    if (found) setSelectedModeId(found.modeId);
  };

  const handleSelectMode = (modeId: AiModeId) => {
    setSelectedModeId(modeId);
    if (activeId) {
      setConversations((prev) =>
        prev.map((c) => (c.id === activeId ? { ...c, modeId, updatedAt: Date.now() } : c)),
      );
    }
  };

  const handleTogglePin = (id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, isPinned: !c.isPinned } : c)),
    );
  };

  const handleRename = (id: string, title: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title, updatedAt: Date.now() } : c)),
    );
  };

  const handleDelete = (id: string) => {
    if (id === activeId) {
      stopGeneration();
      setActiveId(null);
    }
    setConversations((prev) => prev.filter((c) => c.id !== id));
  };

  const streamReply = async (
    conversationId: string,
    historyForRequest: ChatMessage[],
    modeId: AiModeId,
  ) => {
    const modelMsgId = crypto.randomUUID();
    const modelPlaceholder: ChatMessage = {
      id: modelMsgId,
      role: 'model',
      content: '',
      timestamp: Date.now(),
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? { ...c, messages: [...c.messages, modelPlaceholder], updatedAt: Date.now() }
          : c,
      ),
    );

    setIsGenerating(true);
    setStreamingMessageId(modelMsgId);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let accumulated = '';
    let collectedSources: GroundingSource[] = [];

    const updateModelMessage = (patch: Partial<ChatMessage>) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                updatedAt: Date.now(),
                messages: c.messages.map((m) => (m.id === modelMsgId ? { ...m, ...patch } : m)),
              }
            : c,
        ),
      );
    };

    try {
      const mode = getAiMode(modeId);
      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: mode.systemInstruction,
          thinkingLevel: thinkingDepth,
          useSearch,
          messages: historyForRequest.map((m) => ({
            role: m.role,
            content: m.content,
            imageBase64: m.imageBase64,
            imageMimeType: m.imageMimeType,
            isError: m.isError,
          })),
        }),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'تعذّر الاتصال بخادم الذكاء الاصطناعي.');
      }

      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error('لم يتم فتح قناة البث المباشر من الخادم.');
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          const evt = JSON.parse(jsonStr) as {
            type: 'delta' | 'sources' | 'error' | 'done';
            text?: string;
            sources?: GroundingSource[];
            message?: string;
          };

          if (evt.type === 'delta' && evt.text) {
            accumulated += evt.text;
            updateModelMessage({ content: accumulated });
          } else if (evt.type === 'sources' && evt.sources) {
            collectedSources = evt.sources;
            updateModelMessage({ sources: collectedSources });
          } else if (evt.type === 'error') {
            throw new Error(evt.message || 'حدث خطأ أثناء توليد الرد.');
          }
        }
      }

      if (!accumulated.trim()) {
        updateModelMessage({
          content: 'لم يتم استلام رد من النموذج. حاول مرة أخرى.',
          isError: true,
        });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (!accumulated.trim()) {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === conversationId
                ? { ...c, messages: c.messages.filter((m) => m.id !== modelMsgId) }
                : c,
            ),
          );
        }
        return;
      }

      const msg = err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء توليد الرد.';
      updateModelMessage({
        content: accumulated.trim() ? `${accumulated}\n\n---\n${msg}` : msg,
        isError: true,
      });
    } finally {
      abortControllerRef.current = null;
      setIsGenerating(false);
      setStreamingMessageId(null);
    }
  };

  const handleSend = (promptText: string, image: CompressedImage | null) => {
    if (isGenerating) return;
    const now = Date.now();
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: promptText,
      imageBase64: image?.base64,
      imageMimeType: image?.mimeType,
      imagePreviewUrl: image?.previewUrl,
      timestamp: now,
    };

    if (!activeConversation) {
      const newId = crypto.randomUUID();
      const newConv: Conversation = {
        id: newId,
        title: makeTitle(promptText, Boolean(image)),
        modeId: selectedModeId,
        createdAt: now,
        updatedAt: now,
        messages: [userMsg],
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveId(newId);
      void streamReply(newId, [userMsg], selectedModeId);
    } else {
      const updatedHistory = [...activeConversation.messages, userMsg];
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? { ...c, messages: updatedHistory, updatedAt: now }
            : c,
        ),
      );
      void streamReply(activeConversation.id, updatedHistory, activeConversation.modeId);
    }
  };

  const handleRegenerate = () => {
    if (isGenerating || !activeConversation || activeConversation.messages.length === 0) return;
    const msgs = [...activeConversation.messages];
    if (msgs[msgs.length - 1]?.role === 'model') {
      msgs.pop();
    }
    if (msgs.length === 0) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? { ...c, messages: msgs } : c)),
    );
    void streamReply(activeConversation.id, msgs, activeConversation.modeId);
  };

  const handleToggleTheme = () => {
    setThemeMode(isDark ? 'light' : 'dark');
  };

  const handleChangeVoice = (nextVoice: string) => {
    setVoiceName(nextVoice);
    localStorage.setItem(STORAGE_VOICE_KEY, nextVoice);
  };

  const handleCloseVoiceMode = (turns: VoiceTurn[]) => {
    setVoiceModalOpen(false);
    const validTurns = turns.filter((t) => t.text.trim().length > 0);
    if (validTurns.length === 0) return;

    const now = Date.now();
    const newMessages: ChatMessage[] = validTurns.map((t, idx) => ({
      id: t.id,
      role: t.role,
      content: t.text.trim(),
      timestamp: now + idx,
    }));

    if (!activeConversation) {
      const firstUser = validTurns.find((t) => t.role === 'user')?.text;
      const newId = crypto.randomUUID();
      const newConv: Conversation = {
        id: newId,
        title: firstUser ? makeTitle(firstUser, false) : 'محادثة صوتية مع Gemini',
        modeId: selectedModeId,
        createdAt: now,
        updatedAt: now,
        messages: newMessages,
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveId(newId);
    } else {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? { ...c, messages: [...c.messages, ...newMessages], updatedAt: now }
            : c,
        ),
      );
    }
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        conversations={sortedFilteredConversations}
        activeId={activeId}
        searchQuery={searchQuery}
        isOpenMobile={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        onSearchChange={setSearchQuery}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onTogglePin={handleTogglePin}
        onRename={handleRename}
        onDelete={handleDelete}
      />

      <div className="flex flex-1 flex-col min-w-0 h-full">
        <TopBar
          selectedMode={selectedMode}
          thinkingDepth={thinkingDepth}
          useSearch={useSearch}
          isDark={isDark}
          onOpenSidebar={() => setMobileDrawerOpen(true)}
          onSelectMode={handleSelectMode}
          onChangeThinkingDepth={setThinkingDepth}
          onToggleSearch={() => setUseSearch((v) => !v)}
          onToggleTheme={handleToggleTheme}
          onOpenVoiceMode={() => {
            stopGeneration();
            setVoiceModalOpen(true);
          }}
        />

        <main className="flex-1 overflow-y-auto">
          {!activeConversation || activeConversation.messages.length === 0 ? (
            <WelcomeView
              selectedMode={selectedMode}
              onSelectMode={handleSelectMode}
              onSelectPrompt={(prompt) => handleSend(prompt, null)}
              onOpenVoiceMode={() => {
                stopGeneration();
                setVoiceModalOpen(true);
              }}
            />
          ) : (
            <MessageList
              messages={activeConversation.messages}
              isGenerating={isGenerating}
              streamingMessageId={streamingMessageId}
              voiceName={voiceName}
              onRegenerate={handleRegenerate}
            />
          )}
        </main>

        <Composer
          isGenerating={isGenerating}
          onSend={handleSend}
          onStop={stopGeneration}
          onOpenVoiceMode={() => {
            stopGeneration();
            setVoiceModalOpen(true);
          }}
        />
      </div>

      <VoiceModeModal
        isOpen={voiceModalOpen}
        selectedMode={selectedMode}
        voiceName={voiceName}
        onChangeVoice={handleChangeVoice}
        onClose={handleCloseVoiceMode}
      />
    </div>
  );
}
