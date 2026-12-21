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

const OPENING_REF_REGEX = /ยกมา\s+([0-9,]+(?:\.[0-9]{1,2})?)/;

/**
 * Returns the opening-balance portion embedded inside a real imported monthly summary record
 * (either `deb_oct69_*` or any record whose `hnOrRef` stores `ยกมา X,XXX.XX`).
 * Regular transaction records return 0.
 */
export function getDebtorOpeningPart(debtor: DebtorRecord): number {
  const totalAmount = Math.max(0, Number(debtor.amount || 0));
  const origSeedAcc = OFFICIAL_BY_SEED_ID.get(debtor.id);
  if (origSeedAcc) {
    return Math.min(totalAmount, origSeedAcc.openingBalanceSep2569);
  }
  if (debtor.hnOrRef) {
    const match = debtor.hnOrRef.match(OPENING_REF_REGEX);
    if (match && match[1]) {
      const parsed = Number(match[1].replace(/,/g, ''));
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.min(totalAmount, Number(parsed.toFixed(2)));
      }
    }
  }
  return 0;
}

/**
 * Returns the portion of a debtor's `amount` that counts as new debt movement
 * (excluding the opening balance already embedded in monthly summary imports).
 */
export function getEffectiveDebtorNewAmount(debtor: DebtorRecord): number {
  const openingPart = getDebtorOpeningPart(debtor);
  return Number((Number(debtor.amount || 0) - openingPart).toFixed(2));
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

export type ChartCalculationMode = 'live_only' | 'live_carry_forward';

export function computeChartOfAccounts(params: {
  debtors: DebtorRecord[];
  payments: PaymentRecord[];
  selectedMonth: string; // 'YYYY-MM' or 'all'
  mode?: ChartCalculationMode;
}): ChartOfAccountsResult {
  const { debtors, payments, selectedMonth, mode = 'live_only' } = params;
  const isAllMonths = selectedMonth === 'all';

  const activeDebtors = debtors.filter((d) => d.status !== 'cancelled');
  const activeDebtorIds = new Set(activeDebtors.map((d) => d.id));
  const hasSeededOct69InLive = debtors.some((d) => isSeededOct69DebtorId(d.id));

  // Ignore orphan payments left behind when a debtor is deleted by a non-finance/non-admin role
  const validPayments = payments.filter((p) => {
    if (debtors.length === 0) return false;
    return activeDebtorIds.has(p.debtorId);
  });

  const rows: ComputedAccountRow[] = OFFICIAL_ACCOUNTS.map((acc) => {
    const accDebtors = activeDebtors.filter((d) => d.accountCode === acc.code);
    const accPayments = validPayments.filter((p) => p.accountCode === acc.code);

    const monthDebtors = isAllMonths
      ? accDebtors
      : accDebtors.filter((d) => d.fiscalMonth === selectedMonth);
    const monthPayments = isAllMonths
      ? accPayments
      : accPayments.filter((p) => p.fiscalMonth === selectedMonth);

    // Strictly derived from real Firestore documents — no static hardcoded PDF fallbacks
    let opening = 0;
    const monthlyNew = monthDebtors.reduce((s, d) => s + getEffectiveDebtorNewAmount(d), 0);
    const monthlyPaid = monthPayments.reduce((s, p) => s + p.amount, 0);

    if (mode === 'live_carry_forward' && !isAllMonths) {
      const prevDebtors = accDebtors.filter((d) => d.fiscalMonth < selectedMonth);
      const prevPayments = accPayments.filter((p) => p.fiscalMonth < selectedMonth);
      const prevClosing =
        prevDebtors.reduce((s, d) => s + Number(d.amount || 0), 0) -
        prevPayments.reduce((s, p) => s + p.amount, 0);
      opening = prevClosing + monthDebtors.reduce((s, d) => s + getDebtorOpeningPart(d), 0);
    } else {
      // live_only: strictly records that actually exist in the selected month (empty months stay 0.00)
      opening = monthDebtors.reduce((s, d) => s + getDebtorOpeningPart(d), 0);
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
