import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Pencil, Printer, X } from 'lucide-react';
import {
  DEFAULT_SIGNOFF_NAMES,
  GROUP_1_LABEL,
  GROUP_2_LABEL,
  OFFICIAL_ACCOUNTS,
} from '../data/officialAccounts';
import { saveReportSignoff } from '../services/firestoreService';
import {
  DebtorRecord,
  PaymentRecord,
  ReportSignoff,
  RolePermission,
  UserProfile,
} from '../types';
import {
  downloadCsv,
  formatCurrency,
  formatThaiMonth,
  getCurrentMonthEndLabel,
  getPrevMonthEndLabel,
  getTodayIsoDate,
} from '../utils/formatters';

interface MonthlyPdfReportViewProps {
  debtors: DebtorRecord[];
  payments: PaymentRecord[];
  signoffs: Record<string, ReportSignoff>;
  selectedMonth: string;
  onSelectMonth: (m: string) => void;
  currentUser: UserProfile;
  permissions: RolePermission;
  onRefreshData: () => Promise<void>;
}

function isSeededOct69DebtorId(id: string): boolean {
  return id.startsWith('deb_oct69_');
}

export const MonthlyPdfReportView: React.FC<MonthlyPdfReportViewProps> = ({
  debtors,
  payments,
  signoffs,
  selectedMonth,
  onSelectMonth,
  currentUser,
  permissions,
  onRefreshData,
}) => {
  const [dataSourceMode, setDataSourceMode] = useState<'official_plus_live' | 'live_only'>(
    'official_plus_live'
  );
  const [showSignatoryModal, setShowSignatoryModal] = useState(false);
  const [savingSignoff, setSavingSignoff] = useState(false);

  const monthOptions = useMemo(() => {
    const set = new Set<string>(['2026-10', '2026-11', '2026-12', getTodayIsoDate().slice(0, 7)]);
    debtors.forEach((d) => set.add(d.fiscalMonth));
    payments.forEach((p) => set.add(p.fiscalMonth));
    return Array.from(set).sort().reverse();
  }, [debtors, payments]);

  const currentSignoff: ReportSignoff = useMemo(() => {
    const existing = signoffs[selectedMonth];
    if (existing) return existing;
    return {
      fiscalMonth: selectedMonth,
      monthLabel: formatThaiMonth(selectedMonth),
      reporterName: DEFAULT_SIGNOFF_NAMES.reporterName,
      reporterTitle: DEFAULT_SIGNOFF_NAMES.reporterTitle,
      verifierName: DEFAULT_SIGNOFF_NAMES.verifierName,
      verifierTitle: DEFAULT_SIGNOFF_NAMES.verifierTitle,
      verifierApproved: false,
      verifierUid: '',
      verifierApprovedAt: '',
      directorName: DEFAULT_SIGNOFF_NAMES.directorName,
      directorTitle: DEFAULT_SIGNOFF_NAMES.directorTitle,
      directorSubtitle: DEFAULT_SIGNOFF_NAMES.directorSubtitle,
      directorApproved: false,
      directorUid: '',
      directorApprovedAt: '',
      status: 'draft',
    };
  }, [signoffs, selectedMonth]);

  const [editReporterName, setEditReporterName] = useState(currentSignoff.reporterName);
  const [editReporterTitle, setEditReporterTitle] = useState(currentSignoff.reporterTitle);
  const [editVerifierName, setEditVerifierName] = useState(currentSignoff.verifierName);
  const [editVerifierTitle, setEditVerifierTitle] = useState(currentSignoff.verifierTitle);
  const [editDirectorName, setEditDirectorName] = useState(currentSignoff.directorName);
  const [editDirectorTitle, setEditDirectorTitle] = useState(currentSignoff.directorTitle);
  const [editDirectorSubtitle, setEditDirectorSubtitle] = useState(
    currentSignoff.directorSubtitle
  );

  // Compute all 52 rows matching the attached official PDF format
  const reportData = useMemo(() => {
    const includeOfficialOctBaseline = dataSourceMode === 'official_plus_live';

    const rows = OFFICIAL_ACCOUNTS.map((acc) => {
      // If includeOfficialOctBaseline is true:
      // - For 2026-10: opening = openingBalanceSep2569, new = pdfOctNew + non-seed live debtors in 2026-10, paid = pdfOctPaid + non-seed live payments in 2026-10
      // - For months > 2026-10: opening rolls forward from pdfOctClosing + prior live movements after 2026-10
      let opening = acc.openingBalanceSep2569;
      let monthlyNew = 0;
      let monthlyPaid = 0;

      if (includeOfficialOctBaseline && selectedMonth === '2026-10') {
        const extraDebtors = debtors.filter(
          (d) =>
            d.accountCode === acc.code &&
            d.fiscalMonth === '2026-10' &&
            !isSeededOct69DebtorId(d.id)
        );
        const extraPayments = payments.filter(
          (p) =>
            p.accountCode === acc.code &&
            p.fiscalMonth === '2026-10' &&
            !isSeededOct69DebtorId(p.debtorId)
        );
        monthlyNew = acc.pdfOctNew + extraDebtors.reduce((s, d) => s + d.amount, 0);
        monthlyPaid = acc.pdfOctPaid + extraPayments.reduce((s, p) => s + p.amount, 0);
      } else if (includeOfficialOctBaseline && selectedMonth > '2026-10') {
        const prevExtraDebtors = debtors.filter(
          (d) =>
            d.accountCode === acc.code &&
            ((d.fiscalMonth === '2026-10' && !isSeededOct69DebtorId(d.id)) ||
              (d.fiscalMonth > '2026-10' && d.fiscalMonth < selectedMonth))
        );
        const prevExtraPayments = payments.filter(
          (p) =>
            p.accountCode === acc.code &&
            ((p.fiscalMonth === '2026-10' && !isSeededOct69DebtorId(p.debtorId)) ||
              (p.fiscalMonth > '2026-10' && p.fiscalMonth < selectedMonth))
        );
        opening =
          acc.pdfOctClosing +
          prevExtraDebtors.reduce((s, d) => s + d.amount, 0) -
          prevExtraPayments.reduce((s, p) => s + p.amount, 0);

        monthlyNew = debtors
          .filter((d) => d.accountCode === acc.code && d.fiscalMonth === selectedMonth)
          .reduce((s, d) => s + d.amount, 0);
        monthlyPaid = payments
          .filter((p) => p.accountCode === acc.code && p.fiscalMonth === selectedMonth)
          .reduce((s, p) => s + p.amount, 0);
      } else {
        // Pure Live Firestore Ledger mode (starting from Sep 30, 2569 opening balance)
        const prevDebtors = debtors.filter(
          (d) => d.accountCode === acc.code && d.fiscalMonth < selectedMonth
        );
        const prevPayments = payments.filter(
          (p) => p.accountCode === acc.code && p.fiscalMonth < selectedMonth
        );
        opening =
          acc.openingBalanceSep2569 +
          prevDebtors.reduce((s, d) => s + d.amount, 0) -
          prevPayments.reduce((s, p) => s + p.amount, 0);

        monthlyNew = debtors
          .filter((d) => d.accountCode === acc.code && d.fiscalMonth === selectedMonth)
          .reduce((s, d) => s + d.amount, 0);
        monthlyPaid = payments
          .filter((p) => p.accountCode === acc.code && p.fiscalMonth === selectedMonth)
          .reduce((s, p) => s + p.amount, 0);
      }

      const closing = Number((opening + monthlyNew - monthlyPaid).toFixed(2));
      return {
        ...acc,
        opening,
        monthlyNew,
        monthlyPaid,
        closing,
      };
    });

    const group1 = rows.filter((r) => r.groupCode === '1102050101');
    const group2 = rows.filter((r) => r.groupCode === '1102050102');

    const sumGroup = (list: typeof rows) =>
      list.reduce(
        (acc, r) => ({
          opening: acc.opening + r.opening,
          monthlyNew: acc.monthlyNew + r.monthlyNew,
          monthlyPaid: acc.monthlyPaid + r.monthlyPaid,
          closing: acc.closing + r.closing,
        }),
        { opening: 0, monthlyNew: 0, monthlyPaid: 0, closing: 0 }
      );

    const group1Total = sumGroup(group1);
    const group2Total = sumGroup(group2);
    const grandTotal = {
      opening: group1Total.opening + group2Total.opening,
      monthlyNew: group1Total.monthlyNew + group2Total.monthlyNew,
      monthlyPaid: group1Total.monthlyPaid + group2Total.monthlyPaid,
      closing: group1Total.closing + group2Total.closing,
    };

    return { group1, group2, group1Total, group2Total, grandTotal };
  }, [debtors, payments, selectedMonth, dataSourceMode]);

  function openEditSignatories() {
    setEditReporterName(currentSignoff.reporterName);
    setEditReporterTitle(currentSignoff.reporterTitle);
    setEditVerifierName(currentSignoff.verifierName);
    setEditVerifierTitle(currentSignoff.verifierTitle);
    setEditDirectorName(currentSignoff.directorName);
    setEditDirectorTitle(currentSignoff.directorTitle);
    setEditDirectorSubtitle(currentSignoff.directorSubtitle);
    setShowSignatoryModal(true);
  }

  async function handleSaveSignatories(e: React.FormEvent) {
    e.preventDefault();
    setSavingSignoff(true);
    try {
      await saveReportSignoff({
        ...currentSignoff,
        reporterName: editReporterName,
        reporterTitle: editReporterTitle,
        verifierName: editVerifierName,
        verifierTitle: editVerifierTitle,
        directorName: editDirectorName,
        directorTitle: editDirectorTitle,
        directorSubtitle: editDirectorSubtitle,
      });
      setShowSignatoryModal(false);
      await onRefreshData();
    } finally {
      setSavingSignoff(false);
    }
  }

  async function handleVerifySignoff() {
    setSavingSignoff(true);
    try {
      await saveReportSignoff({
        ...currentSignoff,
        verifierApproved: true,
        verifierUid: currentUser.uid,
        verifierApprovedAt: getTodayIsoDate(),
        status: currentSignoff.directorApproved ? 'approved' : 'verified',
      });
      await onRefreshData();
    } finally {
      setSavingSignoff(false);
    }
  }

  async function handleDirectorSignoff() {
    setSavingSignoff(true);
    try {
      await saveReportSignoff({
        ...currentSignoff,
        directorApproved: true,
        directorUid: currentUser.uid,
        directorApprovedAt: getTodayIsoDate(),
        status: 'approved',
      });
      await onRefreshData();
    } finally {
      setSavingSignoff(false);
    }
  }

  function handleExportCsv() {
    const prevLabel = getPrevMonthEndLabel(selectedMonth);
    const currLabel = getCurrentMonthEndLabel(selectedMonth);
    const header = [
      'ลำดับ',
      'รหัสบัญชี',
      'รายการ',
      `ยอดลูกหนี้ยกมา ณ ${prevLabel}`,
      'ยอดลูกหนี้ของเดือน',
      'ยอดรับชำระระหว่างเดือน',
      `ยอดลูกหนี้ยกไป ณ ${currLabel}`,
      'หมายเหตุ',
    ];
    const allRows = [
      [GROUP_1_LABEL, '', '', '', '', '', '', ''],
      ...reportData.group1.map((r) => [
        r.seq,
        r.code,
        r.name,
        r.opening.toFixed(2),
        r.monthlyNew.toFixed(2),
        r.monthlyPaid.toFixed(2),
        r.closing.toFixed(2),
        r.defaultNote,
      ]),
      [
        '',
        '',
        'รวม (รหัส 1102050101)',
        reportData.group1Total.opening.toFixed(2),
        reportData.group1Total.monthlyNew.toFixed(2),
        reportData.group1Total.monthlyPaid.toFixed(2),
        reportData.group1Total.closing.toFixed(2),
        '',
      ],
      [GROUP_2_LABEL, '', '', '', '', '', '', ''],
      ...reportData.group2.map((r) => [
        r.seq,
        r.code,
        r.name,
        r.opening.toFixed(2),
        r.monthlyNew.toFixed(2),
        r.monthlyPaid.toFixed(2),
        r.closing.toFixed(2),
        r.defaultNote,
      ]),
      [
        '',
        '',
        'รวม (รหัส 1102050102)',
        reportData.group2Total.opening.toFixed(2),
        reportData.group2Total.monthlyNew.toFixed(2),
        reportData.group2Total.monthlyPaid.toFixed(2),
        reportData.group2Total.closing.toFixed(2),
        '',
      ],
      [
        '',
        '',
        'รวมทั้งหมด',
        reportData.grandTotal.opening.toFixed(2),
        reportData.grandTotal.monthlyNew.toFixed(2),
        reportData.grandTotal.monthlyPaid.toFixed(2),
        reportData.grandTotal.closing.toFixed(2),
        '',
      ],
    ];
    downloadCsv(`รายงานสรุปลูกหนี้แต่ละสิทธิ_${selectedMonth}.csv`, [header, ...allRows]);
  }

  const prevEndLabel = getPrevMonthEndLabel(selectedMonth);
  const currEndLabel = getCurrentMonthEndLabel(selectedMonth);

  return (
    <div className="space-y-5">
      {/* Screen Control Bar */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            รายงานสรุปการเรียกเก็บลูกหนี้และยอดคงเหลือแต่ละสิทธิ (52 รายการ)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            รูปแบบมาตรฐานงานประกันสุขภาพฯ โรงพยาบาลสังขละบุรี จังหวัดกาญจนบุรี
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={selectedMonth}
            onChange={(e) => onSelectMonth(e.target.value)}
            className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-500"
          >
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {formatThaiMonth(m)}
              </option>
            ))}
          </select>

          <select
            value={dataSourceMode}
            onChange={(e) =>
              setDataSourceMode(e.target.value as 'official_plus_live' | 'live_only')
            }
            className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-500"
          >
            <option value="official_plus_live">ฐานข้อมูลรายงาน ต.ค. 69 + บันทึกเพิ่มเติม</option>
            <option value="live_only">คำนวณจากยอดบันทึกจริงในระบบเท่านั้น</option>
          </select>

          {(currentUser.role === 'admin' ||
            currentUser.role === 'insurance_head' ||
            currentUser.role === 'director') && (
            <button
              type="button"
              onClick={openEditSignatories}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>แก้ไขผู้ลงนาม</span>
            </button>
          )}

          {permissions.canExportReport && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>ส่งออก Excel (CSV)</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 dark:bg-emerald-600 rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                <span>พิมพ์ / บันทึก PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sign-off Workflow Status Bar */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-3">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            สถานะการลงนามรับรองงวดเดือน:
          </span>
          <span>
            1. ผู้ตรวจสอบ:{' '}
            {currentSignoff.verifierApproved ? (
              <strong className="text-emerald-700 dark:text-emerald-400">ตรวจสอบแล้ว</strong>
            ) : (
              <strong className="text-amber-700 dark:text-amber-400">รอตรวจสอบ</strong>
            )}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            2. ผู้อำนวยการ รพ.:{' '}
            {currentSignoff.directorApproved ? (
              <strong className="text-emerald-700 dark:text-emerald-400">รับรองแล้ว</strong>
            ) : (
              <strong className="text-amber-700 dark:text-amber-400">รอลงนามรับรอง</strong>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {permissions.canVerifyReport && !currentSignoff.verifierApproved && (
            <button
              type="button"
              disabled={savingSignoff}
              onClick={handleVerifySignoff}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 dark:bg-emerald-600 rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>ลงนามตรวจสอบรายงาน</span>
            </button>
          )}
          {permissions.canApproveReport && !currentSignoff.directorApproved && (
            <button
              type="button"
              disabled={savingSignoff}
              onClick={handleDirectorSignoff}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-slate-700 rounded-lg hover:bg-slate-800 dark:hover:bg-slate-600 cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>ลงนามรับรองรายงาน (ผอ.)</span>
            </button>
          )}
        </div>
      </div>

      {/* Official PDF Format Sheet */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 print-table-wrapper">
        {/* Official Centered Header matching PDF */}
        <div className="text-center mb-5 space-y-0.5">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            รายงานสรุปการเรียกเก็บลูกหนี้และยอดคงเหลือลูกหนี้แต่ละสิทธิ
          </h2>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            ประจำเดือน...{formatThaiMonth(selectedMonth)}.......
          </p>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            งานประกันสุขภาพฯ โรงพยาบาลสังขละบุรี จังหวัดกาญจนบุรี
          </p>
        </div>

        {/* Exact 7-Column Official Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-slate-400 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100">
                <th className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-center font-semibold w-12">
                  ลำดับ
                </th>
                <th className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-center font-semibold" colSpan={2}>
                  รายการ
                </th>
                <th className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-center font-semibold w-32">
                  ยอดลูกหนี้ยกมา
                  <br />
                  ณ..{prevEndLabel}..
                </th>
                <th className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-center font-semibold w-32">
                  ยอดลูกหนี้ของเดือน
                </th>
                <th className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-center font-semibold w-32">
                  ยอดรับชำระระหว่างเดือน
                </th>
                <th className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-center font-semibold w-32">
                  ยอดลูกหนี้ยกไป
                  <br />
                  ณ..{currEndLabel}..
                </th>
                <th className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-center font-semibold w-32">
                  หมายเหตุ
                </th>
              </tr>
            </thead>
            <tbody>
              {/* Group 1 Header */}
              <tr className="bg-slate-100 dark:bg-slate-800 font-semibold text-slate-900 dark:text-slate-100">
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5" colSpan={8}>
                  {GROUP_1_LABEL}
                </td>
              </tr>
              {reportData.group1.map((row) => (
                <tr key={row.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-center font-mono-num">
                    {row.seq}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 font-mono-num whitespace-nowrap w-32">
                    {row.code}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-slate-900 dark:text-slate-100">
                    {row.name}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-right font-mono-num">
                    {formatCurrency(row.opening)}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-right font-mono-num">
                    {row.monthlyNew !== 0 ? formatCurrency(row.monthlyNew) : ''}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-right font-mono-num">
                    {row.monthlyPaid !== 0 ? formatCurrency(row.monthlyPaid) : ''}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-right font-mono-num font-medium">
                    {formatCurrency(row.closing)}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-center text-slate-700 dark:text-slate-300">
                    {row.defaultNote}
                  </td>
                </tr>
              ))}
              {/* Group 1 Subtotal */}
              <tr className="bg-amber-50/70 dark:bg-amber-950/40 font-bold text-slate-900 dark:text-slate-100">
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5 text-center" colSpan={3}>
                  รวม
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5 text-right font-mono-num">
                  {formatCurrency(reportData.group1Total.opening)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5 text-right font-mono-num">
                  {formatCurrency(reportData.group1Total.monthlyNew)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5 text-right font-mono-num">
                  {formatCurrency(reportData.group1Total.monthlyPaid)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5 text-right font-mono-num">
                  {formatCurrency(reportData.group1Total.closing)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5" />
              </tr>

              {/* Group 2 Header */}
              <tr className="bg-slate-100 dark:bg-slate-800 font-semibold text-slate-900 dark:text-slate-100">
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5" colSpan={8}>
                  {GROUP_2_LABEL}
                </td>
              </tr>
              {reportData.group2.map((row) => (
                <tr key={row.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-center font-mono-num">
                    {row.seq}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 font-mono-num whitespace-nowrap w-32">
                    {row.code}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-slate-900 dark:text-slate-100">
                    {row.name}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-right font-mono-num">
                    {formatCurrency(row.opening)}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-right font-mono-num">
                    {row.monthlyNew !== 0 ? formatCurrency(row.monthlyNew) : ''}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-right font-mono-num">
                    {row.monthlyPaid !== 0 ? formatCurrency(row.monthlyPaid) : ''}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-right font-mono-num font-medium">
                    {formatCurrency(row.closing)}
                  </td>
                  <td className="border border-slate-400 dark:border-slate-700 px-2 py-1 text-center text-slate-700 dark:text-slate-300">
                    {row.defaultNote}
                  </td>
                </tr>
              ))}
              {/* Group 2 Subtotal */}
              <tr className="bg-amber-50/70 dark:bg-amber-950/40 font-bold text-slate-900 dark:text-slate-100">
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5 text-center" colSpan={3}>
                  รวม
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5 text-right font-mono-num">
                  {formatCurrency(reportData.group2Total.opening)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5 text-right font-mono-num">
                  {formatCurrency(reportData.group2Total.monthlyNew)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5 text-right font-mono-num">
                  {formatCurrency(reportData.group2Total.monthlyPaid)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5 text-right font-mono-num">
                  {formatCurrency(reportData.group2Total.closing)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-1.5" />
              </tr>

              {/* Grand Total */}
              <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-slate-900 dark:text-slate-100">
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-center" colSpan={3}>
                  รวมทั้งหมด
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-right font-mono-num">
                  {formatCurrency(reportData.grandTotal.opening)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-right font-mono-num">
                  {formatCurrency(reportData.grandTotal.monthlyNew)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-right font-mono-num">
                  {formatCurrency(reportData.grandTotal.monthlyPaid)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-2 text-right font-mono-num">
                  {formatCurrency(reportData.grandTotal.closing)}
                </td>
                <td className="border border-slate-400 dark:border-slate-700 px-2 py-2" />
              </tr>
            </tbody>
          </table>
        </div>

        {/* Official 3-Column Signatory Block matching Page 3 of PDF */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-10 pb-4 text-center text-xs text-slate-900 dark:text-slate-100 print-break-inside-avoid">
          <div className="space-y-1">
            <p className="font-medium">{currentSignoff.reporterName}</p>
            <p>ตำแหน่ง {currentSignoff.reporterTitle}</p>
            <p className="font-semibold pt-0.5">ผู้รายงาน</p>
          </div>

          <div className="space-y-1">
            <p className="font-medium">{currentSignoff.verifierName}</p>
            <p>ตำแหน่ง {currentSignoff.verifierTitle}</p>
            <p className="font-semibold pt-0.5">
              ผู้ตรวจสอบ
              {currentSignoff.verifierApproved && (
                <span className="text-emerald-700 dark:text-emerald-400 font-normal ml-1.5">
                  (ตรวจสอบแล้ว {currentSignoff.verifierApprovedAt})
                </span>
              )}
            </p>
          </div>

          <div className="space-y-1">
            <p className="font-medium">{currentSignoff.directorName}</p>
            <p>ตำแหน่ง {currentSignoff.directorTitle}</p>
            {currentSignoff.directorSubtitle && <p>{currentSignoff.directorSubtitle}</p>}
            <p className="font-semibold pt-0.5">
              ผู้รับรอง
              {currentSignoff.directorApproved && (
                <span className="text-emerald-700 dark:text-emerald-400 font-normal ml-1.5">
                  (รับรองแล้ว {currentSignoff.directorApprovedAt})
                </span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Edit Signatories Modal */}
      {showSignatoryModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                ตั้งค่ารายชื่อผู้ลงนามรายงานประจำเดือน
              </h2>
              <button
                type="button"
                onClick={() => setShowSignatoryModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveSignatories} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    ชื่อผู้รายงาน
                  </label>
                  <input
                    type="text"
                    required
                    value={editReporterName}
                    onChange={(e) => setEditReporterName(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    ตำแหน่งผู้รายงาน
                  </label>
                  <input
                    type="text"
                    required
                    value={editReporterTitle}
                    onChange={(e) => setEditReporterTitle(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    ชื่อผู้ตรวจสอบ
                  </label>
                  <input
                    type="text"
                    required
                    value={editVerifierName}
                    onChange={(e) => setEditVerifierName(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    ตำแหน่งผู้ตรวจสอบ
                  </label>
                  <input
                    type="text"
                    required
                    value={editVerifierTitle}
                    onChange={(e) => setEditVerifierTitle(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    ชื่อผู้รับรอง (ผอ.)
                  </label>
                  <input
                    type="text"
                    required
                    value={editDirectorName}
                    onChange={(e) => setEditDirectorName(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    ตำแหน่งผู้รับรอง
                  </label>
                  <input
                    type="text"
                    required
                    value={editDirectorTitle}
                    onChange={(e) => setEditDirectorTitle(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                  ข้อความตำแหน่งเพิ่มเติม (เช่น รักษาการในตำแหน่ง...)
                </label>
                <input
                  type="text"
                  value={editDirectorSubtitle}
                  onChange={(e) => setEditDirectorSubtitle(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                />
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSignatoryModal(false)}
                  className="px-4 py-2 text-sm bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingSignoff}
                  className="px-4 py-2 text-sm bg-emerald-700 dark:bg-emerald-600 text-white rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 cursor-pointer"
                >
                  {savingSignoff ? 'กำลังบันทึก...' : 'บันทึกผู้ลงนาม'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
