export interface WakeWordMatch {
  matched: boolean;
  /** True when the utterance starts or focuses on invoking the assistant */
  wakePhrase: string;
  /** Any command/question spoken right after the wake word in the same utterance */
  trailingCommand: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Matches Siri-style wake words anywhere near the start or body of live speech:
 * - "Hey JARVIS", "Hi JARVIS", "Hello JARVIS", "JARVIS"
 * - Personalized assistantName (if customized by the owner)
 * - Common Bangla/Banglish recognition forms ("হেই জারভিস", "হ্যালো জারভিস", "জারভিস")
 */
export function matchWakeWord(rawTranscript: string, assistantName = 'JARVIS'): WakeWordMatch {
  const cleaned = rawTranscript.trim();
  if (!cleaned) {
    return { matched: false, wakePhrase: '', trailingCommand: '' };
  }

  const customName = assistantName.trim() || 'JARVIS';
  const nameAlternation =
    customName.toLowerCase() === 'jarvis'
      ? '(?:jarvis|jarves|জারভিস)'
      : `(?:${escapeRegExp(customName)}|jarvis|jarves|জারভিস)`;

  // Match optional greeting ("hey" / "hi" / "hello" / "ok" / Bangla) + assistant name
  const wakePattern = new RegExp(
    `(?:^|[\\s,.;!?])((?:(?:hey|hi|hello|ok|okay|হেই|হাই|হ্যালো)\\s+)?${nameAlternation})(?=[\\s,.;!?]|$)`,
    'i',
  );

  const match = wakePattern.exec(cleaned);
  if (!match) {
    return { matched: false, wakePhrase: '', trailingCommand: '' };
  }

  const wakeStart = match.index + (match[0].length - match[1].length);
  const wakeEnd = wakeStart + match[1].length;
  const trailing = cleaned
    .slice(wakeEnd)
    .replace(/^[\s,.:;!?-]+/, '')
    .trim();

  return {
    matched: true,
    wakePhrase: match[1].trim(),
    trailingCommand: trailing,
  };
}
