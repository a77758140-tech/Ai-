import { ArrowUp, ImagePlus, Mic, Square, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { compressImageFile } from '../utils/image';
import type { CompressedImage } from '../utils/image';

interface ComposerProps {
  isGenerating: boolean;
  onSend: (text: string, image: CompressedImage | null) => void;
  onStop: () => void;
  onOpenVoiceMode: () => void;
}

export function Composer({ isGenerating, onSend, onStop, onOpenVoiceMode }: ComposerProps) {
  const [text, setText] = useState('');
  const [pendingImage, setPendingImage] = useState<CompressedImage | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canSend = (text.trim().length > 0 || pendingImage !== null) && !isProcessingImage;

  const adjustHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  };

  const handleFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setImageError('يرجى اختيار ملف صورة صالح.');
      return;
    }
    setImageError(null);
    setIsProcessingImage(true);
    try {
      const compressed = await compressImageFile(file);
      setPendingImage(compressed);
    } catch {
      setImageError('تعذّر تجهيز الصورة. جرّب صورة أخرى.');
    } finally {
      setIsProcessingImage(false);
    }
  };

  const submit = () => {
    if (!canSend || isGenerating) return;
    const payloadText = text.trim();
    const payloadImage = pendingImage;
    setText('');
    setPendingImage(null);
    setImageError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSend(payloadText, payloadImage);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleFile(file);
          break;
        }
      }
    }
  };

  return (
    <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md px-4 py-3 sm:px-6 shrink-0">
      <div className="mx-auto w-full max-w-3xl space-y-2">
        {imageError && (
          <p className="text-xs text-red-600 dark:text-red-400">{imageError}</p>
        )}

        {(pendingImage || isProcessingImage) && (
          <div className="flex items-center gap-3">
            {isProcessingImage ? (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                جارٍ تجهيز الصورة...
              </span>
            ) : (
              pendingImage && (
                <div className="relative inline-block">
                  <img
                    src={pendingImage.previewUrl}
                    alt="الصورة المرفقة"
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 rounded-xl border border-slate-200 dark:border-slate-700 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPendingImage(null)}
                    aria-label="إزالة الصورة"
                    className="absolute -top-2 -end-2 inline-flex items-center justify-center w-6 h-6 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 shadow-xs hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )
            )}
          </div>
        )}

        <div className="flex items-end gap-2 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 focus-within:border-teal-600 dark:focus-within:border-teal-400 transition-colors">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isGenerating || isProcessingImage}
            title="إرفاق صورة للتحليل"
            aria-label="إرفاق صورة للتحليل"
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-40 transition-colors shrink-0 cursor-pointer"
          >
            <ImagePlus className="w-5 h-5" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              adjustHeight();
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder="اكتب رسالتك أو ألصق صورة لـ نُهى..."
            className="flex-1 resize-none bg-transparent py-2 text-[15.5px] leading-6 text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none max-h-44"
          />

          <button
            type="button"
            onClick={onOpenVoiceMode}
            disabled={isGenerating}
            title="بدء محادثة صوتية مع Gemini"
            aria-label="بدء محادثة صوتية مع Gemini"
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 disabled:opacity-40 transition-colors shrink-0 cursor-pointer"
          >
            <Mic className="w-5 h-5" />
          </button>

          {isGenerating ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="إيقاف التوليد"
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-900/70 transition-colors shrink-0 cursor-pointer"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={!canSend}
              aria-label="إرسال"
              className={`inline-flex items-center justify-center w-10 h-10 rounded-xl transition-colors shrink-0 ${
                canSend
                  ? 'bg-teal-700 dark:bg-teal-400 text-white dark:text-slate-950 hover:bg-teal-800 dark:hover:bg-teal-300 cursor-pointer'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed'
              }`}
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
