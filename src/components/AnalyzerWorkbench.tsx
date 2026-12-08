import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Eraser,
  FileSpreadsheet,
  Pencil,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  EncodingType,
  MessageModel,
  ParsedFieldResult,
} from '../types/telegram';
import {
  computeStaticModelByteLength,
  parseFlatTelegram,
  resolveEffectiveFields,
} from '../utils/telegramParser';

interface AnalyzerWorkbenchProps {
  model: MessageModel;
  allModels: MessageModel[];
  rawInput: string;
  encoding: EncodingType;
  onChangeRawInput: (val: string) => void;
  onChangeEncoding: (enc: EncodingType) => void;
  onGoToEdit: () => void;
  onGoToExcel: () => void;
}

type GridFilter = 'ALL' | 'HEADER' | 'BODY' | 'ERRORS';

export function AnalyzerWorkbench({
  model,
  allModels,
  rawInput,
  encoding,
  onChangeRawInput,
  onChangeEncoding,
  onGoToEdit,
  onGoToExcel,
}: AnalyzerWorkbenchProps) {
  const [stripNewlines, setStripNewlines] = useState(true);
  const [showSpaces, setShowSpaces] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [gridFilter, setGridFilter] = useState<GridFilter>('ALL');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [hoveredUid, setHoveredUid] = useState<string | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);

  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  const effectiveFields = useMemo(
    () => resolveEffectiveFields(model, allModels),
    [model, allModels]
  );

  const staticStats = useMemo(
    () => computeStaticModelByteLength(effectiveFields),
    [effectiveFields]
  );

  const linkedHeaderModel = useMemo(
    () =>
      model.linkedHeaderId
        ? allModels.find((m) => m.id === model.linkedHeaderId)
        : undefined,
    [model.linkedHeaderId, allModels]
  );

  const summary = useMemo(
    () =>
      parseFlatTelegram(rawInput, model, allModels, encoding, {
        stripNewlines,
      }),
    [rawInput, model, allModels, encoding, stripNewlines]
  );

  useEffect(() => {
    setSelectedUid(null);
    setHoveredUid(null);
  }, [model.id]);

  const activeUid = hoveredUid ?? selectedUid;

  const selectedResult: ParsedFieldResult | undefined = useMemo(
    () => summary.results.find((r) => r.uid === (selectedUid ?? activeUid)),
    [summary.results, selectedUid, activeUid]
  );

  const statusMap = useMemo(() => {
    const map = new Map<string, ParsedFieldResult['status']>();
    for (const r of summary.results) {
      map.set(r.uid, r.status);
    }
    return map;
  }, [summary.results]);

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summary.results.filter((r) => {
      if (gridFilter === 'HEADER' && r.fieldDef.section !== 'HEADER')
        return false;
      if (gridFilter === 'BODY' && r.fieldDef.section !== 'BODY') return false;
      if (gridFilter === 'ERRORS' && r.status === 'OK') return false;
      if (!q) return true;
      return (
        r.fieldDef.fieldId.toLowerCase().includes(q) ||
        r.fieldDef.label.toLowerCase().includes(q) ||
        r.rawSlice.toLowerCase().includes(q) ||
        r.formattedValue.toLowerCase().includes(q)
      );
    });
  }, [summary.results, gridFilter, searchQuery]);

  const handleSelectUidFromInspector = (uid?: string) => {
    if (!uid) return;
    setSelectedUid(uid);
    const el = rowRefs.current[uid];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const triggerCopyFeedback = (label: string) => {
    setCopiedLabel(label);
    window.setTimeout(() => {
      setCopiedLabel((prev) => (prev === label ? null : prev));
    }, 1800);
  };

  const handleCopyMarkdown = async () => {
    const header =
      '| # | 섹션 | 필드ID | 필드명 | 타입 | 오프셋 | 길이 | Raw값 | 변환값 | 상태 |\n' +
      '|---:|:---:|---|---|---|---:|---:|---|---|---|';
    const lines = filteredResults.map((r) => {
      const sec = r.fieldDef.section === 'HEADER' ? '공통' : '개별';
      const iter = r.iterationIndex ? ` (#${r.iterationIndex})` : '';
      const rawEsc = r.rawSlice.replace(/\|/g, '\\|');
      const valEsc = r.formattedValue.replace(/\|/g, '\\|');
      return `| ${r.seq} | ${sec}${iter} | ${r.fieldDef.fieldId} | ${r.fieldDef.label} | ${r.fieldDef.type} | ${r.byteStart}~${r.byteEnd} | ${r.actualByteLength}/${r.expectedLength}B | \`${rawEsc}\` | ${valEsc} | ${r.statusMessage} |`;
    });
    await navigator.clipboard.writeText(`${header}\n${lines.join('\n')}`);
    triggerCopyFeedback('MD');
  };

  const handleCopyCsv = async () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const header = [
      '순번',
      '섹션',
      '반복회차',
      '필드ID',
      '필드명',
      '타입',
      '시작바이트',
      '종료바이트',
      '실제길이',
      '정의길이',
      'Raw값',
      '변환값',
      '상태',
    ].join(',');
    const lines = filteredResults.map((r) =>
      [
        r.seq,
        r.fieldDef.section,
        r.iterationIndex ?? '',
        esc(r.fieldDef.fieldId),
        esc(r.fieldDef.label),
        r.fieldDef.type,
        r.byteStart,
        r.byteEnd,
        r.actualByteLength,
        r.expectedLength,
        esc(r.rawSlice),
        esc(r.formattedValue),
        esc(r.statusMessage),
      ].join(',')
    );
    await navigator.clipboard.writeText(`\uFEFF${header}\n${lines.join('\n')}`);
    triggerCopyFeedback('CSV');
  };

  const handleCopyJson = async () => {
    const payload = filteredResults.map((r) => ({
      seq: r.seq,
      section: r.fieldDef.section,
      iteration: r.iterationIndex ?? null,
      fieldId: r.fieldDef.fieldId,
      label: r.fieldDef.label,
      type: r.fieldDef.type,
      byteStart: r.byteStart,
      byteEnd: r.byteEnd,
      expectedLength: r.expectedLength,
      actualByteLength: r.actualByteLength,
      rawValue: r.rawSlice,
      formattedValue: r.formattedValue,
      status: r.status,
    }));
    await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    triggerCopyFeedback('JSON');
  };

  const renderVisibleSpaces = (text: string) => {
    if (!showSpaces) return text;
    return text.replace(/ /g, '·');
  };

  const totalIssueCount = summary.errorCount + summary.warningCount;

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#0B1120]">
      {/* Model Identity Header */}
      <div className="px-6 py-4 border-b border-[#293548] bg-[#0F172A]/60 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-white truncate">
            {model.name}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#94A3B8] font-mono tabular-nums">
            <span>{model.category}</span>
            <span aria-hidden="true">·</span>
            <span>{model.code}</span>
            <span aria-hidden="true">·</span>
            <span>
              정의 길이 {staticStats.fixedBytes}B
              {staticStats.hasDynamicOccurs ? ' + 가변 반복부' : ''}
            </span>
            {linkedHeaderModel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#38BDF8]">
                  연계 헤더: {linkedHeaderModel.name}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
            onClick={onGoToEdit}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#CBD5E1] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded-md transition-colors whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            <span>모델 구조 편집</span>
          </button>
        </div>
      </div>

      {/* Empty Model Schema Guard */}
      {effectiveFields.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="max-w-md w-full border border-[#293548] bg-[#0F172A] rounded-lg p-8 text-center">
            <h2 className="text-base font-semibold text-white">
              아직 정의된 전문 필드가 없습니다
            </h2>
            <p className="mt-2 text-sm text-[#94A3B8] leading-relaxed">
              엑셀 전문 정의서에서 필드를 복사해 붙여넣거나, 편집 화면에서
              직접 필드를 추가하면 즉시 Flat 전문을 분석할 수 있습니다.
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onGoToExcel}
                className="px-4 py-2 text-xs font-semibold text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md transition-colors"
              >
                엑셀에서 가져오기
              </button>
              <button
                type="button"
                onClick={onGoToEdit}
                className="px-4 py-2 text-xs font-medium text-[#CBD5E1] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded-md transition-colors"
              >
                직접 필드 추가
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Top Pane: Raw Flat Telegram Input & Interactive Byte Map */}
          <section
            aria-label="Flat 전문 원문 입력 및 바이트 인스펙터"
            className="px-6 py-4 border-b border-[#293548] bg-[#0F172A]/40 space-y-3 shrink-0"
          >
            {/* Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {/* Encoding Toggle */}
                <div
                  className="inline-flex items-center p-0.5 bg-[#162032] border border-[#293548] rounded-md"
                  role="group"
                  aria-label="문자 인코딩 선택"
                >
                  <button
                    type="button"
                    onClick={() => onChangeEncoding('euc-kr')}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      encoding === 'euc-kr'
                        ? 'bg-[#1E293B] text-[#38BDF8]'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    EUC-KR (한글 2B)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeEncoding('utf-8')}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      encoding === 'utf-8'
                        ? 'bg-[#1E293B] text-[#38BDF8]'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    UTF-8
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs text-[#CBD5E1] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={stripNewlines}
                    onChange={(e) => setStripNewlines(e.target.checked)}
                    className="rounded border-[#293548] bg-[#162032] text-[#38BDF8] focus:ring-[#38BDF8]"
                  />
                  <span>개행 제거</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-xs text-[#CBD5E1] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showSpaces}
                    onChange={(e) => setShowSpaces(e.target.checked)}
                    className="rounded border-[#293548] bg-[#162032] text-[#38BDF8] focus:ring-[#38BDF8]"
                  />
                  <span>공백(·) 가시화</span>
                </label>

                {model.samplePayload && (
                  <button
                    type="button"
                    onClick={() => onChangeRawInput(model.samplePayload || '')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] bg-[#162032] border border-[#293548] rounded transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    <span>샘플 전문 채우기</span>
                  </button>
                )}

                {rawInput && (
                  <button
                    type="button"
                    onClick={() => onChangeRawInput('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#94A3B8] hover:text-white bg-[#162032] border border-[#293548] rounded transition-colors whitespace-nowrap"
                  >
                    <Eraser className="w-3 h-3" aria-hidden="true" />
                    <span>비우기</span>
                  </button>
                )}
              </div>

              {/* Live Byte Tally */}
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                <span className="text-[#CBD5E1]">
                  입력{' '}
                  <strong className="text-white">
                    {summary.totalActualBytes}B
                  </strong>{' '}
                  / 예상{' '}
                  <strong className="text-white">
                    {summary.totalExpectedBytes}B
                  </strong>
                </span>
                <span className="text-[#475569]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[#4ADE80]">
                  정상 {summary.okCount}
                </span>
                {totalIssueCount > 0 && (
                  <>
                    <span className="text-[#475569]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#F87171] font-semibold">
                      오류/경고 {totalIssueCount}
                    </span>
                  </>
                )}
                {summary.trailingBytes > 0 && (
                  <>
                    <span className="text-[#475569]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#FBBF24]">
                      초과 {summary.trailingBytes}B
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Raw Input Textarea */}
            <textarea
              value={rawInput}
              onChange={(e) => onChangeRawInput(e.target.value)}
              rows={2}
              spellCheck={false}
              placeholder="분석할 Flat 전문 문자열을 여기에 붙여넣으세요..."
              className="w-full bg-[#162032] border border-[#293548] rounded-md px-3.5 py-2.5 text-xs font-mono leading-relaxed text-[#E2E8F0] placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8] resize-y"
            />

            {/* Interactive Byte Map Inspector */}
            {summary.charSpans.length > 0 && (
              <div className="border border-[#293548] bg-[#162032]/70 rounded-md px-3.5 py-2.5">
                <div className="flex items-center justify-between mb-1.5 text-[11px] text-[#94A3B8]">
                  <span>
                    바이트 구간 인스펙터 (문자를 클릭하면 아래 필드 행으로
                    이동합니다)
                  </span>
                  {selectedResult && (
                    <span className="font-mono tabular-nums text-[#38BDF8]">
                      선택: {selectedResult.fieldDef.fieldId} [
                      {selectedResult.byteStart}~{selectedResult.byteEnd}B]
                    </span>
                  )}
                </div>
                <div className="max-h-24 overflow-y-auto font-mono text-xs leading-6 break-all select-text">
                  {summary.charSpans.map((span) => {
                    const isHighlighted =
                      activeUid !== null && span.matchedUid === activeUid;
                    const status = span.matchedUid
                      ? statusMap.get(span.matchedUid)
                      : undefined;
                    const isTrailing = !span.matchedUid;

                    let spanClass = 'text-[#CBD5E1] hover:bg-[#293548]';
                    if (isHighlighted) {
                      spanClass =
                        'bg-[#38BDF8]/30 text-white ring-1 ring-[#38BDF8]/70 rounded-[2px]';
                    } else if (isTrailing) {
                      spanClass = 'bg-[#D97706]/20 text-[#FBBF24]';
                    } else if (
                      status === 'TRUNCATED' ||
                      status === 'ENCODING_SPLIT'
                    ) {
                      spanClass =
                        'border-b border-[#DC2626] text-[#FCA5A5] hover:bg-[#DC2626]/20';
                    } else if (status === 'TYPE_ERROR') {
                      spanClass =
                        'border-b border-[#D97706] text-[#FDE68A] hover:bg-[#D97706]/20';
                    }

                    const displayChar =
                      span.char === ' ' && showSpaces ? '·' : span.char;

                    return (
                      <span
                        key={span.charIndex}
                        onClick={() =>
                          handleSelectUidFromInspector(span.matchedUid)
                        }
                        onMouseEnter={() =>
                          span.matchedUid && setHoveredUid(span.matchedUid)
                        }
                        onMouseLeave={() => setHoveredUid(null)}
                        title={`Byte ${span.byteStart}~${span.byteEnd} (${span.byteLength}B)`}
                        className={`cursor-pointer transition-colors duration-75 ${spanClass}`}
                      >
                        {displayChar}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Structural / Parse Warnings */}
            {(summary.parseErrors.length > 0 || summary.trailingBytes > 0) && (
              <div className="flex flex-wrap items-center gap-4 px-3 py-2 rounded-md border border-[#D97706]/40 bg-[#D97706]/10 text-xs text-[#FDE68A]">
                {summary.parseErrors.map((err, i) => (
                  <span key={i} className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                    <span>{err}</span>
                  </span>
                ))}
                {summary.trailingBytes > 0 && (
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                    <span>
                      모델 정의 길이를 초과한 후미 데이터 {summary.trailingBytes}
                      B 감지: "{renderVisibleSpaces(summary.trailingText)}"
                    </span>
                  </span>
                )}
              </div>
            )}
          </section>

          {/* Selected Field Hex & Description Strip */}
          {selectedResult && (
            <div className="px-6 py-2.5 border-b border-[#293548] bg-[#162032] flex flex-wrap items-center justify-between gap-4 text-xs shrink-0">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <span className="font-mono font-semibold text-[#38BDF8]">
                  {selectedResult.fieldDef.fieldId}
                </span>
                <span className="text-white font-medium">
                  {selectedResult.fieldDef.label}
                </span>
                <span className="text-[#475569]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono tabular-nums text-[#CBD5E1]">
                  오프셋 {selectedResult.byteStart}~{selectedResult.byteEnd}B (
                  {selectedResult.actualByteLength}/
                  {selectedResult.expectedLength}B)
                </span>
                {selectedResult.fieldDef.description && (
                  <>
                    <span className="text-[#475569]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#94A3B8] truncate max-w-md">
                      {selectedResult.fieldDef.description}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-3 font-mono text-[11px] text-[#94A3B8] shrink-0">
                <span className="max-w-xs truncate">
                  HEX: {selectedResult.hexBytes || '(empty)'}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(
                      selectedResult.trimmedValue
                    );
                    triggerCopyFeedback('FIELD');
                  }}
                  className="px-2 py-1 text-[11px] font-sans font-medium text-[#CBD5E1] bg-[#0F172A] hover:bg-[#1E293B] border border-[#293548] rounded transition-colors"
                >
                  {copiedLabel === 'FIELD' ? '값 복사됨' : '값 복사'}
                </button>
              </div>
            </div>
          )}

          {/* Filter & Export Bar */}
          <div className="px-6 py-3 border-b border-[#293548] bg-[#0B1120] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-60">
                <Search
                  className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="필드ID, 필드명, 값 검색..."
                  className="w-full bg-[#162032] border border-[#293548] rounded-md pl-8 pr-3 py-1.5 text-xs text-[#E2E8F0] placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
                />
              </div>

              <div
                className="inline-flex items-center p-0.5 bg-[#162032] border border-[#293548] rounded-md"
                role="tablist"
                aria-label="필드 필터"
              >
                {(
                  [
                    { id: 'ALL', label: '전체' },
                    { id: 'HEADER', label: '공통부' },
                    { id: 'BODY', label: '개별부' },
                    { id: 'ERRORS', label: `오류만 (${totalIssueCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={gridFilter === tab.id}
                    onClick={() => setGridFilter(tab.id)}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      gridFilter === tab.id
                        ? 'bg-[#1E293B] text-white'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#CBD5E1] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded-md transition-colors whitespace-nowrap"
              >
                {copiedLabel === 'MD' ? (
                  <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                ) : (
                  <ClipboardCopy className="w-3.5 h-3.5" />
                )}
                <span>{copiedLabel === 'MD' ? '복사됨' : 'Markdown 표'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#CBD5E1] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded-md transition-colors whitespace-nowrap"
              >
                {copiedLabel === 'CSV' ? (
                  <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                ) : (
                  <ClipboardCopy className="w-3.5 h-3.5" />
                )}
                <span>{copiedLabel === 'CSV' ? '복사됨' : 'CSV 복사'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#CBD5E1] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded-md transition-colors whitespace-nowrap"
              >
                {copiedLabel === 'JSON' ? (
                  <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                ) : (
                  <ClipboardCopy className="w-3.5 h-3.5" />
                )}
                <span>{copiedLabel === 'JSON' ? '복사됨' : 'JSON 복사'}</span>
              </button>
            </div>
          </div>

          {/* High-Density Parsed Fields Data Grid */}
          <div className="flex-1 overflow-auto">
            {rawInput.trim() === '' ? (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                <p className="text-sm font-medium text-[#CBD5E1]">
                  입력된 Flat 전문 데이터가 없습니다
                </p>
                <p className="mt-1.5 text-xs text-[#64748B]">
                  상단 입력창에 분석할 전문 문자열을 붙여넣거나 샘플 전문을
                  불러오세요.
                </p>
                {model.samplePayload && (
                  <button
                    type="button"
                    onClick={() => onChangeRawInput(model.samplePayload || '')}
                    className="mt-4 px-4 py-2 text-xs font-semibold text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md transition-colors"
                  >
                    샘플 전문으로 분석하기
                  </button>
                )}
              </div>
            ) : filteredResults.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                <p className="text-sm font-medium text-[#CBD5E1]">
                  조건에 일치하는 필드가 없습니다
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setGridFilter('ALL');
                  }}
                  className="mt-3 px-3 py-1.5 text-xs text-[#38BDF8] hover:underline"
                >
                  필터 초기화
                </button>
              </div>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 z-10 bg-[#0F172A] border-b border-[#293548] text-[11px] font-semibold text-[#94A3B8]">
                  <tr>
                    <th className="py-2.5 px-3 text-right w-12">#</th>
                    <th className="py-2.5 px-3 w-28">영역</th>
                    <th className="py-2.5 px-3 w-44">필드 ID</th>
                    <th className="py-2.5 px-3 w-40">한글 필드명</th>
                    <th className="py-2.5 px-3 w-16">타입</th>
                    <th className="py-2.5 px-3 text-right w-28">오프셋</th>
                    <th className="py-2.5 px-3 text-right w-24">길이</th>
                    <th className="py-2.5 px-3 min-w-[200px]">Raw 값</th>
                    <th className="py-2.5 px-3 min-w-[160px]">변환 값</th>
                    <th className="py-2.5 px-3 w-36">상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-xs">
                  {filteredResults.map((row) => {
                    const isSelected = selectedUid === row.uid;
                    const isHovered = hoveredUid === row.uid;

                    return (
                      <tr
                        key={row.uid}
                        ref={(el) => {
                          rowRefs.current[row.uid] = el;
                        }}
                        onClick={() =>
                          setSelectedUid(isSelected ? null : row.uid)
                        }
                        onMouseEnter={() => setHoveredUid(row.uid)}
                        onMouseLeave={() => setHoveredUid(null)}
                        className={`h-10 cursor-pointer transition-colors duration-75 ${
                          isSelected
                            ? 'bg-[#38BDF8]/15'
                            : isHovered
                              ? 'bg-[#162032]'
                              : 'hover:bg-[#162032]/70'
                        }`}
                      >
                        <td className="px-3 text-right font-mono tabular-nums text-[#64748B]">
                          {row.seq}
                        </td>
                        <td className="px-3 whitespace-nowrap">
                          <span
                            className={
                              row.fieldDef.section === 'HEADER'
                                ? 'text-[#94A3B8]'
                                : 'text-[#CBD5E1]'
                            }
                          >
                            {row.fieldDef.section === 'HEADER'
                              ? '공통'
                              : '개별'}
                          </span>
                          {row.iterationIndex !== undefined && (
                            <span className="ml-1.5 font-mono tabular-nums text-[11px] text-[#38BDF8]">
                              #{row.iterationIndex}/{row.iterationTotal}
                            </span>
                          )}
                        </td>
                        <td className="px-3 font-mono font-medium text-white whitespace-nowrap">
                          <span
                            style={{ paddingLeft: `${row.depth * 14}px` }}
                            className="inline-flex items-center gap-1"
                          >
                            {row.depth > 0 && (
                              <span className="text-[#475569]">└</span>
                            )}
                            <span>{row.fieldDef.fieldId}</span>
                          </span>
                        </td>
                        <td className="px-3 text-[#CBD5E1] truncate max-w-[180px]">
                          {row.fieldDef.label}
                        </td>
                        <td className="px-3 font-mono text-[11px] text-[#94A3B8]">
                          {row.fieldDef.type}
                          {row.fieldDef.decimal
                            ? `(${row.fieldDef.decimal})`
                            : ''}
                        </td>
                        <td className="px-3 text-right font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                          {row.byteStart}~{row.byteEnd}
                        </td>
                        <td className="px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={
                              row.actualByteLength < row.expectedLength
                                ? 'text-[#F87171] font-semibold'
                                : 'text-[#CBD5E1]'
                            }
                          >
                            {row.actualByteLength}
                          </span>
                          <span className="text-[#64748B]">
                            /{row.expectedLength}B
                          </span>
                        </td>
                        <td className="px-3 font-mono text-[#E2E8F0] whitespace-pre max-w-[260px] truncate">
                          {renderVisibleSpaces(row.rawSlice)}
                        </td>
                        <td
                          className={`px-3 font-mono whitespace-nowrap max-w-[200px] truncate ${
                            row.fieldDef.type === 'NUM'
                              ? 'text-[#38BDF8]'
                              : 'text-[#CBD5E1]'
                          }`}
                        >
                          {row.formattedValue || (
                            <span className="text-[#475569] italic">empty</span>
                          )}
                        </td>
                        <td className="px-3 whitespace-nowrap">
                          {row.status === 'OK' && (
                            <span className="inline-flex items-center gap-1 text-[#4ADE80]">
                              <CheckCircle2
                                className="w-3.5 h-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>정상</span>
                            </span>
                          )}
                          {row.status === 'TYPE_ERROR' && (
                            <span className="inline-flex items-center gap-1 text-[#FBBF24]">
                              <AlertTriangle
                                className="w-3.5 h-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{row.statusMessage}</span>
                            </span>
                          )}
                          {(row.status === 'TRUNCATED' ||
                            row.status === 'ENCODING_SPLIT') && (
                            <span className="inline-flex items-center gap-1 text-[#F87171]">
                              <XCircle
                                className="w-3.5 h-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{row.statusMessage}</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
