import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import { ROLE_META } from '../data/officialAccounts';
import { UserProfile, UserRole } from '../types';
import { HospitalLogo } from './HospitalLogo';

interface AuthGateProps {
  loading: boolean;
  unverifiedEmail: string | null;
  userProfile: UserProfile | null;
  authError: string | null;
  authInfo: string | null;
  authBusy: boolean;
  onSignInGoogle: () => Promise<void>;
  onSignInEmail: (email: string, password: string) => Promise<void>;
  onRegisterEmail: (input: {
    email: string;
    password: string;
    displayName: string;
    position: string;
  }) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  onResendVerification: () => Promise<void>;
  onCheckVerification: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onClearMessages: () => void;
}

const ORDERED_ROLES: UserRole[] = [
  'admin',
  'director',
  'insurance_head',
  'finance',
  'claim',
];

export const AuthGate: React.FC<AuthGateProps> = ({
  loading,
  unverifiedEmail,
  userProfile,
  authError,
  authInfo,
  authBusy,
  onSignInGoogle,
  onSignInEmail,
  onRegisterEmail,
  onResetPassword,
  onResendVerification,
  onCheckVerification,
  onSignOut,
  onClearMessages,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [position, setPosition] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-4">
          <HospitalLogo className="w-16 h-16" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            กำลังตรวจสอบสิทธิ์การเข้าใช้งานระบบ...
          </p>
        </div>
      </div>
    );
  }

  // Email verification pending screen for Email/Password sign-ups
  if (unverifiedEmail) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
          <div className="flex items-center gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
            <HospitalLogo className="w-14 h-14" />
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                ยืนยันอีเมลเพื่อเข้าใช้งานระบบ
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 font-mono-num">
                {unverifiedEmail}
              </p>
            </div>
          </div>

          <div className="py-6 space-y-4">
            <div className="flex items-start gap-3">
              <MailCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed space-y-1.5">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  ระบบได้ส่งลิงก์ยืนยันตัวตนไปยังอีเมลของท่านแล้ว
                </p>
                <p>
                  กรุณาเปิดกล่องจดหมายอีเมล (รวมถึงโฟลเดอร์อีเมลขยะ/Spam) แล้วคลิกลิงก์ยืนยัน
                  จากนั้นกดปุ่ม &quot;ฉันยืนยันอีเมลแล้ว&quot; ด้านล่างเพื่อเข้าสู่ระบบ
                </p>
              </div>
            </div>

            {authError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {authError}
              </div>
            )}
            {authInfo && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
                {authInfo}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={authBusy}
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>กลับหน้าเข้าสู่ระบบ</span>
            </button>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={authBusy}
                onClick={onResendVerification}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>ส่งลิงก์อีกครั้ง</span>
              </button>
              <button
                type="button"
                disabled={authBusy}
                onClick={onCheckVerification}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 dark:bg-emerald-600 rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${authBusy ? 'animate-spin' : ''}`} />
                <span>ฉันยืนยันอีเมลแล้ว</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (userProfile && userProfile.status !== 'active') {
    const isSuspended = userProfile.status === 'suspended';
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
          <div className="flex items-center gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
            <HospitalLogo className="w-14 h-14" />
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                ศูนย์จัดเก็บรายได้ โรงพยาบาลสังขละบุรี
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {userProfile.displayName} · {userProfile.email}
              </p>
            </div>
          </div>

          <div className="py-6">
            <div className="flex items-start gap-3">
              {isSuspended ? (
                <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              ) : (
                <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isSuspended
                    ? 'บัญชีผู้ใช้งานถูกระงับการใช้งานชั่วคราว'
                    : 'บัญชีของท่านอยู่ระหว่างรอผู้ดูแลระบบอนุมัติสิทธิ์'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                  {isSuspended
                    ? 'กรุณาติดต่อผู้ดูแลระบบศูนย์จัดเก็บรายได้ โรงพยาบาลสังขละบุรี เพื่อตรวจสอบสถานะบัญชีของท่าน'
                    : 'ระบบได้บันทึกคำขอเข้าใช้งานของท่านแล้ว กรุณาแจ้งผู้ดูแลระบบ (Admin) เพื่อกำหนดบทบาทและเปิดใช้งานบัญชี'}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  function switchMode(nextMode: 'login' | 'register' | 'reset') {
    setAuthMode(nextMode);
    setLocalError(null);
    onClearMessages();
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    onClearMessages();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('กรุณากรอกอีเมลให้ถูกต้อง');
      return;
    }

    if (authMode === 'reset') {
      await onResetPassword(trimmedEmail);
      return;
    }

    if (password.length < 6) {
      setLocalError('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
      return;
    }

    if (authMode === 'register') {
      if (!displayName.trim()) {
        setLocalError('กรุณากรอกชื่อ-นามสกุลผู้ใช้งาน');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
        return;
      }
      await onRegisterEmail({
        email: trimmedEmail,
        password,
        displayName: displayName.trim(),
        position: position.trim(),
      });
      return;
    }

    await onSignInEmail(trimmedEmail, password);
  }

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-5xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Login / Register Window */}
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-4 mb-5">
              <HospitalLogo className="w-14 h-14 sm:w-16 sm:h-16" />
              <div>
                <p className="text-xs font-medium text-emerald-800 dark:text-emerald-400">
                  งานประกันสุขภาพฯ · ศูนย์จัดเก็บรายได้
                </p>
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-snug">
                  ระบบบริหารจัดการทะเบียนคุมลูกหนี้
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  โรงพยาบาลสังขละบุรี จังหวัดกาญจนบุรี
                </p>
              </div>
            </div>

            {/* Auth Mode Switcher Tabs */}
            <div className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg mb-5">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                  authMode === 'login' || authMode === 'reset'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <LogIn className="w-4 h-4" />
                <span>เข้าสู่ระบบ</span>
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                  authMode === 'register'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                <span>สมัครเข้าใช้งานด้วยเมล</span>
              </button>
            </div>

            {displayedError && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs sm:text-sm text-red-700 dark:text-red-300">
                {displayedError}
              </div>
            )}

            {authInfo && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authInfo}</span>
              </div>
            )}

            {/* Email Login / Register / Password Reset Form */}
            <form onSubmit={handleFormSubmit} className="space-y-3.5">
              {authMode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      ชื่อ-นามสกุล *
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="เช่น นางสาวสุลัดดา จันทาวุฒิ"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      ตำแหน่งงาน
                    </label>
                    <input
                      type="text"
                      value={position}
                      onChange={(e) => setPosition(e.target.value)}
                      placeholder="เช่น เจ้าหน้าที่การเงิน / เคลม"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  อีเมลผู้ใช้งาน *
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@hospital.go.th หรือ gmail.com"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              {authMode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      รหัสผ่าน *
                    </label>
                    {authMode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        ลืมรหัสผ่าน?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="อย่างน้อย 6 ตัวอักษร"
                      className="w-full pl-3 pr-10 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {authMode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ยืนยันรหัสผ่านอีกครั้ง *
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="กรอกรหัสผ่านให้ตรงกัน"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              )}

              <div className="pt-1 flex flex-col gap-2.5">
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 dark:bg-emerald-600 rounded-lg hover:bg-emerald-800 dark:hover:bg-emerald-500 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {authMode === 'login' && (
                    <>
                      <LogIn className="w-4 h-4" />
                      <span>{authBusy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วยอีเมล'}</span>
                    </>
                  )}
                  {authMode === 'register' && (
                    <>
                      <UserPlus className="w-4 h-4" />
                      <span>{authBusy ? 'กำลังสมัครสมาชิก...' : 'สมัครเข้าใช้งานด้วยอีเมล'}</span>
                    </>
                  )}
                  {authMode === 'reset' && (
                    <>
                      <KeyRound className="w-4 h-4" />
                      <span>{authBusy ? 'กำลังส่งอีเมล...' : 'ส่งลิงก์ตั้งรหัสผ่านใหม่'}</span>
                    </>
                  )}
                </button>

                {authMode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer py-1"
                  >
                    กลับไปหน้าเข้าสู่ระบบ
                  </button>
                )}
              </div>
            </form>

            {authMode !== 'reset' && (
              <>
                <div className="relative my-5">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="px-3 bg-white dark:bg-slate-900 text-slate-400">
                      หรือเข้าใช้งานผ่านบัญชี Google
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={onSignInGoogle}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Mail className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <span>เข้าสู่ระบบด้วยบัญชี Google</span>
                </button>
              </>
            )}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 mt-5">
            {authMode === 'register'
              ? 'หลังสมัครระบบจะส่งลิงก์ยืนยันตัวตนไปทางอีเมล และรอ Admin อนุมัติสิทธิ์ (เว้นแต่ได้รับเชิญล่วงหน้า)'
              : 'เข้าใช้งานเฉพาะเจ้าหน้าที่ศูนย์จัดเก็บรายได้และผู้บริหารที่ได้รับสิทธิ์เท่านั้น'}
          </p>
        </div>

        {/* Right: 5 Roles Overview */}
        <div className="lg:col-span-5 bg-slate-50/70 dark:bg-slate-950/60 p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
              โครงสร้างบทบาทผู้ใช้งานระบบ (5 บทบาท)
            </h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {ORDERED_ROLES.map((r) => (
                <div key={r} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {ROLE_META[r].labelTh}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {ROLE_META[r].descriptionTh}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            ระบบรองรับบัญชีลูกหนี้มาตรฐาน 52 ประเภทสิทธิ บันทึกรับชำระรายวัน และแนบหลักฐานเอกสารส่งเบิกครบวงจร
          </div>
        </div>
      </div>
    </div>
  );
};
