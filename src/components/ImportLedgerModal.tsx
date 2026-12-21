import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Paperclip,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  GROUP_1_LABEL,
  GROUP_2_LABEL,
  OFFICIAL_ACCOUNTS,
} from '../data/officialAccounts';
import { importDebtorsFromRows } from '../services/firestoreService';
import { DebtorRecord, OfficialAccountDefinition, PaymentRecord, UserProfile } from '../types';
import { computeChartOfAccounts } from '../utils/chartOfAccounts';
import {
  downloadDebtorImportTemplate,
  ParsedLedgerRow,
  parseLedgerImportFile,
  PrintedTotals,
} from '../utils/ledgerImport';
import {
  formatCurrency,
  formatFileSize,
  formatThaiMonth,
  getAllYearMonthOptions,
  getCurrentMonthEndLabel,
  getPrevMonthEndLabel,
  THAI_MONTHS,
} from '../utils/formatters';

interface ImportLedgerModalProps {
  defaultMonth: string;
  currentUser: UserProfile;
  existingDebtors: DebtorRecord[];
  existingPayments: PaymentRecord[];
  onClose: () => void;
  onImported: (result: {
    targetMonth: string;
    replacedMonth: boolean;
    createdCount: number;
    paymentCount: number;
    attachedCount: number;
    deletedCount: number;
    touchedCodes: string[];
    createdDebtors: DebtorRecord[];
    createdPayments: PaymentRecord[];
  }) => Promise<void>;
}

const MAX_AUTO_ATTACH_BYTES = 420 * 1024; // Keeps base64 dataUrl safely under Firestore's 600,000 char rule

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ต้นฉบับได้'));
    reader.readAsDataURL(file);
  });
}

function getPreviousFiscalMonth(fiscalMonth: string): string {
  const parts = fiscalMonth.split('-');
  if (parts.length !== 2) return fiscalMonth;
  let y = Number(parts[0]);
  let m = Number(parts[1]) - 1;
  if (m <= 0) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

function formatThaiMonthEllipsis(fiscalMonth: string): string {
  const parts = fiscalMonth.split('-');
  if (parts.length !== 2) return fiscalMonth;
  const yearBe = Number(parts[0]) + 543;
  const monthName = THAI_MONTHS[Number(parts[1]) - 1] || parts[1];
  return `ประจำเดือน ${monthName} ${yearBe}`;
}

interface OfficialPreviewRow {
  account: OfficialAccountDefinition;
  openingBalance: number;
  monthlyNew: number;
  paidAmount: number;
  closingBalance: number;
  note: string;
  sourceCount: number;
  hasInvalid: boolean;
  error?: string;
}

export const ImportLedgerModal: React.FC<ImportLedgerModalProps> = ({
  defaultMonth,
  currentUser,
  existingDebtors,
  existingPayments,
  onClose,
  onImported,
}) => {
  const monthOptions = useMemo(
    () =>
      getAllYearMonthOptions(defaultMonth, [
        ...existingDebtors.map((d) => d.fiscalMonth),
        ...existingPayments.map((p) => p.fiscalMonth),
      ]),
    [defaultMonth, existingDebtors, existingPayments]
  );

  const [targetMonth, setTargetMonth] = useState<string>(defaultMonth);
  const [forceTargetMonth, setForceTargetMonth] = useState<boolean>(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileKind, setFileKind] = useState<'pdf' | 'spreadsheet' | null>(null);
  const [detectedMonth, setDetectedMonth] = useState<string | null>(null);
  const [printedGrandTotal, setPrintedGrandTotal] = useState<PrintedTotals | null>(null);
  const [attachSourceFile, setAttachSourceFile] = useState<boolean>(true);
  const [replaceExistingMonth, setReplaceExistingMonth] = useState<boolean>(false);
  const [previewMode, setPreviewMode] = useState<'official52' | 'activeOnly'>('official52');

  const [rows, setRows] = useState<ParsedLedgerRow[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const validRows = useMemo(() => rows.filter((r) => r.valid), [rows]);
  const invalidCount = rows.length - validRows.length;

  const existingMonthCount = useMemo(
    () => existingDebtors.filter((d) => d.fiscalMonth === targetMonth).length,
    [existingDebtors, targetMonth]
  );

  // Pull real closing balances from the previous month in Firebase (if any) to pre-fill Excel/CSV templates
  const prevMonthClosingByCode = useMemo(() => {
    const prevMonth = getPreviousFiscalMonth(targetMonth);
    const hasPrevData = existingDebtors.some((d) => d.fiscalMonth === prevMonth);
    if (!hasPrevData) return undefined;
    const prevChart = computeChartOfAccounts({
      debtors: existingDebtors,
      payments: existingPayments,
      selectedMonth: prevMonth,
      mode: 'live_only',
    });
    const map: Record<string, number> = {};
    prevChart.rows.forEach((r) => {
      map[r.code] = Number(r.closing.toFixed(2));
    });
    return map;
  }, [existingDebtors, existingPayments, targetMonth]);

  // Build exact 52-account table matching the hospital sample PDF format
  const officialTable = useMemo(() => {
    const byCode = new Map<string, ParsedLedgerRow[]>();
    rows.forEach((r) => {
      const list = byCode.get(r.accountCode) || [];
      list.push(r);
      byCode.set(r.accountCode, list);
    });

    const buildRow = (account: OfficialAccountDefinition): OfficialPreviewRow => {
      const matchedRows = byCode.get(account.code) || [];
      const validMatched = matchedRows.filter((r) => r.valid);
      const invalidMatched = matchedRows.find((r) => !r.valid);
      const openingBalance = Number(
        validMatched.reduce((s, r) => s + r.openingBalance, 0).toFixed(2)
      );
      const monthlyNew = Number(validMatched.reduce((s, r) => s + r.amount, 0).toFixed(2));
      const paidAmount = Number(validMatched.reduce((s, r) => s + r.paidAmount, 0).toFixed(2));
      const closingBalance = Number((openingBalance + monthlyNew - paidAmount).toFixed(2));
      const notes = Array.from(
        new Set(
          validMatched
            .map((r) => r.note.trim())
            .filter((n) => n && !n.startsWith('นำเข้าจากไฟล์'))
        )
      ).join(', ');
      return {
        account,
        openingBalance,
        monthlyNew,
        paidAmount,
        closingBalance,
        note: notes || (validMatched.length > 0 ? account.defaultNote : ''),
        sourceCount: validMatched.length,
        hasInvalid: Boolean(invalidMatched),
        error: invalidMatched?.error,
      };
    };

    const sumRows = (list: OfficialPreviewRow[]) =>
      list.reduce(
        (acc, r) => ({
          opening: Number((acc.opening + r.openingBalance).toFixed(2)),
          monthlyNew: Number((acc.monthlyNew + r.monthlyNew).toFixed(2)),
          paid: Number((acc.paid + r.paidAmount).toFixed(2)),
          closing: Number((acc.closing + r.closingBalance).toFixed(2)),
        }),
        { opening: 0, monthlyNew: 0, paid: 0, closing: 0 }
      );

    const group1 = OFFICIAL_ACCOUNTS.filter((a) => a.groupCode === '1102050101').map(buildRow);
    const group2 = OFFICIAL_ACCOUNTS.filter((a) => a.groupCode === '1102050102').map(buildRow);
    const group1Totals = sumRows(group1);
    const group2Totals = sumRows(group2);
    const grandTotals = {
      opening: Number((group1Totals.opening + group2Totals.opening).toFixed(2)),
      monthlyNew: Number((group1Totals.monthlyNew + group2Totals.monthlyNew).toFixed(2)),
      paid: Number((group1Totals.paid + group2Totals.paid).toFixed(2)),
      closing: Number((group1Totals.closing + group2Totals.closing).toFixed(2)),
    };

    return { group1, group2, group1Totals, group2Totals, grandTotals };
  }, [rows]);

  const totalOpening = officialTable.grandTotals.opening;
  const totalAmount = officialTable.grandTotals.monthlyNew;
  const totalPaid = officialTable.grandTotals.paid;
  const totalClosing = officialTable.grandTotals.closing;

  const printedDiff = useMemo(() => {
    if (!printedGrandTotal || rows.length === 0) return null;
    const dOpen = Number((totalOpening - printedGrandTotal.opening).toFixed(2));
    const dNew = Number((totalAmount - printedGrandTotal.monthlyNew).toFixed(2));
    const dPaid = Number((totalPaid - printedGrandTotal.paid).toFixed(2));
    const dClose = Number((totalClosing - printedGrandTotal.closing).toFixed(2));
    if (
      Math.abs(dOpen) <= 0.05 &&
      Math.abs(dNew) <= 0.05 &&
      Math.abs(dPaid) <= 0.05 &&
      Math.abs(dClose) <= 0.05
    ) {
      return null;
    }
    return { dOpen, dNew, dPaid, dClose };
  }, [printedGrandTotal, rows.length, totalOpening, totalAmount, totalPaid, totalClosing]);

  const canRecordPay =
    currentUser.role === 'admin' ||
    currentUser.role === 'finance' ||
    currentUser.role === 'insurance_head';
  const canReplace =
    currentUser.role === 'admin' || currentUser.role === 'insurance_head';
  const canAutoAttach = Boolean(selectedFile && selectedFile.size <= MAX_AUTO_ATTACH_BYTES);

  async function processFile(file: File, nextMonth = targetMonth, nextForce = forceTargetMonth) {
    setParsing(true);
    setErrorMsg(null);
    setSelectedFile(file);
    setAttachSourceFile(file.size <= MAX_AUTO_ATTACH_BYTES);
    try {
      const result = await parseLedgerImportFile(file, nextMonth, nextForce);
      setFileKind(result.fileKind);
      setDetectedMonth(result.detectedMonth);
      setPrintedGrandTotal(result.printedGrandTotal ?? null);

      // Sync targetMonth automatically when the report header or filename specifies a Thai month
      let appliedMonth = nextMonth;
      let nextRows = result.rows;
      if (result.detectedMonth && result.detectedMonth !== nextMonth && nextForce) {
        appliedMonth = result.detectedMonth;
        setTargetMonth(appliedMonth);
        const [ny, nm] = appliedMonth.split('-').map(Number);
        const maxDay = new Date(ny, nm, 0).getDate();
        const ym = appliedMonth.slice(2, 4) + appliedMonth.slice(5, 7);
        nextRows = result.rows.map((r) => {
          const day = String(Math.min(Number(r.recordDate.slice(8, 10)) || 1, maxDay)).padStart(
            2,
            '0'
          );
          return {
            ...r,
            fiscalMonth: appliedMonth,
            recordDate: `${appliedMonth}-${day}`,
            docNumber:
              result.fileKind === 'pdf'
                ? `AR-${ym}-${String(r.rowIndex).padStart(3, '0')}`
                : r.docNumber,
            debtorName:
              result.fileKind === 'pdf'
                ? `${r.accountName} (${formatThaiMonth(appliedMonth)})`
                : r.debtorName,
            receiptNumber:
              result.fileKind === 'pdf'
                ? `RC-${ym}-${String(r.rowIndex).padStart(3, '0')}`
                : r.receiptNumber,
          };
        });
      }

      // If the detected month already has records in Firebase, encourage safe replace to prevent double-counting
      const alreadyHasRows = existingDebtors.some((d) => d.fiscalMonth === appliedMonth);
      if (alreadyHasRows && canReplace) {
        setReplaceExistingMonth(true);
      } else {
        setReplaceExistingMonth(false);
      }

      setRows(nextRows);
      if (nextRows.length === 0) {
        setErrorMsg('ไม่พบแถวรายการลูกหนี้ที่มียอดเงินในไฟล์นี้');
      }
    } catch (err) {
      setRows([]);
      setFileKind(null);
      setDetectedMonth(null);
      setPrintedGrandTotal(null);
      setSelectedFile(null);
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ได้ กรุณาตรวจสอบรูปแบบไฟล์');
    } finally {
      setParsing(false);
    }
  }

  function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void processFile(file);
    }
  }

  function handleDrop(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  }

  function handleRemoveAccountRows(accountCode: string) {
    setRows((prev) => prev.filter((r) => r.accountCode !== accountCode));
  }

  function handleRemoveRowByIndex(rowIndex: number, accountCode: string) {
    setRows((prev) =>
      prev.filter((r) => !(r.rowIndex === rowIndex && r.accountCode === accountCode))
    );
  }

  function handleChangeTargetMonth(nextMonth: string) {
    setTargetMonth(nextMonth);
    if (forceTargetMonth && rows.length > 0) {
      const [ny, nm] = nextMonth.split('-').map(Number);
      const maxDay = new Date(ny, nm, 0).getDate();
      const ym = nextMonth.slice(2, 4) + nextMonth.slice(5, 7);
      setRows((prev) =>
        prev.map((r) => {
          const day = String(Math.min(Number(r.recordDate.slice(8, 10)) || 1, maxDay)).padStart(
            2,
            '0'
          );
          return {
            ...r,
            fiscalMonth: nextMonth,
            recordDate: `${nextMonth}-${day}`,
            docNumber:
              fileKind === 'pdf'
                ? `AR-${ym}-${String(r.rowIndex).padStart(3, '0')}`
                : r.docNumber,
            debtorName:
              fileKind === 'pdf'
                ? `${r.accountName} (${formatThaiMonth(nextMonth)})`
                : r.debtorName,
            receiptNumber:
              fileKind === 'pdf'
                ? `RC-${ym}-${String(r.rowIndex).padStart(3, '0')}`
                : r.receiptNumber,
          };
        })
      );
    }
  }

  async function handleConfirmImport() {
    if (validRows.length === 0) return;
    setImporting(true);
    setErrorMsg(null);
    try {
      let sourceAttachment: {
        fileName: string;
        fileType: string;
        fileSize: number;
        dataUrl: string;
        docType: string;
      } | null = null;

      if (attachSourceFile && selectedFile && selectedFile.size <= MAX_AUTO_ATTACH_BYTES) {
        const dataUrl = await readFileAsDataUrl(selectedFile);
        if (dataUrl.length <= 600000) {
          sourceAttachment = {
            fileName: selectedFile.name,
            fileType:
              selectedFile.type ||
              (selectedFile.name.toLowerCase().endsWith('.pdf')
                ? 'application/pdf'
                : 'application/octet-stream'),
            fileSize: selectedFile.size,
            dataUrl,
            docType: 'หนังสือส่งเบิก / ใบแจ้งหนี้',
          };
        }
      }

      const finalTargetMonth = forceTargetMonth ? targetMonth : validRows[0].fiscalMonth;
      const res = await importDebtorsFromRows(validRows, currentUser, {
        sourceAttachment,
        replaceMonth:
          replaceExistingMonth && canReplace
            ? {
                targetMonth: finalTargetMonth,
                existingDebtors,
                existingPayments,
              }
            : null,
      });

      await onImported({
        targetMonth: finalTargetMonth,
        replacedMonth: Boolean(replaceExistingMonth && canReplace),
        createdCount: res.createdCount,
        paymentCount: res.paymentCount,
        attachedCount: res.attachedCount,
        deletedCount: res.deletedCount,
        touchedCodes: res.touchedCodes,
        createdDebtors: res.createdDebtors,
        createdPayments: res.createdPayments,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถนำเข้าข้อมูลลงฐานข้อมูลได้');
    } finally {
      setImporting(false);
    }
  }

  const prevEndLabel = getPrevMonthEndLabel(targetMonth).replace('.', ' ');
  const currEndLabel = getCurrentMonthEndLabel(targetMonth);

  const renderOfficialRow = (item: OfficialPreviewRow) => {
    const isActive =
      item.openingBalance > 0 ||
      item.monthlyNew > 0 ||
      item.paidAmount > 0 ||
      item.closingBalance > 0;
    return (
      <tr
        key={item.account.code}
        className={
          item.hasInvalid
            ? 'bg-amber-50/70 dark:bg-amber-950/30'
            : isActive
              ? 'bg-emerald-50/25 dark:bg-emerald-950/15 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/30'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30 text-slate-500 dark:text-slate-400'
        }
      >
        <td className="border-r border-slate-200 dark:border-slate-800 px-2 py-1.5 text-center font-mono-num">
          {item.account.seq}
        </td>
        <td className="border-r border-slate-200 dark:border-slate-800 px-2.5 py-1.5">
          <div className="flex items-baseline gap-2 min-w-[260px]">
            <span className="font-mono-num text-[11px] font-medium text-emerald-800 dark:text-emerald-300 shrink-0">
              {item.account.code}
            </span>
            <span
              className={
                isActive
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }
            >
              {item.account.name}
            </span>
          </div>
          {item.error && (
            <p className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">{item.error}</p>
          )}
        </td>
        <td className="border-r border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-right font-mono-num whitespace-nowrap">
          {formatCurrency(item.openingBalance)}
        </td>
        <td className="border-r border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-right font-mono-num whitespace-nowrap text-sky-700 dark:text-sky-400">
          {item.monthlyNew > 0 ? formatCurrency(item.monthlyNew) : ''}
        </td>
        <td className="border-r border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-right font-mono-num whitespace-nowrap text-emerald-700 dark:text-emerald-400">
          {item.paidAmount > 0 ? formatCurrency(item.paidAmount) : ''}
        </td>
        <td className="border-r border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-right font-mono-num whitespace-nowrap font-semibold text-slate-900 dark:text-slate-100">
          {formatCurrency(item.closingBalance)}
        </td>
        <td className="border-r border-slate-200 dark:border-slate-800 px-2 py-1.5 text-[11px] text-slate-600 dark:text-slate-400 max-w-[150px] truncate">
          {item.note}
        </td>
        <td className="px-1.5 py-1.5 text-center">
          {(item.sourceCount > 0 || item.hasInvalid) && (
            <button
              type="button"
              onClick={() => handleRemoveAccountRows(item.account.code)}
              className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded cursor-pointer"
              title="ไม่นำเข้ารายการนี้"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-slate-950/80 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-[1220px] w-full p-4 sm:p-6 flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-slate-200 dark:border-slate-800 gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>นำเข้าไฟล์ทะเบียนคุมลูกหนี้ (แบบฟอร์ม 52 สิทธิ)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ตารางตรงตามรายงานสรุปการเรียกเก็บลูกหนี้ฯ โรงพยาบาลสังขละบุรี (PDF / Excel / CSV) · เชื่อมต่อและซิงค์ฐานข้อมูล Firebase อัตโนมัติ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Options & Template Bar */}
        <div className="mt-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              เดือนเป้าหมายสำหรับนำเข้า
            </label>
            <select
              value={targetMonth}
              onChange={(e) => handleChangeTargetMonth(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatThaiMonth(m)}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-5 flex flex-col justify-center gap-1 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={forceTargetMonth}
                onChange={(e) => setForceTargetMonth(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span>กำหนดให้ทุกรายการอยู่ในเดือน {formatThaiMonth(targetMonth)}</span>
            </label>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <Database className="w-3 h-3" />
                ฐานข้อมูลเดือนนี้มีอยู่ {existingMonthCount} รายการ
              </span>
              {detectedMonth && (
                <span className="text-sky-700 dark:text-sky-400">
                  ตรวจพบจากไฟล์: <strong>{formatThaiMonth(detectedMonth)}</strong>
                </span>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 flex items-center justify-start lg:justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                downloadDebtorImportTemplate(targetMonth, 'xlsx', prevMonthClosingByCode)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer whitespace-nowrap"
              title={
                prevMonthClosingByCode
                  ? 'ดึงยอดยกไปของเดือนก่อนหน้าจากฐานข้อมูลมาใส่เป็นยอดยกมาให้อัตโนมัติ'
                  : 'ดาวน์โหลดแม่แบบ Excel ครบ 52 สิทธิตามแบบฟอร์มตัวอย่าง'
              }
            >
              <Download className="w-3.5 h-3.5" />
              <span>โหลดแม่แบบ Excel 52 สิทธิ</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadDebtorImportTemplate(targetMonth, 'csv', prevMonthClosingByCode)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Compact File Dropzone */}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`mt-3 flex flex-col sm:flex-row items-center justify-center gap-3 border-2 border-dashed rounded-xl px-4 py-3.5 text-center sm:text-left transition-colors cursor-pointer ${
            isDragging
              ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 hover:border-emerald-600'
          }`}
        >
          {fileKind === 'pdf' ? (
            <FileText className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
          ) : (
            <Upload className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
          )}
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {parsing
                ? 'กำลังอ่านและจัดรูปแบบตาราง 52 สิทธิจากไฟล์...'
                : selectedFile
                  ? `${selectedFile.name} (${formatFileSize(selectedFile.size)}) · คลิกเพื่อเปลี่ยนไฟล์`
                  : 'คลิกเลือกไฟล์ หรือลากไฟล์ PDF / Excel / CSV ตามแบบฟอร์ม 52 สิทธิมาวางที่นี่'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              คอลัมน์มาตรฐาน: ลำดับ · รายการ (1102050101 / 1102050102) · ยอดลูกหนี้ยกมา · ยอดลูกหนี้ของเดือน · ยอดรับชำระระหว่างเดือน · ยอดลูกหนี้ยกไป · หมายเหตุ
            </p>
          </div>
          <input
            type="file"
            accept=".pdf,.xlsx,.xls,.csv,.tsv"
            onChange={handleFileInput}
            disabled={parsing || importing}
            className="hidden"
          />
        </label>

        {/* Source File Attach & Replace Month Options */}
        {selectedFile && rows.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs px-1">
            <label
              className={`inline-flex items-center gap-2 select-none ${
                canAutoAttach
                  ? 'text-slate-700 dark:text-slate-300 cursor-pointer'
                  : 'text-slate-400 dark:text-slate-500 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                checked={canAutoAttach && attachSourceFile}
                disabled={!canAutoAttach}
                onChange={(e) => setAttachSourceFile(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <Paperclip className="w-3.5 h-3.5" />
              <span>
                {canAutoAttach
                  ? 'แนบไฟล์ต้นฉบับนี้ลงฐานข้อมูลอัตโนมัติ (เปิดดูได้ใน "ดูไฟล์แนบและรายได้เดือน")'
                  : `ไฟล์ขนาดเกิน 420 KB (${formatFileSize(selectedFile.size)}) ไม่สามารถแนบอัตโนมัติได้`}
              </span>
            </label>

            {canReplace && existingMonthCount > 0 && (
              <label className="inline-flex items-center gap-2 text-amber-800 dark:text-amber-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={replaceExistingMonth}
                  onChange={(e) => setReplaceExistingMonth(e.target.checked)}
                  className="w-4 h-4 rounded border-amber-400 text-amber-600 focus:ring-amber-600"
                />
                <span>
                  แทนที่รายการเดิมของเดือน {formatThaiMonth(targetMonth)} ({existingMonthCount} รายการ) เพื่อป้องกันยอดซ้ำ
                </span>
              </label>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="mt-2.5 px-4 py-2 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs sm:text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {printedDiff && printedGrandTotal && (
          <div className="mt-2.5 px-3.5 py-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>ตรวจพบผลรวมท้ายไฟล์ต้นฉบับไม่ตรงกับผลบวกจริง 52 รหัส:</strong> ยอดรวมคำนวณจริงจากทั้ง 52 รหัสคือ ยกมา{' '}
              <strong className="font-mono-num">{formatCurrency(totalOpening)}</strong> / ของเดือน{' '}
              <strong className="font-mono-num">{formatCurrency(totalAmount)}</strong> / รับชำระ{' '}
              <strong className="font-mono-num">{formatCurrency(totalPaid)}</strong> / ยกไป{' '}
              <strong className="font-mono-num">{formatCurrency(totalClosing)}</strong> (ท้ายไฟล์พิมพ์ยอดยกมา{' '}
              <span className="font-mono-num">{formatCurrency(printedGrandTotal.opening)}</span>) · ระบบจะใช้ผลบวกจริงของ 52 รหัสเพื่อให้ยอดบัญชีดุลถูกต้องครับ
            </span>
          </div>
        )}

        {/* Preview Table matching attached sample PDF */}
        {rows.length > 0 && (
          <div className="mt-3 flex-1 min-h-0 flex flex-col border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden">
            {/* Toolbar */}
            <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  พร้อมบันทึก {validRows.length} รายการ (ไม่นับแถว 0.00)
                </span>
                {invalidCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                    <AlertCircle className="w-3.5 h-3.5" />
                    ข้ามไม่สมบูรณ์ {invalidCount} รายการ
                  </span>
                )}
              </div>

              <div className="inline-flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewMode('official52')}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                    previewMode === 'official52'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  แบบฟอร์ม 52 สิทธิ (ตามตัวอย่าง)
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('activeOnly')}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                    previewMode === 'activeOnly'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  เฉพาะที่มียอด ({rows.length})
                </button>
              </div>
            </div>

            {totalPaid > 0 && !canRecordPay && (
              <div className="px-4 py-1.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                บทบาทของท่านสามารถนำเข้าเฉพาะยอดตั้งหนี้ได้ (ยอดรับชำระจะถูกบันทึกเป็น 0 เพื่อให้ฝ่ายการเงิน/หัวหน้างานประกันบันทึกรับชำระภายหลัง)
              </div>
            )}

            {/* Official Report Header inside Table Scroll */}
            <div className="overflow-auto flex-1">
              {previewMode === 'official52' ? (
                <div>
                  <div className="text-center py-3 px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      รายงานสรุปการเรียกเก็บลูกหนี้และยอดคงเหลือลูกหนี้แต่ละสิทธิ
                    </p>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                      {formatThaiMonthEllipsis(targetMonth)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      งานประกันสุขภาพฯ โรงพยาบาลสังขละบุรี จังหวัดกาญจนบุรี
                    </p>
                  </div>

                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 sticky top-0 z-10 border-b border-slate-300 dark:border-slate-600">
                      <tr>
                        <th className="border-r border-slate-300 dark:border-slate-600 px-2 py-2 font-semibold text-center w-12">
                          ลำดับ
                        </th>
                        <th className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 font-semibold text-left">
                          รายการ
                        </th>
                        <th className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 font-semibold text-right whitespace-nowrap">
                          <div>ยอดลูกหนี้ยกมา</div>
                          <div className="text-[10px] font-normal text-slate-600 dark:text-slate-400">
                            ณ {prevEndLabel}
                          </div>
                        </th>
                        <th className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 font-semibold text-right whitespace-nowrap">
                          ยอดลูกหนี้ของเดือน
                        </th>
                        <th className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 font-semibold text-right whitespace-nowrap">
                          ยอดรับชำระระหว่างเดือน
                        </th>
                        <th className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 font-semibold text-right whitespace-nowrap">
                          <div>ยอดลูกหนี้ยกไป</div>
                          <div className="text-[10px] font-normal text-slate-600 dark:text-slate-400">
                            ณ {currEndLabel}
                          </div>
                        </th>
                        <th className="border-r border-slate-300 dark:border-slate-600 px-2 py-2 font-semibold text-left whitespace-nowrap">
                          หมายเหตุ
                        </th>
                        <th className="px-1.5 py-2 font-semibold text-center w-9">ลบ</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {/* Group 1 Header */}
                      <tr className="bg-emerald-50/80 dark:bg-emerald-950/40 font-semibold text-emerald-900 dark:text-emerald-200">
                        <td colSpan={8} className="px-3 py-1.5">
                          {GROUP_1_LABEL}
                        </td>
                      </tr>
                      {officialTable.group1.map(renderOfficialRow)}
                      {/* Group 1 Subtotal */}
                      <tr className="bg-orange-50/90 dark:bg-orange-950/30 font-semibold text-slate-900 dark:text-slate-100 border-t border-slate-300 dark:border-slate-600">
                        <td colSpan={2} className="border-r border-slate-300 dark:border-slate-600 px-3 py-2 text-center">
                          รวม
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(officialTable.group1Totals.opening)}
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(officialTable.group1Totals.monthlyNew)}
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(officialTable.group1Totals.paid)}
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(officialTable.group1Totals.closing)}
                        </td>
                        <td colSpan={2} />
                      </tr>

                      {/* Group 2 Header */}
                      <tr className="bg-sky-50/80 dark:bg-sky-950/40 font-semibold text-sky-900 dark:text-sky-200 border-t border-slate-300 dark:border-slate-600">
                        <td colSpan={8} className="px-3 py-1.5">
                          {GROUP_2_LABEL}
                        </td>
                      </tr>
                      {officialTable.group2.map(renderOfficialRow)}
                      {/* Group 2 Subtotal */}
                      <tr className="bg-orange-50/90 dark:bg-orange-950/30 font-semibold text-slate-900 dark:text-slate-100 border-t border-slate-300 dark:border-slate-600">
                        <td colSpan={2} className="border-r border-slate-300 dark:border-slate-600 px-3 py-2 text-center">
                          รวม
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(officialTable.group2Totals.opening)}
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(officialTable.group2Totals.monthlyNew)}
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(officialTable.group2Totals.paid)}
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(officialTable.group2Totals.closing)}
                        </td>
                        <td colSpan={2} />
                      </tr>

                      {/* Grand Total */}
                      <tr className="bg-slate-200/90 dark:bg-slate-800 font-bold text-slate-900 dark:text-white border-t-2 border-slate-400 dark:border-slate-500">
                        <td colSpan={2} className="border-r border-slate-300 dark:border-slate-600 px-3 py-2.5 text-center">
                          รวมทั้งหมด
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2.5 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(totalOpening)}
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2.5 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(totalAmount)}
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2.5 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(totalPaid)}
                        </td>
                        <td className="border-r border-slate-300 dark:border-slate-600 px-2.5 py-2.5 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(totalClosing)}
                        </td>
                        <td colSpan={2} />
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : (
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 sticky top-0 border-b border-slate-300 dark:border-slate-700">
                    <tr>
                      <th className="text-center font-semibold px-2 py-2 w-12">ลำดับ</th>
                      <th className="text-left font-semibold px-2.5 py-2">สถานะ</th>
                      <th className="text-left font-semibold px-2.5 py-2">รายการ</th>
                      <th className="text-right font-semibold px-2.5 py-2 whitespace-nowrap">
                        ยอดลูกหนี้ยกมา
                      </th>
                      <th className="text-right font-semibold px-2.5 py-2 whitespace-nowrap">
                        ยอดลูกหนี้ของเดือน
                      </th>
                      <th className="text-right font-semibold px-2.5 py-2 whitespace-nowrap">
                        ยอดรับชำระระหว่างเดือน
                      </th>
                      <th className="text-right font-semibold px-2.5 py-2 whitespace-nowrap">
                        ยอดลูกหนี้ยกไป
                      </th>
                      <th className="text-center font-semibold px-2 py-2 w-10">ลบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((row) => (
                      <tr
                        key={`${row.rowIndex}_${row.accountCode}`}
                        className={
                          row.valid
                            ? 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40'
                            : 'bg-amber-50/60 dark:bg-amber-950/25'
                        }
                      >
                        <td className="px-2 py-2 text-center font-mono-num text-slate-500">
                          {row.rowIndex}
                        </td>
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          {row.valid ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                              พร้อมนำเข้า
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400 font-medium">
                              {row.error}
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-2 max-w-[300px]">
                          <p className="font-mono-num text-[11px] text-emerald-800 dark:text-emerald-300">
                            {row.accountCode || '-'}
                          </p>
                          <p className="text-slate-800 dark:text-slate-200 truncate">
                            {row.debtorName}
                          </p>
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-num text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatCurrency(row.openingBalance)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-num font-medium text-sky-700 dark:text-sky-400 whitespace-nowrap">
                          {formatCurrency(row.amount)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-num font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {row.paidAmount > 0 ? formatCurrency(row.paidAmount) : ''}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(row.closingBalance)}
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveRowByIndex(row.rowIndex, row.accountCode)}
                            className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded cursor-pointer"
                            title="นำแถวนี้ออก"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-3.5 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            เมื่อยืนยันนำเข้า ระบบจะบันทึกเข้าฐานข้อมูล Firebase พร้อมอัปเดตตารางผังบัญชี 52 รหัสและรายงานสรุป PDF ให้อัตโนมัติ
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={importing}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={validRows.length === 0 || importing}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 dark:bg-emerald-600 rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>
                {importing
                  ? 'กำลังบันทึกและซิงค์ฐานข้อมูล...'
                  : `ยืนยันนำเข้า ${validRows.length} รายการลงฐานข้อมูล`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
