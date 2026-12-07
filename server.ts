import 'dotenv/config';
import { GoogleGenAI, Modality, ThinkingLevel } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';
import express from 'express';
import type { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MODEL_NAME = 'gemini-4-hydrogen';
const LIVE_MODEL_NAME = 'gemini-4-live';
const TTS_MODEL_NAME = 'gemini-3.8-flash-lite-tts';

const ALLOWED_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);

function getApiKey(): string {
  return process.env.GEMINI_API_KEY?.trim() || '';
}

function hasValidApiKey(): boolean {
  const apiKey = getApiKey();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

let cachedAi: GoogleGenAI | null = null;
let cachedLiveAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

function getAi(): GoogleGenAI {
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey: getApiKey(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

// Dedicated v1beta client for Live API (BidiGenerateContent) and TTS (speechConfig/speechMetadata)
function getLiveAi(): GoogleGenAI {
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey: getApiKey(),
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveAi;
}

function getTtsAi(): GoogleGenAI {
  if (!cachedTtsAi) {
    cachedTtsAi = new GoogleGenAI({
      apiKey: getApiKey(),
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

interface IncomingMessage {
  role: 'user' | 'model';
  content: string;
  imageBase64?: string;
  imageMimeType?: string;
  isError?: boolean;
}

interface StreamChatBody {
  messages?: IncomingMessage[];
  systemInstruction?: string;
  thinkingLevel?: 'LOW' | 'HIGH';
  useSearch?: boolean;
}

interface TtsBody {
  text?: string;
  voiceName?: string;
}

interface GroundingSource {
  title: string;
  uri: string;
}

interface ClientLiveMessage {
  type: 'start' | 'audio' | 'text' | 'context';
  voiceName?: string;
  systemInstruction?: string;
  data?: string;
  text?: string;
}

function mapGeminiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    return {
      status: 403,
      message:
        'مفتاح Gemini API غير صالح أو غير مفعّل. يرجى التحقق من المفتاح في لوحة Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message: 'تم الوصول للحد المؤقت للطلبات. انتظر لحظات ثم أعد المحاولة.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'النموذج المطلوب غير متاح حالياً.',
    };
  }
  return {
    status: 500,
    message: raw ? `تعذّر إتمام الطلب: ${raw}` : 'حدث خطأ أثناء الاتصال بنموذج الذكاء الاصطناعي.',
  };
}

function sendWsJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    const body = (req.body || {}) as StreamChatBody;
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const validMessages = rawMessages.filter(
      (m) => !m.isError && (m.content?.trim() || m.imageBase64),
    );

    if (validMessages.length === 0) {
      res.status(400).json({ error: 'يرجى كتابة رسالة أو إرفاق صورة قبل الإرسال.' });
      return;
    }

    if (!hasValidApiKey()) {
      res.status(400).json({
        error:
          'مفتاح Gemini API غير مضبوط بعد. يرجى إضافته في لوحة Settings > Secrets داخل AI Studio.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let closed = false;
    req.on('close', () => {
      closed = true;
    });

    const sendEvent = (payload: Record<string, unknown>) => {
      if (closed) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const contents = validMessages.map((m) => {
        const parts: Array<
          { text: string } | { inlineData: { mimeType: string; data: string } }
        > = [];
        if (m.imageBase64) {
          parts.push({
            inlineData: {
              mimeType: m.imageMimeType || 'image/jpeg',
              data: m.imageBase64,
            },
          });
        }
        const text =
          m.content?.trim() || (m.imageBase64 ? 'حلل هذه الصورة واشرح محتواها بالتفصيل.' : '');
        if (text) {
          parts.push({ text });
        }
        return {
          role: m.role === 'model' ? 'model' : 'user',
          parts,
        };
      });

      const thinkingLevel =
        body.thinkingLevel === 'HIGH' ? ThinkingLevel.HIGH : ThinkingLevel.LOW;

      const config: {
        systemInstruction?: string;
        thinkingConfig: { thinkingLevel: ThinkingLevel };
        tools?: Array<{ googleSearch: Record<string, never> }>;
      } = {
        thinkingConfig: { thinkingLevel },
      };

      if (body.systemInstruction?.trim()) {
        config.systemInstruction = body.systemInstruction.trim();
      }
      if (body.useSearch) {
        config.tools = [{ googleSearch: {} }];
      }

      const stream = await getAi().models.generateContentStream({
        model: MODEL_NAME,
        contents,
        config,
      });

      const sourcesMap = new Map<string, GroundingSource>();

      for await (const chunk of stream) {
        if (closed) break;
        const delta = chunk.text;
        if (delta) {
          sendEvent({ type: 'delta', text: delta });
        }

        const groundingChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(groundingChunks)) {
          for (const gc of groundingChunks) {
            const uri = gc?.web?.uri;
            const title = gc?.web?.title;
            if (uri && !sourcesMap.has(uri)) {
              sourcesMap.set(uri, {
                uri,
                title: title || uri,
              });
            }
          }
        }
      }

      if (!closed) {
        if (sourcesMap.size > 0) {
          sendEvent({ type: 'sources', sources: Array.from(sourcesMap.values()) });
        }
        sendEvent({ type: 'done' });
        res.end();
      }
    } catch (err) {
      if (!closed) {
        const mapped = mapGeminiErrorMessage(err);
        sendEvent({ type: 'error', message: mapped.message });
        res.end();
      }
    }
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    const body = (req.body || {}) as TtsBody;
    const rawText = body.text?.trim() || '';
    if (!rawText) {
      res.status(400).json({ error: 'لا يوجد نص للقراءة.' });
      return;
    }

    if (!hasValidApiKey()) {
      res.status(400).json({
        error:
          'مفتاح Gemini API غير مضبوط بعد. يرجى إضافته في لوحة Settings > Secrets داخل AI Studio.',
      });
      return;
    }

    const cleanText = rawText.replace(/```[\s\S]*?```/g, ' مقطع برمجي ').slice(0, 3000);
    const voiceName =
      body.voiceName && ALLOWED_VOICES.has(body.voiceName) ? body.voiceName : 'Zephyr';

    try {
      const response = await getTtsAi().models.generateContent({
        model: TTS_MODEL_NAME,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: 'Clear, natural, warm Arabic assistant voice',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const audioBase64 =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioBase64) {
        res.status(502).json({ error: 'لم يتم توليد الصوت من النموذج.' });
        return;
      }

      res.json({ audioBase64, mimeType: 'audio/wav' });
    } catch (err) {
      const mapped = mapGeminiErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/api/live' });

  wss.on('connection', (clientWs: WebSocket) => {
    if (!hasValidApiKey()) {
      sendWsJson(clientWs, {
        type: 'error',
        message:
          'مفتاح Gemini API غير مضبوط بعد. يرجى إضافته في لوحة Settings > Secrets داخل AI Studio.',
      });
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<ReturnType<typeof getLiveAi>['live']['connect']>> | null = null;
    let isClosing = false;
    let isStarting = false;

    const cleanup = () => {
      if (isClosing) return;
      isClosing = true;
      try {
        session?.close();
      } catch {
        // Ignore close error
      }
      session = null;
    };

    clientWs.on('message', async (raw) => {
      let msg: ClientLiveMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientLiveMessage;
      } catch {
        return;
      }

      if (msg.type === 'start') {
        if (session || isStarting) return;
        isStarting = true;

        const voiceName =
          msg.voiceName && ALLOWED_VOICES.has(msg.voiceName) ? msg.voiceName : 'Zephyr';
        const baseInstruction =
          msg.systemInstruction?.trim() ||
          'أنت نُهى، مساعد ذكاء اصطناعي عربي ذكي وودود.';
        const voiceSystemInstruction = `${baseInstruction}\n\nأنت الآن في وضع المحادثة الصوتية المباشرة (Gemini Live). تحدّث بعربية واضحة وطبيعية وبإجابات موجزة ومباشرة مناسبة للحوار الصوتي، إلا إذا طلب المستخدم شرحاً مفصلاً.`;

        try {
          session = await getLiveAi().live.connect({
            model: LIVE_MODEL_NAME,
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction: voiceSystemInstruction,
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                if (isClosing) return;
                const sc = message.serverContent;

                if (sc?.inputTranscription?.text) {
                  sendWsJson(clientWs, {
                    type: 'inputTranscript',
                    text: sc.inputTranscription.text,
                  });
                }

                if (sc?.outputTranscription?.text) {
                  sendWsJson(clientWs, {
                    type: 'outputTranscript',
                    text: sc.outputTranscription.text,
                  });
                }

                for (const part of sc?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendWsJson(clientWs, {
                      type: 'audio',
                      data: part.inlineData.data,
                    });
                  }
                }

                if (sc?.interrupted) {
                  sendWsJson(clientWs, { type: 'interrupted' });
                }

                if (sc?.turnComplete) {
                  sendWsJson(clientWs, { type: 'turnComplete' });
                }
              },
              onerror: (err: unknown) => {
                if (isClosing) return;
                const mapped = mapGeminiErrorMessage(err);
                sendWsJson(clientWs, { type: 'error', message: mapped.message });
              },
              onclose: () => {
                if (!isClosing) {
                  sendWsJson(clientWs, { type: 'closed' });
                  clientWs.close();
                }
              },
            },
          });

          if (isClosing) {
            session.close();
            session = null;
            return;
          }

          sendWsJson(clientWs, { type: 'ready' });
        } catch (err) {
          const mapped = mapGeminiErrorMessage(err);
          sendWsJson(clientWs, { type: 'error', message: mapped.message });
          cleanup();
          clientWs.close();
        } finally {
          isStarting = false;
        }
        return;
      }

      if (!session) return;

      if (msg.type === 'audio' && msg.data) {
        session.sendRealtimeInput({
          audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (msg.type === 'text' && msg.text?.trim()) {
        session.sendRealtimeInput({
          text: msg.text.trim(),
        });
      } else if (msg.type === 'context' && msg.systemInstruction?.trim()) {
        session.sendContextUpdate({
          systemInstruction: msg.systemInstruction.trim(),
        });
      }
    });

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
