import { ArrowRight, Eraser, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  ExcelColumnRole,
  FieldDefinition,
  MessageModel,
} from '../types/telegram';
import { convertGridToFields, parseTsvClipboard } from '../utils/excelParser';
import { computeStaticModelByteLength } from '../utils/telegramParser';

interface ExcelImporterProps {
  activeModel: MessageModel;
  onApplyFields: (
    fields: FieldDefinition[],
    mode: 'replace' | 'append' | 'new_model',
    newModelName?: string
  ) => void;
}

const SAMPLE_EXCEL_TSV = `섹션\t필드ID\t한글필드명\t타입\t길이\t반복\t설명
공통부\tTOT_LEN\t전체길이\tNUM\t4\t\t전문 총 길이
공통부\tTR_CD\t거래코드\tCHAR\t8\t\t업무 거래 식별자
개별부\tCUST_NO\t고객번호\tCHAR\t10\t\t고객식별번호
개별부\tREC_CNT\t내역건수\tNUM\t2\t\t하위 반복 건수
개별부\tTX_LIST\t거래내역목록\tGROUP_START\t0\tREC_CNT\t동적 반복 시작
개별부\tTX_DT\t거래일자\tCHAR\t8\t\tYYYYMMDD
개별부\tTX_AMT\t거래금액\tNUM\t12\t\t거래금액
개별부\tTX_LIST_END\t거래내역종료\tGROUP_END\t0\t\t반복 종료`;

const ROLE_OPTIONS: { value: ExcelColumnRole; label: string }[] = [
  { value: 'ignore', label: '무시' },
  { value: 'section', label: '영역(공통/개별)' },
  { value: 'fieldId', label: '필드 ID' },
  { value: 'label', label: '한글 필드명' },
  { value: 'type', label: '타입(CHAR/NUM)' },
  { value: 'length', label: '길이(Byte)' },
  { value: 'decimal', label: '소수점' },
  { value: 'occurs', label: '반복(OCCURS)' },
  { value: 'description', label: '설명' },
];

export function ExcelImporter({
  activeModel,
  onApplyFields,
}: ExcelImporterProps) {
  const [tsvText, setTsvText] = useState('');
  const [skipHeaderRow, setSkipHeaderRow] = useState(true);
  const [columnMapping, setColumnMapping] = useState<ExcelColumnRole[]>([]);
  const [importMode, setImportMode] = useState<
    'replace' | 'append' | 'new_model'
  >('replace');
  const [newModelName, setNewModelName] = useState('');

  const parsedGrid = useMemo(() => parseTsvClipboard(tsvText), [tsvText]);

  useEffect(() => {
    if (parsedGrid.rows.length > 0) {
      setColumnMapping(parsedGrid.detectedMapping);
      setSkipHeaderRow(parsedGrid.hasHeaderRow);
    } else {
      setColumnMapping([]);
    }
  }, [parsedGrid]);

  const previewFields = useMemo(() => {
    if (parsedGrid.rows.length === 0 || columnMapping.length === 0) return [];
    return convertGridToFields(parsedGrid.rows, columnMapping, skipHeaderRow);
  }, [parsedGrid.rows, columnMapping, skipHeaderRow]);

  const stats = useMemo(
    () => computeStaticModelByteLength(previewFields),
    [previewFields]
  );

  const handleRoleChange = (colIdx: number, role: ExcelColumnRole) => {
    setColumnMapping((prev) => {
      const next = [...prev];
      next[colIdx] = role;
      return next;
    });
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#0B1120]">
      <div className="px-6 py-4 border-b border-[#293548] bg-[#0F172A]/60 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-lg font-semibold text-white">
            엑셀 전문 정의서 일괄 가져오기
          </h1>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Excel이나 Google Sheets에서 전문 레이아웃 표 범위를 복사(Ctrl+C)해
            아래에 붙여넣으면 열 구조를 자동 인식합니다.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTsvText(SAMPLE_EXCEL_TSV)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#38BDF8] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded-md transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>샘플 엑셀 데이터 채우기</span>
          </button>
          {tsvText && (
            <button
              type="button"
              onClick={() => setTsvText('')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#94A3B8] hover:text-white bg-[#162032] border border-[#293548] rounded-md transition-colors"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>비우기</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Step 1: TSV Paste Box */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="excel-tsv-input"
              className="text-xs font-semibold text-[#CBD5E1]"
            >
              1. 엑셀 범위 붙여넣기 (탭 구분 TSV 텍스트)
            </label>
            <span className="text-xs font-mono tabular-nums text-[#64748B]">
              인식된 행: {parsedGrid.rows.length}행
            </span>
          </div>
          <textarea
            id="excel-tsv-input"
            rows={6}
            value={tsvText}
            onChange={(e) => setTsvText(e.target.value)}
            spellCheck={false}
            placeholder={`예시:\n섹션\t필드ID\t한글명\t타입\t길이\t설명\n공통부\tTOT_LEN\t전문길이\tNUM\t6\t전체 길이`}
            className="w-full bg-[#162032] border border-[#293548] rounded-md px-3.5 py-3 text-xs font-mono leading-relaxed text-[#E2E8F0] placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
          />
        </section>

        {/* Step 2: Column Mapping & Preview */}
        {parsedGrid.rows.length > 0 && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xs font-semibold text-[#CBD5E1]">
                2. 열 매핑 확인 및 변환 미리보기
              </h2>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5 text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipHeaderRow}
                    onChange={(e) => setSkipHeaderRow(e.target.checked)}
                    className="rounded border-[#293548] bg-[#162032] text-[#38BDF8]"
                  />
                  <span>첫 번째 행을 헤더로 건너뛰기</span>
                </label>

                <span className="font-mono tabular-nums text-[#94A3B8]">
                  변환 필드 {previewFields.length}개 · 예상{' '}
                  {stats.fixedBytes}B
                  {stats.hasDynamicOccurs ? ' + 반복부' : ''}
                </span>
              </div>
            </div>

            <div className="border border-[#293548] rounded-md overflow-x-auto bg-[#0F172A]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-[#162032] border-b border-[#293548]">
                    <th className="py-2 px-3 text-[#64748B] w-12 text-right">
                      열
                    </th>
                    {columnMapping.map((role, colIdx) => (
                      <th key={colIdx} className="py-2 px-2 min-w-[130px]">
                        <select
                          value={role}
                          onChange={(e) =>
                            handleRoleChange(
                              colIdx,
                              e.target.value as ExcelColumnRole
                            )
                          }
                          className={`w-full bg-[#0F172A] border rounded px-2 py-1 text-xs focus:outline-none focus:border-[#38BDF8] ${
                            role === 'ignore'
                              ? 'border-[#293548] text-[#64748B]'
                              : 'border-[#38BDF8]/50 text-[#38BDF8] font-medium'
                          }`}
                        >
                          {ROLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]">
                  {parsedGrid.rows.slice(0, 12).map((row, rowIdx) => {
                    const isSkippedHeader = skipHeaderRow && rowIdx === 0;
                    return (
                      <tr
                        key={rowIdx}
                        className={
                          isSkippedHeader
                            ? 'bg-[#162032]/40 text-[#64748B] line-through'
                            : 'hover:bg-[#162032]/50 text-[#E2E8F0]'
                        }
                      >
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[#64748B]">
                          {rowIdx + 1}
                        </td>
                        {row.map((cell, colIdx) => (
                          <td
                            key={colIdx}
                            className="py-2 px-2 font-mono truncate max-w-[200px]"
                          >
                            {cell || (
                              <span className="text-[#475569]">-</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {parsedGrid.rows.length > 12 && (
                <div className="px-4 py-2 text-xs text-[#94A3B8] border-t border-[#293548] bg-[#162032]/40">
                  외 {parsedGrid.rows.length - 12}개 행이 추가로 변환됩니다.
                </div>
              )}
            </div>

            {/* Step 3: Apply Options */}
            <div className="p-4 border border-[#293548] rounded-md bg-[#0F172A] flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-[#E2E8F0] cursor-pointer">
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                    className="text-[#38BDF8] bg-[#162032] border-[#293548]"
                  />
                  <span>
                    현재 모델(<strong>{activeModel.name}</strong>) 필드 덮어쓰기
                  </span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-[#E2E8F0] cursor-pointer">
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === 'append'}
                    onChange={() => setImportMode('append')}
                    className="text-[#38BDF8] bg-[#162032] border-[#293548]"
                  />
                  <span>현재 모델 하단에 추가</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-[#E2E8F0] cursor-pointer">
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === 'new_model'}
                    onChange={() => setImportMode('new_model')}
                    className="text-[#38BDF8] bg-[#162032] border-[#293548]"
                  />
                  <span>새 모델로 생성</span>
                </label>

                {importMode === 'new_model' && (
                  <input
                    type="text"
                    value={newModelName}
                    onChange={(e) => setNewModelName(e.target.value)}
                    placeholder="새 모델명 입력..."
                    className="bg-[#162032] border border-[#293548] rounded px-3 py-1.5 text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
                  />
                )}
              </div>

              <button
                type="button"
                disabled={previewFields.length === 0}
                onClick={() =>
                  onApplyFields(previewFields, importMode, newModelName)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
              >
                <span>모델에 반영하기</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
