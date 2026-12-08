import {
  Copy,
  Download,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { MessageModel } from '../types/telegram';
import {
  computeStaticModelByteLength,
  resolveEffectiveFields,
} from '../utils/telegramParser';

interface ModelSidebarProps {
  models: MessageModel[];
  activeModelId: string;
  onSelectModel: (id: string) => void;
  onDuplicateModel: (id: string) => void;
  onDeleteModel: (id: string) => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onResetSamples: () => void;
}

export function ModelSidebar({
  models,
  activeModelId,
  onSelectModel,
  onDuplicateModel,
  onDeleteModel,
  onExportJson,
  onImportJson,
  onResetSamples,
}: ModelSidebarProps) {
  const [query, setQuery] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredModels = models.filter(
    (m) =>
      m.name.toLowerCase().includes(normalizedQuery) ||
      m.code.toLowerCase().includes(normalizedQuery) ||
      m.category.toLowerCase().includes(normalizedQuery)
  );

  const commonHeaders = filteredModels.filter((m) => m.isCommonHeader);
  const regularModels = filteredModels.filter((m) => !m.isCommonHeader);

  const renderModelItem = (model: MessageModel) => {
    const isSelected = model.id === activeModelId;
    const effectiveFields = resolveEffectiveFields(model, models);
    const { fixedBytes, hasDynamicOccurs } =
      computeStaticModelByteLength(effectiveFields);
    const dataFieldCount = effectiveFields.filter(
      (f) => f.type !== 'GROUP_START' && f.type !== 'GROUP_END'
    ).length;

    return (
      <div
        key={model.id}
        className={`group relative rounded-md border transition-colors duration-150 ${
          isSelected
            ? 'bg-[#1E293B] border-[#38BDF8]/60'
            : 'bg-transparent border-transparent hover:bg-[#162032] hover:border-[#293548]'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectModel(model.id)}
          className="w-full text-left px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-[#38BDF8] rounded-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-sm font-medium truncate ${
                isSelected ? 'text-white' : 'text-[#CBD5E1]'
              }`}
            >
              {model.name}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-[#94A3B8] font-mono tabular-nums truncate">
            <span>{model.category}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{model.code}</span>
            <span aria-hidden="true">·</span>
            <span>
              {fixedBytes}B{hasDynamicOccurs ? '+' : ''}
            </span>
            <span aria-hidden="true">·</span>
            <span>{dataFieldCount}필드</span>
          </div>
        </button>

        <div className="hidden group-hover:flex items-center gap-1 absolute right-2 top-2 bg-[#162032] border border-[#293548] rounded px-1 py-0.5">
          <button
            type="button"
            title="모델 복제"
            aria-label={`${model.name} 복제`}
            onClick={(e) => {
              e.stopPropagation();
              onDuplicateModel(model.id);
            }}
            className="p-1 text-[#94A3B8] hover:text-[#38BDF8] transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          {models.length > 1 && (
            <button
              type="button"
              title="모델 삭제"
              aria-label={`${model.name} 삭제`}
              onClick={(e) => {
                e.stopPropagation();
                onDeleteModel(model.id);
              }}
              className="p-1 text-[#94A3B8] hover:text-[#F87171] transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <aside className="w-[268px] border-r border-[#293548] bg-[#0F172A] flex flex-col shrink-0">
      <div className="p-3 border-b border-[#293548]">
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="모델명, 거래코드 검색..."
            className="w-full bg-[#162032] border border-[#293548] rounded-md pl-8 pr-3 py-1.5 text-xs text-[#E2E8F0] placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-5">
        <div>
          <div className="px-2 mb-1.5 flex items-center justify-between text-xs font-semibold text-[#94A3B8]">
            <span>업무 전문 모델</span>
            <span className="font-mono tabular-nums text-[#64748B]">
              {regularModels.length}
            </span>
          </div>
          {regularModels.length === 0 ? (
            <p className="px-2 py-3 text-xs text-[#64748B]">
              일치하는 전문 모델이 없습니다.
            </p>
          ) : (
            <div className="space-y-1">
              {regularModels.map(renderModelItem)}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-[#293548]/80">
          <div className="px-2 mb-1.5 flex items-center justify-between text-xs font-semibold text-[#94A3B8]">
            <span>공통부 헤더 템플릿</span>
            <span className="font-mono tabular-nums text-[#64748B]">
              {commonHeaders.length}
            </span>
          </div>
          {commonHeaders.length === 0 ? (
            <p className="px-2 py-2 text-xs text-[#64748B]">
              등록된 공통 헤더가 없습니다.
            </p>
          ) : (
            <div className="space-y-1">
              {commonHeaders.map(renderModelItem)}
            </div>
          )}
        </div>
      </div>

      <div className="p-3 border-t border-[#293548] space-y-2 bg-[#0B1120]/50">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-[#CBD5E1] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>JSON 백업</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-[#CBD5E1] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded-md transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>JSON 복원</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportJson(file);
                e.target.value = '';
              }
            }}
          />
        </div>

        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs text-[#94A3B8] hover:text-[#E2E8F0] transition-colors"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>기본 샘플 모델 초기화</span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => {
                onResetSamples();
                setConfirmReset(false);
              }}
              className="flex-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded"
            >
              초기화 확인
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="flex-1 px-2.5 py-1.5 text-xs text-[#CBD5E1] bg-[#162032] border border-[#293548] rounded hover:bg-[#1E293B]"
            >
              취소
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
