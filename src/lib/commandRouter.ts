import type { AssistantMode, WorkspaceTab } from '../types/jarvis';

export type LocalCommandAction =
  | { type: 'stop_speaking'; spokenFeedback: string }
  | { type: 'navigate_tab'; tab: WorkspaceTab; spokenFeedback: string }
  | { type: 'new_chat'; spokenFeedback: string }
  | { type: 'set_theme'; dark: boolean; spokenFeedback: string }
  | { type: 'set_web_search'; enabled: boolean; spokenFeedback: string }
  | { type: 'set_voice_lang'; lang: 'auto' | 'en' | 'bn'; spokenFeedback: string }
  | { type: 'set_mode'; mode: AssistantMode; spokenFeedback: string };

const STRIP_PREFIX_RE =
  /^(?:hey\s+)?(?:jarvis|জারভিস)[,:\s]+|^(?:please|kindly|now|ekhon|দয়া\s*করে)\s+/i;
const STRIP_SUFFIX_VERB_RE = /\s+(?:khulo|koro|daw|খোলো|করো|দাও)$/i;

function normalizeCommandText(raw: string): string {
  let s = raw.trim().replace(/[.!?।]+$/g, '').trim();
  for (let i = 0; i < 2; i += 1) {
    s = s.replace(STRIP_PREFIX_RE, '').trim();
  }
  s = s.replace(STRIP_SUFFIX_VERB_RE, '').trim();
  return s.toLowerCase();
}

export function classifyLocalCommand(rawText: string): LocalCommandAction | null {
  const text = normalizeCommandText(rawText);
  if (!text || text.length > 52) return null;

  if (/^(stop|stop speaking|be quiet|quiet|silence|mute|chup|thamo|থামো|চুপ)$/i.test(text)) {
    return { type: 'stop_speaking', spokenFeedback: '' };
  }

  if (
    /^(new chat|start new chat|new conversation|clear chat|notun chat|নতুন চ্যাট)$/i.test(text)
  ) {
    return { type: 'new_chat', spokenFeedback: 'Starting a new conversation.' };
  }

  if (/^(?:open|go to|show|launch|khulo|খোলো)?\s*(?:the\s+)?(image studio|images|chobi studio|ছবি স্টুডিও)$/i.test(text)) {
    return { type: 'navigate_tab', tab: 'images', spokenFeedback: 'Opening Image Studio.' };
  }

  if (/^(?:open|go to|show|launch|khulo|খোলো)?\s*(?:the\s+)?(video studio|videos|ভিডিও স্টুডিও)$/i.test(text)) {
    return { type: 'navigate_tab', tab: 'videos', spokenFeedback: 'Opening Video Studio.' };
  }

  if (/^(?:open|go to|show|launch|khulo|খোলো)?\s*(?:my\s+)?(notes|reminders|notes and reminders|note|reminder|নোট|রিমাইন্ডার)$/i.test(text)) {
    return { type: 'navigate_tab', tab: 'notes', spokenFeedback: 'Opening Notes and Reminders.' };
  }

  if (/^(?:open|go to|show|launch|khulo|খোলো)?\s*(?:my\s+)?(memory|memory vault|memories|মেমোরি)$/i.test(text)) {
    return { type: 'navigate_tab', tab: 'memory', spokenFeedback: 'Opening Memory Vault.' };
  }

  if (/^(?:open|go to|show|launch|khulo|খোলো)?\s*(?:the\s+)?(downloads|download|download center|ডাউনলোড)$/i.test(text)) {
    return { type: 'navigate_tab', tab: 'downloads', spokenFeedback: 'Opening Download Center.' };
  }

  if (/^(?:open|go to|show|launch|khulo|খোলো)?\s*(?:the\s+)?(settings|preferences|সেটিংস)$/i.test(text)) {
    return { type: 'navigate_tab', tab: 'settings', spokenFeedback: 'Opening Settings.' };
  }

  if (/^(?:open|go to|show|launch|khulo|খোলো)?\s*(?:the\s+)?(about|about jarvis)$/i.test(text)) {
    return { type: 'navigate_tab', tab: 'about', spokenFeedback: 'Opening About page.' };
  }

  if (/^(?:open|go to|back to|show)?\s*(?:the\s+)?(chat|conversations|home)$/i.test(text)) {
    return { type: 'navigate_tab', tab: 'chat', spokenFeedback: 'Returning to chat.' };
  }

  if (/^(?:switch to|enable|turn on|set)?\s*(dark mode|dark theme)$/i.test(text)) {
    return { type: 'set_theme', dark: true, spokenFeedback: 'Dark mode enabled.' };
  }

  if (/^(?:switch to|enable|turn on|set)?\s*(light mode|light theme)$/i.test(text)) {
    return { type: 'set_theme', dark: false, spokenFeedback: 'Light mode enabled.' };
  }

  if (/^(enable|turn on|activate)\s+web\s+search$/i.test(text)) {
    return { type: 'set_web_search', enabled: true, spokenFeedback: 'Web search enabled.' };
  }

  if (/^(disable|turn off|deactivate)\s+web\s+search$/i.test(text)) {
    return { type: 'set_web_search', enabled: false, spokenFeedback: 'Web search disabled.' };
  }

  if (/^(switch to|use|speak)\s+(bangla|bengali|বাংলা)$/i.test(text)) {
    return { type: 'set_voice_lang', lang: 'bn', spokenFeedback: 'বাংলা ভয়েস মোড চালু হয়েছে।' };
  }

  if (/^(switch to|use|speak)\s+english$/i.test(text)) {
    return { type: 'set_voice_lang', lang: 'en', spokenFeedback: 'Switched voice to English.' };
  }

  if (/^(switch to|enable)?\s*coding\s+mode$/i.test(text)) {
    return { type: 'set_mode', mode: 'coding', spokenFeedback: 'Coding mode enabled.' };
  }

  if (/^(switch to|enable)?\s*research\s+mode$/i.test(text)) {
    return { type: 'set_mode', mode: 'research', spokenFeedback: 'Research mode enabled.' };
  }

  if (/^(switch to|enable)?\s*voice\s+mode$/i.test(text)) {
    return { type: 'set_mode', mode: 'voice', spokenFeedback: 'Voice mode active.' };
  }

  return null;
}
