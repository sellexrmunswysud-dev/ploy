import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Layers,
  Link2,
  ListChecks,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ATTACHMENT_DOC_TYPES,
  GROUP_1_LABEL,
  GROUP_2_LABEL,
  OFFICIAL_ACCOUNTS,
  PAYMENT_METHODS,
  resolvePublicAssetUrl,
} from '../data/officialAccounts';
import { ImportLedgerModal } from './ImportLedgerModal';
import { MonthlyAttachmentRevenueModal } from './MonthlyAttachmentRevenueModal';
import {
  addDebtorAttachment,
  createDebtor,
  deleteDebtor,
  deleteDebtorAttachment,
  getMissingOct69Accounts,
  importOfficialOct69Data,
  listDebtorAttachments,
  recordPayment,
  syncAccountCodesToFirestore,
  updateDebtor,
} from '../services/firestoreService';
import {
  AttachmentRecord,
  DebtorRecord,
  DebtorStatus,
  PaymentRecord,
  RolePermission,
  UserProfile,
} from '../types';
import { computeChartOfAccounts } from '../utils/chartOfAccounts';
import {
  downloadCsv,
  formatCurrency,
  formatFileSize,
  formatThaiDate,
  formatThaiMonth,
  getAllYearMonthOptions,
  getTodayIsoDate,
  processAttachmentFile,
} from '../utils/formatters';

interface DebtorLedgerViewProps {
  debtors: DebtorRecord[];
  payments: PaymentRecord[];
  currentUser: UserProfile;
  permissions: RolePermission;
  selectedMonth: string;
  onSelectMonth?: (month: string) => void;
  openCreateSignal: number;
  onRefreshData: () => Promise<void>;
}

const STATUS_LABELS: Record<DebtorStatus, { text: string; color: string }> = {
  pending: { text: 'รอรับชำระ', color: 'text-amber-700 dark:text-amber-400' },
  partial: { text: 'ชำระบางส่วน', color: 'text-sky-700 dark:text-sky-400' },
  paid: { text: 'ชำระครบแล้ว', color: 'text-emerald-700 dark:text-emerald-400' },
  cancelled: { text: 'ยกเลิก', color: 'text-slate-400 dark:text-slate-500' },
};

export const DebtorLedgerView: React.FC<DebtorLedgerViewProps> = ({
  debtors,
  payments,
  currentUser,
  permissions,
  selectedMonth,
  onSelectMonth,
  openCreateSignal,
  onRefreshData,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'ledger' | 'chart'>('ledger');
  const [syncingChart, setSyncingChart] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Add/Edit Modal state
  const [showDebtorModal, setShowDebtorModal] = useState(false);
  const [editingDebtor, setEditingDebtor] = useState<DebtorRecord | null>(null);
  const [formDocNumber, setFormDocNumber] = useState('');
  const [formRecordDate, setFormRecordDate] = useState(getTodayIsoDate());
  const [formDueDate, setFormDueDate] = useState('');
  const [formAccountCode, setFormAccountCode] = useState(OFFICIAL_ACCOUNTS[5].code);
  const [formDebtorName, setFormDebtorName] = useState('');
  const [formHnOrRef, setFormHnOrRef] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formNote, setFormNote] = useState('');
  const [savingDebtor, setSavingDebtor] = useState(false);

  // Payment Modal state
  const [paymentDebtor, setPaymentDebtor] = useState<DebtorRecord | null>(null);
  const [payDate, setPayDate] = useState(getTodayIsoDate());
  const [payAmount, setPayAmount] = useState('');
  const [payReceipt, setPayReceipt] = useState('');
  const [payMethod, setPayMethod] = useState(PAYMENT_METHODS[0]);
  const [payNote, setPayNote] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // Attachments Modal state
  const [attDebtor, setAttDebtor] = useState<DebtorRecord | null>(null);
  const [attachments, setAttachments] = useState<AttachmentRecord[]>([]);
  const [loadingAtt, setLoadingAtt] = useState(false);
  const [attMode, setAttMode] = useState<'file' | 'link'>('file');
  const [attDocType, setAttDocType] = useState(ATTACHMENT_DOC_TYPES[0]);
  const [attNote, setAttNote] = useState('');
  const [attLinkName, setAttLinkName] = useState('');
  const [attLinkUrl, setAttLinkUrl] = useState('');
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [previewAtt, setPreviewAtt] = useState<AttachmentRecord | null>(null);

  // Delete confirmation state
  const [deletingDebtor, setDeletingDebtor] = useState<DebtorRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Official Oct 2569 PDF Import, Monthly File Import & Monthly Attachment/Revenue Viewer state
  const [importingOct69, setImportingOct69] = useState(false);
  const [showSourcePdfModal, setShowSourcePdfModal] = useState(false);
  const [importModalMonth, setImportModalMonth] = useState<string | null>(null);

  const missingOct69Count = useMemo(() => getMissingOct69Accounts(debtors).length, [debtors]);
  const missingOct69AttachmentCount = useMemo(
    () =>
      debtors.filter((d) => d.id.startsWith('deb_oct69_') && (d.attachmentCount || 0) === 0)
        .length,
    [debtors]
  );

  useEffect(() => {
    if (openCreateSignal > 0 && permissions.canCreateDebtor) {
      openNewModal();
    }
  }, [openCreateSignal]);

  const monthOptions = useMemo(() => {
    return getAllYearMonthOptions(selectedMonth, [
      ...debtors.map((d) => d.fiscalMonth),
      ...payments.map((p) => p.fiscalMonth),
      ...(monthFilter !== 'all' ? [monthFilter] : []),
    ]);
  }, [debtors, payments, selectedMonth, monthFilter]);

  const chartOfAccounts = useMemo(() => {
    return computeChartOfAccounts({
      debtors,
      payments,
      selectedMonth: monthFilter,
      mode: 'live_only',
    });
  }, [debtors, payments, monthFilter]);

  const filteredChartGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchRow = (r: (typeof chartOfAccounts.rows)[number]) => {
      if (groupFilter !== 'all' && r.groupCode !== groupFilter) return false;
      if (accountFilter !== 'all' && r.code !== accountFilter) return false;
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.defaultNote.toLowerCase().includes(q)
      );
    };
    return {
      group1: chartOfAccounts.group1.filter(matchRow),
      group2: chartOfAccounts.group2.filter(matchRow),
    };
  }, [chartOfAccounts, groupFilter, accountFilter, searchQuery]);

  const filteredDebtors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return debtors
      .filter((d) => {
        if (monthFilter !== 'all' && d.fiscalMonth !== monthFilter) return false;
        if (groupFilter !== 'all' && d.groupCode !== groupFilter) return false;
        if (accountFilter !== 'all' && d.accountCode !== accountFilter) return false;
        if (statusFilter !== 'all' && d.status !== statusFilter) return false;
        if (!q) return true;
        return (
          d.docNumber.toLowerCase().includes(q) ||
          d.debtorName.toLowerCase().includes(q) ||
          d.hnOrRef.toLowerCase().includes(q) ||
          d.accountCode.toLowerCase().includes(q) ||
          d.accountName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.recordDate.localeCompare(a.recordDate));
  }, [debtors, monthFilter, groupFilter, accountFilter, statusFilter, searchQuery]);

  const totals = useMemo(() => {
    return filteredDebtors.reduce(
      (acc, d) => ({
        amount: acc.amount + d.amount,
        paid: acc.paid + d.paidAmount,
        balance: acc.balance + d.balance,
      }),
      { amount: 0, paid: 0, balance: 0 }
    );
  }, [filteredDebtors]);

  function getDefaultRecordDateForFilter(): string {
    const today = getTodayIsoDate();
    if (monthFilter !== 'all') {
      if (today.startsWith(monthFilter)) return today;
      return `${monthFilter}-01`;
    }
    return today;
  }

  async function syncAccountCodesSafe(
    accountCodes: string[],
    nextDebtors: DebtorRecord[],
    nextPayments: PaymentRecord[] = payments
  ) {
    if (currentUser.role !== 'admin' && currentUser.role !== 'insurance_head') {
      return;
    }
    await syncAccountCodesToFirestore({
      user: currentUser,
      debtors: nextDebtors,
      payments: nextPayments,
      accountCodes,
    });
  }

  function openNewModal(presetAccountCode?: string) {
    setEditingDebtor(null);
    const nextNum = String(debtors.length + 1).padStart(3, '0');
    const defaultDate = getDefaultRecordDateForFilter();
    const ym = defaultDate.slice(2, 4) + defaultDate.slice(5, 7);
    setFormDocNumber(`AR-${ym}-${nextNum}`);
    setFormRecordDate(defaultDate);
    setFormDueDate('');
    setFormAccountCode(
      presetAccountCode ||
        (accountFilter !== 'all' ? accountFilter : OFFICIAL_ACCOUNTS[5].code)
    );
    setFormDebtorName('');
    setFormHnOrRef('');
    setFormAmount('');
    setFormNote('');
    setShowDebtorModal(true);
  }

  function openEditModal(d: DebtorRecord) {
    setEditingDebtor(d);
    setFormDocNumber(d.docNumber);
    setFormRecordDate(d.recordDate);
    setFormDueDate(d.dueDate || '');
    setFormAccountCode(d.accountCode);
    setFormDebtorName(d.debtorName);
    setFormHnOrRef(d.hnOrRef);
    setFormAmount(String(d.amount));
    setFormNote(d.note || '');
    setShowDebtorModal(true);
  }

  async function handleSaveDebtor(e: React.FormEvent, openAttachAfter = false) {
    e.preventDefault();
    const numAmount = Number(formAmount);
    if (!formDocNumber.trim() || !formDebtorName.trim() || !Number.isFinite(numAmount) || numAmount < 0) {
      setFeedback({ type: 'err', msg: 'กรุณากรอกเลขที่เอกสาร ชื่อลูกหนี้ และจำนวนเงินให้ถูกต้อง' });
      return;
    }
    setSavingDebtor(true);
    setFeedback(null);
    try {
      if (editingDebtor) {
        const acct = OFFICIAL_ACCOUNTS.find((a) => a.code === formAccountCode);
        await updateDebtor(
          editingDebtor.id,
          editingDebtor,
          {
            docNumber: formDocNumber,
            recordDate: formRecordDate,
            accountCode: formAccountCode,
            debtorName: formDebtorName,
            hnOrRef: formHnOrRef,
            amount: numAmount,
            dueDate: formDueDate,
            note: formNote,
          },
          currentUser
        );
        const nextBalance = Number((numAmount - (editingDebtor.paidAmount || 0)).toFixed(2));
        const nextDebtors = debtors.map((item) =>
          item.id === editingDebtor.id
            ? {
                ...item,
                docNumber: formDocNumber.trim(),
                recordDate: formRecordDate,
                fiscalMonth: formRecordDate.slice(0, 7),
                accountCode: formAccountCode,
                accountName: acct?.name || item.accountName,
                groupCode: acct?.groupCode || item.groupCode,
                debtorName: formDebtorName.trim(),
                hnOrRef: formHnOrRef.trim(),
                amount: numAmount,
                balance: nextBalance,
                dueDate: formDueDate,
                note: formNote.trim(),
              }
            : item
        );
        const touchedCodes =
          editingDebtor.accountCode === formAccountCode
            ? [formAccountCode]
            : [editingDebtor.accountCode, formAccountCode];
        await syncAccountCodesSafe(touchedCodes, nextDebtors);
        setFeedback({
          type: 'ok',
          msg: `แก้ไขรายการ ${formDocNumber} และปรับปรุงผังบัญชี 52 รหัสเรียบร้อยแล้ว`,
        });
        setShowDebtorModal(false);
        await onRefreshData();
      } else {
        const newId = await createDebtor(
          {
            docNumber: formDocNumber,
            recordDate: formRecordDate,
            accountCode: formAccountCode,
            debtorName: formDebtorName,
            hnOrRef: formHnOrRef,
            amount: numAmount,
            dueDate: formDueDate,
            note: formNote,
          },
          currentUser
        );
        const acct = OFFICIAL_ACCOUNTS.find((a) => a.code === formAccountCode);
        const createdPreview: DebtorRecord = {
          id: newId,
          docNumber: formDocNumber.trim(),
          recordDate: formRecordDate,
          fiscalMonth: formRecordDate.slice(0, 7),
          accountCode: formAccountCode,
          accountName: acct?.name || '',
          groupCode: acct?.groupCode || '1102050101',
          debtorName: formDebtorName.trim(),
          hnOrRef: formHnOrRef.trim(),
          amount: numAmount,
          paidAmount: 0,
          balance: numAmount,
          status: 'pending',
          dueDate: formDueDate,
          note: formNote.trim(),
          attachmentCount: 0,
          createdBy: currentUser.uid,
          createdByName: currentUser.displayName,
          updatedBy: currentUser.uid,
        };
        await syncAccountCodesSafe([formAccountCode], [...debtors, createdPreview]);
        setFeedback({
          type: 'ok',
          msg: `บันทึกบัญชีลูกหนี้ ${formDocNumber} และปรับปรุงผังบัญชี 52 รหัสเรียบร้อยแล้ว`,
        });
        setShowDebtorModal(false);
        await onRefreshData();

        if (openAttachAfter) {
          await openAttachmentsModal(createdPreview);
        }
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลได้',
      });
    } finally {
      setSavingDebtor(false);
    }
  }

  function openPaymentModal(d: DebtorRecord) {
    setPaymentDebtor(d);
    const today = getTodayIsoDate();
    setPayDate(today);
    setPayAmount(d.balance > 0 ? String(d.balance) : '');
    setPayReceipt(`RC-${today.slice(2, 4)}${today.slice(5, 7)}-${String(payments.length + 101)}`);
    setPayMethod(PAYMENT_METHODS[0]);
    setPayNote('');
  }

  async function handleSavePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!paymentDebtor) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: 'err', msg: 'จำนวนเงินรับชำระต้องมากกว่า 0 บาท' });
      return;
    }
    if (!payReceipt.trim()) {
      setFeedback({ type: 'err', msg: 'กรุณาระบุเลขที่ใบเสร็จรับเงิน / เลขที่ Statement' });
      return;
    }
    setSavingPayment(true);
    setFeedback(null);
    try {
      const paymentId = await recordPayment(
        paymentDebtor,
        {
          paymentDate: payDate,
          amount: amt,
          receiptNumber: payReceipt,
          paymentMethod: payMethod,
          note: payNote,
        },
        currentUser
      );
      const nextPaid = Number(((paymentDebtor.paidAmount || 0) + amt).toFixed(2));
      const nextBalance = Math.max(0, Number((paymentDebtor.amount - nextPaid).toFixed(2)));
      const nextDebtors = debtors.map((item) =>
        item.id === paymentDebtor.id
          ? {
              ...item,
              paidAmount: nextPaid,
              balance: nextBalance,
              status: (nextBalance <= 0 ? 'paid' : 'partial') as DebtorStatus,
            }
          : item
      );
      const nextPayment: PaymentRecord = {
        id: paymentId,
        debtorId: paymentDebtor.id,
        docNumber: paymentDebtor.docNumber,
        accountCode: paymentDebtor.accountCode,
        accountName: paymentDebtor.accountName,
        debtorName: paymentDebtor.debtorName,
        paymentDate: payDate,
        fiscalMonth: payDate.slice(0, 7),
        amount: amt,
        receiptNumber: payReceipt.trim(),
        paymentMethod: payMethod,
        note: payNote.trim(),
        recordedBy: currentUser.uid,
        recordedByName: currentUser.displayName,
      };
      await syncAccountCodesSafe([paymentDebtor.accountCode], nextDebtors, [...payments, nextPayment]);
      setFeedback({
        type: 'ok',
        msg: `บันทึกการรับชำระเงิน ฿${formatCurrency(amt)} สำหรับ ${paymentDebtor.docNumber} และปรับปรุงผังบัญชีแล้ว`,
      });
      setPaymentDebtor(null);
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถบันทึกการชำระเงินได้',
      });
    } finally {
      setSavingPayment(false);
    }
  }

  async function openAttachmentsModal(d: DebtorRecord) {
    setAttDebtor(d);
    setLoadingAtt(true);
    setAttachments([]);
    setPreviewAtt(null);
    try {
      const list = await listDebtorAttachments(d.id);
      setAttachments(list);
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถโหลดรายการไฟล์แนบได้',
      });
    } finally {
      setLoadingAtt(false);
    }
  }

  async function openQuickUploadModal() {
    const target = filteredDebtors[0] || debtors[0];
    if (!target) {
      setFeedback({
        type: 'err',
        msg: 'ยังไม่มีรายการบัญชีลูกหนี้ในระบบ กรุณากด "เพิ่มบัญชีลูกหนี้" ก่อนอัปโหลดเอกสารแนบ',
      });
      return;
    }
    setAttMode('file');
    await openAttachmentsModal(target);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !attDebtor) return;
    setUploadingAtt(true);
    setFeedback(null);
    try {
      const processed = await processAttachmentFile(file);
      await addDebtorAttachment(
        attDebtor.id,
        {
          fileName: file.name,
          fileType: processed.fileType,
          fileSize: processed.fileSize,
          dataUrl: processed.dataUrl,
          docType: attDocType,
          note: attNote,
        },
        currentUser
      );
      setAttNote('');
      const updated = await listDebtorAttachments(attDebtor.id);
      setAttachments(updated);
      setAttDebtor({ ...attDebtor, attachmentCount: updated.length });
      const nextDebtors = debtors.map((item) =>
        item.id === attDebtor.id ? { ...item, attachmentCount: updated.length } : item
      );
      await syncAccountCodesSafe([attDebtor.accountCode], nextDebtors);
      setFeedback({
        type: 'ok',
        msg: `อัปโหลดไฟล์แนบ "${file.name}" และปรับปรุงจำนวนเอกสารในผังบัญชีแล้ว`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดไฟล์แนบได้',
      });
    } finally {
      setUploadingAtt(false);
      e.target.value = '';
    }
  }

  async function handleAddLinkAttachment(e: React.FormEvent) {
    e.preventDefault();
    if (!attDebtor || !attLinkName.trim() || !attLinkUrl.trim()) return;
    setUploadingAtt(true);
    setFeedback(null);
    try {
      await addDebtorAttachment(
        attDebtor.id,
        {
          fileName: attLinkName.trim(),
          fileType: 'text/uri-list',
          fileSize: 0,
          dataUrl: attLinkUrl.trim(),
          docType: attDocType,
          note: attNote,
        },
        currentUser
      );
      setAttLinkName('');
      setAttLinkUrl('');
      setAttNote('');
      const updated = await listDebtorAttachments(attDebtor.id);
      setAttachments(updated);
      setAttDebtor({ ...attDebtor, attachmentCount: updated.length });
      const nextDebtors = debtors.map((item) =>
        item.id === attDebtor.id ? { ...item, attachmentCount: updated.length } : item
      );
      await syncAccountCodesSafe([attDebtor.accountCode], nextDebtors);
      setFeedback({
        type: 'ok',
        msg: `เพิ่มลิงก์เอกสารแนบและปรับปรุงจำนวนเอกสารในผังบัญชีแล้ว`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถบันทึกลิงก์เอกสารได้',
      });
    } finally {
      setUploadingAtt(false);
    }
  }

  async function handleDeleteAttachment(att: AttachmentRecord) {
    if (!attDebtor) return;
    try {
      await deleteDebtorAttachment(
        attDebtor.id,
        att.id,
        attDebtor.attachmentCount || attachments.length,
        currentUser
      );
      const updated = await listDebtorAttachments(attDebtor.id);
      setAttachments(updated);
      setAttDebtor({ ...attDebtor, attachmentCount: updated.length });
      if (previewAtt?.id === att.id) setPreviewAtt(null);
      const nextDebtors = debtors.map((item) =>
        item.id === attDebtor.id ? { ...item, attachmentCount: updated.length } : item
      );
      await syncAccountCodesSafe([attDebtor.accountCode], nextDebtors);
      setFeedback({
        type: 'ok',
        msg: `ลบไฟล์แนบและปรับปรุงจำนวนเอกสารในผังบัญชีแล้ว`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถลบไฟล์แนบได้',
      });
    }
  }

  async function handleConfirmDelete() {
    if (!deletingDebtor) return;
    setIsDeleting(true);
    try {
      const target = deletingDebtor;
      await deleteDebtor(target.id);
      const nextDebtors = debtors.filter((item) => item.id !== target.id);
      await syncAccountCodesSafe([target.accountCode], nextDebtors);
      setFeedback({
        type: 'ok',
        msg: `ลบทะเบียนคุมลูกหนี้ ${target.docNumber} และปรับปรุงผังบัญชี 52 รหัสเรียบร้อยแล้ว`,
      });
      setDeletingDebtor(null);
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถลบรายการนี้ได้',
      });
    } finally {
      setIsDeleting(false);
    }
  }

  function handleExportLedgerCsv() {
    const header = [
      'เลขที่เอกสาร',
      'วันที่บันทึก',
      'รหัสบัญชี',
      'ประเภทสิทธิลูกหนี้',
      'ชื่อลูกหนี้ / หน่วยงาน',
      'HN / เลขอ้างอิง',
      'ยอดตั้งหนี้ (บาท)',
      'รับชำระแล้ว (บาท)',
      'ยอดคงเหลือ (บาท)',
      'สถานะ',
      'หมายเหตุ',
    ];
    const rows = filteredDebtors.map((d) => [
      d.docNumber,
      d.recordDate,
      d.accountCode,
      d.accountName,
      d.debtorName,
      d.hnOrRef,
      d.amount.toFixed(2),
      d.paidAmount.toFixed(2),
      d.balance.toFixed(2),
      STATUS_LABELS[d.status]?.text || d.status,
      d.note,
    ]);
    downloadCsv(`ทะเบียนคุมลูกหนี้_รพ_สังขละบุรี_${getTodayIsoDate()}.csv`, [header, ...rows]);
  }

  const debtorPayments = useMemo(() => {
    if (!paymentDebtor) return [];
    return payments
      .filter((p) => p.debtorId === paymentDebtor.id)
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  }, [payments, paymentDebtor]);

  async function handleImportOct69FromPdf() {
    setImportingOct69(true);
    setFeedback(null);
    try {
      const res = await importOfficialOct69Data(currentUser, debtors, payments, {
        markSentinel: currentUser.role === 'admin',
      });
      if (currentUser.role === 'admin' || currentUser.role === 'insurance_head') {
        await syncAccountCodesToFirestore({
          user: currentUser,
          debtors,
          payments,
        });
      }
      await onRefreshData();
      setFeedback({
        type: 'ok',
        msg: `นำเข้าข้อมูลจากไฟล์แนบ ต.ค. 69 สำเร็จ (เพิ่มใหม่ ${res.createdCount} รายการ, ปรับปรุง ${res.updatedCount} รายการ, แนบไฟล์ PDF ${res.attachedCount} รายการ)`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถนำเข้าข้อมูลจากไฟล์แนบได้',
      });
    } finally {
      setImportingOct69(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            ทะเบียนคุมบัญชีลูกหนี้และเอกสารแนบ
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            เพิ่ม แก้ไข ลบรายการลูกหนี้ ติดตามการรับชำระเงิน และจัดเก็บเอกสารหลักฐานส่งเบิก
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setShowSourcePdfModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            <span>ดูไฟล์แนบและรายได้เดือน</span>
          </button>
          {permissions.canExportReport && (
            <button
              type="button"
              onClick={handleExportLedgerCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>ส่งออก CSV</span>
            </button>
          )}
          {permissions.canCreateDebtor && (
            <button
              type="button"
              onClick={() =>
                setImportModalMonth(monthFilter !== 'all' ? monthFilter : selectedMonth)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>นำเข้าไฟล์ทะเบียนคุมลูกหนี้</span>
            </button>
          )}
          {permissions.canManageAttachments && (
            <button
              type="button"
              onClick={openQuickUploadModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-sky-800 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>อัปโหลดเอกสารแนบ</span>
            </button>
          )}
          {permissions.canCreateDebtor && (
            <button
              type="button"
              onClick={() => openNewModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มบัญชีลูกหนี้</span>
            </button>
          )}
        </div>
      </div>

      {permissions.canCreateDebtor &&
        (missingOct69Count > 0 || missingOct69AttachmentCount > 0) && (
          <div className="bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-200">
                นำเข้าข้อมูลและเอกสารแนบจากไฟล์สรุปทะเบียนคุมลูกหนี้ ต.ค. 69
              </p>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                {missingOct69Count > 0
                  ? `พบอีก ${missingOct69Count} ประเภทสิทธิที่มีข้อมูลในไฟล์ PDF ต.ค. 69 ยังไม่ได้นำเข้าสู่ทะเบียนคุม`
                  : `พบ ${missingOct69AttachmentCount} รายการที่ยังไม่มีไฟล์ PDF ต้นฉบับแนบ`}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={importingOct69}
                onClick={handleImportOct69FromPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-700 dark:bg-emerald-600 rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                <span>
                  {importingOct69 ? 'กำลังนำเข้าข้อมูล...' : 'นำเข้าข้อมูลจากไฟล์แนบ ต.ค. 69'}
                </span>
              </button>
            </div>
          </div>
        )}

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{feedback.msg}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline ml-4 cursor-pointer"
          >
            ปิด
          </button>
        </div>
      )}

      {/* View Mode Switcher & Live Chart Sync */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setViewMode('ledger')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'ledger'
                ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ListChecks className="w-4 h-4" />
            <span>รายการลูกหนี้ ({filteredDebtors.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('chart')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'chart'
                ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>ผังบัญชี 52 รหัส (เชื่อมโยงอัตโนมัติ)</span>
          </button>
        </div>

        {(currentUser.role === 'admin' || currentUser.role === 'insurance_head') && (
          <button
            type="button"
            disabled={syncingChart}
            onClick={async () => {
              setSyncingChart(true);
              setFeedback(null);
              try {
                const count = await syncAccountCodesToFirestore({
                  user: currentUser,
                  debtors,
                  payments,
                });
                setFeedback({
                  type: 'ok',
                  msg: `ซิงก์ผังบัญชีทั้งหมด ${count} รหัสลงฐานข้อมูลเรียบร้อยแล้ว`,
                });
              } catch (err) {
                setFeedback({
                  type: 'err',
                  msg: err instanceof Error ? err.message : 'ไม่สามารถซิงก์ผังบัญชีได้',
                });
              } finally {
                setSyncingChart(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-50 cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingChart ? 'animate-spin' : ''}`} />
            <span>{syncingChart ? 'กำลังปรับผังบัญชี...' : 'ซิงก์ผังบัญชีลงฐานข้อมูล'}</span>
          </button>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาเลขที่เอกสาร, ชื่อลูกหนี้, HN/Statement, รหัสสิทธิ..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="เลือกเดือน"
              value={monthFilter}
              onChange={(e) => {
                const next = e.target.value;
                setMonthFilter(next);
                if (next !== 'all' && onSelectMonth) {
                  onSelectMonth(next);
                }
              }}
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <option value="all">ทุกเดือน (ทั้งปี)</option>
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatThaiMonth(m)}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="เลือกหมวดรหัสลูกหนี้"
              value={groupFilter}
              onChange={(e) => {
                setGroupFilter(e.target.value);
                setAccountFilter('all');
              }}
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <option value="all">ทุกหมวดรหัสลูกหนี้</option>
              <option value="1102050101">1102050101 · หน่วยงานภาครัฐ</option>
              <option value="1102050102">1102050102 · บุคคลภายนอก</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="เลือกสถานะ"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <option value="all">ทุกสถานะ</option>
              <option value="pending">รอรับชำระ</option>
              <option value="partial">ชำระบางส่วน</option>
              <option value="paid">ชำระครบแล้ว</option>
            </select>
          </div>
        </div>

        {accountFilter !== 'all' && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              กำลังกรองเฉพาะรหัสบัญชี:{' '}
              <strong className="font-mono-num text-emerald-800 dark:text-emerald-300">
                {accountFilter}
              </strong>{' '}
              — {OFFICIAL_ACCOUNTS.find((a) => a.code === accountFilter)?.name || ''}
            </span>
            <button
              type="button"
              onClick={() => setAccountFilter('all')}
              className="text-emerald-700 dark:text-emerald-400 hover:underline font-medium cursor-pointer whitespace-nowrap"
            >
              แสดงทุกรหัส
            </button>
          </div>
        )}
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {viewMode === 'chart'
              ? `ยอดยกมา (${monthFilter === 'all' ? 'ณ 30 ก.ย. 69' : formatThaiMonth(monthFilter)})`
              : `ยอดตั้งหนี้ตามตัวกรอง (${filteredDebtors.length} รายการ)`}
          </p>
          <p className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono-num mt-0.5">
            ฿{formatCurrency(viewMode === 'chart' ? chartOfAccounts.grandTotal.opening : totals.amount)}
          </p>
        </div>
        {viewMode === 'chart' && (
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">ตั้งหนี้เพิ่มในงวด</p>
            <p className="text-base font-bold text-sky-700 dark:text-sky-400 font-mono-num mt-0.5">
              ฿{formatCurrency(chartOfAccounts.grandTotal.monthlyNew)}
            </p>
          </div>
        )}
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">รับชำระแล้ว</p>
          <p className="text-base font-bold text-emerald-700 dark:text-emerald-400 font-mono-num mt-0.5">
            ฿{formatCurrency(viewMode === 'chart' ? chartOfAccounts.grandTotal.monthlyPaid : totals.paid)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">ยอดลูกหนี้คงเหลือสุทธิ</p>
          <p className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono-num mt-0.5">
            ฿{formatCurrency(viewMode === 'chart' ? chartOfAccounts.grandTotal.closing : totals.balance)}
          </p>
        </div>
        {viewMode === 'ledger' && (
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">เอกสารแนบในตัวกรอง</p>
            <p className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono-num mt-0.5">
              {filteredDebtors.reduce((s, d) => s + (d.attachmentCount || 0), 0)} ไฟล์
            </p>
          </div>
        )}
      </div>

      {/* Chart of Accounts 52-Code Live Table */}
      {viewMode === 'chart' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/40">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                ผังบัญชีลูกหนี้ 52 รหัส ·{' '}
                {monthFilter === 'all' ? 'สรุปรวมทุกเดือน' : `ประจำเดือน ${formatThaiMonth(monthFilter)}`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                ยอดเงินและจำนวนเอกสารแนบจะอัปเดตอัตโนมัติทุกครั้งที่มีการเพิ่ม แก้ไข ลบ รับชำระ หรือแนบไฟล์
              </p>
            </div>
            <span className="text-xs font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
              รวมเอกสารแนบ {chartOfAccounts.grandTotal.attachmentCount} ไฟล์
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-center font-semibold px-3 py-2.5 w-12">ลำดับ</th>
                  <th className="text-left font-semibold px-3 py-2.5 whitespace-nowrap">รหัส / ประเภทสิทธิลูกหนี้</th>
                  <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">ยอดยกมา</th>
                  <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">ตั้งหนี้ในงวด</th>
                  <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">รับชำระในงวด</th>
                  <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">คงเหลือยกไป</th>
                  <th className="text-center font-semibold px-3 py-2.5 whitespace-nowrap">รายการ / ไฟล์แนบ</th>
                  <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {[
                  { label: GROUP_1_LABEL, rows: filteredChartGroups.group1, total: chartOfAccounts.group1Total },
                  { label: GROUP_2_LABEL, rows: filteredChartGroups.group2, total: chartOfAccounts.group2Total },
                ].map((section) => (
                  <React.Fragment key={section.label}>
                    {section.rows.length > 0 && (
                      <tr className="bg-slate-100/80 dark:bg-slate-800/80 font-semibold text-slate-900 dark:text-slate-100">
                        <td className="px-3 py-2 text-xs" colSpan={8}>
                          {section.label}
                        </td>
                      </tr>
                    )}
                    {section.rows.map((row) => (
                      <tr
                        key={row.code}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-3 py-2 text-center font-mono-num text-xs text-slate-500 dark:text-slate-400">
                          {row.seq}
                        </td>
                        <td className="px-3 py-2 min-w-[240px]">
                          <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                            {row.code}
                          </p>
                          <p className="text-xs text-slate-900 dark:text-slate-100 mt-0.5">
                            {row.name}
                          </p>
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatCurrency(row.opening)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num text-xs text-sky-700 dark:text-sky-400 whitespace-nowrap">
                          {row.monthlyNew !== 0 ? formatCurrency(row.monthlyNew) : '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num text-xs text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {row.monthlyPaid !== 0 ? formatCurrency(row.monthlyPaid) : '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(row.closing)}
                        </td>
                        <td className="px-3 py-2 text-center whitespace-nowrap font-mono-num text-xs">
                          <span className="text-slate-700 dark:text-slate-300">
                            {monthFilter === 'all' ? row.recordCount : row.monthRecordCount} รายการ
                          </span>
                          <span className="text-slate-300 dark:text-slate-600 mx-1.5">·</span>
                          <span
                            className={
                              (monthFilter === 'all' ? row.attachmentCount : row.monthAttachmentCount) > 0
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : 'text-slate-400 dark:text-slate-500'
                            }
                          >
                            {monthFilter === 'all' ? row.attachmentCount : row.monthAttachmentCount} แนบ
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setAccountFilter(row.code);
                                setViewMode('ledger');
                              }}
                              className="px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              ดูรายการ
                            </button>
                            {permissions.canCreateDebtor && (
                              <button
                                type="button"
                                onClick={() => openNewModal(row.code)}
                                className="px-2 py-1 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer"
                              >
                                + เพิ่ม
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {section.rows.length > 0 && (
                      <tr className="bg-amber-50/60 dark:bg-amber-950/30 font-bold text-slate-900 dark:text-slate-100 text-xs">
                        <td className="px-3 py-2 text-center" colSpan={2}>
                          รวมหมวด {section.label}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(section.total.opening)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(section.total.monthlyNew)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(section.total.monthlyPaid)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num whitespace-nowrap">
                          {formatCurrency(section.total.closing)}
                        </td>
                        <td className="px-3 py-2 text-center font-mono-num whitespace-nowrap">
                          {monthFilter === 'all' ? section.total.recordCount : section.total.monthRecordCount} รายการ ·{' '}
                          {monthFilter === 'all' ? section.total.attachmentCount : section.total.monthAttachmentCount} แนบ
                        </td>
                        <td className="px-3 py-2" />
                      </tr>
                    )}
                  </React.Fragment>
                ))}
                <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-slate-900 dark:text-slate-100 text-xs">
                  <td className="px-3 py-2.5 text-center" colSpan={2}>
                    รวมทั้งหมด (52 รหัส)
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-num whitespace-nowrap">
                    {formatCurrency(chartOfAccounts.grandTotal.opening)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-num whitespace-nowrap">
                    {formatCurrency(chartOfAccounts.grandTotal.monthlyNew)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-num whitespace-nowrap">
                    {formatCurrency(chartOfAccounts.grandTotal.monthlyPaid)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-num whitespace-nowrap">
                    {formatCurrency(chartOfAccounts.grandTotal.closing)}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono-num whitespace-nowrap">
                    {monthFilter === 'all'
                      ? chartOfAccounts.grandTotal.recordCount
                      : chartOfAccounts.grandTotal.monthRecordCount}{' '}
                    รายการ ·{' '}
                    {monthFilter === 'all'
                      ? chartOfAccounts.grandTotal.attachmentCount
                      : chartOfAccounts.grandTotal.monthAttachmentCount}{' '}
                    แนบ
                  </td>
                  <td className="px-3 py-2.5" />
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Debtor Ledger Table */}
      {viewMode === 'ledger' && (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredDebtors.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              ไม่พบรายการบัญชีลูกหนี้ตามเงื่อนไขที่เลือก
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              ท่านสามารถเปลี่ยนตัวกรอง หรือกดปุ่ม &quot;เพิ่มบัญชีลูกหนี้&quot; เพื่อบันทึกรายการใหม่
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3 whitespace-nowrap">เลขที่ / วันที่</th>
                  <th className="text-left font-semibold px-4 py-3">ประเภทสิทธิลูกหนี้</th>
                  <th className="text-left font-semibold px-4 py-3">ชื่อลูกหนี้ / อ้างอิง</th>
                  <th className="text-right font-semibold px-4 py-3 whitespace-nowrap">ยอดตั้งหนี้</th>
                  <th className="text-right font-semibold px-4 py-3 whitespace-nowrap">รับชำระแล้ว</th>
                  <th className="text-right font-semibold px-4 py-3 whitespace-nowrap">คงเหลือ</th>
                  <th className="text-left font-semibold px-4 py-3 whitespace-nowrap">สถานะ</th>
                  <th className="text-right font-semibold px-4 py-3 whitespace-nowrap">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDebtors.map((d) => {
                  const st = STATUS_LABELS[d.status] || STATUS_LABELS.pending;
                  const canEditRow =
                    permissions.canEditDebtor &&
                    (currentUser.role === 'admin' ||
                      currentUser.role === 'insurance_head' ||
                      (d.status !== 'paid' && d.status !== 'cancelled'));
                  const canDeleteRow =
                    permissions.canDeleteDebtor &&
                    (currentUser.role === 'admin' ||
                      currentUser.role === 'insurance_head' ||
                      (d.createdBy === currentUser.uid && d.paidAmount === 0));

                  return (
                    <tr key={d.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap align-top">
                        <p className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 text-xs">
                          {d.docNumber}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {formatThaiDate(d.recordDate)}
                        </p>
                      </td>
                      <td className="px-4 py-3 align-top max-w-[240px]">
                        <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">{d.accountCode}</p>
                        <p className="text-xs text-slate-800 dark:text-slate-200 line-clamp-2 mt-0.5">
                          {d.accountName}
                        </p>
                      </td>
                      <td className="px-4 py-3 align-top max-w-[240px]">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 line-clamp-2">
                          {d.debtorName}
                        </p>
                        {d.hnOrRef && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                            อ้างอิง: {d.hnOrRef}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-slate-900 dark:text-slate-100 whitespace-nowrap align-top">
                        {formatCurrency(d.amount)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-emerald-700 dark:text-emerald-400 whitespace-nowrap align-top">
                        {formatCurrency(d.paidAmount)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap align-top">
                        {formatCurrency(d.balance)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap align-top">
                        <span className={`text-xs font-semibold ${st.color}`}>{st.text}</span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap align-top">
                        <div className="inline-flex items-center gap-1">
                          {permissions.canRecordPayment && d.balance > 0 && d.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(d)}
                              title="บันทึกการรับชำระเงิน"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              <span>รับชำระ</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openAttachmentsModal(d)}
                            title="อัปโหลด / จัดการเอกสารแนบ"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>แนบเอกสาร</span>
                            <span className="font-mono-num text-slate-500 dark:text-slate-400">
                              ({d.attachmentCount || 0})
                            </span>
                          </button>
                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => openEditModal(d)}
                              title="แก้ไขรายการ"
                              className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canDeleteRow && (
                            <button
                              type="button"
                              onClick={() => setDeletingDebtor(d)}
                              title="ลบรายการ"
                              className="p-1.5 text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {/* Modal 1: Create / Edit Debtor */}
      {showDebtorModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full p-6 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {editingDebtor ? `แก้ไขบัญชีลูกหนี้ · ${editingDebtor.docNumber}` : 'บันทึกบัญชีลูกหนี้ใหม่'}
              </h2>
              <button
                type="button"
                onClick={() => setShowDebtorModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDebtor} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    เลขที่ทะเบียนคุม *
                  </label>
                  <input
                    type="text"
                    required
                    value={formDocNumber}
                    onChange={(e) => setFormDocNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    วันที่ตั้งลูกหนี้ *
                  </label>
                  <input
                    type="date"
                    required
                    value={formRecordDate}
                    onChange={(e) => setFormRecordDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    วันครบกำหนดชำระ
                  </label>
                  <input
                    type="date"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ประเภทบัญชีลูกหนี้ตามสิทธิ (52 รายการ) *
                </label>
                <select
                  value={formAccountCode}
                  onChange={(e) => setFormAccountCode(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  <optgroup label={GROUP_1_LABEL}>
                    {OFFICIAL_ACCOUNTS.filter((a) => a.groupCode === '1102050101').map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.seq}. {a.code} — {a.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={GROUP_2_LABEL}>
                    {OFFICIAL_ACCOUNTS.filter((a) => a.groupCode === '1102050102').map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.seq}. {a.code} — {a.name}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ชื่อลูกหนี้ / หน่วยงานต้นสังกัด / ชุดส่งเบิก *
                  </label>
                  <input
                    type="text"
                    required
                    value={formDebtorName}
                    onChange={(e) => setFormDebtorName(e.target.value)}
                    placeholder="เช่น สปสช. ชุดส่งเบิก UC-IP งวดที่ 1"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    HN / AN / เลขที่ Statement / E-Claim
                  </label>
                  <input
                    type="text"
                    value={formHnOrRef}
                    onChange={(e) => setFormHnOrRef(e.target.value)}
                    placeholder="เช่น HN 6900124 หรือ STM-001"
                    className="w-full px-3 py-2 text-sm font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    จำนวนเงินตั้งหนี้ (บาท) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    หมายเหตุ
                  </label>
                  <input
                    type="text"
                    value={formNote}
                    onChange={(e) => setFormNote(e.target.value)}
                    placeholder="เช่น ภายในกรมเดียวกัน"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowDebtorModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  ยกเลิก
                </button>
                {!editingDebtor && permissions.canManageAttachments && (
                  <button
                    type="button"
                    disabled={savingDebtor}
                    onClick={(e) => handleSaveDebtor(e, true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-sky-800 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-100 dark:hover:bg-sky-900/60 disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>บันทึกและแนบเอกสาร</span>
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingDebtor}
                  className="px-5 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {savingDebtor ? 'กำลังบันทึก...' : editingDebtor ? 'บันทึกการแก้ไข' : 'บันทึกบัญชีลูกหนี้'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Record Payment */}
      {paymentDebtor && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-xl w-full p-6 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  บันทึกการรับชำระเงิน · {paymentDebtor.docNumber}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{paymentDebtor.debtorName}</p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentDebtor(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 py-4 border-b border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400">ยอดตั้งหนี้</span>
                <p className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 text-sm mt-0.5">
                  ฿{formatCurrency(paymentDebtor.amount)}
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">ชำระแล้ว</span>
                <p className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400 text-sm mt-0.5">
                  ฿{formatCurrency(paymentDebtor.paidAmount)}
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">ยอดคงเหลือ</span>
                <p className="font-mono-num font-bold text-slate-900 dark:text-slate-100 text-sm mt-0.5">
                  ฿{formatCurrency(paymentDebtor.balance)}
                </p>
              </div>
            </div>

            <form onSubmit={handleSavePayment} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    วันที่รับชำระเงิน *
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      จำนวนเงินที่รับชำระ (บาท) *
                    </label>
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(paymentDebtor.balance))}
                      className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      ชำระเต็มยอด
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    เลขที่ใบเสร็จรับเงิน / เลข Statement *
                  </label>
                  <input
                    type="text"
                    required
                    value={payReceipt}
                    onChange={(e) => setPayReceipt(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ช่องทางการรับเงิน *
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  หมายเหตุการรับชำระ
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              {debtorPayments.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                    ประวัติการรับชำระก่อนหน้า ({debtorPayments.length} ครั้ง)
                  </p>
                  <div className="max-h-32 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {debtorPayments.map((p) => (
                      <div key={p.id} className="px-3 py-2 flex items-center justify-between">
                        <div>
                          <span className="font-mono-num text-slate-800 dark:text-slate-200">{formatThaiDate(p.paymentDate)}</span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="font-mono-num text-slate-600 dark:text-slate-400">{p.receiptNumber}</span>
                        </div>
                        <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                          +฿{formatCurrency(p.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentDebtor(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingPayment}
                  className="px-5 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {savingPayment ? 'กำลังบันทึก...' : 'ยืนยันการรับชำระเงิน'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Attachments Manager */}
      {attDebtor && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-3xl w-full p-6 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  อัปโหลดและจัดการเอกสารแนบ · {attDebtor.docNumber}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{attDebtor.debtorName}</p>
              </div>
              <button
                type="button"
                onClick={() => setAttDebtor(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {debtors.length > 1 && (
              <div className="mt-4">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  เลือกรายการบัญชีลูกหนี้ที่ต้องการแนบเอกสาร
                </label>
                <select
                  value={attDebtor.id}
                  onChange={(e) => {
                    const next = debtors.find((item) => item.id === e.target.value);
                    if (next) openAttachmentsModal(next);
                  }}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  {debtors.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.docNumber} · {item.debtorName} ({item.accountCode})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Upload / Add Link Controls */}
            {permissions.canManageAttachments && (
              <div className="mt-4 pb-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setAttMode('file')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                        attMode === 'file' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      อัปโหลดไฟล์ (PDF / รูปภาพ / Excel)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAttMode('link')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                        attMode === 'link' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      แนบลิงก์เอกสารภายนอก
                    </button>
                  </div>

                  <select
                    value={attDocType}
                    onChange={(e) => setAttDocType(e.target.value)}
                    className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {ATTACHMENT_DOC_TYPES.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  type="text"
                  value={attNote}
                  onChange={(e) => setAttNote(e.target.value)}
                  placeholder="คำอธิบายเอกสารเพิ่มเติม (ถ้ามี)..."
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />

                {attMode === 'file' ? (
                  <label className="flex items-center justify-center gap-2 px-4 py-4 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">
                    <Upload className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      {uploadingAtt
                        ? 'กำลังอัปโหลดไฟล์แนบ...'
                        : 'เลือกไฟล์เพื่อแนบ (รูปภาพย่ออัตโนมัติ / PDF หรือเอกสารไม่เกิน 420 KB)'}
                    </span>
                    <input
                      type="file"
                      disabled={uploadingAtt}
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv,.doc,.docx"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <form onSubmit={handleAddLinkAttachment} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      required
                      value={attLinkName}
                      onChange={(e) => setAttLinkName(e.target.value)}
                      placeholder="ชื่อเอกสาร เช่น หนังสือส่งเบิก ก.พ."
                      className="sm:col-span-4 px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="url"
                      required
                      value={attLinkUrl}
                      onChange={(e) => setAttLinkUrl(e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="sm:col-span-6 px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={uploadingAtt}
                      className="sm:col-span-2 px-3 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
                    >
                      เพิ่มลิงก์
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Attachments List */}
            <div className="mt-4 space-y-3">
              {loadingAtt ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">กำลังโหลดรายการไฟล์แนบ...</p>
              ) : attachments.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                  ยังไม่มีไฟล์แนบสำหรับรายการนี้
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {attachments.map((att) => {
                    const isLink = att.fileType === 'text/uri-list';
                    const isImage = att.fileType.startsWith('image/');
                    const isPdf = att.fileType === 'application/pdf';
                    return (
                      <div key={att.id} className="p-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {isLink ? (
                            <Link2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {att.fileName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {att.docType}
                              {att.fileSize > 0 ? ` · ${formatFileSize(att.fileSize)}` : ''}
                              {` · โดย ${att.uploadedByName}`}
                              {att.note ? ` · ${att.note}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isLink ? (
                            <a
                              href={att.dataUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 rounded-md hover:bg-emerald-100"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>เปิดลิงก์</span>
                            </a>
                          ) : (
                            <>
                              {(isImage || isPdf) && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewAtt(att)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>ดูตัวอย่าง</span>
                                </button>
                              )}
                              <a
                                href={resolvePublicAssetUrl(att.dataUrl)}
                                download={att.fileName}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>ดาวน์โหลด</span>
                              </a>
                            </>
                          )}
                          {(permissions.canManageAttachments &&
                            (currentUser.role === 'admin' ||
                              currentUser.role === 'insurance_head' ||
                              att.uploadedBy === currentUser.uid)) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteAttachment(att)}
                              className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md cursor-pointer"
                              title="ลบไฟล์แนบ"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {previewAtt && (
                <div className="mt-4 border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50 dark:bg-slate-950">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      ตัวอย่างเอกสาร: {previewAtt.fileName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewAtt(null)}
                      className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      ปิดตัวอย่าง
                    </button>
                  </div>
                  {previewAtt.fileType.startsWith('image/') ? (
                    <img
                      src={resolvePublicAssetUrl(previewAtt.dataUrl)}
                      alt={previewAtt.fileName}
                      className="max-h-80 mx-auto rounded border border-slate-200 dark:border-slate-800 object-contain bg-white"
                    />
                  ) : (
                    <iframe
                      src={resolvePublicAssetUrl(previewAtt.dataUrl)}
                      title={previewAtt.fileName}
                      className="w-full h-80 rounded border border-slate-200 dark:border-slate-800 bg-white"
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Delete Confirmation */}
      {deletingDebtor && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              ยืนยันการลบบัญชีลูกหนี้
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
              ท่านต้องการลบรายการ <strong className="font-mono-num">{deletingDebtor.docNumber}</strong> ({deletingDebtor.debtorName}) ใช่หรือไม่? การลบไม่สามารถกู้คืนได้
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingDebtor(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? 'กำลังลบ...' : 'ยืนยันการลบ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 5: Monthly Attachments & Revenue Viewer (All 12 Months) */}
      {showSourcePdfModal && (
        <MonthlyAttachmentRevenueModal
          initialMonth={monthFilter !== 'all' ? monthFilter : selectedMonth}
          debtors={debtors}
          payments={payments}
          canCreateDebtor={permissions.canCreateDebtor}
          onClose={() => setShowSourcePdfModal(false)}
          onSelectMonthInLedger={(m) => {
            setMonthFilter(m);
            if (onSelectMonth) onSelectMonth(m);
          }}
          onOpenImportModal={(m) => {
            setShowSourcePdfModal(false);
            setImportModalMonth(m);
          }}
        />
      )}

      {/* Modal 6: Import Debtor Ledger File (PDF / Excel / CSV) */}
      {importModalMonth && (
        <ImportLedgerModal
          defaultMonth={importModalMonth}
          currentUser={currentUser}
          existingDebtors={debtors}
          existingPayments={payments}
          onClose={() => setImportModalMonth(null)}
          onImported={async ({
            targetMonth,
            replacedMonth,
            createdCount,
            paymentCount,
            attachedCount,
            deletedCount,
            touchedCodes,
            createdDebtors,
            createdPayments,
          }) => {
            setImportModalMonth(null);
            setMonthFilter(targetMonth);
            setViewMode('chart');
            if (onSelectMonth) onSelectMonth(targetMonth);
            if (currentUser.role === 'admin' || currentUser.role === 'insurance_head') {
              const baseDebtors = replacedMonth
                ? debtors.filter((d) => d.fiscalMonth !== targetMonth)
                : debtors;
              const removedDebtorIds = replacedMonth
                ? new Set(
                    debtors
                      .filter((d) => d.fiscalMonth === targetMonth)
                      .map((d) => d.id)
                  )
                : new Set<string>();
              const basePayments = replacedMonth
                ? payments.filter(
                    (p) => p.fiscalMonth !== targetMonth && !removedDebtorIds.has(p.debtorId)
                  )
                : payments;
              await syncAccountCodesToFirestore({
                user: currentUser,
                debtors: [...baseDebtors, ...createdDebtors],
                payments: [...basePayments, ...createdPayments],
                accountCodes: touchedCodes,
              });
            }
            const extras: string[] = [];
            if (deletedCount > 0) extras.push(`แทนที่รายการเดิม ${deletedCount} รายการ`);
            if (paymentCount > 0) extras.push(`รับชำระ ${paymentCount} รายการ`);
            if (attachedCount > 0) extras.push(`แนบไฟล์ต้นฉบับ ${attachedCount} รายการ`);
            setFeedback({
              type: 'ok',
              msg: `นำเข้าไฟล์ประจำเดือน ${formatThaiMonth(targetMonth)} สำเร็จ (${createdCount} รายการ${extras.length > 0 ? ', ' + extras.join(', ') : ''}) และนำไปลงตารางผังบัญชี 52 รหัสเรียบร้อยแล้ว`,
            });
          }}
        />
      )}
    </div>
  );
};
