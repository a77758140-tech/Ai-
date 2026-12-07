import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../types/chat';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MessageListProps {
  messages: ChatMessage[];
  isGenerating: boolean;
  streamingMessageId: string | null;
  voiceName: string;
  onRegenerate: () => void;
}

function formatMessageTime(ts: number): string {
  return new Intl.DateTimeFormat('ar', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function MessageList({
  messages,
  isGenerating,
  streamingMessageId,
  voiceName,
  onRegenerate,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [playingTtsId, setPlayingTtsId] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const lastModelId = [...messages].reverse().find((m) => m.role === 'model')?.id;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, messages[messages.length - 1]?.content]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingTtsId(null);
  };

  const handleSpeak = async (id: string, text: string) => {
    setTtsError(null);
    if (playingTtsId === id) {
      stopAudio();
      return;
    }
    stopAudio();
    setLoadingTtsId(id);

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voiceName }),
      });
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string; error?: string };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'تعذّر تشغيل الصوت.');
      }

      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => {
        setPlayingTtsId(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setPlayingTtsId(null);
        audioRef.current = null;
      };
      setPlayingTtsId(id);
      await audio.play();
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'تعذّر قراءة النص بالصوت.');
    } finally {
      setLoadingTtsId(null);
    }
  };

  return (
    <>
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 space-y-6">
        {ttsError && (
          <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
            <span>{ttsError}</span>
            <button
              type="button"
              onClick={() => setTtsError(null)}
              className="p-1 hover:opacity-75 cursor-pointer"
              aria-label="إغلاق التنبيه"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const isStreaming = isGenerating && msg.id === streamingMessageId;
          const isLastModel = msg.id === lastModelId;

          if (isUser) {
            const imgSrc =
              msg.imagePreviewUrl ||
              (msg.imageBase64
                ? `data:${msg.imageMimeType || 'image/jpeg'};base64,${msg.imageBase64}`
                : null);

            return (
              <div key={msg.id} className="flex justify-start">
                <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-ts-sm border border-teal-200 dark:border-teal-800/70 bg-teal-50 dark:bg-teal-950/60 px-4 py-3 space-y-2.5">
                  {imgSrc && (
                    <button
                      type="button"
                      onClick={() => setLightboxSrc(imgSrc)}
                      className="block overflow-hidden rounded-xl border border-teal-200/70 dark:border-teal-800 cursor-zoom-in"
                    >
                      <img
                        src={imgSrc}
                        alt="صورة مرفقة"
                        referrerPolicy="no-referrer"
                        className="max-h-60 w-auto object-cover"
                      />
                    </button>
                  )}
                  {msg.content && (
                    <p className="whitespace-pre-wrap text-[15.5px] leading-7 text-slate-900 dark:text-slate-100">
                      {msg.content}
                    </p>
                  )}
                </div>
              </div>
            );
          }

          const isTtsLoading = loadingTtsId === msg.id;
          const isTtsPlaying = playingTtsId === msg.id;

          return (
            <article
              key={msg.id}
              className={`rounded-2xl border p-5 space-y-3 ${
                msg.isError
                  ? 'border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-lg ${
                      msg.isError
                        ? 'bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300'
                        : 'bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-400'
                    }`}
                  >
                    {msg.isError ? (
                      <AlertCircle className="w-4 h-4" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                  </span>
                  <span className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                    {msg.isError ? 'تنبيه من النظام' : 'نُهى'}
                  </span>
                  {isStreaming && (
                    <span className="text-xs text-teal-700 dark:text-teal-400">
                      جارٍ الكتابة...
                    </span>
                  )}
                </div>

                <span className="text-xs text-slate-400 tabular-nums">
                  {formatMessageTime(msg.timestamp)}
                </span>
              </div>

              {msg.content ? (
                <MarkdownRenderer content={msg.content} />
              ) : (
                isStreaming && (
                  <div className="space-y-2 py-1" aria-label="جارٍ التحميل">
                    <div className="h-3.5 w-3/4 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    <div className="h-3.5 w-1/2 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                  </div>
                )
              )}

              {msg.sources && msg.sources.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    المصادر من بحث الويب
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                    {msg.sources.map((src) => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline max-w-xs truncate"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {!isStreaming && msg.content && (
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          <span className="text-teal-700 dark:text-teal-400">تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>نسخ</span>
                        </>
                      )}
                    </button>

                    {!msg.isError && (
                      <button
                        type="button"
                        onClick={() => void handleSpeak(msg.id, msg.content)}
                        disabled={isTtsLoading}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isTtsLoading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>جارٍ التحضير</span>
                          </>
                        ) : isTtsPlaying ? (
                          <>
                            <Square className="w-3 h-3 fill-current text-teal-700 dark:text-teal-400" />
                            <span className="text-teal-700 dark:text-teal-400">إيقاف الصوت</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>استماع</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {isLastModel && (
                    <button
                      type="button"
                      onClick={onRegenerate}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        msg.isError
                          ? 'text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40'
                          : 'text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50'
                      }`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{msg.isError ? 'إعادة المحاولة' : 'توليد رد بديل'}</span>
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {lightboxSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
          onClick={() => setLightboxSrc(null)}
        >
          <div className="relative max-w-3xl max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxSrc(null)}
              aria-label="إغلاق المعاينة"
              className="absolute -top-3 -end-3 inline-flex items-center justify-center w-9 h-9 rounded-full bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-md cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxSrc}
              alt="معاينة الصورة"
              referrerPolicy="no-referrer"
              className="max-h-[85vh] rounded-2xl object-contain"
            />
          </div>
        </div>
      )}
    </>
  );
}
