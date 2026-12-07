export type AiModeId =
  | 'general'
  | 'writer'
  | 'coder'
  | 'summarizer'
  | 'translator'
  | 'tutor';

export type ThinkingDepth = 'LOW' | 'HIGH';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  imageBase64?: string;
  imageMimeType?: string;
  imagePreviewUrl?: string;
  timestamp: number;
  isError?: boolean;
  sources?: GroundingSource[];
}

export interface Conversation {
  id: string;
  title: string;
  modeId: AiModeId;
  createdAt: number;
  updatedAt: number;
  isPinned?: boolean;
  messages: ChatMessage[];
}

export interface AiModeConfig {
  id: AiModeId;
  title: string;
  subtitle: string;
  systemInstruction: string;
  starterPrompts: string[];
}
