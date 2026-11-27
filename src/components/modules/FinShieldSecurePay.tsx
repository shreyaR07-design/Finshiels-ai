import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import type { CashfreeInstance } from '@cashfreepayments/cashfree-js';
import {
  Camera,
  CameraOff,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Lock,
  Search,
  Upload,
  Sparkles,
  Loader2,
  ExternalLink,
  BookmarkPlus,
  Flag,
  CheckSquare,
  Square,
  RefreshCw,
  IndianRupee,
  Info,
  BadgeCheck,
  Ban,
  ArrowUpRight,
  Receipt,
  CreditCard,
  Copy,
  Check,
  Smartphone,
  Monitor,
} from 'lucide-react';
import {
  CashfreeConfigStatus,
  IncidentRecord,
  SecurePayTransactionRecord,
  SecurePayTransactionStatus,
  UpiPaymentRiskAnalysis,
  UpiQrParsedDetails,
} from '../../types';
import {
  buildValidatedUpiPaymentUri,
  detectUpiIntentDevice,
  getReportedUpiDatabase,
  getSecurePayTransactions,
  isValidUpiId,
  lookupSecurePayTransactionByUtr,
  matchReportedUpiDatabase,
  parseUpiQrString,
  reportSuspiciousUpiId,
  SAMPLE_UPI_QR_PRESETS,
  saveSecurePayTransaction,
  updateSecurePayTransactionStatus,
  upsertCashfreeTransactionRecord,
} from '../../services/securePayEngine';
import {
  analyzeUpiPayment,
  createCashfreeOrder,
  fetchCashfreeTransactions,
  getCashfreeConfig,
  verifyCashfreeOrder,
} from '../../services/api';
import { RiskGauge3D } from '../3d/RiskGauge3D';
import { RiskBadge } from '../common/RiskBadge';
import { HolographicPanel } from '../3d/HolographicPanel';
import { ThreeDButton } from '../3d/ThreeDButton';

interface FinShieldSecurePayProps {
  onSaveAsIncident: (
    incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
  ) => void;
}

type InputTab = 'manual' | 'camera' | 'upload';
type CameraState = 'idle' | 'requesting' | 'active' | 'denied' | 'unavailable' | 'error';

export const FinShieldSecurePay: React.FC<FinShieldSecurePayProps> = ({
  onSaveAsIncident,
}) => {
  // Input state
  const [inputTab, setInputTab] = useState<InputTab>('manual');
  const [upiId, setUpiId] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [amount, setAmount] = useState('');
  const [transactionNote, setTransactionNote] = useState('');
  const [rawQrPaste, setRawQrPaste] = useState('');
  const [parsedQr, setParsedQr] = useState<UpiQrParsedDetails | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  // Camera QR Scanner state
  const [cameraState, setCameraState] = useState<CameraState>('idle');
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanRafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // AI Risk Analysis state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<UpiPaymentRiskAnalysis | null>(null);

  // Payment Decision & Confirmation state
  const [suspiciousReviewChecked1, setSuspiciousReviewChecked1] = useState(false);
  const [suspiciousReviewChecked2, setSuspiciousReviewChecked2] = useState(false);
  const [confirmExecutionChecked, setConfirmExecutionChecked] = useState(false);
  const [executionError, setExecutionError] = useState<string | null>(null);
  const [latestExecutionResult, setLatestExecutionResult] =
    useState<SecurePayTransactionRecord | null>(null);

  // Direct Mobile UPI Intent & Genuine QR Fallback state
  const deviceInfo = useMemo(() => detectUpiIntentDevice(), []);
  const [externalUpiState, setExternalUpiState] = useState<
    'idle' | 'launching' | 'app_opened' | 'app_not_installed' | 'error'
  >('idle');
  const [externalUpiMessage, setExternalUpiMessage] = useState<string | null>(null);
  const [upiQrDataUrl, setUpiQrDataUrl] = useState<string | null>(null);
  const [upiQrError, setUpiQrError] = useState<string | null>(null);
  const [showQrFallbackOnMobile, setShowQrFallbackOnMobile] = useState(false);
  const [copiedUpiField, setCopiedUpiField] = useState<'vpa' | 'uri' | null>(null);
  const upiIntentCleanupRef = useRef<(() => void) | null>(null);

  // Cashfree Sandbox Gateway state (never stores UPI PIN, OTP, password, or card details)
  const [cashfreeConfig, setCashfreeConfig] = useState<CashfreeConfigStatus>({
    configured: false,
    environment: 'sandbox',
  });
  const [cashfreeSdkReady, setCashfreeSdkReady] = useState(false);
  const [cashfreeSdkStatus, setCashfreeSdkStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );
  const [cashfreeSdkError, setCashfreeSdkError] = useState<string | null>(null);
  const cashfreeSdkRef = useRef<CashfreeInstance | null>(null);
  const cashfreeSdkLoadPromiseRef = useRef<Promise<CashfreeInstance> | null>(null);
  const [cfCustomerName, setCfCustomerName] = useState('');
  const [cfCustomerPhone, setCfCustomerPhone] = useState('9876543210');
  const [cfCustomerEmail, setCfCustomerEmail] = useState('');
  const [cfCheckoutMode, setCfCheckoutMode] = useState<'_modal' | '_self'>(() => {
    if (
      typeof window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) &&
      window.self === window.top
    ) {
      return '_self';
    }
    return '_modal';
  });
  const [cashfreePhase, setCashfreePhase] = useState<
    'idle' | 'creating_order' | 'checkout_open' | 'verifying_backend'
  >('idle');
  const [cashfreeError, setCashfreeError] = useState<string | null>(null);
  const [verifyingOrderId, setVerifyingOrderId] = useState<string | null>(null);

  // Saved / Reported Feedback
  const [incidentSaved, setIncidentSaved] = useState(false);
  const [vpaReported, setVpaReported] = useState(false);
  const [reportedDbCount, setReportedDbCount] = useState(() => getReportedUpiDatabase().length);

  // Transaction Tracking & Past UTR Lookup
  const [transactions, setTransactions] = useState<SecurePayTransactionRecord[]>(() =>
    getSecurePayTransactions()
  );
  const [utrQuery, setUtrQuery] = useState('');
  const [utrLookupResult, setUtrLookupResult] = useState<SecurePayTransactionRecord | null>(null);
  const [utrLookupNotice, setUtrLookupNotice] = useState<string | null>(null);
  const [recordPastUtrId, setRecordPastUtrId] = useState('');
  const [recordPastUpiId, setRecordPastUpiId] = useState('');
  const [recordPastAmount, setRecordPastAmount] = useState('');
  const [recordPastStatus, setRecordPastStatus] =
    useState<SecurePayTransactionStatus>('Successful');
  const [recordPastError, setRecordPastError] = useState<string | null>(null);

  // Clean up camera stream on unmount or tab switch
  const stopCamera = () => {
    if (scanRafRef.current !== null) {
      cancelAnimationFrame(scanRafRef.current);
      scanRafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState('idle');
  };

  useEffect(() => {
    return () => {
      stopCamera();
      upiIntentCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (inputTab !== 'camera') {
      stopCamera();
    }
  }, [inputTab]);

  const PENDING_CF_CONTEXT_KEY = 'finshield_cf_pending_context';

  const CASHFREE_SDK_V3_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';

  const initCashfreeSandboxInstance = (): CashfreeInstance | null => {
    if (typeof window === 'undefined' || typeof window.Cashfree !== 'function') {
      return null;
    }
    const instance = window.Cashfree({ mode: 'sandbox' });
    if (!instance || typeof instance.checkout !== 'function') {
      return null;
    }
    cashfreeSdkRef.current = instance;
    setCashfreeSdkReady(true);
    setCashfreeSdkStatus('ready');
    setCashfreeSdkError(null);
    return instance;
  };

  const ensureCashfreeSdk = async (options?: {
    forceReload?: boolean;
  }): Promise<CashfreeInstance> => {
    const forceReload = Boolean(options?.forceReload);

    if (!forceReload && cashfreeSdkRef.current && typeof cashfreeSdkRef.current.checkout === 'function') {
      setCashfreeSdkReady(true);
      setCashfreeSdkStatus('ready');
      setCashfreeSdkError(null);
      return cashfreeSdkRef.current;
    }

    if (!forceReload) {
      const existingInstance = initCashfreeSandboxInstance();
      if (existingInstance) {
        return existingInstance;
      }
      if (cashfreeSdkLoadPromiseRef.current) {
        return cashfreeSdkLoadPromiseRef.current;
      }
    }

    if (typeof document === 'undefined') {
      throw new Error('Cashfree JavaScript Checkout SDK requires a browser environment.');
    }

    if (forceReload) {
      cashfreeSdkRef.current = null;
      cashfreeSdkLoadPromiseRef.current = null;
    }

    setCashfreeSdkStatus('loading');
    setCashfreeSdkReady(false);
    setCashfreeSdkError(null);

    const loadPromise = new Promise<CashfreeInstance>((resolve, reject) => {
      const existingScripts = Array.from(
        document.querySelectorAll<HTMLScriptElement>(
          `script[src^="${CASHFREE_SDK_V3_URL}"]`
        )
      );

      let targetScript: HTMLScriptElement | null = null;

      for (const scriptEl of existingScripts) {
        const status = scriptEl.dataset.cfStatus;
        if (forceReload || status === 'error' || (status === 'loaded' && typeof window.Cashfree !== 'function')) {
          scriptEl.parentNode?.removeChild(scriptEl);
        } else if (!targetScript) {
          targetScript = scriptEl;
        } else {
          scriptEl.parentNode?.removeChild(scriptEl);
        }
      }

      const instanceIfLoaded = initCashfreeSandboxInstance();
      if (instanceIfLoaded) {
        resolve(instanceIfLoaded);
        return;
      }

      if (!targetScript) {
        targetScript = document.createElement('script');
        targetScript.src = forceReload
          ? `${CASHFREE_SDK_V3_URL}?retry=${Date.now()}`
          : CASHFREE_SDK_V3_URL;
        targetScript.async = true;
        targetScript.dataset.cfSdk = 'v3';
        targetScript.dataset.cfStatus = 'loading';
      }

      let settled = false;
      const timeoutId = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        if (targetScript) {
          targetScript.dataset.cfStatus = 'error';
        }
        reject(
          new Error(
            'Timed out while loading the official Cashfree Checkout SDK (https://sdk.cashfree.com/js/v3/cashfree.js). Check network connectivity and click Retry.'
          )
        );
      }, 12000);

      const cleanup = () => {
        window.clearTimeout(timeoutId);
        targetScript?.removeEventListener('load', onLoad);
        targetScript?.removeEventListener('error', onError);
      };

      const onLoad = () => {
        if (settled) return;
        if (targetScript) {
          targetScript.dataset.cfStatus = 'loaded';
        }
        const instance = initCashfreeSandboxInstance();
        settled = true;
        cleanup();
        if (instance) {
          resolve(instance);
        } else {
          if (targetScript) {
            targetScript.dataset.cfStatus = 'error';
          }
          reject(
            new Error(
              'Cashfree SDK script loaded, but window.Cashfree checkout interface was unavailable. Please click Retry.'
            )
          );
        }
      };

      const onError = () => {
        if (settled) return;
        settled = true;
        cleanup();
        if (targetScript) {
          targetScript.dataset.cfStatus = 'error';
        }
        reject(
          new Error(
            'Cashfree JavaScript Checkout SDK could not be loaded from https://sdk.cashfree.com/js/v3/cashfree.js. Check network connectivity or browser blockers and retry.'
          )
        );
      };

      targetScript.addEventListener('load', onLoad, { once: true });
      targetScript.addEventListener('error', onError, { once: true });

      if (!targetScript.parentNode) {
        (document.head || document.body).appendChild(targetScript);
      }

      // Guard against synchronous load completion right as listeners attached
      if (targetScript.dataset.cfStatus === 'loaded' || typeof window.Cashfree === 'function') {
        onLoad();
      } else if (targetScript.dataset.cfStatus === 'error') {
        onError();
      }
    }).catch((err: any) => {
      cashfreeSdkLoadPromiseRef.current = null;
      const msg =
        err?.message ||
        'Cashfree JavaScript Checkout SDK could not be loaded. Check network connectivity and retry.';
      setCashfreeSdkReady(false);
      setCashfreeSdkStatus('error');
      setCashfreeSdkError(msg);
      throw new Error(msg);
    });

    cashfreeSdkLoadPromiseRef.current = loadPromise;
    return loadPromise;
  };

  const handleRetryCashfreeSdk = async () => {
    setCashfreeError(null);
    try {
      await ensureCashfreeSdk({ forceReload: true });
    } catch (err: any) {
      setCashfreeError(
        err?.message ||
          'Cashfree JavaScript Checkout SDK could not be loaded. Check network connectivity and retry.'
      );
    }
  };

  // Initialize Cashfree Sandbox JS SDK & check server credential readiness + handle return_url verification
  useEffect(() => {
    let active = true;

    getCashfreeConfig().then((cfg) => {
      if (active) setCashfreeConfig(cfg);
    });

    // Hydrate server-verified Cashfree transactions from the backend database
    fetchCashfreeTransactions().then((serverTxns) => {
      if (!active || serverTxns.length === 0) return;
      let latestList = getSecurePayTransactions();
      for (const st of [...serverTxns].reverse()) {
        const res = upsertCashfreeTransactionRecord({
          orderId: st.orderId,
          cfOrderId: st.cfOrderId,
          cfPaymentId: st.cfPaymentId,
          upiId: st.upiId,
          recipientName: st.recipientName,
          amount: st.amount,
          currency: st.currency,
          transactionNote: st.transactionNote,
          status: st.status,
          paymentMethod: st.paymentMethod,
          providerMessage: `${st.paymentMessage}${st.webhookVerified ? ' [Webhook HMAC Verified]' : ''}`,
          backendVerified: Boolean(st.serverVerified || st.webhookVerified),
          webhookVerified: st.webhookVerified,
        });
        latestList = res.list;
      }
      setTransactions(latestList);
    });

    ensureCashfreeSdk()
      .then(() => {
        if (active) {
          setCashfreeSdkReady(true);
          setCashfreeSdkStatus('ready');
          setCashfreeSdkError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setCashfreeSdkReady(false);
          setCashfreeSdkStatus('error');
          setCashfreeSdkError(
            err?.message ||
              'Cashfree JavaScript Checkout SDK could not be loaded. Check network connectivity and retry.'
          );
        }
      });

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const returnedOrderId = params.get('cf_order_id');
      if (returnedOrderId && /^[A-Za-z0-9_-]{6,64}$/.test(returnedOrderId.trim())) {
        const cleanOrderId = returnedOrderId.trim();
        params.delete('cf_order_id');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);

        let savedCtx: any = null;
        try {
          const rawCtx = sessionStorage.getItem(PENDING_CF_CONTEXT_KEY);
          if (rawCtx) {
            const parsed = JSON.parse(rawCtx);
            if (parsed?.orderId === cleanOrderId) {
              savedCtx = parsed;
            }
          }
          sessionStorage.removeItem(PENDING_CF_CONTEXT_KEY);
        } catch {
          // ignore storage errors
        }

        setCashfreePhase('verifying_backend');
        verifyCashfreeOrder(cleanOrderId)
          .then((verified) => {
            if (!active) return;
            const { list, record } = upsertCashfreeTransactionRecord({
              orderId: verified.orderId,
              cfOrderId: verified.cfOrderId,
              cfPaymentId: verified.cfPaymentId,
              upiId: savedCtx?.upiId,
              recipientName: savedCtx?.recipientName,
              amount: verified.amount || savedCtx?.amount || 0,
              currency: verified.currency,
              transactionNote: savedCtx?.transactionNote,
              status: verified.status,
              paymentMethod: verified.paymentMethod,
              riskScore: savedCtx?.riskScore,
              verdict: savedCtx?.verdict,
              providerMessage: `${verified.paymentMessage}${verified.webhookVerified ? ' [Webhook HMAC Verified]' : ''}`,
              backendVerified: true,
              webhookVerified: verified.webhookVerified,
            });
            setTransactions(list);
            setLatestExecutionResult(record);
          })
          .catch((err: any) => {
            if (active) {
              setCashfreeError(
                err?.message || 'Unable to verify returned Cashfree order status with the backend.'
              );
            }
          })
          .finally(() => {
            if (active) setCashfreePhase('idle');
          });
      }
    }

    return () => {
      active = false;
    };
  }, []);

  const applyParsedQr = (details: UpiQrParsedDetails) => {
    setParsedQr(details);
    setUpiId(details.upiId);
    setRecipientName(details.recipientName || '');
    if (details.amount) setAmount(details.amount);
    setTransactionNote(details.transactionNote || '');
    setInputError(null);
    setAnalysis(null);
    setAnalysisError(null);
    setLatestExecutionResult(null);
    setIncidentSaved(false);
    setVpaReported(false);
  };

  const startCameraScanner = async () => {
    setCameraMessage(null);
    setInputError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraState('unavailable');
      setCameraMessage(
        'Camera API is not supported in this browser context. Please upload a QR image or enter the UPI ID manually.'
      );
      return;
    }

    setCameraState('requesting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraState('active');

      // Attach stream after React renders <video>
      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        video.play().catch(() => {});

        let lastScanTime = 0;
        const scanFrame = (timestamp: number) => {
          if (!streamRef.current) return;
          if (timestamp - lastScanTime >= 120 && video.readyState >= 2) {
            lastScanTime = timestamp;
            const canvas = canvasRef.current;
            if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const decoded = jsQR(imgData.data, imgData.width, imgData.height);
                if (decoded && decoded.data) {
                  const parsed = parseUpiQrString(decoded.data, 'qr_camera');
                  if (parsed.ok) {
                    stopCamera();
                    applyParsedQr(parsed.data);
                    setInputTab('manual');
                    return;
                  } else {
                    setCameraMessage(parsed.error);
                  }
                }
              }
            }
          }
          scanRafRef.current = requestAnimationFrame(scanFrame);
        };
        scanRafRef.current = requestAnimationFrame(scanFrame);
      });
    } catch (err: any) {
      stopCamera();
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraState('denied');
        setCameraMessage(
          'Camera permission was denied. Enable camera access in your browser site settings, or use "Upload QR Image" / "Manual Entry".'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setCameraState('unavailable');
        setCameraMessage(
          'No camera hardware was detected on this device. Upload a QR screenshot or paste a UPI QR URI instead.'
        );
      } else {
        setCameraState('error');
        setCameraMessage(
          err?.message || 'Unable to access camera. Try uploading a QR image or entering details manually.'
        );
      }
    }
  };

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setInputError(null);
    setCameraMessage(null);

    if (!file.type.startsWith('image/')) {
      setInputError('Please upload a valid image file (PNG, JPG, WebP, or GIF) containing a UPI QR code.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setInputError('QR image exceeds the 10MB file size limit. Please select a smaller image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setInputError('Unable to decode QR image in this browser.');
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height);
        if (!decoded || !decoded.data) {
          setInputError(
            'No readable QR code was detected in that image. Ensure the QR square is clear and cropped cleanly.'
          );
          return;
        }
        const parsed = parseUpiQrString(decoded.data, 'qr_image');
        if (!parsed.ok) {
          setInputError(parsed.error);
          return;
        }
        applyParsedQr(parsed.data);
      };
      img.onerror = () => {
        setInputError('The selected file could not be loaded as an image.');
      };
      img.src = String(reader.result || '');
    };
    reader.onerror = () => {
      setInputError('Failed to read the selected QR image file. Please try another file.');
    };
    reader.readAsDataURL(file);
  };

  const handleParseRawQrUri = (uriToParse: string) => {
    const parsed = parseUpiQrString(uriToParse, 'qr_uri');
    if (!parsed.ok) {
      setInputError(parsed.error);
      return;
    }
    setRawQrPaste(uriToParse);
    applyParsedQr(parsed.data);
  };

  const upiUriResult = useMemo(() => {
    if (!analysis || analysis.paymentBlocked || analysis.verdict === 'High Risk') {
      return null;
    }
    return buildValidatedUpiPaymentUri({
      upiId: analysis.upiId,
      recipientName: analysis.recipientName,
      amount: analysis.amount,
      transactionNote: analysis.transactionNote,
    });
  }, [analysis]);

  useEffect(() => {
    let cancelled = false;
    if (!upiUriResult || !upiUriResult.ok) {
      setUpiQrDataUrl(null);
      setUpiQrError(null);
      return;
    }

    QRCode.toDataURL(upiUriResult.uri, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#040814',
        light: '#ffffff',
      },
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setUpiQrDataUrl(dataUrl);
          setUpiQrError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUpiQrDataUrl(null);
          setUpiQrError(
            'Unable to render QR image in this browser. Copy the UPI ID or UPI payment URI below.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [upiUriResult]);

  const handleAnalyzePayment = async () => {
    setInputError(null);
    setAnalysisError(null);
    setExecutionError(null);
    setLatestExecutionResult(null);
    setSuspiciousReviewChecked1(false);
    setSuspiciousReviewChecked2(false);
    setConfirmExecutionChecked(false);
    setIncidentSaved(false);
    setVpaReported(false);
    upiIntentCleanupRef.current?.();
    setExternalUpiState('idle');
    setExternalUpiMessage(null);
    setShowQrFallbackOnMobile(false);

    const trimmedUpi = upiId.trim();
    if (!isValidUpiId(trimmedUpi)) {
      setInputError('Enter a valid recipient UPI ID (example: merchant@okhdfcbank).');
      return;
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 10000000) {
      setInputError('Enter a valid payment amount between ₹1 and ₹1,00,00,000.');
      return;
    }

    const trimmedRecipientName = recipientName.trim();
    if (trimmedRecipientName) {
      if (trimmedRecipientName.length > 100) {
        setInputError('Recipient name must be 100 characters or fewer.');
        return;
      }
      if (/[<>"'`;\\]/.test(trimmedRecipientName) || !/[a-zA-Z\u0900-\u097F]/.test(trimmedRecipientName)) {
        setInputError(
          'Enter a valid recipient name (letters and standard punctuation only), or leave the field blank.'
        );
        return;
      }
    }

    setIsAnalyzing(true);
    setAnalysis(null);

    try {
      const dbMatch = matchReportedUpiDatabase(trimmedUpi);
      const result = await analyzeUpiPayment({
        upiId: trimmedUpi,
        recipientName: trimmedRecipientName || undefined,
        amount: numericAmount,
        transactionNote: transactionNote.trim() || undefined,
        qrMode: parsedQr?.mode,
        qrSource: parsedQr?.source || 'manual',
        localDatabaseMatch: dbMatch
          ? {
              matched: true,
              reportCount: dbMatch.reportCount,
              reportedReason: dbMatch.reportedReason,
              lastReported: dbMatch.lastReported,
            }
          : { matched: false },
      });
      setAnalysis(result);
    } catch (err: any) {
      setAnalysisError(
        err?.message || 'Unable to complete AI payment risk analysis. Please retry.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleCopyUpiText = async (value: string, field: 'vpa' | 'uri') => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedUpiField(field);
      window.setTimeout(() => {
        setCopiedUpiField((prev) => (prev === field ? null : prev));
      }, 2000);
    } catch {
      setExternalUpiMessage('Clipboard copy was blocked by the browser. Please select and copy the text manually.');
    }
  };

  const handleAndroidUpiLinkClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!analysis || analysis.paymentBlocked || analysis.verdict === 'High Risk') {
      e.preventDefault();
      return;
    }
    setExecutionError(null);

    if (
      analysis.verdict === 'Suspicious' &&
      (!suspiciousReviewChecked1 || !suspiciousReviewChecked2)
    ) {
      e.preventDefault();
      setExecutionError(
        'Please complete both recipient verification acknowledgments before opening a UPI app.'
      );
      return;
    }
    if (!confirmExecutionChecked) {
      e.preventDefault();
      setExecutionError('Please check the explicit payment confirmation box first.');
      return;
    }
    if (!upiUriResult || !upiUriResult.ok) {
      e.preventDefault();
      setExternalUpiState('error');
      setExternalUpiMessage(
        upiUriResult?.error || 'Could not construct a valid UPI payment URI for this recipient.'
      );
      return;
    }
    if (!deviceInfo.supportsDirectUpiIntent) {
      e.preventDefault();
      setExternalUpiState('error');
      setExternalUpiMessage(
        deviceInfo.unsupportedReason ||
          'Direct UPI app intent is only supported on Android mobile browsers.'
      );
      return;
    }

    // Do NOT call e.preventDefault() here — allow Android browser to handle the user-triggered upi://pay link.
    upiIntentCleanupRef.current?.();
    setExternalUpiState('launching');
    setExternalUpiMessage('Requesting Android to open your installed UPI app...');

    let handoffDetected = false;
    const cleanup = () => {
      window.clearTimeout(fallbackTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageLeave);
      window.removeEventListener('blur', onPageLeave);
      upiIntentCleanupRef.current = null;
    };

    const markAppHandoff = () => {
      if (handoffDetected) return;
      handoffDetected = true;
      cleanup();
      setExternalUpiState('app_opened');
      setExternalUpiMessage(
        'Android handed off to an external UPI app. FinShield cannot verify external UPI app outcomes — confirm your 12-digit UTR inside your UPI app and update status below.'
      );

      // Record external intent strictly as Pending & Unverified — NEVER claim success
      const pendingRef = `EXT-PENDING-${Date.now().toString().slice(-6)}`;
      const updatedList = saveSecurePayTransaction({
        utrOrTxnId: pendingRef,
        upiId: analysis.upiId,
        recipientName: upiUriResult.payeeName,
        amount: analysis.amount,
        currency: 'INR',
        transactionNote: analysis.transactionNote,
        status: 'Pending',
        providerMode: 'UPI App Intent (External)',
        riskScore: analysis.riskScore,
        verdict: analysis.verdict,
        providerMessage:
          'Handed off to external Android UPI app (UNVERIFIED by FinShield). Confirm the 12-digit UTR in your UPI app and update the status below.',
        isDemo: false,
        backendVerified: false,
      });
      setTransactions(updatedList);
      setLatestExecutionResult(updatedList[0]);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        markAppHandoff();
      }
    };

    const onPageLeave = () => {
      markAppHandoff();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageLeave);
    window.addEventListener('blur', onPageLeave);

    const fallbackTimer = window.setTimeout(() => {
      if (handoffDetected) return;
      cleanup();
      setExternalUpiState('app_not_installed');
      setShowQrFallbackOnMobile(true);
      setExternalUpiMessage(
        'No installed UPI app responded to the upi://pay link (either no UPI app like Google Pay, PhonePe, Paytm, or BHIM is installed, or your browser/iframe blocked the intent). Use Cashfree Hosted Checkout above, or copy the UPI ID / scan the QR code below.'
      );
    }, 2000);

    upiIntentCleanupRef.current = cleanup;
  };

  const handleLogExternalQrPending = () => {
    if (!analysis || !upiUriResult || !upiUriResult.ok) return;
    setExecutionError(null);

    if (
      analysis.verdict === 'Suspicious' &&
      (!suspiciousReviewChecked1 || !suspiciousReviewChecked2)
    ) {
      setExecutionError(
        'Please complete both recipient verification acknowledgments before logging an external QR payment.'
      );
      return;
    }
    if (!confirmExecutionChecked) {
      setExecutionError('Please check the explicit payment confirmation box first.');
      return;
    }

    const pendingRef = `EXT-QR-${Date.now().toString().slice(-6)}`;
    const updatedList = saveSecurePayTransaction({
      utrOrTxnId: pendingRef,
      upiId: analysis.upiId,
      recipientName: upiUriResult.payeeName,
      amount: analysis.amount,
      currency: 'INR',
      transactionNote: analysis.transactionNote,
      status: 'Pending',
      providerMode: 'External UPI QR (Unverified)',
      riskScore: analysis.riskScore,
      verdict: analysis.verdict,
      providerMessage:
        'User scanned external UPI QR code (UNVERIFIED by FinShield). Confirm your 12-digit UTR in your mobile UPI app and mark the status below.',
      isDemo: false,
      backendVerified: false,
    });
    setTransactions(updatedList);
    setLatestExecutionResult(updatedList[0]);
  };

  const verifyCashfreeOrderOnBackend = async (
    orderId: string,
    context?: {
      upiId?: string;
      recipientName?: string;
      amount?: number;
      transactionNote?: string;
      riskScore?: number;
      verdict?: SecurePayTransactionRecord['verdict'];
    },
    pollIfPending = false
  ) => {
    setVerifyingOrderId(orderId);
    setCashfreeError(null);
    try {
      const maxAttempts = pollIfPending ? 4 : 1;
      let verified = await verifyCashfreeOrder(orderId);

      for (let attempt = 1; attempt < maxAttempts && verified.status === 'Pending'; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        verified = await verifyCashfreeOrder(orderId);
      }

      // Update application state ONLY after backend Cashfree verification responds
      const { list, record } = upsertCashfreeTransactionRecord({
        orderId: verified.orderId,
        cfOrderId: verified.cfOrderId,
        cfPaymentId: verified.cfPaymentId,
        upiId: context?.upiId,
        recipientName: context?.recipientName,
        amount: verified.amount || context?.amount || 0,
        currency: verified.currency || 'INR',
        transactionNote: context?.transactionNote,
        status: verified.status,
        paymentMethod: verified.paymentMethod,
        riskScore: context?.riskScore,
        verdict: context?.verdict,
        providerMessage: `${verified.paymentMessage}${verified.webhookVerified ? ' [Webhook HMAC Verified]' : ''}`,
        backendVerified: true,
        webhookVerified: verified.webhookVerified,
      });
      setTransactions(list);
      setLatestExecutionResult(record);
      return record;
    } catch (err: any) {
      const msg =
        err?.message || 'Failed to verify payment status directly with Cashfree backend.';
      setCashfreeError(msg);
      return null;
    } finally {
      setVerifyingOrderId(null);
    }
  };

  const handlePayWithCashfree = async () => {
    if (!analysis || analysis.paymentBlocked || analysis.verdict === 'High Risk') return;
    setExecutionError(null);
    setCashfreeError(null);

    if (
      analysis.verdict === 'Suspicious' &&
      (!suspiciousReviewChecked1 || !suspiciousReviewChecked2)
    ) {
      setCashfreeError(
        'Please complete both Suspicious Recipient Review checkboxes above before opening Cashfree checkout.'
      );
      return;
    }
    if (!confirmExecutionChecked) {
      setCashfreeError(
        'Please check the payment confirmation checkbox above ("I confirm the recipient UPI ID and amount are accurate") before clicking Pay.'
      );
      return;
    }

    const cleanPhone = cfCustomerPhone.replace(/[\s()-]/g, '').replace(/^(\+91|91)/, '');
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setCashfreeError(
        'Enter a valid 10-digit Indian mobile number (starting with 6-9) for Cashfree sandbox checkout.'
      );
      return;
    }

    setCashfreePhase('creating_order');

    try {
      // Load/verify official Cashfree JS SDK v3 before creating a live order on the backend
      const sdk = await ensureCashfreeSdk({
        forceReload: cashfreeSdkStatus === 'error',
      });

      const dbMatch = matchReportedUpiDatabase(analysis.upiId);
      const orderResp = await createCashfreeOrder({
        upiId: analysis.upiId,
        recipientName: analysis.recipientName,
        amount: analysis.amount,
        transactionNote: analysis.transactionNote,
        verdict: analysis.verdict,
        confirmedByUser: true,
        suspiciousReviewConfirmed:
          analysis.verdict === 'Suspicious'
            ? suspiciousReviewChecked1 && suspiciousReviewChecked2
            : true,
        customerName: cfCustomerName.trim() || undefined,
        customerPhone: cleanPhone,
        customerEmail: cfCustomerEmail.trim() || undefined,
        localDatabaseMatch: dbMatch
          ? {
              matched: true,
              reportCount: dbMatch.reportCount,
              reportedReason: dbMatch.reportedReason,
              lastReported: dbMatch.lastReported,
            }
          : { matched: false },
      });

      const sessionId = orderResp.paymentSessionId || orderResp.payment_session_id;
      if (!sessionId) {
        throw new Error('Backend did not return a valid Cashfree payment_session_id.');
      }

      const orderContext = {
        orderId: orderResp.orderId,
        upiId: analysis.upiId,
        recipientName: analysis.recipientName,
        amount: orderResp.amount,
        transactionNote: analysis.transactionNote,
        riskScore: analysis.riskScore,
        verdict: analysis.verdict,
      };

      try {
        sessionStorage.setItem(PENDING_CF_CONTEXT_KEY, JSON.stringify(orderContext));
      } catch {
        // ignore storage errors
      }

      setCashfreePhase('checkout_open');
      const returnUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}/?cf_order_id=${encodeURIComponent(orderResp.orderId)}`
          : undefined;

      const checkoutResult = await sdk.checkout({
        paymentSessionId: sessionId,
        redirectTarget: cfCheckoutMode,
        ...(returnUrl ? { returnUrl } : {}),
      });

      // If redirected to full Cashfree Hosted Checkout (_self), browser navigation occurs;
      // otherwise verify order status directly with Cashfree backend!
      if (checkoutResult?.redirect && cfCheckoutMode === '_self') {
        return;
      }

      setCashfreePhase('verifying_backend');
      const shouldPoll = !checkoutResult?.error;
      const verifiedRecord = await verifyCashfreeOrderOnBackend(
        orderResp.orderId,
        orderContext,
        shouldPoll
      );

      try {
        sessionStorage.removeItem(PENDING_CF_CONTEXT_KEY);
      } catch {
        // ignore
      }

      if (checkoutResult?.error?.message && verifiedRecord?.status !== 'Successful') {
        setCashfreeError(
          `Cashfree checkout closed (${checkoutResult.error.message}). Backend-verified status: ${verifiedRecord?.status || 'Pending'}.`
        );
      }
    } catch (err: any) {
      setCashfreeError(
        err?.message || 'Unable to initiate Cashfree Sandbox payment. Please check configuration and retry.'
      );
    } finally {
      setCashfreePhase('idle');
    }
  };

  const handleSaveRiskReportToIncidentCenter = () => {
    if (!analysis) return;
    onSaveAsIncident({
      title: `Secure Pay ${analysis.verdict}: ${analysis.upiId} (₹${analysis.amount.toLocaleString('en-IN')})`,
      source: 'FinShield Secure Pay',
      riskLevel: analysis.riskCategory,
      riskScore: analysis.riskScore,
      status: 'New',
      summary: analysis.aiSummary,
      rawDataSnippet: `Recipient VPA: ${analysis.upiId}${analysis.recipientName ? ` | Name: ${analysis.recipientName}` : ''} | Amount: ₹${analysis.amount}${analysis.transactionNote ? ` | Note: ${analysis.transactionNote}` : ''}`,
      detectedIndicators:
        analysis.warnings.length > 0
          ? analysis.warnings.map((w) => `[${w.evidenceSource}] ${w.title}: ${w.explanation}`)
          : ['No automated scam indicators detected (User-initiated audit log)'],
      recommendedActions: analysis.recommendedActions,
    });
    setIncidentSaved(true);
  };

  const handleReportVpaToDb = () => {
    if (!analysis) return;
    const updated = reportSuspiciousUpiId(
      analysis.upiId,
      analysis.warnings[0]?.explanation || analysis.aiSummary
    );
    setReportedDbCount(updated.length);
    setVpaReported(true);
  };

  const handleLookupUtr = (e: React.FormEvent) => {
    e.preventDefault();
    setUtrLookupNotice(null);
    const found = lookupSecurePayTransactionByUtr(utrQuery);
    if (found) {
      setUtrLookupResult(found);
    } else {
      setUtrLookupResult(null);
      setUtrLookupNotice(
        `No tracked payment found matching "${utrQuery.trim()}". Use "Record Past / External Payment" below to log a 12-digit UTR from your UPI app.`
      );
    }
  };

  const handleRecordPastTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    setRecordPastError(null);
    const cleanUtr = recordPastUtrId.trim();
    const cleanVpa = recordPastUpiId.trim();
    const numAmt = Number(recordPastAmount);

    if (!cleanUtr || cleanUtr.length < 6) {
      setRecordPastError('Enter a valid UPI Transaction ID / UTR (at least 6 characters).');
      return;
    }
    if (!isValidUpiId(cleanVpa)) {
      setRecordPastError('Enter a valid recipient UPI ID (example: name@bank).');
      return;
    }
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setRecordPastError('Enter a valid transaction amount.');
      return;
    }

    const updated = saveSecurePayTransaction({
      utrOrTxnId: cleanUtr,
      upiId: cleanVpa,
      amount: numAmt,
      currency: 'INR',
      status: recordPastStatus,
      providerMode: 'Manual UTR Record',
      riskScore: 0,
      verdict: 'Low Risk',
      providerMessage: `User-recorded external UPI reference (${recordPastStatus}).`,
      isDemo: false,
    });
    setTransactions(updated);
    setRecordPastUtrId('');
    setRecordPastUpiId('');
    setRecordPastAmount('');
  };

  const handleUpdatePendingTxStatus = (
    txId: string,
    newStatus: SecurePayTransactionStatus,
    newUtr?: string
  ) => {
    const updated = updateSecurePayTransactionStatus(
      txId,
      newStatus,
      newUtr,
      `User confirmed external UPI app status: ${newStatus}${newUtr ? ` (UTR: ${newUtr})` : ''}.`
    );
    setTransactions(updated);
    if (utrLookupResult?.id === txId) {
      setUtrLookupResult(updated.find((t) => t.id === txId) || null);
    }
  };

  const canProceedSuspicious =
    analysis?.verdict === 'Low Risk' ||
    (analysis?.verdict === 'Suspicious' &&
      suspiciousReviewChecked1 &&
      suspiciousReviewChecked2);

  return (
    <div className="space-y-6">
      {/* Secure Pay Hero Banner */}
      <div className="rounded-2xl border border-cyan-500/40 bg-gradient-to-r from-[#071631] via-[#091229] to-[#140d2b] p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40">
              <QrCode className="h-7 w-7" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-mono uppercase tracking-widest text-cyan-300 font-bold">
                  FinShield Secure Pay
                </span>
                <span className="rounded-md bg-purple-950/70 border border-purple-500/40 px-2 py-0.5 text-[11px] font-mono font-bold text-purple-200">
                  AI Payment Protection
                </span>
                <span className="rounded-md bg-slate-900 border border-slate-700 px-2 py-0.5 text-[11px] font-mono text-slate-300">
                  {reportedDbCount} Flagged VPAs Indexed
                </span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-white mt-1 tracking-tight">
                AI-Powered UPI QR Scanner & Pre-Payment Risk Firewall
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-3xl">
                Scan a UPI QR code or enter a recipient UPI ID to verify payment details, check against reported scam VPAs, score risk before you pay, and launch supported UPI apps safely without ever entering your UPI PIN inside FinShield.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2 text-xs font-mono font-semibold text-emerald-300 shrink-0">
            <Lock className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>Zero UPI PIN Collection</span>
          </div>
        </div>
      </div>

      {/* Main Split: Payment Input + Risk Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 5 Cols: Payment Input (Camera QR / Upload QR / Manual) */}
        <HolographicPanel
          title="1. Payment Input & QR Verification"
          subtitle="Scan a QR code, upload a QR screenshot, or enter UPI details"
          icon={<Camera className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
          className="lg:col-span-5"
        >
          <div className="space-y-4">
            {/* Input Mode Selector */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#050a17] p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => setInputTab('manual')}
                className={`rounded-lg py-2 px-2 text-xs font-mono font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  inputTab === 'manual'
                    ? 'bg-cyan-500 text-slate-950 shadow-md'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <IndianRupee className="h-3.5 w-3.5" />
                <span>Manual / URI</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputTab('camera');
                  startCameraScanner();
                }}
                className={`rounded-lg py-2 px-2 text-xs font-mono font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  inputTab === 'camera'
                    ? 'bg-cyan-500 text-slate-950 shadow-md'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Camera QR</span>
              </button>
              <button
                type="button"
                onClick={() => setInputTab('upload')}
                className={`rounded-lg py-2 px-2 text-xs font-mono font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  inputTab === 'upload'
                    ? 'bg-cyan-500 text-slate-950 shadow-md'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>QR Image</span>
              </button>
            </div>

            {/* Camera Live Scanner Panel */}
            {inputTab === 'camera' && (
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-4 space-y-3">
                {cameraState === 'requesting' && (
                  <div className="h-56 flex flex-col items-center justify-center gap-3 text-center">
                    <Loader2 className="h-8 w-8 text-cyan-400 animate-spin" />
                    <div className="text-sm font-bold text-white">Requesting Camera Permission...</div>
                    <p className="text-xs text-slate-400">
                      Allow camera access in your browser prompt to scan a UPI QR code.
                    </p>
                  </div>
                )}

                {cameraState === 'active' && (
                  <div className="space-y-3">
                    <div className="relative rounded-xl overflow-hidden border border-cyan-500/40 bg-black aspect-video flex items-center justify-center">
                      <video
                        ref={videoRef}
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                      <canvas ref={canvasRef} className="hidden" />
                      {/* Viewfinder Framing Guide */}
                      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                        <div className="w-40 h-40 border-2 border-cyan-400/80 rounded-2xl shadow-[0_0_25px_rgba(6,182,212,0.35)]" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-cyan-300">
                        Point camera at a UPI QR code...
                      </span>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-mono font-bold text-slate-200 hover:text-white cursor-pointer"
                      >
                        Stop Camera
                      </button>
                    </div>
                  </div>
                )}

                {(cameraState === 'denied' ||
                  cameraState === 'unavailable' ||
                  cameraState === 'error') && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-4 text-center space-y-3">
                    <CameraOff className="h-9 w-9 text-rose-400 mx-auto" />
                    <div className="text-sm font-bold text-white">
                      {cameraState === 'denied'
                        ? 'Camera Permission Denied'
                        : cameraState === 'unavailable'
                          ? 'No Camera Available'
                          : 'Camera Error'}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{cameraMessage}</p>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={startCameraScanner}
                        className="rounded-lg border border-cyan-500/50 bg-cyan-950/60 px-3 py-1.5 text-xs font-bold text-cyan-300 hover:text-white cursor-pointer flex items-center gap-1"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Retry Camera</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputTab('upload')}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:text-white cursor-pointer"
                      >
                        Upload QR Image Instead
                      </button>
                    </div>
                  </div>
                )}

                {cameraState === 'idle' && (
                  <div className="h-44 flex flex-col items-center justify-center gap-3 text-center">
                    <Camera className="h-9 w-9 text-cyan-400" />
                    <p className="text-xs text-slate-300">Camera standby.</p>
                    <ThreeDButton variant="primary" size="sm" onClick={startCameraScanner}>
                      Start QR Camera
                    </ThreeDButton>
                  </div>
                )}

                {cameraMessage && cameraState === 'active' && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-2.5 text-xs text-amber-200">
                    {cameraMessage}
                  </div>
                )}
              </div>
            )}

            {/* Upload QR Image Panel */}
            {inputTab === 'upload' && (
              <div className="rounded-xl border border-dashed border-cyan-500/40 bg-[#050a17] p-5 text-center space-y-3">
                <Upload className="h-8 w-8 text-cyan-400 mx-auto" />
                <div>
                  <div className="text-sm font-bold text-white">Upload UPI QR Code Image</div>
                  <p className="text-xs text-slate-400 mt-1">
                    Select a PNG, JPG, or WebP screenshot containing a UPI QR code to extract recipient details locally.
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleQrImageUpload}
                  className="hidden"
                />
                <ThreeDButton
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose QR Image File
                </ThreeDButton>
              </div>
            )}

            {/* Sample QR Test Presets & Raw UPI URI Parser */}
            <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-3.5 space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-bold">
                Quick-Load Sample QR Payloads (Test Scenarios)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_UPI_QR_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleParseRawQrUri(preset.uri)}
                    className="rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={rawQrPaste}
                  onChange={(e) => setRawQrPaste(e.target.value)}
                  placeholder="Or paste raw QR string: upi://pay?pa=..."
                  className="flex-1 rounded-lg border border-slate-700 bg-[#040814] px-3 py-1.5 text-xs font-mono text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleParseRawQrUri(rawQrPaste)}
                  className="rounded-lg border border-cyan-500/40 bg-cyan-950/60 px-3 py-1.5 text-xs font-mono font-bold text-cyan-300 hover:text-white cursor-pointer shrink-0"
                >
                  Parse URI
                </button>
              </div>
            </div>

            {/* Extracted QR Verification Badge */}
            {parsedQr && (
              <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/25 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-cyan-300 uppercase flex items-center gap-1.5">
                    <QrCode className="h-3.5 w-3.5" />
                    Extracted QR Details — Verify Before Scan
                  </span>
                  <button
                    type="button"
                    onClick={() => setParsedQr(null)}
                    className="text-[11px] font-mono text-slate-400 hover:text-white cursor-pointer"
                  >
                    Clear QR tag
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-400 block">Extracted VPA (pa):</span>
                    <span className="font-mono font-bold text-white break-all">{parsedQr.upiId}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Payee Name (pn):</span>
                    <span className="font-semibold text-white">
                      {parsedQr.recipientName || 'Not embedded in QR'}
                    </span>
                  </div>
                  {parsedQr.merchantCode && (
                    <div>
                      <span className="text-slate-400 block">Merchant Code (mc):</span>
                      <span className="font-mono text-slate-200">{parsedQr.merchantCode}</span>
                    </div>
                  )}
                  {parsedQr.mode && (
                    <div>
                      <span className="text-slate-400 block">QR Mode Flag:</span>
                      <span className="font-mono text-amber-300">{parsedQr.mode}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Verified / Editable Payment Form */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-300 mb-1">
                  Recipient UPI ID (VPA) *
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => {
                    setUpiId(e.target.value);
                    setAnalysis(null);
                  }}
                  placeholder="e.g. merchant@okhdfcbank"
                  className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-300 mb-1">
                    Amount (INR ₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      setAnalysis(null);
                    }}
                    placeholder="e.g. 450"
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-mono font-bold uppercase text-slate-300 mb-1">
                    Recipient Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => {
                      setRecipientName(e.target.value);
                      setAnalysis(null);
                    }}
                    placeholder="From QR or label"
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-300 mb-1">
                  Payment Note / Purpose (Optional)
                </label>
                <input
                  type="text"
                  value={transactionNote}
                  onChange={(e) => {
                    setTransactionNote(e.target.value);
                    setAnalysis(null);
                  }}
                  placeholder="e.g. Coffee invoice, Refund claim, Electricity bill"
                  className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            {inputError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{inputError}</span>
              </div>
            )}

            <ThreeDButton
              variant="primary"
              size="md"
              className="w-full"
              onClick={handleAnalyzePayment}
              disabled={isAnalyzing}
              icon={
                isAnalyzing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )
              }
            >
              {isAnalyzing ? 'Analyzing UPI Risk with Gemini AI...' : 'Analyze Payment Risk'}
            </ThreeDButton>
          </div>
        </HolographicPanel>

        {/* Right 7 Cols: AI Payment Risk Analysis, Decision & Secure Execution */}
        <HolographicPanel
          title="2. AI Payment Risk Analysis & Secure Pay Decision"
          subtitle="Database verification, AI anomaly scoring, and protected execution gate"
          icon={<ShieldCheck className="h-5 w-5 text-purple-400" />}
          glow="purple"
          className="lg:col-span-7"
          headerAction={
            analysis && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReportVpaToDb}
                  disabled={vpaReported}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-mono font-bold flex items-center gap-1 cursor-pointer ${
                    vpaReported
                      ? 'border-amber-500/40 bg-amber-950/40 text-amber-300'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-rose-400 hover:text-rose-300'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{vpaReported ? 'VPA Flagged' : 'Report VPA'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveRiskReportToIncidentCenter}
                  disabled={incidentSaved}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-mono font-bold flex items-center gap-1 cursor-pointer ${
                    incidentSaved
                      ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                      : 'border-cyan-500/40 bg-cyan-950/40 text-cyan-300 hover:text-white'
                  }`}
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  <span>{incidentSaved ? 'Saved to Incidents' : 'Save Incident'}</span>
                </button>
              </div>
            )
          }
        >
          {/* Cashfree Return / Backend Verification Status Banner (shown even on redirect reload) */}
          {cashfreePhase === 'verifying_backend' && !analysis && (
            <div className="mb-4 rounded-xl border border-cyan-500/40 bg-cyan-950/25 p-4 flex items-center gap-3 text-sm text-cyan-200">
              <Loader2 className="h-5 w-5 text-cyan-400 animate-spin shrink-0" />
              <span>Verifying Cashfree Sandbox payment status directly with backend...</span>
            </div>
          )}

          {!analysis && latestExecutionResult && latestExecutionResult.providerMode === 'Cashfree Test Gateway' && (
            <div
              className={`mb-5 rounded-2xl border p-4 space-y-2 ${
                latestExecutionResult.status === 'Successful'
                  ? 'border-emerald-500/60 bg-emerald-950/35 text-emerald-100'
                  : latestExecutionResult.status === 'Pending'
                    ? 'border-amber-500/60 bg-amber-950/35 text-amber-100'
                    : 'border-rose-500/60 bg-rose-950/35 text-rose-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-sm sm:text-base">
                  {latestExecutionResult.status === 'Successful' ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                  ) : latestExecutionResult.status === 'Pending' ? (
                    <Clock className="h-5 w-5 text-amber-400 shrink-0" />
                  ) : (
                    <XCircle className="h-5 w-5 text-rose-400 shrink-0" />
                  )}
                  <span>
                    {latestExecutionResult.status === 'Successful'
                      ? 'Payment Successful — Verified by Cashfree Backend'
                      : latestExecutionResult.status === 'Failed'
                        ? 'Payment Failed — Verified by Cashfree Backend'
                        : 'Payment Pending — Awaiting Cashfree Confirmation'}
                  </span>
                </div>
                <span className="text-xs font-mono font-bold">
                  ₹{latestExecutionResult.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} INR
                </span>
              </div>
              <p className="text-xs leading-relaxed opacity-90">
                {latestExecutionResult.providerMessage}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono pt-1">
                <span>
                  Order: {latestExecutionResult.cashfreeOrderId || latestExecutionResult.utrOrTxnId}
                  {latestExecutionResult.cfPaymentId ? ` · Payment ID: ${latestExecutionResult.cfPaymentId}` : ''}
                </span>
                {latestExecutionResult.cashfreeOrderId && (
                  <button
                    type="button"
                    onClick={() => verifyCashfreeOrderOnBackend(latestExecutionResult.cashfreeOrderId!)}
                    disabled={verifyingOrderId === latestExecutionResult.cashfreeOrderId}
                    className="rounded border border-current/40 px-2.5 py-1 hover:bg-white/10 cursor-pointer flex items-center gap-1"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Re-verify with Cashfree</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Loading State */}
          {isAnalyzing && (
            <div className="h-80 flex flex-col items-center justify-center gap-4 text-center">
              <Loader2 className="h-10 w-10 text-cyan-400 animate-spin" />
              <div className="text-base font-bold text-white">
                Scanning UPI ID & Payment Context...
              </div>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md">
                Checking FinShield reported scam database, validating PSP handle syntax, and running Gemini AI fraud pattern evaluation.
              </p>
            </div>
          )}

          {/* Error State */}
          {!isAnalyzing && analysisError && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-950/30 p-5 space-y-3">
              <div className="flex items-start gap-3">
                <XCircle className="h-6 w-6 text-rose-400 shrink-0" />
                <div>
                  <h4 className="font-bold text-white text-base">
                    AI Payment Analysis Could Not Complete
                  </h4>
                  <p className="text-sm text-rose-200 mt-1">{analysisError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleAnalyzePayment}
                className="rounded-lg border border-rose-400/50 bg-rose-900/40 px-4 py-2 text-xs font-mono font-bold text-white hover:bg-rose-900/60 cursor-pointer"
              >
                Retry Risk Analysis
              </button>
            </div>
          )}

          {/* Empty State */}
          {!isAnalyzing && !analysisError && !analysis && (
            <div className="h-80 flex flex-col items-center justify-center gap-3 text-center px-4">
              <div className="h-14 w-14 rounded-2xl border border-slate-800 bg-[#050a17] flex items-center justify-center text-cyan-400">
                <ShieldCheck className="h-7 w-7" />
              </div>
              <div className="text-base font-bold text-white">
                Ready for Pre-Payment Risk Screening
              </div>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md leading-relaxed">
                Scan a UPI QR code, pick a test QR payload, or type a recipient UPI ID and amount on the left to inspect risk before paying.
              </p>
            </div>
          )}

          {/* Full Analysis & Decision Report */}
          {!isAnalyzing && analysis && (
            <div className="space-y-5">
              {/* Top Verdict + 3D Risk Gauge */}
              <div
                className={`rounded-2xl border p-5 ${
                  analysis.verdict === 'High Risk'
                    ? 'border-rose-500/60 bg-rose-950/25'
                    : analysis.verdict === 'Suspicious'
                      ? 'border-amber-500/60 bg-amber-950/25'
                      : 'border-emerald-500/50 bg-emerald-950/20'
                }`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                  <div className="sm:col-span-4 flex justify-center">
                    <RiskGauge3D
                      score={analysis.riskScore}
                      level={analysis.riskCategory}
                      size={170}
                      label="Payment Risk"
                    />
                  </div>

                  <div className="sm:col-span-8 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-3 py-1 rounded-lg text-xs font-mono font-black uppercase tracking-wider border ${
                          analysis.verdict === 'High Risk'
                            ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                            : analysis.verdict === 'Suspicious'
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        }`}
                      >
                        {analysis.paymentBlocked || analysis.verdict === 'High Risk'
                          ? 'PAYMENT BLOCKED — HIGH RISK'
                          : analysis.verdict === 'Suspicious'
                            ? 'SUSPICIOUS — UNVERIFIED RECIPIENT'
                            : 'LOW RISK — UNVERIFIED RECIPIENT'}
                      </span>
                      <RiskBadge level={analysis.riskCategory} score={analysis.riskScore} />
                    </div>

                    <div className="text-sm font-mono text-white font-bold">
                      {analysis.upiId}{' '}
                      <span className="text-slate-400 font-normal">
                        ({analysis.recipientName ? `${analysis.recipientName} — unverified` : 'Unverified Recipient'}) · ₹
                        {analysis.amount.toLocaleString('en-IN')}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {analysis.aiSummary}
                    </p>

                    <div className="rounded-lg border border-slate-700/80 bg-[#050a17]/90 px-3 py-2 text-[11px] text-slate-300 flex items-start gap-2">
                      <Info className="h-3.5 w-3.5 text-cyan-400 shrink-0 mt-0.5" />
                      <span>{analysis.unreportedDisclaimer}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Exact Risk Score Explanation Breakdown */}
              {analysis.scoreBreakdown && analysis.scoreBreakdown.length > 0 && (
                <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-purple-300">
                      Why This Risk Score Was Assigned ({analysis.riskScore} / 100)
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      Exact additive breakdown
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {analysis.scoreBreakdown.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 flex items-start justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-bold text-white">{item.factor}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{item.reason}</div>
                        </div>
                        <span className="font-mono font-bold text-cyan-300 shrink-0">
                          +{item.points}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Verified Information vs Unverified Information vs Suspicious Indicators */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-4 space-y-2.5">
                  <div className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                    <BadgeCheck className="h-4 w-4" />
                    <span>Verified Information (Local Checks Only)</span>
                  </div>
                  <ul className="space-y-2">
                    {(analysis.verifiedInformation.length > 0
                      ? analysis.verifiedInformation
                      : analysis.verifiedFacts
                    ).map((fact, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-slate-300 flex items-start gap-2 leading-relaxed"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 mt-1.5 shrink-0" />
                        <span>{fact}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-amber-500/35 bg-[#060c1d] p-4 space-y-2.5">
                  <div className="text-xs font-mono font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" />
                    <span>Unverified Information</span>
                  </div>
                  <ul className="space-y-2">
                    {analysis.unverifiedInformation.map((item, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-amber-100/90 flex items-start gap-2 leading-relaxed"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-400 mt-1.5 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-4 space-y-2.5">
                <div className="text-xs font-mono font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4" />
                  <span>Suspicious Indicators &amp; Recipient Warnings ({analysis.warnings.length})</span>
                </div>
                {analysis.warnings.length === 0 ? (
                  <div className="text-xs text-slate-300 leading-relaxed">
                    No active fraud database matches detected. Recipient identity remains unverified—confirm the bank-registered name in your UPI app.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {analysis.warnings.map((w, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">{w.title}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 shrink-0">
                            {w.evidenceSource}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 leading-relaxed">
                          {w.explanation}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* PAYMENT DECISION GATE */}
              {analysis.paymentBlocked || analysis.verdict === 'High Risk' ? (
                <div className="rounded-2xl border-2 border-rose-500/70 bg-rose-950/35 p-5 space-y-3">
                  <div className="flex items-start gap-3">
                    <Ban className="h-7 w-7 text-rose-400 shrink-0" />
                    <div>
                      <h4 className="text-base sm:text-lg font-black text-white">
                        Payment Blocked by FinShield Secure Pay
                      </h4>
                      <p className="text-xs sm:text-sm text-rose-200 mt-1 leading-relaxed">
                        Initiating a payment to <strong>{analysis.upiId}</strong> is disabled inside FinShield due to high-risk fraud indicators or fraud database matches. Do not proceed or share your UPI PIN.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <ThreeDButton
                      variant="danger"
                      size="sm"
                      onClick={handleSaveRiskReportToIncidentCenter}
                      disabled={incidentSaved}
                    >
                      {incidentSaved ? 'Logged to Incident Center ✓' : 'Log Threat to Incident Center'}
                    </ThreeDButton>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-cyan-500/40 bg-[#060c1d] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <div className="text-xs font-mono uppercase tracking-wider text-cyan-400 font-bold">
                        Recipient & Amount Confirmation
                      </div>
                      <h4 className="text-base font-bold text-white mt-0.5">
                        Confirm Payment Target Before Leaving FinShield
                      </h4>
                    </div>
                    <span className="text-[11px] font-mono text-emerald-300 bg-emerald-950/40 border border-emerald-500/40 px-2.5 py-1 rounded-lg">
                      No UPI PIN Requested Here
                    </span>
                  </div>

                  {/* Confirmation Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-800 bg-[#040814] p-3.5 text-xs">
                    <div>
                      <span className="text-slate-400 block">Recipient Name (Unverified)</span>
                      <span className="font-bold text-white text-sm">
                        {analysis.recipientName || 'Not Provided (Unverified)'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Recipient UPI ID</span>
                      <span className="font-mono font-bold text-cyan-300 text-sm break-all">
                        {analysis.upiId}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Transfer Amount</span>
                      <span className="font-mono font-black text-white text-base">
                        ₹{analysis.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>

                  {/* Mandatory Suspicious Review Checkboxes */}
                  {analysis.verdict === 'Suspicious' && (
                    <div className="rounded-xl border border-amber-500/50 bg-amber-950/25 p-3.5 space-y-2.5">
                      <div className="text-xs font-mono font-bold text-amber-300 uppercase">
                        Suspicious Recipient Review Required
                      </div>
                      <button
                        type="button"
                        onClick={() => setSuspiciousReviewChecked1((v) => !v)}
                        className="w-full text-left flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer"
                      >
                        {suspiciousReviewChecked1 ? (
                          <CheckSquare className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                        )}
                        <span>
                          I have independently verified the recipient&apos;s identity and understand this payment carries elevated risk indicators.
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSuspiciousReviewChecked2((v) => !v)}
                        className="w-full text-left flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer"
                      >
                        {suspiciousReviewChecked2 ? (
                          <CheckSquare className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                        )}
                        <span>
                          I confirm I am intentionally SENDING money (not scanning a QR or approving a payment to receive a refund or prize).
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Explicit Execution Confirmation */}
                  <button
                    type="button"
                    onClick={() => setConfirmExecutionChecked((v) => !v)}
                    className="w-full text-left flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-200 cursor-pointer"
                  >
                    {confirmExecutionChecked ? (
                      <CheckSquare className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                    )}
                    <span>
                      I confirm the recipient UPI ID (<strong>{analysis.upiId}</strong>) and amount (
                      <strong>₹{analysis.amount.toLocaleString('en-IN')}</strong>) are accurate. I understand FinShield never handles my UPI PIN or bank funds directly.
                    </span>
                  </button>

                  {executionError && (
                    <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-2.5 text-xs text-rose-200">
                      {executionError}
                    </div>
                  )}

                  {/* Supported UPI App Handoff + Cashfree Test Gateway + Clearly Labelled Demo Sandbox */}
                  <div className="space-y-3">
                    {/* Cashfree Payment Gateway (TEST Sandbox) */}
                    <div className="rounded-xl border border-cyan-500/45 bg-gradient-to-br from-[#06142a] via-[#071124] to-[#0b132b] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CreditCard className="h-4 w-4 text-cyan-400" />
                          <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300">
                            Primary Verified Flow · Cashfree Hosted Checkout (TEST Sandbox)
                          </span>
                        </div>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-mono font-bold border ${
                            cashfreeConfig.configured
                              ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                              : 'border-amber-500/40 bg-amber-950/50 text-amber-300'
                          }`}
                        >
                          {cashfreeConfig.configured
                            ? 'Sandbox Ready (Backend Verified)'
                            : 'Secrets Required in Settings'}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        Opens Cashfree&apos;s official Hosted Checkout in <strong>TEST Environment</strong> using a server-generated Payment Session ID. Supports UPI apps (Google Pay, PhonePe, Paytm, BHIM via mobile app handoff or UPI ID/QR such as <code className="text-cyan-300">testsuccess@gocash</code>, <code className="text-rose-300">testfailure@gocash</code>, <code className="text-amber-300">testpending@gocash</code>). Never collects UPI PIN, OTP, or passwords on FinShield.
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                            Payer Name (Optional)
                          </label>
                          <input
                            type="text"
                            value={cfCustomerName}
                            onChange={(e) => setCfCustomerName(e.target.value)}
                            placeholder="Sandbox Payer"
                            className="w-full rounded-lg border border-slate-700 bg-[#040814] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                            Mobile Number (10-digit) *
                          </label>
                          <input
                            type="tel"
                            value={cfCustomerPhone}
                            onChange={(e) => setCfCustomerPhone(e.target.value)}
                            placeholder="9876543210"
                            maxLength={14}
                            className="w-full rounded-lg border border-slate-700 bg-[#040814] px-2.5 py-1.5 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                            Email (Optional)
                          </label>
                          <input
                            type="email"
                            value={cfCustomerEmail}
                            onChange={(e) => setCfCustomerEmail(e.target.value)}
                            placeholder="payer@example.com"
                            className="w-full rounded-lg border border-slate-700 bg-[#040814] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Checkout presentation selector (Modal vs Full Hosted Page for mobile UPI apps) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#040814] px-3 py-2">
                        <span className="text-[11px] font-mono text-slate-300">
                          Checkout Mode:
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCfCheckoutMode('_modal')}
                            className={`rounded px-2.5 py-1 text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                              cfCheckoutMode === '_modal'
                                ? 'bg-cyan-500 text-slate-950'
                                : 'bg-slate-900 text-slate-300 hover:text-white'
                            }`}
                          >
                            Hosted Modal
                          </button>
                          <button
                            type="button"
                            onClick={() => setCfCheckoutMode('_self')}
                            className={`rounded px-2.5 py-1 text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                              cfCheckoutMode === '_self'
                                ? 'bg-cyan-500 text-slate-950'
                                : 'bg-slate-900 text-slate-300 hover:text-white'
                            }`}
                          >
                            Full Hosted Page (Mobile UPI)
                          </button>
                        </div>
                      </div>

                      {(cashfreeError || cashfreeSdkStatus === 'error') && (
                        <div className="rounded-lg border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                            <span>{cashfreeError || cashfreeSdkError}</span>
                          </div>
                          {cashfreeSdkStatus === 'error' && (
                            <button
                              type="button"
                              onClick={handleRetryCashfreeSdk}
                              disabled={cashfreePhase !== 'idle'}
                              className="rounded-lg border border-rose-400/50 bg-rose-900/50 px-3 py-1.5 text-[11px] font-mono font-bold text-white hover:bg-rose-800/70 transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>Retry SDK</span>
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
                          {cashfreeSdkStatus === 'loading' && (
                            <Loader2 className="h-3 w-3 animate-spin text-cyan-400 shrink-0" />
                          )}
                          <span>
                            {cashfreeSdkReady
                              ? 'Cashfree JS SDK v3 (Test Mode) ready · Zero PIN/OTP/card collection'
                              : cashfreeSdkStatus === 'loading'
                                ? 'Loading Cashfree JS SDK v3 (Test Mode)...'
                                : 'Cashfree JS SDK v3 failed to load · Click Retry SDK or Pay Now to reload'}
                          </span>
                          {cashfreeSdkStatus === 'error' && (
                            <button
                              type="button"
                              onClick={handleRetryCashfreeSdk}
                              disabled={cashfreePhase !== 'idle'}
                              className="text-cyan-300 hover:text-white underline underline-offset-2 cursor-pointer"
                            >
                              Retry
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={handlePayWithCashfree}
                          disabled={cashfreePhase !== 'idle'}
                          className={`rounded-xl border border-cyan-400/70 bg-gradient-to-r from-cyan-500 via-sky-500 to-blue-600 px-5 py-2.5 text-xs sm:text-sm font-black text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center justify-center gap-2 ${
                            !canProceedSuspicious || !confirmExecutionChecked ? 'opacity-80' : ''
                          }`}
                        >
                          {cashfreePhase !== 'idle' ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CreditCard className="h-4 w-4" />
                          )}
                          <span>
                            {cashfreePhase === 'creating_order'
                              ? 'Creating Cashfree Order...'
                              : cashfreePhase === 'checkout_open'
                                ? 'Cashfree Checkout Open...'
                                : cashfreePhase === 'verifying_backend'
                                  ? 'Verifying with Cashfree Backend...'
                                  : `Pay Now — ₹${analysis.amount.toLocaleString('en-IN')} (Cashfree Test)`}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Secondary Option: Direct Mobile UPI App Intent / Desktop QR Alternative (External · Unverified) */}
                    <div className="rounded-xl border border-slate-800 bg-[#050a17] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {deviceInfo.supportsDirectUpiIntent ? (
                            <Smartphone className="h-4 w-4 text-slate-300" />
                          ) : (
                            <Monitor className="h-4 w-4 text-slate-300" />
                          )}
                          <span className="text-xs font-bold text-white">
                            {deviceInfo.platform === 'android'
                              ? 'Direct Mobile UPI App Intent (Google Pay / PhonePe / Paytm)'
                              : deviceInfo.platform === 'ios'
                                ? 'External UPI Payment (iOS QR / Copy Fallback)'
                                : 'External UPI Payment — Scan QR on Mobile'}
                          </span>
                        </div>
                        <span className="rounded-md border border-amber-500/35 bg-amber-950/40 px-2 py-0.5 text-[10px] font-mono font-bold text-amber-200">
                          External · Unverified by FinShield
                        </span>
                      </div>

                      {deviceInfo.supportsDirectUpiIntent ? (
                        <div className="space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="text-xs text-slate-400 leading-relaxed">
                              Launches an installed Android UPI app via <code className="text-cyan-300">upi://pay</code> using your confirmed payee VPA, payee name, and amount. External UPI apps do not report outcomes back to FinShield—use <strong>Cashfree Hosted Checkout</strong> above for verified checkout.
                            </div>

                            {canProceedSuspicious && confirmExecutionChecked && upiUriResult?.ok ? (
                              <a
                                href={upiUriResult.uri}
                                onClick={handleAndroidUpiLinkClick}
                                className="rounded-xl border border-slate-600 bg-slate-900/90 hover:border-cyan-400 px-4 py-2.5 text-xs font-bold text-white shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 shrink-0"
                              >
                                {externalUpiState === 'launching' ? (
                                  <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                                ) : (
                                  <ArrowUpRight className="h-4 w-4 text-cyan-400" />
                                )}
                                <span>
                                  {externalUpiState === 'launching'
                                    ? 'Opening UPI App...'
                                    : 'Open Installed UPI App'}
                                </span>
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!canProceedSuspicious) {
                                    setExecutionError(
                                      'Please complete both recipient verification acknowledgments before opening a UPI app.'
                                    );
                                  } else if (!confirmExecutionChecked) {
                                    setExecutionError(
                                      'Please check the payment confirmation checkbox above before continuing.'
                                    );
                                  } else if (upiUriResult && !upiUriResult.ok) {
                                    setExternalUpiState('error');
                                    setExternalUpiMessage(upiUriResult.error);
                                  }
                                }}
                                className="rounded-xl border border-slate-700 bg-slate-900/60 px-4 py-2.5 text-xs font-bold text-slate-400 cursor-not-allowed flex items-center justify-center gap-2 shrink-0 opacity-65"
                              >
                                <span>Open Installed UPI App</span>
                                <ArrowUpRight className="h-4 w-4" />
                              </button>
                            )}
                          </div>

                          {deviceInfo.isInIframe && externalUpiState === 'idle' && (
                            <div className="rounded-lg border border-slate-800 bg-[#040814] px-3 py-2 text-[11px] text-slate-400">
                              Embedded preview notice: if your browser restricts custom <code className="text-cyan-300">upi://pay</code> links inside frames, FinShield will automatically show the QR code &amp; copyable URI fallback.
                            </div>
                          )}

                          {externalUpiMessage && (
                            <div
                              className={`rounded-lg border p-3 text-xs flex items-start gap-2 ${
                                externalUpiState === 'app_opened'
                                  ? 'border-amber-500/45 bg-amber-950/30 text-amber-100'
                                  : externalUpiState === 'launching'
                                    ? 'border-cyan-500/40 bg-cyan-950/25 text-cyan-200'
                                    : 'border-rose-500/45 bg-rose-950/30 text-rose-200'
                              }`}
                            >
                              {externalUpiState === 'app_opened' ? (
                                <Clock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                              ) : externalUpiState === 'launching' ? (
                                <Loader2 className="h-4 w-4 text-cyan-400 animate-spin shrink-0 mt-0.5" />
                              ) : (
                                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                              )}
                              <span>{externalUpiMessage}</span>
                            </div>
                          )}

                          {canProceedSuspicious && confirmExecutionChecked && (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setShowQrFallbackOnMobile((v) => !v)}
                                className="text-[11px] font-mono text-cyan-300 hover:text-white underline underline-offset-2 cursor-pointer"
                              >
                                {showQrFallbackOnMobile
                                  ? 'Hide Scan-to-Pay QR & Copy Options'
                                  : 'Pay from another phone? Show Scan-to-Pay QR & Copy URI'}
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-lg border border-slate-800 bg-[#040814] p-3 text-xs text-slate-300 flex items-start gap-2.5">
                          <Info className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <div className="font-bold text-white">
                              {deviceInfo.platform === 'ios'
                                ? 'Generic UPI App Intent Unsupported on iOS Browsers'
                                : 'Desktop Browser Detected — Use Cashfree Above or Scan QR on Your Phone'}
                            </div>
                            <p className="text-[11px] text-slate-400 leading-relaxed">
                              {deviceInfo.unsupportedReason}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Genuine Scannable UPI QR & Copy Alternative (shown automatically on Desktop/iOS, or on Android fallback/toggle) */}
                      {(!deviceInfo.supportsDirectUpiIntent || showQrFallbackOnMobile) && (
                        <>
                          {!canProceedSuspicious || !confirmExecutionChecked ? (
                            <div className="rounded-lg border border-dashed border-slate-700 bg-[#040814] p-3 text-[11px] text-slate-400 flex items-center gap-2">
                              <Lock className="h-4 w-4 text-slate-500 shrink-0" />
                              <span>
                                Check the payment confirmation box above to unlock the scannable UPI QR code and payment URI.
                              </span>
                            </div>
                          ) : upiUriResult && !upiUriResult.ok ? (
                            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                              {upiUriResult.error}
                            </div>
                          ) : upiUriResult && upiUriResult.ok ? (
                            <div className="rounded-xl border border-slate-800 bg-[#040814] p-3.5 flex flex-col sm:flex-row items-center gap-4">
                              <div className="shrink-0 flex flex-col items-center gap-1.5">
                                {upiQrDataUrl ? (
                                  <div className="rounded-xl bg-white p-2 shadow-md">
                                    <img
                                      src={upiQrDataUrl}
                                      alt={`UPI Payment QR for ${upiUriResult.upiId}`}
                                      className="h-40 w-40 block"
                                    />
                                  </div>
                                ) : upiQrError ? (
                                  <div className="h-40 w-40 rounded-xl border border-rose-500/40 bg-rose-950/20 p-3 flex items-center justify-center text-center text-[11px] text-rose-200">
                                    {upiQrError}
                                  </div>
                                ) : (
                                  <div className="h-40 w-40 rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center">
                                    <Loader2 className="h-6 w-6 text-cyan-400 animate-spin" />
                                  </div>
                                )}
                                <span className="text-[10px] font-mono text-slate-400">
                                  Scan with GPay / PhonePe / Paytm / BHIM
                                </span>
                              </div>

                              <div className="flex-1 w-full space-y-2.5 text-xs">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <span className="text-[10px] font-mono uppercase text-slate-400 block">
                                      Confirmed Payee VPA
                                    </span>
                                    <span className="font-mono font-bold text-cyan-300 break-all">
                                      {upiUriResult.upiId}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] font-mono uppercase text-slate-400 block">
                                      Payee Name ({upiUriResult.payeeNameSource === 'confirmed' ? 'Entered' : 'From VPA'})
                                    </span>
                                    <span className="font-bold text-white">
                                      {upiUriResult.payeeName}
                                    </span>
                                  </div>
                                </div>

                                <div>
                                  <span className="text-[10px] font-mono uppercase text-slate-400 block">
                                    Generated UPI Payment URI (₹{upiUriResult.formattedAmount} INR)
                                  </span>
                                  <div className="mt-1 rounded-lg border border-slate-800 bg-[#02050d] px-2.5 py-1.5 font-mono text-[11px] text-slate-300 break-all select-all">
                                    {upiUriResult.uri}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleCopyUpiText(upiUriResult.upiId, 'vpa')}
                                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-mono font-bold text-slate-200 hover:border-cyan-400 hover:text-white cursor-pointer flex items-center gap-1.5"
                                  >
                                    {copiedUpiField === 'vpa' ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5 text-cyan-400" />
                                    )}
                                    <span>{copiedUpiField === 'vpa' ? 'UPI ID Copied' : 'Copy UPI ID'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleCopyUpiText(upiUriResult.uri, 'uri')}
                                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-mono font-bold text-slate-200 hover:border-cyan-400 hover:text-white cursor-pointer flex items-center gap-1.5"
                                  >
                                    {copiedUpiField === 'uri' ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5 text-cyan-400" />
                                    )}
                                    <span>{copiedUpiField === 'uri' ? 'URI Copied' : 'Copy UPI URI'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={handleLogExternalQrPending}
                                    className="rounded-lg border border-amber-500/40 bg-amber-950/35 px-2.5 py-1.5 text-[11px] font-mono font-bold text-amber-200 hover:text-white cursor-pointer"
                                  >
                                    Scanned on Phone? Log Pending UTR
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Latest Execution Confirmation Card */}
                  {latestExecutionResult && (
                    <div
                      className={`rounded-2xl border-2 p-4 text-xs space-y-2 ${
                        latestExecutionResult.providerMode === 'Cashfree Test Gateway' &&
                        latestExecutionResult.status === 'Successful'
                          ? 'border-emerald-500/60 bg-emerald-950/35 text-emerald-100'
                          : latestExecutionResult.status === 'Failed'
                            ? 'border-rose-500/60 bg-rose-950/35 text-rose-100'
                            : 'border-amber-500/60 bg-amber-950/35 text-amber-100'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 font-bold text-sm">
                          {latestExecutionResult.status === 'Successful' ? (
                            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                          ) : latestExecutionResult.status === 'Pending' ? (
                            <Clock className="h-5 w-5 text-amber-400 shrink-0" />
                          ) : (
                            <XCircle className="h-5 w-5 text-rose-400 shrink-0" />
                          )}
                          <span>
                            {latestExecutionResult.providerMode === 'Cashfree Test Gateway'
                              ? latestExecutionResult.status === 'Successful'
                                ? 'Payment Successful — Verified by Cashfree Backend'
                                : latestExecutionResult.status === 'Failed'
                                  ? 'Payment Failed — Verified by Cashfree Backend'
                                  : 'Payment Pending — Awaiting Cashfree Confirmation'
                              : `External UPI ${latestExecutionResult.status} — Unverified by FinShield`}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-mono border ${
                              latestExecutionResult.providerMode === 'Cashfree Test Gateway'
                                ? 'border-cyan-400/50 bg-cyan-950/60 text-cyan-200'
                                : 'border-amber-400/50 bg-amber-950/60 text-amber-200'
                            }`}
                          >
                            {latestExecutionResult.providerMode === 'Cashfree Test Gateway'
                              ? 'Cashfree Verified Flow'
                              : 'External · Not Gateway-Verified'}
                          </span>
                        </div>
                        <span className="font-mono font-bold">
                          Ref: {latestExecutionResult.utrOrTxnId}
                          {latestExecutionResult.cashfreeOrderId
                            ? ` · Order: ${latestExecutionResult.cashfreeOrderId}`
                            : ''}
                        </span>
                      </div>
                      <p className="leading-relaxed">{latestExecutionResult.providerMessage}</p>
                      {latestExecutionResult.providerMode === 'Cashfree Test Gateway' &&
                        latestExecutionResult.cashfreeOrderId && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 font-mono text-[11px]">
                            <span>
                              {latestExecutionResult.paymentMethod
                                ? `Method: ${latestExecutionResult.paymentMethod}`
                                : 'Cashfree Sandbox'}
                              {latestExecutionResult.backendVerified ? ' · Backend Verified' : ''}
                              {latestExecutionResult.webhookVerified ? ' · Webhook HMAC Verified' : ''}
                            </span>
                            {latestExecutionResult.status === 'Pending' && (
                              <button
                                type="button"
                                onClick={() =>
                                  verifyCashfreeOrderOnBackend(latestExecutionResult.cashfreeOrderId!)
                                }
                                disabled={verifyingOrderId === latestExecutionResult.cashfreeOrderId}
                                className="rounded border border-current/40 px-2.5 py-1 hover:bg-white/10 cursor-pointer flex items-center gap-1"
                              >
                                <RefreshCw className="h-3 w-3" />
                                <span>Re-verify Status</span>
                              </button>
                            )}
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </HolographicPanel>
      </div>

      {/* Section 3: Transaction Tracking & Existing UTR Lookup */}
      <HolographicPanel
        title="3. Secure Pay Transaction Tracker & UTR Lookup"
        subtitle="Track confirmed payment states (Successful, Failed, Pending) or record an external UPI Transaction ID"
        icon={<Receipt className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 5 Cols: Lookup & Record Past UTR */}
          <div className="lg:col-span-5 space-y-5">
            <form onSubmit={handleLookupUtr} className="space-y-2.5">
              <label className="block text-xs font-mono font-bold uppercase text-slate-300">
                Look Up Tracked UPI Transaction ID / UTR
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={utrQuery}
                  onChange={(e) => setUtrQuery(e.target.value)}
                  placeholder="Enter UTR or DEMO-UPI-... ID"
                  className="flex-1 rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-xs sm:text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer flex items-center gap-1.5 shrink-0"
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>Lookup</span>
                </button>
              </div>

              {utrLookupResult && (
                <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/25 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between font-mono font-bold text-white">
                    <span>{utrLookupResult.utrOrTxnId}</span>
                    <span>{utrLookupResult.status}</span>
                  </div>
                  <div className="text-slate-300">
                    To {utrLookupResult.upiId} · ₹{utrLookupResult.amount.toLocaleString('en-IN')} (
                    {utrLookupResult.providerMode})
                  </div>
                </div>
              )}

              {utrLookupNotice && (
                <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-3 text-xs text-slate-300">
                  {utrLookupNotice}
                </div>
              )}
            </form>

            <form
              onSubmit={handleRecordPastTransaction}
              className="rounded-xl border border-slate-800 bg-[#050a17] p-4 space-y-3"
            >
              <div className="text-xs font-mono font-bold uppercase text-purple-300">
                Record Past / External UPI Payment UTR
              </div>
              <input
                type="text"
                value={recordPastUtrId}
                onChange={(e) => setRecordPastUtrId(e.target.value)}
                placeholder="12-digit UPI UTR / Transaction ID"
                className="w-full rounded-lg border border-slate-700 bg-[#040814] px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={recordPastUpiId}
                  onChange={(e) => setRecordPastUpiId(e.target.value)}
                  placeholder="Recipient VPA"
                  className="rounded-lg border border-slate-700 bg-[#040814] px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={recordPastAmount}
                  onChange={(e) => setRecordPastAmount(e.target.value)}
                  placeholder="Amount (₹)"
                  className="rounded-lg border border-slate-700 bg-[#040814] px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={recordPastStatus}
                  onChange={(e) =>
                    setRecordPastStatus(e.target.value as SecurePayTransactionStatus)
                  }
                  className="flex-1 rounded-lg border border-slate-700 bg-[#040814] px-3 py-2 text-xs font-mono text-white"
                >
                  <option value="Successful">Confirmed: Successful</option>
                  <option value="Pending">Confirmed: Pending</option>
                  <option value="Failed">Confirmed: Failed</option>
                </select>
                <button
                  type="submit"
                  className="rounded-lg border border-purple-500/50 bg-purple-950/60 px-3.5 py-2 text-xs font-mono font-bold text-purple-200 hover:text-white cursor-pointer"
                >
                  Save UTR
                </button>
              </div>
              {recordPastError && (
                <div className="text-xs text-rose-400">{recordPastError}</div>
              )}
            </form>
          </div>

          {/* Right 7 Cols: Tracked Payments Ledger */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold uppercase text-slate-300">
                Tracked Secure Pay Transactions ({transactions.length})
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                Local encrypted-key-free browser ledger
              </span>
            </div>

            {transactions.length === 0 ? (
              <div className="h-56 rounded-xl border border-slate-800 bg-[#050a17] flex flex-col items-center justify-center text-center p-4 gap-2">
                <Clock className="h-8 w-8 text-slate-500" />
                <div className="text-sm font-bold text-slate-300">
                  No Secure Pay Transactions Tracked Yet
                </div>
                <p className="text-xs text-slate-500 max-w-sm">
                  Analyze a Low-Risk payment above to launch a UPI app handoff, run Demo Sandbox mode, or record an existing UTR ID.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="rounded-xl border border-slate-800 bg-[#050a17] p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {tx.status === 'Successful' ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : tx.status === 'Failed' ? (
                          <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
                        ) : (
                          <Clock className="h-4 w-4 text-amber-400 shrink-0" />
                        )}
                        <span className="font-mono text-xs font-bold text-white">
                          {tx.utrOrTxnId}
                        </span>
                        {tx.providerMode === 'Cashfree Test Gateway' ? (
                          <span className="rounded bg-cyan-950/70 border border-cyan-500/40 px-1.5 py-0.5 text-[10px] font-mono font-bold text-cyan-200">
                            CASHFREE VERIFIED
                          </span>
                        ) : tx.isDemo ? (
                          <span className="rounded bg-purple-950/70 border border-purple-500/40 px-1.5 py-0.5 text-[10px] font-mono font-bold text-purple-200">
                            DEMO
                          </span>
                        ) : (
                          <span className="rounded bg-amber-950/60 border border-amber-500/40 px-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-200">
                            EXTERNAL · UNVERIFIED
                          </span>
                        )}
                      </div>

                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-mono font-bold border ${
                          tx.status === 'Successful'
                            ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                            : tx.status === 'Failed'
                              ? 'border-rose-500/40 bg-rose-950/40 text-rose-300'
                              : 'border-amber-500/40 bg-amber-950/40 text-amber-300'
                        }`}
                      >
                        {tx.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                      <span>
                        To <strong className="font-mono text-cyan-300">{tx.upiId}</strong> ·{' '}
                        <strong className="text-white">
                          ₹{tx.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </strong>
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {tx.providerMode}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {tx.providerMessage}
                    </p>

                    {tx.providerMode === 'Cashfree Test Gateway' && tx.cashfreeOrderId && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-400">
                          <span>Order: {tx.cashfreeOrderId}</span>
                          {tx.paymentMethod && <span>· Method: {tx.paymentMethod}</span>}
                          {tx.backendVerified && (
                            <span className="text-cyan-300">· Backend Verified</span>
                          )}
                          {tx.webhookVerified && (
                            <span className="text-emerald-300">· Webhook HMAC Verified</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => verifyCashfreeOrderOnBackend(tx.cashfreeOrderId!)}
                          disabled={verifyingOrderId === tx.cashfreeOrderId}
                          className="rounded border border-cyan-500/40 bg-cyan-950/40 px-2.5 py-1 text-[11px] font-mono text-cyan-300 hover:text-white cursor-pointer flex items-center gap-1 disabled:opacity-50"
                        >
                          {verifyingOrderId === tx.cashfreeOrderId ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3 w-3" />
                          )}
                          <span>Verify Status with Cashfree</span>
                        </button>
                      </div>
                    )}

                    {tx.status === 'Pending' &&
                      !tx.isDemo &&
                      tx.providerMode !== 'Cashfree Test Gateway' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
                          <span className="text-[11px] text-slate-400">Update from UPI app:</span>
                          <button
                            type="button"
                            onClick={() => handleUpdatePendingTxStatus(tx.id, 'Successful')}
                            className="rounded border border-emerald-500/40 bg-emerald-950/40 px-2 py-0.5 text-[11px] font-mono text-emerald-300 hover:text-white cursor-pointer"
                          >
                            Mark Successful
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdatePendingTxStatus(tx.id, 'Failed')}
                            className="rounded border border-rose-500/40 bg-rose-950/40 px-2 py-0.5 text-[11px] font-mono text-rose-300 hover:text-white cursor-pointer"
                          >
                            Mark Failed
                          </button>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </HolographicPanel>
    </div>
  );
};
