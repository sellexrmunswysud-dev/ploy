import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_ROLE_PERMISSIONS,
  OFFICIAL_ACCOUNTS,
  OFFICIAL_OCT69_PDF_NAME,
  OFFICIAL_OCT69_PDF_URL,
} from '../data/officialAccounts';
import { db, handleFirestoreError, OperationType, safeEmailKey } from '../firebase';
import {
  AttachmentRecord,
  DebtorRecord,
  DebtorStatus,
  PaymentRecord,
  ReportSignoff,
  RolePermission,
  UserInvite,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types';
import { computeChartOfAccounts, getAccountCodeDocId } from '../utils/chartOfAccounts';
import { formatThaiMonth } from '../utils/formatters';

function sanitizeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function clampStr(val: string, max: number): string {
  return (val || '').trim().slice(0, max);
}

export async function ensureUserProfile(firebaseUser: {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  position?: string | null;
}): Promise<UserProfile> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
  }

  if (snap.exists()) {
    return snap.data() as UserProfile;
  }

  const email = (firebaseUser.email || '').trim().toLowerCase();
  const isBootAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL;

  let invited: UserInvite | null = null;
  if (!isBootAdmin && email) {
    const inviteKey = safeEmailKey(email);
    try {
      const invSnap = await getDoc(doc(db, 'user_invites', inviteKey));
      if (invSnap.exists()) {
        invited = invSnap.data() as UserInvite;
      }
    } catch {
      // Ignore if not invited
    }
  }

  const role: UserRole = isBootAdmin
    ? 'admin'
    : invited
      ? invited.role
      : 'claim';
  const status: UserStatus = isBootAdmin || invited ? 'active' : 'pending';

  const newProfile: UserProfile = {
    uid: firebaseUser.uid,
    email: clampStr(email, 254),
    displayName: clampStr(
      invited?.displayName || firebaseUser.displayName || email.split('@')[0] || 'เจ้าหน้าที่',
      120
    ),
    position: clampStr(
      invited?.position ||
        firebaseUser.position ||
        (isBootAdmin ? 'ผู้ดูแลระบบศูนย์จัดเก็บรายได้' : 'เจ้าหน้าที่งานประกันสุขภาพ'),
      120
    ),
    department: clampStr(
      invited?.department || 'ศูนย์จัดเก็บรายได้ โรงพยาบาลสังขละบุรี',
      120
    ),
    role,
    status,
    photoURL: clampStr(firebaseUser.photoURL || '', 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(userRef, newProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${firebaseUser.uid}`);
  }

  return newProfile;
}

export async function loadRolePermissions(): Promise<Record<UserRole, RolePermission>> {
  const result: Record<UserRole, RolePermission> = { ...DEFAULT_ROLE_PERMISSIONS };
  try {
    const q = query(
      collection(db, 'role_permissions'),
      where('roleId', 'in', ['admin', 'director', 'insurance_head', 'finance', 'claim']),
      limit(10)
    );
    const snap = await getDocs(q);
    snap.forEach((docSnap) => {
      const data = docSnap.data() as RolePermission;
      if (data.roleId && result[data.roleId]) {
        result[data.roleId] = data;
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'role_permissions');
  }
  return result;
}

export async function saveRolePermission(
  roleId: UserRole,
  perm: RolePermission,
  adminUid: string
): Promise<void> {
  const path = `role_permissions/${roleId}`;
  try {
    await setDoc(doc(db, 'role_permissions', roleId), {
      roleId,
      labelTh: clampStr(perm.labelTh, 80),
      descriptionTh: clampStr(perm.descriptionTh, 300),
      canViewDashboard: Boolean(perm.canViewDashboard),
      canCreateDebtor: Boolean(perm.canCreateDebtor),
      canEditDebtor: Boolean(perm.canEditDebtor),
      canDeleteDebtor: Boolean(perm.canDeleteDebtor),
      canRecordPayment: Boolean(perm.canRecordPayment),
      canManageAttachments: Boolean(perm.canManageAttachments),
      canVerifyReport: Boolean(perm.canVerifyReport),
      canApproveReport: Boolean(perm.canApproveReport),
      canExportReport: Boolean(perm.canExportReport),
      canManageUsers: Boolean(perm.canManageUsers),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listUsers(): Promise<UserProfile[]> {
  try {
    const q = query(
      collection(db, 'users'),
      where('role', 'in', ['admin', 'director', 'insurance_head', 'finance', 'claim']),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function updateUserAccess(
  targetUid: string,
  updates: {
    displayName: string;
    position: string;
    department: string;
    role: UserRole;
    status: UserStatus;
  }
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      displayName: clampStr(updates.displayName, 120),
      position: clampStr(updates.position, 120),
      department: clampStr(updates.department, 120),
      role: updates.role,
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listUserInvites(): Promise<UserInvite[]> {
  try {
    const q = query(
      collection(db, 'user_invites'),
      where('role', 'in', ['admin', 'director', 'insurance_head', 'finance', 'claim']),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<UserInvite, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'user_invites');
  }
}

export async function createOrUpdateUserInvite(
  invite: {
    email: string;
    displayName: string;
    position: string;
    department: string;
    role: UserRole;
  },
  adminUid: string
): Promise<void> {
  const normalizedEmail = invite.email.trim().toLowerCase();
  const key = safeEmailKey(normalizedEmail);
  const path = `user_invites/${key}`;
  try {
    await setDoc(doc(db, 'user_invites', key), {
      email: clampStr(normalizedEmail, 254),
      displayName: clampStr(invite.displayName, 120),
      position: clampStr(invite.position, 120),
      department: clampStr(invite.department, 120),
      role: invite.role,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserInvite(inviteId: string): Promise<void> {
  const path = `user_invites/${inviteId}`;
  try {
    await deleteDoc(doc(db, 'user_invites', inviteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createDebtor(
  input: {
    docNumber: string;
    recordDate: string;
    accountCode: string;
    debtorName: string;
    hnOrRef: string;
    amount: number;
    dueDate: string;
    note: string;
  },
  user: UserProfile
): Promise<string> {
  const account = OFFICIAL_ACCOUNTS.find((a) => a.code === input.accountCode);
  if (!account) throw new Error('รหัสบัญชีลูกหนี้ไม่ถูกต้อง');

  const id = sanitizeId('deb');
  const fiscalMonth = input.recordDate.slice(0, 7);
  const amount = Math.max(0, Number(input.amount) || 0);

  try {
    await setDoc(doc(db, 'debtors', id), {
      docNumber: clampStr(input.docNumber, 60),
      recordDate: input.recordDate,
      fiscalMonth,
      accountCode: account.code,
      accountName: clampStr(account.name, 200),
      groupCode: account.groupCode,
      debtorName: clampStr(input.debtorName, 200),
      hnOrRef: clampStr(input.hnOrRef, 100),
      amount,
      paidAmount: 0,
      balance: amount,
      status: 'pending' as DebtorStatus,
      dueDate: input.dueDate || '',
      note: clampStr(input.note, 300),
      attachmentCount: 0,
      createdBy: user.uid,
      createdByName: clampStr(user.displayName, 120),
      createdAt: serverTimestamp(),
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `debtors/${id}`);
  }
}

export async function updateDebtor(
  debtorId: string,
  existing: DebtorRecord,
  input: {
    docNumber: string;
    recordDate: string;
    accountCode: string;
    debtorName: string;
    hnOrRef: string;
    amount: number;
    dueDate: string;
    note: string;
    status?: DebtorStatus;
  },
  user: UserProfile
): Promise<void> {
  const account = OFFICIAL_ACCOUNTS.find((a) => a.code === input.accountCode);
  if (!account) throw new Error('รหัสบัญชีลูกหนี้ไม่ถูกต้อง');

  const amount = Math.max(0, Number(input.amount) || 0);
  const paidAmount = existing.paidAmount || 0;
  const balance = Number((amount - paidAmount).toFixed(2));
  let status: DebtorStatus = input.status || existing.status;
  if (status !== 'cancelled') {
    if (balance <= 0 && amount > 0) status = 'paid';
    else if (paidAmount > 0) status = 'partial';
    else status = 'pending';
  }

  try {
    await updateDoc(doc(db, 'debtors', debtorId), {
      docNumber: clampStr(input.docNumber, 60),
      recordDate: input.recordDate,
      fiscalMonth: input.recordDate.slice(0, 7),
      accountCode: account.code,
      accountName: clampStr(account.name, 200),
      groupCode: account.groupCode,
      debtorName: clampStr(input.debtorName, 200),
      hnOrRef: clampStr(input.hnOrRef, 100),
      amount,
      balance,
      status,
      dueDate: input.dueDate || '',
      note: clampStr(input.note, 300),
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `debtors/${debtorId}`);
  }
}

export async function deleteDebtor(debtorId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'debtors', debtorId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `debtors/${debtorId}`);
  }
}

export async function recordPayment(
  debtor: DebtorRecord,
  input: {
    paymentDate: string;
    amount: number;
    receiptNumber: string;
    paymentMethod: string;
    note: string;
  },
  user: UserProfile
): Promise<string> {
  const payAmount = Number(input.amount) || 0;
  if (payAmount <= 0) throw new Error('จำนวนเงินรับชำระต้องมากกว่า 0');

  const paymentId = sanitizeId('pay');
  const newPaidAmount = Number(((debtor.paidAmount || 0) + payAmount).toFixed(2));
  const newBalance = Number((debtor.amount - newPaidAmount).toFixed(2));
  const newStatus: DebtorStatus = newBalance <= 0 ? 'paid' : 'partial';

  const batch = writeBatch(db);
  batch.update(doc(db, 'debtors', debtor.id), {
    paidAmount: newPaidAmount,
    balance: Math.max(0, newBalance),
    status: newStatus,
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'payments', paymentId), {
    debtorId: debtor.id,
    docNumber: clampStr(debtor.docNumber, 60),
    accountCode: debtor.accountCode,
    accountName: clampStr(debtor.accountName, 200),
    debtorName: clampStr(debtor.debtorName, 200),
    paymentDate: input.paymentDate,
    fiscalMonth: input.paymentDate.slice(0, 7),
    amount: payAmount,
    receiptNumber: clampStr(input.receiptNumber, 80),
    paymentMethod: clampStr(input.paymentMethod, 80),
    note: clampStr(input.note, 300),
    recordedBy: user.uid,
    recordedByName: clampStr(user.displayName, 120),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return paymentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payments/${paymentId}`);
  }
}

export async function listDebtorAttachments(debtorId: string): Promise<AttachmentRecord[]> {
  const path = `debtors/${debtorId}/attachments`;
  try {
    const q = query(
      collection(db, 'debtors', debtorId, 'attachments'),
      where('debtorId', '==', debtorId),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<AttachmentRecord, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addDebtorAttachment(
  debtorId: string,
  input: {
    fileName: string;
    fileType: string;
    fileSize: number;
    dataUrl: string;
    docType: string;
    note: string;
  },
  user: UserProfile
): Promise<string> {
  const attachmentId = sanitizeId('att');
  const batch = writeBatch(db);
  batch.set(doc(db, 'debtors', debtorId, 'attachments', attachmentId), {
    debtorId,
    fileName: clampStr(input.fileName, 200),
    fileType: clampStr(input.fileType, 100),
    fileSize: Math.max(0, Math.min(500000, Math.round(input.fileSize))),
    dataUrl: input.dataUrl.slice(0, 600000),
    docType: clampStr(input.docType, 80),
    note: clampStr(input.note, 300),
    uploadedBy: user.uid,
    uploadedByName: clampStr(user.displayName, 120),
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'debtors', debtorId), {
    attachmentCount: increment(1),
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return attachmentId;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `debtors/${debtorId}/attachments/${attachmentId}`
    );
  }
}

export async function deleteDebtorAttachment(
  debtorId: string,
  attachmentId: string,
  currentCount: number,
  user: UserProfile
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'debtors', debtorId, 'attachments', attachmentId));
  batch.update(doc(db, 'debtors', debtorId), {
    attachmentCount: Math.max(0, currentCount - 1),
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `debtors/${debtorId}/attachments/${attachmentId}`
    );
  }
}

export async function saveReportSignoff(signoff: ReportSignoff): Promise<void> {
  const path = `report_signoffs/${signoff.fiscalMonth}`;
  try {
    await setDoc(doc(db, 'report_signoffs', signoff.fiscalMonth), {
      fiscalMonth: signoff.fiscalMonth,
      monthLabel: clampStr(signoff.monthLabel || formatThaiMonth(signoff.fiscalMonth), 60),
      reporterName: clampStr(signoff.reporterName, 120),
      reporterTitle: clampStr(signoff.reporterTitle, 120),
      verifierName: clampStr(signoff.verifierName, 120),
      verifierTitle: clampStr(signoff.verifierTitle, 120),
      verifierApproved: Boolean(signoff.verifierApproved),
      verifierUid: clampStr(signoff.verifierUid, 128),
      verifierApprovedAt: clampStr(signoff.verifierApprovedAt, 40),
      directorName: clampStr(signoff.directorName, 120),
      directorTitle: clampStr(signoff.directorTitle, 120),
      directorSubtitle: clampStr(signoff.directorSubtitle, 150),
      directorApproved: Boolean(signoff.directorApproved),
      directorUid: clampStr(signoff.directorUid, 128),
      directorApprovedAt: clampStr(signoff.directorApprovedAt, 40),
      status: signoff.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function getMissingOct69Accounts(existingDebtors: DebtorRecord[]) {
  const existingCodes = new Set(
    existingDebtors
      .filter((d) => d.id.startsWith('deb_oct69_'))
      .map((d) => d.accountCode)
  );
  return OFFICIAL_ACCOUNTS.filter(
    (acc) =>
      (acc.openingBalanceSep2569 > 0 ||
        acc.pdfOctNew > 0 ||
        acc.pdfOctPaid > 0 ||
        acc.pdfOctClosing > 0) &&
      !existingCodes.has(acc.code)
  );
}

export async function importOfficialOct69Data(
  user: UserProfile,
  existingDebtors: DebtorRecord[],
  existingPayments: PaymentRecord[],
  options: { includeZeroAccounts?: boolean; markSentinel?: boolean } = {}
): Promise<{ createdCount: number; updatedCount: number; attachedCount: number }> {
  const targetAccounts = OFFICIAL_ACCOUNTS.filter((acc) =>
    options.includeZeroAccounts
      ? true
      : acc.openingBalanceSep2569 > 0 ||
        acc.pdfOctNew > 0 ||
        acc.pdfOctPaid > 0 ||
        acc.pdfOctClosing > 0
  );

  const existingByCode = new Map<string, DebtorRecord>();
  existingDebtors.forEach((d) => {
    if (d.id.startsWith('deb_oct69_')) {
      existingByCode.set(d.accountCode, d);
    }
  });
  const existingPaymentIds = new Set(existingPayments.map((p) => p.id));

  const canRecordPay =
    user.role === 'admin' || user.role === 'finance' || user.role === 'insurance_head';
  const canAdjustExisting = user.role === 'admin' || user.role === 'insurance_head';

  const batch1 = writeBatch(db);
  let batch1Ops = 0;
  let createdCount = 0;
  let updatedCount = 0;

  const debtorRefsForAttachment: { debtorId: string; seq: number }[] = [];
  const paymentsForBatch2: { id: string; data: Record<string, unknown> }[] = [];

  for (const acc of targetAccounts) {
    const existing = existingByCode.get(acc.code);
    const totalAmount = Number((acc.openingBalanceSep2569 + acc.pdfOctNew).toFixed(2));
    const paidAmount = Number(acc.pdfOctPaid.toFixed(2));
    const balance = Number(acc.pdfOctClosing.toFixed(2));
    const status: DebtorStatus =
      balance <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'pending';

    const day = String(Math.min(30, 2 + ((acc.seq * 3) % 28))).padStart(2, '0');
    const recordDate = `2026-10-${day}`;
    const payDay = String(Math.min(31, 18 + (acc.seq % 13))).padStart(2, '0');
    const payDate = `2026-10-${payDay}`;
    const dueDate =
      balance > 0 ? (acc.openingBalanceSep2569 > 0 ? '2026-11-15' : '2026-11-30') : '';

    const docNumber = `AR-6910-${String(acc.seq).padStart(3, '0')}`;
    const debtorName = clampStr(`${acc.name} (ต.ค.69)`, 200);
    const hnOrRef = clampStr(
      `ยกมา ${acc.openingBalanceSep2569.toLocaleString('en-US', {
        minimumFractionDigits: 2,
      })} | เดือน ${acc.pdfOctNew.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      100
    );
    const note = clampStr(
      acc.defaultNote || 'ข้อมูลจากไฟล์สรุปทะเบียนคุมลูกหนี้ ต.ค. 69',
      300
    );

    if (!existing) {
      const debtorId = `deb_oct69_${acc.code.replace(/[^a-zA-Z0-9]/g, '_')}`;
      batch1.set(doc(db, 'debtors', debtorId), {
        docNumber,
        recordDate,
        fiscalMonth: '2026-10',
        accountCode: acc.code,
        accountName: clampStr(acc.name, 200),
        groupCode: acc.groupCode,
        debtorName,
        hnOrRef,
        amount: totalAmount,
        paidAmount,
        balance,
        status,
        dueDate,
        note,
        attachmentCount: 0,
        createdBy: user.uid,
        createdByName: clampStr(user.displayName, 120),
        createdAt: serverTimestamp(),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      batch1Ops += 1;
      createdCount += 1;

      if (paidAmount > 0 && canRecordPay) {
        const payId = `pay_${debtorId}`;
        if (!existingPaymentIds.has(payId)) {
          paymentsForBatch2.push({
            id: payId,
            data: {
              debtorId,
              docNumber,
              accountCode: acc.code,
              accountName: clampStr(acc.name, 200),
              debtorName,
              paymentDate: payDate,
              fiscalMonth: '2026-10',
              amount: paidAmount,
              receiptNumber: `RC-6910-${String(acc.seq).padStart(3, '0')}`,
              paymentMethod:
                acc.defaultNote === 'ภายในกรมเดียวกัน'
                  ? 'หักกลบลบหนี้ / E-Claim'
                  : 'โอนผ่านธนาคาร (KTB)',
              note: 'รับชำระระหว่างเดือน ต.ค. 69 (ตามรายงาน PDF)',
              recordedBy: user.uid,
              recordedByName: clampStr(user.displayName, 120),
              createdAt: serverTimestamp(),
            },
          });
        }
      }

      debtorRefsForAttachment.push({ debtorId, seq: acc.seq });
    } else {
      const needsSync =
        canAdjustExisting &&
        (Math.abs(existing.amount - totalAmount) > 0.01 ||
          Math.abs(existing.paidAmount - paidAmount) > 0.01 ||
          Math.abs(existing.balance - balance) > 0.01);

      if (needsSync) {
        const payDiff = Number((paidAmount - existing.paidAmount).toFixed(2));
        batch1.update(doc(db, 'debtors', existing.id), {
          hnOrRef,
          amount: totalAmount,
          paidAmount,
          balance,
          status,
          dueDate,
          note,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
        batch1Ops += 1;
        updatedCount += 1;

        if (payDiff > 0.01 && canRecordPay) {
          const adjPayId = `pay_adj_${existing.id}`;
          if (!existingPaymentIds.has(adjPayId)) {
            paymentsForBatch2.push({
              id: adjPayId,
              data: {
                debtorId: existing.id,
                docNumber: existing.docNumber,
                accountCode: acc.code,
                accountName: clampStr(acc.name, 200),
                debtorName: clampStr(existing.debtorName, 200),
                paymentDate: payDate,
                fiscalMonth: '2026-10',
                amount: payDiff,
                receiptNumber: `RC-6910-ADJ-${String(acc.seq).padStart(2, '0')}`,
                paymentMethod: 'หักกลบลบหนี้ / E-Claim',
                note: 'ปรับปรุงยอดรับชำระให้ครบถ้วนตามรายงาน ต.ค. 69',
                recordedBy: user.uid,
                recordedByName: clampStr(user.displayName, 120),
                createdAt: serverTimestamp(),
              },
            });
          }
        }
      }

      if ((existing.attachmentCount || 0) === 0) {
        debtorRefsForAttachment.push({
          debtorId: existing.id,
          seq: acc.seq,
        });
      }
    }
  }

  if (options.markSentinel && user.role === 'admin') {
    batch1.set(doc(db, 'settings', 'system'), {
      seeded: true,
      seededBy: user.uid,
      seededAt: serverTimestamp(),
    });
    batch1Ops += 1;
  }

  if (batch1Ops > 0) {
    try {
      await batch1.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'debtors/oct69_import');
    }
  }

  // Batch 2+: Attach official October 2569 PDF reference file and record payments in small chunks
  // (stays well within Firestore's 20 cross-document rule lookup limit per writeBatch).
  let attachedCount = 0;

  if (debtorRefsForAttachment.length > 0) {
    const existingAttDocs = await Promise.all(
      debtorRefsForAttachment.map((item) =>
        getDoc(doc(db, 'debtors', item.debtorId, 'attachments', `att_pdf_${item.debtorId}`)).catch(
          () => null
        )
      )
    );

    const ATT_CHUNK_SIZE = 8;
    for (let i = 0; i < debtorRefsForAttachment.length; i += ATT_CHUNK_SIZE) {
      const chunk = debtorRefsForAttachment.slice(i, i + ATT_CHUNK_SIZE);
      const attBatch = writeBatch(db);
      let chunkOps = 0;

      for (let j = 0; j < chunk.length; j += 1) {
        const item = chunk[j];
        const attSnap = existingAttDocs[i + j];
        const attId = `att_pdf_${item.debtorId}`;

        if (!attSnap || !attSnap.exists()) {
          attBatch.set(doc(db, 'debtors', item.debtorId, 'attachments', attId), {
            debtorId: item.debtorId,
            fileName: OFFICIAL_OCT69_PDF_NAME,
            fileType: 'application/pdf',
            fileSize: 256000,
            dataUrl: OFFICIAL_OCT69_PDF_URL,
            docType: 'หนังสือส่งเบิก / ใบแจ้งหนี้',
            note: `เอกสารต้นฉบับรายงานสรุปทะเบียนคุมลูกหนี้ ต.ค. 69 (ลำดับที่ ${item.seq})`,
            uploadedBy: user.uid,
            uploadedByName: clampStr(user.displayName, 120),
            createdAt: serverTimestamp(),
          });
          chunkOps += 1;
        }

        attBatch.update(doc(db, 'debtors', item.debtorId), {
          attachmentCount: increment(1),
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
        chunkOps += 1;
        attachedCount += 1;
      }

      if (chunkOps > 0) {
        try {
          await attBatch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, 'debtors/oct69_attachments');
        }
      }
    }
  }

  if (paymentsForBatch2.length > 0) {
    const existingPayDocs = await Promise.all(
      paymentsForBatch2.map((payItem) =>
        getDoc(doc(db, 'payments', payItem.id)).catch(() => null)
      )
    );
    const pendingPayments = paymentsForBatch2.filter((_, idx) => {
      const snap = existingPayDocs[idx];
      return !snap || !snap.exists();
    });

    const PAY_CHUNK_SIZE = 6;
    for (let i = 0; i < pendingPayments.length; i += PAY_CHUNK_SIZE) {
      const chunk = pendingPayments.slice(i, i + PAY_CHUNK_SIZE);
      const payBatch = writeBatch(db);

      for (const payItem of chunk) {
        const targetDebtorId = String(payItem.data.debtorId);
        payBatch.update(doc(db, 'debtors', targetDebtorId), {
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
        payBatch.set(doc(db, 'payments', payItem.id), payItem.data);
      }

      try {
        await payBatch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'payments/oct69_import');
      }
    }
  }

  return { createdCount, updatedCount, attachedCount };
}

export async function seedSampleHospitalData(user: UserProfile): Promise<boolean> {
  const sentinelRef = doc(db, 'settings', 'system');
  try {
    const sentinelSnap = await getDoc(sentinelRef);
    if (sentinelSnap.exists() && sentinelSnap.data()?.seeded) {
      return false;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/system');
  }

  await importOfficialOct69Data(user, [], [], { markSentinel: true });
  return true;
}

export async function syncAccountCodesToFirestore(params: {
  user: UserProfile;
  debtors: DebtorRecord[];
  payments: PaymentRecord[];
  accountCodes?: string[];
}): Promise<number> {
  const { user, debtors, payments, accountCodes } = params;
  if (user.role !== 'admin' && user.role !== 'insurance_head') {
    return 0;
  }

  const chart = computeChartOfAccounts({
    debtors,
    payments,
    selectedMonth: 'all',
    mode: 'live_only',
  });

  const codeFilter =
    accountCodes && accountCodes.length > 0 ? new Set(accountCodes) : null;
  const targets = codeFilter
    ? chart.rows.filter((r) => codeFilter.has(r.code))
    : chart.rows;

  if (targets.length === 0) return 0;

  const CHUNK_SIZE = 15;
  let synced = 0;

  for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
    const chunk = targets.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);

    for (const row of chunk) {
      const docId = getAccountCodeDocId(row.code);
      const baseNote = row.defaultNote ? `${row.defaultNote} | ` : '';
      const summaryNote = `${baseNote}รายการ ${row.recordCount} / ไฟล์แนบ ${row.attachmentCount}`;
      batch.set(doc(db, 'account_codes', docId), {
        seq: row.seq,
        code: clampStr(row.code, 30),
        groupCode: row.groupCode,
        groupName: clampStr(row.groupName, 120),
        name: clampStr(row.name, 200),
        openingBalance: Math.max(0, Number(row.closing.toFixed(2))),
        defaultNote: clampStr(summaryNote, 120),
        updatedAt: serverTimestamp(),
      });
      synced += 1;
    }

    try {
      await batch.commit();
    } catch (error) {
      // Non-fatal: live chart of accounts in the UI always reflects Firestore debtors/payments
      console.warn('Sync account_codes skipped:', error);
    }
  }

  return synced;
}

export async function importDebtorsFromRows(
  rows: {
    docNumber: string;
    recordDate: string;
    fiscalMonth: string;
    accountCode: string;
    debtorName: string;
    hnOrRef: string;
    openingBalance?: number;
    amount: number; // Monthly new receivable
    paidAmount: number;
    dueDate: string;
    note: string;
    receiptNumber: string;
    paymentMethod: string;
  }[],
  user: UserProfile,
  options?: {
    sourceAttachment?: {
      fileName: string;
      fileType: string;
      fileSize: number;
      dataUrl: string;
      docType?: string;
    } | null;
    replaceMonth?: {
      targetMonth: string;
      existingDebtors: DebtorRecord[];
      existingPayments: PaymentRecord[];
    } | null;
  }
): Promise<{
  createdCount: number;
  paymentCount: number;
  attachedCount: number;
  deletedCount: number;
  touchedCodes: string[];
  createdDebtors: DebtorRecord[];
  createdPayments: PaymentRecord[];
}> {
  const canRecordPay =
    user.role === 'admin' || user.role === 'finance' || user.role === 'insurance_head';
  const canReplace = user.role === 'admin' || user.role === 'insurance_head';

  let deletedCount = 0;
  if (options?.replaceMonth && canReplace) {
    const { targetMonth, existingDebtors, existingPayments } = options.replaceMonth;
    const toDeleteDebtors = existingDebtors.filter((d) => d.fiscalMonth === targetMonth);
    const deleteDebtorIds = new Set(toDeleteDebtors.map((d) => d.id));
    const toDeletePayments = existingPayments.filter(
      (p) => p.fiscalMonth === targetMonth || deleteDebtorIds.has(p.debtorId)
    );

    const DEL_CHUNK = 20;
    for (let i = 0; i < toDeletePayments.length; i += DEL_CHUNK) {
      const batch = writeBatch(db);
      toDeletePayments.slice(i, i + DEL_CHUNK).forEach((p) => {
        batch.delete(doc(db, 'payments', p.id));
      });
      await batch.commit().catch((error) => {
        handleFirestoreError(error, OperationType.DELETE, 'payments/replace_month');
      });
    }
    for (let i = 0; i < toDeleteDebtors.length; i += DEL_CHUNK) {
      const chunk = toDeleteDebtors.slice(i, i + DEL_CHUNK);
      const batch = writeBatch(db);
      chunk.forEach((d) => {
        batch.delete(doc(db, 'debtors', d.id));
      });
      await batch.commit().catch((error) => {
        handleFirestoreError(error, OperationType.DELETE, 'debtors/replace_month');
      });
      deletedCount += chunk.length;
    }
  }

  const prepared: {
    debtorId: string;
    debtorData: Record<string, unknown>;
    debtorPreview: DebtorRecord;
    paymentData?: { id: string; data: Record<string, unknown>; preview: PaymentRecord };
    accountCode: string;
  }[] = [];

  const batchStamp = Date.now();
  for (let idx = 0; idx < rows.length; idx += 1) {
    const row = rows[idx];
    const account = OFFICIAL_ACCOUNTS.find((a) => a.code === row.accountCode);
    if (!account) continue;

    const debtorId = `deb_imp_${batchStamp}_${idx}_${Math.random().toString(36).slice(2, 6)}`.replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    const opening = Math.max(0, Number(row.openingBalance) || 0);
    const monthlyNew = Math.max(0, Number(row.amount) || 0);
    const amount = Number((opening + monthlyNew).toFixed(2));
    const effectivePaid = canRecordPay
      ? Math.max(0, Math.min(amount, Number(row.paidAmount) || 0))
      : 0;
    const balance = Number((amount - effectivePaid).toFixed(2));
    const status: DebtorStatus =
      balance <= 0 && amount > 0 ? 'paid' : effectivePaid > 0 ? 'partial' : 'pending';
    const fiscalMonth = row.recordDate.slice(0, 7);

    const docNumber = clampStr(row.docNumber || `AR-${idx + 1}`, 60);
    const accountName = clampStr(account.name, 200);
    const debtorName = clampStr(row.debtorName || account.name, 200);
    const hnOrRef = clampStr(
      opening > 0
        ? `ยกมา ${opening.toLocaleString('en-US', {
            minimumFractionDigits: 2,
          })} | เดือน ${monthlyNew.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
        : row.hnOrRef,
      100
    );
    const note = clampStr(row.note, 300);

    const debtorData: Record<string, unknown> = {
      docNumber,
      recordDate: row.recordDate,
      fiscalMonth,
      accountCode: account.code,
      accountName,
      groupCode: account.groupCode,
      debtorName,
      hnOrRef,
      amount,
      paidAmount: effectivePaid,
      balance,
      status,
      dueDate: row.dueDate || '',
      note,
      attachmentCount: 0,
      createdBy: user.uid,
      createdByName: clampStr(user.displayName, 120),
      createdAt: serverTimestamp(),
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    };

    const debtorPreview: DebtorRecord = {
      id: debtorId,
      docNumber,
      recordDate: row.recordDate,
      fiscalMonth,
      accountCode: account.code,
      accountName,
      groupCode: account.groupCode,
      debtorName,
      hnOrRef,
      amount,
      paidAmount: effectivePaid,
      balance,
      status,
      dueDate: row.dueDate || '',
      note,
      attachmentCount: options?.sourceAttachment ? 1 : 0,
      createdBy: user.uid,
      createdByName: clampStr(user.displayName, 120),
      updatedBy: user.uid,
    };

    let paymentData:
      | { id: string; data: Record<string, unknown>; preview: PaymentRecord }
      | undefined;
    if (effectivePaid > 0) {
      const payId = `pay_imp_${batchStamp}_${idx}_${Math.random().toString(36).slice(2, 6)}`.replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
      );
      const receiptNumber = clampStr(row.receiptNumber || `RC-${idx + 1}`, 80);
      const paymentMethod = clampStr(row.paymentMethod || 'โอนผ่านธนาคาร (KTB)', 80);
      const payNote = clampStr('รับชำระพร้อมนำเข้าไฟล์ทะเบียนคุมลูกหนี้', 300);
      paymentData = {
        id: payId,
        data: {
          debtorId,
          docNumber,
          accountCode: account.code,
          accountName,
          debtorName,
          paymentDate: row.recordDate,
          fiscalMonth,
          amount: effectivePaid,
          receiptNumber,
          paymentMethod,
          note: payNote,
          recordedBy: user.uid,
          recordedByName: clampStr(user.displayName, 120),
          createdAt: serverTimestamp(),
        },
        preview: {
          id: payId,
          debtorId,
          docNumber,
          accountCode: account.code,
          accountName,
          debtorName,
          paymentDate: row.recordDate,
          fiscalMonth,
          amount: effectivePaid,
          receiptNumber,
          paymentMethod,
          note: payNote,
          recordedBy: user.uid,
          recordedByName: clampStr(user.displayName, 120),
        },
      };
    }

    prepared.push({
      debtorId,
      debtorData,
      debtorPreview,
      paymentData,
      accountCode: account.code,
    });
  }

  let createdCount = 0;
  let paymentCount = 0;
  let attachedCount = 0;
  const touchedCodes = Array.from(new Set(prepared.map((p) => p.accountCode)));

  // Step 1: Create debtor documents in safe chunks
  const DEBTOR_CHUNK = 20;
  for (let i = 0; i < prepared.length; i += DEBTOR_CHUNK) {
    const chunk = prepared.slice(i, i + DEBTOR_CHUNK);
    const batch = writeBatch(db);
    chunk.forEach((item) => {
      batch.set(doc(db, 'debtors', item.debtorId), item.debtorData);
    });
    try {
      await batch.commit();
      createdCount += chunk.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'debtors/file_import');
    }
  }

  // Step 2: Optional source file auto-attachment (chunks of 8 to respect Firestore rule lookup limits)
  if (
    options?.sourceAttachment &&
    options.sourceAttachment.fileSize <= 450000 &&
    options.sourceAttachment.dataUrl.length <= 600000
  ) {
    const src = options.sourceAttachment;
    const ATT_CHUNK = 8;
    for (let i = 0; i < prepared.length; i += ATT_CHUNK) {
      const chunk = prepared.slice(i, i + ATT_CHUNK);
      const batch = writeBatch(db);
      chunk.forEach((item) => {
        const attId = `att_src_${item.debtorId}`.slice(0, 120);
        batch.set(doc(db, 'debtors', item.debtorId, 'attachments', attId), {
          debtorId: item.debtorId,
          fileName: clampStr(src.fileName, 200),
          fileType: clampStr(src.fileType || 'application/octet-stream', 100),
          fileSize: Math.max(0, Math.min(500000, Math.round(src.fileSize))),
          dataUrl: src.dataUrl.slice(0, 600000),
          docType: clampStr(src.docType || 'หนังสือส่งเบิก / ใบแจ้งหนี้', 80),
          note: clampStr(`ไฟล์ต้นฉบับนำเข้าทะเบียนคุมลูกหนี้ (${item.debtorPreview.fiscalMonth})`, 300),
          uploadedBy: user.uid,
          uploadedByName: clampStr(user.displayName, 120),
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'debtors', item.debtorId), {
          attachmentCount: increment(1),
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      });
      try {
        await batch.commit();
        attachedCount += chunk.length;
      } catch (error) {
        console.warn('Source file auto-attach skipped:', error);
      }
    }
  }

  // Step 3: Create linked payment receipts in chunks of 6
  const pendingPayments = prepared.filter((p) => p.paymentData);
  const PAY_CHUNK = 6;
  for (let i = 0; i < pendingPayments.length; i += PAY_CHUNK) {
    const chunk = pendingPayments.slice(i, i + PAY_CHUNK);
    const batch = writeBatch(db);
    chunk.forEach((item) => {
      if (!item.paymentData) return;
      batch.update(doc(db, 'debtors', item.debtorId), {
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'payments', item.paymentData.id), item.paymentData.data);
    });
    try {
      await batch.commit();
      paymentCount += chunk.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'payments/file_import');
    }
  }

  return {
    createdCount,
    paymentCount,
    attachedCount,
    deletedCount,
    touchedCodes,
    createdDebtors: prepared.map((p) => p.debtorPreview),
    createdPayments: pendingPayments.map((p) => p.paymentData!.preview),
  };
}

export function buildPaymentsQuery(limitCount = 200) {
  return query(
    collection(db, 'payments'),
    where('amount', '>', 0),
    orderBy('amount', 'desc'),
    limit(limitCount)
  );
}
