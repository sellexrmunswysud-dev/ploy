export type UserRole = 'admin' | 'director' | 'insurance_head' | 'finance' | 'claim';

export type UserStatus = 'active' | 'pending' | 'suspended';

export type DebtorStatus = 'pending' | 'partial' | 'paid' | 'cancelled';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  position: string;
  department: string;
  role: UserRole;
  status: UserStatus;
  photoURL: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserInvite {
  id: string;
  email: string;
  displayName: string;
  position: string;
  department: string;
  role: UserRole;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RolePermission {
  roleId: UserRole;
  labelTh: string;
  descriptionTh: string;
  canViewDashboard: boolean;
  canCreateDebtor: boolean;
  canEditDebtor: boolean;
  canDeleteDebtor: boolean;
  canRecordPayment: boolean;
  canManageAttachments: boolean;
  canVerifyReport: boolean;
  canApproveReport: boolean;
  canExportReport: boolean;
  canManageUsers: boolean;
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface OfficialAccountDefinition {
  seq: number;
  code: string;
  groupCode: '1102050101' | '1102050102';
  groupName: string;
  name: string;
  openingBalanceSep2569: number;
  pdfOctNew: number;
  pdfOctPaid: number;
  pdfOctClosing: number;
  defaultNote: string;
}

export interface DebtorRecord {
  id: string;
  docNumber: string;
  recordDate: string; // YYYY-MM-DD
  fiscalMonth: string; // YYYY-MM
  accountCode: string;
  accountName: string;
  groupCode: '1102050101' | '1102050102';
  debtorName: string;
  hnOrRef: string;
  amount: number;
  paidAmount: number;
  balance: number;
  status: DebtorStatus;
  dueDate: string;
  note: string;
  attachmentCount: number;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  debtorId: string;
  docNumber: string;
  accountCode: string;
  accountName: string;
  debtorName: string;
  paymentDate: string; // YYYY-MM-DD
  fiscalMonth: string; // YYYY-MM
  amount: number;
  receiptNumber: string;
  paymentMethod: string;
  note: string;
  recordedBy: string;
  recordedByName: string;
  createdAt?: unknown;
}

export interface AttachmentRecord {
  id: string;
  debtorId: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  dataUrl: string;
  docType: string;
  note: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAt?: unknown;
}

export interface ReportSignoff {
  fiscalMonth: string;
  monthLabel: string;
  reporterName: string;
  reporterTitle: string;
  verifierName: string;
  verifierTitle: string;
  verifierApproved: boolean;
  verifierUid: string;
  verifierApprovedAt: string;
  directorName: string;
  directorTitle: string;
  directorSubtitle: string;
  directorApproved: boolean;
  directorUid: string;
  directorApprovedAt: string;
  status: 'draft' | 'verified' | 'approved';
  updatedAt?: unknown;
}
