import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Shield,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  completePasswordReset,
  loginHelpCenterAccount,
  registerHelpCenterAccount,
  requestPasswordReset,
} from '../../services/api';
import { HelpCenterSessionInfo } from '../../types';
import { useLanguage } from '../../i18n/LanguageContext';
import { SUPPORTED_LANGUAGES } from '../../i18n/types';

interface AuthScreenProps {
  onAuthenticated: (session: HelpCenterSessionInfo) => void;
}

type AuthViewMode = 'login' | 'register' | 'forgot';

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const { language, setLanguage, t } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const [mode, setMode] = useState<AuthViewMode>('login');

  // Shared credentials
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [recoveryPhrase, setRecoveryPhrase] = useState('');

  // Forgot password state
  const [forgotStep, setForgotStep] = useState<'email' | 'verify'>('email');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Password visibility toggles
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Submission & validation state
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const switchMode = (next: AuthViewMode) => {
    setMode(next);
    setErrorMessage(null);
    setInfoMessage(null);
    setPassword('');
    setConfirmPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setShowNewPassword(false);
    if (next === 'forgot') {
      setForgotStep('email');
    }
  };

  const validateEmailFormat = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!validateEmailFormat(trimmedEmail)) {
      setErrorMessage(
        L(
          'Please enter a valid email address.',
          'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.',
          'कृपया एक मान्य ईमेल पता दर्ज करें।'
        )
      );
      return;
    }
    if (!password) {
      setErrorMessage(
        L('Please enter your password.', 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ.', 'कृपया अपना पासवर्ड दर्ज करें।')
      );
      return;
    }

    setSubmitting(true);
    try {
      const session = await loginHelpCenterAccount({
        email: trimmedEmail,
        password,
      });
      if (!session.isAuthenticated) {
        throw new Error(
          L(
            'Authentication did not complete. Please retry.',
            'ದೃಢೀಕರಣ ಪೂರ್ಣಗೊಂಡಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
            'प्रमाणीकरण पूरा नहीं हुआ। कृपया पुनः प्रयास करें।'
          )
        );
      }
      onAuthenticated(session);
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          L(
            'Unable to sign in. Check your email and password.',
            'ಸೈನ್ ಇನ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ನಿಮ್ಮ ಇಮೇಲ್ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ಪರಿಶೀಲಿಸಿ.',
            'साइन इन करने में असमर्थ। अपना ईमेल और पासवर्ड जांचें।'
          )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = displayName.trim();
    const trimmedRecovery = recoveryPhrase.trim();

    if (!validateEmailFormat(trimmedEmail)) {
      setErrorMessage(
        L(
          'Please enter a valid email address.',
          'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.',
          'कृपया एक मान्य ईमेल पता दर्ज करें।'
        )
      );
      return;
    }
    if (password.length < 8) {
      setErrorMessage(
        L(
          'Password must be at least 8 characters long.',
          'ಪಾಸ್‌ವರ್ಡ್ ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳಷ್ಟು ಉದ್ದವಿರಬೇಕು.',
          'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।'
        )
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage(
        L(
          'Passwords do not match. Please re-enter carefully.',
          'ಪಾಸ್‌ವರ್ಡ್‌ಗಳು ಹೊಂದಾಣಿಕೆಯಾಗುತ್ತಿಲ್ಲ. ದಯವಿಟ್ಟು ಎಚ್ಚರಿಕೆಯಿಂದ ಮತ್ತೆ ನಮೂದಿಸಿ.',
          'पासवर्ड मेल नहीं खाते। कृपया सावधानी से दोबारा दर्ज करें।'
        )
      );
      return;
    }
    if (trimmedRecovery.length < 4) {
      setErrorMessage(
        L(
          'Please set a Recovery Passphrase (at least 4 characters) so you can reset your password if needed.',
          'ಅಗತ್ಯವಿದ್ದಾಗ ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಸಲು ಕನಿಷ್ಠ 4 ಅಕ್ಷರಗಳ ಮರುಪಡೆಯುವಿಕೆ ಪಾಸ್‌ಫ್ರೇಸ್ ಅನ್ನು ಹೊಂದಿಸಿ.',
          'कृपया कम से कम 4 अक्षरों का रिकवरी पासफ़्रेज़ सेट करें ताकि ज़रूरत पड़ने पर पासवर्ड रीसेट कर सकें।'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const session = await registerHelpCenterAccount({
        email: trimmedEmail,
        password,
        displayName: trimmedName || undefined,
        recoveryPhrase: trimmedRecovery,
      });
      if (!session.isAuthenticated) {
        throw new Error(
          L(
            'Account registration did not establish an active session.',
            'ಖಾತೆ ನೋಂದಣಿಯು ಸಕ್ರಿಯ ಸೆಶನ್ ಅನ್ನು ಸ್ಥಾಪಿಸಲಿಲ್ಲ.',
            'खाता पंजीकरण सक्रिय सत्र स्थापित नहीं कर सका।'
          )
        );
      }
      onAuthenticated(session);
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          L(
            'Could not create your account. Please try again.',
            'ನಿಮ್ಮ ಖಾತೆಯನ್ನು ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
            'आपका खाता नहीं बनाया जा सका। कृपया पुनः प्रयास करें।'
          )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotStepOne = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!validateEmailFormat(trimmedEmail)) {
      setErrorMessage(
        L(
          'Please enter the email address registered with your FinShield account.',
          'ನಿಮ್ಮ FinShield ಖಾತೆಯಲ್ಲಿ ನೋಂದಾಯಿಸಲಾದ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.',
          'कृपया अपने FinShield खाते में पंजीकृत ईमेल पता दर्ज करें।'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestPasswordReset(trimmedEmail);
      setInfoMessage(
        res.message ||
          L(
            'Enter your recovery passphrase and new password below.',
            'ಕೆಳಗೆ ನಿಮ್ಮ ಮರುಪಡೆಯುವಿಕೆ ಪಾಸ್‌ಫ್ರೇಸ್ ಮತ್ತು ಹೊಸ ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ.',
            'नीचे अपना रिकवरी पासफ़्रेज़ और नया पासवर्ड दर्ज करें।'
          )
      );
      setForgotStep('verify');
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          L(
            'Unable to start password recovery.',
            'ಪಾಸ್‌ವರ್ಡ್ ಮರುಪಡೆಯುವಿಕೆಯನ್ನು ಪ್ರಾರಂಭಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'पासवर्ड रिकवरी शुरू करने में असमर्थ।'
          )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotStepTwo = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedRecovery = recoveryPhrase.trim();

    if (!validateEmailFormat(trimmedEmail)) {
      setErrorMessage(
        L(
          'Please enter a valid email address.',
          'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.',
          'कृपया एक मान्य ईमेल पता दर्ज करें।'
        )
      );
      return;
    }
    if (trimmedRecovery.length < 4) {
      setErrorMessage(
        L(
          'Please enter your Recovery Passphrase.',
          'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಮರುಪಡೆಯುವಿಕೆ ಪಾಸ್‌ಫ್ರೇಸ್ ನಮೂದಿಸಿ.',
          'कृपया अपना रिकवरी पासफ़्रेज़ दर्ज करें।'
        )
      );
      return;
    }
    if (newPassword.length < 8) {
      setErrorMessage(
        L(
          'New password must be at least 8 characters long.',
          'ಹೊಸ ಪಾಸ್‌ವರ್ಡ್ ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳಷ್ಟು ಉದ್ದವಿರಬೇಕು.',
          'नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।'
        )
      );
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMessage(
        L(
          'New passwords do not match.',
          'ಹೊಸ ಪಾಸ್‌ವರ್ಡ್‌ಗಳು ಹೊಂದಾಣಿಕೆಯಾಗುತ್ತಿಲ್ಲ.',
          'नए पासवर्ड मेल नहीं खाते।'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await completePasswordReset({
        email: trimmedEmail,
        recoveryPhrase: trimmedRecovery,
        newPassword,
      });
      setMode('login');
      setPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setRecoveryPhrase('');
      setForgotStep('email');
      setInfoMessage(
        res.message ||
          L(
            'Password reset complete. Sign in with your new password.',
            'ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಕೆ ಪೂರ್ಣಗೊಂಡಿದೆ. ನಿಮ್ಮ ಹೊಸ ಪಾಸ್‌ವರ್ಡ್‌ನೊಂದಿಗೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.',
            'पासवर्ड रीसेट पूरा हुआ। अपने नए पासवर्ड से साइन इन करें।'
          )
      );
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          L(
            'Unable to reset password.',
            'ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'पासवर्ड रीसेट करने में असमर्थ।'
          )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#040711] text-slate-100 flex flex-col justify-center px-4 py-8 sm:px-6 relative overflow-hidden">
      {/* Subtle architectural background grid */}
      <div
        className="pointer-events-none absolute inset-0 bg-grid-pattern opacity-40"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 h-80 w-[38rem] rounded-full bg-cyan-500/10 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md mx-auto space-y-5">
        {/* Top 3-Language Switcher */}
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-800/90 bg-[#081024]/90 p-2">
          <span className="inline-flex items-center gap-1.5 px-2 text-xs font-semibold text-slate-400">
            <Globe className="h-3.5 w-3.5 text-cyan-400" />
            <span>{t('lang.selectTitle')}:</span>
          </span>
          {SUPPORTED_LANGUAGES.map((opt) => {
            const active = language === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLanguage(opt.code)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/50'
                    : 'text-slate-300 hover:bg-slate-800 border border-transparent'
                }`}
              >
                <span aria-hidden="true">{opt.flag}</span>
                <span>{opt.nativeName}</span>
              </button>
            );
          })}
        </div>

        {/* FinShield AI Logo & Brand */}
        <div className="text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-cyan-500 to-blue-600 shadow-lg shadow-cyan-500/25 border border-cyan-400/30">
            <Shield className="h-7 w-7 text-white" />
          </div>
          <div>
            <div className="inline-flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                FinShield
              </h1>
              <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 text-xs font-mono font-bold text-cyan-300 border border-cyan-500/40">
                AI
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-400">
              {L(
                'Financial Fraud Detection & Scam Prevention Platform',
                'ಆರ್ಥಿಕ ವಂಚನೆ ಪತ್ತೆ ಮತ್ತು ಸ್ಕ್ಯಾಮ್ ತಡೆ ವೇದಿಕೆ',
                'वित्तीय धोखाधड़ी पहचान और स्कैम रोकथाम मंच'
              )}
            </p>
          </div>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl border border-slate-800 bg-[#081024]/95 p-6 sm:p-7 shadow-2xl space-y-5">
          {/* Segmented Mode Switcher */}
          {mode !== 'forgot' ? (
            <div
              role="tablist"
              aria-label={L('Authentication mode', 'ದೃಢೀಕರಣ ವಿಧಾನ', 'प्रमाणीकरण मोड')}
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-[#050a17] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`min-h-[40px] rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {t('auth.signInTab')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => switchMode('register')}
                className={`min-h-[40px] rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {t('auth.signUpTab')}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <KeyRound className="h-4 w-4 text-cyan-400" />
                <span>{L('Reset Your Password', 'ನಿಮ್ಮ ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಸಿ', 'अपना पासवर्ड रीसेट करें')}</span>
              </div>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{L('Back to Sign In', 'ಸೈನ್ ಇನ್‌ಗೆ ಹಿಂತಿರುಗಿ', 'साइन इन पर वापस जाएं')}</span>
              </button>
            </div>
          )}

          {/* Error & Info Banners */}
          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/45 bg-rose-950/40 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5"
            >
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="rounded-xl border border-emerald-500/45 bg-emerald-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-emerald-200 flex items-start gap-2.5"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* SIGN IN FORM */}
          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="auth-login-email" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {t('auth.emailLabel')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                  <input
                    id="auth-login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('auth.emailPlaceholder')}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] pl-10 pr-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-login-password" className="block text-xs font-semibold text-slate-300">
                    {t('auth.passwordLabel')}
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer"
                  >
                    {L('Forgot Password?', 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿದ್ದೀರಾ?', 'पासवर्ड भूल गए?')}
                  </button>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                  <input
                    id="auth-login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('auth.passwordPlaceholder')}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] pl-10 pr-11 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? L('Hide password', 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆಮಾಡಿ', 'पासवर्ड छिपाएं')
                        : L('Show password', 'ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ', 'पासवर्ड दिखाएं')
                    }
                    className="absolute right-2 top-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-60 transition-all cursor-pointer"
              >
                {submitting
                  ? L('Signing In...', 'ಸೈನ್ ಇನ್ ಆಗುತ್ತಿದೆ...', 'साइन इन हो रहा है...')
                  : t('auth.signInButton')}
              </button>

              <p className="text-center text-xs text-slate-400 pt-1">
                {L('New to FinShield AI?', 'FinShield AI ಗೆ ಹೊಸಬರೇ?', 'FinShield AI पर नए हैं?')}{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer"
                >
                  {t('auth.signUpTab')}
                </button>
              </p>
            </form>
          )}

          {/* CREATE ACCOUNT / REGISTER FORM */}
          {mode === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="auth-reg-name" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {t('auth.nameLabel')}
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                  <input
                    id="auth-reg-name"
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t('auth.namePlaceholder')}
                    maxLength={60}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] pl-10 pr-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-reg-email" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {t('auth.emailLabel')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                  <input
                    id="auth-reg-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('auth.emailPlaceholder')}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] pl-10 pr-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-reg-password" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {L(
                    'Password (minimum 8 characters)',
                    'ಪಾಸ್‌ವರ್ಡ್ (ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳು)',
                    'पासवर्ड (कम से कम 8 अक्षर)'
                  )}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                  <input
                    id="auth-reg-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={L('At least 8 characters', 'ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳು', 'कम से कम 8 अक्षर')}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] pl-10 pr-11 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? L('Hide password', 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆಮಾಡಿ', 'पासवर्ड छिपाएं')
                        : L('Show password', 'ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ', 'पासवर्ड दिखाएं')
                    }
                    className="absolute right-2 top-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="auth-reg-confirm" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {L('Confirm Password', 'ಪಾಸ್‌ವರ್ಡ್ ದೃಢೀಕರಿಸಿ', 'पासवर्ड की पुष्टि करें')}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                  <input
                    id="auth-reg-confirm"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={L('Re-enter your password', 'ನಿಮ್ಮ ಪಾಸ್‌ವರ್ಡ್ ಮತ್ತೆ ನಮೂದಿಸಿ', 'अपना पासवर्ड दोबारा दर्ज करें')}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] pl-10 pr-11 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword
                        ? L('Hide confirm password', 'ದೃಢೀಕರಣ ಪಾಸ್‌ವರ್ಡ್ ಮರೆಮಾಡಿ', 'पुष्टि पासवर्ड छिपाएं')
                        : L('Show confirm password', 'ದೃಢೀಕರಣ ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ', 'पुष्टि पासवर्ड दिखाएं')
                    }
                    className="absolute right-2 top-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="auth-reg-recovery" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {L(
                    'Recovery Passphrase (for Forgot Password)',
                    'ಮರುಪಡೆಯುವಿಕೆ ಪಾಸ್‌ಫ್ರೇಸ್ (ಪಾಸ್‌ವರ್ಡ್ ಮರೆತರೆ)',
                    'रिकवरी पासफ़्रेज़ (पासवर्ड भूलने पर)'
                  )}
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                  <input
                    id="auth-reg-recovery"
                    type="text"
                    value={recoveryPhrase}
                    onChange={(e) => setRecoveryPhrase(e.target.value)}
                    placeholder={L(
                      'Memorable phrase (min 4 chars)',
                      'ನೆನಪಿನಲ್ಲಿರುವ ಪದಗುಚ್ಛ (ಕನಿಷ್ಠ 4 ಅಕ್ಷರ)',
                      'याद रखने योग्य वाक्यांश (न्यूनतम 4 अक्षर)'
                    )}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] pl-10 pr-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  {L(
                    'Stored hashed on the server so you can reset your password anytime.',
                    'ನೀವು ಯಾವಾಗ ಬೇಕಾದರೂ ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಸಲು ಸರ್ವರ್‌ನಲ್ಲಿ ಸುರಕ್ಷಿತವಾಗಿ ಸಂಗ್ರಹಿಸಲಾಗುತ್ತದೆ.',
                    'सर्वर पर सुरक्षित रूप से संग्रहीत ताकि आप कभी भी अपना पासवर्ड रीसेट कर सकें।'
                  )}
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-60 transition-all cursor-pointer"
              >
                {submitting
                  ? L('Creating Account...', 'ಖಾತೆ ರಚಿಸಲಾಗುತ್ತಿದೆ...', 'खाता बनाया जा रहा है...')
                  : t('auth.signUpButton')}
              </button>
            </form>
          )}

          {/* FORGOT PASSWORD FORM */}
          {mode === 'forgot' && forgotStep === 'email' && (
            <form onSubmit={handleForgotStepOne} className="space-y-4" noValidate>
              <p className="text-xs text-slate-300 leading-relaxed">
                {L(
                  'Enter your registered email address to begin account password recovery.',
                  'ಖಾತೆಯ ಪಾಸ್‌ವರ್ಡ್ ಮರುಪಡೆಯುವಿಕೆಯನ್ನು ಪ್ರಾರಂಭಿಸಲು ನಿಮ್ಮ ನೋಂದಾಯಿತ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.',
                  'खाते का पासवर्ड रिकवर करने के लिए अपना पंजीकृत ईमेल पता दर्ज करें।'
                )}
              </p>

              <div>
                <label htmlFor="auth-forgot-email" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {L('Registered Email Address', 'ನೋಂದಾಯಿತ ಇಮೇಲ್ ವಿಳಾಸ', 'पंजीकृत ईमेल पता')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                  <input
                    id="auth-forgot-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('auth.emailPlaceholder')}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] pl-10 pr-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-60 transition-all cursor-pointer"
              >
                {submitting
                  ? L('Verifying...', 'ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...', 'सत्यापित किया जा रहा है...')
                  : L('Continue Password Reset', 'ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಕೆ ಮುಂದುವರಿಸಿ', 'पासवर्ड रीसेट जारी रखें')}
              </button>
            </form>
          )}

          {mode === 'forgot' && forgotStep === 'verify' && (
            <form onSubmit={handleForgotStepTwo} className="space-y-4" noValidate>
              <div>
                <label htmlFor="auth-reset-email" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {t('auth.emailLabel')}
                </label>
                <input
                  id="auth-reset-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="auth-reset-phrase" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {L('Recovery Passphrase', 'ಮರುಪಡೆಯುವಿಕೆ ಪಾಸ್‌ಫ್ರೇಸ್', 'रिकवरी पासफ़्रेज़')}
                </label>
                <input
                  id="auth-reset-phrase"
                  type="text"
                  value={recoveryPhrase}
                  onChange={(e) => setRecoveryPhrase(e.target.value)}
                  placeholder={L(
                    'Enter your recovery passphrase',
                    'ನಿಮ್ಮ ಮರುಪಡೆಯುವಿಕೆ ಪಾಸ್‌ಫ್ರೇಸ್ ನಮೂದಿಸಿ',
                    'अपना रिकवरी पासफ़्रेज़ दर्ज करें'
                  )}
                  required
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="auth-reset-password" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {L(
                    'New Password (minimum 8 characters)',
                    'ಹೊಸ ಪಾಸ್‌ವರ್ಡ್ (ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳು)',
                    'नया पासवर्ड (कम से कम 8 अक्षर)'
                  )}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                  <input
                    id="auth-reset-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={L('Enter new password', 'ಹೊಸ ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ', 'नया पासवर्ड दर्ज करें')}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] pl-10 pr-11 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={
                      showNewPassword
                        ? L('Hide password', 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆಮಾಡಿ', 'पासवर्ड छिपाएं')
                        : L('Show password', 'ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ', 'पासवर्ड दिखाएं')
                    }
                    className="absolute right-2 top-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="auth-reset-confirm" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {L('Confirm New Password', 'ಹೊಸ ಪಾಸ್‌ವರ್ಡ್ ದೃಢೀಕರಿಸಿ', 'नए पासवर्ड की पुष्टि करें')}
                </label>
                <input
                  id="auth-reset-confirm"
                  type={showNewPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder={L(
                    'Re-enter new password',
                    'ಹೊಸ ಪಾಸ್‌ವರ್ಡ್ ಮತ್ತೆ ನಮೂದಿಸಿ',
                    'नया पासवर्ड दोबारा दर्ज करें'
                  )}
                  required
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-60 transition-all cursor-pointer"
              >
                {submitting
                  ? L('Updating Password...', 'ಪಾಸ್‌ವರ್ಡ್ ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ...', 'पासवर्ड अपडेट हो रहा है...')
                  : L('Update Password', 'ಪಾಸ್‌ವರ್ಡ್ ನವೀಕರಿಸಿ', 'पासवर्ड अपडेट करें')}
              </button>
            </form>
          )}
        </div>

        <div className="flex items-center justify-center gap-2 text-xs text-slate-500 text-center">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>
            {L(
              'Credentials hashed with scrypt. Session cookies are HttpOnly & signed.',
              'ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಎನ್‌ಕ್ರಿಪ್ಟ್ ಮಾಡಲಾಗಿದೆ. ಸೆಶನ್ ಕುಕೀಗಳು ಸುರಕ್ಷಿತವಾಗಿವೆ.',
              'पासवर्ड सुरक्षित रूप से एन्क्रिप्टेड हैं। सत्र कुकीज़ HttpOnly और हस्ताक्षरित हैं।'
            )}
          </span>
        </div>
      </div>
    </div>
  );
};
