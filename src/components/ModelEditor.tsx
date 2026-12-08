import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  FileSpreadsheet,
  FolderPlus,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  EncodingType,
  FieldDataType,
  FieldDefinition,
  MessageModel,
  OccursMode,
  SectionType,
} from '../types/telegram';
import {
  computeStaticModelByteLength,
  resolveEffectiveFields,
} from '../utils/telegramParser';

interface ModelEditorProps {
  model: MessageModel;
  allModels: MessageModel[];
  onSaveModel: (updated: MessageModel, goAnalyze?: boolean) => void;
  onGoToExcel: () => void;
}

export function ModelEditor({
  model,
  allModels,
  onSaveModel,
  onGoToExcel,
}: ModelEditorProps) {
  const [draft, setDraft] = useState<MessageModel>(model);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(model);
    setSavedNotice(false);
  }, [model]);

  const commonHeaders = useMemo(
    () => allModels.filter((m) => m.isCommonHeader && m.id !== draft.id),
    [allModels, draft.id]
  );

  const effectiveFields = useMemo(
    () => resolveEffectiveFields(draft, allModels),
    [draft, allModels]
  );

  const staticStats = useMemo(
    () => computeStaticModelByteLength(effectiveFields),
    [effectiveFields]
  );

  // Compute group nesting depth per row and structural validation warnings
  const { depths, warnings } = useMemo(() => {
    const rowDepths: number[] = [];
    const warns: string[] = [];
    let currentDepth = 0;
    const seenFieldIds = new Set<string>();

    // Collect fields from linked common header as available reference targets
    if (draft.linkedHeaderId) {
      const hdr = allModels.find((m) => m.id === draft.linkedHeaderId);
      hdr?.fields.forEach((f) => {
        if (f.fieldId) seenFieldIds.add(f.fieldId);
      });
    }

    draft.fields.forEach((f, idx) => {
      if (f.type === 'GROUP_END') {
        currentDepth = Math.max(0, currentDepth - 1);
      }
      rowDepths.push(currentDepth);

      if (f.type === 'GROUP_START') {
        if (f.occursMode === 'REF_FIELD') {
          const ref = (f.occursValue || '').trim();
          if (!ref) {
            warns.push(`${idx + 1}행 반복부 참조 필드ID가 비어 있습니다.`);
          } else if (!seenFieldIds.has(ref)) {
            warns.push(
              `${idx + 1}행 반복부가 참조하는 필드 '${ref}'가 상단에 정의되어 있지 않습니다.`
            );
          }
        }
        currentDepth++;
      } else if (f.type !== 'GROUP_END') {
        if (!f.fieldId.trim()) {
          warns.push(`${idx + 1}행의 필드ID가 비어 있습니다.`);
        }
        if (f.length <= 0) {
          warns.push(`${idx + 1}행(${f.fieldId || '미지정'}) 길이가 0 이하입니다.`);
        }
        if (f.fieldId.trim()) seenFieldIds.add(f.fieldId.trim());
      }
    });

    if (currentDepth !== 0) {
      warns.push('GROUP_START와 GROUP_END의 짝이 맞지 않습니다.');
    }

    return { depths: rowDepths, warnings: warns };
  }, [draft.fields, draft.linkedHeaderId, allModels]);

  const updateField = (idx: number, patch: Partial<FieldDefinition>) => {
    setDraft((prev) => {
      const next = [...prev.fields];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, fields: next };
    });
  };

  const makeEmptyField = (section: SectionType = 'BODY'): FieldDefinition => ({
    id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    section: draft.isCommonHeader ? 'HEADER' : section,
    fieldId: `NEW_FLD_${draft.fields.length + 1}`,
    label: '신규필드',
    type: 'CHAR',
    length: 10,
    occursMode: 'NONE',
    description: '',
  });

  const handleAddField = (atIndex?: number) => {
    setDraft((prev) => {
      const next = [...prev.fields];
      const baseSection =
        atIndex !== undefined && prev.fields[atIndex]
          ? prev.fields[atIndex].section
          : prev.isCommonHeader
            ? 'HEADER'
            : 'BODY';
      const newField = makeEmptyField(baseSection);
      if (atIndex === undefined) next.push(newField);
      else next.splice(atIndex + 1, 0, newField);
      return { ...prev, fields: next };
    });
  };

  const handleAddOccursGroup = () => {
    const ts = Date.now();
    const grpName = `LIST_GRP_${draft.fields.length + 1}`;
    const startField: FieldDefinition = {
      id: `fld_${ts}_gs`,
      section: 'BODY',
      fieldId: grpName,
      label: '반복부 시작',
      type: 'GROUP_START',
      length: 0,
      occursMode: 'FIXED',
      occursValue: '2',
      description: '반복 횟수 또는 참조 필드명 지정',
    };
    const innerField: FieldDefinition = {
      id: `fld_${ts}_item`,
      section: 'BODY',
      fieldId: 'ITEM_VAL',
      label: '반복항목',
      type: 'CHAR',
      length: 10,
      occursMode: 'NONE',
      description: '',
    };
    const endField: FieldDefinition = {
      id: `fld_${ts}_ge`,
      section: 'BODY',
      fieldId: `${grpName}_END`,
      label: '반복부 종료',
      type: 'GROUP_END',
      length: 0,
      occursMode: 'NONE',
      description: '',
    };
    setDraft((prev) => ({
      ...prev,
      fields: [...prev.fields, startField, innerField, endField],
    }));
  };

  const handleMoveRow = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.fields.length) return;
    setDraft((prev) => {
      const next = [...prev.fields];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { ...prev, fields: next };
    });
  };

  const handleDeleteRow = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      fields: prev.fields.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = (goAnalyze = false) => {
    const updated: MessageModel = {
      ...draft,
      updatedAt: new Date().toISOString(),
    };
    onSaveModel(updated, goAnalyze);
    if (!goAnalyze) {
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#0B1120]">
      {/* Editor Header */}
      <div className="px-6 py-4 border-b border-[#293548] bg-[#0F172A]/60 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-lg font-semibold text-white">
            전문 구조 모델 편집
          </h1>
          <p className="mt-0.5 text-xs text-[#94A3B8] font-mono tabular-nums">
            {draft.name} · 정의 길이 {staticStats.fixedBytes}B
            {staticStats.hasDynamicOccurs ? ' + 반복부' : ''} · 총{' '}
            {draft.fields.length}행
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onGoToExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#CBD5E1] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded-md transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>엑셀 붙여넣기</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#CBD5E1] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded-md transition-colors whitespace-nowrap"
          >
            {savedNotice ? (
              <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{savedNotice ? '저장 완료' : '저장'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md transition-colors whitespace-nowrap"
          >
            <span>저장 후 전문 분석하기</span>
          </button>
        </div>
      </div>

      {/* Model Metadata Form */}
      <div className="px-6 py-4 border-b border-[#293548] bg-[#0F172A]/30 grid grid-cols-1 md:grid-cols-6 gap-3 shrink-0">
        <div className="md:col-span-2">
          <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
            모델명
          </label>
          <input
            type="text"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
            거래코드
          </label>
          <input
            type="text"
            value={draft.code}
            onChange={(e) => setDraft({ ...draft, code: e.target.value })}
            className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-[#38BDF8]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
            분류 / 역할
          </label>
          <select
            value={draft.isCommonHeader ? 'COMMON' : draft.category}
            onChange={(e) => {
              const val = e.target.value as 'MCA' | 'FEP' | 'COMMON';
              setDraft({
                ...draft,
                category: val,
                isCommonHeader: val === 'COMMON',
                linkedHeaderId:
                  val === 'COMMON' ? undefined : draft.linkedHeaderId,
              });
            }}
            className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
          >
            <option value="MCA">MCA (채널계)</option>
            <option value="FEP">FEP (대외계)</option>
            <option value="COMMON">공통부 헤더 템플릿</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
            연계 공통헤더
          </label>
          <select
            disabled={draft.isCommonHeader}
            value={draft.linkedHeaderId || ''}
            onChange={(e) =>
              setDraft({
                ...draft,
                linkedHeaderId: e.target.value || undefined,
              })
            }
            className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs text-white disabled:opacity-50 focus:outline-none focus:border-[#38BDF8]"
          >
            <option value="">사용 안 함</option>
            {commonHeaders.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
            기본 인코딩
          </label>
          <select
            value={draft.defaultEncoding}
            onChange={(e) =>
              setDraft({
                ...draft,
                defaultEncoding: e.target.value as EncodingType,
              })
            }
            className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
          >
            <option value="euc-kr">EUC-KR (2B)</option>
            <option value="utf-8">UTF-8</option>
          </select>
        </div>
      </div>

      {/* Field Action Toolbar & Warnings */}
      <div className="px-6 py-2.5 border-b border-[#293548] bg-[#0B1120] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleAddField()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>필드 추가</span>
          </button>
          <button
            type="button"
            onClick={handleAddOccursGroup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>반복부(OCCURS) 블록 추가</span>
          </button>
        </div>

        {warnings.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs text-[#FBBF24]">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{warnings[0]}</span>
          </div>
        )}
      </div>

      {/* Inline Editable Fields Grid */}
      <div className="flex-1 overflow-auto">
        {draft.fields.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center">
            <p className="text-sm font-medium text-[#CBD5E1]">
              정의된 필드가 없습니다
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              상단의 '필드 추가'를 누르거나 엑셀 전문 정의서에서 복사해 한 번에
              가져오세요.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAddField()}
                className="px-4 py-2 text-xs font-semibold text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md"
              >
                첫 번째 필드 추가
              </button>
              <button
                type="button"
                onClick={onGoToExcel}
                className="px-4 py-2 text-xs font-medium text-[#CBD5E1] bg-[#162032] border border-[#293548] rounded-md hover:bg-[#1E293B]"
              >
                엑셀 붙여넣기
              </button>
            </div>
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[#0F172A] border-b border-[#293548] text-[11px] font-semibold text-[#94A3B8]">
              <tr>
                <th className="py-2.5 px-3 text-right w-10">#</th>
                <th className="py-2.5 px-2 w-24">영역</th>
                <th className="py-2.5 px-2 w-44">필드 ID</th>
                <th className="py-2.5 px-2 w-40">한글 필드명</th>
                <th className="py-2.5 px-2 w-32">타입</th>
                <th className="py-2.5 px-2 w-20 text-right">길이(B)</th>
                <th className="py-2.5 px-2 w-16 text-right">소수점</th>
                <th className="py-2.5 px-2 w-32">반복(OCCURS)</th>
                <th className="py-2.5 px-2 w-32">반복값/참조ID</th>
                <th className="py-2.5 px-2 min-w-[160px]">설명</th>
                <th className="py-2.5 px-3 w-28 text-right">작업</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-xs">
              {draft.fields.map((field, idx) => {
                const depth = depths[idx] ?? 0;
                const isGroup =
                  field.type === 'GROUP_START' || field.type === 'GROUP_END';

                return (
                  <tr
                    key={field.id}
                    className={`h-10 ${
                      field.type === 'GROUP_START' || field.type === 'GROUP_END'
                        ? 'bg-[#162032]/80'
                        : 'hover:bg-[#162032]/50'
                    }`}
                  >
                    <td className="px-3 text-right font-mono tabular-nums text-[#64748B]">
                      {idx + 1}
                    </td>

                    <td className="px-2">
                      <select
                        value={field.section}
                        onChange={(e) =>
                          updateField(idx, {
                            section: e.target.value as SectionType,
                          })
                        }
                        className="w-full bg-[#0F172A] border border-[#293548] rounded px-1.5 py-1 text-xs text-[#E2E8F0] focus:outline-none focus:border-[#38BDF8]"
                      >
                        <option value="HEADER">공통부</option>
                        <option value="BODY">개별부</option>
                      </select>
                    </td>

                    <td className="px-2">
                      <div
                        style={{ paddingLeft: `${depth * 12}px` }}
                        className="flex items-center gap-1"
                      >
                        {depth > 0 && (
                          <span className="text-[#475569] font-mono">└</span>
                        )}
                        <input
                          type="text"
                          value={field.fieldId}
                          onChange={(e) =>
                            updateField(idx, { fieldId: e.target.value })
                          }
                          className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-xs font-mono text-white focus:outline-none focus:border-[#38BDF8]"
                        />
                      </div>
                    </td>

                    <td className="px-2">
                      <input
                        type="text"
                        value={field.label}
                        onChange={(e) =>
                          updateField(idx, { label: e.target.value })
                        }
                        className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-xs text-[#E2E8F0] focus:outline-none focus:border-[#38BDF8]"
                      />
                    </td>

                    <td className="px-2">
                      <select
                        value={field.type}
                        onChange={(e) => {
                          const nextType = e.target.value as FieldDataType;
                          updateField(idx, {
                            type: nextType,
                            length:
                              nextType === 'GROUP_START' ||
                              nextType === 'GROUP_END'
                                ? 0
                                : field.length || 10,
                            occursMode:
                              nextType === 'GROUP_START' &&
                              field.occursMode === 'NONE'
                                ? 'FIXED'
                                : nextType !== 'GROUP_START'
                                  ? 'NONE'
                                  : field.occursMode,
                          });
                        }}
                        className="w-full bg-[#0F172A] border border-[#293548] rounded px-1.5 py-1 text-xs font-mono text-[#E2E8F0] focus:outline-none focus:border-[#38BDF8]"
                      >
                        <option value="CHAR">CHAR (문자)</option>
                        <option value="NUM">NUM (숫자)</option>
                        <option value="GROUP_START">GROUP_START</option>
                        <option value="GROUP_END">GROUP_END</option>
                      </select>
                    </td>

                    <td className="px-2">
                      <input
                        type="number"
                        min={0}
                        disabled={isGroup}
                        value={field.length}
                        onChange={(e) =>
                          updateField(idx, {
                            length: Math.max(0, parseInt(e.target.value, 10) || 0),
                          })
                        }
                        className="w-full text-right bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-xs font-mono tabular-nums text-white disabled:opacity-40 focus:outline-none focus:border-[#38BDF8]"
                      />
                    </td>

                    <td className="px-2">
                      <input
                        type="number"
                        min={0}
                        max={10}
                        disabled={field.type !== 'NUM'}
                        value={field.decimal ?? 0}
                        onChange={(e) =>
                          updateField(idx, {
                            decimal: Math.max(
                              0,
                              parseInt(e.target.value, 10) || 0
                            ),
                          })
                        }
                        className="w-full text-right bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-xs font-mono tabular-nums text-[#E2E8F0] disabled:opacity-30 focus:outline-none focus:border-[#38BDF8]"
                      />
                    </td>

                    <td className="px-2">
                      {field.type === 'GROUP_START' ? (
                        <select
                          value={field.occursMode}
                          onChange={(e) =>
                            updateField(idx, {
                              occursMode: e.target.value as OccursMode,
                            })
                          }
                          className="w-full bg-[#0F172A] border border-[#293548] rounded px-1.5 py-1 text-xs text-[#38BDF8] focus:outline-none focus:border-[#38BDF8]"
                        >
                          <option value="FIXED">고정 횟수</option>
                          <option value="REF_FIELD">필드 참조</option>
                        </select>
                      ) : (
                        <span className="text-[#475569] px-1">-</span>
                      )}
                    </td>

                    <td className="px-2">
                      {field.type === 'GROUP_START' ? (
                        <input
                          type="text"
                          value={field.occursValue || ''}
                          onChange={(e) =>
                            updateField(idx, { occursValue: e.target.value })
                          }
                          placeholder={
                            field.occursMode === 'REF_FIELD'
                              ? '예: INQ_CNT'
                              : '예: 3'
                          }
                          className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-xs font-mono text-[#38BDF8] placeholder:text-[#475569] focus:outline-none focus:border-[#38BDF8]"
                        />
                      ) : (
                        <span className="text-[#475569] px-1">-</span>
                      )}
                    </td>

                    <td className="px-2">
                      <input
                        type="text"
                        value={field.description || ''}
                        onChange={(e) =>
                          updateField(idx, { description: e.target.value })
                        }
                        placeholder="비고"
                        className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-xs text-[#94A3B8] placeholder:text-[#475569] focus:outline-none focus:border-[#38BDF8]"
                      />
                    </td>

                    <td className="px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-0.5">
                        <button
                          type="button"
                          title="위로 이동"
                          onClick={() => handleMoveRow(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 text-[#94A3B8] hover:text-white disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="아래로 이동"
                          onClick={() => handleMoveRow(idx, 1)}
                          disabled={idx === draft.fields.length - 1}
                          className="p-1 text-[#94A3B8] hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="아래에 행 삽입"
                          onClick={() => handleAddField(idx)}
                          className="p-1 text-[#94A3B8] hover:text-[#38BDF8]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="행 삭제"
                          onClick={() => handleDeleteRow(idx)}
                          className="p-1 text-[#94A3B8] hover:text-[#F87171]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
