import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Database,
  Download,
  FileSpreadsheet,
  Plus,
  X,
} from 'lucide-react';
import { OFFICIAL_ACCOUNTS } from '../data/officialAccounts';
import { DebtorRecord, PaymentRecord, RolePermission } from '../types';
import {
  downloadCsv,
  formatCurrency,
  formatThaiDate,
  formatThaiMonth,
  getDaysOverdue,
  getTodayIsoDate,
} from '../utils/formatters';

interface DashboardViewProps {
  debtors: DebtorRecord[];
  payments: PaymentRecord[];
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
  permissions: RolePermission;
  isAdmin: boolean;
  hasSeededSystem: boolean;
  onSeedSampleData: () => Promise<void>;
  onNavigateTab: (tab: 'ledger' | 'daily' | 'monthly') => void;
  onOpenNewDebtor: () => void;
}

interface SchemeSlice {
  id: string;
  label: string;
  color: string;
  amount: number;
  pct: number;
}

const RANK_COLORS = [
  'bg-emerald-500',
  'bg-sky-500',
  'bg-violet-500',
  'bg-amber-500',
  'bg-rose-500',
  'bg-teal-500',
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  debtors,
  payments,
  selectedMonth,
  onSelectMonth,
  permissions,
  isAdmin,
  hasSeededSystem,
  onSeedSampleData,
  onNavigateTab,
  onOpenNewDebtor,
}) => {
  const [seeding, setSeeding] = useState(false);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);
  const [showOverdueModal, setShowOverdueModal] = useState(false);

  const monthOptions = useMemo(() => {
    const set = new Set<string>(['2026-10', '2026-11', '2026-12', getTodayIsoDate().slice(0, 7)]);
    debtors.forEach((d) => set.add(d.fiscalMonth));
    payments.forEach((p) => set.add(p.fiscalMonth));
    return Array.from(set).sort().reverse();
  }, [debtors, payments]);

  // 30+ Days Overdue Debtors List
  const overdue30List = useMemo(() => {
    return debtors
      .filter((d) => d.balance > 0 && d.status !== 'paid' && d.status !== 'cancelled')
      .map((d) => ({
        ...d,
        daysOverdue: getDaysOverdue(d.recordDate, d.dueDate),
      }))
      .filter((d) => d.daysOverdue >= 30)
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
  }, [debtors]);

  const overdue30Total = useMemo(
    () => overdue30List.reduce((s, d) => s + d.balance, 0),
    [overdue30List]
  );

  // Aging buckets across all unpaid active ledger records
  const agingBuckets = useMemo(() => {
    const active = debtors.filter(
      (d) => d.balance > 0 && d.status !== 'paid' && d.status !== 'cancelled'
    );
    let b0_15 = 0;
    let b16_29 = 0;
    let b30plus = 0;
    active.forEach((d) => {
      const days = getDaysOverdue(d.recordDate, d.dueDate);
      if (days >= 30) b30plus += d.balance;
      else if (days >= 16) b16_29 += d.balance;
      else b0_15 += d.balance;
    });
    const sum = Math.max(1, b0_15 + b16_29 + b30plus);
    return {
      total: b0_15 + b16_29 + b30plus,
      b0_15,
      b16_29,
      b30plus,
      p0_15: Math.round((b0_15 / sum) * 100),
      p16_29: Math.round((b16_29 / sum) * 100),
      p30plus: Math.round((b30plus / sum) * 100),
    };
  }, [debtors]);

  const stats = useMemo(() => {
    const baseSepOpening = OFFICIAL_ACCOUNTS.reduce(
      (sum, acc) => sum + acc.openingBalanceSep2569,
      0
    );

    const debtorsUpToPrevMonth = debtors.filter((d) => d.fiscalMonth < selectedMonth);
    const paymentsUpToPrevMonth = payments.filter((p) => p.fiscalMonth < selectedMonth);

    const openingBalance =
      baseSepOpening +
      debtorsUpToPrevMonth.reduce((s, d) => s + d.amount, 0) -
      paymentsUpToPrevMonth.reduce((s, p) => s + p.amount, 0);

    const monthDebtors = debtors.filter((d) => d.fiscalMonth === selectedMonth);
    const monthPayments = payments.filter((p) => p.fiscalMonth === selectedMonth);

    const monthlyNewAmount = monthDebtors.reduce((s, d) => s + d.amount, 0);
    const monthlyPaidAmount = monthPayments.reduce((s, p) => s + p.amount, 0);
    const totalOutstanding = openingBalance + monthlyNewAmount - monthlyPaidAmount;

    // Closing balance per official account
    const allAccountBalances = OFFICIAL_ACCOUNTS.map((acc) => {
      const prevAdd = debtors
        .filter((d) => d.accountCode === acc.code && d.fiscalMonth < selectedMonth)
        .reduce((s, d) => s + d.amount, 0);
      const prevPay = payments
        .filter((p) => p.accountCode === acc.code && p.fiscalMonth < selectedMonth)
        .reduce((s, p) => s + p.amount, 0);
      const curAdd = monthDebtors
        .filter((d) => d.accountCode === acc.code)
        .reduce((s, d) => s + d.amount, 0);
      const curPay = monthPayments
        .filter((p) => p.accountCode === acc.code)
        .reduce((s, p) => s + p.amount, 0);
      const closing = Math.max(
        0,
        acc.openingBalanceSep2569 + prevAdd - prevPay + curAdd - curPay
      );
      return {
        code: acc.code,
        groupCode: acc.groupCode,
        name: acc.name,
        closing,
      };
    });

    // Scheme classification for Donut Chart
    const schemeTotals = {
      uc: 0,
      cgd: 0,
      sss: 0,
      migrant_status: 0,
      external: 0,
    };

    allAccountBalances.forEach((a) => {
      if (a.groupCode === '1102050102') {
        schemeTotals.external += a.closing;
      } else if (a.code.includes('.20') || a.code.includes('.21') || a.code.includes('.22') || a.code.includes('.10')) {
        schemeTotals.uc += a.closing;
      } else if (a.code.includes('.40')) {
        schemeTotals.cgd += a.closing;
      } else if (a.code.includes('.30') || a.code.includes('.31')) {
        schemeTotals.sss += a.closing;
      } else {
        schemeTotals.migrant_status += a.closing;
      }
    });

    const totalSchemes = Math.max(
      1,
      schemeTotals.uc +
        schemeTotals.cgd +
        schemeTotals.sss +
        schemeTotals.migrant_status +
        schemeTotals.external
    );

    const schemeSlices: SchemeSlice[] = [
      {
        id: 'external',
        label: 'บุคคลภายนอก / อปท. / พรบ.',
        color: '#E11D48',
        amount: schemeTotals.external,
        pct: Math.round((schemeTotals.external / totalSchemes) * 100),
      },
      {
        id: 'migrant',
        label: 'ต่างด้าว / บุคคลมีปัญหาสถานะฯ',
        color: '#D97706',
        amount: schemeTotals.migrant_status,
        pct: Math.round((schemeTotals.migrant_status / totalSchemes) * 100),
      },
      {
        id: 'cgd',
        label: 'จ่ายตรงกรมบัญชีกลาง',
        color: '#0284C7',
        amount: schemeTotals.cgd,
        pct: Math.round((schemeTotals.cgd / totalSchemes) * 100),
      },
      {
        id: 'uc',
        label: 'บัตรทอง (UC) / ฉุกเฉิน',
        color: '#059669',
        amount: schemeTotals.uc,
        pct: Math.round((schemeTotals.uc / totalSchemes) * 100),
      },
      {
        id: 'sss',
        label: 'ประกันสังคม / กองทุนทดแทน',
        color: '#7C3AED',
        amount: schemeTotals.sss,
        pct: Math.round((schemeTotals.sss / totalSchemes) * 100),
      },
    ].filter((s) => s.amount > 0);

    const topAccounts = allAccountBalances
      .filter((a) => a.closing > 0)
      .sort((a, b) => b.closing - a.closing)
      .slice(0, 6);

    const today = getTodayIsoDate();
    const todayPayments = payments.filter((p) => p.paymentDate === today);
    const latestDate =
      todayPayments.length > 0
        ? today
        : monthPayments.length > 0
          ? [...monthPayments].sort((a, b) =>
              b.paymentDate.localeCompare(a.paymentDate)
            )[0].paymentDate
          : today;

    const latestDayPayments = payments.filter((p) => p.paymentDate === latestDate);
    const latestDayTotal = latestDayPayments.reduce((s, p) => s + p.amount, 0);

    const collectionRate =
      monthlyNewAmount > 0
        ? Math.min(100, Math.round((monthlyPaidAmount / monthlyNewAmount) * 100))
        : 0;

    return {
      openingBalance,
      monthlyNewAmount,
      monthlyPaidAmount,
      totalOutstanding,
      collectionRate,
      monthDebtorsCount: monthDebtors.length,
      monthPaymentsCount: monthPayments.length,
      latestDate,
      latestDayTotal,
      latestDayCount: latestDayPayments.length,
      topAccounts,
      schemeSlices,
      totalSchemes,
    };
  }, [debtors, payments, selectedMonth]);

  // Dual-series daily chart (payments vs new receivables)
  const dailySeries = useMemo(() => {
    const [yStr, mStr] = selectedMonth.split('-');
    const daysInMonth = new Date(Number(yStr), Number(mStr), 0).getDate() || 31;
    const map = new Map<string, { paid: number; billed: number; count: number }>();

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${selectedMonth}-${String(day).padStart(2, '0')}`;
      map.set(iso, { paid: 0, billed: 0, count: 0 });
    }

    payments
      .filter((p) => p.fiscalMonth === selectedMonth)
      .forEach((p) => {
        const cur = map.get(p.paymentDate) || { paid: 0, billed: 0, count: 0 };
        map.set(p.paymentDate, {
          ...cur,
          paid: cur.paid + p.amount,
          count: cur.count + 1,
        });
      });

    debtors
      .filter((d) => d.fiscalMonth === selectedMonth)
      .forEach((d) => {
        const cur = map.get(d.recordDate) || { paid: 0, billed: 0, count: 0 };
        map.set(d.recordDate, {
          ...cur,
          billed: cur.billed + d.amount,
        });
      });

    const entries = Array.from(map.entries()).map(([date, v]) => ({
      date,
      dayNum: Number(date.slice(-2)),
      paid: v.paid,
      billed: v.billed,
      count: v.count,
    }));

    const maxAmount = Math.max(1, ...entries.map((e) => Math.max(e.paid, e.billed)));
    return { entries, maxAmount };
  }, [debtors, payments, selectedMonth]);

  const recentPayments = useMemo(() => {
    return [...payments]
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
      .slice(0, 6);
  }, [payments]);

  // SVG Donut ring geometry
  const donutSegments = useMemo(() => {
    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return stats.schemeSlices.map((slice) => {
      const length = (slice.amount / stats.totalSchemes) * circumference;
      const seg = {
        ...slice,
        radius,
        circumference,
        dashArray: `${Math.max(2, length)} ${circumference}`,
        dashOffset: -offset,
      };
      offset += length;
      return seg;
    });
  }, [stats.schemeSlices, stats.totalSchemes]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedSampleData();
    } finally {
      setSeeding(false);
    }
  };

  function handleExportOverdueCsv() {
    const header = [
      'เลขที่ทะเบียนคุม',
      'วันที่ตั้งหนี้',
      'วันครบกำหนด',
      'ค้างชำระ (วัน)',
      'รหัสบัญชี',
      'ชื่อลูกหนี้ / หน่วยงาน',
      'ยอดตั้งหนี้ (บาท)',
      'ยอดคงเหลือ (บาท)',
    ];
    const rows = overdue30List.map((d) => [
      d.docNumber,
      d.recordDate,
      d.dueDate || '-',
      d.daysOverdue,
      d.accountCode,
      d.debtorName,
      d.amount.toFixed(2),
      d.balance.toFixed(2),
    ]);
    downloadCsv(`แจ้งเตือนค้างชำระเกิน30วัน_${getTodayIsoDate()}.csv`, [header, ...rows]);
  }

  const hoveredEntry = dailySeries.entries.find((e) => e.date === hoveredDay);
  const maxTopBalance = Math.max(1, ...(stats.topAccounts.map((a) => a.closing)));

  return (
    <div className="space-y-6">
      {/* Workspace Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            แดชบอร์ดภาพรวมลูกหนี้และสถิติการรับชำระเงิน
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            ประจำเดือน {formatThaiMonth(selectedMonth)} · ข้อมูลทะเบียนคุม 52 ประเภทสิทธิ
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setShowOverdueModal(true)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              overdue30List.length > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/70'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Bell className="w-4 h-4 shrink-0" />
            <span>แจ้งเตือนค้างชำระ 30 วัน</span>
            <span className="font-mono-num font-bold">({overdue30List.length})</span>
          </button>

          <select
            aria-label="เลือกงวดเดือน"
            value={selectedMonth}
            onChange={(e) => onSelectMonth(e.target.value)}
            className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {formatThaiMonth(m)}
              </option>
            ))}
          </select>

          {permissions.canCreateDebtor && (
            <button
              type="button"
              onClick={onOpenNewDebtor}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>บันทึกบัญชีลูกหนี้</span>
            </button>
          )}
        </div>
      </div>

      {/* Optional Initial Seed Prompt for Admin */}
      {isAdmin && !hasSeededSystem && debtors.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              เริ่มต้นฐานข้อมูลทะเบียนคุมลูกหนี้ (เดือนตุลาคม 2569)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              ท่านสามารถนำเข้าข้อมูลตัวอย่างรายการส่งเบิกและการรับชำระเงินหลักจำนวน 6 รายการจากรายงาน ต.ค. 69 เพื่อทดลองระบบได้ทันที
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            <span>{seeding ? 'กำลังนำเข้าข้อมูล...' : 'นำเข้าข้อมูลตัวอย่าง ต.ค. 69'}</span>
          </button>
        </div>
      )}

      {/* 4 Colorful Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ยอดลูกหนี้ค้างชำระรวมสุทธิ
            </p>
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono-num mt-2">
            ฿{formatCurrency(stats.totalOutstanding)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            ยกมาจากงวดก่อน ฿{formatCurrency(stats.openingBalance)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ยอดตั้งลูกหนี้ของเดือน
            </p>
            <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-sky-700 dark:text-sky-400 font-mono-num mt-2">
            ฿{formatCurrency(stats.monthlyNewAmount)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            จำนวน {stats.monthDebtorsCount} รายการในเดือนนี้
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ยอดรับชำระระหว่างเดือน
            </p>
            <span className="w-2.5 h-2.5 rounded-sm bg-violet-500" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 font-mono-num mt-2">
            ฿{formatCurrency(stats.monthlyPaidAmount)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            ใบเสร็จ {stats.monthPaymentsCount} ครั้ง · อัตราเก็บได้ {stats.collectionRate}%
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowOverdueModal(true)}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 hover:border-rose-300 dark:hover:border-rose-700 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ลูกหนี้ค้างชำระเกิน 30 วัน
            </p>
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 font-mono-num mt-2">
            ฿{formatCurrency(overdue30Total)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            {overdue30List.length} รายการเกินกำหนด · คลิกเพื่อตรวจสอบ
          </p>
        </button>
      </div>

      {/* Row 1: Dual-Series Colorful Daily Chart + Donut Scheme Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Dual-Series Daily Collection & Billing Chart */}
        <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                กราฟสถิติรับชำระเงินและตั้งลูกหนี้รายวัน ({formatThaiMonth(selectedMonth)})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {hoveredEntry
                  ? `วันที่ ${formatThaiDate(hoveredEntry.date)} · ตั้งหนี้ ฿${formatCurrency(hoveredEntry.billed)} / รับชำระ ฿${formatCurrency(hoveredEntry.paid)} (${hoveredEntry.count} ใบเสร็จ)`
                  : `รับชำระล่าสุด ${formatThaiDate(stats.latestDate)} ยอด ฿${formatCurrency(stats.latestDayTotal)} · วางเมาส์บนแท่งกราฟเพื่อดูรายละเอียด`}
              </p>
            </div>

            <div className="flex items-center gap-4 text-xs shrink-0">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-3 h-3 rounded-xs bg-sky-500 inline-block" />
                <span>ตั้งลูกหนี้</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block" />
                <span>รับชำระเงิน</span>
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab('daily')}
                className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                <span>รายงานรายวัน</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="relative h-60 flex items-end gap-1 pt-4 border-b border-slate-200 dark:border-slate-800">
            {/* Subtle horizontal reference lines */}
            <div className="absolute inset-0 pointer-events-none flex flex-col justify-between py-1">
              <div className="border-t border-dashed border-slate-100 dark:border-slate-800 w-full" />
              <div className="border-t border-dashed border-slate-100 dark:border-slate-800 w-full" />
              <div className="border-t border-dashed border-slate-100 dark:border-slate-800 w-full" />
            </div>

            {dailySeries.entries.map((entry) => {
              const billedH =
                entry.billed > 0
                  ? Math.max(6, Math.round((entry.billed / dailySeries.maxAmount) * 100))
                  : 2;
              const paidH =
                entry.paid > 0
                  ? Math.max(6, Math.round((entry.paid / dailySeries.maxAmount) * 100))
                  : 2;
              const isHovered = hoveredDay === entry.date;

              return (
                <div
                  key={entry.date}
                  onMouseEnter={() => setHoveredDay(entry.date)}
                  onMouseLeave={() => setHoveredDay(null)}
                  className={`flex-1 h-full flex items-end justify-center gap-0.5 z-10 cursor-pointer rounded-t px-0.5 transition-colors ${
                    isHovered ? 'bg-slate-100/70 dark:bg-slate-800/50' : ''
                  }`}
                >
                  <div
                    style={{ height: `${billedH}%` }}
                    className={`w-1.5 sm:w-2 rounded-t transition-all ${
                      entry.billed > 0
                        ? 'bg-gradient-to-t from-sky-600 to-sky-400'
                        : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                  />
                  <div
                    style={{ height: `${paidH}%` }}
                    className={`w-1.5 sm:w-2 rounded-t transition-all ${
                      entry.paid > 0
                        ? 'bg-gradient-to-t from-emerald-600 to-emerald-400'
                        : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-[11px] font-mono-num text-slate-400 dark:text-slate-500 mt-2">
            <span>วันที่ 1</span>
            <span>วันที่ 10</span>
            <span>วันที่ 20</span>
            <span>สิ้นเดือน</span>
          </div>
        </div>

        {/* Colorful Donut Chart: Breakdown by Insurance Scheme */}
        <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              สัดส่วนลูกหนี้คงเหลือแยกตามกลุ่มสิทธิ
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ภาพรวมทั้ง 52 ประเภทบัญชีสิทธิ
            </p>

            <div className="my-5 flex items-center justify-center relative">
              <svg viewBox="0 0 160 160" className="w-40 h-40 -rotate-90">
                <circle
                  cx="80"
                  cy="80"
                  r="58"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="22"
                  className="text-slate-100 dark:text-slate-800"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.id}
                    cx="80"
                    cy="80"
                    r={seg.radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={hoveredSlice === seg.id ? 26 : 22}
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setHoveredSlice(seg.id)}
                    onMouseLeave={() => setHoveredSlice(null)}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {hoveredSlice
                    ? stats.schemeSlices.find((s) => s.id === hoveredSlice)?.pct + '%'
                    : 'คงเหลือรวม'}
                </span>
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100 font-mono-num">
                  {hoveredSlice
                    ? `฿${formatCurrency(
                        stats.schemeSlices.find((s) => s.id === hoveredSlice)?.amount || 0
                      )}`
                    : `฿${(stats.totalOutstanding / 1000000).toFixed(2)}M`}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            {stats.schemeSlices.map((s) => (
              <div
                key={s.id}
                onMouseEnter={() => setHoveredSlice(s.id)}
                onMouseLeave={() => setHoveredSlice(null)}
                className="flex items-center justify-between gap-2 py-0.5 cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="text-slate-700 dark:text-slate-300 truncate">{s.label}</span>
                </div>
                <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                  {s.pct}% · ฿{formatCurrency(s.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Top 6 Horizontal Bar Chart + Aging & Recent Payments */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Colored Horizontal Bar Chart */}
        <div className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                อันดับสิทธิที่มีลูกหนี้คงเหลือสูงสุด (6 อันดับแรก)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                เปรียบเทียบยอดคงเหลือ ณ สิ้นงวด {formatThaiMonth(selectedMonth)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('monthly')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>รายงาน 52 สิทธิ</span>
            </button>
          </div>

          <div className="space-y-4">
            {stats.topAccounts.map((acc, idx) => {
              const pct = Math.max(4, Math.round((acc.closing / maxTopBalance) * 100));
              const barColor = RANK_COLORS[idx % RANK_COLORS.length];
              return (
                <div key={acc.code} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-slate-800 dark:text-slate-200 truncate">
                      <span className="font-mono-num text-slate-500 dark:text-slate-400 mr-1.5">
                        {acc.code}
                      </span>
                      {acc.name}
                    </span>
                    <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      ฿{formatCurrency(acc.closing)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full ${barColor}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Aging Bar + Recent Payments Table */}
        <div className="xl:col-span-6 space-y-6">
          {/* Aging Summary Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                วิเคราะห์อายุหนี้ทะเบียนคุมในระบบ (Aging Summary)
              </h2>
              <button
                type="button"
                onClick={() => setShowOverdueModal(true)}
                className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                ดูค้างเกิน 30 วัน ({overdue30List.length})
              </button>
            </div>

            <div className="h-3.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
              {agingBuckets.p0_15 > 0 && (
                <div
                  style={{ width: `${agingBuckets.p0_15}%` }}
                  className="bg-emerald-500 h-full"
                  title={`0-15 วัน: ฿${formatCurrency(agingBuckets.b0_15)}`}
                />
              )}
              {agingBuckets.p16_29 > 0 && (
                <div
                  style={{ width: `${agingBuckets.p16_29}%` }}
                  className="bg-amber-500 h-full"
                  title={`16-29 วัน: ฿${formatCurrency(agingBuckets.b16_29)}`}
                />
              )}
              {agingBuckets.p30plus > 0 && (
                <div
                  style={{ width: `${agingBuckets.p30plus}%` }}
                  className="bg-rose-500 h-full"
                  title={`30 วันขึ้นไป: ฿${formatCurrency(agingBuckets.b30plus)}`}
                />
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 mt-4 text-xs">
              <div>
                <p className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-emerald-500 inline-block" />
                  <span>0–15 วัน</span>
                </p>
                <p className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  ฿{formatCurrency(agingBuckets.b0_15)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-amber-500 inline-block" />
                  <span>16–29 วัน</span>
                </p>
                <p className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  ฿{formatCurrency(agingBuckets.b16_29)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-rose-500 inline-block" />
                  <span>≥ 30 วัน</span>
                </p>
                <p className="font-mono-num font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                  ฿{formatCurrency(agingBuckets.b30plus)}
                </p>
              </div>
            </div>
          </div>

          {/* Recent Payments */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                รายการรับชำระเงินล่าสุด
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('daily')}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                ดูทั้งหมด
              </button>
            </div>
            {recentPayments.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                ยังไม่มีรายการรับชำระเงินในระบบ
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {recentPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <p className="text-xs text-slate-800 dark:text-slate-200 font-mono-num">
                            {formatThaiDate(p.paymentDate)}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                            {p.receiptNumber}
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate max-w-[220px]">
                            {p.debtorName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {p.accountCode} · {p.paymentMethod}
                          </p>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap text-xs">
                          +฿{formatCurrency(p.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal: 30+ Days Overdue Alert */}
      {showOverdueModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-4xl w-full p-6 my-8">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    แจ้งเตือนลูกหนี้ค้างชำระเกิน 30 วัน ({overdue30List.length} รายการ)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ยอดค้างชำระสะสมทั้งหมด ฿{formatCurrency(overdue30Total)} · คำนวณจากวันครบกำหนดหรือวันที่ตั้งหนี้เทียบกับปัจจุบัน
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOverdueModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4">
              {overdue30List.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                    ไม่พบรายการลูกหนี้ที่ค้างชำระเกิน 30 วันในขณะนี้
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    รายการที่มีอายุหนี้ตั้งแต่ 30 วันขึ้นไปและยังมียอดคงเหลือจะแสดงเตือนที่นี่โดยอัตโนมัติ
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[420px]">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                      <tr>
                        <th className="text-left font-semibold px-3 py-2.5">เลขที่ / วันที่อ้างอิง</th>
                        <th className="text-left font-semibold px-3 py-2.5">ชื่อลูกหนี้ / รหัสสิทธิ</th>
                        <th className="text-right font-semibold px-3 py-2.5">เกินกำหนด</th>
                        <th className="text-right font-semibold px-3 py-2.5">ยอดคงเหลือ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {overdue30List.map((d) => (
                        <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <p className="font-mono-num text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {d.docNumber}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {d.dueDate
                                ? `ครบกำหนด ${formatThaiDate(d.dueDate)}`
                                : `ตั้งหนี้ ${formatThaiDate(d.recordDate)}`}
                            </p>
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {d.debtorName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {d.accountCode} · {d.accountName}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <span className="font-mono-num text-xs font-semibold text-rose-600 dark:text-rose-400">
                              {d.daysOverdue} วัน
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            ฿{formatCurrency(d.balance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                {overdue30List.length > 0 && permissions.canExportReport && (
                  <button
                    type="button"
                    onClick={handleExportOverdueCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ส่งออกรายชื่อค้างชำระ CSV</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowOverdueModal(false);
                    onNavigateTab('ledger');
                  }}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
                >
                  ไปที่ทะเบียนคุมลูกหนี้
                </button>
                <button
                  type="button"
                  onClick={() => setShowOverdueModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
