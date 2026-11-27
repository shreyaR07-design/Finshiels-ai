import { useCallback, useEffect, useRef, useState } from 'react';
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

export function evaluateUpiIntentValidation(input: UpiIntentPaymentInput): {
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
      error: 'Enter a valid recipient UPI ID (e.g. merchant@okhdfcbank) and positive INR amount.',
      riskScore: null,
      verdict: null,
      payload: null,
    };
  }

  const reportedMatch = matchReportedUpiDatabase(trimmedPa);
  const riskCheck = evaluateDeterministicUpiRisk({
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
  });

  if (!riskCheck.valid) {
    return {
      validFormat: false,
      blocked: false,
      error: riskCheck.validationError || 'Invalid UPI ID or payment amount.',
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
        'Blocked: this recipient UPI ID triggered high-risk fraud indicators.',
      riskScore: riskCheck.deterministicScore,
      verdict,
      payload: null,
    };
  }

  try {
    const uri = constructUpiPayUri({
      pa: trimmedPa,
      pn: cleanPn || undefined,
      am: numericAm,
      cu: cleanCu,
      tn: cleanTn || undefined,
      tr: cleanTr || undefined,
      preferredPspHandle: input.preferredPspHandle,
    });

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
      error: err?.message || 'Unable to construct UPI deep link.',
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
  navigateToUri?: (uri: string) => void
): UpiIntentTriggerResult {
  const mode: UpiIntentMode = deviceInfo.isMobile ? 'mobile' : 'desktop';
  const evaluated = evaluateUpiIntentValidation(input);

  if (!evaluated.validFormat || !evaluated.payload) {
    return {
      ok: false,
      blocked: evaluated.blocked,
      mode,
      redirected: false,
      error: evaluated.error || 'Invalid UPI ID or payment amount.',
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

const INITIAL_VALIDATION: UpiValidationSnapshot = {
  isValidating: false,
  stage: 'idle',
  progress: 0,
  stageLabel: 'Enter recipient UPI ID and amount to validate.',
  ready: false,
  blocked: false,
  error: null,
  riskScore: null,
  verdict: null,
  effectiveVpa: null,
  formattedAmount: null,
  uri: null,
};

export function useUpiIntent(
  initialDeviceInfo?: UpiIntentDeviceInfo,
  options?: UseUpiIntentOptions
): UseUpiIntentReturn {
  const [deviceInfo, setDeviceInfo] = useState<UpiIntentDeviceInfo>(
    () => initialDeviceInfo ?? detectUpiIntentDevice()
  );
  const [payload, setPayload] = useState<UpiQrPayload | null>(null);
  const [status, setStatus] = useState<UpiIntentStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [validation, setValidation] = useState<UpiValidationSnapshot>(INITIAL_VALIDATION);
  const validationSeqRef = useRef(0);

  useEffect(() => {
    if (!initialDeviceInfo && typeof window !== 'undefined') {
      setDeviceInfo(detectUpiIntentDevice());
    }
  }, [initialDeviceInfo]);

  const targetPa = options?.validationTarget?.pa ?? '';
  const targetPn = options?.validationTarget?.pn ?? '';
  const targetAm = String(options?.validationTarget?.am ?? '');
  const targetCu = options?.validationTarget?.cu ?? 'INR';
  const targetTn = options?.validationTarget?.tn ?? '';
  const targetTr = options?.validationTarget?.tr ?? '';
  const targetPsp = options?.validationTarget?.preferredPspHandle ?? '';

  useEffect(() => {
    if (!options?.validationTarget) return;

    const seq = ++validationSeqRef.current;
    const trimmedPa = targetPa.trim();
    const trimmedAm = targetAm.trim();

    if (!trimmedPa && !trimmedAm) {
      setValidation(INITIAL_VALIDATION);
      return;
    }

    setValidation({
      isValidating: true,
      stage: 'checking_format',
      progress: 35,
      stageLabel: 'Validating UPI ID / mobile format & NPCI parameters...',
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
        stageLabel: 'Screening fraud database & calculating risk score...',
      }));

      timerComplete = window.setTimeout(() => {
        if (validationSeqRef.current !== seq) return;
        const result = evaluateUpiIntentValidation({
          pa: targetPa,
          pn: targetPn || undefined,
          am: targetAm,
          cu: targetCu,
          tn: targetTn || undefined,
          tr: targetTr || undefined,
          preferredPspHandle: targetPsp || undefined,
        });

        if (result.blocked) {
          setValidation({
            isValidating: false,
            stage: 'blocked',
            progress: 100,
            stageLabel: `Blocked · Risk Score ${result.riskScore ?? 100}/100 (${result.verdict || 'High Risk'})`,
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
            stageLabel: 'Format check failed — review recipient or amount',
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
          stageLabel: `Validated · Risk Score ${result.riskScore ?? 0}/100 (${result.verdict || 'Low Risk'})`,
          ready: true,
          blocked: false,
          error: null,
          riskScore: result.riskScore,
          verdict: result.verdict,
          effectiveVpa: result.payload.pa,
          formattedAmount: result.payload.am,
          uri: result.payload.uri,
        });

        if (!deviceInfo.isMobile) {
          setPayload(result.payload);
          setStatus('qr_ready');
          setError(null);
        }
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
  ]);

  const resetIntent = useCallback(() => {
    setPayload(null);
    setStatus('idle');
    setError(null);
  }, []);

  const triggerPayment = useCallback(
    (input: UpiIntentPaymentInput): UpiIntentTriggerResult => {
      const result = executeUpiIntentPayment(input, deviceInfo);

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
    [deviceInfo]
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
