import type {
  ExcelColumnRole,
  FieldDataType,
  FieldDefinition,
  OccursMode,
  SectionType,
} from '../types/telegram';

export interface ParsedExcelGrid {
  rows: string[][];
  hasHeaderRow: boolean;
  detectedMapping: ExcelColumnRole[];
}

/**
 * Parses clipboard TSV (Excel / Google Sheets copy) with support for quoted cells.
 */
export function parseTsvClipboard(rawText: string): ParsedExcelGrid {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const next = normalized[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"' && currentCell === '') {
        inQuotes = true;
      } else if (ch === '\t') {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\n') {
        currentRow.push(currentCell.trim());
        if (currentRow.some((cell) => cell !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }

  if (currentCell !== '' || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell !== '')) {
      rows.push(currentRow);
    }
  }

  if (rows.length === 0) {
    return { rows: [], hasHeaderRow: false, detectedMapping: [] };
  }

  const maxCols = Math.max(...rows.map((r) => r.length));
  const paddedRows = rows.map((r) => {
    const copy = [...r];
    while (copy.length < maxCols) copy.push('');
    return copy;
  });

  const firstRow = paddedRows[0];
  const detectedFromHeader = firstRow.map(inferColumnRoleFromHeader);
  const headerMatches = detectedFromHeader.filter((r) => r !== 'ignore').length;
  const hasHeaderRow = headerMatches >= 2;

  const detectedMapping = hasHeaderRow
    ? detectedFromHeader
    : inferMappingByColumnCount(maxCols);

  return {
    rows: paddedRows,
    hasHeaderRow,
    detectedMapping,
  };
}

function inferColumnRoleFromHeader(cell: string): ExcelColumnRole {
  const c = cell.toLowerCase().replace(/\s+/g, '');
  if (!c) return 'ignore';
  if (/섹션|구분|영역|section|part/.test(c)) return 'section';
  if (/필드id|영문|항목id|field_?id|id|영문명/.test(c)) return 'fieldId';
  if (/한글|필드명|항목명|명칭|label|name/.test(c)) return 'label';
  if (/타입|유형|속성|type|format/.test(c)) return 'type';
  if (/길이|바이트|size|len|length/.test(c)) return 'length';
  if (/소수|decimal|scale/.test(c)) return 'decimal';
  if (/반복|occurs|배열|repeat/.test(c)) return 'occurs';
  if (/설명|비고|참고|desc|note|remark/.test(c)) return 'description';
  return 'ignore';
}

function inferMappingByColumnCount(colCount: number): ExcelColumnRole[] {
  const presets: Record<number, ExcelColumnRole[]> = {
    3: ['fieldId', 'type', 'length'],
    4: ['fieldId', 'label', 'type', 'length'],
    5: ['section', 'fieldId', 'label', 'type', 'length'],
    6: ['section', 'fieldId', 'label', 'type', 'length', 'description'],
    7: ['section', 'fieldId', 'label', 'type', 'length', 'occurs', 'description'],
  };
  if (presets[colCount]) return presets[colCount];
  const base: ExcelColumnRole[] = [
    'section',
    'fieldId',
    'label',
    'type',
    'length',
    'decimal',
    'occurs',
    'description',
  ];
  return Array.from({ length: colCount }, (_, i) => base[i] ?? 'ignore');
}

function normalizeSection(val: string): SectionType {
  const v = val.toUpperCase().trim();
  if (/공통|HEADER|HDR|HEAD|H$/.test(v)) return 'HEADER';
  return 'BODY';
}

function normalizeType(val: string): FieldDataType {
  const v = val.toUpperCase().trim();
  if (/GROUP_END|END_GROUP|반복종료|END|\/GROUP/.test(v)) return 'GROUP_END';
  if (/GROUP_START|GROUP|OCCURS|ARRAY|LIST|반복시작|반복/.test(v)) return 'GROUP_START';
  if (/^N|NUM|INT|DEC|9|숫자/.test(v)) return 'NUM';
  return 'CHAR';
}

function parseOccursCell(val: string): { mode: OccursMode; value?: string } {
  const v = val.trim();
  if (!v || v === '-' || v === '0') return { mode: 'NONE' };
  if (/^\d+$/.test(v)) return { mode: 'FIXED', value: v };
  return { mode: 'REF_FIELD', value: v };
}

export function convertGridToFields(
  rows: string[][],
  mapping: ExcelColumnRole[],
  skipHeaderRow: boolean
): FieldDefinition[] {
  const dataRows = skipHeaderRow ? rows.slice(1) : rows;
  const result: FieldDefinition[] = [];

  dataRows.forEach((row, idx) => {
    let section: SectionType = 'BODY';
    let fieldId = '';
    let label = '';
    let type: FieldDataType = 'CHAR';
    let length = 0;
    let decimal = 0;
    let occursMode: OccursMode = 'NONE';
    let occursValue: string | undefined;
    let description = '';

    for (let colIdx = 0; colIdx < mapping.length; colIdx++) {
      const role = mapping[colIdx];
      const cell = (row[colIdx] ?? '').trim();
      if (!cell) continue;
      switch (role) {
        case 'section':
          section = normalizeSection(cell);
          break;
        case 'fieldId':
          fieldId = cell;
          break;
        case 'label':
          label = cell;
          break;
        case 'type':
          type = normalizeType(cell);
          break;
        case 'length': {
          const num = parseInt(cell.replace(/[^\d]/g, ''), 10);
          length = Number.isNaN(num) ? 0 : num;
          break;
        }
        case 'decimal': {
          const dec = parseInt(cell.replace(/[^\d]/g, ''), 10);
          decimal = Number.isNaN(dec) ? 0 : dec;
          break;
        }
        case 'occurs': {
          const parsed = parseOccursCell(cell);
          occursMode = parsed.mode;
          occursValue = parsed.value;
          break;
        }
        case 'description':
          description = cell;
          break;
      }
    }

    if (!fieldId && !label && length === 0 && type === 'CHAR') return;

    if (type === 'GROUP_START' && occursMode === 'NONE') {
      occursMode = 'FIXED';
      occursValue = '1';
    }

    result.push({
      id: `fld_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      section,
      fieldId: fieldId || `FIELD_${idx + 1}`,
      label: label || fieldId || `필드 ${idx + 1}`,
      type,
      length: type === 'GROUP_START' || type === 'GROUP_END' ? 0 : length,
      decimal: type === 'NUM' && decimal > 0 ? decimal : undefined,
      occursMode,
      occursValue,
      description,
    });
  });

  return result;
}
