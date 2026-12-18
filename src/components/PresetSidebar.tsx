import { Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useRef } from 'react';
import type { TransmissionPreset } from '../types/sender.ts';

interface PresetSidebarProps {
  presets: TransmissionPreset[];
  selectedId: string;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onExportAll: () => void;
  onImportPresets: (incoming: TransmissionPreset[]) => void;
  onResetDefaults: () => void;
}

export function PresetSidebar({
  presets,
  selectedId,
  onSelect,
  onDelete,
  onExportAll,
  onImportPresets,
  onResetDefaults,
}: PresetSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const valid = list.filter(
        (item): item is TransmissionPreset =>
          item &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.payloadTemplate === 'string'
      );
      if (valid.length > 0) {
        onImportPresets(valid);
      }
    } catch {
      // ignore invalid JSON file
    } finally {
      e.target.value = '';
    }
  };

  return (
    <aside className="w-68 shrink-0 border-r border-[#293548] bg-[#0F172A] flex flex-col min-h-0">
      <div className="px-4 py-3 border-b border-[#293548] flex items-center justify-between">
        <span className="text-xs font-semibold text-[#94A3B8]">
          전송 프리셋 ({presets.length})
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="프리셋 JSON 가져오기"
            className="p-1 rounded text-[#94A3B8] hover:text-white hover:bg-[#162032] transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onExportAll}
            title="전체 프리셋 JSON 내보내기"
            className="p-1 rounded text-[#94A3B8] hover:text-white hover:bg-[#162032] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onResetDefaults}
            title="기본 프리셋 복원"
            className="p-1 rounded text-[#94A3B8] hover:text-white hover:bg-[#162032] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {presets.map((preset) => {
          const isSelected = preset.id === selectedId;
          const targetLabel =
            preset.protocol === 'TCP'
              ? `${preset.tcpHost}:${preset.tcpPort}`
              : preset.httpUrl.replace(/^https?:\/\//, '');

          return (
            <div
              key={preset.id}
              onClick={() => onSelect(preset.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(preset.id);
                }
              }}
              className={`group rounded-md px-3 py-2.5 cursor-pointer border transition-colors ${
                isSelected
                  ? 'bg-[#162032] border-[#38BDF8]/60'
                  : 'bg-transparent border-transparent hover:bg-[#162032]/60 hover:border-[#293548]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`text-xs font-medium leading-snug line-clamp-2 ${
                    isSelected ? 'text-white' : 'text-[#CBD5E1]'
                  }`}
                >
                  {preset.name}
                </div>
                {presets.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(preset.id);
                    }}
                    title="프리셋 삭제"
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-[#64748B] hover:text-[#F87171] transition-opacity shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#94A3B8]">
                <span className="text-[#38BDF8] font-semibold">
                  {preset.protocol}
                </span>
                <span className="text-[#475569]">·</span>
                <span
                  className={
                    preset.syncMode === 'ASYNC'
                      ? 'text-[#FBBF24]'
                      : 'text-[#4ADE80]'
                  }
                >
                  {preset.syncMode === 'ASYNC' ? '비동기' : '동기'}
                </span>
                <span className="text-[#475569]">·</span>
                <span>{preset.encoding.toUpperCase()}</span>
              </div>

              <div className="mt-1 text-[11px] font-mono text-[#64748B] truncate">
                {targetLabel}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
