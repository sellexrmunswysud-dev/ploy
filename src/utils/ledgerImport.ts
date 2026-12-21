import * as XLSX from 'xlsx';
import { OFFICIAL_ACCOUNTS } from '../data/officialAccounts';
import { OfficialAccountDefinition } from '../types';
import { formatThaiMonth } from './formatters';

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
  amount: number;
  paidAmount: number;
  dueDate: string;
  note: string;
  receiptNumber: string;
  paymentMethod: string;
  valid: boolean;
  error?: string;
}

export interface ParseLedgerResult {
  fileName: string;
  rows: ParsedLedgerRow[];
  totalRows: number;
  validCount: number;
  invalidCount: number;
  totalAmount: number;
  totalPaid: number;
}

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

function parseNumber(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Number(value.toFixed(2)) : 0;
  }
  const cleaned = String(value ?? '')
    .replace(/[฿,\s]/g, '')
    .replace(/บาท/g, '')
    .trim();
  if (!cleaned || cleaned === '-') return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
}

function toCeYear(year: number): number {
  if (year >= 2400) return year - 543;
  if (year >= 40 && year <= 99) return 1957 + year; // e.g., 69 -> 2026
  if (year >= 0 && year < 40) return 2000 + year;
  return year;
}

function isValidIsoDate(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = d.split('-').map(Number);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || day < 1 || day > 31) return false;
  return true;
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

  // YYYY-MM-DD or YYYY/MM/DD (also handles Buddhist year 2569-11-05)
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const y = toCeYear(Number(isoMatch[1]));
    const m = String(Number(isoMatch[2])).padStart(2, '0');
    const d = String(Number(isoMatch[3])).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;
    if (isValidIsoDate(iso)) return iso;
  }

  // DD/MM/YYYY or DD-MM-YYYY (common Thai format)
  const dmyMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (dmyMatch) {
    const d = String(Number(dmyMatch[1])).padStart(2, '0');
    const m = String(Number(dmyMatch[2])).padStart(2, '0');
    const y = toCeYear(Number(dmyMatch[3]));
    const iso = `${y}-${m}-${d}`;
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
  | 'amount'
  | 'paidAmount'
  | 'dueDate'
  | 'note'
  | 'receiptNumber'
  | 'paymentMethod';

const HEADER_ALIASES: Record<FieldKey, string[]> = {
  docNumber: ['เลขที่เอกสาร', 'เลขที่', 'docnumber', 'docno', 'documentno', 'invno', 'invoiceno'],
  recordDate: ['วันที่บันทึก', 'วันที่', 'วันที่ตั้งหนี้', 'recorddate', 'date', 'postingdate'],
  accountCode: ['รหัสบัญชี', 'รหัสสิทธิ', 'รหัสลูกหนี้', 'accountcode', 'code', 'acccode'],
  accountName: ['ชื่อสิทธิ', 'ประเภทสิทธิ', 'ชื่อบัญชี', 'รายการ', 'accountname'],
  debtorName: ['ชื่อลูกหนี้', 'ชื่อรายการ', 'รายละเอียด', 'ลูกหนี้', 'debtorname', 'name', 'description'],
  hnOrRef: ['hnstatement', 'hnref', 'hn', 'ref', 'statement', 'เลขที่อ้างอิง', 'อ้างอิง', 'hnorref'],
  amount: [
    'ยอดตั้งหนี้',
    'จำนวนเงิน',
    'ยอดลูกหนี้ของเดือน',
    'ลูกหนี้เดือนนี้',
    'ยอดเงิน',
    'รายได้เดือน',
    'amount',
    'total',
  ],
  paidAmount: [
    'รับชำระแล้ว',
    'ยอดรับชำระ',
    'ยอดรับชำระระหว่างเดือน',
    'รับชำระ',
    'ชำระแล้ว',
    'paidamount',
    'paid',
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
    // Exact alias match first
    const exactIdx = normalizedHeaders.findIndex((h) =>
      aliases.some((alias) => h === alias)
    );
    if (exactIdx !== -1) {
      map[field] = exactIdx;
      return;
    }
    // Partial alias match
    const partialIdx = normalizedHeaders.findIndex(
      (h) => h.length > 0 && aliases.some((alias) => h.includes(alias))
    );
    if (partialIdx !== -1) {
      map[field] = partialIdx;
    }
  });

  return map;
}

export async function parseLedgerImportFile(
  file: File,
  targetMonth: string,
  forceTargetMonth: boolean
): Promise<ParseLedgerResult> {
  const buffer = await file.arrayBuffer();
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

  // Locate header row within first 8 rows (in case hospital Excel sheets have title rows above)
  let headerRowIdx = 0;
  let bestScore = -1;
  let bestMap: Partial<Record<FieldKey, number>> = {};

  for (let i = 0; i < Math.min(8, matrix.length); i += 1) {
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
      'ไม่พบคอลัมน์ "รหัสบัญชี" หรือ "ชื่อสิทธิ" ในไฟล์ กรุณาดาวน์โหลดไฟล์แม่แบบเพื่อดูรูปแบบที่รองรับ'
    );
  }
  if (bestMap.amount === undefined) {
    throw new Error(
      'ไม่พบคอลัมน์ "ยอดตั้งหนี้" หรือ "จำนวนเงิน" ในไฟล์ กรุณาดาวน์โหลดไฟล์แม่แบบเพื่อดูรูปแบบที่รองรับ'
    );
  }

  const ymShort = targetMonth.slice(2, 4) + targetMonth.slice(5, 7);
  const rows: ParsedLedgerRow[] = [];

  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const rawRow = matrix[r] || [];
    const getCell = (field: FieldKey) => {
      const idx = bestMap[field];
      return idx !== undefined ? rawRow[idx] : '';
    };

    const codeRaw = normalizeText(getCell('accountCode'));
    const accNameRaw = normalizeText(getCell('accountName'));
    const debtorNameRaw = normalizeText(getCell('debtorName'));
    const amountRaw = parseNumber(getCell('amount'));
    const paidRaw = Math.max(0, parseNumber(getCell('paidAmount')));

    // Skip empty / summary / header-repeat rows gracefully
    if (!codeRaw && !debtorNameRaw && amountRaw === 0) continue;
    if (
      debtorNameRaw.startsWith('รวม') ||
      accNameRaw.startsWith('รวม') ||
      codeRaw.startsWith('รวม') ||
      accNameRaw.includes('รหัส 110205010')
    ) {
      continue;
    }

    const matched = matchOfficialAccount(codeRaw, accNameRaw || debtorNameRaw);
    const rawDate = parseSpreadsheetDate(getCell('recordDate'), targetMonth);
    const [ty, tm] = targetMonth.split('-').map(Number);
    const maxDay = new Date(ty, tm, 0).getDate();
    const clampedDay = String(Math.min(Number(rawDate.slice(8, 10)) || 1, maxDay)).padStart(2, '0');
    const finalDate = forceTargetMonth
      ? `${targetMonth}-${clampedDay}`
      : rawDate;
    const finalMonth = forceTargetMonth ? targetMonth : finalDate.slice(0, 7);
    const finalDue = findOptionalDate(getCell('dueDate'));

    const docNumber =
      normalizeText(getCell('docNumber')) ||
      `AR-${finalMonth.slice(2, 4)}${finalMonth.slice(5, 7)}-${String(rows.length + 1).padStart(3, '0')}`;
    const debtorName =
      debtorNameRaw ||
      (matched ? `${matched.name} (${formatThaiMonth(finalMonth)})` : accNameRaw || '-');
    const hnOrRef = normalizeText(getCell('hnOrRef'));
    const note = normalizeText(getCell('note'));
    const receiptNumber =
      normalizeText(getCell('receiptNumber')) || `RC-${ymShort}-${String(rows.length + 1).padStart(3, '0')}`;
    const paymentMethod =
      normalizeText(getCell('paymentMethod')) || 'โอนผ่านธนาคาร (KTB)';

    let valid = true;
    let error: string | undefined;

    if (!matched) {
      valid = false;
      error = codeRaw
        ? `ไม่พบรหัสบัญชี "${codeRaw}" ในผังบัญชี 52 รหัส`
        : 'ไม่สามารถจับคู่รหัสบัญชี 52 รหัสได้';
    } else if (amountRaw <= 0 && paidRaw <= 0) {
      valid = false;
      error = 'ยอดตั้งหนี้ต้องมากกว่า 0';
    } else if (!isValidIsoDate(finalDate)) {
      valid = false;
      error = 'รูปแบบวันที่ไม่ถูกต้อง';
    } else if (paidRaw > amountRaw) {
      valid = false;
      error = 'ยอดรับชำระมากกว่ายอดตั้งหนี้';
    }

    rows.push({
      rowIndex: r + 1,
      docNumber: docNumber.slice(0, 60),
      recordDate: finalDate,
      fiscalMonth: finalMonth,
      accountCode: matched?.code || codeRaw,
      accountName: matched?.name || accNameRaw || '-',
      groupCode: matched?.groupCode || '',
      debtorName: debtorName.slice(0, 200),
      hnOrRef: hnOrRef.slice(0, 100),
      amount: Math.max(0, amountRaw),
      paidAmount: Math.max(0, paidRaw),
      dueDate: finalDue,
      note: note.slice(0, 300),
      receiptNumber: receiptNumber.slice(0, 80),
      paymentMethod: paymentMethod.slice(0, 80),
      valid,
      error,
    });
  }

  const validRows = rows.filter((r) => r.valid);

  return {
    fileName: file.name,
    rows,
    totalRows: rows.length,
    validCount: validRows.length,
    invalidCount: rows.length - validRows.length,
    totalAmount: Number(validRows.reduce((sum, r) => sum + r.amount, 0).toFixed(2)),
    totalPaid: Number(validRows.reduce((sum, r) => sum + r.paidAmount, 0).toFixed(2)),
  };
}

export function downloadDebtorImportTemplate(
  targetMonth: string,
  format: 'xlsx' | 'csv' = 'xlsx'
): void {
  const ym = targetMonth.slice(2, 4) + targetMonth.slice(5, 7);
  const thaiMonth = formatThaiMonth(targetMonth);
  const headers = [
    'เลขที่เอกสาร',
    'วันที่บันทึก',
    'รหัสบัญชี',
    'ชื่อลูกหนี้',
    'HN/Statement',
    'ยอดตั้งหนี้',
    'รับชำระแล้ว',
    'วันครบกำหนด',
    'เลขที่ใบเสร็จ',
    'ช่องทางชำระ',
    'หมายเหตุ',
  ];

  const sample1 = OFFICIAL_ACCOUNTS[5]; // UC OP
  const sample2 = OFFICIAL_ACCOUNTS[6]; // UC IP

  const rows = [
    headers,
    [
      `AR-${ym}-001`,
      `${targetMonth}-05`,
      sample1.code,
      `${sample1.name} (${thaiMonth})`,
      `STM-${ym}-001`,
      125000.0,
      0,
      `${targetMonth}-28`,
      '',
      '',
      `นำเข้าทะเบียนคุมประจำเดือน ${thaiMonth}`,
    ],
    [
      `AR-${ym}-002`,
      `${targetMonth}-10`,
      sample2.code,
      `${sample2.name} (${thaiMonth})`,
      `STM-${ym}-002`,
      340500.5,
      150000.0,
      `${targetMonth}-28`,
      `RC-${ym}-002`,
      'หักกลบลบหนี้ / E-Claim',
      `ตัวอย่างรายการที่มีการรับชำระบางส่วน`,
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 15 },
    { wch: 14 },
    { wch: 24 },
    { wch: 42 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
    { wch: 22 },
    { wch: 30 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ทะเบียนคุมลูกหนี้');

  if (format === 'csv') {
    const csv = '\uFEFF' + XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `แม่แบบนำเข้าทะเบียนคุมลูกหนี้_${targetMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  XLSX.writeFile(wb, `แม่แบบนำเข้าทะเบียนคุมลูกหนี้_${targetMonth}.xlsx`);
}
