import { SAMPLE_MODELS } from '../data/sampleModels.ts';
import { SAMPLE_PRESETS } from '../data/samplePresets.ts';
import type {
  TransmissionLogEntry,
  TransmissionPreset,
} from '../types/sender.ts';
import type { MessageModel } from '../types/telegram.ts';

const PRESETS_KEY = 'telegram_pulse_presets_v1';
const ACTIVE_PRESET_KEY = 'telegram_pulse_active_preset_v1';
const LOGS_KEY = 'telegram_pulse_logs_v1';
const RESPONSE_MODELS_KEY = 'telegram_pulse_response_models_v1';

export function loadPresets(): TransmissionPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    if (!raw) {
      savePresets(SAMPLE_PRESETS);
      return SAMPLE_PRESETS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore
  }
  return SAMPLE_PRESETS;
}

export function savePresets(presets: TransmissionPreset[]): void {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // ignore
  }
}

export function loadActivePresetId(presets: TransmissionPreset[]): string {
  try {
    const saved = localStorage.getItem(ACTIVE_PRESET_KEY);
    if (saved && presets.some((p) => p.id === saved)) return saved;
  } catch {
    // ignore
  }
  return presets[0]?.id ?? '';
}

export function saveActivePresetId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_PRESET_KEY, id);
  } catch {
    // ignore
  }
}

export function loadLogs(): TransmissionLogEntry[] {
  try {
    const raw = localStorage.getItem(LOGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.slice(0, 100);
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveLogs(logs: TransmissionLogEntry[]): void {
  try {
    localStorage.setItem(LOGS_KEY, JSON.stringify(logs.slice(0, 100)));
  } catch {
    // ignore
  }
}

export function loadResponseModels(): MessageModel[] {
  try {
    const raw = localStorage.getItem(RESPONSE_MODELS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  saveResponseModels(SAMPLE_MODELS);
  return SAMPLE_MODELS;
}

export function saveResponseModels(models: MessageModel[]): void {
  try {
    localStorage.setItem(RESPONSE_MODELS_KEY, JSON.stringify(models));
  } catch {
    // ignore
  }
}

export function resetPresetsToDefault(): TransmissionPreset[] {
  savePresets(SAMPLE_PRESETS);
  return SAMPLE_PRESETS;
}
