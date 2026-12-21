import { OFFICIAL_ACCOUNTS } from '../data/officialAccounts';
import { DebtorRecord, OfficialAccountDefinition, PaymentRecord } from '../types';

export interface ComputedAccountRow extends OfficialAccountDefinition {
  opening: number;
  monthlyNew: number;
  monthlyPaid: number;
  closing: number;
  recordCount: number;
  attachmentCount: number;
  monthRecordCount: number;
  monthAttachmentCount: number;
}

export interface ChartOfAccountsTotals {
  opening: number;
  monthlyNew: number;
  monthlyPaid: number;
  closing: number;
  recordCount: number;
  attachmentCount: number;
  monthRecordCount: number;
  monthAttachmentCount: number;
}

export interface ChartOfAccountsResult {
  rows: ComputedAccountRow[];
  group1: ComputedAccountRow[];
  group2: ComputedAccountRow[];
  group1Total: ChartOfAccountsTotals;
  group2Total: ChartOfAccountsTotals;
  grandTotal: ChartOfAccountsTotals;
  usingLiveOctBaseline: boolean;
}

export function isSeededOct69DebtorId(id: string): boolean {
  return id.startsWith('deb_oct69_');
}

export function getSeededOct69DebtorId(accountCode: string): string {
  return `deb_oct69_${accountCode.replace(/[^a-zA-Z0-9]/g, '_')}`;
}

export function getAccountCodeDocId(accountCode: string): string {
  return accountCode.replace(/[^a-zA-Z0-9]/g, '_');
}

const OFFICIAL_BY_SEED_ID = new Map<string, OfficialAccountDefinition>();
OFFICIAL_ACCOUNTS.forEach((acc) => {
  OFFICIAL_BY_SEED_ID.set(getSeededOct69DebtorId(acc.code), acc);
});

/**
 * Returns the portion of a debtor's `amount` that counts as new debt movement
 * (excluding the September 30, 2569 opening balance already baked into `deb_oct69_*` imports).
 */
export function getEffectiveDebtorNewAmount(debtor: DebtorRecord): number {
  const origSeedAcc = OFFICIAL_BY_SEED_ID.get(debtor.id);
  if (origSeedAcc) {
    return Number((debtor.amount - origSeedAcc.openingBalanceSep2569).toFixed(2));
  }
  return Number(debtor.amount || 0);
}

function sumTotals(list: ComputedAccountRow[]): ChartOfAccountsTotals {
  return list.reduce(
    (acc, r) => ({
      opening: acc.opening + r.opening,
      monthlyNew: acc.monthlyNew + r.monthlyNew,
      monthlyPaid: acc.monthlyPaid + r.monthlyPaid,
      closing: acc.closing + r.closing,
      recordCount: acc.recordCount + r.recordCount,
      attachmentCount: acc.attachmentCount + r.attachmentCount,
      monthRecordCount: acc.monthRecordCount + r.monthRecordCount,
      monthAttachmentCount: acc.monthAttachmentCount + r.monthAttachmentCount,
    }),
    {
      opening: 0,
      monthlyNew: 0,
      monthlyPaid: 0,
      closing: 0,
      recordCount: 0,
      attachmentCount: 0,
      monthRecordCount: 0,
      monthAttachmentCount: 0,
    }
  );
}

export function computeChartOfAccounts(params: {
  debtors: DebtorRecord[];
  payments: PaymentRecord[];
  selectedMonth: string; // 'YYYY-MM' or 'all'
  mode?: 'official_plus_live' | 'live_only';
}): ChartOfAccountsResult {
  const { debtors, payments, selectedMonth, mode = 'official_plus_live' } = params;
  const isAllMonths = selectedMonth === 'all';

  const activeDebtors = debtors.filter((d) => d.status !== 'cancelled');
  const activeDebtorIds = new Set(activeDebtors.map((d) => d.id));
  const hasSeededOct69InLive = debtors.some((d) => isSeededOct69DebtorId(d.id));

  // Ignore orphan payments left behind when a debtor is deleted by a non-finance/non-admin role
  const validPayments = payments.filter((p) => {
    if (debtors.length === 0) return true;
    return activeDebtorIds.has(p.debtorId);
  });

  // Only fall back to hardcoded PDF October numbers when no Oct 69 records have been imported into Firestore yet.
  // Once imported, live debtors/payments are the single source of truth so edits/deletes immediately update the chart of accounts.
  const useStaticPdfBaseline = mode === 'official_plus_live' && !hasSeededOct69InLive;

  const rows: ComputedAccountRow[] = OFFICIAL_ACCOUNTS.map((acc) => {
    const accDebtors = activeDebtors.filter((d) => d.accountCode === acc.code);
    const accPayments = validPayments.filter((p) => p.accountCode === acc.code);

    const monthDebtors = isAllMonths
      ? accDebtors
      : accDebtors.filter((d) => d.fiscalMonth === selectedMonth);
    const monthPayments = isAllMonths
      ? accPayments
      : accPayments.filter((p) => p.fiscalMonth === selectedMonth);

    let opening = acc.openingBalanceSep2569;
    let monthlyNew = 0;
    let monthlyPaid = 0;

    if (useStaticPdfBaseline) {
      if (isAllMonths) {
        opening = acc.openingBalanceSep2569;
        monthlyNew = acc.pdfOctNew + accDebtors.reduce((s, d) => s + getEffectiveDebtorNewAmount(d), 0);
        monthlyPaid = acc.pdfOctPaid + accPayments.reduce((s, p) => s + p.amount, 0);
      } else if (selectedMonth === '2026-10') {
        opening = acc.openingBalanceSep2569;
        monthlyNew =
          acc.pdfOctNew +
          accDebtors
            .filter((d) => d.fiscalMonth === '2026-10')
            .reduce((s, d) => s + getEffectiveDebtorNewAmount(d), 0);
        monthlyPaid =
          acc.pdfOctPaid +
          accPayments
            .filter((p) => p.fiscalMonth === '2026-10')
            .reduce((s, p) => s + p.amount, 0);
      } else if (selectedMonth > '2026-10') {
        const prevDebtors = accDebtors.filter((d) => d.fiscalMonth < selectedMonth);
        const prevPayments = accPayments.filter((p) => p.fiscalMonth < selectedMonth);
        opening =
          acc.pdfOctClosing +
          prevDebtors.reduce((s, d) => s + getEffectiveDebtorNewAmount(d), 0) -
          prevPayments.reduce((s, p) => s + p.amount, 0);
        monthlyNew = monthDebtors.reduce((s, d) => s + getEffectiveDebtorNewAmount(d), 0);
        monthlyPaid = monthPayments.reduce((s, p) => s + p.amount, 0);
      } else {
        const prevDebtors = accDebtors.filter((d) => d.fiscalMonth < selectedMonth);
        const prevPayments = accPayments.filter((p) => p.fiscalMonth < selectedMonth);
        opening =
          acc.openingBalanceSep2569 +
          prevDebtors.reduce((s, d) => s + getEffectiveDebtorNewAmount(d), 0) -
          prevPayments.reduce((s, p) => s + p.amount, 0);
        monthlyNew = monthDebtors.reduce((s, d) => s + getEffectiveDebtorNewAmount(d), 0);
        monthlyPaid = monthPayments.reduce((s, p) => s + p.amount, 0);
      }
    } else {
      // Live single source of truth from Firestore
      if (isAllMonths) {
        opening = acc.openingBalanceSep2569;
        monthlyNew = accDebtors.reduce((s, d) => s + getEffectiveDebtorNewAmount(d), 0);
        monthlyPaid = accPayments.reduce((s, p) => s + p.amount, 0);
      } else {
        const prevDebtors = accDebtors.filter((d) => d.fiscalMonth < selectedMonth);
        const prevPayments = accPayments.filter((p) => p.fiscalMonth < selectedMonth);
        opening =
          acc.openingBalanceSep2569 +
          prevDebtors.reduce((s, d) => s + getEffectiveDebtorNewAmount(d), 0) -
          prevPayments.reduce((s, p) => s + p.amount, 0);
        monthlyNew = monthDebtors.reduce((s, d) => s + getEffectiveDebtorNewAmount(d), 0);
        monthlyPaid = monthPayments.reduce((s, p) => s + p.amount, 0);
      }
    }

    const closing = Number((opening + monthlyNew - monthlyPaid).toFixed(2));
    const recordCount = accDebtors.length;
    const attachmentCount = accDebtors.reduce((s, d) => s + (d.attachmentCount || 0), 0);
    const monthRecordCount = monthDebtors.length;
    const monthAttachmentCount = monthDebtors.reduce((s, d) => s + (d.attachmentCount || 0), 0);

    return {
      ...acc,
      opening: Number(opening.toFixed(2)),
      monthlyNew: Number(monthlyNew.toFixed(2)),
      monthlyPaid: Number(monthlyPaid.toFixed(2)),
      closing,
      recordCount,
      attachmentCount,
      monthRecordCount,
      monthAttachmentCount,
    };
  });

  const group1 = rows.filter((r) => r.groupCode === '1102050101');
  const group2 = rows.filter((r) => r.groupCode === '1102050102');
  const group1Total = sumTotals(group1);
  const group2Total = sumTotals(group2);
  const grandTotal = sumTotals(rows);

  return {
    rows,
    group1,
    group2,
    group1Total,
    group2Total,
    grandTotal,
    usingLiveOctBaseline: hasSeededOct69InLive,
  };
}
