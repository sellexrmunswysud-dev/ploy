import { OfficialAccountDefinition, RolePermission, UserRole } from '../types';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'sellexrmunswysud@gmail.com';

export const OFFICIAL_OCT69_PDF_URL =
  '/assets/aistudio/_____________________.xlsx_-__._.69_3e6de0c0.pdf';
export const OFFICIAL_OCT69_PDF_NAME = 'สรุปทะเบียนคุมลูกหนี้.xlsx - ต.ค.69.pdf';

export function resolvePublicAssetUrl(assetPath: string): string {
  if (!assetPath.startsWith('/assets/')) return assetPath;
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${base}${assetPath}`;
}

export const ROLE_META: Record<
  UserRole,
  { labelTh: string; shortTh: string; descriptionTh: string }
> = {
  admin: {
    labelTh: 'ผู้ดูแลระบบ (Admin)',
    shortTh: 'Admin',
    descriptionTh: 'จัดการผู้ใช้งาน กำหนดสิทธิ์ทุกบทบาท ตั้งค่าระบบ และควบคุมข้อมูลทั้งหมด'
  },
  director: {
    labelTh: 'ผู้อำนวยการโรงพยาบาล',
    shortTh: 'ผู้อำนวยการ รพ.',
    descriptionTh: 'ดูภาพรวมแดชบอร์ด ติดตามยอดค้างชำระ และลงนามรับรองรายงานสรุปรายเดือน'
  },
  insurance_head: {
    labelTh: 'หัวหน้างานประกันสุขภาพ',
    shortTh: 'หน.ประกันสุขภาพ',
    descriptionTh: 'ตรวจสอบทะเบียนคุมลูกหนี้ แก้ไขข้อมูล ปรับสถานะ และตรวจสอบรายงานประจำเดือน'
  },
  finance: {
    labelTh: 'เจ้าหน้าที่การเงิน',
    shortTh: 'การเงิน',
    descriptionTh: 'บันทึกการรับชำระเงิน ออกเลขที่ใบเสร็จ แนบหลักฐานการรับเงิน และดูรายงานรายวัน'
  },
  claim: {
    labelTh: 'เจ้าหน้าที่เคลม',
    shortTh: 'เจ้าหน้าที่เคลม',
    descriptionTh: 'บันทึกบัญชีลูกหนี้รายใหม่ แก้ไขเอกสารส่งเบิก และอัปโหลดไฟล์แนบประกอบการเคลม'
  }
};

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, RolePermission> = {
  admin: {
    roleId: 'admin',
    labelTh: ROLE_META.admin.labelTh,
    descriptionTh: ROLE_META.admin.descriptionTh,
    canViewDashboard: true,
    canCreateDebtor: true,
    canEditDebtor: true,
    canDeleteDebtor: true,
    canRecordPayment: true,
    canManageAttachments: true,
    canVerifyReport: true,
    canApproveReport: true,
    canExportReport: true,
    canManageUsers: true
  },
  director: {
    roleId: 'director',
    labelTh: ROLE_META.director.labelTh,
    descriptionTh: ROLE_META.director.descriptionTh,
    canViewDashboard: true,
    canCreateDebtor: false,
    canEditDebtor: false,
    canDeleteDebtor: false,
    canRecordPayment: false,
    canManageAttachments: false,
    canVerifyReport: false,
    canApproveReport: true,
    canExportReport: true,
    canManageUsers: false
  },
  insurance_head: {
    roleId: 'insurance_head',
    labelTh: ROLE_META.insurance_head.labelTh,
    descriptionTh: ROLE_META.insurance_head.descriptionTh,
    canViewDashboard: true,
    canCreateDebtor: true,
    canEditDebtor: true,
    canDeleteDebtor: true,
    canRecordPayment: true,
    canManageAttachments: true,
    canVerifyReport: true,
    canApproveReport: false,
    canExportReport: true,
    canManageUsers: false
  },
  finance: {
    roleId: 'finance',
    labelTh: ROLE_META.finance.labelTh,
    descriptionTh: ROLE_META.finance.descriptionTh,
    canViewDashboard: true,
    canCreateDebtor: true,
    canEditDebtor: false,
    canDeleteDebtor: false,
    canRecordPayment: true,
    canManageAttachments: true,
    canVerifyReport: false,
    canApproveReport: false,
    canExportReport: true,
    canManageUsers: false
  },
  claim: {
    roleId: 'claim',
    labelTh: ROLE_META.claim.labelTh,
    descriptionTh: ROLE_META.claim.descriptionTh,
    canViewDashboard: true,
    canCreateDebtor: true,
    canEditDebtor: true,
    canDeleteDebtor: true,
    canRecordPayment: false,
    canManageAttachments: true,
    canVerifyReport: false,
    canApproveReport: false,
    canExportReport: true,
    canManageUsers: false
  }
};

export const GROUP_1_LABEL = 'ลูกหนี้การค้า-หน่วยงานภาครัฐ (รหัส 1102050101)';
export const GROUP_2_LABEL = 'ลูกหนี้การค้า - บุคคลภายนอก (รหัส 1102050102)';

export const OFFICIAL_ACCOUNTS: OfficialAccountDefinition[] = [
  // Group 1: 1102050101 (Items 1 - 33)
  { seq: 1, code: '1102050101.102', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่าสิ่งส่งตรวจหน่วยงานภาครัฐ', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 2, code: '1102050101.103', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่าตรวจสุขภาพหน่วยงานภาครัฐ', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 3, code: '1102050101.104', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่าวัสดุ/อุปกรณ์/น้ำยา หน่วยงานภาครัฐ', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 4, code: '1102050101.105', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่าสินค้า หน่วยงานภาครัฐ', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 5, code: '1102050101.109', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ - ระบบปฏิบัติการฉุกเฉิน', openingBalanceSep2569: 118800.00, pdfOctNew: 15850.00, pdfOctPaid: 0, pdfOctClosing: 134650.00, defaultNote: '' },
  { seq: 6, code: '1102050101.201', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา UC- OP ใน CUP', openingBalanceSep2569: 0, pdfOctNew: 1757652.00, pdfOctPaid: 1757652.00, pdfOctClosing: 0, defaultNote: '' },
  { seq: 7, code: '1102050101.202', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา UC - IP', openingBalanceSep2569: 0, pdfOctNew: 925641.85, pdfOctPaid: 0, pdfOctClosing: 925641.85, defaultNote: '' },
  { seq: 8, code: '1102050101.203', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา UC - OP นอก CUP (ในจังหวัดสังกัด สธ.)', openingBalanceSep2569: 0, pdfOctNew: 26359.00, pdfOctPaid: 0, pdfOctClosing: 26359.00, defaultNote: 'ภายในกรมเดียวกัน' },
  { seq: 9, code: '1102050101.204', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา UC - OP นอก CUP (ต่างจังหวัดสังกัด สธ.)', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 10, code: '1102050101.209', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษาด้านการสร้างเสริมสุขภาพและป้องกันโรค (P&P)', openingBalanceSep2569: 0, pdfOctNew: 126586.00, pdfOctPaid: 126586.00, pdfOctClosing: 0, defaultNote: '' },
  { seq: 11, code: '1102050101.216', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา UC - OP บริการเฉพาะ (CR)', openingBalanceSep2569: 352504.00, pdfOctNew: 156115.25, pdfOctPaid: 0, pdfOctClosing: 508619.25, defaultNote: '' },
  { seq: 12, code: '1102050101.217', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา UC - IP บริการเฉพาะ (CR)', openingBalanceSep2569: 131033.00, pdfOctNew: 15848.00, pdfOctPaid: 0, pdfOctClosing: 146881.00, defaultNote: '' },
  { seq: 13, code: '1102050101.222', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา OP - Refer', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 14, code: '1102050101.301', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษาประกันสังคม OP - เครือข่าย', openingBalanceSep2569: 179691.00, pdfOctNew: 96853.90, pdfOctPaid: 38741.56, pdfOctClosing: 237803.34, defaultNote: '' },
  { seq: 15, code: '1102050101.302', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษาประกันสังคม IP - เครือข่าย', openingBalanceSep2569: 76466.46, pdfOctNew: 61087.75, pdfOctPaid: 24435.10, pdfOctClosing: 113119.11, defaultNote: '' },
  { seq: 16, code: '1102050101.303', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษาประกันสังคม OP - นอกเครือข่าย สังกัด สป.สธ.', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 17, code: '1102050101.304', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษาประกันสังคม IP - นอกเครือข่าย สังกัด สป.สธ.', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 18, code: '1102050101.307', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษาประกันสังคม - กองทุนทดแทน', openingBalanceSep2569: 13235.00, pdfOctNew: 26330.00, pdfOctPaid: 12855.00, pdfOctClosing: 26710.00, defaultNote: '' },
  { seq: 19, code: '1102050101.308', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษาประกันสังคม 72 ชั่วโมงแรก', openingBalanceSep2569: 241968.80, pdfOctNew: 97769.75, pdfOctPaid: 33807.75, pdfOctClosing: 305930.80, defaultNote: '' },
  { seq: 20, code: '1102050101.309', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษาประกันสังคม - ค่าใช้จ่ายสูง/อุบัติเหตุ/ฉุกเฉิน OP', openingBalanceSep2569: 62482.50, pdfOctNew: 16500.00, pdfOctPaid: 0, pdfOctClosing: 78982.50, defaultNote: '' },
  { seq: 21, code: '1102050101.310', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษาประกันสังคม - ค่าใช้จ่ายสูง IP', openingBalanceSep2569: 15008.75, pdfOctNew: 0, pdfOctPaid: 15008.75, pdfOctClosing: 0, defaultNote: '' },
  { seq: 22, code: '1102050101.401', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา-เบิกจ่ายตรงกรมบัญชีกลาง OP', openingBalanceSep2569: 1484662.75, pdfOctNew: 663169.35, pdfOctPaid: 652339.85, pdfOctClosing: 1495492.25, defaultNote: '' },
  { seq: 23, code: '1102050101.402', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา - เบิกจ่ายตรงกรมบัญชีกลาง IP', openingBalanceSep2569: 628146.83, pdfOctNew: 149648.75, pdfOctPaid: 219382.50, pdfOctClosing: 558413.08, defaultNote: '' },
  { seq: 24, code: '1102050101.501', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา - คนต่างด้าวและแรงงานต่างด้าว OP', openingBalanceSep2569: 0, pdfOctNew: 357464.00, pdfOctPaid: 0, pdfOctClosing: 357464.00, defaultNote: 'ภายในกรมเดียวกัน' },
  { seq: 25, code: '1102050101.502', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา - คนต่างด้าวและแรงงานต่างด้าว IP', openingBalanceSep2569: 0, pdfOctNew: 301936.00, pdfOctPaid: 0, pdfOctClosing: 301936.00, defaultNote: 'ภายในกรมเดียวกัน' },
  { seq: 26, code: '1102050101.503', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา - คนต่างด้าวและแรงงานต่างด้าว OP นอก CUP', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 27, code: '1102050101.504', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา - คนต่างด้าวและแรงงานต่างด้าว IP นอก CUP', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 28, code: '1102050101.505', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา - คนต่างด้าวและแรงงานต่างด้าว เบิกจากส่วนกลาง OP', openingBalanceSep2569: 138341.82, pdfOctNew: 0, pdfOctPaid: 32705.30, pdfOctClosing: 105636.52, defaultNote: 'ภายในกรมเดียวกัน' },
  { seq: 29, code: '1102050101.506', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา - คนต่างด้าวและแรงงานต่างด้าวเบิกจากส่วนกลาง IP', openingBalanceSep2569: 684583.39, pdfOctNew: 51513.00, pdfOctPaid: 80780.84, pdfOctClosing: 655315.55, defaultNote: 'ภายในกรมเดียวกัน' },
  { seq: 30, code: '1102050101.701', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา - บุคคลที่มีปัญหาสถานะและสิทธิ OP ใน CUP', openingBalanceSep2569: 0, pdfOctNew: 1262206.00, pdfOctPaid: 1262206.00, pdfOctClosing: 0, defaultNote: '' },
  { seq: 31, code: '1102050101.702', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษา - บุคคลที่มีปัญหาสถานะและสิทธิ OP นอก CUP', openingBalanceSep2569: 383641.15, pdfOctNew: 59104.15, pdfOctPaid: 0, pdfOctClosing: 442745.30, defaultNote: '' },
  { seq: 32, code: '1102050101.703', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษาบุคคลที่มีปัญหาสถานะและสิทธิ - เบิกจากส่วนกลาง OP', openingBalanceSep2569: 1401496.97, pdfOctNew: 394120.70, pdfOctPaid: 1577023.97, pdfOctClosing: 218593.70, defaultNote: 'ภายในกรมเดียวกัน' },
  { seq: 33, code: '1102050101.704', groupCode: '1102050101', groupName: GROUP_1_LABEL, name: 'ลูกหนี้ค่ารักษาบุคคลที่มีปัญหาสถานะและสิทธิ - เบิกจากส่วนกลาง IP', openingBalanceSep2569: 1801853.60, pdfOctNew: 1187683.02, pdfOctPaid: 2639709.38, pdfOctClosing: 349827.24, defaultNote: 'ภายในกรมเดียวกัน' },

  // Group 2: 1102050102 (Items 34 - 52)
  { seq: 34, code: '1102050102.102', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่าสิ่งส่งตรวจบุคคลภายนอก', openingBalanceSep2569: 39330.00, pdfOctNew: 20220.00, pdfOctPaid: 18710.00, pdfOctClosing: 40840.00, defaultNote: '' },
  { seq: 35, code: '1102050102.103', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่าตรวจสุขภาพบุคคล ภายนอก', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 36, code: '1102050102.104', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่าวัสดุ/อุปกรณ์/น้ำยา บุคคลภายนอก', openingBalanceSep2569: 600.00, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 600.00, defaultNote: '' },
  { seq: 37, code: '1102050102.105', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่าสินค้า บุคคลภายนอก', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 38, code: '1102050102.106', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - ชำระเงิน OP', openingBalanceSep2569: 917160.00, pdfOctNew: 20614.00, pdfOctPaid: 0, pdfOctClosing: 937774.00, defaultNote: '' },
  { seq: 39, code: '1102050102.107', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - ชำระเงิน IP', openingBalanceSep2569: 1947701.00, pdfOctNew: 75811.00, pdfOctPaid: 0, pdfOctClosing: 2023512.00, defaultNote: '' },
  { seq: 40, code: '1102050102.108', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - เบิกต้นสังกัด OP', openingBalanceSep2569: 60685.00, pdfOctNew: 35519.00, pdfOctPaid: 22035.00, pdfOctClosing: 74169.00, defaultNote: '' },
  { seq: 41, code: '1102050102.109', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - เบิกต้นสังกัด IP', openingBalanceSep2569: 60828.00, pdfOctNew: 85815.00, pdfOctPaid: 89331.00, pdfOctClosing: 57312.00, defaultNote: '' },
  { seq: 42, code: '1102050102.110', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - เบิกจ่ายตรงหน่วยงานอื่น OP', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 43, code: '1102050102.111', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - เบิกจ่ายตรงหน่วยงานอื่น IP', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 44, code: '1102050102.201', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา UC - OP นอกสังกัด สธ.', openingBalanceSep2569: 2129008.47, pdfOctNew: 5820.00, pdfOctPaid: 657.50, pdfOctClosing: 2134170.97, defaultNote: '' },
  { seq: 45, code: '1102050102.301', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษาประกันสังคม OP - นอกเครือข่าย ต่างสังกัด สป.สธ.', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 46, code: '1102050102.302', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษาประกันสังคม IP - นอกเครือข่าย ต่างสังกัด สป.สธ.', openingBalanceSep2569: 0, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 0, defaultNote: '' },
  { seq: 47, code: '1102050102.602', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - พรบ.รถ OP', openingBalanceSep2569: 193862.00, pdfOctNew: 15030.00, pdfOctPaid: 0, pdfOctClosing: 208892.00, defaultNote: '' },
  { seq: 48, code: '1102050102.603', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - พรบ.รถ IP', openingBalanceSep2569: 101067.00, pdfOctNew: 46894.00, pdfOctPaid: 2035.00, pdfOctClosing: 145926.00, defaultNote: '' },
  { seq: 49, code: '1102050102.801', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - เบิกจ่ายตรง อปท. OP', openingBalanceSep2569: 273010.10, pdfOctNew: 85811.30, pdfOctPaid: 85037.05, pdfOctClosing: 273784.35, defaultNote: '' },
  { seq: 50, code: '1102050102.802', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - เบิกจ่ายตรง อปท. IP', openingBalanceSep2569: 98408.30, pdfOctNew: 4111.25, pdfOctPaid: 26529.50, pdfOctClosing: 75990.05, defaultNote: '' },
  { seq: 51, code: '1102050102.803', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - เบิกจ่ายตรง อปท.รูปแบบพิเศษ OP', openingBalanceSep2569: 4373.00, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 4373.00, defaultNote: '' },
  { seq: 52, code: '1102050102.804', groupCode: '1102050102', groupName: GROUP_2_LABEL, name: 'ลูกหนี้ค่ารักษา - เบิกจ่ายตรงอปท.รูปแบบพิเศษ IP', openingBalanceSep2569: 12181.35, pdfOctNew: 0, pdfOctPaid: 0, pdfOctClosing: 12181.35, defaultNote: '' }
];

export const DEFAULT_SIGNOFF_NAMES = {
  reporterName: '(นางสาวสุลัดดา จันทาวุฒิ)',
  reporterTitle: 'เจ้าพนักงานธุรการ',
  verifierName: '(นางสาวมยุรา ปรางจันทร์)',
  verifierTitle: 'เจ้าพนักงานเวชสถิติชำนาญงาน',
  directorName: '(นายแพทย์จิรวัฒน์ วงษ์สวัสดิ์)',
  directorTitle: 'นายแพทย์ชำนาญการ(ด้านเวชกรรม)',
  directorSubtitle: 'รักษาการในตำแหน่งผู้อำนวยการโรงพยาบาลสังขละบุรี'
};

export const PAYMENT_METHODS = [
  'โอนผ่านธนาคาร (KTB)',
  'หักกลบลบหนี้ / E-Claim',
  'เช็ค / ธนาณัติ',
  'เงินสด'
];

export const ATTACHMENT_DOC_TYPES = [
  'หนังสือส่งเบิก / ใบแจ้งหนี้',
  'ใบเสร็จรับเงิน / Statement',
  'ไฟล์เคลม / รายงานผู้ป่วย',
  'เอกสารประกอบอื่นๆ'
];
