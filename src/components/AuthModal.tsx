import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useVisualViewport } from '../hooks/useVisualViewport';
import { useI18n } from '../i18n/translations';
import { BrandLogo } from './BrandLogo';
import { ModalPortal } from './ModalPortal';

interface AuthModalProps {
  isOpen: boolean;
  reason?: string;
  initialMode?: 'signin' | 'signup';
  onClose: () => void;
  onSuccess?: () => void;
}

const INPUT_CLASS =
  'mt-1 min-h-[44px] w-full scroll-my-20 rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100 dark:placeholder:text-slate-500 sm:min-h-[42px] sm:text-sm';

export function AuthModal({
  isOpen,
  reason,
  initialMode = 'signin',
  onClose,
  onSuccess,
}: AuthModalProps) {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle } = useApp();
  const { t } = useI18n();
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const sheetRef = useRef<HTMLDivElement>(null);
  const focusTimerRef = useRef<number | null>(null);
  const viewport = useVisualViewport(isOpen);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError(null);
    }
  }, [isOpen, initialMode]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
      }
    };
  }, [isOpen]);

  // Re-center the currently focused field whenever the soft keyboard finishes resizing
  useEffect(() => {
    if (!isOpen || !viewport.keyboardOpen) return;
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && sheetRef.current?.contains(active)) {
      active.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [isOpen, viewport.height, viewport.keyboardOpen]);

  if (!isOpen) return null;

  const resetMessages = () => {
    setError(null);
  };

  const handleFieldFocus = (e: React.FocusEvent<HTMLFormElement>) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current);
    }
    // Wait briefly for the mobile keyboard animation before scrolling the input into view
    focusTimerRef.current = window.setTimeout(() => {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 260);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setSubmitting(true);
    try {
      const result =
        mode === 'signin'
          ? await signInWithEmail(email, password)
          : await signUpWithEmail(name, email, password, phone);
      if (!result.ok) {
        setError(result.error || 'Authentication failed.');
        return;
      }
      setName('');
      setPassword('');
      onSuccess?.();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    resetMessages();
    setSubmitting(true);
    try {
      const result = await signInWithGoogle();
      if (!result.ok) {
        setError(result.error || 'Google sign-in failed.');
        return;
      }
      onSuccess?.();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const overlayStyle: React.CSSProperties | undefined =
    viewport.height !== null
      ? {
          top: `${viewport.offsetTop}px`,
          height: `${viewport.height}px`,
          bottom: 'auto',
        }
      : undefined;

  const sheetMaxHeight =
    viewport.height !== null
      ? `${Math.max(240, viewport.height - (viewport.keyboardOpen ? 10 : 20))}px`
      : '92dvh';

  return (
    <ModalPortal>
      <div
        style={overlayStyle}
        className={`animate-backdrop-in fixed inset-x-0 top-0 bottom-0 z-50 flex justify-center bg-[#072942]/55 backdrop-blur-[2px] dark:bg-black/70 sm:items-center sm:p-4 ${
          viewport.keyboardOpen ? 'items-start pt-2' : 'items-end'
        }`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
      >
        <div
          ref={sheetRef}
          style={{ maxHeight: sheetMaxHeight }}
          className={`animate-sheet-up w-full max-w-md overflow-y-auto overscroll-contain border border-slate-200 bg-white px-5 pt-4 dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-3xl sm:p-6 ${
            viewport.keyboardOpen
              ? 'mx-2 rounded-2xl pb-6'
              : 'pb-safe rounded-t-3xl'
          }`}
        >
          {!viewport.keyboardOpen && (
            <div
              className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden"
              aria-hidden="true"
            />
          )}

          {/* Header stays compact when keyboard is open to maximize visible form space */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              {!viewport.keyboardOpen && (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white p-1 shadow-xs dark:bg-[#112A42] dark:ring-1 dark:ring-sky-300/15">
                  <BrandLogo alt="DropSwift" />
                </div>
              )}
              <div>
                <h2
                  id="auth-modal-title"
                  className={`font-display font-extrabold text-[#0B3C5D] dark:text-white ${
                    viewport.keyboardOpen ? 'text-lg' : 'text-xl'
                  }`}
                >
                  {mode === 'signin' ? (
                    <>
                      {t('signInTitle')} Drop<span className="text-[#F26430]">Swift</span>
                    </>
                  ) : (
                    t('createAccountTitle')
                  )}
                </h2>
                {reason && !viewport.keyboardOpen && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{reason}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign in dialog"
              className="pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Hide Google button & divider while keyboard is actively open so form inputs stay right in view */}
          {!viewport.keyboardOpen && (
            <>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={submitting}
                className="pressable mt-5 flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 shadow-xs hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100 dark:hover:bg-[#122C44]"
              >
                <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                {t('continueGoogle')}
              </button>

              <div className="my-4 flex items-center gap-3 text-xs text-slate-400 dark:text-slate-500">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                <span>{t('orEmail')}</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
              </div>
            </>
          )}

          {/* Segmented mode switch */}
          <div className={`grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#091A2A] ${viewport.keyboardOpen ? 'mt-3' : ''}`}>
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                resetMessages();
              }}
              className={`pressable min-h-[38px] rounded-lg text-xs font-bold ${
                mode === 'signin'
                  ? 'bg-white text-[#0B3C5D] shadow-xs dark:bg-[#132E47] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {t('signIn')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                resetMessages();
              }}
              className={`pressable min-h-[38px] rounded-lg text-xs font-bold ${
                mode === 'signup'
                  ? 'bg-white text-[#0B3C5D] shadow-xs dark:bg-[#132E47] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {t('signUp')}
            </button>
          </div>

          <form
            onSubmit={handleSubmit}
            onFocusCapture={handleFieldFocus}
            className={`space-y-3 ${viewport.keyboardOpen ? 'mt-3' : 'mt-3.5'}`}
          >
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('fullName')}
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  autoComplete="name"
                  enterKeyHint="next"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('fullNamePlaceholder')}
                  className={INPUT_CLASS}
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('emailAddress')}
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                enterKeyHint="next"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className={INPUT_CLASS}
              />
            </div>

            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-phone" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('phoneNumber')}
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  enterKeyHint="next"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+95 9 ..."
                  className={INPUT_CLASS}
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('password')}
              </label>
              <input
                id="auth-password"
                type="password"
                required
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                enterKeyHint="done"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signin' ? t('enterPassword') : t('min6Chars')}
                className={INPUT_CLASS}
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-800/40 dark:bg-red-950/50 dark:text-red-300"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="pressable min-h-[46px] w-full rounded-xl bg-[#0B3C5D] text-sm font-bold text-white hover:bg-[#072942] disabled:opacity-60 dark:bg-[#0A7EA4] dark:hover:bg-[#086A8B]"
            >
              {submitting ? t('pleaseWait') : mode === 'signin' ? t('signIn') : t('createAccountBtn')}
            </button>
          </form>

          {!viewport.keyboardOpen && (
            <p className="mt-3 text-center text-[11px] text-slate-400 dark:text-slate-500">
              {t('randomAvatarNote')}
            </p>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
