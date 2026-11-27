import {
  IncidentRecord,
  AppNotification,
  ModelBenchmark,
  ScamScanHistoryEntry,
} from '../types';

const INCIDENTS_KEY = 'finshield_incidents_v1';
const NOTIFICATIONS_KEY = 'finshield_notifications_v1';
const SIMULATOR_KEY = 'finshield_simulator_progress_v1';
const SCAM_SCAN_HISTORY_KEY = 'finshield_scam_scan_history_v1';
const MAX_SCAM_SCAN_HISTORY = 15;

// Seed demo incidents for hackathon presentation
export const SEED_INCIDENTS: IncidentRecord[] = [
  {
    id: 'inc-9901',
    caseNumber: 'CASE-2026-0811',
    title: 'Bank KYC Deactivation Smishing Campaign',
    source: 'Message Scanner',
    riskLevel: 'Critical',
    riskScore: 94,
    status: 'Under Review',
    summary: 'SMS claiming immediate HDFC NetBanking suspension unless user clicks deceptive non-bank link to submit Aadhaar and OTP.',
    rawDataSnippet: 'Urgent: Your HDFC bank account #9821 will be blocked today due to expired KYC. Update immediately at http://hdfc-kyc-portal.xyz',
    detectedIndicators: ['Urgency & Coercion', 'Bank Impersonation', 'High-Risk .xyz TLD'],
    recommendedActions: [
      'Report sender ID to national phishing registry',
      'Request domain registrar takedown for hdfc-kyc-portal.xyz',
      'Alert internal retail banking fraud team',
    ],
    notes: [
      {
        id: 'note-1',
        text: 'Multiple regional customers reported receiving identical SMS from unassigned shortcode.',
        createdAt: '2026-10-16T14:20:00Z',
        author: 'Security Analyst R. Menon',
      },
    ],
    createdAt: '2026-10-16T14:10:00Z',
    updatedAt: '2026-10-16T15:30:00Z',
  },
  {
    id: 'inc-9902',
    caseNumber: 'CASE-2026-0812',
    title: 'High-Velocity Nocturnal Mule Transfers',
    source: 'Transaction CSV',
    riskLevel: 'High',
    riskScore: 82,
    status: 'New',
    summary: 'Batch CSV detected 4 consecutive UPI collect debits of ₹99,990 each executed within 6 minutes at 02:14 AM.',
    rawDataSnippet: 'TXN-90412 through TXN-90414: Rapid sequence to recipient MULE-9912 during off-hours window.',
    detectedIndicators: ['Velocity Anomaly (< 2 min gap)', 'Threshold Structuring (₹99,990)', 'Off-Hours Window'],
    recommendedActions: [
      'Temporarily restrict outgoing transfers on sender account ACC-8839',
      'Cross-reference recipient VPA against cybercrime mule database',
    ],
    notes: [],
    createdAt: '2026-10-16T18:45:00Z',
    updatedAt: '2026-10-16T18:45:00Z',
  },
  {
    id: 'inc-9903',
    caseNumber: 'CASE-2026-0813',
    title: 'Fake Cashback Portal Phishing URL',
    source: 'URL Scanner',
    riskLevel: 'Critical',
    riskScore: 91,
    status: 'Resolved',
    summary: 'Deceptive URL masquerading as official Google Pay reward scratch card page to harvest UPI VPAs and PINs.',
    rawDataSnippet: 'http://gpay-scratch-reward99.buzz/claim-cashback.html',
    detectedIndicators: ['Insecure HTTP Protocol', 'Disposable .buzz TLD', 'Brand Impersonation (GPAY)', 'Deceptive Keywords (cashback, claim)'],
    recommendedActions: [
      'Submitted automated abuse report to hosting provider',
      'Blacklisted on local proxy filtering rules',
    ],
    notes: [
      {
        id: 'note-2',
        text: 'Host taken down by upstream registrar after automated abuse notice.',
        createdAt: '2026-10-16T22:00:00Z',
        author: 'Threat Intel Bot',
      },
    ],
    createdAt: '2026-10-16T19:10:00Z',
    updatedAt: '2026-10-16T22:00:00Z',
  },
  {
    id: 'inc-9904',
    caseNumber: 'CASE-2026-0814',
    title: 'Marketplace Used Furniture QR Code Reversal',
    source: 'UPI Assistant',
    riskLevel: 'High',
    riskScore: 78,
    status: 'False Positive',
    summary: 'User queried an unverified QR payment for an online sale; determined to be a legitimate P2P vendor receipt upon secondary audit.',
    rawDataSnippet: 'Buyer requested QR scan for delivery fee settlement on standard store payment gateway.',
    detectedIndicators: ['Unusual Merchant Description'],
    recommendedActions: ['Marked as false positive after merchant registration check.'],
    notes: [
      {
        id: 'note-3',
        text: 'Customer verified store receipt with local physical outlet.',
        createdAt: '2026-10-17T00:15:00Z',
        author: 'Lead Auditor S. Rao',
      },
    ],
    createdAt: '2026-10-16T23:30:00Z',
    updatedAt: '2026-10-17T00:15:00Z',
  },
];

export const SEED_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'notif-1',
    title: 'Critical Threat Intercepted',
    message: 'High-risk bank KYC impersonation campaign detected and logged as CASE-2026-0811.',
    level: 'Critical',
    timestamp: '15 minutes ago',
    read: false,
    linkModule: 'incidents',
  },
  {
    id: 'notif-2',
    title: 'Transaction Anomaly Flagged',
    message: 'Batch upload identified 3 high-velocity transfers matching smurfing thresholds.',
    level: 'High',
    timestamp: '1 hour ago',
    read: false,
    linkModule: 'fraud',
  },
  {
    id: 'notif-3',
    title: 'Model Benchmark Available',
    message: 'Synthetic test benchmark completed with 94.2% precision on annotated financial phishing corpus.',
    level: 'Info',
    timestamp: '3 hours ago',
    read: true,
    linkModule: 'admin',
  },
];

// Labeled Benchmark Dataset for Module 9 (Admin & Intelligence Center)
export const BENCHMARK_EVALUATION: ModelBenchmark = {
  evaluated: true,
  datasetName: 'FinShield Synthetic Anti-Fraud Benchmark v2.4 (Annotated)',
  sampleSize: 1250,
  evaluatedAt: '2026-10-16T12:00:00Z',
  precision: 0.942,
  recall: 0.918,
  f1Score: 0.930,
  falsePositiveRate: 0.038,
  confusionMatrix: {
    truePositives: 551,
    falsePositives: 24,
    trueNegatives: 606,
    falseNegatives: 69,
  },
};

export function getStoredIncidents(): IncidentRecord[] {
  try {
    const raw = localStorage.getItem(INCIDENTS_KEY);
    if (!raw) {
      localStorage.setItem(INCIDENTS_KEY, JSON.stringify(SEED_INCIDENTS));
      return SEED_INCIDENTS;
    }
    return JSON.parse(raw);
  } catch {
    return SEED_INCIDENTS;
  }
}

export function saveIncident(incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>): IncidentRecord {
  const current = getStoredIncidents();
  const caseIdSuffix = 815 + current.length;
  const newIncident: IncidentRecord = {
    ...incident,
    id: `inc-${Date.now()}`,
    caseNumber: `CASE-2026-${caseIdSuffix}`,
    notes: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const updated = [newIncident, ...current];
  try {
    localStorage.setItem(INCIDENTS_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to save incident to localStorage', e);
  }

  // Generate an in-app notification if high or critical
  if (incident.riskLevel === 'High' || incident.riskLevel === 'Critical') {
    addNotification({
      title: `New ${incident.riskLevel} Incident Flagged`,
      message: `${incident.title} (${newIncident.caseNumber}) recorded in case repository.`,
      level: incident.riskLevel,
      linkModule: 'incidents',
    });
  }

  return newIncident;
}

export function updateIncidentStatus(id: string, status: IncidentRecord['status']): IncidentRecord | null {
  const current = getStoredIncidents();
  const index = current.findIndex((inc) => inc.id === id);
  if (index === -1) return null;

  current[index].status = status;
  current[index].updatedAt = new Date().toISOString();

  try {
    localStorage.setItem(INCIDENTS_KEY, JSON.stringify(current));
  } catch (e) {
    console.error(e);
  }

  addNotification({
    title: 'Incident Status Updated',
    message: `${current[index].caseNumber} status changed to ${status}.`,
    level: 'Info',
    linkModule: 'incidents',
  });

  return current[index];
}

export function addIncidentNote(id: string, text: string, author = 'Analyst User'): IncidentRecord | null {
  const current = getStoredIncidents();
  const index = current.findIndex((inc) => inc.id === id);
  if (index === -1) return null;

  const note = {
    id: `note-${Date.now()}`,
    text,
    createdAt: new Date().toISOString(),
    author,
  };

  current[index].notes.push(note);
  current[index].updatedAt = new Date().toISOString();

  try {
    localStorage.setItem(INCIDENTS_KEY, JSON.stringify(current));
  } catch (e) {
    console.error(e);
  }

  return current[index];
}

export function getStoredNotifications(): AppNotification[] {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_KEY);
    if (!raw) {
      localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(SEED_NOTIFICATIONS));
      return SEED_NOTIFICATIONS;
    }
    return JSON.parse(raw);
  } catch {
    return SEED_NOTIFICATIONS;
  }
}

export function addNotification(notif: Omit<AppNotification, 'id' | 'timestamp' | 'read'>): AppNotification {
  const current = getStoredNotifications();
  const newNotif: AppNotification = {
    ...notif,
    id: `notif-${Date.now()}`,
    timestamp: 'Just now',
    read: false,
  };
  const updated = [newNotif, ...current.slice(0, 19)];
  try {
    localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error(e);
  }
  return newNotif;
}

export function markAllNotificationsRead(): void {
  const current = getStoredNotifications().map((n) => ({ ...n, read: true }));
  try {
    localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(current));
  } catch (e) {
    console.error(e);
  }
}

export function getSimulatorProgress(): { completedScenarioIds: string[]; score: number; answers: Record<string, string> } {
  try {
    const raw = localStorage.getItem(SIMULATOR_KEY);
    if (!raw) {
      return { completedScenarioIds: [], score: 0, answers: {} };
    }
    return JSON.parse(raw);
  } catch {
    return { completedScenarioIds: [], score: 0, answers: {} };
  }
}

export function saveSimulatorProgress(data: { completedScenarioIds: string[]; score: number; answers: Record<string, string> }): void {
  try {
    localStorage.setItem(SIMULATOR_KEY, JSON.stringify(data));
  } catch (e) {
    console.error(e);
  }
}

export function getScamScanHistory(): ScamScanHistoryEntry[] {
  try {
    const raw = localStorage.getItem(SCAM_SCAN_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ScamScanHistoryEntry =>
        Boolean(
          item &&
            typeof item.id === 'string' &&
            typeof item.messageText === 'string' &&
            item.result &&
            typeof item.result.riskScore === 'number' &&
            (item.result.classification === 'Safe' ||
              item.result.classification === 'Suspicious' ||
              item.result.classification === 'High Risk')
        )
    );
  } catch {
    return [];
  }
}

export function saveScamScanHistory(
  entry: Omit<ScamScanHistoryEntry, 'id' | 'scannedAt'>
): ScamScanHistoryEntry[] {
  const current = getScamScanHistory();
  const newEntry: ScamScanHistoryEntry = {
    ...entry,
    id: `scan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    scannedAt: entry.result.timestamp || new Date().toISOString(),
  };

  const updated = [newEntry, ...current].slice(0, MAX_SCAM_SCAN_HISTORY);
  try {
    localStorage.setItem(SCAM_SCAN_HISTORY_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to save scam scan history to localStorage', e);
  }
  return updated;
}

export function deleteScamScanHistoryEntry(id: string): ScamScanHistoryEntry[] {
  const updated = getScamScanHistory().filter((item) => item.id !== id);
  try {
    localStorage.setItem(SCAM_SCAN_HISTORY_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to update scam scan history in localStorage', e);
  }
  return updated;
}

export function clearScamScanHistory(): void {
  try {
    localStorage.removeItem(SCAM_SCAN_HISTORY_KEY);
  } catch (e) {
    console.error('Failed to clear scam scan history from localStorage', e);
  }
}

const RULE_SENSITIVITY_KEY = 'finshield_rule_sensitivity_v1';
const ANALYST_FEEDBACK_KEY = 'finshield_analyst_feedback_v1';

export type StoredRuleSensitivity = 'Relaxed' | 'Standard' | 'Strict';

export interface StoredAnalystFeedback {
  id: string;
  rule: string;
  type: 'True Positive' | 'False Positive';
  comment: string;
  timestamp: string;
}

export function getStoredRuleSensitivity(): StoredRuleSensitivity {
  try {
    const raw = localStorage.getItem(RULE_SENSITIVITY_KEY);
    if (raw === 'Relaxed' || raw === 'Standard' || raw === 'Strict') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'Standard';
}

export function saveRuleSensitivity(level: StoredRuleSensitivity): void {
  try {
    localStorage.setItem(RULE_SENSITIVITY_KEY, level);
  } catch (e) {
    console.error('Failed to save rule sensitivity', e);
  }
}

const DEFAULT_ANALYST_FEEDBACK: StoredAnalystFeedback[] = [
  {
    id: 'fb-1',
    rule: 'UPI Reverse PIN Detection Rule',
    type: 'True Positive',
    comment: 'Intercepted 12 marketplace QR scan traps successfully.',
    timestamp: 'Baseline Record',
  },
  {
    id: 'fb-2',
    rule: 'Z-Score Amount Outlier (> 2.5σ)',
    type: 'False Positive',
    comment: 'Flagged festive bonus payroll; adjust threshold for end-of-month corporate accounts.',
    timestamp: 'Baseline Record',
  },
];

export function getStoredAnalystFeedback(): StoredAnalystFeedback[] {
  try {
    const raw = localStorage.getItem(ANALYST_FEEDBACK_KEY);
    if (!raw) {
      localStorage.setItem(ANALYST_FEEDBACK_KEY, JSON.stringify(DEFAULT_ANALYST_FEEDBACK));
      return DEFAULT_ANALYST_FEEDBACK;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_ANALYST_FEEDBACK;
  } catch {
    return DEFAULT_ANALYST_FEEDBACK;
  }
}

export function saveAnalystFeedback(items: StoredAnalystFeedback[]): void {
  try {
    localStorage.setItem(ANALYST_FEEDBACK_KEY, JSON.stringify(items));
  } catch (e) {
    console.error('Failed to save analyst feedback', e);
  }
}

export function replaceStoredIncidents(incidents: IncidentRecord[]): void {
  try {
    localStorage.setItem(INCIDENTS_KEY, JSON.stringify(incidents));
  } catch (e) {
    console.error('Failed to replace incidents cache', e);
  }
}

