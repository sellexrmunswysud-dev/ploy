import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Paperclip,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { importDebtorsFromRows } from '../services/firestoreService';
import { DebtorRecord, PaymentRecord, UserProfile } from '../types';
import {
  downloadDebtorImportTemplate,
  ParsedLedgerRow,
  parseLedgerImportFile,
} from '../utils/ledgerImport';
import {
  formatCurrency,
  formatFileSize,
  formatThaiMonth,
  getAllYearMonthOptions,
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
  const [attachSourceFile, setAttachSourceFile] = useState<boolean>(true);
  const [replaceExistingMonth, setReplaceExistingMonth] = useState<boolean>(false);

  const [rows, setRows] = useState<ParsedLedgerRow[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const validRows = useMemo(() => rows.filter((r) => r.valid), [rows]);
  const invalidCount = rows.length - validRows.length;
  const totalOpening = useMemo(
    () => validRows.reduce((sum, r) => sum + r.openingBalance, 0),
    [validRows]
  );
  const totalAmount = useMemo(
    () => validRows.reduce((sum, r) => sum + r.amount, 0),
    [validRows]
  );
  const totalPaid = useMemo(
    () => validRows.reduce((sum, r) => sum + r.paidAmount, 0),
    [validRows]
  );
  const totalClosing = useMemo(
    () => validRows.reduce((sum, r) => sum + r.closingBalance, 0),
    [validRows]
  );

  const existingMonthCount = useMemo(
    () => existingDebtors.filter((d) => d.fiscalMonth === targetMonth).length,
    [existingDebtors, targetMonth]
  );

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

      // If PDF/Excel clearly specifies a month (e.g. พฤศจิกายน 2569), sync targetMonth automatically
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

      setRows(nextRows);
      if (nextRows.length === 0) {
        setErrorMsg('ไม่พบแถวรายการลูกหนี้ที่สามารถนำเข้าได้ในไฟล์นี้');
      }
    } catch (err) {
      setRows([]);
      setFileKind(null);
      setDetectedMonth(null);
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

  function handleRemoveRow(rowIndex: number) {
    setRows((prev) => prev.filter((r) => r.rowIndex !== rowIndex));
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

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-slate-950/80 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-6xl w-full p-5 sm:p-6 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-slate-200 dark:border-slate-800 gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>นำเข้าไฟล์ทะเบียนคุมลูกหนี้ (PDF / Excel / CSV)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              รองรับรายงาน PDF รูปแบบเดียวกับ ต.ค. 69, Excel (.xlsx, .xls) และ CSV · นำไปลงตารางผังบัญชี 52 รหัสและรายงานอัตโนมัติ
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
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-4">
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

          <div className="lg:col-span-4 flex flex-col justify-center gap-1 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={forceTargetMonth}
                onChange={(e) => setForceTargetMonth(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span>กำหนดให้ทุกรายการอยู่ในเดือน {formatThaiMonth(targetMonth)}</span>
            </label>
            {detectedMonth && (
              <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                ตรวจพบเดือนจากหัวรายงาน/ชื่อไฟล์: <strong>{formatThaiMonth(detectedMonth)}</strong>
              </span>
            )}
          </div>

          <div className="lg:col-span-4 flex items-center justify-start lg:justify-end gap-2">
            <button
              type="button"
              onClick={() => downloadDebtorImportTemplate(targetMonth, 'xlsx')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>โหลดแม่แบบ Excel</span>
            </button>
            <button
              type="button"
              onClick={() => downloadDebtorImportTemplate(targetMonth, 'csv')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* File Dropzone */}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`mt-4 flex flex-col items-center justify-center border-2 border-dashed rounded-xl px-4 py-5 text-center transition-colors cursor-pointer ${
            isDragging
              ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 hover:border-emerald-600'
          }`}
        >
          {fileKind === 'pdf' ? (
            <FileText className="w-6 h-6 text-rose-600 dark:text-rose-400 mb-1.5" />
          ) : (
            <Upload className="w-6 h-6 text-emerald-700 dark:text-emerald-400 mb-1.5" />
          )}
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {parsing
              ? 'กำลังอ่านและแยกตารางผังบัญชี 52 รหัสจากไฟล์...'
              : selectedFile
                ? `ไฟล์ที่เลือก: ${selectedFile.name} (${formatFileSize(selectedFile.size)}) · คลิกเพื่อเปลี่ยนไฟล์`
                : 'คลิกเลือกไฟล์ หรือลากไฟล์ PDF / Excel / CSV มาวางที่นี่'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            รองรับ 4 คอลัมน์มาตรฐานโรงพยาบาล: ยอดลูกหนี้ยกมา, ยอดลูกหนี้ของเดือน, ยอดรับชำระระหว่างเดือน, ยอดลูกหนี้ยกไป
          </p>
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
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs px-1">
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
                  ? 'แนบไฟล์ต้นฉบับนี้ให้กับรายการที่นำเข้าอัตโนมัติ (ดูได้ในเมนู "ดูไฟล์แนบและรายได้เดือน")'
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
          <div className="mt-3 px-4 py-2.5 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs sm:text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Preview Table */}
        {rows.length > 0 && (
          <div className="mt-3 flex-1 min-h-0 flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  พร้อมนำเข้า {validRows.length} รหัส
                </span>
                {invalidCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                    <AlertCircle className="w-3.5 h-3.5" />
                    ข้ามไม่สมบูรณ์ {invalidCount} รายการ
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-num text-slate-700 dark:text-slate-200">
                <span>ยกมา ฿{formatCurrency(totalOpening)}</span>
                <span className="text-sky-700 dark:text-sky-400">
                  เดือนนี้ ฿{formatCurrency(totalAmount)}
                </span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  รับชำระ ฿{formatCurrency(totalPaid)}
                </span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  ยกไป ฿{formatCurrency(totalClosing)}
                </span>
              </div>
            </div>

            {totalPaid > 0 && !canRecordPay && (
              <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                บทบาทของท่านสามารถนำเข้าเฉพาะยอดตั้งหนี้ได้ (ยอดรับชำระจะถูกบันทึกเป็น 0 เพื่อให้ฝ่ายการเงิน/หัวหน้างานประกันบันทึกรับชำระภายหลัง)
              </div>
            )}

            <div className="overflow-auto flex-1">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="text-center font-semibold px-2 py-2 w-12">ลำดับ</th>
                    <th className="text-left font-semibold px-2.5 py-2">สถานะ</th>
                    <th className="text-left font-semibold px-2.5 py-2">รหัสบัญชี / ชื่อสิทธิลูกหนี้</th>
                    <th className="text-right font-semibold px-2.5 py-2 whitespace-nowrap">ยอดยกมา</th>
                    <th className="text-right font-semibold px-2.5 py-2 whitespace-nowrap">ยอดเดือนนี้</th>
                    <th className="text-right font-semibold px-2.5 py-2 whitespace-nowrap">รับชำระ</th>
                    <th className="text-right font-semibold px-2.5 py-2 whitespace-nowrap">ยอดยกไป</th>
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
                        {row.paidAmount > 0 ? formatCurrency(row.paidAmount) : '-'}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(row.closingBalance)}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.rowIndex)}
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
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            เมื่อยืนยันนำเข้า ระบบจะบันทึกลงฐานข้อมูล Firebase และอัปเดตตารางผังบัญชี 52 รหัสและรายงานสรุปให้อัตโนมัติ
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
                  ? 'กำลังนำเข้าและปรับผังบัญชี...'
                  : `ยืนยันนำเข้า ${validRows.length} รหัสลงผังบัญชี`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
