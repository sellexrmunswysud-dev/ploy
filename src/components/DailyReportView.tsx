import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { PAYMENT_METHODS } from '../data/officialAccounts';
import { DebtorRecord, PaymentRecord, RolePermission } from '../types';
import {
  downloadCsv,
  formatCurrency,
  formatThaiDate,
  getTodayIsoDate,
} from '../utils/formatters';
import { HospitalLogo } from './HospitalLogo';

interface DailyReportViewProps {
  debtors: DebtorRecord[];
  payments: PaymentRecord[];
  permissions: RolePermission;
}

export const DailyReportView: React.FC<DailyReportViewProps> = ({
  debtors,
  payments,
  permissions,
}) => {
  const defaultDate = useMemo(() => {
    const today = getTodayIsoDate();
    if (payments.some((p) => p.paymentDate === today)) return today;
    if (payments.length > 0) {
      return [...payments].sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))[0]
        .paymentDate;
    }
    return today;
  }, [payments]);

  const [reportDate, setReportDate] = useState<string>(defaultDate);

  const dayPayments = useMemo(() => {
    return payments.filter((p) => p.paymentDate === reportDate);
  }, [payments, reportDate]);

  const dayDebtors = useMemo(() => {
    return debtors.filter((d) => d.recordDate === reportDate);
  }, [debtors, reportDate]);

  const totals = useMemo(() => {
    const paidSum = dayPayments.reduce((s, p) => s + p.amount, 0);
    const newDebtSum = dayDebtors.reduce((s, d) => s + d.amount, 0);
    const byMethod = PAYMENT_METHODS.map((m) => ({
      method: m,
      amount: dayPayments
        .filter((p) => p.paymentMethod === m)
        .reduce((s, p) => s + p.amount, 0),
      count: dayPayments.filter((p) => p.paymentMethod === m).length,
    }));
    return { paidSum, newDebtSum, byMethod };
  }, [dayPayments, dayDebtors]);

  function handleExportCsv() {
    const header = [
      'วันที่รับชำระ',
      'เลขที่ใบเสร็จรับเงิน',
      'เลขที่ทะเบียนคุม',
      'รหัสบัญชีสิทธิ',
      'ชื่อลูกหนี้ / หน่วยงาน',
      'ช่องทางรับเงิน',
      'จำนวนเงิน (บาท)',
      'ผู้บันทึกรับเงิน',
      'หมายเหตุ',
    ];
    const rows = dayPayments.map((p) => [
      p.paymentDate,
      p.receiptNumber,
      p.docNumber,
      p.accountCode,
      p.debtorName,
      p.paymentMethod,
      p.amount.toFixed(2),
      p.recordedByName,
      p.note,
    ]);
    downloadCsv(`รายงานรับชำระรายวัน_${reportDate}.csv`, [header, ...rows]);
  }

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            รายงานสรุปการรับชำระเงินและตั้งลูกหนี้รายวัน
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            ตรวจสอบรายการใบเสร็จรับเงินประจำวันแยกตามประเภทสิทธิและช่องทางการรับชำระ
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <input
            type="date"
            value={reportDate}
            onChange={(e) => setReportDate(e.target.value)}
            className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
          {permissions.canExportReport && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>ส่งออก CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                <span>พิมพ์รายงานรายวัน</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Printable Sheet */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 print-table-wrapper space-y-6">
        {/* Print Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <HospitalLogo className="w-12 h-12" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                รายงานสรุปการรับชำระเงินลูกหนี้ประจำวัน ศูนย์จัดเก็บรายได้
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                งานประกันสุขภาพฯ โรงพยาบาลสังขละบุรี จังหวัดกาญจนบุรี · ประจำวันที่{' '}
                {formatThaiDate(reportDate)}
              </p>
            </div>
          </div>
          <div className="text-right text-xs text-slate-500 dark:text-slate-400">
            <p>พิมพ์เมื่อ {formatThaiDate(getTodayIsoDate())}</p>
          </div>
        </div>

        {/* Daily KPI Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">ยอดรับชำระเงินรวมประจำวัน</p>
            <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 font-mono-num mt-1">
              ฿{formatCurrency(totals.paidSum)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{dayPayments.length} ใบเสร็จรับเงิน</p>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">ยอดตั้งบัญชีลูกหนี้ใหม่ประจำวัน</p>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-100 font-mono-num mt-1">
              ฿{formatCurrency(totals.newDebtSum)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{dayDebtors.length} รายการส่งเบิก</p>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">แยกตามช่องทางรับเงิน</p>
            <div className="space-y-1 text-xs">
              {totals.byMethod.map((m) => (
                <div key={m.method} className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-300 truncate pr-2">{m.method}</span>
                  <span className="font-mono-num font-medium text-slate-900 dark:text-slate-100">
                    {formatCurrency(m.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Daily Payments Table */}
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            1. รายการรับชำระเงินประจำวันที่ {formatThaiDate(reportDate)}
          </h3>
          {dayPayments.length === 0 ? (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              ไม่มีรายการรับชำระเงินในวันที่ {formatThaiDate(reportDate)}
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="text-center font-semibold px-3 py-2.5 w-12">ลำดับ</th>
                    <th className="text-left font-semibold px-3 py-2.5">เลขที่ใบเสร็จ</th>
                    <th className="text-left font-semibold px-3 py-2.5">เลขที่ทะเบียนคุม</th>
                    <th className="text-left font-semibold px-3 py-2.5">รหัสสิทธิ / ชื่อลูกหนี้</th>
                    <th className="text-left font-semibold px-3 py-2.5">ช่องทางรับเงิน</th>
                    <th className="text-right font-semibold px-3 py-2.5">จำนวนเงิน (บาท)</th>
                    <th className="text-left font-semibold px-3 py-2.5">ผู้บันทึก</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {dayPayments.map((p, idx) => (
                    <tr key={p.id}>
                      <td className="px-3 py-2 text-center font-mono-num text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 font-mono-num font-medium text-slate-900 dark:text-slate-100">
                        {p.receiptNumber}
                      </td>
                      <td className="px-3 py-2 font-mono-num text-slate-600 dark:text-slate-300">{p.docNumber}</td>
                      <td className="px-3 py-2">
                        <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400 mr-1.5">
                          {p.accountCode}
                        </span>
                        <span className="text-slate-900 dark:text-slate-100">{p.debtorName}</span>
                      </td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{p.paymentMethod}</td>
                      <td className="px-3 py-2 text-right font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(p.amount)}
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{p.recordedByName}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-800/70 font-semibold border-t border-slate-300 dark:border-slate-700">
                    <td colSpan={5} className="px-3 py-2.5 text-right text-slate-900 dark:text-slate-100">
                      รวมยอดรับชำระประจำวัน
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-emerald-800 dark:text-emerald-400">
                      {formatCurrency(totals.paidSum)}
                    </td>
                    <td className="px-3 py-2.5" />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Daily New Debtors Table */}
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            2. รายการตั้งบัญชีลูกหนี้ใหม่ประจำวันที่ {formatThaiDate(reportDate)}
          </h3>
          {dayDebtors.length === 0 ? (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              ไม่มีรายการตั้งบัญชีลูกหนี้ใหม่ในวันที่ {formatThaiDate(reportDate)}
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="text-center font-semibold px-3 py-2.5 w-12">ลำดับ</th>
                    <th className="text-left font-semibold px-3 py-2.5">เลขที่ทะเบียนคุม</th>
                    <th className="text-left font-semibold px-3 py-2.5">รหัสสิทธิ / ประเภทสิทธิ</th>
                    <th className="text-left font-semibold px-3 py-2.5">ชื่อลูกหนี้ / อ้างอิง</th>
                    <th className="text-right font-semibold px-3 py-2.5">ยอดตั้งหนี้ (บาท)</th>
                    <th className="text-left font-semibold px-3 py-2.5">ผู้บันทึก</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {dayDebtors.map((d, idx) => (
                    <tr key={d.id}>
                      <td className="px-3 py-2 text-center font-mono-num text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 font-mono-num font-medium text-slate-900 dark:text-slate-100">
                        {d.docNumber}
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400 mr-1.5">
                          {d.accountCode}
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">{d.accountName}</span>
                      </td>
                      <td className="px-3 py-2 text-slate-900 dark:text-slate-100">{d.debtorName}</td>
                      <td className="px-3 py-2 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                        {formatCurrency(d.amount)}
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{d.createdByName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
