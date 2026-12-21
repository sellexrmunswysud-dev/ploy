import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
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
import { formatCurrency, formatThaiMonth, getAllYearMonthOptions } from '../utils/formatters';

interface ImportLedgerModalProps {
  defaultMonth: string;
  currentUser: UserProfile;
  existingMonths: string[];
  onClose: () => void;
  onImported: (result: {
    targetMonth: string;
    createdCount: number;
    paymentCount: number;
    touchedCodes: string[];
    createdDebtors: DebtorRecord[];
    createdPayments: PaymentRecord[];
  }) => Promise<void>;
}

export const ImportLedgerModal: React.FC<ImportLedgerModalProps> = ({
  defaultMonth,
  currentUser,
  existingMonths,
  onClose,
  onImported,
}) => {
  const monthOptions = useMemo(
    () => getAllYearMonthOptions(defaultMonth, existingMonths),
    [defaultMonth, existingMonths]
  );

  const [targetMonth, setTargetMonth] = useState<string>(defaultMonth);
  const [forceTargetMonth, setForceTargetMonth] = useState<boolean>(true);
  const [fileName, setFileName] = useState<string>('');
  const [rows, setRows] = useState<ParsedLedgerRow[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const validRows = useMemo(() => rows.filter((r) => r.valid), [rows]);
  const invalidCount = rows.length - validRows.length;
  const totalAmount = useMemo(
    () => validRows.reduce((sum, r) => sum + r.amount, 0),
    [validRows]
  );
  const totalPaid = useMemo(
    () => validRows.reduce((sum, r) => sum + r.paidAmount, 0),
    [validRows]
  );

  const canRecordPay =
    currentUser.role === 'admin' ||
    currentUser.role === 'finance' ||
    currentUser.role === 'insurance_head';

  async function processFile(file: File, nextMonth = targetMonth, nextForce = forceTargetMonth) {
    setParsing(true);
    setErrorMsg(null);
    try {
      const result = await parseLedgerImportFile(file, nextMonth, nextForce);
      setFileName(result.fileName);
      setRows(result.rows);
      if (result.rows.length === 0) {
        setErrorMsg('ไม่พบแถวรายการลูกหนี้ที่สามารถนำเข้าได้ในไฟล์นี้');
      }
    } catch (err) {
      setRows([]);
      setFileName('');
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
      const res = await importDebtorsFromRows(validRows, currentUser);
      await onImported({
        targetMonth: forceTargetMonth ? targetMonth : validRows[0].fiscalMonth,
        createdCount: res.createdCount,
        paymentCount: res.paymentCount,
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
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-5xl w-full p-5 sm:p-6 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-slate-200 dark:border-slate-800 gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>นำเข้าไฟล์ทะเบียนคุมลูกหนี้</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              รองรับไฟล์ Excel (.xlsx, .xls) และ CSV / TSV · ระบบจะบันทึกเข้า Firebase และปรับผังบัญชี 52 รหัสให้อัตโนมัติ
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

          <div className="lg:col-span-4 flex items-center h-10">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={forceTargetMonth}
                onChange={(e) => setForceTargetMonth(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span>กำหนดให้ทุกรายการอยู่ในเดือน {formatThaiMonth(targetMonth)}</span>
            </label>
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
          className={`mt-4 flex flex-col items-center justify-center border-2 border-dashed rounded-xl px-4 py-6 text-center transition-colors cursor-pointer ${
            isDragging
              ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 hover:border-emerald-600'
          }`}
        >
          <Upload className="w-6 h-6 text-emerald-700 dark:text-emerald-400 mb-2" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {parsing
              ? 'กำลังอ่านข้อมูลจากไฟล์...'
              : fileName
                ? `เลือกไฟล์แล้ว: ${fileName} (คลิกเพื่อเปลี่ยนไฟล์)`
                : 'คลิกเลือกไฟล์ หรือลากไฟล์ Excel / CSV มาวางที่นี่'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            รองรับคอลัมน์ เลขที่เอกสาร, วันที่บันทึก, รหัสบัญชี (หรือชื่อสิทธิ), ชื่อลูกหนี้, HN/Statement, ยอดตั้งหนี้, รับชำระแล้ว, หมายเหตุ
          </p>
          <input
            type="file"
            accept=".xlsx,.xls,.csv,.tsv"
            onChange={handleFileInput}
            disabled={parsing || importing}
            className="hidden"
          />
        </label>

        {errorMsg && (
          <div className="mt-3 px-4 py-2.5 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs sm:text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Preview Table */}
        {rows.length > 0 && (
          <div className="mt-4 flex-1 min-h-0 flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  พร้อมนำเข้า {validRows.length} รายการ
                </span>
                {invalidCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                    <AlertCircle className="w-3.5 h-3.5" />
                    ข้ามข้อมูลไม่สมบูรณ์ {invalidCount} รายการ
                  </span>
                )}
              </div>
              <div className="flex items-center gap-4 font-mono-num text-slate-700 dark:text-slate-200">
                <span>ตั้งหนี้รวม ฿{formatCurrency(totalAmount)}</span>
                {totalPaid > 0 && (
                  <span className="text-emerald-700 dark:text-emerald-400">
                    รับชำระ ฿{formatCurrency(totalPaid)}
                  </span>
                )}
              </div>
            </div>

            {totalPaid > 0 && !canRecordPay && (
              <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                บทบาทของท่านสามารถนำเข้าเฉพาะรายการตั้งหนี้ได้ (ยอดรับชำระจะถูกบันทึกเป็น 0 เพื่อให้ฝ่ายการเงิน/หัวหน้างานประกันบันทึกรับชำระภายหลัง)
              </div>
            )}

            <div className="overflow-auto flex-1">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="text-center font-semibold px-2.5 py-2 w-12">แถว</th>
                    <th className="text-left font-semibold px-2.5 py-2">สถานะ</th>
                    <th className="text-left font-semibold px-2.5 py-2 whitespace-nowrap">เลขที่ / วันที่</th>
                    <th className="text-left font-semibold px-2.5 py-2">รหัสบัญชี / ชื่อลูกหนี้</th>
                    <th className="text-right font-semibold px-2.5 py-2 whitespace-nowrap">ยอดตั้งหนี้</th>
                    <th className="text-right font-semibold px-2.5 py-2 whitespace-nowrap">รับชำระ</th>
                    <th className="text-center font-semibold px-2 py-2 w-10">ลบ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((row) => (
                    <tr
                      key={row.rowIndex}
                      className={
                        row.valid
                          ? 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40'
                          : 'bg-amber-50/60 dark:bg-amber-950/25'
                      }
                    >
                      <td className="px-2.5 py-2 text-center font-mono-num text-slate-500">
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
                      <td className="px-2.5 py-2 whitespace-nowrap">
                        <p className="font-mono-num font-medium text-slate-900 dark:text-slate-100">
                          {row.docNumber}
                        </p>
                        <p className="text-[11px] font-mono-num text-slate-500">{row.recordDate}</p>
                      </td>
                      <td className="px-2.5 py-2 max-w-[280px]">
                        <p className="font-mono-num text-[11px] text-emerald-800 dark:text-emerald-300">
                          {row.accountCode || '-'}
                        </p>
                        <p className="text-slate-800 dark:text-slate-200 truncate">
                          {row.debtorName}
                        </p>
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono-num font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(row.amount)}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono-num text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {row.paidAmount > 0 ? formatCurrency(row.paidAmount) : '-'}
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
            หมายเหตุ: หลังนำเข้าสำเร็จสามารถแนบไฟล์ PDF / ใบเสร็จเพิ่มเติมในแต่ละรายการได้ทันที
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
                  ? 'กำลังนำเข้าลง Firebase...'
                  : `ยืนยันนำเข้า ${validRows.length} รายการ`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
