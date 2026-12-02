import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { requireSupabaseClient } from '../lib/supabaseClient';
import {
  HelpCenterSessionInfo,
  HelpCenterSupportRequest,
  IncidentRecord,
  RiskLevel,
  SupportRequestStatus,
} from '../types';
import { sortByNewestCreatedAt } from '../utils/dateTime';

export interface SupabaseSpamReportRow {
  id: string;
  user_id: string;
  sender_name: string | null;
  sender_contact: string | null;
  source: string | null;
  message_content: string | null;
  reason: string | null;
  risk_level: string | null;
  status: string | null;
  created_at: string;
}

export interface SupabaseSupportRequestRow {
  id: string;
  user_id: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  status: string;
  created_at: string;
}

const VALID_SOURCES = new Set<IncidentRecord['source']>([
  'Message Scanner',
  'Transaction CSV',
  'URL Scanner',
  'UPI Assistant',
  'Screenshot OCR',
  'Manual Report',
  'FinShield Secure Pay',
  'SMS',
  'Email',
  'WhatsApp Message',
  'Payment Request',
  'Voice Call / Audio',
  'Telegram / Other',
]);

let resolvedSpamReportsTable: string = 'spam_reports';

function extractFallbackTableName(
  error: { code?: string | null; message?: string | null; hint?: string | null } | null | undefined,
  attemptedTable: string
): string | null {
  if (!error) return null;
  const isMissingTable =
    error.code === 'PGRST205' ||
    /could not find the table/i.test(error.message || '');
  if (!isMissingTable) return null;

  const hintMatch = String(error.hint || '').match(/table\s+'(?:public\.)?([^']+)'/i);
  if (hintMatch?.[1] && hintMatch[1] !== attemptedTable) {
    return hintMatch[1];
  }
  if (attemptedTable === 'spam_reports') {
    return 'Spamr_eports';
  }
  return null;
}

function normalizeRiskLevel(raw: string | null | undefined): RiskLevel {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'critical') return 'Critical';
  if (val === 'high') return 'High';
  if (val === 'low') return 'Low';
  return 'Medium';
}

function deriveRiskScoreFromLevel(level: RiskLevel): number {
  switch (level) {
    case 'Critical':
      return 92;
    case 'High':
      return 78;
    case 'Medium':
      return 52;
    case 'Low':
      return 20;
  }
}

function normalizeIncidentStatus(
  raw: string | null | undefined
): IncidentRecord['status'] {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'scanned') return 'Scanned';
  if (val === 'reported') return 'Reported';
  if (val === 'under review') return 'Under Review';
  if (val === 'resolved') return 'Resolved';
  if (val === 'false positive') return 'False Positive';
  return 'New';
}

function normalizeSource(raw: string | null | undefined): IncidentRecord['source'] {
  const trimmed = String(raw || '').trim() as IncidentRecord['source'];
  if (VALID_SOURCES.has(trimmed)) return trimmed;
  return 'Manual Report';
}

function normalizeSupportStatus(raw: string | null | undefined): SupportRequestStatus {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'pending') return 'Pending';
  if (val === 'submitted') return 'Submitted';
  if (val === 'under review') return 'Under Review';
  if (val === 'in progress') return 'In Progress';
  if (val === 'resolved') return 'Resolved';
  return 'Pending';
}

function extractSenderContact(text: string): string {
  if (!text) return '';
  const urlMatch = text.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) return urlMatch[0].slice(0, 160);
  const vpaOrEmailMatch = text.match(/[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+/);
  if (vpaOrEmailMatch) return vpaOrEmailMatch[0].slice(0, 160);
  const phoneMatch = text.match(/(?:\+?\d[\d\s-]{7,15}\d)/);
  if (phoneMatch) return phoneMatch[0].trim().slice(0, 40);
  return '';
}

export function mapSupabaseUserToSession(user: User | null): HelpCenterSessionInfo {
  if (!user) {
    return { userId: '', isAuthenticated: false };
  }
  const metaName =
    typeof user.user_metadata?.display_name === 'string'
      ? user.user_metadata.display_name.trim()
      : typeof user.user_metadata?.full_name === 'string'
        ? user.user_metadata.full_name.trim()
        : '';
  const fallbackName = user.email ? user.email.split('@')[0] : 'FinShield User';
  return {
    userId: user.id,
    isAuthenticated: true,
    email: user.email || undefined,
    displayName: metaName || fallbackName,
    role: 'user',
  };
}

export async function getCurrentSupabaseSessionWithToken(): Promise<{
  sessionInfo: HelpCenterSessionInfo;
  accessToken: string | null;
}> {
  const client = requireSupabaseClient();
  const { data, error } = await client.auth.getSession();
  if (error) {
    throw new Error(error.message);
  }
  const activeSession = data.session;
  return {
    sessionInfo: mapSupabaseUserToSession(activeSession?.user ?? null),
    accessToken: activeSession?.access_token ?? null,
  };
}

export async function getCurrentSupabaseSession(): Promise<HelpCenterSessionInfo> {
  const { sessionInfo } = await getCurrentSupabaseSessionWithToken();
  return sessionInfo;
}

export function subscribeSupabaseAuthChanges(
  onChange: (event: AuthChangeEvent, sessionInfo: HelpCenterSessionInfo, rawSession: Session | null) => void
): () => void {
  const client = requireSupabaseClient();
  const {
    data: { subscription },
  } = client.auth.onAuthStateChange((event, session) => {
    onChange(event, mapSupabaseUserToSession(session?.user ?? null), session);
  });
  return () => {
    subscription.unsubscribe();
  };
}

export async function signInWithSupabase(payload: {
  email: string;
  password: string;
}): Promise<HelpCenterSessionInfo> {
  const client = requireSupabaseClient();
  const cleanEmail = payload.email.trim().toLowerCase();
  if (!cleanEmail || !payload.password) {
    throw new Error('Email and password are required.');
  }
  const { data, error } = await client.auth.signInWithPassword({
    email: cleanEmail,
    password: payload.password,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (!data.session?.user) {
    throw new Error('Authentication did not return an active user session.');
  }
  return mapSupabaseUserToSession(data.session.user);
}

export async function signUpWithSupabase(payload: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<{ session: HelpCenterSessionInfo; needsEmailConfirmation: boolean }> {
  const client = requireSupabaseClient();
  const cleanEmail = payload.email.trim().toLowerCase();
  if (!cleanEmail || !payload.password) {
    throw new Error('Email and password are required.');
  }
  const trimmedName = payload.displayName?.trim();
  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password: payload.password,
    options: {
      data: trimmedName ? { display_name: trimmedName } : undefined,
      emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });
  if (error) {
    throw new Error(error.message);
  }
  if (data.session?.user) {
    return {
      session: mapSupabaseUserToSession(data.session.user),
      needsEmailConfirmation: false,
    };
  }
  if (data.user) {
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('An account with this email already exists. Please sign in instead.');
    }
    return {
      session: { userId: data.user.id, isAuthenticated: false, email: data.user.email || undefined },
      needsEmailConfirmation: true,
    };
  }
  throw new Error('Account registration did not complete.');
}

export async function sendSupabasePasswordReset(email: string): Promise<void> {
  const client = requireSupabaseClient();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error('Please enter a valid email address.');
  }
  const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function updateSupabasePassword(newPassword: string): Promise<HelpCenterSessionInfo> {
  const client = requireSupabaseClient();
  if (!newPassword || newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters long.');
  }
  const { data, error } = await client.auth.updateUser({ password: newPassword });
  if (error) {
    throw new Error(error.message);
  }
  return mapSupabaseUserToSession(data.user);
}

export async function signOutSupabase(): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.auth.signOut();
  if (error) {
    throw new Error(error.message);
  }
}

async function requireAuthenticatedUser(): Promise<User> {
  const client = requireSupabaseClient();
  const { data, error } = await client.auth.getUser();
  if (!error && data.user) {
    return data.user;
  }

  // Attempt one session refresh if a persisted session exists before treating as signed out
  const { data: sessionData } = await client.auth.getSession();
  if (sessionData.session) {
    const { data: refreshed, error: refreshErr } = await client.auth.refreshSession();
    if (!refreshErr && refreshed.user) {
      return refreshed.user;
    }
    if (sessionData.session.user && !refreshErr) {
      return sessionData.session.user;
    }
  }

  if (error && !/auth session missing/i.test(error.message)) {
    throw new Error(error.message);
  }
  throw new Error('Please sign in to access or save your records.');
}

export function mapSpamReportRowToIncident(row: SupabaseSpamReportRow): IncidentRecord {
  const riskLevel = normalizeRiskLevel(row.risk_level);
  const source = normalizeSource(row.source);
  const status = normalizeIncidentStatus(row.status);
  const reasonText = (row.reason || '').trim();
  const messageText = (row.message_content || '').trim();
  const senderName = (row.sender_name || '').trim();
  const senderContact = (row.sender_contact || '').trim();

  const indicators: string[] = [];
  if (senderName) indicators.push(`Sender: ${senderName}`);
  if (senderContact) indicators.push(`Contact: ${senderContact}`);
  if (reasonText) {
    const parts = reasonText
      .split(/\s*\|\s*/)
      .map((p) => p.trim())
      .filter(Boolean);
    for (const part of parts.slice(0, 4)) {
      if (!indicators.includes(part)) indicators.push(part);
    }
  }

  return {
    id: String(row.id),
    caseNumber: `SPAM-${String(row.id).replace(/-/g, '').slice(0, 8).toUpperCase()}`,
    title: senderName
      ? `${senderName}${source ? ` (${source})` : ''}`
      : reasonText.split(/\s*\|\s*/)[0]?.slice(0, 100) || `Spam Report (${source})`,
    source,
    riskLevel,
    riskScore: deriveRiskScoreFromLevel(riskLevel),
    status,
    senderName: senderName || undefined,
    senderContact: senderContact || undefined,
    userId: row.user_id,
    summary: reasonText || 'User-submitted spam & fraud report',
    rawDataSnippet: messageText || reasonText || 'No message payload recorded.',
    detectedIndicators: indicators,
    recommendedActions: [
      'Preserve screenshot, message headers, or transaction reference evidence.',
      'Block the reported sender/VPA and never share OTPs or UPI PINs.',
      'If financial loss occurred, call 1930 or file on https://cybercrime.gov.in/.',
    ],
    notes: [],
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.created_at || new Date().toISOString(),
  };
}

const SPAM_REPORT_COLUMNS =
  'id, user_id, sender_name, sender_contact, source, message_content, reason, risk_level, status, created_at';

export async function fetchMySpamReports(): Promise<IncidentRecord[]> {
  const client = requireSupabaseClient();
  const user = await requireAuthenticatedUser();

  const runSelect = async (tableName: string) =>
    client
      .from(tableName)
      .select(SPAM_REPORT_COLUMNS)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

  let { data, error } = await runSelect(resolvedSpamReportsTable);
  const fallbackTable = extractFallbackTableName(error, resolvedSpamReportsTable);
  if (fallbackTable) {
    resolvedSpamReportsTable = fallbackTable;
    ({ data, error } = await runSelect(fallbackTable));
  }

  if (error) {
    throw new Error(formatSupabasePostgrestError(error));
  }

  const mapped = Array.isArray(data)
    ? (data as SupabaseSpamReportRow[]).map(mapSpamReportRowToIncident)
    : [];
  return sortByNewestCreatedAt(mapped);
}

export async function createSpamReportInSupabase(
  incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
): Promise<IncidentRecord> {
  const client = requireSupabaseClient();
  const user = await requireAuthenticatedUser();

  const senderName = incident.senderName?.trim()
    ? incident.senderName.trim().slice(0, 140)
    : null;
  const senderContact = incident.senderContact?.trim()
    ? incident.senderContact.trim().slice(0, 160)
    : null;
  const messageContent = (incident.rawDataSnippet || incident.summary || '').trim().slice(0, 5000);
  const reason =
    incident.summary?.trim().slice(0, 2000) ||
    incident.title?.trim().slice(0, 2000) ||
    'Scam analysis completed';

  const insertPayload = {
    user_id: user.id,
    sender_name: senderName,
    sender_contact: senderContact,
    source: incident.source || 'SMS',
    message_content: messageContent || reason,
    reason,
    risk_level: incident.riskLevel || 'Low',
    status: incident.status || 'Scanned',
  };

  const runInsert = async (tableName: string) =>
    client
      .from(tableName)
      .insert(insertPayload)
      .select(SPAM_REPORT_COLUMNS)
      .single();

  let { data, error } = await runInsert(resolvedSpamReportsTable);
  const fallbackTable = extractFallbackTableName(error, resolvedSpamReportsTable);
  if (fallbackTable) {
    resolvedSpamReportsTable = fallbackTable;
    ({ data, error } = await runInsert(fallbackTable));
  }

  if (error) {
    throw new Error(formatSupabasePostgrestError(error));
  }

  return mapSpamReportRowToIncident(data as SupabaseSpamReportRow);
}

export async function updateSpamReportStatusInSupabase(
  reportId: string,
  status: IncidentRecord['status'],
  updates?: {
    senderName?: string;
    senderContact?: string;
    source?: IncidentRecord['source'];
    messageContent?: string;
    reason?: string;
    riskLevel?: RiskLevel;
  }
): Promise<IncidentRecord> {
  const client = requireSupabaseClient();
  const user = await requireAuthenticatedUser();

  const cleanId = reportId.trim();
  if (!cleanId) {
    throw new Error('Missing spam report ID to update.');
  }

  const updatePayload: Record<string, string | null> = {
    status,
  };
  if (updates?.senderName !== undefined) {
    updatePayload.sender_name = updates.senderName.trim()
      ? updates.senderName.trim().slice(0, 140)
      : null;
  }
  if (updates?.senderContact !== undefined) {
    updatePayload.sender_contact = updates.senderContact.trim()
      ? updates.senderContact.trim().slice(0, 160)
      : null;
  }
  if (updates?.source !== undefined) {
    updatePayload.source = updates.source;
  }
  if (updates?.messageContent !== undefined && updates.messageContent.trim()) {
    updatePayload.message_content = updates.messageContent.trim().slice(0, 5000);
  }
  if (updates?.reason !== undefined && updates.reason.trim()) {
    updatePayload.reason = updates.reason.trim().slice(0, 2000);
  }
  if (updates?.riskLevel !== undefined) {
    updatePayload.risk_level = updates.riskLevel;
  }

  const runUpdate = async (tableName: string) =>
    client
      .from(tableName)
      .update(updatePayload)
      .eq('id', cleanId)
      .eq('user_id', user.id)
      .select(SPAM_REPORT_COLUMNS)
      .maybeSingle();

  let { data, error } = await runUpdate(resolvedSpamReportsTable);
  const fallbackTable = extractFallbackTableName(error, resolvedSpamReportsTable);
  if (fallbackTable) {
    resolvedSpamReportsTable = fallbackTable;
    ({ data, error } = await runUpdate(fallbackTable));
  }

  if (error) {
    throw new Error(formatSupabasePostgrestError(error));
  }

  if (!data) {
    throw new Error(
      'Unable to update the spam report status in Supabase. Ensure your Row Level Security policy permits UPDATE when auth.uid() = user_id.'
    );
  }

  return mapSpamReportRowToIncident(data as SupabaseSpamReportRow);
}

export function mapSupportRowToRecord(row: SupabaseSupportRequestRow): HelpCenterSupportRequest {
  return {
    id: String(row.id),
    ticketId: `SUP-${String(row.id).replace(/-/g, '').slice(0, 8).toUpperCase()}`,
    category: row.category,
    subject: row.subject,
    description: row.message,
    contactEmail: row.email,
    status: normalizeSupportStatus(row.status),
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.created_at || new Date().toISOString(),
  };
}

function formatSupabasePostgrestError(error: {
  message: string;
  details?: string | null;
  hint?: string | null;
  code?: string | null;
}): string {
  const parts = [error.message];
  if (error.details) parts.push(error.details);
  if (error.hint) parts.push(`Hint: ${error.hint}`);
  return parts.filter(Boolean).join(' — ');
}

export async function fetchMySupportRequestsFromSupabase(): Promise<HelpCenterSupportRequest[]> {
  const client = requireSupabaseClient();
  const user = await requireAuthenticatedUser();

  const { data, error } = await client
    .from('support_requests')
    .select('id, user_id, email, category, subject, message, status, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(formatSupabasePostgrestError(error));
  }

  const mapped = Array.isArray(data)
    ? (data as SupabaseSupportRequestRow[]).map(mapSupportRowToRecord)
    : [];
  return sortByNewestCreatedAt(mapped);
}

export async function createSupportRequestInSupabase(payload: {
  category: string;
  subject: string;
  description: string;
  contactEmail?: string;
  status?: SupportRequestStatus;
}): Promise<HelpCenterSupportRequest> {
  const client = requireSupabaseClient();
  const user = await requireAuthenticatedUser();

  const finalEmail = (user.email || payload.contactEmail || '').trim();
  if (!finalEmail) {
    throw new Error('Authenticated user email is required to submit a request.');
  }

  const insertPayload = {
    user_id: user.id,
    email: finalEmail,
    category: payload.category.trim(),
    subject: payload.subject.trim(),
    message: payload.description.trim(),
    status: payload.status || 'Pending',
  };

  const { data, error } = await client
    .from('support_requests')
    .insert(insertPayload)
    .select('id, user_id, email, category, subject, message, status, created_at')
    .single();

  if (error) {
    throw new Error(formatSupabasePostgrestError(error));
  }

  return mapSupportRowToRecord(data as SupabaseSupportRequestRow);
}
