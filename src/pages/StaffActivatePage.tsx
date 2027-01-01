import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { BrandLogo } from '../components/Brand.tsx';
import { Button, FieldLabel, TextInput } from '../components/ui.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { ApiError } from '../lib/api.ts';

const BACKDROP_IMAGE_JPG = '/src/assets/images/prop_detached_duplex_1798451445249.jpg';
const BACKDROP_IMAGE_WEBP = '/src/assets/images/prop_detached_duplex_1798451445249.webp';
const EXPIRED_LINK_MESSAGE = 'This link has expired. Please ask the CEO to send a new invitation.';

type LinkState = 'checking' | 'ready' | 'expired';

function readInviteAccessTokenFromUrl(): { accessToken: string | null; expired: boolean } {
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
  const search = window.location.search.startsWith('?') ? window.location.search.slice(1) : '';
  const hashParams = new URLSearchParams(hash);
  const searchParams = new URLSearchParams(search);

  const hasError =
    Boolean(hashParams.get('error')) ||
    Boolean(hashParams.get('error_code')) ||
    Boolean(searchParams.get('error')) ||
    Boolean(searchParams.get('error_code'));

  const accessToken = hashParams.get('access_token');

  // Remove any token or error parameters from the address bar and history immediately
  if (hash || search) {
    window.history.replaceState(null, '', window.location.pathname);
  }

  if (hasError || !accessToken || accessToken.trim().length < 20) {
    return { accessToken: null, expired: true };
  }
  return { accessToken: accessToken.trim(), expired: false };
}

export function StaffActivatePage() {
  const { activateInvite } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [linkState, setLinkState] = useState<LinkState>('checking');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const result = readInviteAccessTokenFromUrl();
    if (result.expired || !result.accessToken) {
      setLinkState('expired');
      setAccessToken(null);
      return;
    }
    setAccessToken(result.accessToken);
    setLinkState('ready');
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) {
      setLinkState('expired');
      return;
    }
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
      const activated = await activateInvite({ accessToken, password });
      setAccessToken(null);
      notify(`Welcome, ${activated.fullName}. Your account is ready.`, 'success');
      navigate(
        activated.role === 'ceo' || activated.role === 'manager'
          ? '/admin/dashboard'
          : '/staff/dashboard',
        { replace: true }
      );
    } catch (err) {
      if (err instanceof ApiError && [400, 403, 409, 410].includes(err.status)) {
        if (err.message === EXPIRED_LINK_MESSAGE) {
          setAccessToken(null);
          setLinkState('expired');
          return;
        }
        setError(err.message);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Could not activate your account right now. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col justify-between overflow-hidden bg-[#0B1530]">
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

      <header className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 pt-6 flex items-center justify-between gap-4">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-white/85 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-[#93C5FD]" />
          Back to Home
        </Link>
        <Link
          to="/staff/login"
          className="text-xs font-semibold text-[#93C5FD] hover:text-white transition-colors whitespace-nowrap"
        >
          Staff Login
        </Link>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 py-10">
        <div className="w-full max-w-md pge-glass-strong rounded-3xl p-6 sm:p-8 pge-fade-up">
          <div className="flex flex-col items-center text-center mb-6">
            <BrandLogo />
            <h1 className="mt-5 pge-type-page text-[#0B1530]">
              {linkState === 'expired' ? 'Invitation Link Expired' : 'Set Your Password'}
            </h1>
            <p className="mt-1.5 text-sm text-[#667085]">
              {linkState === 'expired'
                ? 'We could not open this staff invitation.'
                : 'Create a password for your Pinnacle Gardens Estate staff account.'}
            </p>
          </div>

          {linkState === 'checking' ? (
            <div className="py-6 flex flex-col items-center gap-3 text-sm text-[#475467]">
              <div className="w-8 h-8 rounded-full border-2 border-[#2F6BFF]/20 border-t-[#2F6BFF] animate-spin" />
              <p>Checking your invitation link...</p>
            </div>
          ) : linkState === 'expired' ? (
            <div className="space-y-5">
              <div
                role="alert"
                className="rounded-xl bg-[#FEF3F2] border border-[#FECDCA] px-4 py-3.5 text-sm font-medium text-[#B42318] flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{EXPIRED_LINK_MESSAGE}</span>
              </div>
              <Link to="/staff/login" className="block">
                <Button type="button" className="w-full" size="lg">
                  Go to Staff Login
                </Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="mx-auto w-11 h-11 rounded-xl bg-[#EBF1FF] border border-[#C7D7FE] text-[#1E56E0] flex items-center justify-center">
                <KeyRound className="w-5 h-5" />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#FEF3F2] border border-[#FECDCA] px-3.5 py-2.5 text-xs font-medium text-[#B42318] flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <FieldLabel required>Create Password (min 8 characters)</FieldLabel>
                <div className="relative">
                  <TextInput
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    disabled={busy}
                    autoComplete="new-password"
                    placeholder="Enter at least 8 characters"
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

              <div>
                <FieldLabel required>Confirm Password</FieldLabel>
                <TextInput
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  disabled={busy}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                />
              </div>

              <Button type="submit" disabled={busy} className="w-full" size="lg">
                <Lock className="w-4 h-4" />
                {busy ? 'Activating Account...' : 'Save Password & Open Dashboard'}
              </Button>
            </form>
          )}
        </div>
      </main>

      <footer className="relative z-10 pb-5 text-center pge-type-meta text-white/65">
        © {new Date().getFullYear()} Pinnacle Gardens Estate · Ikeja, Lagos
      </footer>
    </div>
  );
}
