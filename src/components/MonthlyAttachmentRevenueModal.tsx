import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Link2,
  Paperclip,
  Upload,
  X,
} from 'lucide-react';
import {
  GROUP_1_LABEL,
  GROUP_2_LABEL,
  OFFICIAL_OCT69_PDF_NAME,
  OFFICIAL_OCT69_PDF_URL,
  resolvePublicAssetUrl,
} from '../data/officialAccounts';
import { listDebtorAttachments } from '../services/firestoreService';
import { AttachmentRecord, DebtorRecord, PaymentRecord } from '../types';
import { computeChartOfAccounts } from '../utils/chartOfAccounts';
import {
  downloadCsv,
  formatCurrency,
  formatFileSize,
  formatThaiMonth,
  getAllYearMonthOptions,
  getCurrentMonthEndLabel,
  getPrevMonthEndLabel,
} from '../utils/formatters';

interface MonthlyAttachmentRevenueModalProps {
  initialMonth: string;
  debtors: DebtorRecord[];
  payments: PaymentRecord[];
  canCreateDebtor: boolean;
  onClose: () => void;
  onSelectMonthInLedger: (month: string) => void;
  onOpenImportModal: (month: string) => void;
}

interface MonthAttachmentItem {
  attachment: AttachmentRecord;
  debtor: DebtorRecord;
}

export const MonthlyAttachmentRevenueModal: React.FC<MonthlyAttachmentRevenueModalProps> = ({
  initialMonth,
  debtors,
  payments,
  canCreateDebtor,
  onClose,
  onSelectMonthInLedger,
  onOpenImportModal,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string>(initialMonth);
  const [activeTab, setActiveTab] = useState<'revenue' | 'attachments'>('revenue');
  const [showAllAccounts, setShowAllAccounts] = useState<boolean>(false);

  const [monthAttachments, setMonthAttachments] = useState<MonthAttachmentItem[]>([]);
  const [loadingAtt, setLoadingAtt] = useState(false);
  const [previewItem, setPreviewItem] = useState<{
    fileName: string;
    fileType: string;
    url: string;
  } | null>(null);

  const monthOptions = useMemo(
    () =>
      getAllYearMonthOptions(selectedMonth, [
        ...debtors.map((d) => d.fiscalMonth),
        ...payments.map((p) => p.fiscalMonth),
      ]),
    [debtors, payments, selectedMonth]
  );

  const monthRevenue = useMemo(
    () =>
      computeChartOfAccounts({
        debtors,
        payments,
        selectedMonth,
        mode: 'live_only',
      }),
    [debtors, payments, selectedMonth]
  );

  const monthDebtorsWithAttachments = useMemo(
    () =>
      debtors.filter(
        (d) => d.fiscalMonth === selectedMonth && (d.attachmentCount || 0) > 0
      ),
    [debtors, selectedMonth]
  );

  const isOct69 = selectedMonth === '2026-10';

  useEffect(() => {
    let cancelled = false;
    async function fetchMonthAttachments() {
      if (monthDebtorsWithAttachments.length === 0) {
        setMonthAttachments([]);
        setLoadingAtt(false);
        return;
      }

      setLoadingAtt(true);
      try {
        // Bound parallel fetches for Firestore quota safety (first 40 debtors with attachments)
        const targets = monthDebtorsWithAttachments.slice(0, 40);
        const results = await Promise.all(
          targets.map(async (debtor) => {
            try {
              const list = await listDebtorAttachments(debtor.id);
              return list.map((attachment) => ({ attachment, debtor }));
            } catch {
              return [];
            }
          })
        );
        if (!cancelled) {
          setMonthAttachments(results.flat());
        }
      } finally {
        if (!cancelled) setLoadingAtt(false);
      }
    }

    if (activeTab === 'attachments') {
      void fetchMonthAttachments();
    }
    return () => {
      cancelled = true;
    };
  }, [activeTab, monthDebtorsWithAttachments]);

  const displayedGroup1 = useMemo(
    () =>
      showAllAccounts
        ? monthRevenue.group1
        : monthRevenue.group1.filter(
            (r) => r.opening > 0 || r.monthlyNew > 0 || r.monthlyPaid > 0 || r.closing > 0
          ),
    [monthRevenue.group1, showAllAccounts]
  );

  const displayedGroup2 = useMemo(
    () =>
      showAllAccounts
        ? monthRevenue.group2
        : monthRevenue.group2.filter(
            (r) => r.opening > 0 || r.monthlyNew > 0 || r.monthlyPaid > 0 || r.closing > 0
          ),
    [monthRevenue.group2, showAllAccounts]
  );

  function handleExportRevenueCsv() {
    const prevLabel = getPrevMonthEndLabel(selectedMonth);
    const currLabel = getCurrentMonthEndLabel(selectedMonth);
    const header = [
      'ลำดับ',
      'รหัสบัญชี',
      'รายการสิทธิลูกหนี้',
      `ยอดยกมา ณ ${prevLabel}`,
      'รายได้/ตั้งหนี้ในเดือน',
      'รับชำระระหว่างเดือน',
      `คงเหลือยกไป ณ ${currLabel}`,
      'จำนวนรายการ',
      'จำนวนไฟล์แนบ',
    ];
    const rows = monthRevenue.rows.map((r) => [
      r.seq,
      r.code,
      r.name,
      r.opening.toFixed(2),
      r.monthlyNew.toFixed(2),
      r.monthlyPaid.toFixed(2),
      r.closing.toFixed(2),
      r.monthRecordCount,
      r.monthAttachmentCount,
    ]);
    downloadCsv(`สรุปรายได้และลูกหนี้_${selectedMonth}.csv`, [header, ...rows]);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-slate-950/80 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-6xl w-full p-5 sm:p-6 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-slate-200 dark:border-slate-800 gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              ไฟล์แนบและสรุปรายได้ประจำเดือน · {formatThaiMonth(selectedMonth)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              เลือกดูรายได้ลูกหนี้ ยอดรับชำระ ยอดคงเหลือ และไฟล์เอกสารแนบได้ครบทั้ง 12 เดือน
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <select
              aria-label="เลือกเดือนที่ต้องการดูรายได้และไฟล์แนบ"
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(e.target.value);
                setPreviewItem(null);
              }}
              className="px-3 py-1.5 text-sm font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatThaiMonth(m)}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sub-Tabs & Quick Actions */}
        <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setActiveTab('revenue')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'revenue'
                  ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>รายได้เดือน (52 สิทธิ)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('attachments')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'attachments'
                  ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Paperclip className="w-4 h-4" />
              <span>
                ไฟล์แนบเดือนนี้ (
                {monthRevenue.grandTotal.monthAttachmentCount + (isOct69 ? 1 : 0)})
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {canCreateDebtor && (
              <button
                type="button"
                onClick={() => onOpenImportModal(selectedMonth)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>นำเข้าไฟล์เดือนนี้</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportRevenueCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ส่งออก CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectMonthInLedger(selectedMonth);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 dark:bg-emerald-600 rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 cursor-pointer whitespace-nowrap"
            >
              <span>เปิดในทะเบียนคุม</span>
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              ยอดยกมา ณ {getPrevMonthEndLabel(selectedMonth)}
            </p>
            <p className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono-num mt-0.5">
              ฿{formatCurrency(monthRevenue.grandTotal.opening)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/60 dark:bg-sky-950/30">
            <p className="text-[11px] text-sky-800 dark:text-sky-300">
              รายได้ / ตั้งหนี้เพิ่มในเดือน
            </p>
            <p className="text-base font-bold text-sky-800 dark:text-sky-300 font-mono-num mt-0.5">
              ฿{formatCurrency(monthRevenue.grandTotal.monthlyNew)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30">
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
              รับชำระระหว่างเดือน
            </p>
            <p className="text-base font-bold text-emerald-800 dark:text-emerald-300 font-mono-num mt-0.5">
              ฿{formatCurrency(monthRevenue.grandTotal.monthlyPaid)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              คงเหลือยกไป ณ {getCurrentMonthEndLabel(selectedMonth)}
            </p>
            <p className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono-num mt-0.5">
              ฿{formatCurrency(monthRevenue.grandTotal.closing)}
            </p>
          </div>
        </div>

        {/* Body Content */}
        <div className="mt-4 flex-1 min-h-0 overflow-auto">
          {activeTab === 'revenue' ? (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 dark:text-slate-300">
                  รายการบันทึกในเดือนนี้:{' '}
                  <strong className="font-mono-num text-slate-900 dark:text-slate-100">
                    {monthRevenue.grandTotal.monthRecordCount}
                  </strong>{' '}
                  รายการ · ไฟล์แนบ{' '}
                  <strong className="font-mono-num text-slate-900 dark:text-slate-100">
                    {monthRevenue.grandTotal.monthAttachmentCount}
                  </strong>{' '}
                  ไฟล์
                </span>
                <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showAllAccounts}
                    onChange={(e) => setShowAllAccounts(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                  />
                  <span>แสดงครบทั้ง 52 รหัส</span>
                </label>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                    <tr>
                      <th className="text-center font-semibold px-2.5 py-2 w-12">ลำดับ</th>
                      <th className="text-left font-semibold px-3 py-2">รหัส / ประเภทสิทธิลูกหนี้</th>
                      <th className="text-right font-semibold px-3 py-2 whitespace-nowrap">ยอดยกมา</th>
                      <th className="text-right font-semibold px-3 py-2 whitespace-nowrap">รายได้เดือนนี้</th>
                      <th className="text-right font-semibold px-3 py-2 whitespace-nowrap">รับชำระ</th>
                      <th className="text-right font-semibold px-3 py-2 whitespace-nowrap">คงเหลือยกไป</th>
                      <th className="text-center font-semibold px-2.5 py-2 whitespace-nowrap">รายการ/ไฟล์</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[
                      {
                        label: GROUP_1_LABEL,
                        rows: displayedGroup1,
                        total: monthRevenue.group1Total,
                      },
                      {
                        label: GROUP_2_LABEL,
                        rows: displayedGroup2,
                        total: monthRevenue.group2Total,
                      },
                    ].map((section) => (
                      <React.Fragment key={section.label}>
                        <tr className="bg-slate-100/80 dark:bg-slate-800/70 font-semibold text-slate-900 dark:text-slate-100">
                          <td className="px-3 py-2" colSpan={7}>
                            {section.label}
                          </td>
                        </tr>
                        {section.rows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="px-3 py-4 text-center text-slate-400 dark:text-slate-500"
                            >
                              ไม่มียอดเคลื่อนไหวในหมวดนี้สำหรับเดือน {formatThaiMonth(selectedMonth)}
                            </td>
                          </tr>
                        ) : (
                          section.rows.map((r) => (
                            <tr
                              key={r.code}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="px-2.5 py-2 text-center font-mono-num text-slate-500">
                                {r.seq}
                              </td>
                              <td className="px-3 py-2">
                                <p className="font-mono-num text-[11px] text-emerald-800 dark:text-emerald-300">
                                  {r.code}
                                </p>
                                <p className="text-slate-800 dark:text-slate-200">{r.name}</p>
                              </td>
                              <td className="px-3 py-2 text-right font-mono-num text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {formatCurrency(r.opening)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono-num font-medium text-sky-700 dark:text-sky-400 whitespace-nowrap">
                                {formatCurrency(r.monthlyNew)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono-num font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                {formatCurrency(r.monthlyPaid)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {formatCurrency(r.closing)}
                              </td>
                              <td className="px-2.5 py-2 text-center font-mono-num text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                {r.monthRecordCount} / {r.monthAttachmentCount}
                              </td>
                            </tr>
                          ))
                        )}
                        <tr className="bg-slate-50/90 dark:bg-slate-800/50 font-semibold text-slate-900 dark:text-slate-100">
                          <td className="px-3 py-2 text-right" colSpan={2}>
                            รวมหมวด
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num whitespace-nowrap">
                            {formatCurrency(section.total.opening)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num text-sky-800 dark:text-sky-300 whitespace-nowrap">
                            {formatCurrency(section.total.monthlyNew)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                            {formatCurrency(section.total.monthlyPaid)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num whitespace-nowrap">
                            {formatCurrency(section.total.closing)}
                          </td>
                          <td className="px-2.5 py-2 text-center font-mono-num whitespace-nowrap">
                            {section.total.monthRecordCount} / {section.total.monthAttachmentCount}
                          </td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                  <tfoot className="bg-emerald-50 dark:bg-emerald-950/50 font-bold text-slate-900 dark:text-slate-100 border-t-2 border-emerald-200 dark:border-emerald-800">
                    <tr>
                      <td className="px-3 py-2.5 text-right" colSpan={2}>
                        รวมทั้งหมดประจำเดือน {formatThaiMonth(selectedMonth)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num whitespace-nowrap">
                        {formatCurrency(monthRevenue.grandTotal.opening)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num text-sky-800 dark:text-sky-300 whitespace-nowrap">
                        {formatCurrency(monthRevenue.grandTotal.monthlyNew)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                        {formatCurrency(monthRevenue.grandTotal.monthlyPaid)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num whitespace-nowrap">
                        {formatCurrency(monthRevenue.grandTotal.closing)}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-mono-num whitespace-nowrap">
                        {monthRevenue.grandTotal.monthRecordCount} /{' '}
                        {monthRevenue.grandTotal.monthAttachmentCount}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Official Source PDF (shown prominently on October 2569) */}
              {isOct69 && (
                <div className="border border-rose-200 dark:border-rose-900/70 bg-rose-50/50 dark:bg-rose-950/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <FileText className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {OFFICIAL_OCT69_PDF_NAME}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        รายงานสรุปต้นฉบับประจำเดือนตุลาคม 2569 (อ้างอิงยอดยกมา ฿13,552,130.24 / รายได้ ฿8,145,084.02)
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewItem({
                          fileName: OFFICIAL_OCT69_PDF_NAME,
                          fileType: 'application/pdf',
                          url: resolvePublicAssetUrl(OFFICIAL_OCT69_PDF_URL),
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>เปิดดู PDF</span>
                    </button>
                    <a
                      href={resolvePublicAssetUrl(OFFICIAL_OCT69_PDF_URL)}
                      download={OFFICIAL_OCT69_PDF_NAME}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>ดาวน์โหลด</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Uploaded Attachments for Selected Month */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                    ไฟล์เอกสารแนบในทะเบียนคุมประจำเดือน {formatThaiMonth(selectedMonth)} (
                    {monthAttachments.length} รายการ)
                  </h3>
                </div>

                {loadingAtt ? (
                  <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    กำลังโหลดรายการเอกสารแนบ...
                  </p>
                ) : monthAttachments.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-2">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      ยังไม่มีไฟล์เอกสารแนบในเดือน {formatThaiMonth(selectedMonth)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      สามารถนำเข้าไฟล์ทะเบียนคุมหรือเปิดดูรายได้เดือนนี้ได้ที่แท็บ &quot;รายได้เดือน&quot;
                    </p>
                    {canCreateDebtor && (
                      <button
                        type="button"
                        onClick={() => onOpenImportModal(selectedMonth)}
                        className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>นำเข้าไฟล์ทะเบียนคุมเดือนนี้</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {monthAttachments.map(({ attachment, debtor }) => {
                      const isLink = attachment.fileType === 'text/uri-list';
                      const canPreview =
                        attachment.fileType.startsWith('image/') ||
                        attachment.fileType === 'application/pdf';
                      return (
                        <div
                          key={`${debtor.id}_${attachment.id}`}
                          className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            {isLink ? (
                              <Link2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                            ) : (
                              <FileText className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {attachment.fileName}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                <span className="font-mono-num">{debtor.docNumber}</span> ·{' '}
                                {debtor.debtorName} · {attachment.docType}
                                {attachment.fileSize > 0
                                  ? ` · ${formatFileSize(attachment.fileSize)}`
                                  : ''}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isLink ? (
                              <a
                                href={attachment.dataUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 rounded-md hover:bg-emerald-100"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>เปิดลิงก์</span>
                              </a>
                            ) : (
                              <>
                                {canPreview && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewItem({
                                        fileName: attachment.fileName,
                                        fileType: attachment.fileType,
                                        url: resolvePublicAssetUrl(attachment.dataUrl),
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>ดูตัวอย่าง</span>
                                  </button>
                                )}
                                <a
                                  href={resolvePublicAssetUrl(attachment.dataUrl)}
                                  download={attachment.fileName}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>ดาวน์โหลด</span>
                                </a>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Inline File Preview */}
              {previewItem && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 bg-slate-50 dark:bg-slate-950">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      ตัวอย่างเอกสาร: {previewItem.fileName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewItem(null)}
                      className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0 ml-2"
                    >
                      ปิดตัวอย่าง
                    </button>
                  </div>
                  {previewItem.fileType.startsWith('image/') ? (
                    <img
                      src={previewItem.url}
                      alt={previewItem.fileName}
                      className="max-h-[420px] mx-auto rounded-lg border border-slate-200 dark:border-slate-800 object-contain bg-white"
                    />
                  ) : (
                    <iframe
                      src={previewItem.url}
                      title={previewItem.fileName}
                      className="w-full h-[460px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
