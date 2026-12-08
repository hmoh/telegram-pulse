import { SAMPLE_MODELS } from '../data/sampleModels';
import type { EncodingType, MessageModel } from '../types/telegram';

const MODELS_STORAGE_KEY = 'telegram_lens_models_v1';
const ACTIVE_MODEL_KEY = 'telegram_lens_active_model_v1';
const PAYLOADS_STORAGE_KEY = 'telegram_lens_payloads_v1';
const ENCODING_PREF_KEY = 'telegram_lens_encoding_v1';

export function loadModels(): MessageModel[] {
  try {
    const raw = localStorage.getItem(MODELS_STORAGE_KEY);
    if (!raw) {
      saveModels(SAMPLE_MODELS);
      return SAMPLE_MODELS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback to sample models on corrupted storage
  }
  return SAMPLE_MODELS;
}

export function saveModels(models: MessageModel[]): void {
  try {
    localStorage.setItem(MODELS_STORAGE_KEY, JSON.stringify(models));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadActiveModelId(models: MessageModel[]): string {
  try {
    const saved = localStorage.getItem(ACTIVE_MODEL_KEY);
    if (saved && models.some((m) => m.id === saved)) {
      return saved;
    }
  } catch {
    // ignore
  }
  const preferred = models.find((m) => !m.isCommonHeader) ?? models[0];
  return preferred ? preferred.id : '';
}

export function saveActiveModelId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_MODEL_KEY, id);
  } catch {
    // ignore
  }
}

export function loadSavedPayloads(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PAYLOADS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  const initial: Record<string, string> = {};
  for (const m of SAMPLE_MODELS) {
    if (m.samplePayload) initial[m.id] = m.samplePayload;
  }
  return initial;
}

export function savePayloads(payloads: Record<string, string>): void {
  try {
    localStorage.setItem(PAYLOADS_STORAGE_KEY, JSON.stringify(payloads));
  } catch {
    // ignore
  }
}

export function loadEncodingPreference(fallback: EncodingType): EncodingType {
  try {
    const val = localStorage.getItem(ENCODING_PREF_KEY);
    if (val === 'euc-kr' || val === 'utf-8') return val;
  } catch {
    // ignore
  }
  return fallback;
}

export function saveEncodingPreference(encoding: EncodingType): void {
  try {
    localStorage.setItem(ENCODING_PREF_KEY, encoding);
  } catch {
    // ignore
  }
}

export function resetToSampleModels(): MessageModel[] {
  saveModels(SAMPLE_MODELS);
  return SAMPLE_MODELS;
}
