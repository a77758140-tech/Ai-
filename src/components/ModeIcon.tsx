import {
  BookOpen,
  Code2,
  FileText,
  Languages,
  PenLine,
  Sparkles,
} from 'lucide-react';
import type { AiModeId } from '../types/chat';

interface ModeIconProps {
  modeId: AiModeId;
  className?: string;
}

export function ModeIcon({ modeId, className = 'w-4 h-4' }: ModeIconProps) {
  switch (modeId) {
    case 'writer':
      return <PenLine className={className} />;
    case 'coder':
      return <Code2 className={className} />;
    case 'summarizer':
      return <FileText className={className} />;
    case 'translator':
      return <Languages className={className} />;
    case 'tutor':
      return <BookOpen className={className} />;
    case 'general':
    default:
      return <Sparkles className={className} />;
  }
}
