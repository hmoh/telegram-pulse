import { SAMPLE_MODELS } from '../data/sampleModels.ts';
import { SAMPLE_PRESETS } from '../data/samplePresets.ts';
import type {
  TransmissionLogEntry,
  TransmissionPreset,
} from '../types/sender.ts';
import type { MessageModel } from '../types/telegram.ts';

const PRESETS_KEY = 'telegram_pulse_presets_v1';
const HISTORY_KEY = 'telegram_pulse_history_v1';
const MODELS_KEY = 'telegram_pulse_models_v1';

export function loadStoredPresets(): TransmissionPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    if (!raw) return structuredClone(SAMPLE_PRESETS);
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as TransmissionPreset[];
    }
  } catch {
    // ignore corrupted storage
  }
  return structuredClone(SAMPLE_PRESETS);
}

export function saveStoredPresets(presets: TransmissionPreset[]): void {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // ignore quota error
  }
}

export function loadStoredHistory(): TransmissionLogEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as TransmissionLogEntry[];
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveStoredHistory(entries: TransmissionLogEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 120)));
  } catch {
    // ignore
  }
}

export function loadStoredModels(): MessageModel[] {
  try {
    const raw = localStorage.getItem(MODELS_KEY);
    if (!raw) return structuredClone(SAMPLE_MODELS);
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as MessageModel[];
    }
  } catch {
    // ignore
  }
  return structuredClone(SAMPLE_MODELS);
}

export function saveStoredModels(models: MessageModel[]): void {
  try {
    localStorage.setItem(MODELS_KEY, JSON.stringify(models));
  } catch {
    // ignore
  }
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
