import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { requireSupabaseClient } from '../lib/supabaseClient';
import {
  HelpCenterSessionInfo,
  HelpCenterSupportRequest,
  IncidentRecord,
  RiskLevel,
  SupportRequestStatus,
} from '../types';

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
]);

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
  if (val === 'under review') return 'Under Review';
  if (val === 'in progress') return 'In Progress';
  if (val === 'resolved') return 'Resolved';
  return 'Submitted';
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

export async function getCurrentSupabaseSession(): Promise<HelpCenterSessionInfo> {
  const client = requireSupabaseClient();
  const { data, error } = await client.auth.getSession();
  if (error) {
    throw new Error(error.message);
  }
  return mapSupabaseUserToSession(data.session?.user ?? null);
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
  const { data, error } = await client.auth.signInWithPassword({
    email: payload.email.trim().toLowerCase(),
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
  const trimmedName = payload.displayName?.trim();
  const { data, error } = await client.auth.signUp({
    email: payload.email.trim().toLowerCase(),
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
    return {
      session: { userId: data.user.id, isAuthenticated: false, email: data.user.email || undefined },
      needsEmailConfirmation: true,
    };
  }
  throw new Error('Account registration did not complete.');
}

export async function sendSupabasePasswordReset(email: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function updateSupabasePassword(newPassword: string): Promise<HelpCenterSessionInfo> {
  const client = requireSupabaseClient();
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
  if (error || !data.user) {
    throw new Error('Please sign in to access or save your records.');
  }
  return data.user;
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

export async function fetchMySpamReports(): Promise<IncidentRecord[]> {
  const client = requireSupabaseClient();
  const user = await requireAuthenticatedUser();

  const { data, error } = await client
    .from('spam_reports')
    .select(
      'id, user_id, sender_name, sender_contact, source, message_content, reason, risk_level, status, created_at'
    )
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return Array.isArray(data)
    ? (data as SupabaseSpamReportRow[]).map(mapSpamReportRowToIncident)
    : [];
}

export async function createSpamReportInSupabase(
  incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
): Promise<IncidentRecord> {
  const client = requireSupabaseClient();
  const user = await requireAuthenticatedUser();

  const senderName =
    incident.senderName?.trim() ||
    incident.title?.trim().slice(0, 140) ||
    'Unknown Sender';
  const senderContact =
    incident.senderContact?.trim() ||
    extractSenderContact(incident.rawDataSnippet || incident.summary || '') ||
    'Not specified';
  const messageContent = (incident.rawDataSnippet || incident.summary || '').trim().slice(0, 5000);
  const reasonParts = [
    incident.title?.trim(),
    incident.summary?.trim(),
    ...(Array.isArray(incident.detectedIndicators) ? incident.detectedIndicators.slice(0, 5) : []),
  ].filter(Boolean);
  const reason = Array.from(new Set(reasonParts)).join(' | ').slice(0, 2000) || 'Suspicious spam report';

  const insertPayload = {
    user_id: user.id,
    sender_name: senderName,
    sender_contact: senderContact,
    source: incident.source || 'Manual Report',
    message_content: messageContent || reason,
    reason,
    risk_level: incident.riskLevel || 'High',
    status: incident.status || 'New',
  };

  const { data, error } = await client
    .from('spam_reports')
    .insert(insertPayload)
    .select(
      'id, user_id, sender_name, sender_contact, source, message_content, reason, risk_level, status, created_at'
    )
    .single();

  if (error) {
    throw new Error(error.message);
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

export async function fetchMySupportRequestsFromSupabase(): Promise<HelpCenterSupportRequest[]> {
  const client = requireSupabaseClient();
  const user = await requireAuthenticatedUser();

  const { data, error } = await client
    .from('support_requests')
    .select('id, user_id, email, category, subject, message, status, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return Array.isArray(data)
    ? (data as SupabaseSupportRequestRow[]).map(mapSupportRowToRecord)
    : [];
}

export async function createSupportRequestInSupabase(payload: {
  category: string;
  subject: string;
  description: string;
  contactEmail?: string;
}): Promise<HelpCenterSupportRequest> {
  const client = requireSupabaseClient();
  const user = await requireAuthenticatedUser();

  const finalEmail = payload.contactEmail?.trim() || user.email || '';
  if (!finalEmail) {
    throw new Error('A valid email address is required to submit a support request.');
  }

  const insertPayload = {
    user_id: user.id,
    email: finalEmail,
    category: payload.category.trim(),
    subject: payload.subject.trim(),
    message: payload.description.trim(),
    status: 'Submitted',
  };

  const { data, error } = await client
    .from('support_requests')
    .insert(insertPayload)
    .select('id, user_id, email, category, subject, message, status, created_at')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return mapSupportRowToRecord(data as SupabaseSupportRequestRow);
}
