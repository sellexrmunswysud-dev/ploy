import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { DEFAULT_SIGNOFF_NAMES, GROUP_1_LABEL, GROUP_2_LABEL, OFFICIAL_ACCOUNTS } from '../data/officialAccounts';
import { OfficialAccountDefinition } from '../types';
import {
  formatThaiMonth,
  getCurrentMonthEndLabel,
  getPrevMonthEndLabel,
} from './formatters';

// Configure Vite-bundled PDF.js worker (works on both AI Studio preview and GitHub Pages)
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export interface ParsedLedgerRow {
  rowIndex: number;
  docNumber: string;
  recordDate: string;
  fiscalMonth: string;
  accountCode: string;
  accountName: string;
  groupCode: '1102050101' | '1102050102' | '';
  debtorName: string;
  hnOrRef: string;
  openingBalance: number;
  amount: number; // Monthly new receivable (ยอดลูกหนี้ของเดือน)
  paidAmount: number; // Monthly payment received (ยอดรับชำระระหว่างเดือน)
  closingBalance: number; // Closing balance (ยอดลูกหนี้ยกไป)
  dueDate: string;
  note: string;
  receiptNumber: string;
  paymentMethod: string;
  valid: boolean;
  error?: string;
}

export interface PrintedTotals {
  opening: number;
  monthlyNew: number;
  paid: number;
  closing: number;
}

export interface ParseLedgerResult {
  fileName: string;
  fileKind: 'pdf' | 'spreadsheet';
  detectedMonth: string | null;
  rows: ParsedLedgerRow[];
  totalRows: number;
  validCount: number;
  invalidCount: number;
  totalOpening: number;
  totalAmount: number;
  totalPaid: number;
  totalClosing: number;
  printedGrandTotal?: PrintedTotals | null;
}

const THAI_MONTH_MAP: Record<string, string> = {
  มกราคม: '01',
  กุมภาพันธ์: '02',
  มีนาคม: '03',
  เมษายน: '04',
  พฤษภาคม: '05',
  มิถุนายน: '06',
  กรกฎาคม: '07',
  สิงหาคม: '08',
  กันยายน: '09',
  ตุลาคม: '10',
  พฤศจิกายน: '11',
  ธันวาคม: '12',
  'ม.ค.': '01',
  'ก.พ.': '02',
  'มี.ค.': '03',
  'เม.ย.': '04',
  'พ.ค.': '05',
  'มิ.ย.': '06',
  'ก.ค.': '07',
  'ส.ค.': '08',
  'ก.ย.': '09',
  'ต.ค.': '10',
  'พ.ย.': '11',
  'ธ.ค.': '12',
};

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeKey(header: string): string {
  return header
    .toLowerCase()
    .replace(/[\s_().:/\-]+/g, '')
    .trim();
}

function parseNumberWithSign(value: unknown): { value: number; wasParenthesized: boolean } {
  if (typeof value === 'number') {
    return {
      value: Number.isFinite(value) ? Number(value.toFixed(2)) : 0,
      wasParenthesized: false,
    };
  }
  const raw = String(value ?? '')
    .replace(/[฿,\s]/g, '')
    .replace(/บาท/g, '')
    .trim();
  if (!raw || raw === '-' || raw === '–') {
    return { value: 0, wasParenthesized: false };
  }
  const parenMatch = raw.match(/^\(([0-9]+(?:\.[0-9]+)?)\)$/);
  if (parenMatch) {
    return {
      value: -Number(Number(parenMatch[1]).toFixed(2)),
      wasParenthesized: true,
    };
  }
  const num = Number(raw);
  return {
    value: Number.isFinite(num) ? Number(num.toFixed(2)) : 0,
    wasParenthesized: false,
  };
}

function parseNumber(value: unknown): number {
  return parseNumberWithSign(value).value;
}

function toCeYear(year: number): number {
  if (year >= 2400) return year - 543;
  if (year >= 40 && year <= 99) return 1957 + year; // e.g. 69 -> 2026
  if (year >= 0 && year < 40) return 2000 + year;
  return year;
}

function isValidIsoDate(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = d.split('-').map(Number);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || day < 1 || day > 31) return false;
  return true;
}

function clampDateToMonth(month: string, dayNum: number): string {
  const [ty, tm] = month.split('-').map(Number);
  const maxDay = new Date(ty, tm, 0).getDate();
  const clampedDay = String(Math.max(1, Math.min(dayNum || 1, maxDay))).padStart(2, '0');
  return `${month}-${clampedDay}`;
}

function normalizeThaiPdfText(text: string): string {
  // Excel-exported Thai PDFs frequently map 'า' (U+0E32) to 'ำ' (U+0E33) and insert stray spaces
  return text.replace(/ำ/g, 'า').replace(/[.]+/g, ' ').replace(/\s+/g, ' ');
}

export function detectThaiMonthFromText(text: string): string | null {
  const compact = normalizeThaiPdfText(text);
  // Prefer the report subtitle "ประจำเดือน <month> <year>" over column sub-headers like "ณ 31 ตุลาคม 69"
  const subtitleMatch = compact.match(/ประจ\s*า\s*เดือน\s*([^\d]{2,20})\s*(25\d{2}|20\d{2}|\d{2})\b/);
  if (subtitleMatch && subtitleMatch[1] && subtitleMatch[2]) {
    const rawMonth = subtitleMatch[1].replace(/\s+/g, '');
    for (const [label, mm] of Object.entries(THAI_MONTH_MAP)) {
      if (rawMonth.includes(label.replace(/\./g, ''))) {
        const year = toCeYear(Number(subtitleMatch[2]));
        if (year >= 2000 && year <= 2100) {
          return `${year}-${mm}`;
        }
      }
    }
  }
  for (const [label, mm] of Object.entries(THAI_MONTH_MAP)) {
    const escaped = label.replace(/\./g, '\\.');
    const regex = new RegExp(`${escaped}\\s*(25\\d{2}|20\\d{2}|\\d{2})\\b`);
    const match = compact.match(regex);
    if (match && match[1]) {
      const year = toCeYear(Number(match[1]));
      if (year >= 2000 && year <= 2100) {
        return `${year}-${mm}`;
      }
    }
  }
  return null;
}

export function parseSpreadsheetDate(value: unknown, fallbackMonth: string): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = toCeYear(value.getFullYear());
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;
    return isValidIsoDate(iso) ? iso : `${fallbackMonth}-01`;
  }

  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const y = toCeYear(parsed.y);
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      const iso = `${y}-${m}-${d}`;
      return isValidIsoDate(iso) ? iso : `${fallbackMonth}-01`;
    }
  }

  const raw = normalizeText(value);
  if (!raw) return `${fallbackMonth}-01`;

  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const iso = `${toCeYear(Number(isoMatch[1]))}-${String(Number(isoMatch[2])).padStart(2, '0')}-${String(Number(isoMatch[3])).padStart(2, '0')}`;
    if (isValidIsoDate(iso)) return iso;
  }

  const dmyMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (dmyMatch) {
    const iso = `${toCeYear(Number(dmyMatch[3]))}-${String(Number(dmyMatch[2])).padStart(2, '0')}-${String(Number(dmyMatch[1])).padStart(2, '0')}`;
    if (isValidIsoDate(iso)) return iso;
  }

  return `${fallbackMonth}-01`;
}

function findOptionalDate(value: unknown): string {
  const raw = normalizeText(value);
  if (!raw && typeof value !== 'number' && !(value instanceof Date)) return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = toCeYear(value.getFullYear());
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;
    return isValidIsoDate(iso) ? iso : '';
  }
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const y = toCeYear(parsed.y);
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      const iso = `${y}-${m}-${d}`;
      return isValidIsoDate(iso) ? iso : '';
    }
  }
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const iso = `${toCeYear(Number(isoMatch[1]))}-${String(Number(isoMatch[2])).padStart(2, '0')}-${String(Number(isoMatch[3])).padStart(2, '0')}`;
    return isValidIsoDate(iso) ? iso : '';
  }
  const dmyMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (dmyMatch) {
    const iso = `${toCeYear(Number(dmyMatch[3]))}-${String(Number(dmyMatch[2])).padStart(2, '0')}-${String(Number(dmyMatch[1])).padStart(2, '0')}`;
    return isValidIsoDate(iso) ? iso : '';
  }
  return '';
}

const ACCOUNT_BY_CODE = new Map<string, OfficialAccountDefinition>();
const ACCOUNT_BY_COMPACT_CODE = new Map<string, OfficialAccountDefinition>();
OFFICIAL_ACCOUNTS.forEach((acc) => {
  ACCOUNT_BY_CODE.set(acc.code.toLowerCase(), acc);
  ACCOUNT_BY_COMPACT_CODE.set(acc.code.replace(/[^a-zA-Z0-9]/g, '').toLowerCase(), acc);
});

function matchOfficialAccount(
  codeRaw: string,
  nameRaw: string
): OfficialAccountDefinition | null {
  const codeClean = codeRaw.trim().toLowerCase();
  if (codeClean) {
    const exact = ACCOUNT_BY_CODE.get(codeClean);
    if (exact) return exact;
    const compact = ACCOUNT_BY_COMPACT_CODE.get(codeClean.replace(/[^a-zA-Z0-9]/g, ''));
    if (compact) return compact;
    const prefixMatch = OFFICIAL_ACCOUNTS.find((a) =>
      codeClean.includes(a.code.toLowerCase())
    );
    if (prefixMatch) return prefixMatch;
  }

  const nameClean = nameRaw.trim().toLowerCase();
  if (nameClean) {
    const exactName = OFFICIAL_ACCOUNTS.find((a) => a.name.toLowerCase() === nameClean);
    if (exactName) return exactName;
    const partialName = OFFICIAL_ACCOUNTS.find(
      (a) =>
        nameClean.includes(a.name.toLowerCase()) ||
        (nameClean.length >= 6 && a.name.toLowerCase().includes(nameClean))
    );
    if (partialName) return partialName;
  }

  return null;
}

type FieldKey =
  | 'docNumber'
  | 'recordDate'
  | 'accountCode'
  | 'accountName'
  | 'debtorName'
  | 'hnOrRef'
  | 'openingBalance'
  | 'amount'
  | 'paidAmount'
  | 'closingBalance'
  | 'dueDate'
  | 'note'
  | 'receiptNumber'
  | 'paymentMethod';

const HEADER_ALIASES: Record<FieldKey, string[]> = {
  docNumber: ['เลขที่เอกสาร', 'เลขที่', 'docnumber', 'docno', 'documentno', 'invno', 'invoiceno'],
  recordDate: ['วันที่บันทึก', 'วันที่', 'วันที่ตั้งหนี้', 'recorddate', 'date', 'postingdate'],
  accountCode: ['รหัสบัญชี', 'รหัสสิทธิ', 'รหัสลูกหนี้', 'accountcode', 'code', 'acccode'],
  accountName: ['ชื่อสิทธิ', 'ประเภทสิทธิ', 'ชื่อบัญชี', 'รายการสิทธิลูกหนี้', 'รายการ', 'accountname'],
  debtorName: ['ชื่อลูกหนี้', 'ชื่อรายการ', 'รายละเอียด', 'ลูกหนี้', 'debtorname', 'name', 'description'],
  hnOrRef: ['hnstatement', 'hnref', 'hn', 'ref', 'statement', 'เลขที่อ้างอิง', 'อ้างอิง', 'hnorref'],
  openingBalance: ['ยอดลูกหนี้ยกมา', 'ยอดยกมา', 'ลูกหนี้ยกมา', 'ยกมา', 'openingbalance', 'opening'],
  amount: [
    'ยอดลูกหนี้ของเดือน',
    'ลูกหนี้เดือนนี้',
    'รายได้ตั้งหนี้ในเดือน',
    'ยอดตั้งหนี้',
    'จำนวนเงิน',
    'ยอดเงิน',
    'รายได้เดือน',
    'amount',
    'monthlynew',
  ],
  paidAmount: [
    'ยอดรับชำระระหว่างเดือน',
    'รับชำระระหว่างเดือน',
    'รับชำระแล้ว',
    'ยอดรับชำระ',
    'รับชำระ',
    'ชำระแล้ว',
    'paidamount',
    'paid',
  ],
  closingBalance: [
    'ยอดลูกหนี้ยกไป',
    'คงเหลือยกไป',
    'ยอดยกไป',
    'ยกไป',
    'closingbalance',
    'closing',
  ],
  dueDate: ['วันครบกำหนด', 'ครบกำหนด', 'duedate', 'due'],
  note: ['หมายเหตุ', 'note', 'remark', 'remarks'],
  receiptNumber: ['เลขที่ใบเสร็จ', 'ใบเสร็จ', 'receiptnumber', 'receiptno', 'receipt'],
  paymentMethod: ['ช่องทางชำระ', 'วิธีชำระ', 'paymentmethod', 'method'],
};

function detectColumnMap(headers: string[]): Partial<Record<FieldKey, number>> {
  const map: Partial<Record<FieldKey, number>> = {};
  const normalizedHeaders = headers.map((h) => normalizeKey(h));

  (Object.keys(HEADER_ALIASES) as FieldKey[]).forEach((field) => {
    const aliases = HEADER_ALIASES[field];
    const exactIdx = normalizedHeaders.findIndex((h) =>
      aliases.some((alias) => h === alias)
    );
    if (exactIdx !== -1) {
      map[field] = exactIdx;
      return;
    }
    const partialIdx = normalizedHeaders.findIndex(
      (h) => h.length > 0 && aliases.some((alias) => h.includes(alias))
    );
    if (partialIdx !== -1) {
      map[field] = partialIdx;
    }
  });

  return map;
}

function buildSummaryResult(
  fileName: string,
  fileKind: 'pdf' | 'spreadsheet',
  detectedMonth: string | null,
  rows: ParsedLedgerRow[],
  printedGrandTotal?: PrintedTotals | null
): ParseLedgerResult {
  const validRows = rows.filter((r) => r.valid);
  return {
    fileName,
    fileKind,
    detectedMonth,
    rows,
    totalRows: rows.length,
    validCount: validRows.length,
    invalidCount: rows.length - validRows.length,
    totalOpening: Number(validRows.reduce((s, r) => s + r.openingBalance, 0).toFixed(2)),
    totalAmount: Number(validRows.reduce((s, r) => s + r.amount, 0).toFixed(2)),
    totalPaid: Number(validRows.reduce((s, r) => s + r.paidAmount, 0).toFixed(2)),
    totalClosing: Number(validRows.reduce((s, r) => s + r.closingBalance, 0).toFixed(2)),
    printedGrandTotal: printedGrandTotal ?? null,
  };
}

function normalizeParenthesizedNewAmount(
  opening: number,
  monthlyNewObj: { value: number; wasParenthesized: boolean },
  paid: number,
  closing: number | null
): number {
  let monthlyNew = monthlyNewObj.value;
  // Hospital Excel sheets sometimes format a positive debit as "(26,359.00)" while closing is +26,359.00
  if (
    monthlyNewObj.wasParenthesized &&
    monthlyNew < 0 &&
    closing !== null &&
    closing >= 0 &&
    Math.abs(opening + Math.abs(monthlyNew) - paid - closing) < 0.05
  ) {
    monthlyNew = Math.abs(monthlyNew);
  }
  return Math.max(0, Number(monthlyNew.toFixed(2)));
}

const MONEY_TOKEN_REGEX = /^\(?-?\d{1,3}(?:,\d{3})*(?:\.\d{2})\)?$|^\(?-?\d+\.\d{2}\)?$/;
const ACCOUNT_CODE_REGEX = /\b(110205010[12]\.\d{3})\b/;

async function parseHospitalPdfBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  targetMonth: string,
  forceTargetMonth: boolean
): Promise<ParseLedgerResult> {
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;

  let detectedMonth: string | null = null;
  const allItems: { p: number; x: number; endX: number; y: number; str: string }[] = [];
  const allCodeRows: { p: number; y: number; code: string }[] = [];
  const seenCodeRow = new Set<string>();

  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const pageItems: { p: number; x: number; endX: number; y: number; str: string }[] = [];

    for (const rawItem of content.items) {
      if (!('str' in rawItem)) continue;
      const str = rawItem.str.trim();
      if (!str) continue;
      const x = rawItem.transform[4];
      const width = (rawItem as { width?: number }).width || 0;
      const y = rawItem.transform[5];
      const entry = { p, x, endX: x + width, y, str };
      pageItems.push(entry);
      allItems.push(entry);

      const codeMatch = str.match(ACCOUNT_CODE_REGEX);
      if (codeMatch && !seenCodeRow.has(codeMatch[1])) {
        seenCodeRow.add(codeMatch[1]);
        allCodeRows.push({ p, y, code: codeMatch[1] });
      }
    }

    if (p === 1) {
      const topText = pageItems
        .sort((a, b) => b.y - a.y || a.x - b.x)
        .slice(0, 40)
        .map((i) => i.str)
        .join(' ');
      detectedMonth = detectThaiMonthFromText(topText);
    }
  }

  // Fallback month detection from filename (e.g., "สรุปทะเบียนคุมลูกหนี้ พ.ย.69.pdf")
  if (!detectedMonth) {
    detectedMonth = detectThaiMonthFromText(fileName);
  }

  const effectiveMonth = forceTargetMonth
    ? targetMonth
    : detectedMonth || targetMonth;
  const ymShort = effectiveMonth.slice(2, 4) + effectiveMonth.slice(5, 7);

  // Calibrate the 4 right-aligned numeric column anchors directly from rows containing all 4 numbers
  const sampleCenters = [451, 538, 625, 713];
  const colEndSamples: [number[], number[], number[], number[]] = [[], [], [], []];

  const rowItemsList = allCodeRows.map((row) => {
    const items = allItems.filter((it) => {
      if (it.p !== row.p || Math.abs(it.y - row.y) > 8) return false;
      // Assign each item strictly to its vertically nearest code row so adjacent rows never bleed
      let bestDy = Math.abs(it.y - row.y);
      for (const other of allCodeRows) {
        if (other.p !== it.p) continue;
        const dy = Math.abs(it.y - other.y);
        if (dy < bestDy) {
          return false;
        }
      }
      return true;
    });
    const nums = items
      .filter((i) => MONEY_TOKEN_REGEX.test(i.str.replace(/\s+/g, '')))
      .sort((a, b) => a.endX - b.endX);
    if (nums.length === 4) {
      nums.forEach((n, idx) => colEndSamples[idx].push(n.endX));
    }
    return { row, items };
  });

  const avg = (arr: number[], fallback: number) =>
    arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : fallback;

  const colAnchors = [
    avg(colEndSamples[0], sampleCenters[0]),
    avg(colEndSamples[1], sampleCenters[1]),
    avg(colEndSamples[2], sampleCenters[2]),
    avg(colEndSamples[3], sampleCenters[3]),
  ];

  const nearestColumn = (pos: number): number => {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < colAnchors.length; i += 1) {
      const d = Math.abs(pos - colAnchors[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const rows: ParsedLedgerRow[] = [];

  for (const { row, items } of rowItemsList) {
    const matched = matchOfficialAccount(row.code, row.code);
    if (!matched) continue;

    const values: ({ value: number; wasParenthesized: boolean } | null)[] = [
      null,
      null,
      null,
      null,
    ];
    let noteText = '';

    for (const item of items) {
      const compact = item.str.replace(/\s+/g, '');
      if (MONEY_TOKEN_REGEX.test(compact)) {
        const colIdx = nearestColumn(item.endX);
        values[colIdx] = parseNumberWithSign(compact);
      } else if (item.x > colAnchors[3] + 8) {
        noteText = `${noteText} ${item.str}`.trim();
      }
    }

    const opening = Math.max(0, values[0]?.value ?? 0);
    const paid = Math.max(0, values[2]?.value ?? 0);
    const closingRaw = values[3]?.value ?? null;
    const rawNewObj = values[1] ?? { value: 0, wasParenthesized: false };
    const monthlyNew = normalizeParenthesizedNewAmount(opening, rawNewObj, paid, closingRaw);
    const closing = Number((opening + monthlyNew - paid).toFixed(2));

    // Skip all-zero accounts (same behavior as official October 2569 import!)
    if (opening === 0 && monthlyNew === 0 && paid === 0 && (closingRaw ?? 0) === 0) {
      continue;
    }

    const day = Math.min(28, 2 + ((matched.seq * 3) % 26));
    const recordDate = clampDateToMonth(effectiveMonth, day);
    const thaiMonthLabel = formatThaiMonth(effectiveMonth);
    const note = (noteText || matched.defaultNote || `นำเข้าจากไฟล์ PDF ${thaiMonthLabel}`).slice(
      0,
      300
    );

    const hnOrRef = `ยกมา ${opening.toLocaleString('en-US', {
      minimumFractionDigits: 2,
    })} | เดือน ${monthlyNew.toLocaleString('en-US', {
      minimumFractionDigits: 2,
    })}`.slice(0, 100);

    rows.push({
      rowIndex: matched.seq,
      docNumber: `AR-${ymShort}-${String(matched.seq).padStart(3, '0')}`,
      recordDate,
      fiscalMonth: effectiveMonth,
      accountCode: matched.code,
      accountName: matched.name,
      groupCode: matched.groupCode,
      debtorName: `${matched.name} (${thaiMonthLabel})`.slice(0, 200),
      hnOrRef,
      openingBalance: opening,
      amount: monthlyNew,
      paidAmount: paid,
      closingBalance: closing,
      dueDate: '',
      note,
      receiptNumber: `RC-${ymShort}-${String(matched.seq).padStart(3, '0')}`,
      paymentMethod:
        note.includes('ภายในกรมเดียวกัน')
          ? 'หักกลบลบหนี้ / E-Claim'
          : 'โอนผ่านธนาคาร (KTB)',
      valid: true,
    });
  }

  if (rows.length === 0) {
    throw new Error(
      'ไม่พบรหัสบัญชีลูกหนี้ 52 รหัสในไฟล์ PDF นี้ (หากเป็นไฟล์สแกนรูปภาพ กรุณานำเข้าเป็นไฟล์ Excel หรือ CSV แทน)'
    );
  }

  // Extract the printed grand total ("รวมทั้งหมด") if present so we can alert on Excel SUM mismatches
  let printedGrandTotal: PrintedTotals | null = null;
  const grandTotalLabel = allItems.find(
    (it) => normalizeThaiPdfText(it.str).replace(/\s+/g, '') === 'รวมทั้งหมด'
  );
  if (grandTotalLabel) {
    const gtNums = allItems
      .filter(
        (it) =>
          it.p === grandTotalLabel.p &&
          Math.abs(it.y - grandTotalLabel.y) <= 8 &&
          MONEY_TOKEN_REGEX.test(it.str.replace(/\s+/g, ''))
      )
      .sort((a, b) => a.endX - b.endX);
    if (gtNums.length >= 4) {
      const gtVals = [0, 0, 0, 0];
      gtNums.forEach((it) => {
        gtVals[nearestColumn(it.endX)] = parseNumber(it.str.replace(/\s+/g, ''));
      });
      printedGrandTotal = {
        opening: gtVals[0],
        monthlyNew: gtVals[1],
        paid: gtVals[2],
        closing: gtVals[3],
      };
    }
  }

  rows.sort((a, b) => a.rowIndex - b.rowIndex);
  return buildSummaryResult(fileName, 'pdf', detectedMonth, rows, printedGrandTotal);
}

export async function parseLedgerImportFile(
  file: File,
  targetMonth: string,
  forceTargetMonth: boolean
): Promise<ParseLedgerResult> {
  const lowerName = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (lowerName.endsWith('.pdf') || file.type === 'application/pdf') {
    return parseHospitalPdfBuffer(buffer, file.name, targetMonth, forceTargetMonth);
  }

  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('ไม่พบชีตข้อมูลในไฟล์ที่เลือก');
  }

  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (matrix.length < 2) {
    throw new Error('ไฟล์ไม่มีข้อมูลเพียงพอ (ต้องมีแถวหัวตารางและอย่างน้อย 1 รายการ)');
  }

  // Try detecting Thai month from top title rows or file name
  const topTitleText = matrix
    .slice(0, 8)
    .map((r) => (r || []).map((c) => normalizeText(c)).join(' '))
    .join(' ');
  const detectedMonth =
    detectThaiMonthFromText(topTitleText) || detectThaiMonthFromText(file.name);

  // Locate header row within first 12 rows
  let headerRowIdx = 0;
  let bestScore = -1;
  let bestMap: Partial<Record<FieldKey, number>> = {};

  for (let i = 0; i < Math.min(12, matrix.length); i += 1) {
    const candidateHeaders = (matrix[i] || []).map((cell) => normalizeText(cell));
    const map = detectColumnMap(candidateHeaders);
    const score = Object.keys(map).length;
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = i;
      bestMap = map;
    }
  }

  if (bestMap.accountCode === undefined && bestMap.accountName === undefined) {
    throw new Error(
      'ไม่พบคอลัมน์ "รหัสบัญชี" หรือ "รายการ" ในไฟล์ กรุณาดาวน์โหลดไฟล์แม่แบบเพื่อดูรูปแบบที่รองรับ'
    );
  }
  if (
    bestMap.amount === undefined &&
    bestMap.openingBalance === undefined &&
    bestMap.closingBalance === undefined
  ) {
    throw new Error(
      'ไม่พบคอลัมน์ยอดเงิน ("ยอดลูกหนี้ของเดือน" / "ยอดลูกหนี้ยกมา") ในไฟล์ กรุณาดาวน์โหลดไฟล์แม่แบบ'
    );
  }

  const effectiveFallbackMonth = forceTargetMonth
    ? targetMonth
    : detectedMonth || targetMonth;
  const rows: ParsedLedgerRow[] = [];
  let printedGrandTotal: PrintedTotals | null = null;

  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const rawRow = matrix[r] || [];
    const getCell = (field: FieldKey) => {
      const idx = bestMap[field];
      return idx !== undefined ? rawRow[idx] : '';
    };

    const rowJoined = rawRow.map((c) => normalizeText(c)).join(' ');
    const rowCompact = normalizeThaiPdfText(rowJoined).replace(/\s+/g, '');

    const rawCodeCell = normalizeText(getCell('accountCode'));
    const accNameRaw = normalizeText(getCell('accountName'));
    const debtorNameRaw = normalizeText(getCell('debtorName'));
    const openingRaw = Math.max(0, parseNumber(getCell('openingBalance')));
    const newObj = parseNumberWithSign(getCell('amount'));
    const paidRaw = Math.max(0, parseNumber(getCell('paidAmount')));
    const closingColVal =
      bestMap.closingBalance !== undefined ? parseNumber(getCell('closingBalance')) : null;
    const monthlyNewRaw = normalizeParenthesizedNewAmount(
      openingRaw,
      newObj,
      paidRaw,
      closingColVal
    );

    // Capture printed grand total row ("รวมทั้งหมด") before skipping summary rows
    if (rowCompact.includes('รวมทั้งหมด')) {
      printedGrandTotal = {
        opening: openingRaw,
        monthlyNew: monthlyNewRaw,
        paid: paidRaw,
        closing: closingColVal ?? Number((openingRaw + monthlyNewRaw - paidRaw).toFixed(2)),
      };
      continue;
    }

    // Skip signatory / footer / group header / subtotal / blank rows
    if (
      rowCompact.includes('ผู้รายงาน') ||
      rowCompact.includes('ผู้ตรวจสอบ') ||
      rowCompact.includes('ผู้รับรอง') ||
      rowCompact.includes('ตำแหน่ง') ||
      rowCompact.includes('รหัส110205010')
    ) {
      continue;
    }

    // Support combined "รายการ" cell such as "1102050101.102 ลูกหนี้ค่าสิ่งส่งตรวจหน่วยงานภาครัฐ"
    const embeddedCodeMatch =
      rawCodeCell.match(ACCOUNT_CODE_REGEX) ||
      accNameRaw.match(ACCOUNT_CODE_REGEX) ||
      debtorNameRaw.match(ACCOUNT_CODE_REGEX);
    const codeRaw = rawCodeCell || (embeddedCodeMatch ? embeddedCodeMatch[1] : '');

    if (!codeRaw && !debtorNameRaw && openingRaw === 0 && monthlyNewRaw === 0 && paidRaw === 0) {
      continue;
    }
    if (
      debtorNameRaw.startsWith('รวม') ||
      accNameRaw.startsWith('รวม') ||
      codeRaw.startsWith('รวม')
    ) {
      continue;
    }
    // Skip pure zero summary rows when using the 4-column summary format
    if (
      bestMap.openingBalance !== undefined &&
      openingRaw === 0 &&
      monthlyNewRaw === 0 &&
      paidRaw === 0 &&
      (closingColVal ?? 0) === 0
    ) {
      continue;
    }

    const cleanedAccName = accNameRaw.replace(ACCOUNT_CODE_REGEX, '').trim();
    const cleanedDebtorName = debtorNameRaw.replace(ACCOUNT_CODE_REGEX, '').trim();
    const matched = matchOfficialAccount(codeRaw, cleanedAccName || cleanedDebtorName);
    const rawDate = parseSpreadsheetDate(getCell('recordDate'), effectiveFallbackMonth);
    const finalDate = forceTargetMonth
      ? clampDateToMonth(targetMonth, Number(rawDate.slice(8, 10)) || 1)
      : rawDate;
    const finalMonth = forceTargetMonth ? targetMonth : finalDate.slice(0, 7);
    const ymShort = finalMonth.slice(2, 4) + finalMonth.slice(5, 7);
    const finalDue = findOptionalDate(getCell('dueDate'));

    const docNumber =
      normalizeText(getCell('docNumber')) ||
      `AR-${ymShort}-${String(matched?.seq || rows.length + 1).padStart(3, '0')}`;
    const debtorName =
      cleanedDebtorName ||
      (matched ? `${matched.name} (${formatThaiMonth(finalMonth)})` : cleanedAccName || '-');
    const hnOrRefInput = normalizeText(getCell('hnOrRef'));
    const hnOrRef =
      openingRaw > 0 || bestMap.openingBalance !== undefined
        ? `ยกมา ${openingRaw.toLocaleString('en-US', {
            minimumFractionDigits: 2,
          })} | เดือน ${monthlyNewRaw.toLocaleString('en-US', {
            minimumFractionDigits: 2,
          })}`
        : hnOrRefInput;

    const note = normalizeText(getCell('note')) || matched?.defaultNote || '';
    const receiptNumber =
      normalizeText(getCell('receiptNumber')) ||
      `RC-${ymShort}-${String(matched?.seq || rows.length + 1).padStart(3, '0')}`;
    const paymentMethod =
      normalizeText(getCell('paymentMethod')) ||
      (note.includes('ภายในกรมเดียวกัน')
        ? 'หักกลบลบหนี้ / E-Claim'
        : 'โอนผ่านธนาคาร (KTB)');

    const totalReceivable = Number((openingRaw + monthlyNewRaw).toFixed(2));
    const computedClosing = Number((totalReceivable - paidRaw).toFixed(2));

    let valid = true;
    let error: string | undefined;

    if (!matched) {
      valid = false;
      error = codeRaw
        ? `ไม่พบรหัสบัญชี "${codeRaw}" ในผังบัญชี 52 รหัส`
        : 'ไม่สามารถจับคู่รหัสบัญชี 52 รหัสได้';
    } else if (totalReceivable <= 0 && paidRaw <= 0) {
      valid = false;
      error = 'ยอดยกมา/ยอดเดือนนี้ต้องมากกว่า 0';
    } else if (!isValidIsoDate(finalDate)) {
      valid = false;
      error = 'รูปแบบวันที่ไม่ถูกต้อง';
    } else if (paidRaw > totalReceivable + 0.01) {
      valid = false;
      error = 'ยอดรับชำระมากกว่ายอดรวม (ยกมา + ของเดือน)';
    }

    rows.push({
      rowIndex: matched?.seq || r + 1,
      docNumber: docNumber.slice(0, 60),
      recordDate: finalDate,
      fiscalMonth: finalMonth,
      accountCode: matched?.code || codeRaw,
      accountName: matched?.name || cleanedAccName || '-',
      groupCode: matched?.groupCode || '',
      debtorName: debtorName.slice(0, 200),
      hnOrRef: hnOrRef.slice(0, 100),
      openingBalance: openingRaw,
      amount: monthlyNewRaw,
      paidAmount: paidRaw,
      closingBalance: computedClosing,
      dueDate: finalDue,
      note: note.slice(0, 300),
      receiptNumber: receiptNumber.slice(0, 80),
      paymentMethod: paymentMethod.slice(0, 80),
      valid,
      error,
    });
  }

  return buildSummaryResult(file.name, 'spreadsheet', detectedMonth, rows, printedGrandTotal);
}

export function downloadDebtorImportTemplate(
  targetMonth: string,
  format: 'xlsx' | 'csv' = 'xlsx',
  initialOpeningByCode?: Record<string, number>
): void {
  const thaiMonth = formatThaiMonth(targetMonth);
  const prevEnd = getPrevMonthEndLabel(targetMonth).replace('.', ' ');
  const currEnd = getCurrentMonthEndLabel(targetMonth);

  const g1Accounts = OFFICIAL_ACCOUNTS.filter((a) => a.groupCode === '1102050101');
  const g2Accounts = OFFICIAL_ACCOUNTS.filter((a) => a.groupCode === '1102050102');

  const sheetRows: (string | number)[][] = [
    ['รายงานสรุปการเรียกเก็บลูกหนี้และยอดคงเหลือลูกหนี้แต่ละสิทธิ'],
    [`ประจำเดือน ${thaiMonth}`],
    ['งานประกันสุขภาพฯ โรงพยาบาลสังขละบุรี จังหวัดกาญจนบุรี'],
    [],
    [
      'ลำดับ',
      'รหัสบัญชี',
      'รายการ',
      `ยอดลูกหนี้ยกมา ณ ${prevEnd}`,
      'ยอดลูกหนี้ของเดือน',
      'ยอดรับชำระระหว่างเดือน',
      `ยอดลูกหนี้ยกไป ณ ${currEnd}`,
      'หมายเหตุ',
    ],
    [GROUP_1_LABEL],
  ];

  // Track 1-based Excel row indices for live formulas
  const g1StartRow = sheetRows.length + 1;
  g1Accounts.forEach((acc) => {
    const opening = Number((initialOpeningByCode?.[acc.code] ?? 0).toFixed(2));
    sheetRows.push([
      acc.seq,
      acc.code,
      acc.name,
      opening,
      0,
      0,
      opening,
      acc.defaultNote || '',
    ]);
  });
  const g1EndRow = sheetRows.length;
  const g1OpeningTotal = g1Accounts.reduce(
    (s, a) => s + Number((initialOpeningByCode?.[a.code] ?? 0).toFixed(2)),
    0
  );
  const g1SubtotalRow = sheetRows.length + 1;
  sheetRows.push([
    '',
    '',
    'รวม',
    Number(g1OpeningTotal.toFixed(2)),
    0,
    0,
    Number(g1OpeningTotal.toFixed(2)),
    '',
  ]);

  sheetRows.push([GROUP_2_LABEL]);
  const g2StartRow = sheetRows.length + 1;
  g2Accounts.forEach((acc) => {
    const opening = Number((initialOpeningByCode?.[acc.code] ?? 0).toFixed(2));
    sheetRows.push([
      acc.seq,
      acc.code,
      acc.name,
      opening,
      0,
      0,
      opening,
      acc.defaultNote || '',
    ]);
  });
  const g2EndRow = sheetRows.length;
  const g2OpeningTotal = g2Accounts.reduce(
    (s, a) => s + Number((initialOpeningByCode?.[a.code] ?? 0).toFixed(2)),
    0
  );
  const g2SubtotalRow = sheetRows.length + 1;
  sheetRows.push([
    '',
    '',
    'รวม',
    Number(g2OpeningTotal.toFixed(2)),
    0,
    0,
    Number(g2OpeningTotal.toFixed(2)),
    '',
  ]);

  const grandTotalRow = sheetRows.length + 1;
  sheetRows.push([
    '',
    '',
    'รวมทั้งหมด',
    Number((g1OpeningTotal + g2OpeningTotal).toFixed(2)),
    0,
    0,
    Number((g1OpeningTotal + g2OpeningTotal).toFixed(2)),
    '',
  ]);

  // Blank row + official 3-signatory block matching the sample PDF
  sheetRows.push([]);
  sheetRows.push([
    '',
    '',
    DEFAULT_SIGNOFF_NAMES.reporterName,
    '',
    DEFAULT_SIGNOFF_NAMES.verifierName,
    '',
    DEFAULT_SIGNOFF_NAMES.directorName,
    '',
  ]);
  sheetRows.push([
    '',
    '',
    `ตำแหน่ง ${DEFAULT_SIGNOFF_NAMES.reporterTitle}`,
    '',
    `ตำแหน่ง ${DEFAULT_SIGNOFF_NAMES.verifierTitle}`,
    '',
    `ตำแหน่ง ${DEFAULT_SIGNOFF_NAMES.directorTitle}`,
    '',
  ]);
  sheetRows.push([
    '',
    '',
    'ผู้รายงาน',
    '',
    'ผู้ตรวจสอบ',
    '',
    DEFAULT_SIGNOFF_NAMES.directorSubtitle,
    '',
  ]);

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);

  // Merge title and group header rows
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 7 } },
    { s: { r: 5, c: 0 }, e: { r: 5, c: 7 } },
    { s: { r: g1SubtotalRow, c: 0 }, e: { r: g1SubtotalRow, c: 7 } },
  ];

  // Attach Excel formulas for closing balances, group subtotals, and grand total
  if (format === 'xlsx') {
    for (let r = g1StartRow; r <= g1EndRow; r += 1) {
      ws[`G${r}`] = { t: 'n', f: `D${r}+E${r}-F${r}`, v: ws[`D${r}`]?.v ?? 0 };
    }
    ['D', 'E', 'F', 'G'].forEach((col) => {
      ws[`${col}${g1SubtotalRow}`] = {
        t: 'n',
        f: `SUM(${col}${g1StartRow}:${col}${g1EndRow})`,
        v: ws[`${col}${g1SubtotalRow}`]?.v ?? 0,
      };
    });
    for (let r = g2StartRow; r <= g2EndRow; r += 1) {
      ws[`G${r}`] = { t: 'n', f: `D${r}+E${r}-F${r}`, v: ws[`D${r}`]?.v ?? 0 };
    }
    ['D', 'E', 'F', 'G'].forEach((col) => {
      ws[`${col}${g2SubtotalRow}`] = {
        t: 'n',
        f: `SUM(${col}${g2StartRow}:${col}${g2EndRow})`,
        v: ws[`${col}${g2SubtotalRow}`]?.v ?? 0,
      };
      ws[`${col}${grandTotalRow}`] = {
        t: 'n',
        f: `${col}${g1SubtotalRow}+${col}${g2SubtotalRow}`,
        v: ws[`${col}${grandTotalRow}`]?.v ?? 0,
      };
    });
    // Format money columns cleanly as #,##0.00
    for (let r = g1StartRow; r <= grandTotalRow; r += 1) {
      if (r === g1SubtotalRow + 1) continue; // group 2 header row
      ['D', 'E', 'F', 'G'].forEach((col) => {
        const cell = ws[`${col}${r}`];
        if (cell && cell.t === 'n') {
          cell.z = '#,##0.00';
        }
      });
    }
  }

  ws['!cols'] = [
    { wch: 7 },
    { wch: 18 },
    { wch: 52 },
    { wch: 22 },
    { wch: 20 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'สรุปทะเบียนคุมลูกหนี้');

  if (format === 'csv') {
    const csv = '\uFEFF' + XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `รายงานสรุปลูกหนี้52สิทธิ_${targetMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  XLSX.writeFile(wb, `รายงานสรุปลูกหนี้52สิทธิ_${targetMonth}.xlsx`);
}
