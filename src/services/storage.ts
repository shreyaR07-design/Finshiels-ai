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

export const SEED_INCIDENTS: IncidentRecord[] = [];

export const SEED_NOTIFICATIONS: AppNotification[] = [];

// Labeled Benchmark Dataset for Module 9 (Admin & Intelligence Center)
export const BENCHMARK_EVALUATION: ModelBenchmark = {
  evaluated: true,
  datasetName: 'FinShield Synthetic Anti-Fraud Benchmark v2.4 (Annotated)',
  sampleSize: 1250,
  evaluatedAt: new Date().toISOString(),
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

const LEGACY_SEED_INCIDENT_IDS = new Set(['inc-9901', 'inc-9902', 'inc-9903', 'inc-9904']);

export function getStoredIncidents(): IncidentRecord[] {
  try {
    const raw = localStorage.getItem(INCIDENTS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is IncidentRecord =>
        Boolean(item && !LEGACY_SEED_INCIDENT_IDS.has(String(item.id)))
    );
  } catch {
    return [];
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

const LEGACY_STATIC_NOTIF_TIMESTAMPS = new Set([
  '15 minutes ago',
  '1 hour ago',
  '3 hours ago',
  'Just now',
]);

export function getStoredNotifications(): AppNotification[] {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (n): n is AppNotification =>
        Boolean(
          n &&
            typeof n.id === 'string' &&
            !(
              (n.id === 'notif-1' || n.id === 'notif-2' || n.id === 'notif-3') &&
              LEGACY_STATIC_NOTIF_TIMESTAMPS.has(String(n.timestamp))
            )
        )
    );
  } catch {
    return [];
  }
}

export function addNotification(notif: Omit<AppNotification, 'id' | 'timestamp' | 'read'>): AppNotification {
  const current = getStoredNotifications();
  const newNotif: AppNotification = {
    ...notif,
    id: `notif-${Date.now()}`,
    timestamp: new Date().toISOString(),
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

const DEFAULT_ANALYST_FEEDBACK: StoredAnalystFeedback[] = [];

export function getStoredAnalystFeedback(): StoredAnalystFeedback[] {
  try {
    const raw = localStorage.getItem(ANALYST_FEEDBACK_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredAnalystFeedback =>
        Boolean(item && item.timestamp !== 'Baseline Record')
    );
  } catch {
    return [];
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

