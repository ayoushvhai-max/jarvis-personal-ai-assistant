import type { PerformanceSetting, ResolvedPerformanceMode } from '../types/jarvis';

const PERF_STORAGE_KEY = 'jarvis_perf_mode';
const FAST_MODEL_STORAGE_KEY = 'jarvis_fast_model';
const FAST_MODEL_MIGRATED_KEY = 'jarvis_fast_model_v3';
const DEEP_MODEL_STORAGE_KEY = 'jarvis_deep_model';

export function detectHardwareCapabilities(): {
  recommendedMode: ResolvedPerformanceMode;
  cores: number;
  memoryGb: number | null;
  reducedMotion: boolean;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { recommendedMode: 'balanced', cores: 4, memoryGb: null, reducedMotion: false };
  }

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const cores = navigator.hardwareConcurrency || 4;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const memoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;

  if (reducedMotion || cores <= 2 || (memoryGb !== null && memoryGb <= 2)) {
    return { recommendedMode: 'low', cores, memoryGb, reducedMotion };
  }

  if (cores >= 6 && (memoryGb === null || memoryGb >= 6)) {
    return { recommendedMode: 'high', cores, memoryGb, reducedMotion };
  }

  return { recommendedMode: 'balanced', cores, memoryGb, reducedMotion };
}

export function resolvePerformanceMode(setting: PerformanceSetting): ResolvedPerformanceMode {
  if (setting === 'low' || setting === 'balanced' || setting === 'high') {
    return setting;
  }
  return detectHardwareCapabilities().recommendedMode;
}

export function loadPerformanceSetting(): PerformanceSetting {
  try {
    const raw = localStorage.getItem(PERF_STORAGE_KEY);
    if (raw === 'auto' || raw === 'low' || raw === 'balanced' || raw === 'high') {
      return raw;
    }
  } catch {
    // Ignore storage error
  }
  return 'auto';
}

export function savePerformanceSetting(mode: PerformanceSetting): void {
  try {
    localStorage.setItem(PERF_STORAGE_KEY, mode);
  } catch {
    // Ignore storage error
  }
}

export function loadModelPreferences(): { fastModel: string; deepModel: string } {
  try {
    if (!localStorage.getItem(FAST_MODEL_MIGRATED_KEY)) {
      localStorage.setItem(FAST_MODEL_MIGRATED_KEY, '1');
      const storedFast = localStorage.getItem(FAST_MODEL_STORAGE_KEY);
      if (storedFast && !storedFast.startsWith('gemini-2')) {
        localStorage.setItem(FAST_MODEL_STORAGE_KEY, 'gemini-2.5-flash');
      }
      const storedDeep = localStorage.getItem(DEEP_MODEL_STORAGE_KEY);
      if (storedDeep && !storedDeep.startsWith('gemini-2')) {
        localStorage.setItem(DEEP_MODEL_STORAGE_KEY, 'gemini-2.5-pro');
      }
    }
    return {
      fastModel: localStorage.getItem(FAST_MODEL_STORAGE_KEY) || 'gemini-2.5-flash',
      deepModel: localStorage.getItem(DEEP_MODEL_STORAGE_KEY) || 'gemini-2.5-pro',
    };
  } catch {
    return { fastModel: 'gemini-2.5-flash', deepModel: 'gemini-2.5-pro' };
  }
}

export function saveModelPreferences(fastModel: string, deepModel: string): void {
  try {
    localStorage.setItem(FAST_MODEL_MIGRATED_KEY, '1');
    localStorage.setItem(FAST_MODEL_STORAGE_KEY, fastModel);
    localStorage.setItem(DEEP_MODEL_STORAGE_KEY, deepModel);
  } catch {
    // Ignore storage error
  }
}
