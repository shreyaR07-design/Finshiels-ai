import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Check, Globe, Shield, Sliders, X } from 'lucide-react';
import {
  AppLanguage,
  LANGUAGE_ONBOARDED_KEY,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LANGUAGES,
  getLanguageMeta,
  getStoredAppLanguage,
  normalizeAppLanguage,
} from './types';
import { en, TranslationKey, TranslationDict } from './translations/en';
import { kn } from './translations/kn';
import { hi } from './translations/hi';
import {
  getStoredRuleSensitivity,
  saveRuleSensitivity,
  StoredRuleSensitivity,
} from '../services/storage';
import { formatDateTimeIST } from '../utils/dateTime';

const DICTIONARIES: Record<AppLanguage, TranslationDict> = { en, kn, hi };

const VIDEO_CATEGORY_MAP: Record<string, { kn: string; hi: string }> = {
  'UPI & Payment Fraud': {
    kn: 'UPI ಮತ್ತು ಪಾವತಿ ವಂಚನೆ',
    hi: 'UPI और भुगतान धोखाधड़ी',
  },
  'WhatsApp & OTP Scams': {
    kn: 'WhatsApp ಮತ್ತು OTP ವಂಚನೆಗಳು',
    hi: 'WhatsApp और OTP घोटाले',
  },
  'Phishing Links & Fake Websites': {
    kn: 'ಫಿಶಿಂಗ್ ಲಿಂಕ್‌ಗಳು ಮತ್ತು ನಕಲಿ ವೆಬ್‌ಸೈಟ್‌ಗಳು',
    hi: 'फ़िशिंग लिंक और नकली वेबसाइट',
  },
  'Fake Job & Internship Scams': {
    kn: 'ನಕಲಿ ಉದ್ಯೋಗ ಮತ್ತು ಇಂಟರ್ನ್‌ಶಿಪ್ ವಂಚನೆಗಳು',
    hi: 'नकली नौकरी और इंटर्नशिप घोटाले',
  },
  'Digital Arrest & Fake Police Scams': {
    kn: 'ಡಿಜಿಟಲ್ ಅರೆಸ್ಟ್ ಮತ್ತು ನಕಲಿ ಪೊಲೀಸ್ ವಂಚನೆಗಳು',
    hi: 'डिजिटल अरेस्ट और नकली पुलिस घोटाले',
  },
  'Online Investment & Trading Scams': {
    kn: 'ಆನ್‌ಲೈನ್ ಹೂಡಿಕೆ ಮತ್ತು ಟ್ರೇಡಿಂಗ್ ವಂಚನೆಗಳು',
    hi: 'ऑनलाइन निवेश और ट्रेडिंग घोटाले',
  },
  'Fake Loan Apps & Banking Fraud': {
    kn: 'ನಕಲಿ ಸಾಲದ ಆ್ಯಪ್‌ಗಳು ಮತ್ತು ಬ್ಯಾಂಕಿಂಗ್ ವಂಚನೆ',
    hi: 'नकली लोन ऐप और बैंकिंग धोखाधड़ी',
  },
  'QR Code & Payment Screenshot Scams': {
    kn: 'QR ಕೋಡ್ ಮತ್ತು ಪಾವತಿ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ವಂಚನೆಗಳು',
    hi: 'QR कोड और भुगतान स्क्रीनशॉट घोटाले',
  },
  'Lottery & Prize Scams': {
    kn: 'ಲಾಟರಿ ಮತ್ತು ಬಹುಮಾನ ವಂಚನೆಗಳು',
    hi: 'लॉटरी और इनाम घोटाले',
  },
  'Social Media Impersonation & Hacking': {
    kn: 'ಸಾಮಾಜಿಕ ಮಾಧ್ಯಮ ನಕಲು ಮತ್ತು ಖಾತೆ ಹ್ಯಾಕಿಂಗ್',
    hi: 'सोशल मीडिया नकल और खाता हैकिंग',
  },
};

const INCIDENT_TYPE_MAP: Record<string, { kn: string; hi: string }> = {
  'UPI / Payment Fraud': { kn: 'UPI / ಪಾವತಿ ವಂಚನೆ', hi: 'UPI / भुगतान धोखाधड़ी' },
  'Phishing Link / Fake Website': { kn: 'ಫಿಶಿಂಗ್ ಲಿಂಕ್ / ನಕಲಿ ವೆಬ್‌ಸೈಟ್', hi: 'फ़िशिंग लिंक / नकली वेबसाइट' },
  'WhatsApp / OTP Scam': { kn: 'WhatsApp / OTP ವಂಚನೆ', hi: 'WhatsApp / OTP घोटाला' },
  'Digital Arrest / Police Impersonation': {
    kn: 'ಡಿಜಿಟಲ್ ಅರೆಸ್ಟ್ / ನಕಲಿ ಪೊಲೀಸ್ ಬೆದರಿಕೆ',
    hi: 'डिजिटल अरेस्ट / नकली पुलिस धमकी',
  },
  'Job / Internship Scam': { kn: 'ನಕಲಿ ಉದ್ಯೋಗ / ಇಂಟರ್ನ್‌ಶಿಪ್ ವಂಚನೆ', hi: 'नकली नौकरी / इंटर्नशिप घोटाला' },
  'Investment / Trading Scam': { kn: 'ಹೂಡಿಕೆ / ಟ್ರೇಡಿಂಗ್ ವಂಚನೆ', hi: 'निवेश / ट्रेडिंग घोटाला' },
  'Fake Loan App / Harassment': { kn: 'ನಕಲಿ ಸಾಲದ ಆ್ಯಪ್ / ಕಿರುಕುಳ', hi: 'नकली लोन ऐप / उत्पीड़न' },
  'QR Code Scam': { kn: 'QR ಕೋಡ್ ವಂಚನೆ', hi: 'QR कोड घोटाला' },
  'Social Media Account Hack': { kn: 'ಸಾಮಾಜಿಕ ಮಾಧ್ಯಮ ಖಾತೆ ಹ್ಯಾಕ್', hi: 'सोशल मीडिया खाता हैक' },
  'Identity Theft / KYC Fraud': { kn: 'ಗುರುತು ಕಳ್ಳತನ / KYC ವಂಚನೆ', hi: 'पहचान चोरी / KYC धोखाधड़ी' },
  'Other Cybercrime': { kn: 'ಇತರ ಸೈಬರ್ ಅಪರಾಧ', hi: 'अन्य साइबर अपराध' },
};

const PAYMENT_STATUS_MAP: Record<string, { kn: string; hi: string }> = {
  Completed: { kn: 'ಪೂರ್ಣಗೊಂಡಿದೆ', hi: 'पूर्ण' },
  Success: { kn: 'ಯಶಸ್ವಿ', hi: 'सफल' },
  Authorized: { kn: 'ದೃಢೀಕೃತ', hi: 'अधिकृत' },
  Blocked: { kn: 'ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ', hi: 'अवरुद्ध' },
  Pending: { kn: 'ಬಾಕಿ ಇದೆ', hi: 'लंबित' },
  Failed: { kn: 'ವಿಫಲವಾಗಿದೆ', hi: 'विफल' },
  Verified: { kn: 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ', hi: 'सत्यापित' },
  'Flagged & Blocked': { kn: 'ಗುರುತಿಸಿ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ', hi: 'चिह्नित और अवरुद्ध' },
  'Requires Verification': { kn: 'ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ', hi: 'सत्यापन आवश्यक' },
};

const SOURCE_MAP: Record<string, { kn: string; hi: string }> = {
  WhatsApp: { kn: 'WhatsApp', hi: 'WhatsApp' },
  SMS: { kn: 'SMS', hi: 'SMS' },
  Email: { kn: 'ಇಮೇಲ್', hi: 'ईमेल' },
  Gmail: { kn: 'Gmail', hi: 'Gmail' },
  'Call Transcript': { kn: 'ಕರೆ ಪಠ್ಯ', hi: 'कॉल ट्रांसक्रिप्ट' },
  'Screenshot OCR': { kn: 'ಸ್ಕ್ರೀನ್‌ಶಾಟ್ OCR', hi: 'स्क्रीनशॉट OCR' },
  URL: { kn: 'URL ಲಿಂಕ್', hi: 'URL लिंक' },
  UPI: { kn: 'UPI ಪಾವತಿ', hi: 'UPI भुगतान' },
  System: { kn: 'ವ್ಯವಸ್ಥೆ', hi: 'सिस्टम' },
};

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  hasCompletedOnboarding: boolean;
  completeOnboarding: (lang: AppLanguage) => void;
  reopenOnboarding: () => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  localizeRisk: (level?: string) => string;
  localizeClassification: (cls?: string) => string;
  localizeCaseStatus: (status?: string) => string;
  localizeIncidentStatus: (status?: string) => string;
  localizeSeverity: (sev?: string) => string;
  localizeVideoCategory: (cat?: string) => string;
  localizeIncidentType: (type?: string) => string;
  localizePaymentStatus: (status?: string) => string;
  localizeSource: (source?: string) => string;
  formatDateTime: (value?: string | number | Date) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

function readInitialOnboardingState(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(LANGUAGE_ONBOARDED_KEY) === 'true';
    }
  } catch {
    // ignore storage access issues
  }
  return false;
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<AppLanguage>(() => getStoredAppLanguage());
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(() =>
    readInitialOnboardingState()
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ruleSensitivity, setRuleSensitivity] = useState<StoredRuleSensitivity>(() =>
    getStoredRuleSensitivity()
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
      }
    } catch {
      // ignore
    }
  }, [language]);

  const setLanguage = useCallback((lang: AppLanguage) => {
    const normalized = normalizeAppLanguage(lang);
    setLanguageState(normalized);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
        localStorage.setItem(LANGUAGE_ONBOARDED_KEY, 'true');
      }
    } catch {
      // ignore
    }
    setHasCompletedOnboarding(true);
  }, []);

  const completeOnboarding = useCallback((lang: AppLanguage) => {
    const normalized = normalizeAppLanguage(lang);
    setLanguageState(normalized);
    setHasCompletedOnboarding(true);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
        localStorage.setItem(LANGUAGE_ONBOARDED_KEY, 'true');
      }
    } catch {
      // ignore
    }
  }, []);

  const reopenOnboarding = useCallback(() => {
    setSettingsOpen(false);
    setHasCompletedOnboarding(false);
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>): string => {
      const dict = DICTIONARIES[language] || en;
      let text = dict[key] ?? en[key] ?? key;
      if (vars) {
        for (const [varKey, val] of Object.entries(vars)) {
          text = text.replace(new RegExp(`\\{\\{${varKey}\\}\\}`, 'g'), String(val));
        }
      }
      return text;
    },
    [language]
  );

  const localizeRisk = useCallback(
    (level?: string) => {
      const clean = (level || '').trim().toLowerCase();
      if (clean === 'low') return t('risk.low');
      if (clean === 'medium' || clean === 'moderate') return t('risk.medium');
      if (clean === 'high') return t('risk.high');
      if (clean === 'critical') return t('risk.critical');
      if (clean === 'safe') return t('risk.safe');
      if (clean === 'suspicious') return t('risk.suspicious');
      if (clean === 'high risk' || clean === 'high-risk') return t('risk.highRisk');
      return level || t('common.unknown');
    },
    [t]
  );

  const localizeClassification = useCallback(
    (cls?: string) => {
      const clean = (cls || '').trim().toLowerCase();
      if (clean === 'safe' || clean === 'legitimate') return t('risk.safe');
      if (clean === 'suspicious') return t('risk.suspicious');
      if (clean === 'high risk' || clean === 'high-risk' || clean === 'fraud') return t('risk.highRisk');
      if (clean === 'blocked') return t('risk.blocked');
      return cls || t('common.unknown');
    },
    [t]
  );

  const localizeCaseStatus = useCallback(
    (status?: string) => {
      const clean = (status || '').trim().toLowerCase();
      if (clean === 'submitted') return t('status.submitted');
      if (clean === 'under review') return t('status.underReview');
      if (clean === 'investigation in progress') return t('status.investigationInProgress');
      if (clean === 'resolved') return t('status.resolved');
      if (clean === 'rejected') return t('status.rejected');
      if (clean === 'in progress') return t('status.inProgress');
      return status || t('status.submitted');
    },
    [t]
  );

  const localizeIncidentStatus = useCallback(
    (status?: string) => {
      const clean = (status || '').trim().toLowerCase();
      if (clean === 'scanned') {
        return language === 'kn' ? 'ಸ್ಕ್ಯಾನ್ ಆಗಿದೆ' : language === 'hi' ? 'स्कैन किया गया' : 'Scanned';
      }
      if (clean === 'reported') {
        return language === 'kn' ? 'ವರದಿ ಮಾಡಲಾಗಿದೆ' : language === 'hi' ? 'रिपोर्ट किया गया' : 'Reported';
      }
      if (clean === 'submitted') return t('status.submitted');
      if (clean === 'under review') return t('status.underReview');
      if (clean === 'in progress' || clean === 'investigation in progress')
        return t('status.inProgress');
      if (clean === 'resolved') return t('status.resolved');
      if (clean === 'open') return t('status.open');
      if (clean === 'closed') return t('status.closed');
      return status || t('status.submitted');
    },
    [language, t]
  );

  const localizeSeverity = useCallback(
    (sev?: string) => localizeRisk(sev),
    [localizeRisk]
  );

  const localizeVideoCategory = useCallback(
    (cat?: string) => {
      if (!cat) return '';
      if (language === 'en') return cat;
      return VIDEO_CATEGORY_MAP[cat]?.[language] || cat;
    },
    [language]
  );

  const localizeIncidentType = useCallback(
    (type?: string) => {
      if (!type) return '';
      if (language === 'en') return type;
      return INCIDENT_TYPE_MAP[type]?.[language] || type;
    },
    [language]
  );

  const localizePaymentStatus = useCallback(
    (status?: string) => {
      if (!status) return '';
      if (language === 'en') return status;
      return PAYMENT_STATUS_MAP[status]?.[language] || status;
    },
    [language]
  );

  const localizeSource = useCallback(
    (source?: string) => {
      if (!source) return '';
      if (language === 'en') return source;
      return SOURCE_MAP[source]?.[language] || source;
    },
    [language]
  );

  const formatDateTime = useCallback(
    (value?: string | number | Date) => {
      if (!value) return '';
      return formatDateTimeIST(value, getLanguageMeta(language).dateLocale);
    },
    [language]
  );

  const handleSensitivityChange = (level: StoredRuleSensitivity) => {
    setRuleSensitivity(level);
    saveRuleSensitivity(level);
  };

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      hasCompletedOnboarding,
      completeOnboarding,
      reopenOnboarding,
      settingsOpen,
      setSettingsOpen,
      t,
      localizeRisk,
      localizeClassification,
      localizeCaseStatus,
      localizeIncidentStatus,
      localizeSeverity,
      localizeVideoCategory,
      localizeIncidentType,
      localizePaymentStatus,
      localizeSource,
      formatDateTime,
    }),
    [
      language,
      setLanguage,
      hasCompletedOnboarding,
      completeOnboarding,
      reopenOnboarding,
      settingsOpen,
      t,
      localizeRisk,
      localizeClassification,
      localizeCaseStatus,
      localizeIncidentStatus,
      localizeSeverity,
      localizeVideoCategory,
      localizeIncidentType,
      localizePaymentStatus,
      localizeSource,
      formatDateTime,
    ]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}

      {/* First-Time Application Launch Language Selector */}
      {!hasCompletedOnboarding && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-lang-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
                <Globe className="h-6 w-6" />
              </div>
              <div>
                <h2 id="onboarding-lang-title" className="text-lg font-bold text-slate-900">
                  {t('lang.onboardingTitle')}
                </h2>
                <p className="text-xs font-medium text-teal-700">{t('lang.choosePreferred')}</p>
              </div>
            </div>

            <p className="mb-5 text-sm leading-relaxed text-slate-600">
              {t('lang.onboardingSubtitle')}
            </p>

            <div className="space-y-2.5">
              {SUPPORTED_LANGUAGES.map((opt) => {
                const active = language === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setLanguageState(opt.code)}
                    className={`flex w-full items-center justify-between rounded-xl border-2 px-4 py-3 text-left transition-all ${
                      active
                        ? 'border-teal-600 bg-teal-50/70 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xl" aria-hidden="true">
                        {opt.flag}
                      </span>
                      <div>
                        <div className="text-sm font-bold text-slate-900">{opt.nativeName}</div>
                        <div className="text-xs text-slate-500">{opt.englishName}</div>
                      </div>
                    </div>
                    {active && (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-600 text-white">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <p className="mt-4 text-xs text-slate-500">{t('lang.onboardingNote')}</p>

            <button
              type="button"
              onClick={() => completeOnboarding(language)}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
            >
              <Shield className="h-4 w-4" />
              <span>
                {t('lang.continueWith')} ({getLanguageMeta(language).nativeName})
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Application Settings Modal (Language + Detection Sensitivity) */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-settings-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-start justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
                  <Sliders className="h-5 w-5" />
                </div>
                <div>
                  <h2 id="app-settings-title" className="text-base font-bold text-slate-900">
                    {t('lang.applicationSettings')}
                  </h2>
                  <p className="text-xs text-slate-500">{t('lang.settingsSubtitle')}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label={t('common.close')}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5">
              {/* Language Section */}
              <div>
                <label className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  <Globe className="h-3.5 w-3.5 text-teal-600" />
                  {t('lang.selectTitle')}
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {SUPPORTED_LANGUAGES.map((opt) => {
                    const active = language === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => setLanguage(opt.code)}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-all ${
                          active
                            ? 'border-teal-600 bg-teal-50 text-teal-950 ring-1 ring-teal-600'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-base">{opt.flag}</span>
                          <div>
                            <div className="text-xs font-bold">{opt.nativeName}</div>
                            <div className="text-[11px] text-slate-500">{opt.englishName}</div>
                          </div>
                        </div>
                        {active && <Check className="h-4 w-4 text-teal-600" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sensitivity Section */}
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  {t('lang.detectionSensitivity')}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Relaxed', 'Standard', 'Strict'] as StoredRuleSensitivity[]).map((lvl) => {
                    const active = ruleSensitivity === lvl;
                    const labelKey =
                      lvl === 'Relaxed'
                        ? 'lang.sensitivityRelaxed'
                        : lvl === 'Strict'
                          ? 'lang.sensitivityStrict'
                          : 'lang.sensitivityStandard';
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => handleSensitivityChange(lvl)}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {t(labelKey)}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-slate-500">{t('lang.sensitivityHint')}</p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={reopenOnboarding}
                className="text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline"
              >
                {t('lang.reopenWelcomePrompt')}
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {t('common.done')}
              </button>
            </div>
          </div>
        </div>
      )}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
