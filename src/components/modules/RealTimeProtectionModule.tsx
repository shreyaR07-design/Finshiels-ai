import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Bell,
  BellRing,
  BotMessageSquare,
  Check,
  CheckCircle2,
  Chrome,
  Copy,
  GlobeLock,
  KeyRound,
  Lock,
  Mail,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Unplug,
  Wallet,
  X,
} from 'lucide-react';
import {
  IncidentRecord,
  IntegrationConnectionStatus,
  IntegrationSourceId,
  ProtectionChannel,
  ProtectionDashboardState,
  ProtectionIntegrationState,
  ProtectionNotificationItem,
  RealTimeThreatEvent,
  RiskLevel,
  ThreatClassification,
} from '../../types';
import {
  acknowledgeProtectionNotifications,
  confirmGmailConnectedInProtection,
  disconnectProtectionIntegration,
  fetchProtectionState,
  generateCompanionPairingToken,
  scanGmailMessagesInProtection,
  syncBrowserNotificationPermissionInProtection,
  updateProtectionSettings,
} from '../../services/api';
import {
  connectGmailWithGoogle,
  disconnectGmail,
  fetchRecentGmailMessages,
  hasActiveGmailToken,
} from '../../services/gmailOAuth';
import { StatCard } from '../common/StatCard';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { useToast } from '../common/Toast';
import { useLanguage } from '../../i18n/LanguageContext';

interface RealTimeProtectionModuleProps {
  onSaveAsIncident: (
    incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
  ) => Promise<void> | void;
  onNavigateToCopilot: (contextText: string) => void;
}

const CHANNEL_META: Record<
  ProtectionChannel,
  {
    label: string;
    shortLabel: string;
    sourceLabel: string;
    requiredIntegration: IntegrationSourceId;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  sms: {
    label: 'SMS Threat Monitoring',
    shortLabel: 'SMS',
    sourceLabel: 'Android Companion',
    requiredIntegration: 'android',
    icon: MessageSquare,
  },
  gmail: {
    label: 'Gmail Phishing Monitoring',
    shortLabel: 'Gmail',
    sourceLabel: 'Gmail OAuth (Read-Only)',
    requiredIntegration: 'gmail',
    icon: Mail,
  },
  whatsapp: {
    label: 'WhatsApp Message Analysis',
    shortLabel: 'WhatsApp',
    sourceLabel: 'Android Notification Listener',
    requiredIntegration: 'android',
    icon: Smartphone,
  },
  browser_url: {
    label: 'Automatic Browser URL Protection',
    shortLabel: 'Browser URL',
    sourceLabel: 'Chrome Extension',
    requiredIntegration: 'chrome',
    icon: GlobeLock,
  },
  upi: {
    label: 'UPI & Transaction Risk Alerts',
    shortLabel: 'UPI Alerts',
    sourceLabel: 'Android Companion',
    requiredIntegration: 'android',
    icon: Wallet,
  },
};

function mapThreatToRiskLevel(classification: ThreatClassification, score: number): RiskLevel {
  if (classification === 'High Risk') return score >= 85 ? 'Critical' : 'High';
  if (classification === 'Suspicious') return 'Medium';
  return 'Low';
}

function mapChannelToIncidentSource(channel: ProtectionChannel): IncidentRecord['source'] {
  if (channel === 'browser_url') return 'URL Scanner';
  if (channel === 'upi') return 'UPI Assistant';
  return 'Message Scanner';
}

function formatTimestamp(iso?: string, neverLabel = 'Never', locale?: string): string {
  if (!iso) return neverLabel;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderClassificationBadge(
  classification: ThreatClassification,
  score: number | undefined,
  label: string
) {
  const style =
    classification === 'High Risk'
      ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
      : classification === 'Suspicious'
        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
        : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';

  const Icon =
    classification === 'High Risk'
      ? AlertOctagon
      : classification === 'Suspicious'
        ? AlertTriangle
        : ShieldCheck;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${style}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
      {typeof score === 'number' && (
        <span className="font-mono text-[11px] opacity-80 tabular-nums">({score})</span>
      )}
    </span>
  );
}

function renderIntegrationStatusBadge(
  status: IntegrationConnectionStatus,
  labels: { connected: string; paused: string; permissionDenied: string; notConnected: string }
) {
  if (status === 'connected') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
        <span>{labels.connected}</span>
      </span>
    );
  }
  if (status === 'paused') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
        <Pause className="h-3 w-3" />
        <span>{labels.paused}</span>
      </span>
    );
  }
  if (status === 'permission_denied') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
        <ShieldOff className="h-3 w-3" />
        <span>{labels.permissionDenied}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-xs font-semibold text-slate-300">
      <span className="h-2 w-2 rounded-full bg-slate-500" />
      <span>{labels.notConnected}</span>
    </span>
  );
}

export const RealTimeProtectionModule: React.FC<RealTimeProtectionModuleProps> = ({
  onSaveAsIncident,
  onNavigateToCopilot,
}) => {
  const { addToast } = useToast();
  const { language, t, localizeClassification } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;
  const dateLocale = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
  const statusLabels = {
    connected: t('realTime.connected'),
    paused: t('realTime.paused'),
    permissionDenied: t('realTime.permissionDenied'),
    notConnected: t('realTime.notConnected'),
  };
  const neverLabel = L('Never', 'ಎಂದಿಗೂ ಇಲ್ಲ', 'कभी नहीं');

  const localizedChannelMeta: Record<
    ProtectionChannel,
    { label: string; shortLabel: string; sourceLabel: string }
  > = {
    sms: {
      label: L('SMS Threat Monitoring', 'SMS ಬೆದರಿಕೆ ಮೇಲ್ವಿಚಾರಣೆ', 'SMS खतरा निगरानी'),
      shortLabel: 'SMS',
      sourceLabel: L('Android Companion', 'Android ಕಂಪ್ಯಾನಿಯನ್', 'Android कम्पैनियन'),
    },
    gmail: {
      label: L('Gmail Phishing Monitoring', 'Gmail ಫಿಶಿಂಗ್ ಮೇಲ್ವಿಚಾರಣೆ', 'Gmail फ़िशिंग निगरानी'),
      shortLabel: 'Gmail',
      sourceLabel: L('Gmail OAuth (Read-Only)', 'Gmail OAuth (ಓದಲು-ಮಾತ್ರ)', 'Gmail OAuth (केवल पढ़ने हेतु)'),
    },
    whatsapp: {
      label: L('WhatsApp Message Analysis', 'WhatsApp ಸಂದೇಶ ವಿಶ್ಲೇಷಣೆ', 'WhatsApp संदेश विश्लेषण'),
      shortLabel: 'WhatsApp',
      sourceLabel: L('Android Notification Listener', 'Android ಅಧಿಸೂಚನೆ ಶ್ರೋತೃ', 'Android नोटिफिकेशन लिसनर'),
    },
    browser_url: {
      label: L('Automatic Browser URL Protection', 'ಸ್ವಯಂಚಾಲಿತ ಬ್ರೌಸರ್ URL ರಕ್ಷಣೆ', 'स्वचालित ब्राउज़र URL सुरक्षा'),
      shortLabel: L('Browser URL', 'ಬ್ರೌಸರ್ URL', 'ब्राउज़र URL'),
      sourceLabel: L('Chrome Extension', 'Chrome ವಿಸ್ತರಣೆ', 'Chrome एक्सटेंशन'),
    },
    upi: {
      label: L('UPI & Transaction Risk Alerts', 'UPI ಮತ್ತು ವಹಿವಾಟು ಅಪಾಯ ಎಚ್ಚರಿಕೆಗಳು', 'UPI और लेनदेन जोखिम अलर्ट'),
      shortLabel: L('UPI Alerts', 'UPI ಎಚ್ಚರಿಕೆಗಳು', 'UPI अलर्ट'),
      sourceLabel: L('Android Companion', 'Android ಕಂಪ್ಯಾನಿಯನ್', 'Android कम्पैनियन'),
    },
  };

  const [dashboard, setDashboard] = useState<ProtectionDashboardState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [channelFilter, setChannelFilter] = useState<'all' | ProtectionChannel>('all');
  const [riskFilter, setRiskFilter] = useState<'all' | ThreatClassification>('all');

  // Companion Pairing Modal State (Android / Chrome)
  const [pairingTarget, setPairingTarget] = useState<'android' | 'chrome' | null>(null);
  const [pairingConsentChecked, setPairingConsentChecked] = useState<boolean>(false);
  const [generatedPairingToken, setGeneratedPairingToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [escalatedEventIds, setEscalatedEventIds] = useState<Record<string, boolean>>({});

  const knownNotifIdsRef = useRef<Set<string>>(new Set());
  const initialLoadDoneRef = useRef<boolean>(false);

  const dispatchBrowserAlertIfPermitted = useCallback(
    (items: ProtectionNotificationItem[]) => {
      if (
        typeof window === 'undefined' ||
        typeof Notification === 'undefined' ||
        Notification.permission !== 'granted'
      ) {
        return;
      }
      for (const item of items) {
        if (knownNotifIdsRef.current.has(item.id)) continue;
        knownNotifIdsRef.current.add(item.id);
        if (item.classification === 'Suspicious' || item.classification === 'High Risk') {
          try {
            new Notification(item.title, {
              body: item.message,
              tag: item.id,
            });
          } catch {
            // Ignore browser Notification dispatch errors in restricted contexts
          }
        }
      }
    },
    []
  );

  const loadState = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        let nextState = await fetchProtectionState();

        // Truthfulness check: Gmail OAuth tokens are strictly kept in memory and never stored in localStorage/sessionStorage.
        // If DB recorded Gmail connected in a prior tab session but no live access token exists in memory, reset to not_connected.
        const gmailEntry = nextState.integrations.find((i) => i.id === 'gmail');
        if (
          gmailEntry &&
          (gmailEntry.status === 'connected' || gmailEntry.status === 'paused') &&
          !hasActiveGmailToken()
        ) {
          nextState = await disconnectProtectionIntegration('gmail');
        }

        // Sync Browser Notification permission truthfully with browser runtime API
        if (typeof window !== 'undefined' && typeof Notification !== 'undefined') {
          const perm = Notification.permission;
          const notifEntry = nextState.integrations.find(
            (i) => i.id === 'browser_notifications'
          );
          const expectedStatus: IntegrationConnectionStatus =
            perm === 'granted'
              ? nextState.settings.masterStatus === 'paused'
                ? 'paused'
                : 'connected'
              : perm === 'denied'
                ? 'permission_denied'
                : 'not_connected';

          if (notifEntry && notifEntry.status !== expectedStatus) {
            nextState = await syncBrowserNotificationPermissionInProtection(perm);
          }
        }

        if (!initialLoadDoneRef.current) {
          for (const n of nextState.notifications) {
            knownNotifIdsRef.current.add(n.id);
          }
          initialLoadDoneRef.current = true;
        } else {
          dispatchBrowserAlertIfPermitted(nextState.notifications);
        }

        setDashboard(nextState);
        setErrorMsg(null);
      } catch (err: any) {
        if (!silent) {
          setErrorMsg(err?.message || 'Unable to load Real-Time Protection status.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [dispatchBrowserAlertIfPermitted]
  );

  useEffect(() => {
    loadState(false);
  }, [loadState]);

  // Poll backend periodically for live companion heartbeats & threat ingests while mounted
  useEffect(() => {
    const timer = window.setInterval(() => {
      loadState(true);
    }, 12000);
    return () => window.clearInterval(timer);
  }, [loadState]);

  const handleToggleMasterProtection = async () => {
    if (!dashboard) return;
    const nextStatus = dashboard.settings.masterStatus === 'active' ? 'paused' : 'active';
    setBusyAction('master');
    try {
      const updated = await updateProtectionSettings({ masterStatus: nextStatus });
      setDashboard(updated);
      addToast({
        type: nextStatus === 'active' ? 'success' : 'warning',
        title:
          nextStatus === 'active'
            ? L('Real-Time Protection Active', 'ನೈಜ-ಸಮಯದ ರಕ್ಷಣೆ ಸಕ್ರಿಯವಾಗಿದೆ', 'रीयल-टाइम सुरक्षा सक्रिय')
            : L('Protection Paused', 'ರಕ್ಷಣೆ ವಿರಾಮಗೊಂಡಿದೆ', 'सुरक्षा विराम पर'),
        message:
          nextStatus === 'active'
            ? L(
                'All connected monitoring integrations have resumed screening.',
                'ಸಂಪರ್ಕಿತ ಎಲ್ಲಾ ಮೇಲ್ವಿಚಾರಣಾ ಏಕೀಕರಣಗಳು ಪರಿಶೀಲನೆಯನ್ನು ಪುನರಾರಂಭಿಸಿವೆ.',
                'सभी जुड़े निगरानी एकीकरणों ने स्क्रीनिंग फिर से शुरू कर दी है।'
              )
            : L(
                'Incoming monitoring paused. Companion events are ignored until resumed.',
                'ಒಳಬರುವ ಮೇಲ್ವಿಚಾರಣೆ ವಿರಾಮಗೊಂಡಿದೆ. ಪುನರಾರಂಭಿಸುವವರೆಗೆ ಕಂಪ್ಯಾನಿಯನ್ ಘಟನೆಗಳನ್ನು ನಿರ್ಲಕ್ಷಿಸಲಾಗುತ್ತದೆ.',
                'आने वाली निगरानी रोक दी गई है। फिर से शुरू होने तक कम्पैनियन इवेंट्स अनदेखे रहेंगे।'
              ),
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: L('Status Update Failed', 'ಸ್ಥಿತಿ ನವೀಕರಣ ವಿಫಲವಾಗಿದೆ', 'स्थिति अपडेट विफल'),
        message: err?.message || L('Could not update protection status.', 'ರಕ್ಷಣಾ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'सुरक्षा स्थिति अपडेट नहीं की जा सकी।'),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleChannel = async (
    field: 'smsEnabled' | 'gmailEnabled' | 'whatsappEnabled' | 'urlEnabled' | 'upiEnabled',
    nextVal: boolean
  ) => {
    setBusyAction(field);
    try {
      const updated = await updateProtectionSettings({ [field]: nextVal });
      setDashboard(updated);
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: L('Channel Update Failed', 'ಚಾನಲ್ ನವೀಕರಣ ವಿಫಲವಾಗಿದೆ', 'चैनल अपडेट विफल'),
        message: err?.message || L('Unable to save channel toggle.', 'ಚಾನಲ್ ಬದಲಾವಣೆ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'चैनल टॉगल सहेजने में असमर्थ।'),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnectGmail = async () => {
    setBusyAction('gmail-connect');
    setErrorMsg(null);
    try {
      const { emailAddress } = await connectGmailWithGoogle();
      const updated = await confirmGmailConnectedInProtection(emailAddress);
      setDashboard(updated);
      addToast({
        type: 'success',
        title: L('Gmail Monitor Connected', 'Gmail ಮಾನಿಟರ್ ಸಂಪರ್ಕಗೊಂಡಿದೆ', 'Gmail मॉनिटर जुड़ा'),
        message: L(
          `Read-only phishing screening active for ${emailAddress}.`,
          `${emailAddress} ಗಾಗಿ ಓದಲು-ಮಾತ್ರ ಫಿಶಿಂಗ್ ಪರಿಶೀಲನೆ ಸಕ್ರಿಯವಾಗಿದೆ.`,
          `${emailAddress} के लिए केवल-पढ़ने हेतु फ़िशिंग स्क्रीनिंग सक्रिय है।`
        ),
      });
      if (updated.settings.masterStatus === 'active' && updated.settings.gmailEnabled) {
        await handleScanGmailInbox();
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          L(
            'Google sign-in for Gmail monitoring did not complete.',
            'Gmail ಮೇಲ್ವಿಚಾರಣೆಗಾಗಿ Google ಸೈನ್-ಇನ್ ಪೂರ್ಣಗೊಳ್ಳಲಿಲ್ಲ.',
            'Gmail निगरानी के लिए Google साइन-इन पूरा नहीं हुआ।'
          )
      );
      addToast({
        type: 'warning',
        title: L('Gmail Connection Cancelled', 'Gmail ಸಂಪರ್ಕ ರದ್ದುಗೊಂಡಿದೆ', 'Gmail कनेक्शन रद्द'),
        message: err?.message || L('Unable to authorize Gmail read-only access.', 'Gmail ಪ್ರವೇಶವನ್ನು ದೃಢೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'Gmail रीड-ओनली एक्सेस अधिकृत करने में असमर्थ।'),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleScanGmailInbox = async () => {
    setBusyAction('gmail-scan');
    setErrorMsg(null);
    try {
      const { messages } = await fetchRecentGmailMessages(10);
      const result = await scanGmailMessagesInProtection(messages);
      setDashboard(result.state);
      dispatchBrowserAlertIfPermitted(result.newNotifications);
      const threatCount = result.newEvents.filter(
        (e) => e.classification !== 'Safe'
      ).length;
      addToast({
        type: threatCount > 0 ? 'warning' : 'success',
        title: L('Gmail Inbox Scan Complete', 'Gmail ಇನ್‌ಬಾಕ್ಸ್ ಸ್ಕ್ಯಾನ್ ಪೂರ್ಣಗೊಂಡಿದೆ', 'Gmail इनबॉक्स स्कैन पूर्ण'),
        message:
          result.scannedCount === 0
            ? L('All recent inbox emails are already screened.', 'ಇತ್ತೀಚಿನ ಎಲ್ಲಾ ಇಮೇಲ್‌ಗಳನ್ನು ಈಗಾಗಲೇ ಪರಿಶೀಲಿಸಲಾಗಿದೆ.', 'सभी हालिया इनबॉक्स ईमेल पहले ही जांचे जा चुके हैं।')
            : L(
                `Screened ${result.scannedCount} new email(s); ${threatCount} flagged.`,
                `${result.scannedCount} ಹೊಸ ಇಮೇಲ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ; ${threatCount} ಗುರುತಿಸಲಾಗಿದೆ.`,
                `${result.scannedCount} नए ईमेल जांचे गए; ${threatCount} चिह्नित।`
              ),
      });
    } catch (err: any) {
      setErrorMsg(err?.message || L('Unable to scan Gmail inbox.', 'Gmail ಇನ್‌ಬಾಕ್ಸ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'Gmail इनबॉक्स स्कैन करने में असमर्थ।'));
      addToast({
        type: 'warning',
        title: L('Gmail Scan Error', 'Gmail ಸ್ಕ್ಯಾನ್ ದೋಷ', 'Gmail स्कैन त्रुटि'),
        message: err?.message || L('Reconnect Gmail or ensure protection is active.', 'Gmail ಮರುಸಂಪರ್ಕಿಸಿ ಅಥವಾ ರಕ್ಷಣೆ ಸಕ್ರಿಯವಾಗಿದೆಯೇ ಖಚಿತಪಡಿಸಿ.', 'Gmail फिर से जोड़ें या सुनिश्चित करें कि सुरक्षा सक्रिय है।'),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      addToast({
        type: 'warning',
        title: L('Unsupported Browser', 'ಬೆಂಬಲಿತವಲ್ಲದ ಬ್ರೌಸರ್', 'असमर्थित ब्राउज़र'),
        message: L('Web Notifications API is not available in this browser.', 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ವೆಬ್ ಅಧಿಸೂಚನೆಗಳು ಲಭ್ಯವಿಲ್ಲ.', 'इस ब्राउज़र में वेब सूचना API उपलब्ध नहीं है।'),
      });
      return;
    }
    setBusyAction('notifications-connect');
    try {
      const permission = await Notification.requestPermission();
      const updated = await syncBrowserNotificationPermissionInProtection(permission);
      setDashboard(updated);
      addToast({
        type: permission === 'granted' ? 'success' : 'warning',
        title:
          permission === 'granted'
            ? L('Instant Security Alerts Enabled', 'ತಕ್ಷಣದ ಭದ್ರತಾ ಎಚ್ಚರಿಕೆಗಳು ಸಕ್ರಿಯಗೊಂಡಿವೆ', 'तत्काल सुरक्षा अलर्ट सक्षम')
            : permission === 'denied'
              ? L('Browser Notifications Blocked', 'ಬ್ರೌಸರ್ ಅಧಿಸೂಚನೆಗಳನ್ನು ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ', 'ब्राउज़र सूचनाएँ अवरुद्ध')
              : L('Notification Permission Dismissed', 'ಅಧಿಸೂಚನೆ ಅನುಮತಿ ರದ್ದುಗೊಂಡಿದೆ', 'सूचना अनुमति अस्वीकृत'),
        message:
          permission === 'granted'
            ? L('You will receive real-time alerts for Suspicious and High Risk events.', 'ಅನುಮಾನಾಸ್ಪದ ಮತ್ತು ಹೆಚ್ಚಿನ ಅಪಾಯದ ಘಟನೆಗಳಿಗೆ ನೈಜ-ಸಮಯದ ಎಚ್ಚರಿಕೆಗಳನ್ನು ನೀವು ಸ್ವೀಕರಿಸುತ್ತೀರಿ.', 'संदिग्ध और उच्च जोखिम घटनाओं के लिए आपको रीयल-टाइम अलर्ट मिलेंगे।')
            : L('Allow notifications in browser site settings if you want desktop threat alerts.', 'ಡೆಸ್ಕ್‌ಟಾಪ್ ಬೆದರಿಕೆ ಎಚ್ಚರಿಕೆಗಳಿಗಾಗಿ ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಅಧಿಸೂಚನೆಗಳನ್ನು ಅನುಮತಿಸಿ.', 'डेस्कटॉप खतरा अलर्ट के लिए ब्राउज़र साइट सेटिंग्स में सूचनाओं की अनुमति दें।'),
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: L('Permission Error', 'ಅನುಮತಿ ದೋಷ', 'अनुमति त्रुटि'),
        message: err?.message || L('Could not request notification permission.', 'ಅಧಿಸೂಚನೆ ಅನುಮತಿ ಕೋರಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'सूचना अनुमति का अनुरोध नहीं किया जा सका।'),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnectIntegration = async (integrationId: IntegrationSourceId) => {
    setBusyAction(`disconnect-${integrationId}`);
    try {
      if (integrationId === 'gmail') {
        await disconnectGmail();
      }
      const updated = await disconnectProtectionIntegration(integrationId);
      setDashboard(updated);
      if (pairingTarget === integrationId) {
        setGeneratedPairingToken(null);
      }
      addToast({
        type: 'info',
        title: L('Integration Disconnected', 'ಏಕೀಕರಣ ಸಂಪರ್ಕ ಕಡಿತಗೊಂಡಿದೆ', 'एकीकरण डिस्कनेक्ट किया गया'),
        message: L(
          `${integrationId.replace('_', ' ')} monitoring source disconnected and access revoked.`,
          `${integrationId.replace('_', ' ')} ಮೇಲ್ವಿಚಾರಣಾ ಮೂಲದ ಸಂಪರ್ಕ ಕಡಿತಗೊಳಿಸಲಾಗಿದೆ.`,
          `${integrationId.replace('_', ' ')} निगरानी स्रोत डिस्कनेक्ट कर दिया गया और पहुँच रद्द कर दी गई।`
        ),
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: L('Disconnect Failed', 'ಸಂಪರ್ಕ ಕಡಿತ ವಿಫಲವಾಗಿದೆ', 'डिस्कनेक्ट विफल'),
        message: err?.message || L('Could not disconnect integration.', 'ಏಕೀಕರಣದ ಸಂಪರ್ಕ ಕಡಿತಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'एकीकरण डिस्कनेक्ट नहीं किया जा सका।'),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleGeneratePairingKey = async () => {
    if (!pairingTarget || !pairingConsentChecked) return;
    setBusyAction(`pair-${pairingTarget}`);
    try {
      const res = await generateCompanionPairingToken(pairingTarget, true);
      setGeneratedPairingToken(res.pairingToken);
      setDashboard(res.state);
      addToast({
        type: 'info',
        title: L('Companion Pairing Key Issued', 'ಕಂಪ್ಯಾನಿಯನ್ ಜೋಡಣೆ ಕೀ ನೀಡಲಾಗಿದೆ', 'कम्पैनियन पेयरिंग कुंजी जारी'),
        message: L(
          'Copy the key into your companion app or extension. Status stays Not Connected until its first heartbeat.',
          'ಕೀಯನ್ನು ನಿಮ್ಮ ಕಂಪ್ಯಾನಿಯನ್ ಆ್ಯಪ್ ಅಥವಾ ವಿಸ್ತರಣೆಗೆ ನಕಲಿಸಿ. ಮೊದಲ ಸಿಗ್ನಲ್ ಬರುವವರೆಗೆ ಸ್ಥಿತಿ ಸಂಪರ್ಕಗೊಂಡಿಲ್ಲ ಎಂದೇ ಇರುತ್ತದೆ.',
          'कुंजी को अपने कम्पैनियन ऐप या एक्सटेंशन में कॉपी करें। पहले सिग्नल तक स्थिति जुड़ा नहीं रहेगी।'
        ),
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: L('Pairing Failed', 'ಜೋಡಣೆ ವಿಫಲವಾಗಿದೆ', 'पेयरिंग विफल'),
        message: err?.message || L('Could not generate pairing key.', 'ಜೋಡಣೆ ಕೀ ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'पेयरिंग कुंजी उत्पन्न नहीं की जा सकी।'),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAckNotifications = async (notificationId?: string) => {
    setBusyAction(notificationId || 'ack-all');
    try {
      const updated = await acknowledgeProtectionNotifications(notificationId);
      setDashboard(updated);
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: L('Acknowledge Failed', 'ದೃಢೀಕರಣ ವಿಫಲವಾಗಿದೆ', 'पावती विफल'),
        message: err?.message || L('Could not mark notifications read.', 'ಅಧಿಸೂಚನೆಗಳನ್ನು ಓದಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'सूचनाओं को पढ़ा हुआ चिह्नित नहीं किया जा सका।'),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyText = async (keyId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(keyId);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      addToast({
        type: 'warning',
        title: L('Clipboard Unavailable', 'ಕ್ಲಿಪ್‌ಬೋರ್ಡ್ ಲಭ್ಯವಿಲ್ಲ', 'क्लिपबोर्ड उपलब्ध नहीं'),
        message: L('Copy the snippet manually from the code block.', 'ಕೋಡ್ ಬ್ಲಾಕ್‌ನಿಂದ ಹಸ್ತಚಾಲಿತವಾಗಿ ನಕಲಿಸಿ.', 'कोड ब्लॉक से मैन्युअल रूप से कॉपी करें।'),
      });
    }
  };

  const handleEscalateEvent = async (evt: RealTimeThreatEvent) => {
    try {
      await onSaveAsIncident({
        title: `[Real-Time Guard] ${evt.subjectOrTarget.slice(0, 90)}`,
        source: mapChannelToIncidentSource(evt.channel),
        riskLevel: mapThreatToRiskLevel(evt.classification, evt.riskScore),
        riskScore: evt.riskScore,
        status: 'New',
        summary: `${localizedChannelMeta[evt.channel].label} (${localizeClassification(evt.classification)}) from ${evt.senderOrSource}: ${evt.explanation}`,
        rawDataSnippet: evt.contentSnippet,
        detectedIndicators: evt.indicators,
        recommendedActions: [evt.recommendedAction],
      });
      setEscalatedEventIds((prev) => ({ ...prev, [evt.id]: true }));
      addToast({
        type: 'success',
        title: L('Escalated to Incident Center', 'ಘಟನೆ ಕೇಂದ್ರಕ್ಕೆ ರವಾನಿಸಲಾಗಿದೆ', 'घटना केंद्र में भेजा गया'),
        message: L('Threat evidence saved to your Incident Center queue.', 'ಬೆದರಿಕೆ ಪುರಾವೆಯನ್ನು ನಿಮ್ಮ ಘಟನೆ ಕೇಂದ್ರದಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.', 'खतरे का साक्ष्य आपके घटना केंद्र में सहेजा गया।'),
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: L('Escalation Failed', 'ರವಾನೆ ವಿಫಲವಾಗಿದೆ', 'आगे भेजना विफल'),
        message: err?.message || L('Could not create incident record.', 'ಘಟನೆ ದಾಖಲೆ ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'घटना रिकॉर्ड नहीं बनाया जा सका।'),
      });
    }
  };

  const integrationMap = useMemo(() => {
    const map = new Map<IntegrationSourceId, ProtectionIntegrationState>();
    for (const item of dashboard?.integrations || []) {
      map.set(item.id, item);
    }
    return map;
  }, [dashboard]);

  const connectedSourcesCount = useMemo(() => {
    if (!dashboard) return 0;
    return dashboard.integrations.filter(
      (i) => i.status === 'connected' || i.status === 'paused'
    ).length;
  }, [dashboard]);

  const filteredEvents = useMemo(() => {
    if (!dashboard) return [];
    return dashboard.recentEvents.filter((evt) => {
      if (channelFilter !== 'all' && evt.channel !== channelFilter) return false;
      if (riskFilter !== 'all' && evt.classification !== riskFilter) return false;
      return true;
    });
  }, [dashboard, channelFilter, riskFilter]);

  const isMasterActive = dashboard?.settings.masterStatus !== 'paused';

  const baseOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-finshield-host';

  const androidCompanionSnippet = `// Android Companion App (Kotlin / OkHttp) — Post opt-in SMS, WhatsApp, or UPI alerts
POST ${baseOrigin}/api/protection/ingest/mobile-event
Authorization: Bearer ${generatedPairingToken || '<YOUR_ANDROID_PAIRING_TOKEN>'}
Content-Type: application/json

{
  "channel": "sms", // or "whatsapp" or "upi"
  "sender": "+91-98XXXXXX10",
  "messageText": "Notification preview text (never include OTP, UPI PIN, or passwords)",
  "deviceLabel": "Pixel Android Guard"
}`;

  const chromeExtensionSnippet = `// Chrome Extension Manifest V3 (background.js) — Real-Time URL Screening
chrome.tabs.onUpdated.addListener(async (_tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' || !tab.url || !tab.url.startsWith('http')) return;
  await fetch('${baseOrigin}/api/protection/ingest/browser-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ${generatedPairingToken || '<YOUR_CHROME_PAIRING_TOKEN>'}'
    },
    body: JSON.stringify({ url: tab.url, pageTitle: tab.title || '', browserLabel: 'Chrome MV3' })
  });
});`;

  if (loading && !dashboard) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-32 rounded-2xl border border-slate-800 bg-[#09122a]/70" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 rounded-xl border border-slate-800 bg-[#09122a]/70" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Master Real-Time Protection Status Banner */}
      <DepthCard glow={isMasterActive ? 'emerald' : 'amber'} interactive={false}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${
                isMasterActive
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.25)]'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              }`}
            >
              {isMasterActive ? (
                <ShieldCheck className="h-6 w-6" />
              ) : (
                <Pause className="h-6 w-6" />
              )}
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                  {t('realTime.title')}
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider ${
                    isMasterActive
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isMasterActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                    }`}
                  />
                  <span>{isMasterActive ? t('realTime.active') : t('realTime.paused')}</span>
                </span>
              </div>

              <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                {t('realTime.subtitle')}
              </p>

              <div className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/25 bg-cyan-950/35 px-3 py-1.5 text-xs text-cyan-200">
                <Lock className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                <span>{t('realTime.zeroCredentialPolicy')}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <ThreeDButton
              variant="secondary"
              size="sm"
              onClick={() => loadState(false)}
              disabled={Boolean(busyAction)}
              icon={<RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />}
            >
              {t('common.refresh')}
            </ThreeDButton>

            <ThreeDButton
              variant={isMasterActive ? 'danger' : 'success'}
              size="md"
              loading={busyAction === 'master'}
              onClick={handleToggleMasterProtection}
              icon={isMasterActive ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            >
              {isMasterActive ? t('realTime.pauseBtn') : t('realTime.resumeBtn')}
            </ThreeDButton>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-2.5 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-rose-300 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </DepthCard>

      {/* Summary Telemetry Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title={t('realTime.connectedSources')}
          value={`${connectedSourcesCount} / ${dashboard?.integrations.length || 4}`}
          subtitle={
            connectedSourcesCount === 0
              ? L('No active integration paired yet', 'ಇನ್ನೂ ಯಾವುದೇ ಸಕ್ರಿಯ ಏಕೀಕರಣ ಜೋಡಿಸಲಾಗಿಲ್ಲ', 'अभी तक कोई सक्रिय एकीकरण युग्मित नहीं')
              : L(`${connectedSourcesCount} source(s) authorized`, `${connectedSourcesCount} ಮೂಲ(ಗಳು) ಅಧಿಕೃತಗೊಂಡಿವೆ`, `${connectedSourcesCount} स्रोत अधिकृत`)
          }
          icon={Activity}
          accentColor={connectedSourcesCount > 0 ? 'emerald' : 'cyan'}
        />
        <StatCard
          title={t('realTime.eventsScreened')}
          value={dashboard?.stats.totalScanned ?? 0}
          subtitle={L(`${dashboard?.stats.safeCount ?? 0} classified Safe`, `${dashboard?.stats.safeCount ?? 0} ಸುರಕ್ಷಿತ ಎಂದು ವರ್ಗೀಕರಿಸಲಾಗಿದೆ`, `${dashboard?.stats.safeCount ?? 0} सुरक्षित वर्गीकृत`)}
          icon={ShieldCheck}
          accentColor="cyan"
        />
        <StatCard
          title={t('realTime.suspiciousFlagged')}
          value={dashboard?.stats.suspiciousCount ?? 0}
          subtitle={L('Requires manual verification', 'ಹಸ್ತಚಾಲಿತ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ', 'मैन्युअल सत्यापन आवश्यक')}
          icon={AlertTriangle}
          accentColor="amber"
        />
        <StatCard
          title={t('realTime.highRiskAlerts')}
          value={dashboard?.stats.highRiskCount ?? 0}
          subtitle={L(`${dashboard?.stats.unreadNotifications ?? 0} unread notification(s)`, `${dashboard?.stats.unreadNotifications ?? 0} ಓದದ ಅಧಿಸೂಚನೆ(ಗಳು)`, `${dashboard?.stats.unreadNotifications ?? 0} अपठित सूचना(एँ)`)}
          icon={ShieldAlert}
          accentColor="rose"
        />
      </div>

      {/* Connected Integrations & Permission Management */}
      <HolographicPanel
        title={t('realTime.integrationsTitle')}
        subtitle={t('realTime.integrationsSubtitle')}
        icon={<KeyRound className="h-5 w-5" />}
        glow="cyan"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 1. Gmail Workspace Integration */}
          {(() => {
            const gmail = integrationMap.get('gmail');
            const isConnected = gmail?.status === 'connected' || gmail?.status === 'paused';
            return (
              <div className="rounded-xl border border-slate-800/90 bg-[#0b142c]/90 p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
                        <Mail className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="font-bold text-white text-base">
                          {L('Gmail Phishing Monitor', 'Gmail ಫಿಶಿಂಗ್ ಮಾನಿಟರ್', 'Gmail फ़िशिंग मॉनिटर')}
                        </h4>
                        <p className="text-xs text-slate-400">
                          {gmail?.accountLabel || L('Google Workspace Read-Only OAuth', 'Google Workspace ಓದಲು-ಮಾತ್ರ OAuth', 'Google Workspace केवल-पढ़ने हेतु OAuth')}
                        </p>
                      </div>
                    </div>
                    {renderIntegrationStatusBadge(gmail?.status || 'not_connected', statusLabels)}
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    {L(
                      'Screens recent inbox subjects, senders, snippets, and embedded URLs for phishing and BEC wire fraud. Token stays strictly in browser memory.',
                      'ಫಿಶಿಂಗ್ ಮತ್ತು ವಂಚನೆಗಾಗಿ ಇತ್ತೀಚಿನ ಇನ್‌ಬಾಕ್ಸ್ ವಿಷಯಗಳು, ಕಳುಹಿಸುವವರು ಮತ್ತು URL ಗಳನ್ನು ಪರಿಶೀಲಿಸುತ್ತದೆ. ಟೋಕನ್ ಬ್ರೌಸರ್ ಮೆಮೊರಿಯಲ್ಲಿಯೇ ಸುರಕ್ಷಿತವಾಗಿರುತ್ತದೆ.',
                      'फ़िशिंग और वायर धोखाधड़ी के लिए हाल के इनबॉक्स विषय, प्रेषक और URL की जांच करता है। टोकन केवल ब्राउज़र मेमोरी में रहता है।'
                    )}
                  </p>

                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400 space-y-1">
                    <div className="font-semibold text-slate-300">
                      {L('Permission Scope:', 'ಅನುಮತಿ ವ್ಯಾಪ್ತಿ:', 'अनुमति क्षेत्र:')}
                    </div>
                    <div className="font-mono text-cyan-300 break-all">
                      https://www.googleapis.com/auth/gmail.readonly
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-slate-400 tabular-nums">
                      <span>{L('Screened:', 'ಪರಿಶೀಲಿಸಿದವು:', 'जांचे गए:')} {gmail?.eventsProcessed ?? 0}</span>
                      <span>{L('Last Sync:', 'ಕೊನೆಯ ಸಿಂಕ್:', 'अंतिम सिंक:')} {formatTimestamp(gmail?.lastHeartbeatAt, neverLabel, dateLocale)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800/80">
                  {!isConnected ? (
                    <button
                      type="button"
                      onClick={handleConnectGmail}
                      disabled={busyAction === 'gmail-connect'}
                      className="inline-flex items-center justify-center gap-2.5 rounded-xl border border-slate-300/80 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-900 shadow hover:bg-slate-100 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.09.73-2.49 1.16-4.23 1.16-3.25 0-6.01-2.19-7-5.15H.98v3.14C3.02 21.19 7.21 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5 14c-.25-.73-.39-1.51-.39-2.32s.14-1.59.39-2.32V6.22H.98A11.96 11.96 0 0 0 0 11.68c0 1.94.46 3.77 1.28 5.46L5 14Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.08 1.19 15.3 0 12 0 7.21 0 3.02 2.81.98 6.86L5 10c.99-2.96 3.75-5.25 7-5.25Z"
                        />
                      </svg>
                      <span>
                        {busyAction === 'gmail-connect'
                          ? L('Connecting...', 'ಸಂಪರ್ಕಿಸಲಾಗುತ್ತಿದೆ...', 'जोड़ रहे हैं...')
                          : L('Sign in with Google', 'Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ', 'Google से साइन इन करें')}
                      </span>
                    </button>
                  ) : (
                    <>
                      <ThreeDButton
                        variant="primary"
                        size="sm"
                        loading={busyAction === 'gmail-scan'}
                        disabled={!isMasterActive}
                        onClick={handleScanGmailInbox}
                        icon={<RefreshCw className="h-3.5 w-3.5" />}
                      >
                        {t('realTime.scanGmail')}
                      </ThreeDButton>
                      <ThreeDButton
                        variant="secondary"
                        size="sm"
                        loading={busyAction === 'disconnect-gmail'}
                        onClick={() => handleDisconnectIntegration('gmail')}
                        icon={<Unplug className="h-3.5 w-3.5" />}
                      >
                        {t('realTime.disconnect')}
                      </ThreeDButton>
                    </>
                  )}
                </div>
              </div>
            );
          })()}

          {/* 2. Android Companion App Integration */}
          {(() => {
            const android = integrationMap.get('android');
            const isConnected = android?.status === 'connected' || android?.status === 'paused';
            return (
              <div className="rounded-xl border border-slate-800/90 bg-[#0b142c]/90 p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
                        <Smartphone className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="font-bold text-white text-base">
                          {L('Android Companion App', 'Android ಕಂಪ್ಯಾನಿಯನ್ ಆ್ಯಪ್', 'Android कम्पैनियन ऐप')}
                        </h4>
                        <p className="text-xs text-slate-400">
                          {android?.accountLabel || L('No companion device connected', 'ಯಾವುದೇ ಕಂಪ್ಯಾನಿಯನ್ ಸಾಧನ ಸಂಪರ್ಕಗೊಂಡಿಲ್ಲ', 'कोई कम्पैनियन डिवाइस जुड़ा नहीं')}
                        </p>
                      </div>
                    </div>
                    {renderIntegrationStatusBadge(android?.status || 'not_connected', statusLabels)}
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    {L(
                      'Receives opt-in SMS, WhatsApp notification previews, and UPI payment alert events from the native Android companion bridge. Remains Not Connected until paired and active.',
                      'ಸ್ಥಳೀಯ Android ಕಂಪ್ಯಾನಿಯನ್ ಸೇತುವೆಯಿಂದ SMS, WhatsApp ಅಧಿಸೂಚನೆ ಪೂರ್ವವೀಕ್ಷಣೆ ಮತ್ತು UPI ಪಾವತಿ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಪಡೆಯುತ್ತದೆ.',
                      'नेटिव Android कम्पैनियन ब्रिज से SMS, WhatsApp नोटिफिकेशन प्रीव्यू और UPI भुगतान अलर्ट प्राप्त करता है। पेयर होने तक जुड़ा नहीं रहता है।'
                    )}
                  </p>

                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400 space-y-1">
                    <div className="font-semibold text-slate-300">
                      {L('Supported Channels:', 'ಬೆಂಬಲಿತ ಚಾನಲ್‌ಗಳು:', 'समर्थित चैनल:')}
                    </div>
                    <div className="text-slate-300">
                      {L(
                        'SMS Monitoring • WhatsApp Notifications • UPI Risk Alerts',
                        'SMS ಮೇಲ್ವಿಚಾರಣೆ • WhatsApp ಅಧಿಸೂಚನೆಗಳು • UPI ಅಪಾಯ ಎಚ್ಚರಿಕೆಗಳು',
                        'SMS निगरानी • WhatsApp सूचनाएँ • UPI जोखिम अलर्ट'
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 tabular-nums">
                      <span>{L('Events:', 'ಘಟನೆಗಳು:', 'इवेंट्स:')} {android?.eventsProcessed ?? 0}</span>
                      <span>
                        {L('Key:', 'ಕೀ:', 'कुंजी:')} {android?.tokenPrefix ? android.tokenPrefix : L('None issued', 'ಯಾವುದೂ ಇಲ್ಲ', 'कोई जारी नहीं')}
                      </span>
                      <span>{L('Heartbeat:', 'ಸಂಪರ್ಕ:', 'हार्टबीट:')} {formatTimestamp(android?.lastHeartbeatAt, neverLabel, dateLocale)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800/80">
                  <ThreeDButton
                    variant={isConnected ? 'secondary' : 'primary'}
                    size="sm"
                    onClick={() => {
                      setPairingTarget('android');
                      setPairingConsentChecked(Boolean(android?.consentGranted));
                      setGeneratedPairingToken(null);
                    }}
                    icon={<KeyRound className="h-3.5 w-3.5" />}
                  >
                    {android?.tokenPrefix
                      ? L('Manage Companion Key', 'ಕಂಪ್ಯಾನಿಯನ್ ಕೀ ನಿರ್ವಹಿಸಿ', 'कम्पैनियन कुंजी प्रबंधित करें')
                      : L('Pair Android Companion', 'Android ಕಂಪ್ಯಾನಿಯನ್ ಜೋಡಿಸಿ', 'Android कम्पैनियन पेयर करें')}
                  </ThreeDButton>

                  {(isConnected || android?.tokenPrefix) && (
                    <ThreeDButton
                      variant="danger"
                      size="sm"
                      loading={busyAction === 'disconnect-android'}
                      onClick={() => handleDisconnectIntegration('android')}
                      icon={<Unplug className="h-3.5 w-3.5" />}
                    >
                      {t('realTime.disconnect')}
                    </ThreeDButton>
                  )}
                </div>
              </div>
            );
          })()}

          {/* 3. Chrome Browser Extension Integration */}
          {(() => {
            const chrome = integrationMap.get('chrome');
            const isConnected = chrome?.status === 'connected' || chrome?.status === 'paused';
            return (
              <div className="rounded-xl border border-slate-800/90 bg-[#0b142c]/90 p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-purple-500/30 bg-purple-500/10 text-purple-300">
                        <Chrome className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="font-bold text-white text-base">
                          {L('Chrome Browser Extension', 'Chrome ಬ್ರೌಸರ್ ವಿಸ್ತರಣೆ', 'Chrome ब्राउज़र एक्सटेंशन')}
                        </h4>
                        <p className="text-xs text-slate-400">
                          {chrome?.accountLabel || L('Manifest V3 extension not connected', 'Manifest V3 ವಿಸ್ತರಣೆ ಸಂಪರ್ಕಗೊಂಡಿಲ್ಲ', 'Manifest V3 एक्सटेंशन जुड़ा नहीं')}
                        </p>
                      </div>
                    </div>
                    {renderIntegrationStatusBadge(chrome?.status || 'not_connected', statusLabels)}
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    {L(
                      'Automatic URL phishing screening for visited browser tabs via the FinShield Manifest V3 extension bridge. Remains Not Connected until extension handshake.',
                      'FinShield Manifest V3 ವಿಸ್ತರಣೆಯ ಮೂಲಕ ಭೇಟಿ ನೀಡಿದ ಬ್ರೌಸರ್ ಟ್ಯಾಬ್‌ಗಳ ಸ್ವಯಂಚಾಲಿತ URL ಫಿಶಿಂಗ್ ಪರಿಶೀಲನೆ.',
                      'FinShield Manifest V3 एक्सटेंशन के ज़रिए देखे गए ब्राउज़र टैब के लिए स्वचालित URL फ़िशिंग जांच।'
                    )}
                  </p>

                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400 space-y-1">
                    <div className="font-semibold text-slate-300">
                      {L('Required Browser Permission:', 'ಅಗತ್ಯವಿರುವ ಬ್ರೌಸರ್ ಅನುಮತಿ:', 'आवश्यक ब्राउज़र अनुमति:')}
                    </div>
                    <div className="text-slate-300">
                      {L('Active Tab URL Verification (No form passwords)', 'ಸಕ್ರಿಯ ಟ್ಯಾಬ್ URL ಪರಿಶೀಲನೆ (ಪಾಸ್‌ವರ್ಡ್ ಇಲ್ಲ)', 'सक्रिय टैब URL सत्यापन (कोई फ़ॉर्म पासवर्ड नहीं)')}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 tabular-nums">
                      <span>{L('URLs Checked:', 'ಪರಿಶೀಲಿಸಿದ URLಗಳು:', 'जांचे गए URL:')} {chrome?.eventsProcessed ?? 0}</span>
                      <span>
                        {L('Key:', 'ಕೀ:', 'कुंजी:')} {chrome?.tokenPrefix ? chrome.tokenPrefix : L('None issued', 'ಯಾವುದೂ ಇಲ್ಲ', 'कोई जारी नहीं')}
                      </span>
                      <span>{L('Heartbeat:', 'ಸಂಪರ್ಕ:', 'हार्टबीट:')} {formatTimestamp(chrome?.lastHeartbeatAt, neverLabel, dateLocale)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800/80">
                  <ThreeDButton
                    variant={isConnected ? 'secondary' : 'primary'}
                    size="sm"
                    onClick={() => {
                      setPairingTarget('chrome');
                      setPairingConsentChecked(Boolean(chrome?.consentGranted));
                      setGeneratedPairingToken(null);
                    }}
                    icon={<KeyRound className="h-3.5 w-3.5" />}
                  >
                    {chrome?.tokenPrefix
                      ? L('Manage Extension Key', 'ವಿಸ್ತರಣೆ ಕೀ ನಿರ್ವಹಿಸಿ', 'एक्सटेंशन कुंजी प्रबंधित करें')
                      : L('Pair Chrome Extension', 'Chrome ವಿಸ್ತರಣೆ ಜೋಡಿಸಿ', 'Chrome एक्सटेंशन पेयर करें')}
                  </ThreeDButton>

                  {(isConnected || chrome?.tokenPrefix) && (
                    <ThreeDButton
                      variant="danger"
                      size="sm"
                      loading={busyAction === 'disconnect-chrome'}
                      onClick={() => handleDisconnectIntegration('chrome')}
                      icon={<Unplug className="h-3.5 w-3.5" />}
                    >
                      {t('realTime.disconnect')}
                    </ThreeDButton>
                  )}
                </div>
              </div>
            );
          })()}

          {/* 4. Instant Security Notification Source */}
          {(() => {
            const notif = integrationMap.get('browser_notifications');
            const isConnected = notif?.status === 'connected' || notif?.status === 'paused';
            return (
              <div className="rounded-xl border border-slate-800/90 bg-[#0b142c]/90 p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300">
                        <BellRing className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="font-bold text-white text-base">
                          {L('Instant Security Notifications', 'ತಕ್ಷಣದ ಭದ್ರತಾ ಅಧಿಸೂಚನೆಗಳು', 'तत्काल सुरक्षा सूचनाएँ')}
                        </h4>
                        <p className="text-xs text-slate-400">
                          {notif?.accountLabel || L('Browser Web Notifications API', 'ಬ್ರೌಸರ್ ವೆಬ್ ಅಧಿಸೂಚನೆ API', 'ब्राउज़र वेब सूचना API')}
                        </p>
                      </div>
                    </div>
                    {renderIntegrationStatusBadge(notif?.status || 'not_connected', statusLabels)}
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    {L(
                      'Dispatches immediate browser security notifications whenever any connected stream detects a Suspicious or High Risk threat.',
                      'ಯಾವುದೇ ಸಂಪರ್ಕಿತ ಸ್ಟ್ರೀಮ್ ಅನುಮಾನಾಸ್ಪದ ಅಥವಾ ಹೆಚ್ಚಿನ ಅಪಾಯದ ಬೆದರಿಕೆಯನ್ನು ಪತ್ತೆಹಚ್ಚಿದಾಗ ತಕ್ಷಣವೇ ಬ್ರೌಸರ್ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಕಳುಹಿಸುತ್ತದೆ.',
                      'जब भी कोई जुड़ा स्रोत संदिग्ध या उच्च जोखिम का पता लगाता है तो तुरंत ब्राउज़र सुरक्षा सूचनाएँ भेजता है।'
                    )}
                  </p>

                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400 space-y-1">
                    <div className="font-semibold text-slate-300">
                      {L('Platform Permission:', 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಅನುಮತಿ:', 'प्लेटफ़ॉर्म अनुमति:')}
                    </div>
                    <div className="text-slate-300">
                      {L('Browser Notifications', 'ಬ್ರೌಸರ್ ಅಧಿಸೂಚನೆಗಳು', 'ब्राउज़र सूचनाएँ')} (
                      <span className="font-mono text-cyan-300">
                        {typeof Notification !== 'undefined'
                          ? Notification.permission
                          : L('unavailable', 'ಲಭ್ಯವಿಲ್ಲ', 'उपलब्ध नहीं')}
                      </span>
                      )
                    </div>
                    <div className="pt-1 tabular-nums">
                      {L('Total Alerts Recorded:', 'ದಾಖಲಾದ ಒಟ್ಟು ಎಚ್ಚರಿಕೆಗಳು:', 'दर्ज कुल अलर्ट:')} {dashboard?.notifications.length ?? 0}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800/80">
                  {!isConnected ? (
                    <ThreeDButton
                      variant="primary"
                      size="sm"
                      loading={busyAction === 'notifications-connect'}
                      onClick={handleRequestBrowserNotifications}
                      icon={<Bell className="h-3.5 w-3.5" />}
                    >
                      {t('realTime.enableAlerts')}
                    </ThreeDButton>
                  ) : (
                    <ThreeDButton
                      variant="secondary"
                      size="sm"
                      loading={busyAction === 'disconnect-browser_notifications'}
                      onClick={() => handleDisconnectIntegration('browser_notifications')}
                      icon={<Unplug className="h-3.5 w-3.5" />}
                    >
                      {L('Mute Desktop Alerts', 'ಡೆಸ್ಕ್‌ಟಾಪ್ ಎಚ್ಚರಿಕೆ ಮ್ಯೂಟ್ ಮಾಡಿ', 'डेस्कटॉप अलर्ट म्यूट करें')}
                    </ThreeDButton>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </HolographicPanel>

      {/* Channel Monitoring Controls */}
      <HolographicPanel
        title={t('realTime.channelsTitle')}
        subtitle={L(
          'Enable or disable individual threat monitoring channels. Actual protection requires the corresponding integration to be connected and protection Active.',
          'ಪ್ರತ್ಯೇಕ ಬೆದರಿಕೆ ಮೇಲ್ವಿಚಾರಣಾ ಚಾನಲ್‌ಗಳನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಿ ಅಥವಾ ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಿ. ನೈಜ ರಕ್ಷಣೆಗಾಗಿ ಏಕೀಕರಣವು ಸಂಪರ್ಕಗೊಂಡಿರಬೇಕು ಮತ್ತು ರಕ್ಷಣೆ ಸಕ್ರಿಯವಾಗಿರಬೇಕು.',
          'अलग-अलग खतरा निगरानी चैनलों को सक्षम या अक्षम करें। वास्तविक सुरक्षा के लिए संबंधित एकीकरण जुड़ा होना और सुरक्षा सक्रिय होना आवश्यक है।'
        )}
        icon={<ShieldCheck className="h-5 w-5" />}
        glow="purple"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {(
            [
              { channel: 'sms' as ProtectionChannel, field: 'smsEnabled' as const },
              { channel: 'gmail' as ProtectionChannel, field: 'gmailEnabled' as const },
              { channel: 'whatsapp' as ProtectionChannel, field: 'whatsappEnabled' as const },
              { channel: 'browser_url' as ProtectionChannel, field: 'urlEnabled' as const },
              { channel: 'upi' as ProtectionChannel, field: 'upiEnabled' as const },
            ] as const
          ).map(({ channel, field }) => {
            const meta = CHANNEL_META[channel];
            const locMeta = localizedChannelMeta[channel];
            const Icon = meta.icon;
            const enabled = Boolean(dashboard?.settings[field]);
            const reqIntegration = integrationMap.get(meta.requiredIntegration);
            const sourceConnected = reqIntegration?.status === 'connected';
            const liveGuarding = isMasterActive && enabled && sourceConnected;

            return (
              <div
                key={channel}
                className="rounded-xl border border-slate-800 bg-[#0b142c]/85 p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-cyan-300">
                      <Icon className="h-4 w-4" />
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      disabled={busyAction === field}
                      onClick={() => handleToggleChannel(field, !enabled)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                        enabled ? 'bg-cyan-500' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                          enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div>
                    <div className="text-sm font-bold text-white">{locMeta.label}</div>
                    <div className="text-[11px] text-slate-400">{locMeta.sourceLabel}</div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/70 text-[11px] font-medium">
                  {liveGuarding ? (
                    <span className="text-emerald-300 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      {L('Actively Monitoring', 'ಸಕ್ರಿಯವಾಗಿ ಮೇಲ್ವಿಚಾರಣೆ ನಡೆಸುತ್ತಿದೆ', 'सक्रिय निगरानी')}
                    </span>
                  ) : !isMasterActive ? (
                    <span className="text-amber-300">{L('Paused Globally', 'ಜಾಗತಿಕವಾಗಿ ವಿರಾಮಗೊಂಡಿದೆ', 'वैश्विक स्तर पर विराम')}</span>
                  ) : !enabled ? (
                    <span className="text-slate-400">{L('Disabled by Policy', 'ನೀತಿಯಿಂದ ನಿಷ್ಕ್ರಿಯಗೊಂಡಿದೆ', 'नीति द्वारा अक्षम')}</span>
                  ) : (
                    <span className="text-slate-400">
                      {L('Waiting:', 'ನಿರೀಕ್ಷಿಸುತ್ತಿದೆ:', 'प्रतीक्षारत:')} {locMeta.sourceLabel}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </HolographicPanel>

      {/* Live Threat Feed + Instant Security Notification History */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Recent Detected Threats */}
        <div className="xl:col-span-8">
          <HolographicPanel
            title={t('realTime.feedTitle')}
            subtitle={L(
              'Real-time risk classifications across Safe, Suspicious, and High Risk using FinShield engines.',
              'FinShield ಎಂಜಿನ್‌ಗಳನ್ನು ಬಳಸಿಕೊಂಡು ಸುರಕ್ಷಿತ, ಅನುಮಾನಾಸ್ಪದ ಮತ್ತು ಹೆಚ್ಚಿನ ಅಪಾಯದ ನೈಜ-ಸಮಯದ ವರ್ಗೀಕರಣಗಳು.',
              'FinShield इंजन का उपयोग करके सुरक्षित, संदिग्ध और उच्च जोखिम का रीयल-टाइम वर्गीकरण।'
            )}
            icon={<ShieldAlert className="h-5 w-5" />}
            glow="cyan"
          >
            {/* Filters */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-800/80">
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'sms', 'gmail', 'whatsapp', 'browser_url', 'upi'] as const).map(
                  (ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setChannelFilter(ch)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        channelFilter === ch
                          ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                          : 'bg-slate-900/80 text-slate-400 border border-slate-800 hover:text-white'
                      }`}
                    >
                      {ch === 'all' ? L('All Channels', 'ಎಲ್ಲಾ ಚಾನಲ್‌ಗಳು', 'सभी चैनल') : localizedChannelMeta[ch].shortLabel}
                    </button>
                  )
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['all', 'High Risk', 'Suspicious', 'Safe'] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setRiskFilter(tier)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      riskFilter === tier
                        ? 'bg-purple-500/20 text-purple-200 border border-purple-500/40'
                        : 'bg-slate-900/80 text-slate-400 border border-slate-800 hover:text-white'
                    }`}
                  >
                    {tier === 'all' ? L('All Risk Tiers', 'ಎಲ್ಲಾ ಅಪಾಯ ಮಟ್ಟಗಳು', 'सभी जोखिम स्तर') : localizeClassification(tier)}
                  </button>
                ))}
              </div>
            </div>

            {filteredEvents.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2 rounded-xl border border-dashed border-slate-800 bg-slate-950/40">
                <ShieldCheck className="h-9 w-9 text-cyan-400/70 mx-auto" />
                <div className="text-sm font-bold text-white">{t('realTime.noEvents')}</div>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  {L(
                    'Connect Gmail to scan your inbox now, or pair your Android Companion / Chrome Extension to stream real-time SMS, WhatsApp, UPI, and URL detections here.',
                    'ನಿಮ್ಮ ಇನ್‌ಬಾಕ್ಸ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಲು Gmail ಸಂಪರ್ಕಿಸಿ, ಅಥವಾ ನೈಜ-ಸಮಯದ SMS, WhatsApp, UPI ಮತ್ತು URL ಪತ್ತೆಗಾಗಿ ನಿಮ್ಮ Android ಕಂಪ್ಯಾನಿಯನ್ / Chrome ವಿಸ್ತರಣೆಯನ್ನು ಜೋಡಿಸಿ.',
                    'अपना इनबॉक्स स्कैन करने के लिए Gmail जोड़ें, या रीयल-टाइम SMS, WhatsApp, UPI और URL पहचान के लिए Android कम्पैनियन / Chrome एक्सटेंशन पेयर करें।'
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredEvents.map((evt) => {
                  const meta = CHANNEL_META[evt.channel];
                  const locMeta = localizedChannelMeta[evt.channel];
                  const ChannelIcon = meta.icon;
                  const alreadyEscalated = Boolean(escalatedEventIds[evt.id]);

                  return (
                    <div
                      key={evt.id}
                      className="rounded-xl border border-slate-800/90 bg-[#0b142c]/90 p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-cyan-300">
                              <ChannelIcon className="h-3 w-3" />
                              <span>{locMeta.shortLabel}</span>
                            </span>
                            <span className="text-xs font-mono text-slate-400 truncate max-w-xs">
                              {evt.senderOrSource}
                            </span>
                          </div>
                          <div className="text-sm font-bold text-white break-words">
                            {evt.subjectOrTarget}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {renderClassificationBadge(evt.classification, evt.riskScore, localizeClassification(evt.classification))}
                          <span className="text-[11px] font-mono text-slate-400">
                            {formatTimestamp(evt.detectedAt, neverLabel, dateLocale)}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-slate-300 bg-slate-950/60 border border-slate-800/80 rounded-lg px-3 py-2 break-words">
                        {evt.contentSnippet}
                      </p>

                      <div className="text-xs text-slate-300 space-y-1">
                        <div>
                          <span className="font-semibold text-slate-200">{L('Assessment:', 'ಮೌಲ್ಯಮಾಪನ:', 'मूल्यांकन:')} </span>
                          {evt.explanation}
                        </div>
                        <div>
                          <span className="font-semibold text-cyan-300">{L('Guidance:', 'ಮಾರ್ಗದರ್ಶನ:', 'मार्गदर्शन:')} </span>
                          {evt.recommendedAction}
                        </div>
                      </div>

                      {evt.indicators.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {evt.indicators.map((ind, idx) => (
                            <span
                              key={`${evt.id}-ind-${idx}`}
                              className="rounded bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 border border-slate-800"
                            >
                              {ind}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/70">
                        {evt.classification !== 'Safe' && (
                          <button
                            type="button"
                            disabled={alreadyEscalated}
                            onClick={() => handleEscalateEvent(evt)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            <span>
                              {alreadyEscalated
                                ? L('Saved to Incident Center', 'ಘಟನೆ ಕೇಂದ್ರದಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ', 'घटना केंद्र में सहेजा गया')
                                : L('Escalate to Incident Center', 'ಘಟನೆ ಕೇಂದ್ರಕ್ಕೆ ರವಾನಿಸಿ', 'घटना केंद्र में भेजें')}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            onNavigateToCopilot(
                              L(
                                `Explain this ${locMeta.shortLabel} alert (${localizeClassification(evt.classification)}, score ${evt.riskScore}/100) from "${evt.senderOrSource}": ${evt.subjectOrTarget} — ${evt.contentSnippet}`,
                                `"${evt.senderOrSource}" ನಿಂದ ಬಂದ ಈ ${locMeta.shortLabel} ಎಚ್ಚರಿಕೆಯನ್ನು (${localizeClassification(evt.classification)}, ಸ್ಕೋರ್ ${evt.riskScore}/100) ವಿವರಿಸಿ: ${evt.subjectOrTarget} — ${evt.contentSnippet}`,
                                `"${evt.senderOrSource}" से प्राप्त इस ${locMeta.shortLabel} अलर्ट (${localizeClassification(evt.classification)}, स्कोर ${evt.riskScore}/100) की व्याख्या करें: ${evt.subjectOrTarget} — ${evt.contentSnippet}`
                              )
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/35 bg-purple-500/10 px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/20 transition-colors cursor-pointer"
                        >
                          <BotMessageSquare className="h-3.5 w-3.5" />
                          <span>{L('Ask Safety Copilot', 'ಸುರಕ್ಷತಾ ಸಹಾಯಕವನ್ನು ಕೇಳಿ', 'सुरक्षा सहायक से पूछें')}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </HolographicPanel>
        </div>

        {/* Instant Security Notification History */}
        <div className="xl:col-span-4">
          <HolographicPanel
            title={t('realTime.notificationsTitle')}
            subtitle={L('Instant alerts generated for Suspicious and High Risk activity.', 'ಅನುಮಾನಾಸ್ಪದ ಮತ್ತು ಹೆಚ್ಚಿನ ಅಪಾಯದ ಚಟುವಟಿಕೆಗೆ ರಚಿಸಲಾದ ತಕ್ಷಣದ ಎಚ್ಚರಿಕೆಗಳು.', 'संदिग्ध और उच्च जोखिम गतिविधि के लिए उत्पन्न तत्काल अलर्ट।')}
            icon={<Bell className="h-5 w-5" />}
            glow="amber"
            headerAction={
              (dashboard?.stats.unreadNotifications ?? 0) > 0 ? (
                <button
                  type="button"
                  onClick={() => handleAckNotifications()}
                  disabled={busyAction === 'ack-all'}
                  className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  {t('realTime.acknowledgeAll')}
                </button>
              ) : undefined
            }
          >
            {!dashboard?.notifications.length ? (
              <div className="py-10 px-4 text-center space-y-2 rounded-xl border border-dashed border-slate-800 bg-slate-950/40">
                <CheckCircle2 className="h-8 w-8 text-emerald-400/70 mx-auto" />
                <div className="text-sm font-semibold text-white">{t('realTime.noNotifications')}</div>
                <p className="text-xs text-slate-400">
                  {L(
                    'Suspicious or High Risk detections automatically appear here with instant alert logs.',
                    'ಅನುಮಾನಾಸ್ಪದ ಅಥವಾ ಹೆಚ್ಚಿನ ಅಪಾಯದ ಪತ್ತೆಗಳು ತಕ್ಷಣದ ಎಚ್ಚರಿಕೆ ಲಾಗ್‌ಗಳೊಂದಿಗೆ ಇಲ್ಲಿ ಕಾಣಿಸಿಕೊಳ್ಳುತ್ತವೆ.',
                    'संदिग्ध या उच्च जोखिम पहचान तत्काल अलर्ट लॉग के साथ स्वचालित रूप से यहाँ दिखाई देती हैं।'
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[36rem] overflow-y-auto pr-1">
                {dashboard.notifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`rounded-xl border p-3.5 space-y-2 transition-colors ${
                      notif.read
                        ? 'border-slate-800/70 bg-slate-950/40'
                        : 'border-amber-500/40 bg-amber-950/15'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-white leading-snug">{notif.title}</div>
                      {renderClassificationBadge(notif.classification, undefined, localizeClassification(notif.classification))}
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed break-words">
                      {notif.message}
                    </p>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 pt-1">
                      <span className="font-mono">{formatTimestamp(notif.createdAt, neverLabel, dateLocale)}</span>
                      {!notif.read && (
                        <button
                          type="button"
                          onClick={() => handleAckNotifications(notif.id)}
                          className="text-cyan-300 hover:text-cyan-200 font-semibold cursor-pointer"
                        >
                          {L('Acknowledge', 'ದೃಢೀಕರಿಸಿ', 'पुष्टि करें')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </HolographicPanel>
        </div>
      </div>

      {/* Companion Pairing & Consent Modal (Android Companion / Chrome Extension) */}
      {pairingTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={L('Companion Integration Setup', 'ಕಂಪ್ಯಾನಿಯನ್ ಏಕೀಕರಣ ಸೆಟಪ್', 'कम्पैनियन एकीकरण सेटअप')}
        >
          <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl border border-cyan-500/35 bg-[#09122a] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15 text-cyan-300">
                  {pairingTarget === 'android' ? (
                    <Smartphone className="h-5 w-5" />
                  ) : (
                    <Chrome className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    {pairingTarget === 'android'
                      ? L('Android Companion App Integration', 'Android ಕಂಪ್ಯಾನಿಯನ್ ಆ್ಯಪ್ ಏಕೀಕರಣ', 'Android कम्पैनियन ऐप एकीकरण')
                      : L('Chrome Browser Extension Integration', 'Chrome ಬ್ರೌಸರ್ ವಿಸ್ತರಣೆ ಏಕೀಕರಣ', 'Chrome ब्राउज़र एक्सटेंशन एकीकरण')}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {L(
                      'Authenticated companion bridge · Zero PIN/OTP/Password collection',
                      'ದೃಢೀಕೃತ ಕಂಪ್ಯಾನಿಯನ್ ಸೇತುವೆ · PIN/OTP/ಪಾಸ್‌ವರ್ಡ್ ಸಂಗ್ರಹವಿಲ್ಲ',
                      'प्रमाणित कम्पैनियन ब्रिज · कोई PIN/OTP/पासवर्ड संग्रह नहीं'
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPairingTarget(null)}
                aria-label={t('common.close')}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/25 p-3.5 text-xs text-slate-200 space-y-1.5">
                <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" />
                  <span>{L('Explicit Permission & Privacy Scope', 'ಸ್ಪಷ್ಟ ಅನುಮತಿ ಮತ್ತು ಗೌಪ್ಯತೆ ವ್ಯಾಪ್ತಿ', 'स्पष्ट अनुमति और गोपनीयता क्षेत्र')}</span>
                </div>
                {pairingTarget === 'android' ? (
                  <p className="text-slate-300 leading-relaxed">
                    {L(
                      'The native Android companion listens only to opt-in SMS / WhatsApp notification previews and UPI payment alerts via NotificationListenerService. Payloads containing OTPs, UPI PINs, CVVs, or banking passwords are rejected by the server. Status remains Not Connected until your app sends a valid heartbeat.',
                      'ಸ್ಥಳೀಯ Android ಕಂಪ್ಯಾನಿಯನ್ ಕೇವಲ ಆಯ್ಕೆಮಾಡಿದ SMS / WhatsApp ಅಧಿಸೂಚನೆಗಳು ಮತ್ತು UPI ಪಾವತಿ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಮಾತ್ರ ಕೇಳುತ್ತದೆ. OTP, UPI PIN, CVV ಅಥವಾ ಬ್ಯಾಂಕ್ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಹೊಂದಿರುವ ಸಂದೇಶಗಳನ್ನು ಸರ್ವರ್ ತಿರಸ್ಕರಿಸುತ್ತದೆ.',
                      'नेटिव Android कम्पैनियन केवल ऑप्ट-इन SMS / WhatsApp नोटिफिकेशन प्रीव्यू और UPI भुगतान अलर्ट सुनता है। OTP, UPI PIN, CVV या बैंकिंग पासवर्ड वाले पेलोड सर्वर द्वारा अस्वीकार किए जाते हैं।'
                    )}
                  </p>
                ) : (
                  <p className="text-slate-300 leading-relaxed">
                    {L(
                      "The Chrome Manifest V3 extension screens visited http(s):// tab URLs against FinShield's URL phishing engine. It never reads page passwords, cookies, or form inputs. Status remains Not Connected until the extension connects.",
                      'Chrome Manifest V3 ವಿಸ್ತರಣೆಯು ಭೇಟಿ ನೀಡಿದ http(s):// ಟ್ಯಾಬ್ URLಗಳನ್ನು FinShield ಫಿಶಿಂಗ್ ಎಂಜಿನ್‌ನೊಂದಿಗೆ ಪರಿಶೀಲಿಸುತ್ತದೆ. ಇದು ಪಾಸ್‌ವರ್ಡ್‌ಗಳು, ಕುಕೀಗಳು ಅಥವಾ ಫಾರ್ಮ್ ಇನ್‌ಪುಟ್‌ಗಳನ್ನು ಓದುವುದಿಲ್ಲ.',
                      'Chrome Manifest V3 एक्सटेंशन देखे गए http(s):// टैब URL को FinShield के फ़िशिंग इंजन से जांचता है। यह पेज के पासवर्ड, कुकीज़ या फ़ॉर्म इनपुट कभी नहीं पढ़ता।'
                    )}
                  </p>
                )}
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/50 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pairingConsentChecked}
                  onChange={(e) => setPairingConsentChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-600 accent-cyan-500"
                />
                <span className="text-xs text-slate-300 leading-relaxed">
                  {pairingTarget === 'android'
                    ? L(
                        'I explicitly consent to pairing my Android companion app with FinShield Real-Time Protection and understand I can revoke this key anytime.',
                        'ನನ್ನ Android ಕಂಪ್ಯಾನಿಯನ್ ಆ್ಯಪ್ ಅನ್ನು FinShield ನೈಜ-ಸಮಯದ ರಕ್ಷಣೆಯೊಂದಿಗೆ ಜೋಡಿಸಲು ನಾನು ಸ್ಪಷ್ಟ ಸಮ್ಮತಿ ನೀಡುತ್ತೇನೆ ಮತ್ತು ಈ ಕೀಯನ್ನು ಯಾವಾಗ ಬೇಕಾದರೂ ಹಿಂಪಡೆಯಬಹುದು ಎಂದು ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದೇನೆ.',
                        'मैं अपने Android कम्पैनियन ऐप को FinShield रीयल-टाइम सुरक्षा के साथ पेयर करने की स्पष्ट सहमति देता हूँ और समझता हूँ कि मैं इस कुंजी को कभी भी रद्द कर सकता हूँ।'
                      )
                    : L(
                        'I explicitly consent to pairing my Chrome browser extension with FinShield Real-Time Protection and understand I can revoke this key anytime.',
                        'ನನ್ನ Chrome ಬ್ರೌಸರ್ ವಿಸ್ತರಣೆಯನ್ನು FinShield ನೈಜ-ಸಮಯದ ರಕ್ಷಣೆಯೊಂದಿಗೆ ಜೋಡಿಸಲು ನಾನು ಸ್ಪಷ್ಟ ಸಮ್ಮತಿ ನೀಡುತ್ತೇನೆ ಮತ್ತು ಈ ಕೀಯನ್ನು ಯಾವಾಗ ಬೇಕಾದರೂ ಹಿಂಪಡೆಯಬಹುದು ಎಂದು ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದೇನೆ.',
                        'मैं अपने Chrome ब्राउज़र एक्सटेंशन को FinShield रीयल-टाइम सुरक्षा के साथ पेयर करने की स्पष्ट सहमति देता हूँ और समझता हूँ कि मैं इस कुंजी को कभी भी रद्द कर सकता हूँ।'
                      )}
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <ThreeDButton
                  variant="primary"
                  size="sm"
                  disabled={!pairingConsentChecked}
                  loading={busyAction === `pair-${pairingTarget}`}
                  onClick={handleGeneratePairingKey}
                  icon={<KeyRound className="h-3.5 w-3.5" />}
                >
                  {generatedPairingToken
                    ? L('Regenerate Pairing Key', 'ಜೋಡಣೆ ಕೀ ಮರುರಚಿಸಿ', 'पेयरिंग कुंजी पुनः उत्पन्न करें')
                    : L('Generate Companion Pairing Key', 'ಕಂಪ್ಯಾನಿಯನ್ ಜೋಡಣೆ ಕೀ ರಚಿಸಿ', 'कम्पैनियन पेयरिंग कुंजी बनाएं')}
                </ThreeDButton>
              </div>

              {generatedPairingToken && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-300">
                      {L('One-Time Pairing Token (Store securely in companion app)', 'ಒಮ್ಮೆ ಬಳಸುವ ಜೋಡಣೆ ಟೋಕನ್ (ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಸಿ)', 'वन-टाइम पेयरिंग टोकन (कम्पैनियन ऐप में सुरक्षित रखें)')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText('token', generatedPairingToken)}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 cursor-pointer"
                    >
                      {copiedKey === 'token' ? (
                        <>
                          <Check className="h-3 w-3" />
                          <span>{t('common.copied')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>{L('Copy Token', 'ಟೋಕನ್ ನಕಲಿಸಿ', 'टोकन कॉपी करें')}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="rounded-lg bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-200 break-all border border-slate-800">
                    {generatedPairingToken}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200">
                    {pairingTarget === 'android'
                      ? L('Android Companion API Integration Spec', 'Android ಕಂಪ್ಯಾನಿಯನ್ API ಏಕೀಕರಣ ವಿವರ', 'Android कम्पैनियन API एकीकरण विवरण')
                      : L('Chrome Manifest V3 Extension Bridge Snippet', 'Chrome Manifest V3 ವಿಸ್ತರಣೆ ಕೋಡ್', 'Chrome Manifest V3 एक्सटेंशन स्निपेट')}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        'snippet',
                        pairingTarget === 'android'
                          ? androidCompanionSnippet
                          : chromeExtensionSnippet
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                  >
                    {copiedKey === 'snippet' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        <span>{t('common.copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>{L('Copy Snippet', 'ಕೋಡ್ ನಕಲಿಸಿ', 'स्निपेट कॉपी करें')}</span>
                      </>
                    )}
                  </button>
                </div>

                <pre className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-[11px] font-mono text-slate-300 overflow-x-auto leading-relaxed">
                  {pairingTarget === 'android' ? androidCompanionSnippet : chromeExtensionSnippet}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
