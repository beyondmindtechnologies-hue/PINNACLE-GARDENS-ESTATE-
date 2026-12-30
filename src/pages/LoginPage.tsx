import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Shield,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { BrandLogo } from '../components/Brand.tsx';
import { Button, FieldLabel, Modal, TextAreaInput, TextInput } from '../components/ui.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';

const BACKDROP_IMAGE_JPG = '/src/assets/images/prop_detached_duplex_1798451445249.jpg';
const BACKDROP_IMAGE_WEBP = '/src/assets/images/prop_detached_duplex_1798451445249.webp';
const LOCK_DURATION_SEC = 30;
const LOCK_MESSAGE = 'Too many failed attempts. Please wait 30 seconds before trying again.';

type LoginMode = 'ceo' | 'staff';

function LockoutTimerCard({ remainingSec }: { remainingSec: number }) {
  const clamped = Math.max(0, Math.min(LOCK_DURATION_SEC, remainingSec));
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const progress = clamped / LOCK_DURATION_SEC;
  const strokeDashoffset = circumference * (1 - progress);
  const formatted = `00:${String(clamped).padStart(2, '0')}`;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="mt-4 rounded-2xl bg-[#FEF3F2] border border-[#FECDCA] p-4 flex items-center gap-4 pge-fade-up"
    >
      <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke="#FEE4E2"
            strokeWidth="5"
          />
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke="#D92D20"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-[stroke-dashoffset] duration-700 ease-linear"
          />
        </svg>
        <span className="absolute font-mono text-xs font-extrabold text-[#B42318] tabular-nums">
          {formatted}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-sm font-bold text-[#B42318]">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>Access Temporarily Locked</span>
        </div>
        <p className="mt-1 text-xs text-[#912018] leading-relaxed">
          {LOCK_MESSAGE}
        </p>
      </div>
    </div>
  );
}

export function LoginPage() {
  const {
    user,
    needsInitialCeoSetup,
    envPasscodeConfigured,
    login,
    staffLogin,
    bootstrapCeo,
    changePassword,
  } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<LoginMode>('ceo');
  const [email, setEmail] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [lockoutSec, setLockoutSec] = useState(0);

  // Mandatory password change flow for newly invited staff
  const [currPw, setCurrPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Internal Forgot Password request modal
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotNote, setForgotNote] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotResult, setForgotResult] = useState('');

  const isLocked = lockoutSec > 0;

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const timer = window.setTimeout(() => {
      setLockoutSec((prev) => {
        if (prev <= 1) {
          setError('');
          setRemainingAttempts(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [lockoutSec]);

  const handleLoginError = (err: unknown) => {
    if (err instanceof ApiError) {
      if (err.status === 429 || err.locked) {
        const retrySec = Math.max(1, Math.min(60, err.retryAfterSec || LOCK_DURATION_SEC));
        setLockoutSec(retrySec);
        setRemainingAttempts(0);
        setError('');
        return;
      }
      if (typeof err.remainingAttempts === 'number') {
        setRemainingAttempts(err.remainingAttempts);
      }
      setError(err.message);
      return;
    }
    setError(err instanceof Error ? err.message : 'Unable to sign in.');
  };

  const handleModeSwitch = (nextMode: LoginMode) => {
    setMode(nextMode);
    setError('');
    setRemainingAttempts(null);
    setPassword('');
    setShowPassword(false);
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotBusy(true);
    setForgotResult('');
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/forgot-password-request', {
        method: 'POST',
        body: JSON.stringify({ identifier: forgotIdentifier, note: forgotNote }),
      });
      setForgotResult(res.message);
      notify('Reset request logged for CEO review.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to submit reset request.', 'error');
    } finally {
      setForgotBusy(false);
    }
  };

  const handleCeoLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;
    setError('');
    setBusy(true);
    try {
      const signedIn = await login(email, password);
      setRemainingAttempts(null);
      setLockoutSec(0);
      notify(`Welcome back, ${signedIn.fullName}.`, 'success');
      if (signedIn.mustChangePassword) return;
      navigate(signedIn.role === 'ceo' ? '/admin/dashboard' : '/staff/dashboard');
    } catch (err) {
      handleLoginError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;
    setError('');
    setBusy(true);
    try {
      const signedIn = await staffLogin(staffCode, password);
      setRemainingAttempts(null);
      setLockoutSec(0);
      notify(`Welcome back, ${signedIn.fullName}.`, 'success');
      if (signedIn.mustChangePassword) return;
      navigate(signedIn.role === 'ceo' ? '/admin/dashboard' : '/staff/dashboard');
    } catch (err) {
      handleLoginError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Please choose a password of at least 8 characters.');
      return;
    }
    if (password !== confirmPw) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const ceo = await bootstrapCeo({ fullName, email, phone, password });
      notify(`CEO account created for ${ceo.fullName}.`, 'success');
      navigate('/admin/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const updated = await changePassword(currPw, newPw);
      notify('Password updated successfully.', 'success');
      navigate(updated.role === 'ceo' ? '/admin/dashboard' : '/staff/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password change failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col justify-between overflow-hidden bg-[#0B1530]">
      {/* Architectural backdrop (optimized WebP with JPG fallback) */}
      <picture className="absolute inset-0 block w-full h-full opacity-40" aria-hidden="true">
        <source srcSet={BACKDROP_IMAGE_WEBP} type="image/webp" />
        <img
          src={BACKDROP_IMAGE_JPG}
          alt="Pinnacle Gardens Estate residence"
          loading="eager"
          decoding="sync"
          fetchPriority="high"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </picture>
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-br from-[#0B1530]/92 via-[#0B1530]/76 to-[#152447]/80"
      />

      {/* Minimal top bar */}
      <header className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 pt-6 flex items-center justify-between gap-4">
        <Link to="/" className="inline-flex items-center gap-2 text-xs font-semibold text-white/85 hover:text-white transition-colors">
          <ArrowLeft className="w-4 h-4 text-[#93C5FD]" />
          Back to Home
        </Link>
        <Link
          to="/properties"
          className="text-xs font-semibold text-[#93C5FD] hover:text-white transition-colors whitespace-nowrap"
        >
          Browse Properties
        </Link>
      </header>

      {/* Centered glassmorphism auth card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 py-10">
        <div className="w-full max-w-md pge-glass-strong rounded-3xl p-6 sm:p-8 pge-fade-up">
          <div className="flex flex-col items-center text-center mb-6">
            <BrandLogo />
            {user?.mustChangePassword ? (
              <>
                <h1 className="mt-5 pge-type-page text-[#0B1530]">Set New Password</h1>
                <p className="mt-1.5 text-sm text-[#667085]">
                  Choose a permanent password to replace your temporary credentials.
                </p>
              </>
            ) : needsInitialCeoSetup ? (
              <>
                <h1 className="mt-5 pge-type-page text-[#0B1530]">Claim CEO Account</h1>
                <p className="mt-1.5 text-sm text-[#667085]">
                  Create the primary administrator account once. Public sign-up locks permanently afterwards.
                </p>
              </>
            ) : (
              <>
                <h1 className="mt-5 pge-type-page text-[#0B1530]">
                  {mode === 'ceo' ? 'Admin Login' : 'Staff Portal Login'}
                </h1>
                <p className="mt-1 text-sm text-[#667085]">
                  {mode === 'ceo'
                    ? 'CEO & Management access via registered email.'
                    : 'Sign in with your assigned Staff Code.'}
                </p>
              </>
            )}
          </div>

          {user?.mustChangePassword ? (
            <>
              <div className="mx-auto w-11 h-11 rounded-xl bg-[#FFFAEB] border border-[#FEDF89] text-[#B54708] flex items-center justify-center mb-4">
                <KeyRound className="w-5 h-5" />
              </div>
              {error && (
                <div className="mb-4 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] px-3.5 py-2.5 text-xs font-medium text-[#B42318]">
                  {error}
                </div>
              )}
              <form onSubmit={handlePasswordChange} className="space-y-4">
                <div>
                  <FieldLabel required>Temporary Password</FieldLabel>
                  <TextInput
                    type="password"
                    required
                    value={currPw}
                    onChange={(e) => setCurrPw(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel required>New Password (min 8 characters)</FieldLabel>
                  <TextInput
                    type="password"
                    required
                    minLength={8}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={busy} className="w-full" size="lg">
                  {busy ? 'Updating...' : 'Update Password & Continue'}
                </Button>
              </form>
            </>
          ) : needsInitialCeoSetup ? (
            <>
              {error && (
                <div className="mb-4 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] px-3.5 py-2.5 text-xs font-medium text-[#B42318]">
                  {error}
                </div>
              )}
              <form onSubmit={handleBootstrap} className="space-y-4">
                <div>
                  <FieldLabel required>Full Name</FieldLabel>
                  <TextInput
                    placeholder="e.g. Adeoye Balogun"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel required>CEO Email Address</FieldLabel>
                  <TextInput
                    type="email"
                    placeholder="you@gmail.com"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel>Phone Number</FieldLabel>
                  <TextInput
                    placeholder="+234 800 000 0000"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel required>Password (min 8 characters)</FieldLabel>
                  <TextInput
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel required>Confirm Password</FieldLabel>
                  <TextInput
                    type="password"
                    required
                    minLength={8}
                    value={confirmPw}
                    onChange={(e) => setConfirmPw(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={busy} className="w-full" size="lg">
                  {busy ? 'Creating CEO Account...' : 'Create CEO Account & Enter'}
                </Button>
              </form>
            </>
          ) : (
            <>
              {/* Role Toggle */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#EEF2FA] p-1 border border-[rgba(47,107,255,0.12)]">
                <button
                  type="button"
                  onClick={() => handleModeSwitch('ceo')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    mode === 'ceo'
                      ? 'bg-[#0B1530] text-white shadow-xs'
                      : 'text-[#475467] hover:text-[#0B1530]'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  CEO / Management
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('staff')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    mode === 'staff'
                      ? 'bg-[#2F6BFF] text-white shadow-xs'
                      : 'text-[#475467] hover:text-[#0B1530]'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Staff Login
                </button>
              </div>

              {mode === 'ceo' && envPasscodeConfigured && (
                <div className="mt-4 rounded-xl bg-[#EBF1FF] border border-[#C7D7FE] px-3.5 py-2.5 text-xs text-[#1E56E0] flex items-center gap-2">
                  <BadgeCheck className="w-4 h-4 shrink-0" />
                  <span>Protected executive access is enabled on this server.</span>
                </div>
              )}

              {isLocked ? (
                <LockoutTimerCard remainingSec={lockoutSec} />
              ) : (
                error && (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] px-3.5 py-2.5 text-xs font-medium text-[#B42318] flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p>{error}</p>
                      {remainingAttempts !== null && remainingAttempts > 0 && remainingAttempts <= 2 && (
                        <p className="mt-1 text-[11px] font-semibold text-[#912018]">
                          {remainingAttempts} attempt{remainingAttempts === 1 ? '' : 's'} remaining before a 30-second lockout.
                        </p>
                      )}
                    </div>
                  </div>
                )
              )}

              {mode === 'ceo' ? (
                <form onSubmit={handleCeoLogin} className="mt-5 space-y-4">
                  <div>
                    <FieldLabel required>CEO / Management Email</FieldLabel>
                    <TextInput
                      type="email"
                      required
                      disabled={isLocked || busy}
                      autoComplete="email"
                      placeholder="ceo@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-sm font-medium text-[#344054]">
                        Password <span className="text-red-600">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotIdentifier(email);
                          setForgotNote('');
                          setForgotResult('');
                          setForgotOpen(true);
                        }}
                        className="text-[13px] font-medium text-[#2F6BFF] hover:underline cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <TextInput
                        type={showPassword ? 'text' : 'password'}
                        required
                        disabled={isLocked || busy}
                        autoComplete="current-password"
                        placeholder="Enter your password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#667085] hover:text-[#0B1530] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <Button type="submit" disabled={busy || isLocked} className="w-full" size="lg">
                    <Lock className="w-4 h-4" />
                    {isLocked
                      ? `Locked (${String(lockoutSec).padStart(2, '0')}s)`
                      : busy
                        ? 'Signing in...'
                        : 'Sign In to CEO Portal'}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleStaffLogin} className="mt-5 space-y-4">
                  <div>
                    <FieldLabel required>Staff Code</FieldLabel>
                    <TextInput
                      type="text"
                      required
                      disabled={isLocked || busy}
                      autoComplete="username"
                      placeholder="e.g. PGE-STAFF-0001"
                      value={staffCode}
                      onChange={(e) => setStaffCode(e.target.value.toUpperCase())}
                      className="font-mono uppercase"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-sm font-medium text-[#344054]">
                        Password <span className="text-red-600">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotIdentifier(staffCode);
                          setForgotNote('');
                          setForgotResult('');
                          setForgotOpen(true);
                        }}
                        className="text-[13px] font-medium text-[#2F6BFF] hover:underline cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <TextInput
                        type={showPassword ? 'text' : 'password'}
                        required
                        disabled={isLocked || busy}
                        autoComplete="current-password"
                        placeholder="Enter your password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#667085] hover:text-[#0B1530] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <Button type="submit" disabled={busy || isLocked} className="w-full" size="lg">
                    <Lock className="w-4 h-4" />
                    {isLocked
                      ? `Locked (${String(lockoutSec).padStart(2, '0')}s)`
                      : busy
                        ? 'Signing in...'
                        : 'Sign In to Staff Portal'}
                  </Button>
                </form>
              )}

              <p className="mt-5 pge-type-meta text-[#667085] text-center">
                Administrative access only. After 5 consecutive failed attempts, login locks temporarily for 30 seconds.
              </p>
            </>
          )}
        </div>
      </main>

      <footer className="relative z-10 pb-5 text-center pge-type-meta text-white/65">
        © {new Date().getFullYear()} Pinnacle Gardens Estate · Ikeja, Lagos
      </footer>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Request Password Reset"
        subtitle="Logs an internal request directly to the CEO administrator"
        maxWidth="max-w-md"
      >
        {forgotResult ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#EBF1FF] border border-[#C7D7FE] p-4 text-sm text-[#0B1530] leading-relaxed">
              {forgotResult}
            </div>
            <p className="text-xs text-[#667085]">
              Your administrator will provide a temporary password directly and require you to update it on next login.
            </p>
            <Button onClick={() => setForgotOpen(false)} className="w-full">
              Back to Sign In
            </Button>
          </div>
        ) : (
          <form onSubmit={handleForgotSubmit} className="space-y-4">
            <p className="text-xs text-[#667085] leading-relaxed">
              Enter your registered email address or Staff Code (e.g. PGE-STAFF-0001). This sends an internal reset notification to the CEO administrator.
            </p>
            <div>
              <FieldLabel required>Work Email or Staff Code</FieldLabel>
              <TextInput
                type="text"
                required
                placeholder="name@pinnaclegardenestate.ng or PGE-STAFF-0001"
                value={forgotIdentifier}
                onChange={(e) => setForgotIdentifier(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>Optional Note for Administrator</FieldLabel>
              <TextAreaInput
                rows={2}
                placeholder="e.g. Forgot password after leave"
                value={forgotNote}
                onChange={(e) => setForgotNote(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setForgotOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={forgotBusy}>
                {forgotBusy ? 'Submitting...' : 'Submit Reset Request'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
