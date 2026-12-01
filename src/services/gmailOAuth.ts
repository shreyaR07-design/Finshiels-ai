import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { GmailScanMessageInput } from '../types';

const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

// Strictly in-memory OAuth access token cache — NEVER persisted to localStorage or sessionStorage.
let cachedAccessToken: string | null = null;
let cachedUserEmail: string | null = null;
let authListenerInitialized = false;

function getFirebaseAppInstance(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
}

export function getGmailFirebaseAuth(): Auth {
  const app = getFirebaseAppInstance();
  const auth = getAuth(app);

  if (!authListenerInitialized) {
    authListenerInitialized = true;
    onAuthStateChanged(auth, (user) => {
      if (!user) {
        cachedAccessToken = null;
        cachedUserEmail = null;
      } else if (user.email && !cachedUserEmail) {
        cachedUserEmail = user.email;
      }
    });
  }

  return auth;
}

export function hasActiveGmailToken(): boolean {
  return Boolean(cachedAccessToken);
}

export function getCachedGmailEmail(): string | null {
  return cachedAccessToken ? cachedUserEmail : null;
}

export async function connectGmailWithGoogle(): Promise<{
  emailAddress: string;
  grantedScope: string;
}> {
  const auth = getGmailFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.addScope(GMAIL_READONLY_SCOPE);
  provider.setCustomParameters({
    prompt: 'select_account',
  });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken || null;

  if (!accessToken) {
    throw new Error(
      'Google sign-in completed, but Gmail read-only permission token was not granted.'
    );
  }

  cachedAccessToken = accessToken;

  const profileRes = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/profile',
    {
      headers: {
        Authorization: `Bearer ${cachedAccessToken}`,
        Accept: 'application/json',
      },
    }
  );

  if (!profileRes.ok) {
    cachedAccessToken = null;
    cachedUserEmail = null;
    if (profileRes.status === 401 || profileRes.status === 403) {
      throw new Error(
        'Gmail API access was denied. Please grant read-only Gmail access when prompted.'
      );
    }
    throw new Error(`Unable to verify Gmail profile (HTTP ${profileRes.status}).`);
  }

  const profileData = (await profileRes.json()) as { emailAddress?: string };
  const emailAddress =
    profileData?.emailAddress || result.user?.email || 'Connected Google Account';
  cachedUserEmail = emailAddress;

  return {
    emailAddress,
    grantedScope: GMAIL_READONLY_SCOPE,
  };
}

export async function disconnectGmail(): Promise<void> {
  cachedAccessToken = null;
  cachedUserEmail = null;
  try {
    const auth = getGmailFirebaseAuth();
    await signOut(auth);
  } catch {
    // Ignore sign-out errors if no active Firebase session exists
  }
}

function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s"'<>()]+/gi) || [];
  const cleaned = matches
    .map((url) => url.replace(/[.,;!?)]+$/, ''))
    .filter((url) => url.length <= 500);
  return Array.from(new Set(cleaned)).slice(0, 5);
}

function decodeBase64UrlText(encoded: string): string {
  try {
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (base64.length % 4)) % 4;
    const binary = atob(base64 + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function extractPlainBodyText(payload: any): string {
  if (!payload || typeof payload !== 'object') return '';
  if (payload.mimeType === 'text/plain' && typeof payload.body?.data === 'string') {
    return decodeBase64UrlText(payload.body.data).slice(0, 1500);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const found = extractPlainBodyText(part);
      if (found) return found;
    }
  }
  return '';
}

export async function fetchRecentGmailMessages(
  maxResults = 10
): Promise<{ emailAddress: string; messages: GmailScanMessageInput[] }> {
  if (!cachedAccessToken) {
    throw new Error(
      'Gmail session is not active. Click "Connect Gmail" to grant read-only access.'
    );
  }

  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${Math.min(
    Math.max(1, maxResults),
    15
  )}&q=${encodeURIComponent('in:inbox')}`;

  const listRes = await fetch(listUrl, {
    headers: {
      Authorization: `Bearer ${cachedAccessToken}`,
      Accept: 'application/json',
    },
  });

  if (listRes.status === 401 || listRes.status === 403) {
    cachedAccessToken = null;
    throw new Error(
      'Gmail authorization expired or was revoked. Please reconnect Gmail.'
    );
  }

  if (!listRes.ok) {
    throw new Error(`Failed to list Gmail inbox messages (HTTP ${listRes.status}).`);
  }

  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId?: string }>;
  };
  const refs = Array.isArray(listData?.messages) ? listData.messages : [];

  const detailed = await Promise.all(
    refs.map(async (ref): Promise<GmailScanMessageInput | null> => {
      try {
        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
            ref.id
          )}?format=full`,
          {
            headers: {
              Authorization: `Bearer ${cachedAccessToken}`,
              Accept: 'application/json',
            },
          }
        );

        if (!msgRes.ok) return null;
        const msgData = (await msgRes.json()) as {
          id?: string;
          threadId?: string;
          snippet?: string;
          payload?: {
            headers?: Array<{ name?: string; value?: string }>;
            mimeType?: string;
            body?: { data?: string };
            parts?: unknown[];
          };
        };

        const headers = Array.isArray(msgData?.payload?.headers)
          ? msgData.payload.headers
          : [];
        const getHeader = (target: string) =>
          headers.find((h) => h.name?.toLowerCase() === target)?.value || '';

        const from = getHeader('from') || 'Unknown Sender';
        const subject = getHeader('subject') || '(No Subject)';
        const date = getHeader('date') || undefined;
        const rawSnippet = typeof msgData.snippet === 'string' ? msgData.snippet : '';
        const plainBody = extractPlainBodyText(msgData.payload);
        const combinedForUrls = `${subject}\n${rawSnippet}\n${plainBody}`;

        return {
          messageId: msgData.id || ref.id,
          threadId: msgData.threadId || ref.threadId,
          from: from.slice(0, 240),
          subject: subject.slice(0, 300),
          snippet: (rawSnippet || plainBody).slice(0, 600),
          date,
          urls: extractUrlsFromText(combinedForUrls),
        };
      } catch {
        return null;
      }
    })
  );

  return {
    emailAddress: cachedUserEmail || 'Connected Google Account',
    messages: detailed.filter((item): item is GmailScanMessageInput => item !== null),
  };
}
