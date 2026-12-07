import {
  AlertCircle,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Volume2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AiModeConfig } from '../types/chat';
import {
  computeRmsLevel,
  decodeBase64Pcm16ToAudioBuffer,
  downsampleAndEncodePcm16,
} from '../utils/audio';

export interface VoiceTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
}

interface VoiceOption {
  id: string;
  label: string;
}

const VOICE_OPTIONS: VoiceOption[] = [
  { id: 'Zephyr', label: 'Zephyr · ناعم ومتزن' },
  { id: 'Kore', label: 'Kore · واضح ومشرق' },
  { id: 'Puck', label: 'Puck · حيوي وودود' },
  { id: 'Charon', label: 'Charon · عميق وهادئ' },
  { id: 'Fenrir', label: 'Fenrir · رصين' },
];

type ConnectionState = 'connecting' | 'listening' | 'speaking' | 'error';

interface VoiceModeModalProps {
  isOpen: boolean;
  selectedMode: AiModeConfig;
  voiceName: string;
  onChangeVoice: (voice: string) => void;
  onClose: (turns: VoiceTurn[]) => void;
}

export function VoiceModeModal({
  isOpen,
  selectedMode,
  voiceName,
  onChangeVoice,
  onClose,
}: VoiceModeModalProps) {
  const [connState, setConnState] = useState<ConnectionState>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [micLevel, setMicLevel] = useState(0);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const activeOutputSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const isMutedRef = useRef(false);
  const isReadyRef = useRef(false);
  const turnsRef = useRef<VoiceTurn[]>([]);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    turnsRef.current = turns;
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns]);

  const stopAllPlayback = useCallback(() => {
    for (const src of activeOutputSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped source
      }
    }
    activeOutputSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setIsAiSpeaking(false);
  }, []);

  const teardownSession = useCallback(() => {
    isReadyRef.current = false;
    stopAllPlayback();

    try {
      processorRef.current?.disconnect();
    } catch {
      // Ignore
    }
    processorRef.current = null;

    try {
      sourceNodeRef.current?.disconnect();
    } catch {
      // Ignore
    }
    sourceNodeRef.current = null;

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
  }, [stopAllPlayback]);

  const appendTranscript = useCallback((role: 'user' | 'model', delta: string) => {
    const clean = delta;
    if (!clean) return;
    setTurns((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text}${clean}` },
        ];
      }
      return [...prev, { id: crypto.randomUUID(), role, text: clean.trimStart() }];
    });
  }, []);

  const scheduleAudioChunk = useCallback((base64Pcm: string) => {
    const outCtx = outputAudioCtxRef.current;
    if (!outCtx) return;

    if (outCtx.state === 'suspended') {
      void outCtx.resume();
    }

    const buffer = decodeBase64Pcm16ToAudioBuffer(outCtx, base64Pcm, 24000);
    const source = outCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(outCtx.destination);

    const now = outCtx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeOutputSourcesRef.current.add(source);
    setIsAiSpeaking(true);
    setConnState('speaking');

    source.onended = () => {
      activeOutputSourcesRef.current.delete(source);
      if (activeOutputSourcesRef.current.size === 0) {
        setIsAiSpeaking(false);
        setConnState((curr) => (curr === 'error' ? 'error' : 'listening'));
      }
    };

    source.start(startAt);
  }, []);

  const startSession = useCallback(async () => {
    teardownSession();
    setConnState('connecting');
    setErrorMsg(null);
    setIsAiSpeaking(false);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('المتصفح الحالي لا يدعم الوصول إلى الميكروفون.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputAudioCtxRef.current = inputCtx;
      outputAudioCtxRef.current = outputCtx;

      if (inputCtx.state === 'suspended') await inputCtx.resume();
      if (outputCtx.state === 'suspended') await outputCtx.resume();

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'start',
            voiceName,
            systemInstruction: selectedMode.systemInstruction,
          }),
        );
      };

      ws.onmessage = (event) => {
        let msg: {
          type: string;
          data?: string;
          text?: string;
          message?: string;
        };
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          isReadyRef.current = true;
          setConnState('listening');
        } else if (msg.type === 'audio' && msg.data) {
          scheduleAudioChunk(msg.data);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          appendTranscript('user', msg.text);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          appendTranscript('model', msg.text);
        } else if (msg.type === 'interrupted') {
          stopAllPlayback();
          setConnState('listening');
        } else if (msg.type === 'error') {
          setConnState('error');
          setErrorMsg(msg.message || 'حدث خطأ في الاتصال بـ Gemini Live.');
          isReadyRef.current = false;
        } else if (msg.type === 'closed') {
          isReadyRef.current = false;
        }
      };

      ws.onerror = () => {
        setConnState('error');
        setErrorMsg('تعذّر الاتصال بجلسة الصوت المباشرة.');
      };

      const source = inputCtx.createMediaStreamSource(stream);
      sourceNodeRef.current = source;

      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;

      processor.onaudioprocess = (e) => {
        const channel = e.inputBuffer.getChannelData(0);
        if (isMutedRef.current) {
          setMicLevel(0);
          return;
        }
        const level = computeRmsLevel(channel);
        setMicLevel(level);

        if (!isReadyRef.current || ws.readyState !== WebSocket.OPEN) return;
        const base64 = downsampleAndEncodePcm16(channel, inputCtx.sampleRate, 16000);
        ws.send(JSON.stringify({ type: 'audio', data: base64 }));
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);
    } catch (err) {
      teardownSession();
      setConnState('error');
      const raw = err instanceof Error ? err.message : '';
      if (raw.toLowerCase().includes('permission') || raw.toLowerCase().includes('notallowed')) {
        setErrorMsg('يرجى السماح بالوصول إلى الميكروفون من إعدادات المتصفح لبدء التحدث بالصوت.');
      } else {
        setErrorMsg(raw || 'تعذّر بدء المحادثة الصوتية.');
      }
    }
  }, [
    appendTranscript,
    scheduleAudioChunk,
    selectedMode.systemInstruction,
    stopAllPlayback,
    teardownSession,
    voiceName,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    setTurns([]);
    void startSession();
    return () => {
      teardownSession();
    };
  }, [isOpen, startSession, teardownSession]);

  if (!isOpen) return null;

  const handleClose = () => {
    const capturedTurns = turnsRef.current;
    teardownSession();
    onClose(capturedTurns);
  };

  const activeLevel = isAiSpeaking ? 0.65 : isMuted ? 0 : micLevel;
  const barMultipliers = [0.45, 0.72, 1.0, 0.85, 0.55, 0.9, 0.6];

  const statusText =
    connState === 'error'
      ? 'توقفت الجلسة'
      : connState === 'connecting'
        ? 'جارٍ الاتصال بـ Gemini Live...'
        : isAiSpeaking
          ? 'Gemini يتحدث الآن...'
          : isMuted
            ? 'الميكروفون مكتوم'
            : 'تحدّث الآن، أستمع إليك';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label="وضع التحدث بالصوت مع Gemini"
    >
      <header className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 h-16 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-teal-700 dark:bg-teal-400 text-white dark:text-slate-950 shrink-0">
            <Volume2 className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white truncate">
              وضع التحدث بالصوت
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Gemini Live · {selectedMode.title}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            value={voiceName}
            onChange={(e) => onChangeVoice(e.target.value)}
            aria-label="اختيار صوت Gemini"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-teal-600 cursor-pointer"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleClose}
            aria-label="إغلاق وضع الصوت"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 flex flex-col items-center">
        <div className="w-full max-w-2xl flex-1 flex flex-col items-center justify-between gap-6">
          <div className="w-full flex flex-col items-center pt-4 sm:pt-8 space-y-5">
            <div className="relative flex items-center justify-center w-44 h-44 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div
                className="absolute inset-3 rounded-full border border-teal-600/25 dark:border-teal-400/25 transition-transform duration-150"
                style={{
                  transform: `scale(${1 + activeLevel * 0.16})`,
                }}
              />
              <div className="flex items-center justify-center gap-1.5 h-16">
                {barMultipliers.map((mult, idx) => {
                  const heightPx = Math.round(12 + activeLevel * 44 * mult);
                  return (
                    <span
                      key={idx}
                      className={`w-2 rounded-full transition-all duration-100 ${
                        connState === 'error'
                          ? 'bg-red-400 dark:bg-red-500'
                          : isAiSpeaking
                            ? 'bg-teal-600 dark:bg-teal-400'
                            : isMuted
                              ? 'bg-slate-300 dark:bg-slate-700'
                              : 'bg-teal-700 dark:bg-teal-300'
                      }`}
                      style={{ height: `${heightPx}px` }}
                    />
                  );
                })}
              </div>
            </div>

            <div className="text-center space-y-1.5">
              <p className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                {statusText}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                يمكنك مقاطعة Gemini في أي لحظة بالتحدث مباشرة
              </p>
            </div>

            {connState === 'error' && errorMsg && (
              <div className="w-full rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 p-4 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <p className="text-sm text-red-900 dark:text-red-200">{errorMsg}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void startSession()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>إعادة المحاولة</span>
                </button>
              </div>
            )}
          </div>

          <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 min-h-40 max-h-64 overflow-y-auto space-y-3">
            {turns.length === 0 ? (
              <div className="h-32 flex items-center justify-center text-sm text-slate-400 dark:text-slate-500 text-center">
                سيظهر النص المنطوق للمحادثة هنا بشكل فوري أثناء التحدث...
              </div>
            ) : (
              turns.map((turn) => (
                <div key={turn.id} className="space-y-0.5">
                  <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                    {turn.role === 'user' ? 'أنت' : 'Gemini'}
                  </span>
                  <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {turn.text}
                  </p>
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-4 shrink-0">
        <div className="mx-auto max-w-md flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            disabled={connState === 'connecting' || connState === 'error'}
            className={`inline-flex items-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
              isMuted
                ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{isMuted ? 'إلغاء الكتم' : 'كتم الميكروفون'}</span>
          </button>

          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-6 py-3 text-sm font-semibold text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PhoneOff className="w-4 h-4" />
            <span>إنهاء وحفظ المحادثة</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
