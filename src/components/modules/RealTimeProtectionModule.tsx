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

function formatTimestamp(iso?: string): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderClassificationBadge(classification: ThreatClassification, score?: number) {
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
      <span>{classification}</span>
      {typeof score === 'number' && (
        <span className="font-mono text-[11px] opacity-80 tabular-nums">({score})</span>
      )}
    </span>
  );
}

function renderIntegrationStatusBadge(status: IntegrationConnectionStatus) {
  if (status === 'connected') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
        <span>Connected</span>
      </span>
    );
  }
  if (status === 'paused') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
        <Pause className="h-3 w-3" />
        <span>Paused</span>
      </span>
    );
  }
  if (status === 'permission_denied') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
        <ShieldOff className="h-3 w-3" />
        <span>Permission Denied</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-xs font-semibold text-slate-300">
      <span className="h-2 w-2 rounded-full bg-slate-500" />
      <span>Not Connected</span>
    </span>
  );
}

export const RealTimeProtectionModule: React.FC<RealTimeProtectionModuleProps> = ({
  onSaveAsIncident,
  onNavigateToCopilot,
}) => {
  const { addToast } = useToast();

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
        title: nextStatus === 'active' ? 'Real-Time Protection Active' : 'Protection Paused',
        message:
          nextStatus === 'active'
            ? 'All connected monitoring integrations have resumed screening.'
            : 'Incoming monitoring paused. Companion events are ignored until resumed.',
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Status Update Failed',
        message: err?.message || 'Could not update protection status.',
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
        title: 'Channel Update Failed',
        message: err?.message || 'Unable to save channel toggle.',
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
        title: 'Gmail Monitor Connected',
        message: `Read-only phishing screening active for ${emailAddress}.`,
      });
      // Immediately perform an initial inbox scan if master protection is active and gmail toggle enabled
      if (updated.settings.masterStatus === 'active' && updated.settings.gmailEnabled) {
        await handleScanGmailInbox();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google sign-in for Gmail monitoring did not complete.');
      addToast({
        type: 'warning',
        title: 'Gmail Connection Cancelled',
        message: err?.message || 'Unable to authorize Gmail read-only access.',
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
        title: 'Gmail Inbox Scan Complete',
        message:
          result.scannedCount === 0
            ? 'All recent inbox emails are already screened.'
            : `Screened ${result.scannedCount} new email(s); ${threatCount} flagged.`,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to scan Gmail inbox.');
      addToast({
        type: 'warning',
        title: 'Gmail Scan Error',
        message: err?.message || 'Reconnect Gmail or ensure protection is active.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      addToast({
        type: 'warning',
        title: 'Unsupported Browser',
        message: 'Web Notifications API is not available in this browser.',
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
            ? 'Instant Security Alerts Enabled'
            : permission === 'denied'
              ? 'Browser Notifications Blocked'
              : 'Notification Permission Dismissed',
        message:
          permission === 'granted'
            ? 'You will receive real-time alerts for Suspicious and High Risk events.'
            : 'Allow notifications in browser site settings if you want desktop threat alerts.',
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Permission Error',
        message: err?.message || 'Could not request notification permission.',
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
        title: 'Integration Disconnected',
        message: `${integrationId.replace('_', ' ')} monitoring source disconnected and access revoked.`,
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Disconnect Failed',
        message: err?.message || 'Could not disconnect integration.',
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
        title: 'Companion Pairing Key Issued',
        message:
          'Copy the key into your companion app or extension. Status stays Not Connected until its first heartbeat.',
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Pairing Failed',
        message: err?.message || 'Could not generate pairing key.',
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
        title: 'Acknowledge Failed',
        message: err?.message || 'Could not mark notifications read.',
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
        title: 'Clipboard Unavailable',
        message: 'Copy the snippet manually from the code block.',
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
        summary: `${CHANNEL_META[evt.channel].label} (${evt.classification}) from ${evt.senderOrSource}: ${evt.explanation}`,
        rawDataSnippet: evt.contentSnippet,
        detectedIndicators: evt.indicators,
        recommendedActions: [evt.recommendedAction],
      });
      setEscalatedEventIds((prev) => ({ ...prev, [evt.id]: true }));
      addToast({
        type: 'success',
        title: 'Escalated to Incident Center',
        message: 'Threat evidence saved to your Incident Center queue.',
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Escalation Failed',
        message: err?.message || 'Could not create incident record.',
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
                  Real-Time Protection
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
                  <span>{isMasterActive ? 'Active' : 'Paused'}</span>
                </span>
              </div>

              <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                Monitors connected SMS, Gmail, WhatsApp, Chrome URL, and UPI alert streams using
                FinShield AI detection engines. Unpaired integrations remain truthfully{' '}
                <strong className="text-white">Not Connected</strong> until authorized.
              </p>

              <div className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/25 bg-cyan-950/35 px-3 py-1.5 text-xs text-cyan-200">
                <Lock className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                <span>
                  Zero-Credential Policy: FinShield never requests bank passwords, UPI PINs, or
                  OTPs.
                </span>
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
              Refresh Status
            </ThreeDButton>

            <ThreeDButton
              variant={isMasterActive ? 'danger' : 'success'}
              size="md"
              loading={busyAction === 'master'}
              onClick={handleToggleMasterProtection}
              icon={isMasterActive ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            >
              {isMasterActive ? 'Pause Protection' : 'Resume Protection'}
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
          title="Connected Sources"
          value={`${connectedSourcesCount} / ${dashboard?.integrations.length || 4}`}
          subtitle={
            connectedSourcesCount === 0
              ? 'No active integration paired yet'
              : `${connectedSourcesCount} source(s) authorized`
          }
          icon={Activity}
          accentColor={connectedSourcesCount > 0 ? 'emerald' : 'cyan'}
        />
        <StatCard
          title="Events Screened"
          value={dashboard?.stats.totalScanned ?? 0}
          subtitle={`${dashboard?.stats.safeCount ?? 0} classified Safe`}
          icon={ShieldCheck}
          accentColor="cyan"
        />
        <StatCard
          title="Suspicious Flagged"
          value={dashboard?.stats.suspiciousCount ?? 0}
          subtitle="Requires manual verification"
          icon={AlertTriangle}
          accentColor="amber"
        />
        <StatCard
          title="High Risk Alerts"
          value={dashboard?.stats.highRiskCount ?? 0}
          subtitle={`${dashboard?.stats.unreadNotifications ?? 0} unread notification(s)`}
          icon={ShieldAlert}
          accentColor="rose"
        />
      </div>

      {/* Connected Integrations & Permission Management */}
      <HolographicPanel
        title="Connected Integrations & Permissions"
        subtitle="Connect supported channels with explicit consent. Unavailable or unpaired integrations honestly remain Not Connected."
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
                        <h4 className="font-bold text-white text-base">Gmail Phishing Monitor</h4>
                        <p className="text-xs text-slate-400">
                          {gmail?.accountLabel || 'Google Workspace Read-Only OAuth'}
                        </p>
                      </div>
                    </div>
                    {renderIntegrationStatusBadge(gmail?.status || 'not_connected')}
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    Screens recent inbox subjects, senders, snippets, and embedded URLs for phishing
                    and BEC wire fraud. Token stays strictly in browser memory.
                  </p>

                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400 space-y-1">
                    <div className="font-semibold text-slate-300">Permission Scope:</div>
                    <div className="font-mono text-cyan-300 break-all">
                      https://www.googleapis.com/auth/gmail.readonly
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-slate-400 tabular-nums">
                      <span>Screened: {gmail?.eventsProcessed ?? 0}</span>
                      <span>Last Sync: {formatTimestamp(gmail?.lastHeartbeatAt)}</span>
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
                        {busyAction === 'gmail-connect' ? 'Connecting...' : 'Sign in with Google'}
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
                        Scan Inbox Now
                      </ThreeDButton>
                      <ThreeDButton
                        variant="secondary"
                        size="sm"
                        loading={busyAction === 'disconnect-gmail'}
                        onClick={() => handleDisconnectIntegration('gmail')}
                        icon={<Unplug className="h-3.5 w-3.5" />}
                      >
                        Disconnect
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
                        <h4 className="font-bold text-white text-base">Android Companion App</h4>
                        <p className="text-xs text-slate-400">
                          {android?.accountLabel || 'No companion device connected'}
                        </p>
                      </div>
                    </div>
                    {renderIntegrationStatusBadge(android?.status || 'not_connected')}
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    Receives opt-in SMS, WhatsApp notification previews, and UPI payment alert events
                    from the native Android companion bridge. Remains Not Connected until paired and
                    active.
                  </p>

                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400 space-y-1">
                    <div className="font-semibold text-slate-300">Supported Channels:</div>
                    <div className="text-slate-300">
                      SMS Monitoring • WhatsApp Notifications • UPI Risk Alerts
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 tabular-nums">
                      <span>Events: {android?.eventsProcessed ?? 0}</span>
                      <span>
                        Key: {android?.tokenPrefix ? android.tokenPrefix : 'None issued'}
                      </span>
                      <span>Heartbeat: {formatTimestamp(android?.lastHeartbeatAt)}</span>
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
                    {android?.tokenPrefix ? 'Manage Companion Key' : 'Pair Android Companion'}
                  </ThreeDButton>

                  {(isConnected || android?.tokenPrefix) && (
                    <ThreeDButton
                      variant="danger"
                      size="sm"
                      loading={busyAction === 'disconnect-android'}
                      onClick={() => handleDisconnectIntegration('android')}
                      icon={<Unplug className="h-3.5 w-3.5" />}
                    >
                      Disconnect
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
                        <h4 className="font-bold text-white text-base">Chrome Browser Extension</h4>
                        <p className="text-xs text-slate-400">
                          {chrome?.accountLabel || 'Manifest V3 extension not connected'}
                        </p>
                      </div>
                    </div>
                    {renderIntegrationStatusBadge(chrome?.status || 'not_connected')}
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    Automatic URL phishing screening for visited browser tabs via the FinShield
                    Manifest V3 extension bridge. Remains Not Connected until extension handshake.
                  </p>

                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400 space-y-1">
                    <div className="font-semibold text-slate-300">Required Browser Permission:</div>
                    <div className="text-slate-300">Active Tab URL Verification (No form passwords)</div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 tabular-nums">
                      <span>URLs Checked: {chrome?.eventsProcessed ?? 0}</span>
                      <span>
                        Key: {chrome?.tokenPrefix ? chrome.tokenPrefix : 'None issued'}
                      </span>
                      <span>Heartbeat: {formatTimestamp(chrome?.lastHeartbeatAt)}</span>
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
                    {chrome?.tokenPrefix ? 'Manage Extension Key' : 'Pair Chrome Extension'}
                  </ThreeDButton>

                  {(isConnected || chrome?.tokenPrefix) && (
                    <ThreeDButton
                      variant="danger"
                      size="sm"
                      loading={busyAction === 'disconnect-chrome'}
                      onClick={() => handleDisconnectIntegration('chrome')}
                      icon={<Unplug className="h-3.5 w-3.5" />}
                    >
                      Disconnect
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
                          Instant Security Notifications
                        </h4>
                        <p className="text-xs text-slate-400">
                          {notif?.accountLabel || 'Browser Web Notifications API'}
                        </p>
                      </div>
                    </div>
                    {renderIntegrationStatusBadge(notif?.status || 'not_connected')}
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    Dispatches immediate browser security notifications whenever any connected stream
                    detects a Suspicious or High Risk threat.
                  </p>

                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400 space-y-1">
                    <div className="font-semibold text-slate-300">Platform Permission:</div>
                    <div className="text-slate-300">
                      Browser Notifications (
                      <span className="font-mono text-cyan-300">
                        {typeof Notification !== 'undefined'
                          ? Notification.permission
                          : 'unavailable'}
                      </span>
                      )
                    </div>
                    <div className="pt-1 tabular-nums">
                      Total Alerts Recorded: {dashboard?.notifications.length ?? 0}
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
                      Enable Instant Alerts
                    </ThreeDButton>
                  ) : (
                    <ThreeDButton
                      variant="secondary"
                      size="sm"
                      loading={busyAction === 'disconnect-browser_notifications'}
                      onClick={() => handleDisconnectIntegration('browser_notifications')}
                      icon={<Unplug className="h-3.5 w-3.5" />}
                    >
                      Mute Desktop Alerts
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
        title="Channel Monitoring Policies"
        subtitle="Enable or disable individual threat monitoring channels. Actual protection requires the corresponding integration to be connected and protection Active."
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
                    <div className="text-sm font-bold text-white">{meta.label}</div>
                    <div className="text-[11px] text-slate-400">{meta.sourceLabel}</div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/70 text-[11px] font-medium">
                  {liveGuarding ? (
                    <span className="text-emerald-300 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      Actively Monitoring
                    </span>
                  ) : !isMasterActive ? (
                    <span className="text-amber-300">Paused Globally</span>
                  ) : !enabled ? (
                    <span className="text-slate-400">Disabled by Policy</span>
                  ) : (
                    <span className="text-slate-400">Waiting: {meta.sourceLabel}</span>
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
            title="Recent Detected Threats & Screened Events"
            subtitle="Real-time risk classifications across Safe, Suspicious, and High Risk using FinShield engines."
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
                      {ch === 'all' ? 'All Channels' : CHANNEL_META[ch].shortLabel}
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
                    {tier === 'all' ? 'All Risk Tiers' : tier}
                  </button>
                ))}
              </div>
            </div>

            {filteredEvents.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2 rounded-xl border border-dashed border-slate-800 bg-slate-950/40">
                <ShieldCheck className="h-9 w-9 text-cyan-400/70 mx-auto" />
                <div className="text-sm font-bold text-white">No screened events recorded yet</div>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Connect Gmail to scan your inbox now, or pair your Android Companion / Chrome
                  Extension to stream real-time SMS, WhatsApp, UPI, and URL detections here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredEvents.map((evt) => {
                  const meta = CHANNEL_META[evt.channel];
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
                              <span>{meta.shortLabel}</span>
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
                          {renderClassificationBadge(evt.classification, evt.riskScore)}
                          <span className="text-[11px] font-mono text-slate-400">
                            {formatTimestamp(evt.detectedAt)}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-slate-300 bg-slate-950/60 border border-slate-800/80 rounded-lg px-3 py-2 break-words">
                        {evt.contentSnippet}
                      </p>

                      <div className="text-xs text-slate-300 space-y-1">
                        <div>
                          <span className="font-semibold text-slate-200">Assessment: </span>
                          {evt.explanation}
                        </div>
                        <div>
                          <span className="font-semibold text-cyan-300">Guidance: </span>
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
                                ? 'Saved to Incident Center'
                                : 'Escalate to Incident Center'}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            onNavigateToCopilot(
                              `Explain this ${CHANNEL_META[evt.channel].shortLabel} alert (${evt.classification}, score ${evt.riskScore}/100) from "${evt.senderOrSource}": ${evt.subjectOrTarget} — ${evt.contentSnippet}`
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/35 bg-purple-500/10 px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/20 transition-colors cursor-pointer"
                        >
                          <BotMessageSquare className="h-3.5 w-3.5" />
                          <span>Ask Safety Copilot</span>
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
            title="Security Notification History"
            subtitle="Instant alerts generated for Suspicious and High Risk activity."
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
                  Mark all read
                </button>
              ) : undefined
            }
          >
            {!dashboard?.notifications.length ? (
              <div className="py-10 px-4 text-center space-y-2 rounded-xl border border-dashed border-slate-800 bg-slate-950/40">
                <CheckCircle2 className="h-8 w-8 text-emerald-400/70 mx-auto" />
                <div className="text-sm font-semibold text-white">No security alerts yet</div>
                <p className="text-xs text-slate-400">
                  Suspicious or High Risk detections automatically appear here with instant alert
                  logs.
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
                      {renderClassificationBadge(notif.classification)}
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed break-words">
                      {notif.message}
                    </p>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 pt-1">
                      <span className="font-mono">{formatTimestamp(notif.createdAt)}</span>
                      {!notif.read && (
                        <button
                          type="button"
                          onClick={() => handleAckNotifications(notif.id)}
                          className="text-cyan-300 hover:text-cyan-200 font-semibold cursor-pointer"
                        >
                          Acknowledge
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
          aria-label="Companion Integration Setup"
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
                      ? 'Android Companion App Integration'
                      : 'Chrome Browser Extension Integration'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Authenticated companion bridge · Zero PIN/OTP/Password collection
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPairingTarget(null)}
                aria-label="Close pairing dialog"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/25 p-3.5 text-xs text-slate-200 space-y-1.5">
                <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Explicit Permission & Privacy Scope</span>
                </div>
                {pairingTarget === 'android' ? (
                  <p className="text-slate-300 leading-relaxed">
                    The native Android companion listens only to opt-in SMS / WhatsApp notification
                    previews and UPI payment alerts via Android{' '}
                    <span className="font-mono text-cyan-300">NotificationListenerService</span>.
                    Payloads containing OTPs, UPI PINs, CVVs, or banking passwords are rejected by
                    the server. Status remains <strong>Not Connected</strong> until your app sends a
                    valid heartbeat.
                  </p>
                ) : (
                  <p className="text-slate-300 leading-relaxed">
                    The Chrome Manifest V3 extension screens visited{' '}
                    <span className="font-mono text-cyan-300">http(s)://</span> tab URLs against
                    FinShield&apos;s URL phishing engine. It never reads page passwords, cookies, or
                    form inputs. Status remains <strong>Not Connected</strong> until the extension
                    connects.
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
                  I explicitly consent to pairing my{' '}
                  {pairingTarget === 'android' ? 'Android companion app' : 'Chrome browser extension'}{' '}
                  with FinShield Real-Time Protection and understand I can revoke this key anytime.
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
                    ? 'Regenerate Pairing Key'
                    : 'Generate Companion Pairing Key'}
                </ThreeDButton>
              </div>

              {generatedPairingToken && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-300">
                      One-Time Pairing Token (Store securely in companion app)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText('token', generatedPairingToken)}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 cursor-pointer"
                    >
                      {copiedKey === 'token' ? (
                        <>
                          <Check className="h-3 w-3" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copy Token</span>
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
                      ? 'Android Companion API Integration Spec'
                      : 'Chrome Manifest V3 Extension Bridge Snippet'}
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
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy Snippet</span>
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
