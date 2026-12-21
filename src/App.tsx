import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck2,
  Eye,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Sun,
  Users,
  X,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { AuthGate } from './components/AuthGate';
import { DailyReportView } from './components/DailyReportView';
import { DashboardView } from './components/DashboardView';
import { DebtorLedgerView } from './components/DebtorLedgerView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HospitalLogo } from './components/HospitalLogo';
import { MonthlyPdfReportView } from './components/MonthlyPdfReportView';
import { UserManagementView } from './components/UserManagementView';
import { DEFAULT_ROLE_PERMISSIONS, ROLE_META } from './data/officialAccounts';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  ensureUserProfile,
  getMissingOct69Accounts,
  importOfficialOct69Data,
  loadRolePermissions,
  seedSampleHospitalData,
  syncAccountCodesToFirestore,
} from './services/firestoreService';
import {
  DebtorRecord,
  PaymentRecord,
  ReportSignoff,
  RolePermission,
  UserProfile,
  UserRole,
} from './types';

type ActiveTab = 'dashboard' | 'ledger' | 'daily' | 'monthly' | 'users';

const TAB_LABELS: Record<ActiveTab, string> = {
  dashboard: 'แดชบอร์ดภาพรวม',
  ledger: 'ทะเบียนคุมบัญชีลูกหนี้',
  daily: 'รายงานสรุปรายวัน',
  monthly: 'รายงานสรุปรายเดือน (52 สิทธิ)',
  users: 'จัดการผู้ใช้งานและสิทธิ์',
};

function formatAuthErrorMessage(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'ระบบยังไม่ได้เปิดใช้งานการเข้าสู่ระบบด้วย Email/Password ใน Firebase Console (กรุณาเปิดที่ Authentication > Sign-in method > Email/Password)';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
    case 'auth/email-already-in-use':
      return 'อีเมลนี้ถูกใช้งานสมัครสมาชิกแล้ว กรุณาเข้าสู่ระบบหรือกดลืมรหัสผ่าน';
    case 'auth/weak-password':
      return 'รหัสผ่านไม่ปลอดภัยเพียงพอ กรุณาตั้งรหัสผ่านอย่างน้อย 6 ตัวอักษร';
    case 'auth/invalid-email':
      return 'รูปแบบอีเมลไม่ถูกต้อง';
    case 'auth/too-many-requests':
      return 'มีการทำรายการบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง';
    case 'auth/popup-closed-by-user':
      return 'หน้าต่างเข้าสู่ระบบ Google ถูกปิดก่อนดำเนินการเสร็จสิ้น';
    default:
      return err instanceof Error ? err.message : 'ไม่สามารถดำเนินการเข้าสู่ระบบได้';
  }
}

const PENDING_POS_STORAGE_KEY = 'sk_hospital_pending_position';

function HospitalApp() {
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [selectedMonth, setSelectedMonth] = useState<string>('2026-10');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [debtors, setDebtors] = useState<DebtorRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [debtorsLoaded, setDebtorsLoaded] = useState(false);
  const [paymentsLoaded, setPaymentsLoaded] = useState(false);
  const [signoffs, setSignoffs] = useState<Record<string, ReportSignoff>>({});
  const [rolePermissions, setRolePermissions] = useState<Record<UserRole, RolePermission>>(
    DEFAULT_ROLE_PERMISSIONS
  );
  const [hasSeededSystem, setHasSeededSystem] = useState<boolean>(true);
  const [loadingData, setLoadingData] = useState(false);
  const [autoImportError, setAutoImportError] = useState<string | null>(null);
  const [openCreateSignal, setOpenCreateSignal] = useState(0);
  const autoImportOct69Ref = useRef(false);

  // Admin role preview switcher (UI view preview only; Firestore rules still enforce actual role)
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);

  // Eye-Care Mode (Soft Dark Slate) persisted in localStorage
  const [eyeCareMode, setEyeCareMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sk_hospital_eyecare_mode') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (eyeCareMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('sk_hospital_eyecare_mode', String(eyeCareMode));
    } catch {
      // Ignore storage errors
    }
  }, [eyeCareMode]);

  const loadProfileForVerifiedUser = useCallback(
    async (fbUser: {
      uid: string;
      email: string | null;
      displayName: string | null;
      photoURL: string | null;
    }) => {
      let pendingPosition: string | null = null;
      try {
        const raw = sessionStorage.getItem(PENDING_POS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { email?: string; position?: string };
          if (parsed.email && fbUser.email && parsed.email === fbUser.email.toLowerCase()) {
            pendingPosition = parsed.position || null;
            sessionStorage.removeItem(PENDING_POS_STORAGE_KEY);
          }
        }
      } catch {
        // Ignore storage errors
      }

      const profile = await ensureUserProfile({
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
        photoURL: fbUser.photoURL,
        position: pendingPosition,
      });
      setUserProfile(profile);
      setUnverifiedEmail(null);
      setAuthError(null);
    },
    []
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUserProfile(null);
        setUnverifiedEmail(null);
        setPreviewRole(null);
        setAuthReady(true);
        return;
      }

      if (!fbUser.emailVerified) {
        setUserProfile(null);
        setUnverifiedEmail(fbUser.email || 'อีเมลของท่าน');
        setAuthReady(true);
        return;
      }

      try {
        await loadProfileForVerifiedUser(fbUser);
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบโปรไฟล์ผู้ใช้งานได้'
        );
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [loadProfileForVerifiedUser]);

  const userProfileUid = userProfile?.uid || null;
  const userProfileStatus = userProfile?.status || null;

  // Real-time listener on the signed-in user's profile so admin role/status/profile changes apply immediately
  useEffect(() => {
    if (!authReady || !userProfileUid) return;
    const unsubUser = onSnapshot(
      doc(db, 'users', userProfileUid),
      (snap) => {
        if (!snap.exists()) return;
        const fresh = snap.data() as UserProfile;
        setUserProfile((prev) => {
          if (
            prev &&
            prev.uid === fresh.uid &&
            prev.role === fresh.role &&
            prev.status === fresh.status &&
            prev.displayName === fresh.displayName &&
            prev.position === fresh.position &&
            prev.department === fresh.department &&
            prev.photoURL === fresh.photoURL
          ) {
            return prev;
          }
          return fresh;
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${userProfileUid}`);
      }
    );
    return () => unsubUser();
  }, [authReady, userProfileUid]);

  const refreshAuxiliaryData = useCallback(async () => {
    if (!userProfileUid || userProfileStatus !== 'active') return;
    setLoadingData(true);
    try {
      const [perms, signoffSnap, sysSnap] = await Promise.all([
        loadRolePermissions(),
        getDocs(
          query(
            collection(db, 'report_signoffs'),
            where('status', 'in', ['draft', 'verified', 'approved']),
            limit(36)
          )
        ).catch((err) => handleFirestoreError(err, OperationType.LIST, 'report_signoffs')),
        getDoc(doc(db, 'settings', 'system')).catch((err) =>
          handleFirestoreError(err, OperationType.GET, 'settings/system')
        ),
      ]);

      setRolePermissions(perms);

      const signMap: Record<string, ReportSignoff> = {};
      signoffSnap.forEach((docSnap) => {
        const data = docSnap.data() as ReportSignoff;
        signMap[data.fiscalMonth] = data;
      });
      setSignoffs(signMap);
      setHasSeededSystem(Boolean(sysSnap.exists() && sysSnap.data()?.seeded));
    } finally {
      setLoadingData(false);
    }
  }, [userProfileUid, userProfileStatus]);

  useEffect(() => {
    if (!authReady || !userProfileUid || userProfileStatus !== 'active') {
      setDebtorsLoaded(false);
      setPaymentsLoaded(false);
      return;
    }

    const debtorsQuery = query(
      collection(db, 'debtors'),
      where('groupCode', 'in', ['1102050101', '1102050102']),
      limit(300)
    );
    const unsubDebtors = onSnapshot(
      debtorsQuery,
      (snap) => {
        setDebtors(
          snap.docs.map((d) => ({
            ...(d.data() as Omit<DebtorRecord, 'id'>),
            id: d.id,
          }))
        );
        setDebtorsLoaded(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'debtors');
      }
    );

    const paymentsQuery = query(
      collection(db, 'payments'),
      where('amount', '>', 0),
      limit(300)
    );
    const unsubPayments = onSnapshot(
      paymentsQuery,
      (snap) => {
        setPayments(
          snap.docs.map((d) => ({
            ...(d.data() as Omit<PaymentRecord, 'id'>),
            id: d.id,
          }))
        );
        setPaymentsLoaded(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'payments');
      }
    );

    const rolePermsQuery = query(
      collection(db, 'role_permissions'),
      where('roleId', 'in', ['admin', 'director', 'insurance_head', 'finance', 'claim']),
      limit(10)
    );
    const unsubRolePerms = onSnapshot(
      rolePermsQuery,
      (snap) => {
        const next: Record<UserRole, RolePermission> = { ...DEFAULT_ROLE_PERMISSIONS };
        snap.forEach((docSnap) => {
          const data = docSnap.data() as RolePermission;
          if (data.roleId && next[data.roleId]) {
            next[data.roleId] = data;
          }
        });
        setRolePermissions(next);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'role_permissions');
      }
    );

    const signoffsQuery = query(
      collection(db, 'report_signoffs'),
      where('status', 'in', ['draft', 'verified', 'approved']),
      limit(36)
    );
    const unsubSignoffs = onSnapshot(
      signoffsQuery,
      (snap) => {
        const signMap: Record<string, ReportSignoff> = {};
        snap.forEach((docSnap) => {
          const data = docSnap.data() as ReportSignoff;
          signMap[data.fiscalMonth] = data;
        });
        setSignoffs(signMap);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'report_signoffs');
      }
    );

    const unsubSystemSetting = onSnapshot(
      doc(db, 'settings', 'system'),
      (snap) => {
        setHasSeededSystem(Boolean(snap.exists() && snap.data()?.seeded));
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, 'settings/system');
      }
    );

    return () => {
      unsubDebtors();
      unsubPayments();
      unsubRolePerms();
      unsubSignoffs();
      unsubSystemSetting();
    };
  }, [authReady, userProfileUid, userProfileStatus]);

  useEffect(() => {
    if (!authReady || !userProfile || userProfile.status !== 'active') return;
    if (!debtorsLoaded || !paymentsLoaded || autoImportOct69Ref.current) return;

    const userCanManageDebtors =
      userProfile.role === 'admin' ||
      userProfile.role === 'insurance_head' ||
      userProfile.role === 'finance' ||
      userProfile.role === 'claim';
    if (!userCanManageDebtors) return;

    let alreadyDone = false;
    try {
      alreadyDone = localStorage.getItem('sk_oct69_imported_v2') === 'done';
    } catch {
      alreadyDone = false;
    }
    if (alreadyDone) return;

    const missingAccounts = getMissingOct69Accounts(debtors);
    const missingAttCount = debtors.filter(
      (d) => d.id.startsWith('deb_oct69_') && (d.attachmentCount || 0) === 0
    ).length;

    if (missingAccounts.length === 0 && missingAttCount === 0) {
      try {
        localStorage.setItem('sk_oct69_imported_v2', 'done');
      } catch {
        // Ignore storage errors
      }
      return;
    }

    autoImportOct69Ref.current = true;
    (async () => {
      try {
        await importOfficialOct69Data(userProfile, debtors, payments, {
          markSentinel: userProfile.role === 'admin',
        });
        if (userProfile.role === 'admin' || userProfile.role === 'insurance_head') {
          await syncAccountCodesToFirestore({
            user: userProfile,
            debtors,
            payments,
          });
        }
        try {
          localStorage.setItem('sk_oct69_imported_v2', 'done');
        } catch {
          // Ignore storage errors
        }
        setAutoImportError(null);
      } catch (err) {
        console.error('Auto-import Oct 2569 PDF ledger failed:', err);
        setAutoImportError(
          'ไม่สามารถนำเข้าข้อมูลตั้งต้นเดือน ต.ค. 69 ลงฐานข้อมูล Firebase อัตโนมัติได้ กรุณาตรวจสอบสิทธิ์ผู้ใช้งานหรือกดนำเข้าข้อมูลในหน้า "ทะเบียนคุมลูกหนี้"'
        );
      }
    })();
  }, [authReady, userProfile, debtorsLoaded, paymentsLoaded, debtors, payments]);

  const effectiveRole: UserRole = useMemo(() => {
    if (userProfile?.role === 'admin' && previewRole) {
      return previewRole;
    }
    return userProfile?.role || 'claim';
  }, [userProfile, previewRole]);

  const effectivePermissions: RolePermission = useMemo(() => {
    return rolePermissions[effectiveRole] || DEFAULT_ROLE_PERMISSIONS[effectiveRole];
  }, [rolePermissions, effectiveRole]);

  // Fall back safely if permissions for the current tab are revoked live via Firebase
  useEffect(() => {
    if (activeTab === 'users' && !effectivePermissions.canManageUsers) {
      setActiveTab(effectivePermissions.canViewDashboard ? 'dashboard' : 'ledger');
    } else if (activeTab === 'dashboard' && !effectivePermissions.canViewDashboard) {
      setActiveTab('ledger');
    }
  }, [activeTab, effectivePermissions.canManageUsers, effectivePermissions.canViewDashboard]);

  async function handleSignInGoogle() {
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignInEmail(email: string, password: string) {
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRegisterEmail(input: {
    email: string;
    password: string;
    displayName: string;
    position: string;
  }) {
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      if (input.position) {
        try {
          sessionStorage.setItem(
            PENDING_POS_STORAGE_KEY,
            JSON.stringify({
              email: input.email.trim().toLowerCase(),
              position: input.position,
            })
          );
        } catch {
          // Ignore storage errors
        }
      }
      const cred = await createUserWithEmailAndPassword(auth, input.email, input.password);
      await updateProfile(cred.user, { displayName: input.displayName });
      await sendEmailVerification(cred.user);
      setUnverifiedEmail(cred.user.email || input.email);
      setAuthInfo('สมัครสมาชิกสำเร็จ ระบบได้ส่งลิงก์ยืนยันไปยังอีเมลของท่านแล้ว');
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleResetPassword(email: string) {
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      await sendPasswordResetEmail(auth, email);
      setAuthInfo(`ระบบได้ส่งลิงก์ตั้งรหัสผ่านใหม่ไปยัง ${email} แล้ว กรุณาตรวจสอบกล่องจดหมาย`);
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleResendVerification() {
    if (!auth.currentUser) return;
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthInfo('ส่งลิงก์ยืนยันอีเมลซ้ำเรียบร้อยแล้ว กรุณาตรวจสอบกล่องจดหมาย');
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleCheckVerification() {
    if (!auth.currentUser) return;
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      if (!auth.currentUser.emailVerified) {
        setAuthError('ยังไม่พบการยืนยันอีเมล กรุณาคลิกลิงก์ยืนยันในอีเมลของท่านก่อนแล้วกดตรวจสอบอีกครั้ง');
        return;
      }
      await loadProfileForVerifiedUser(auth.currentUser);
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    autoImportOct69Ref.current = false;
    setAutoImportError(null);
    setUserProfile(null);
    setUnverifiedEmail(null);
    setAuthError(null);
    setAuthInfo(null);
    setDebtors([]);
    setPayments([]);
    setDebtorsLoaded(false);
    setPaymentsLoaded(false);
  }

  async function handleSeedSampleData() {
    if (!userProfile) return;
    await seedSampleHospitalData(userProfile);
    await refreshAuxiliaryData();
  }

  if (!authReady || unverifiedEmail || !userProfile || userProfile.status !== 'active') {
    return (
      <AuthGate
        loading={!authReady}
        unverifiedEmail={unverifiedEmail}
        userProfile={userProfile}
        authError={authError}
        authInfo={authInfo}
        authBusy={authBusy}
        onSignInGoogle={handleSignInGoogle}
        onSignInEmail={handleSignInEmail}
        onRegisterEmail={handleRegisterEmail}
        onResetPassword={handleResetPassword}
        onResendVerification={handleResendVerification}
        onCheckVerification={handleCheckVerification}
        onSignOut={handleSignOut}
        onClearMessages={() => {
          setAuthError(null);
          setAuthInfo(null);
        }}
      />
    );
  }

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
    visible: boolean;
  }[] = [
    {
      id: 'dashboard',
      label: 'แดชบอร์ดภาพรวม',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
      visible: effectivePermissions.canViewDashboard,
    },
    {
      id: 'ledger',
      label: 'ทะเบียนคุมลูกหนี้',
      icon: <ReceiptText className="w-4 h-4 shrink-0" />,
      visible: true,
    },
    {
      id: 'daily',
      label: 'รายงานสรุปรายวัน',
      icon: <CalendarCheck2 className="w-4 h-4 shrink-0" />,
      visible: true,
    },
    {
      id: 'monthly',
      label: 'รายงาน 52 สิทธิ (PDF)',
      icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
      visible: true,
    },
    {
      id: 'users',
      label: 'จัดการผู้ใช้และสิทธิ์',
      icon: <Users className="w-4 h-4 shrink-0" />,
      visible: effectivePermissions.canManageUsers,
    },
  ];

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex transition-colors duration-200">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0 sticky top-0 h-screen">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <HospitalLogo className="w-11 h-11" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              รพ.สังขละบุรี
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              ศูนย์จัดเก็บรายได้
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          {userProfile.role === 'admin' && (
            <div>
              <label
                htmlFor="preview-role"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                ทดสอบมุมมองบทบาท (Admin)
              </label>
              <select
                id="preview-role"
                value={previewRole || 'admin'}
                onChange={(e) => {
                  const val = e.target.value as UserRole;
                  setPreviewRole(val === 'admin' ? null : val);
                  if (val !== 'admin' && activeTab === 'users') {
                    setActiveTab('dashboard');
                  }
                }}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
              >
                <option value="admin">Admin (สิทธิ์จริง)</option>
                <option value="director">ผู้อำนวยการโรงพยาบาล</option>
                <option value="insurance_head">หัวหน้างานประกันสุขภาพ</option>
                <option value="finance">เจ้าหน้าที่การเงิน</option>
                <option value="claim">เจ้าหน้าที่เคลม</option>
              </select>
            </div>
          )}

          <div className="pt-1">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {userProfile.displayName}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {ROLE_META[effectiveRole].labelTh}
            </p>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>ออกจากระบบ</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="no-print h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg cursor-pointer"
              aria-label="เปิดเมนู"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 whitespace-nowrap">
                ศูนย์จัดเก็บรายได้ รพ.สังขละบุรี
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {TAB_LABELS[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {loadingData && (
              <span className="text-xs text-slate-400 whitespace-nowrap">กำลังอัปเดต...</span>
            )}
            <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {userProfile.displayName} · {ROLE_META[effectiveRole].shortTh}
            </span>
            <button
              type="button"
              onClick={() => setEyeCareMode((prev) => !prev)}
              aria-pressed={eyeCareMode}
              title={eyeCareMode ? 'สลับเป็นโหมดปกติ (สว่าง)' : 'เปิดโหมดถนอมสายตา (โทนมืด)'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                eyeCareMode
                  ? 'bg-emerald-950/70 border-emerald-800 text-emerald-300 hover:bg-emerald-900/70'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {eyeCareMode ? (
                <Sun className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Eye className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{eyeCareMode ? 'โหมดปกติ' : 'โหมดถนอมสายตา'}</span>
            </button>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="no-print lg:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 space-y-1">
            {navItems
              .filter((item) => item.visible)
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg ${
                    activeTab === item.id
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-600 dark:text-slate-300">{userProfile.displayName}</span>
              <button
                type="button"
                onClick={handleSignOut}
                className="text-xs font-medium text-red-600 dark:text-red-400 px-2 py-1"
              >
                ออกจากระบบ
              </button>
            </div>
          </div>
        )}

        {/* Viewport Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {autoImportError && (
            <div className="mb-4 px-4 py-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 text-sm flex items-start justify-between gap-4">
              <span>{autoImportError}</span>
              <button
                type="button"
                onClick={() => setAutoImportError(null)}
                className="text-xs font-medium underline shrink-0 cursor-pointer"
              >
                ปิด
              </button>
            </div>
          )}
          {activeTab === 'dashboard' && (
            <DashboardView
              debtors={debtors}
              payments={payments}
              selectedMonth={selectedMonth}
              onSelectMonth={setSelectedMonth}
              permissions={effectivePermissions}
              isAdmin={userProfile.role === 'admin'}
              hasSeededSystem={hasSeededSystem}
              onSeedSampleData={handleSeedSampleData}
              onNavigateTab={(t) => setActiveTab(t)}
              onOpenNewDebtor={() => {
                setActiveTab('ledger');
                setOpenCreateSignal((c) => c + 1);
              }}
            />
          )}

          {activeTab === 'ledger' && (
            <DebtorLedgerView
              debtors={debtors}
              payments={payments}
              currentUser={{ ...userProfile, role: effectiveRole }}
              permissions={effectivePermissions}
              selectedMonth={selectedMonth}
              onSelectMonth={setSelectedMonth}
              openCreateSignal={openCreateSignal}
              onRefreshData={refreshAuxiliaryData}
            />
          )}

          {activeTab === 'daily' && (
            <DailyReportView
              debtors={debtors}
              payments={payments}
              permissions={effectivePermissions}
            />
          )}

          {activeTab === 'monthly' && (
            <MonthlyPdfReportView
              debtors={debtors}
              payments={payments}
              signoffs={signoffs}
              selectedMonth={selectedMonth}
              onSelectMonth={setSelectedMonth}
              currentUser={{ ...userProfile, role: effectiveRole }}
              permissions={effectivePermissions}
              onRefreshData={refreshAuxiliaryData}
            />
          )}

          {activeTab === 'users' && effectivePermissions.canManageUsers && (
            <UserManagementView
              currentUser={userProfile}
              rolePermissions={rolePermissions}
              onPermissionsUpdated={refreshAuxiliaryData}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HospitalApp />
    </ErrorBoundary>
  );
}
