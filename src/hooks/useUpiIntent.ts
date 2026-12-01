import { useCallback, useEffect, useRef, useState } from 'react';
import { AppLanguage, getStoredAppLanguage } from '../i18n/types';
import {
  constructUpiPayUri,
  detectUpiIntentDevice,
  matchReportedUpiDatabase,
  UpiIntentDeviceInfo,
} from '../services/securePayEngine';
import {
  classifyRiskScore,
  evaluateDeterministicUpiRisk,
} from '../services/securePayRiskLogic';
import { SecurePayRiskVerdict } from '../types';

function hookL(lang: AppLanguage, enText: string, knText: string, hiText: string): string {
  return lang === 'kn' ? knText : lang === 'hi' ? hiText : enText;
}

function localizeVerdictLabel(lang: AppLanguage, verdict?: SecurePayRiskVerdict | null): string {
  if (verdict === 'High Risk') {
    return hookL(lang, 'High Risk', 'ಹೆಚ್ಚಿನ ಅಪಾಯ', 'उच्च जोखिम');
  }
  if (verdict === 'Suspicious') {
    return hookL(lang, 'Suspicious', 'ಸಂಶಯಾಸ್ಪದ', 'संदिग्ध');
  }
  return hookL(lang, 'Low Risk', 'ಕಡಿಮೆ ಅಪಾಯ', 'कम जोखिम');
}

export interface UpiIntentPaymentInput {
  pa: string;
  pn?: string;
  am: number | string;
  cu?: string;
  tn?: string;
  tr?: string;
  preferredPspHandle?: string;
}

export interface UpiQrPayload {
  uri: string;
  pa: string;
  pn?: string;
  am: string;
  cu: string;
  tn?: string;
  tr?: string;
}

export type UpiIntentMode = 'mobile' | 'desktop';
export type UpiIntentStatus = 'idle' | 'redirecting' | 'qr_ready' | 'blocked' | 'error';
export type UpiValidationStage =
  | 'idle'
  | 'checking_format'
  | 'scoring_risk'
  | 'ready'
  | 'blocked'
  | 'invalid';

export interface UpiValidationSnapshot {
  isValidating: boolean;
  stage: UpiValidationStage;
  progress: number;
  stageLabel: string;
  ready: boolean;
  blocked: boolean;
  error: string | null;
  riskScore: number | null;
  verdict: SecurePayRiskVerdict | null;
  effectiveVpa: string | null;
  formattedAmount: string | null;
  uri: string | null;
}

export type UpiIntentTriggerResult =
  | {
      ok: true;
      blocked: false;
      mode: UpiIntentMode;
      redirected: boolean;
      payload: UpiQrPayload;
    }
  | {
      ok: false;
      blocked: boolean;
      mode: UpiIntentMode;
      redirected: false;
      error: string;
    };

export interface UseUpiIntentOptions {
  validationTarget?: UpiIntentPaymentInput;
  language?: AppLanguage;
}

export interface UseUpiIntentReturn {
  deviceInfo: UpiIntentDeviceInfo;
  isMobile: boolean;
  isDesktop: boolean;
  payload: UpiQrPayload | null;
  status: UpiIntentStatus;
  error: string | null;
  validation: UpiValidationSnapshot;
  triggerPayment: (input: UpiIntentPaymentInput) => UpiIntentTriggerResult;
  resetIntent: () => void;
}

export function evaluateUpiIntentValidation(
  input: UpiIntentPaymentInput,
  language: AppLanguage = getStoredAppLanguage()
): {
  validFormat: boolean;
  blocked: boolean;
  error: string | null;
  riskScore: number | null;
  verdict: SecurePayRiskVerdict | null;
  payload: UpiQrPayload | null;
} {
  const trimmedPa = typeof input.pa === 'string' ? input.pa.trim() : '';
  const cleanPn = typeof input.pn === 'string' ? input.pn.trim() : '';
  const cleanTn = typeof input.tn === 'string' ? input.tn.trim() : '';
  const cleanTr = typeof input.tr === 'string' ? input.tr.trim() : '';
  const cleanCu =
    typeof input.cu === 'string' && /^[A-Za-z]{3}$/.test(input.cu.trim())
      ? input.cu.trim().toUpperCase()
      : 'INR';
  const numericAm = Number(input.am);

  if (!trimmedPa || !Number.isFinite(numericAm) || numericAm <= 0) {
    return {
      validFormat: false,
      blocked: false,
      error: hookL(
        language,
        'Enter a valid recipient UPI ID (e.g. merchant@okhdfcbank) and positive INR amount.',
        'ಮಾನ್ಯವಾದ ಸ್ವೀಕರಿಸುವವರ UPI ID (ಉದಾ. merchant@okhdfcbank) ಮತ್ತು ಧನಾತ್ಮಕ INR ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ.',
        'मान्य प्राप्तकर्ता UPI ID (जैसे merchant@okhdfcbank) और सकारात्मक INR राशि दर्ज करें।'
      ),
      riskScore: null,
      verdict: null,
      payload: null,
    };
  }

  const reportedMatch = matchReportedUpiDatabase(trimmedPa);
  const riskCheck = evaluateDeterministicUpiRisk(
    {
      upiId: trimmedPa,
      preferredPspHandle: input.preferredPspHandle,
      recipientName: cleanPn || undefined,
      amount: numericAm,
      transactionNote: cleanTn || undefined,
      transactionRef: cleanTr || undefined,
      reportedDbMatch: reportedMatch
        ? {
            matched: true,
            reportCount: reportedMatch.reportCount,
            reportedReason: reportedMatch.reportedReason,
            lastReported: reportedMatch.lastReported,
          }
        : { matched: false },
    },
    language
  );

  if (!riskCheck.valid) {
    return {
      validFormat: false,
      blocked: false,
      error:
        riskCheck.validationError ||
        hookL(
          language,
          'Invalid UPI ID or payment amount.',
          'ಅಮಾನ್ಯ UPI ID ಅಥವಾ ಪಾವತಿ ಮೊತ್ತ.',
          'अमान्य UPI ID या भुगतान राशि।'
        ),
      riskScore: null,
      verdict: null,
      payload: null,
    };
  }

  const { verdict } = classifyRiskScore(riskCheck.deterministicScore);

  if (riskCheck.paymentBlocked) {
    return {
      validFormat: true,
      blocked: true,
      error:
        riskCheck.warnings[0]?.explanation ||
        hookL(
          language,
          'Blocked: this recipient UPI ID triggered high-risk fraud indicators.',
          'ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ: ಈ ಸ್ವೀಕರಿಸುವವರ UPI ID ಹೆಚ್ಚಿನ ಅಪಾಯದ ವಂಚನೆ ಸೂಚನೆಗಳನ್ನು ಪ್ರಚೋದಿಸಿದೆ.',
          'अवरुद्ध: इस प्राप्तकर्ता UPI ID ने उच्च-जोखिम धोखाधड़ी संकेतों को ट्रिगर किया है।'
        ),
      riskScore: riskCheck.deterministicScore,
      verdict,
      payload: null,
    };
  }

  try {
    const uri = constructUpiPayUri(
      {
        pa: trimmedPa,
        pn: cleanPn || undefined,
        am: numericAm,
        cu: cleanCu,
        tn: cleanTn || undefined,
        tr: cleanTr || undefined,
        preferredPspHandle: input.preferredPspHandle,
      },
      language
    );

    return {
      validFormat: true,
      blocked: false,
      error: null,
      riskScore: riskCheck.deterministicScore,
      verdict,
      payload: {
        uri,
        pa: riskCheck.effectiveVpa,
        ...(cleanPn ? { pn: cleanPn } : {}),
        am: numericAm.toFixed(2),
        cu: cleanCu,
        ...(cleanTn ? { tn: cleanTn } : {}),
        ...(cleanTr ? { tr: cleanTr } : {}),
      },
    };
  } catch (err: any) {
    return {
      validFormat: false,
      blocked: false,
      error:
        err?.message ||
        hookL(
          language,
          'Unable to construct UPI deep link.',
          'UPI ಡೀಪ್ ಲಿಂಕ್ ರಚಿಸಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ.',
          'UPI डीप लिंक बनाने में असमर्थ।'
        ),
      riskScore: riskCheck.deterministicScore,
      verdict,
      payload: null,
    };
  }
}

/**
 * Pure helper powering `useUpiIntent.triggerPayment` so mobile redirect vs desktop
 * QR payload generation and pre-payment fraud blocking can also be tested directly.
 */
export function executeUpiIntentPayment(
  input: UpiIntentPaymentInput,
  deviceInfo: UpiIntentDeviceInfo,
  navigateToUri?: (uri: string) => void,
  language: AppLanguage = getStoredAppLanguage()
): UpiIntentTriggerResult {
  const mode: UpiIntentMode = deviceInfo.isMobile ? 'mobile' : 'desktop';
  const evaluated = evaluateUpiIntentValidation(input, language);

  if (!evaluated.validFormat || !evaluated.payload) {
    return {
      ok: false,
      blocked: evaluated.blocked,
      mode,
      redirected: false,
      error:
        evaluated.error ||
        hookL(
          language,
          'Invalid UPI ID or payment amount.',
          'ಅಮಾನ್ಯ UPI ID ಅಥವಾ ಪಾವತಿ ಮೊತ್ತ.',
          'अमान्य UPI ID या भुगतान राशि।'
        ),
    };
  }

  if (deviceInfo.isMobile) {
    if (navigateToUri) {
      navigateToUri(evaluated.payload.uri);
    } else if (typeof window !== 'undefined' && window.location) {
      window.location.href = evaluated.payload.uri;
    }
    return {
      ok: true,
      blocked: false,
      mode: 'mobile',
      redirected: true,
      payload: evaluated.payload,
    };
  }

  return {
    ok: true,
    blocked: false,
    mode: 'desktop',
    redirected: false,
    payload: evaluated.payload,
  };
}

function makeInitialValidation(language: AppLanguage): UpiValidationSnapshot {
  return {
    isValidating: false,
    stage: 'idle',
    progress: 0,
    stageLabel: hookL(
      language,
      'Enter recipient UPI ID and amount to validate.',
      'ಪರಿಶೀಲಿಸಲು ಸ್ವೀಕರಿಸುವವರ UPI ID ಮತ್ತು ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ.',
      'सत्यापित करने के लिए प्राप्तकर्ता UPI ID और राशि दर्ज करें।'
    ),
    ready: false,
    blocked: false,
    error: null,
    riskScore: null,
    verdict: null,
    effectiveVpa: null,
    formattedAmount: null,
    uri: null,
  };
}

export function useUpiIntent(
  initialDeviceInfo?: UpiIntentDeviceInfo,
  options?: UseUpiIntentOptions
): UseUpiIntentReturn {
  const language: AppLanguage = options?.language ?? getStoredAppLanguage();
  const [deviceInfo, setDeviceInfo] = useState<UpiIntentDeviceInfo>(
    () => initialDeviceInfo ?? detectUpiIntentDevice(language)
  );
  const [payload, setPayload] = useState<UpiQrPayload | null>(null);
  const [status, setStatus] = useState<UpiIntentStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [validation, setValidation] = useState<UpiValidationSnapshot>(() =>
    makeInitialValidation(language)
  );
  const validationSeqRef = useRef(0);

  useEffect(() => {
    if (!initialDeviceInfo && typeof window !== 'undefined') {
      setDeviceInfo(detectUpiIntentDevice(language));
    }
  }, [initialDeviceInfo, language]);

  const targetPa = options?.validationTarget?.pa ?? '';
  const targetPn = options?.validationTarget?.pn ?? '';
  const targetAm = String(options?.validationTarget?.am ?? '');
  const targetCu = options?.validationTarget?.cu ?? 'INR';
  const targetTn = options?.validationTarget?.tn ?? '';
  const targetTr = options?.validationTarget?.tr ?? '';
  const targetPsp = options?.validationTarget?.preferredPspHandle ?? '';

  useEffect(() => {
    if (!options?.validationTarget) {
      setValidation((prev) =>
        prev.stage === 'idle' ? makeInitialValidation(language) : prev
      );
      return;
    }

    const seq = ++validationSeqRef.current;
    const trimmedPa = targetPa.trim();
    const trimmedAm = targetAm.trim();

    if (!trimmedPa && !trimmedAm) {
      setValidation(makeInitialValidation(language));
      return;
    }

    setValidation({
      isValidating: true,
      stage: 'checking_format',
      progress: 35,
      stageLabel: hookL(
        language,
        'Validating UPI ID / mobile format & NPCI parameters...',
        'UPI ID / ಮೊಬೈಲ್ ಸ್ವರೂಪ ಮತ್ತು NPCI ನಿಯತಾಂಕಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
        'UPI ID / मोबाइल प्रारूप और NPCI पैरामीटर सत्यापित किए जा रहे हैं...'
      ),
      ready: false,
      blocked: false,
      error: null,
      riskScore: null,
      verdict: null,
      effectiveVpa: null,
      formattedAmount: null,
      uri: null,
    });

    let timerStage2: number | undefined;
    let timerComplete: number | undefined;

    timerStage2 = window.setTimeout(() => {
      if (validationSeqRef.current !== seq) return;
      setValidation((prev) => ({
        ...prev,
        isValidating: true,
        stage: 'scoring_risk',
        progress: 75,
        stageLabel: hookL(
          language,
          'Screening fraud database & calculating risk score...',
          'ವಂಚನೆ ಡೇಟಾಬೇಸ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ ಮತ್ತು ಅಪಾಯದ ಅಂಕ ಲೆಕ್ಕಿಸಲಾಗುತ್ತಿದೆ...',
          'धोखाधड़ी डेटाबेस की जांच और जोखिम स्कोर की गणना की जा रही है...'
        ),
      }));

      timerComplete = window.setTimeout(() => {
        if (validationSeqRef.current !== seq) return;
        const result = evaluateUpiIntentValidation(
          {
            pa: targetPa,
            pn: targetPn || undefined,
            am: targetAm,
            cu: targetCu,
            tn: targetTn || undefined,
            tr: targetTr || undefined,
            preferredPspHandle: targetPsp || undefined,
          },
          language
        );

        if (result.blocked) {
          setValidation({
            isValidating: false,
            stage: 'blocked',
            progress: 100,
            stageLabel: hookL(
              language,
              `Blocked · Risk Score ${result.riskScore ?? 100}/100 (${localizeVerdictLabel(language, result.verdict || 'High Risk')})`,
              `ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ · ಅಪಾಯದ ಅಂಕ ${result.riskScore ?? 100}/100 (${localizeVerdictLabel(language, result.verdict || 'High Risk')})`,
              `अवरुद्ध · जोखिम स्कोर ${result.riskScore ?? 100}/100 (${localizeVerdictLabel(language, result.verdict || 'High Risk')})`
            ),
            ready: false,
            blocked: true,
            error: result.error,
            riskScore: result.riskScore,
            verdict: result.verdict,
            effectiveVpa: null,
            formattedAmount: null,
            uri: null,
          });
          setPayload(null);
          setStatus('blocked');
          setError(result.error);
          return;
        }

        if (!result.validFormat || !result.payload) {
          setValidation({
            isValidating: false,
            stage: 'invalid',
            progress: 100,
            stageLabel: hookL(
              language,
              'Format check failed — review recipient or amount',
              'ಸ್ವರೂಪ ಪರಿಶೀಲನೆ ವಿಫಲವಾಗಿದೆ — ಸ್ವೀಕರಿಸುವವರು ಅಥವಾ ಮೊತ್ತವನ್ನು ಪರಿಶೀಲಿಸಿ',
              'प्रारूप जांच विफल — प्राप्तकर्ता या राशि की समीक्षा करें'
            ),
            ready: false,
            blocked: false,
            error: result.error,
            riskScore: result.riskScore,
            verdict: result.verdict,
            effectiveVpa: null,
            formattedAmount: null,
            uri: null,
          });
          setPayload(null);
          setStatus('error');
          setError(result.error);
          return;
        }

        setValidation({
          isValidating: false,
          stage: 'ready',
          progress: 100,
          stageLabel: hookL(
            language,
            `Validated · Risk Score ${result.riskScore ?? 0}/100 (${localizeVerdictLabel(language, result.verdict || 'Low Risk')})`,
            `ಪರಿಶೀಲಿಸಲಾಗಿದೆ · ಅಪಾಯದ ಅಂಕ ${result.riskScore ?? 0}/100 (${localizeVerdictLabel(language, result.verdict || 'Low Risk')})`,
            `सत्यापित · जोखिम स्कोर ${result.riskScore ?? 0}/100 (${localizeVerdictLabel(language, result.verdict || 'Low Risk')})`
          ),
          ready: true,
          blocked: false,
          error: null,
          riskScore: result.riskScore,
          verdict: result.verdict,
          effectiveVpa: result.payload.pa,
          formattedAmount: result.payload.am,
          uri: result.payload.uri,
        });

        setError(null);
      }, 140);
    }, 140);

    return () => {
      if (timerStage2 !== undefined) window.clearTimeout(timerStage2);
      if (timerComplete !== undefined) window.clearTimeout(timerComplete);
    };
  }, [
    Boolean(options?.validationTarget),
    targetPa,
    targetPn,
    targetAm,
    targetCu,
    targetTn,
    targetTr,
    targetPsp,
    deviceInfo.isMobile,
    language,
  ]);

  const resetIntent = useCallback(() => {
    setPayload(null);
    setStatus('idle');
    setError(null);
  }, []);

  const triggerPayment = useCallback(
    (input: UpiIntentPaymentInput): UpiIntentTriggerResult => {
      const result = executeUpiIntentPayment(input, deviceInfo, undefined, language);

      if (!result.ok) {
        setPayload(null);
        setStatus(result.blocked ? 'blocked' : 'error');
        setError(result.error);
        return result;
      }

      setPayload(result.payload);
      setStatus(result.mode === 'mobile' ? 'redirecting' : 'qr_ready');
      setError(null);
      return result;
    },
    [deviceInfo, language]
  );

  return {
    deviceInfo,
    isMobile: deviceInfo.isMobile,
    isDesktop: !deviceInfo.isMobile,
    payload,
    status,
    error,
    validation,
    triggerPayment,
    resetIntent,
  };
}
