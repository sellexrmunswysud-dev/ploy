import React, { useEffect, useState } from 'react';
import { Check, Pencil, ShieldCheck, Trash2, UserPlus, X } from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { ROLE_META } from '../data/officialAccounts';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  createOrUpdateUserInvite,
  deleteUserInvite,
  saveRolePermission,
  updateUserAccess,
} from '../services/firestoreService';
import {
  RolePermission,
  UserInvite,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types';

interface UserManagementViewProps {
  currentUser: UserProfile;
  rolePermissions: Record<UserRole, RolePermission>;
  onPermissionsUpdated: () => Promise<void>;
}

const ROLE_ORDER: UserRole[] = [
  'admin',
  'director',
  'insurance_head',
  'finance',
  'claim',
];

const PERMISSION_KEYS: { key: keyof RolePermission; label: string }[] = [
  { key: 'canViewDashboard', label: 'ดูแดชบอร์ดและสถิติรายวัน' },
  { key: 'canCreateDebtor', label: 'เพิ่มบัญชีลูกหนี้ใหม่' },
  { key: 'canEditDebtor', label: 'แก้ไขข้อมูลบัญชีลูกหนี้' },
  { key: 'canDeleteDebtor', label: 'ลบบัญชีลูกหนี้' },
  { key: 'canRecordPayment', label: 'บันทึกการรับชำระเงิน' },
  { key: 'canManageAttachments', label: 'อัปโหลด/ลบไฟล์แนบ' },
  { key: 'canVerifyReport', label: 'ลงนามตรวจสอบรายงานประจำเดือน' },
  { key: 'canApproveReport', label: 'ลงนามรับรองรายงาน (ผอ.)' },
  { key: 'canExportReport', label: 'พิมพ์ PDF / ส่งออก CSV' },
  { key: 'canManageUsers', label: 'จัดการผู้ใช้งานและสิทธิ์ระบบ' },
];

export const UserManagementView: React.FC<UserManagementViewProps> = ({
  currentUser,
  rolePermissions,
  onPermissionsUpdated,
}) => {
  const [subTab, setSubTab] = useState<'users' | 'permissions'>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<UserInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Invite Modal
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invPosition, setInvPosition] = useState('');
  const [invDept, setInvDept] = useState('ศูนย์จัดเก็บรายได้ โรงพยาบาลสังขละบุรี');
  const [invRole, setInvRole] = useState<UserRole>('claim');
  const [savingInvite, setSavingInvite] = useState(false);

  // Edit User Modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editPosition, setEditPosition] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('claim');
  const [editStatus, setEditStatus] = useState<UserStatus>('active');
  const [savingUser, setSavingUser] = useState(false);

  // Matrix state
  const [draftMatrix, setDraftMatrix] = useState<Record<UserRole, RolePermission>>(rolePermissions);
  const [savingRole, setSavingRole] = useState<UserRole | null>(null);

  useEffect(() => {
    setDraftMatrix(rolePermissions);
  }, [rolePermissions]);

  useEffect(() => {
    if (currentUser.role !== 'admin') {
      setLoading(false);
      return;
    }

    setLoading(true);
    let usersLoaded = false;
    let invitesLoaded = false;
    const markLoaded = () => {
      if (usersLoaded && invitesLoaded) setLoading(false);
    };

    const usersQuery = query(
      collection(db, 'users'),
      where('role', 'in', ['admin', 'director', 'insurance_head', 'finance', 'claim']),
      limit(100)
    );
    const unsubUsers = onSnapshot(
      usersQuery,
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as UserProfile));
        usersLoaded = true;
        markLoaded();
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'users');
      }
    );

    const invitesQuery = query(
      collection(db, 'user_invites'),
      where('role', 'in', ['admin', 'director', 'insurance_head', 'finance', 'claim']),
      limit(100)
    );
    const unsubInvites = onSnapshot(
      invitesQuery,
      (snap) => {
        setInvites(
          snap.docs.map((d) => ({
            ...(d.data() as Omit<UserInvite, 'id'>),
            id: d.id,
          }))
        );
        invitesLoaded = true;
        markLoaded();
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'user_invites');
      }
    );

    return () => {
      unsubUsers();
      unsubInvites();
    };
  }, [currentUser.role]);

  async function handleSaveInvite(e: React.FormEvent) {
    e.preventDefault();
    setSavingInvite(true);
    setFeedback(null);
    try {
      await createOrUpdateUserInvite(
        {
          email: invEmail,
          displayName: invName,
          position: invPosition,
          department: invDept,
          role: invRole,
        },
        currentUser.uid
      );
      setShowInviteModal(false);
      setInvEmail('');
      setInvName('');
      setInvPosition('');
      setFeedback({
        type: 'ok',
        msg: 'เพิ่มสิทธิ์เจ้าหน้าที่ล่วงหน้าเรียบร้อยแล้ว เจ้าหน้าที่สามารถเข้าสู่ระบบด้วยอีเมลดังกล่าวได้ทันที',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถบันทึกคำเชิญได้',
      });
    } finally {
      setSavingInvite(false);
    }
  }

  function openEditUser(u: UserProfile) {
    setEditingUser(u);
    setEditName(u.displayName);
    setEditPosition(u.position);
    setEditDept(u.department);
    setEditRole(u.role);
    setEditStatus(u.status);
  }

  async function handleSaveUserEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUser(true);
    setFeedback(null);
    try {
      await updateUserAccess(editingUser.uid, {
        displayName: editName,
        position: editPosition,
        department: editDept,
        role: editRole,
        status: editStatus,
      });
      setEditingUser(null);
      setFeedback({
        type: 'ok',
        msg: `อัปเดตสิทธิ์ของ ${editName} และซิงก์อัตโนมัติลงฐานข้อมูลเรียบร้อยแล้ว`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถอัปเดตผู้ใช้งานได้',
      });
    } finally {
      setSavingUser(false);
    }
  }

  async function handleDeleteInvite(id: string) {
    try {
      await deleteUserInvite(id);
      setFeedback({
        type: 'ok',
        msg: 'ยกเลิกคำเชิญและซิงก์ลงฐานข้อมูลเรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถลบคำเชิญได้',
      });
    }
  }

  async function togglePermissionFlag(role: UserRole, key: keyof RolePermission) {
    if (currentUser.role !== 'admin') return;
    const prevPerm = draftMatrix[role];
    if (!prevPerm) return;

    const nextPerm: RolePermission = {
      ...prevPerm,
      [key]: !prevPerm[key],
    };

    // Optimistic update + automatic immediate persistence to Firebase Firestore
    setDraftMatrix((prev) => ({
      ...prev,
      [role]: nextPerm,
    }));
    setSavingRole(role);
    setFeedback(null);

    try {
      await saveRolePermission(role, nextPerm, currentUser.uid);
      setFeedback({
        type: 'ok',
        msg: `อัปเดตสิทธิ์ของบทบาท "${ROLE_META[role].labelTh}" อัตโนมัติใน Firebase เรียบร้อยแล้ว`,
      });
    } catch (err) {
      setDraftMatrix((prev) => ({
        ...prev,
        [role]: prevPerm,
      }));
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถบันทึกสิทธิ์อัตโนมัติได้',
      });
    } finally {
      setSavingRole(null);
    }
  }

  async function handleSaveRolePermissions(role: UserRole) {
    setSavingRole(role);
    setFeedback(null);
    try {
      await saveRolePermission(role, draftMatrix[role], currentUser.uid);
      await onPermissionsUpdated();
      setFeedback({
        type: 'ok',
        msg: `ซิงก์ตารางสิทธิ์ของบทบาท "${ROLE_META[role].labelTh}" ลงฐานข้อมูลเรียบร้อยแล้ว`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'ไม่สามารถบันทึกสิทธิ์ได้',
      });
    } finally {
      setSavingRole(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            จัดการผู้ใช้งานระบบและกำหนดสิทธิ์ตามบทบาท
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            กำหนดสิทธิ์การเข้าถึงข้อมูลสำหรับ Admin, ผู้อำนวยการโรงพยาบาล, หัวหน้างานประกันสุขภาพ, เจ้าหน้าที่การเงิน และเจ้าหน้าที่เคลม
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('users')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                subTab === 'users'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              ผู้ใช้งานและคำเชิญ
            </button>
            <button
              type="button"
              onClick={() => setSubTab('permissions')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                subTab === 'permissions'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              ตารางสิทธิ์ 5 บทบาท
            </button>
          </div>

          {subTab === 'users' && currentUser.role === 'admin' && (
            <button
              type="button"
              onClick={() => setShowInviteModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 dark:bg-emerald-600 rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              <span>เพิ่มผู้ใช้งาน / เชิญเจ้าหน้าที่</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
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

      {subTab === 'users' ? (
        <div className="space-y-6">
          {/* Active & Pending Registered Users */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                บัญชีผู้ใช้งานในระบบ ({users.length} บัญชี)
              </h2>
            </div>
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                กำลังโหลดข้อมูล...
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="text-left font-semibold px-4 py-3">ชื่อ-สกุล / อีเมล</th>
                      <th className="text-left font-semibold px-4 py-3">ตำแหน่ง / หน่วยงาน</th>
                      <th className="text-left font-semibold px-4 py-3">บทบาท</th>
                      <th className="text-left font-semibold px-4 py-3">สถานะ</th>
                      <th className="text-right font-semibold px-4 py-3">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {users.map((u) => (
                      <tr key={u.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {u.displayName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                            {u.email}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-800 dark:text-slate-200">{u.position || '-'}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {u.department || '-'}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                          {ROLE_META[u.role]?.labelTh || u.role}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-xs font-semibold ${
                              u.status === 'active'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : u.status === 'pending'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {u.status === 'active'
                              ? 'ใช้งานปกติ'
                              : u.status === 'pending'
                                ? 'รออนุมัติสิทธิ์'
                                : 'ระงับการใช้งาน'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEditUser(u)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>แก้ไขสิทธิ์</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pre-approved Staff Invites */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                รายชื่อเจ้าหน้าที่ที่กำหนดสิทธิ์ล่วงหน้า ({invites.length} รายการ)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                เมื่อเจ้าหน้าที่เข้าสู่ระบบด้วย Google Email ที่กำหนดไว้ ระบบจะเปิดใช้งานบทบาทให้อัตโนมัติ
              </p>
            </div>
            {invites.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                ยังไม่มีรายชื่อเชิญล่วงหน้า กดปุ่ม &quot;เพิ่มผู้ใช้งาน / เชิญเจ้าหน้าที่&quot; ด้านบนเพื่อกำหนดสิทธิ์
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="text-left font-semibold px-4 py-3">ชื่อ-สกุล / อีเมล</th>
                      <th className="text-left font-semibold px-4 py-3">ตำแหน่ง</th>
                      <th className="text-left font-semibold px-4 py-3">บทบาทที่กำหนด</th>
                      <th className="text-right font-semibold px-4 py-3">ลบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {invites.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {inv.displayName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                            {inv.email}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          {inv.position || '-'}
                        </td>
                        <td className="px-4 py-3 font-medium text-emerald-800 dark:text-emerald-400">
                          {ROLE_META[inv.role]?.labelTh || inv.role}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteInvite(inv.id)}
                            className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md cursor-pointer"
                            title="ยกเลิกคำเชิญ"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Role Permission Matrix */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              ตารางกำหนดสิทธิ์การใช้งานตามบทบาท (Role Permission Matrix)
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3 min-w-[220px]">
                    ความสามารถ / สิทธิ์การใช้งาน
                  </th>
                  {ROLE_ORDER.map((r) => (
                    <th key={r} className="text-center font-semibold px-3 py-3 min-w-[125px]">
                      {ROLE_META[r].shortTh}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {PERMISSION_KEYS.map((item) => (
                  <tr key={item.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                      {item.label}
                    </td>
                    {ROLE_ORDER.map((role) => {
                      const checked = Boolean(draftMatrix[role]?.[item.key]);
                      const lockedAdmin = role === 'admin' && item.key === 'canManageUsers';
                      return (
                        <td key={role} className="px-3 py-3 text-center">
                          <button
                            type="button"
                            disabled={lockedAdmin || currentUser.role !== 'admin'}
                            onClick={() => togglePermissionFlag(role, item.key)}
                            className={`w-7 h-7 inline-flex items-center justify-center rounded-md border transition-colors ${
                              checked
                                ? 'bg-emerald-700 dark:bg-emerald-600 border-emerald-700 dark:border-emerald-600 text-white'
                                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-transparent hover:border-slate-400 dark:hover:border-slate-500'
                            } ${lockedAdmin ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                            aria-label={`${ROLE_META[role].shortTh} - ${item.label}`}
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              {currentUser.role === 'admin' && (
                <tfoot className="bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800">
                  <tr>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                      ระบบบันทึกและอัปเดตลงฐานข้อมูล Firebase อัตโนมัติทันทีเมื่อคลิกเปลี่ยนสิทธิ์
                    </td>
                    {ROLE_ORDER.map((role) => (
                      <td key={role} className="px-3 py-3 text-center">
                        <button
                          type="button"
                          disabled={savingRole === role}
                          onClick={() => handleSaveRolePermissions(role)}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 dark:bg-emerald-600 rounded-md hover:bg-emerald-800 dark:hover:bg-emerald-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          {savingRole === role ? 'กำลังบันทึก...' : 'ซิงก์สิทธิ์'}
                        </button>
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* Invite Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                เพิ่มผู้ใช้งาน / กำหนดสิทธิ์เจ้าหน้าที่ล่วงหน้า
              </h2>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveInvite} className="mt-4 space-y-3.5 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  อีเมล Google ของเจ้าหน้าที่ *
                </label>
                <input
                  type="email"
                  required
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  placeholder="staff@gmail.com"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ชื่อ-นามสกุล *
                </label>
                <input
                  type="text"
                  required
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  placeholder="เช่น นางสาวสุลัดดา จันทาวุฒิ"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ตำแหน่ง
                  </label>
                  <input
                    type="text"
                    value={invPosition}
                    onChange={(e) => setInvPosition(e.target.value)}
                    placeholder="เช่น เจ้าพนักงานการเงิน"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    บทบาทในระบบ *
                  </label>
                  <select
                    value={invRole}
                    onChange={(e) => setInvRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  >
                    {ROLE_ORDER.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_META[r].labelTh}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  หน่วยงาน / ฝ่าย
                </label>
                <input
                  type="text"
                  value={invDept}
                  onChange={(e) => setInvDept(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                />
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="px-4 py-2 text-sm bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingInvite}
                  className="px-4 py-2 text-sm bg-emerald-700 dark:bg-emerald-600 text-white rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 cursor-pointer"
                >
                  {savingInvite ? 'กำลังบันทึก...' : 'บันทึกคำเชิญ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  แก้ไขสิทธิ์ผู้ใช้งาน
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {editingUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveUserEdit} className="mt-4 space-y-3.5 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ชื่อ-นามสกุล
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ตำแหน่ง
                  </label>
                  <input
                    type="text"
                    value={editPosition}
                    onChange={(e) => setEditPosition(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    หน่วยงาน
                  </label>
                  <input
                    type="text"
                    value={editDept}
                    onChange={(e) => setEditDept(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    บทบาทในระบบ
                  </label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  >
                    {ROLE_ORDER.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_META[r].labelTh}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    สถานะบัญชี
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as UserStatus)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg text-sm"
                  >
                    <option value="active">ใช้งานปกติ (Active)</option>
                    <option value="pending">รออนุมัติ (Pending)</option>
                    <option value="suspended">ระงับใช้งาน (Suspended)</option>
                  </select>
                </div>
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-sm bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-4 py-2 text-sm bg-emerald-700 dark:bg-emerald-600 text-white rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 cursor-pointer"
                >
                  {savingUser ? 'กำลังบันทึก...' : 'บันทึกการเปลี่ยนแปลง'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
