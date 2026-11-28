import React, { useEffect, useState } from 'react';
import {
  LifeBuoy,
  FileWarning,
  Star,
  Headphones,
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
  Lock,
  UserCheck,
  LogOut,
  LogIn,
  RefreshCw,
  Paperclip,
  Clock,
  ShieldCheck,
  MessageSquarePlus,
} from 'lucide-react';
import {
  ensureHelpCenterSession,
  fetchMyComplaints,
  fetchMySupportRequests,
  fetchPublicReviews,
  loginHelpCenterAccount,
  logoutHelpCenterAccount,
  registerHelpCenterAccount,
  submitComplaint,
  submitReview,
  submitSupportRequest,
} from '../../services/api';
import {
  ComplaintStatus,
  HelpCenterComplaint,
  HelpCenterReview,
  HelpCenterReviewSummary,
  HelpCenterSessionInfo,
  HelpCenterSupportRequest,
  SupportRequestStatus,
} from '../../types';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { useToast } from '../common/Toast';

type HelpSection = 'complaints' | 'reviews' | 'support';

const COMPLAINT_CATEGORIES = [
  'Phishing / Scam Incident',
  'UPI / Payment Fraud',
  'Account Security Concern',
  'Platform Bug / Error',
  'Privacy & Data Concern',
  'Other',
];

const SUPPORT_CATEGORIES = [
  'Scam Guidance & Verification',
  'UPI / Payment Safety Help',
  'Account Recovery Support',
  'Technical / App Support',
  'General Inquiry',
];

const ALLOWED_ATTACHMENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);
const MAX_ATTACHMENT_SIZE = 2 * 1024 * 1024;

function statusBadgeClass(status: ComplaintStatus | SupportRequestStatus): string {
  switch (status) {
    case 'Submitted':
      return 'border-cyan-500/40 bg-cyan-950/60 text-cyan-200';
    case 'Under Review':
      return 'border-amber-500/40 bg-amber-950/60 text-amber-200';
    case 'In Progress':
      return 'border-purple-500/40 bg-purple-950/60 text-purple-200';
    case 'Resolved':
      return 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200';
    case 'Rejected':
      return 'border-rose-500/40 bg-rose-950/60 text-rose-200';
    default:
      return 'border-slate-700 bg-slate-900 text-slate-300';
  }
}

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const HelpCenterModule: React.FC = () => {
  const { addToast } = useToast();
  const [activeSection, setActiveSection] = useState<HelpSection>('complaints');

  // Session & optional account auth state
  const [session, setSession] = useState<HelpCenterSessionInfo | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [showAuthPanel, setShowAuthPanel] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // A. Submit a Complaint state
  const [complaints, setComplaints] = useState<HelpCenterComplaint[]>([]);
  const [complaintsLoading, setComplaintsLoading] = useState(false);
  const [complaintTitle, setComplaintTitle] = useState('');
  const [complaintCategory, setComplaintCategory] = useState(COMPLAINT_CATEGORIES[0]);
  const [complaintDescription, setComplaintDescription] = useState('');
  const [attachment, setAttachment] = useState<{
    name: string;
    mimeType: string;
    size: number;
    dataBase64: string;
  } | null>(null);
  const [complaintSubmitting, setComplaintSubmitting] = useState(false);
  const [complaintError, setComplaintError] = useState<string | null>(null);
  const [complaintSuccess, setComplaintSuccess] = useState<{
    referenceId: string;
    status: ComplaintStatus;
  } | null>(null);

  // B. Reviews & Feedback state
  const [reviews, setReviews] = useState<HelpCenterReview[]>([]);
  const [reviewSummary, setReviewSummary] = useState<HelpCenterReviewSummary>({
    totalCount: 0,
    averageRating: null,
  });
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [reviewText, setReviewText] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [authorLabel, setAuthorLabel] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  // C. Request Help state
  const [supportRequests, setSupportRequests] = useState<HelpCenterSupportRequest[]>([]);
  const [supportLoading, setSupportLoading] = useState(false);
  const [supportCategory, setSupportCategory] = useState(SUPPORT_CATEGORIES[0]);
  const [supportSubject, setSupportSubject] = useState('');
  const [supportDescription, setSupportDescription] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [supportSubmitting, setSupportSubmitting] = useState(false);
  const [supportError, setSupportError] = useState<string | null>(null);
  const [supportSuccess, setSupportSuccess] = useState<{
    ticketId: string;
    status: SupportRequestStatus;
  } | null>(null);

  const loadPrivateRecords = async () => {
    setComplaintsLoading(true);
    setSupportLoading(true);
    try {
      const [cmpList, supList] = await Promise.all([
        fetchMyComplaints(),
        fetchMySupportRequests(),
      ]);
      setComplaints(cmpList);
      setSupportRequests(supList);
    } catch (err: any) {
      console.error('Failed to load private help center records:', err);
    } finally {
      setComplaintsLoading(false);
      setSupportLoading(false);
    }
  };

  const loadReviews = async () => {
    setReviewsLoading(true);
    try {
      const data = await fetchPublicReviews();
      setReviews(data.reviews);
      setReviewSummary(data.summary);
    } catch (err: any) {
      console.error('Failed to load reviews:', err);
    } finally {
      setReviewsLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      setSessionLoading(true);
      try {
        const s = await ensureHelpCenterSession();
        if (!mounted) return;
        setSession(s);
        await Promise.all([loadPrivateRecords(), loadReviews()]);
      } catch (err: any) {
        if (mounted) {
          addToast({
            type: 'warning',
            title: 'Help Center Session Error',
            message: err?.message || 'Unable to initialize Help Center session.',
          });
        }
      } finally {
        if (mounted) setSessionLoading(false);
      }
    };
    void init();
    return () => {
      mounted = false;
    };
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const nextSession =
        authMode === 'register'
          ? await registerHelpCenterAccount({
              email: authEmail.trim(),
              password: authPassword,
              displayName: authDisplayName.trim() || undefined,
            })
          : await loginHelpCenterAccount({
              email: authEmail.trim(),
              password: authPassword,
            });
      setSession(nextSession);
      setAuthPassword('');
      setShowAuthPanel(false);
      setComplaintSuccess(null);
      setSupportSuccess(null);
      await loadPrivateRecords();
      addToast({
        type: 'success',
        title: authMode === 'register' ? 'Account Created' : 'Signed In',
        message: `Private complaints and support tickets are now scoped to ${nextSession.email}.`,
      });
    } catch (err: any) {
      setAuthError(err?.message || 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      const guestSession = await logoutHelpCenterAccount();
      setSession(guestSession);
      setComplaintSuccess(null);
      setSupportSuccess(null);
      await loadPrivateRecords();
      addToast({
        type: 'info',
        title: 'Signed Out',
        message: 'Switched to a fresh isolated guest session.',
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Sign-Out Failed',
        message: err?.message || 'Unable to sign out right now.',
      });
    }
  };

  const handleAttachmentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setComplaintError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const cleanMime = file.type.split(';')[0].trim().toLowerCase().replace('image/jpg', 'image/jpeg');
    if (!ALLOWED_ATTACHMENT_TYPES.has(cleanMime)) {
      setComplaintError(
        'Unsupported attachment file type. Please upload a PNG, JPEG, WebP image or PDF document.'
      );
      return;
    }

    if (file.size === 0 || file.size > MAX_ATTACHMENT_SIZE) {
      setComplaintError('Attachment size must be between 1 byte and 2 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setComplaintError('Failed to read the selected attachment.');
        return;
      }
      setAttachment({
        name: file.name,
        mimeType: cleanMime,
        size: file.size,
        dataBase64: result,
      });
    };
    reader.onerror = () => {
      setComplaintError('Could not read the selected file. Please try another attachment.');
    };
    reader.readAsDataURL(file);
  };

  const handleComplaintSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setComplaintError(null);
    setComplaintSuccess(null);

    const title = complaintTitle.trim();
    const description = complaintDescription.trim();

    if (title.length < 5) {
      setComplaintError('Please enter a complaint title of at least 5 characters.');
      return;
    }
    if (description.length < 15) {
      setComplaintError('Please provide a detailed description of at least 15 characters.');
      return;
    }

    setComplaintSubmitting(true);
    try {
      const saved = await submitComplaint({
        title,
        category: complaintCategory,
        description,
        attachment: attachment
          ? {
              name: attachment.name,
              mimeType: attachment.mimeType,
              dataBase64: attachment.dataBase64,
            }
          : null,
      });

      setComplaints((prev) => [saved, ...prev]);
      setComplaintTitle('');
      setComplaintDescription('');
      setAttachment(null);
      setComplaintSuccess({
        referenceId: saved.referenceId,
        status: saved.status,
      });
      addToast({
        type: 'success',
        title: 'Complaint Saved',
        message: `Reference ID ${saved.referenceId} saved with status "${saved.status}".`,
      });
    } catch (err: any) {
      const msg = err?.message || 'Unable to submit complaint to backend.';
      setComplaintError(msg);
      addToast({
        type: 'warning',
        title: 'Complaint Not Saved',
        message: msg,
      });
    } finally {
      setComplaintSubmitting(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError(null);
    setReviewSuccess(null);

    if (rating < 1 || rating > 5) {
      setReviewError('Please choose a star rating from 1 to 5.');
      return;
    }
    if (reviewText.trim().length < 5) {
      setReviewError('Please write a review of at least 5 characters.');
      return;
    }

    setReviewSubmitting(true);
    try {
      const saved = await submitReview({
        rating,
        reviewText: reviewText.trim(),
        suggestions: suggestions.trim() || undefined,
        authorLabel: authorLabel.trim() || undefined,
      });

      await loadReviews();
      setReviewText('');
      setSuggestions('');
      setAuthorLabel('');
      setRating(5);
      setReviewSuccess(`Thank you! Your ${saved.rating}-star review has been saved.`);
      addToast({
        type: 'success',
        title: 'Review Saved',
        message: 'Your feedback has been persisted and published without exposing private info.',
      });
    } catch (err: any) {
      const msg = err?.message || 'Unable to save your review.';
      setReviewError(msg);
      addToast({
        type: 'warning',
        title: 'Review Not Saved',
        message: msg,
      });
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupportError(null);
    setSupportSuccess(null);

    const subject = supportSubject.trim();
    const description = supportDescription.trim();
    const email = contactEmail.trim();

    if (subject.length < 5) {
      setSupportError('Please enter a subject of at least 5 characters.');
      return;
    }
    if (description.length < 15) {
      setSupportError('Please enter a description of at least 15 characters.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setSupportError('Please enter a valid contact email or leave it blank.');
      return;
    }

    setSupportSubmitting(true);
    try {
      const saved = await submitSupportRequest({
        category: supportCategory,
        subject,
        description,
        contactEmail: email || undefined,
      });

      setSupportRequests((prev) => [saved, ...prev]);
      setSupportSubject('');
      setSupportDescription('');
      setContactEmail('');
      setSupportSuccess({
        ticketId: saved.ticketId,
        status: saved.status,
      });
      addToast({
        type: 'success',
        title: 'Support Ticket Created',
        message: `Ticket ${saved.ticketId} saved with status "${saved.status}".`,
      });
    } catch (err: any) {
      const msg = err?.message || 'Unable to submit help request.';
      setSupportError(msg);
      addToast({
        type: 'warning',
        title: 'Request Not Saved',
        message: msg,
      });
    } finally {
      setSupportSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <LifeBuoy className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>Help Center &amp; User Support</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            File private security complaints, share product reviews, and create tracked support tickets.
          </p>
        </div>

        {/* User Privacy & Session Status */}
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-950/40 px-3.5 py-2 text-xs sm:text-sm text-cyan-100 max-w-full min-w-0">
            {session?.isAuthenticated ? (
              <UserCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <Lock className="h-4 w-4 text-cyan-400 shrink-0" />
            )}
            <span className="font-medium break-all">
              {sessionLoading
                ? 'Initializing private session...'
                : session?.isAuthenticated
                  ? `Signed in: ${session.email}`
                  : 'Private Isolated Session'}
            </span>
          </div>

          {session?.isAuthenticated ? (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:border-rose-500/50 hover:text-white transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4 text-rose-400" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setShowAuthPanel((prev) => !prev);
                setAuthError(null);
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-950/40 px-3.5 py-2 text-xs sm:text-sm font-semibold text-purple-200 hover:bg-purple-900/50 hover:text-white transition-colors cursor-pointer"
            >
              <LogIn className="h-4 w-4 text-purple-300" />
              <span>{showAuthPanel ? 'Close Sign In' : 'Sign In / Save Account'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Optional Account Sign-In / Registration Panel */}
      {showAuthPanel && !session?.isAuthenticated && (
        <HolographicPanel
          title={authMode === 'login' ? 'Sign In to Your Help Center Account' : 'Create a Private Help Center Account'}
          subtitle="Associate complaints and support tickets with your email account so only you can access them across sessions."
          icon={<Lock className="h-5 w-5 text-purple-400" />}
          glow="purple"
        >
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border ${
                  authMode === 'login'
                    ? 'border-purple-500 bg-purple-950/60 text-white'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border ${
                  authMode === 'register'
                    ? 'border-purple-500 bg-purple-950/60 text-white'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                Create Account
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {authMode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Display Name (optional)
                  </label>
                  <input
                    type="text"
                    value={authDisplayName}
                    onChange={(e) => setAuthDisplayName(e.target.value)}
                    placeholder="e.g. Priya S."
                    maxLength={60}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-purple-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-purple-500 focus:outline-none"
                />
              </div>
            </div>

            {authError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3">
              <ThreeDButton
                type="submit"
                variant="ai"
                size="sm"
                disabled={authSubmitting}
                icon={authSubmitting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
              >
                {authMode === 'register' ? 'Create Private Account' : 'Sign In'}
              </ThreeDButton>
            </div>
          </form>
        </HolographicPanel>
      )}

      {/* Overview KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <DepthCard
          glow="rose"
          onClick={() => setActiveSection('complaints')}
          className={activeSection === 'complaints' ? 'ring-1 ring-rose-500/50' : ''}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                My Private Complaints
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {complaints.length}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-400 shrink-0">
              <FileWarning className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-xs text-slate-400">Only visible to your account/session</div>
        </DepthCard>

        <DepthCard
          glow="amber"
          onClick={() => setActiveSection('reviews')}
          className={activeSection === 'reviews' ? 'ring-1 ring-amber-500/50' : ''}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                Community Reviews
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {reviewSummary.totalCount}
                {reviewSummary.averageRating !== null && (
                  <span className="text-sm font-semibold text-amber-300 ml-2">
                    ({reviewSummary.averageRating} ★)
                  </span>
                )}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/30 text-amber-400 shrink-0">
              <Star className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-xs text-slate-400">Public feedback (no private PII shown)</div>
        </DepthCard>

        <DepthCard
          glow="cyan"
          onClick={() => setActiveSection('support')}
          className={activeSection === 'support' ? 'ring-1 ring-cyan-500/50' : ''}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                My Support Tickets
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {supportRequests.length}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-400 shrink-0">
              <Headphones className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-xs text-slate-400">Private support requests & status</div>
        </DepthCard>
      </div>

      {/* Section Switcher Tabs */}
      <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2.5 border-b border-slate-800/80 pb-4">
        <button
          type="button"
          onClick={() => setActiveSection('complaints')}
          className={`inline-flex w-full sm:w-auto min-h-[44px] items-center justify-start sm:justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all cursor-pointer border ${
            activeSection === 'complaints'
              ? 'border-rose-500/60 bg-rose-950/50 text-white shadow-md'
              : 'border-slate-800 bg-[#0c1427]/80 text-slate-300 hover:text-white hover:border-slate-700'
          }`}
        >
          <FileWarning className="h-4 w-4 text-rose-400 shrink-0" />
          <span>A. Submit a Complaint</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('reviews')}
          className={`inline-flex w-full sm:w-auto min-h-[44px] items-center justify-start sm:justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all cursor-pointer border ${
            activeSection === 'reviews'
              ? 'border-amber-500/60 bg-amber-950/50 text-white shadow-md'
              : 'border-slate-800 bg-[#0c1427]/80 text-slate-300 hover:text-white hover:border-slate-700'
          }`}
        >
          <Star className="h-4 w-4 text-amber-400 shrink-0" />
          <span>B. Reviews & Feedback</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('support')}
          className={`inline-flex w-full sm:w-auto min-h-[44px] items-center justify-start sm:justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all cursor-pointer border ${
            activeSection === 'support'
              ? 'border-cyan-500/60 bg-cyan-950/50 text-white shadow-md'
              : 'border-slate-800 bg-[#0c1427]/80 text-slate-300 hover:text-white hover:border-slate-700'
          }`}
        >
          <Headphones className="h-4 w-4 text-cyan-400 shrink-0" />
          <span>C. Request Help</span>
        </button>
      </div>

      {/* SECTION A: SUBMIT A COMPLAINT */}
      {activeSection === 'complaints' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 min-w-0">
            <HolographicPanel
              title="A. Submit a Complaint"
              subtitle="Complaints are stored privately in the backend database and visible only to your session/account."
              icon={<FileWarning className="h-5 w-5 text-rose-400" />}
              glow="rose"
            >
              <form onSubmit={handleComplaintSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    Complaint Title *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={160}
                    value={complaintTitle}
                    onChange={(e) => setComplaintTitle(e.target.value)}
                    placeholder="Brief summary of the issue or scam complaint"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    Complaint Category *
                  </label>
                  <select
                    value={complaintCategory}
                    onChange={(e) => setComplaintCategory(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white focus:border-rose-500 focus:outline-none"
                  >
                    {COMPLAINT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    Detailed Description *
                  </label>
                  <textarea
                    rows={4}
                    required
                    minLength={15}
                    maxLength={3000}
                    value={complaintDescription}
                    onChange={(e) => setComplaintDescription(e.target.value)}
                    placeholder="Describe what happened, relevant dates, URLs, or UPI IDs. Never include OTPs, UPI PINs, or passwords."
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    Screenshot or Attachment (optional — PNG, JPEG, WebP, or PDF up to 2 MB)
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-200 hover:border-cyan-500/50 hover:text-white transition-colors cursor-pointer">
                      <Upload className="h-4 w-4 text-cyan-400" />
                      <span>Choose File</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        onChange={handleAttachmentChange}
                        className="hidden"
                      />
                    </label>

                    {attachment && (
                      <div className="inline-flex max-w-full min-w-0 items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-3 py-2 text-xs text-cyan-100">
                        <Paperclip className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                        <span className="truncate min-w-0 flex-1">{attachment.name}</span>
                        <span className="text-slate-400 shrink-0">({formatBytes(attachment.size)})</span>
                        <button
                          type="button"
                          onClick={() => setAttachment(null)}
                          aria-label="Remove attachment"
                          className="text-slate-400 hover:text-white cursor-pointer shrink-0 p-1"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {complaintError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5"
                  >
                    <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{complaintError}</span>
                  </div>
                )}

                {complaintSuccess && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs sm:text-sm text-emerald-100 space-y-1"
                  >
                    <div className="flex items-center gap-2 font-bold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Complaint Saved Successfully</span>
                    </div>
                    <div className="text-xs text-emerald-200/90 font-mono">
                      Reference ID: <strong>{complaintSuccess.referenceId}</strong> · Status:{' '}
                      <strong>{complaintSuccess.status}</strong>
                    </div>
                  </div>
                )}

                <div className="pt-2">
                  <ThreeDButton
                    type="submit"
                    variant="danger"
                    size="md"
                    disabled={complaintSubmitting || sessionLoading}
                    className="w-full sm:w-auto"
                    icon={
                      complaintSubmitting ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <FileWarning className="h-4 w-4" />
                      )
                    }
                  >
                    {complaintSubmitting ? 'Saving Complaint...' : 'Submit Complaint'}
                  </ThreeDButton>
                </div>
              </form>
            </HolographicPanel>
          </div>

          <div className="lg:col-span-5 min-w-0">
            <HolographicPanel
              title="My Submitted Complaints"
              subtitle="Private complaint history scoped to your account/session"
              icon={<ShieldCheck className="h-5 w-5 text-cyan-400" />}
              glow="cyan"
            >
              {complaintsLoading ? (
                <div className="py-10 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
                  <span>Loading your complaints...</span>
                </div>
              ) : complaints.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  No complaints submitted under this session/account yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-[60dvh] sm:max-h-[520px] overflow-y-auto pr-1">
                  {complaints.map((cmp) => (
                    <div
                      key={cmp.id}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-cyan-300">
                          {cmp.referenceId}
                        </span>
                        <span
                          className={`rounded-lg border px-2.5 py-0.5 text-xs font-mono font-bold ${statusBadgeClass(
                            cmp.status
                          )}`}
                        >
                          {cmp.status}
                        </span>
                      </div>
                      <div className="font-bold text-sm text-white [overflow-wrap:anywhere]">{cmp.title}</div>
                      <div className="text-xs text-slate-400 font-medium">{cmp.category}</div>
                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-3 [overflow-wrap:anywhere]">
                        {cmp.description}
                      </p>
                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3 shrink-0" />
                          {formatDateTime(cmp.createdAt)}
                        </span>
                        {cmp.hasAttachment && cmp.attachmentName && (
                          <span className="flex items-center gap-1 text-cyan-300 max-w-full min-w-0 truncate">
                            <Paperclip className="h-3 w-3 shrink-0" />
                            <span className="truncate">{cmp.attachmentName}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </HolographicPanel>
          </div>
        </div>
      )}

      {/* SECTION B: REVIEWS AND FEEDBACK */}
      {activeSection === 'reviews' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 min-w-0">
            <HolographicPanel
              title="B. Reviews and Feedback"
              subtitle="Rate FinShield AI and share suggestions. Private user info is never displayed publicly."
              icon={<Star className="h-5 w-5 text-amber-400" />}
              glow="amber"
            >
              <form onSubmit={handleReviewSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-2">
                    Star Rating (1 to 5) *
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    {[1, 2, 3, 4, 5].map((starVal) => {
                      const active = (hoverRating || rating) >= starVal;
                      return (
                        <button
                          key={starVal}
                          type="button"
                          onClick={() => setRating(starVal)}
                          onMouseEnter={() => setHoverRating(starVal)}
                          onMouseLeave={() => setHoverRating(0)}
                          aria-label={`Rate ${starVal} star${starVal > 1 ? 's' : ''}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                          <Star
                            className={`h-7 w-7 transition-colors ${
                              active
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-600'
                            }`}
                          />
                        </button>
                      );
                    })}
                    <span className="ml-1 text-sm font-mono font-bold text-amber-300">
                      {rating} / 5
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    Written Review *
                  </label>
                  <textarea
                    rows={4}
                    required
                    minLength={5}
                    maxLength={1500}
                    value={reviewText}
                    onChange={(e) => setReviewText(e.target.value)}
                    placeholder="Share your honest experience with FinShield's scam detection, UPI safety, or Copilot..."
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    Suggestions for Improvement (optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={suggestions}
                    onChange={(e) => setSuggestions(e.target.value)}
                    placeholder="Optional features or improvements you would like to see..."
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    Public Display Alias (optional — never enter email or phone)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={authorLabel}
                    onChange={(e) => setAuthorLabel(e.target.value)}
                    placeholder="Defaults to FinShield User"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>

                {reviewError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5"
                  >
                    <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{reviewError}</span>
                  </div>
                )}

                {reviewSuccess && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs sm:text-sm text-emerald-200 flex items-center gap-2"
                  >
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span>{reviewSuccess}</span>
                  </div>
                )}

                <ThreeDButton
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={reviewSubmitting || sessionLoading}
                  className="w-full sm:w-auto"
                  icon={
                    reviewSubmitting ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : (
                      <MessageSquarePlus className="h-4 w-4" />
                    )
                  }
                >
                  {reviewSubmitting ? 'Saving Review...' : 'Submit Review'}
                </ThreeDButton>
              </form>
            </HolographicPanel>
          </div>

          <div className="lg:col-span-7 min-w-0">
            <HolographicPanel
              title="Submitted User Reviews"
              subtitle={
                reviewSummary.totalCount > 0
                  ? `${reviewSummary.totalCount} verified submission(s) · Average ${reviewSummary.averageRating ?? '-'} / 5`
                  : 'Real user reviews stored in the FinShield backend'
              }
              icon={<Star className="h-5 w-5 text-amber-400" />}
              glow="cyan"
            >
              {reviewsLoading ? (
                <div className="py-10 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
                  <span>Loading reviews...</span>
                </div>
              ) : reviews.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  No reviews have been submitted yet. Submit the first genuine review using the form.
                </div>
              ) : (
                <div className="space-y-4 max-h-[60dvh] sm:max-h-[540px] overflow-y-auto pr-1">
                  {reviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-white [overflow-wrap:anywhere]">{rev.authorLabel}</span>
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                className={`h-3.5 w-3.5 ${
                                  n <= rev.rating
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-700'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400">
                          {formatDateTime(rev.createdAt)}
                        </span>
                      </div>

                      <p className="text-sm text-slate-200 leading-relaxed [overflow-wrap:anywhere]">{rev.reviewText}</p>

                      {rev.suggestions && (
                        <div className="rounded-lg border border-slate-800 bg-[#050a17] px-3 py-2 text-xs text-slate-300 [overflow-wrap:anywhere]">
                          <span className="font-semibold text-cyan-300">Suggestion: </span>
                          {rev.suggestions}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </HolographicPanel>
          </div>
        </div>
      )}

      {/* SECTION C: REQUEST HELP */}
      {activeSection === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 min-w-0">
            <HolographicPanel
              title="C. Request Help"
              subtitle="Create a private support ticket with a unique ticket ID tracked in your session/account."
              icon={<Headphones className="h-5 w-5 text-cyan-400" />}
              glow="cyan"
            >
              <form onSubmit={handleSupportSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    Help Request Category *
                  </label>
                  <select
                    value={supportCategory}
                    onChange={(e) => setSupportCategory(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white focus:border-cyan-500 focus:outline-none"
                  >
                    {SUPPORT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    Subject *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={160}
                    value={supportSubject}
                    onChange={(e) => setSupportSubject(e.target.value)}
                    placeholder="What do you need assistance with?"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    Description *
                  </label>
                  <textarea
                    rows={4}
                    required
                    minLength={15}
                    maxLength={3000}
                    value={supportDescription}
                    onChange={(e) => setSupportDescription(e.target.value)}
                    placeholder="Explain your question or issue clearly. Never include OTPs, UPI PINs, or passwords."
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    Contact Email (optional — kept private to your ticket)
                  </label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                {supportError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5"
                  >
                    <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{supportError}</span>
                  </div>
                )}

                {supportSuccess && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs sm:text-sm text-emerald-100 space-y-1"
                  >
                    <div className="flex items-center gap-2 font-bold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Support Request Saved Successfully</span>
                    </div>
                    <div className="text-xs text-emerald-200/90 font-mono">
                      Ticket ID: <strong>{supportSuccess.ticketId}</strong> · Status:{' '}
                      <strong>{supportSuccess.status}</strong>
                    </div>
                  </div>
                )}

                <div className="pt-2">
                  <ThreeDButton
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={supportSubmitting || sessionLoading}
                    className="w-full sm:w-auto"
                    icon={
                      supportSubmitting ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Headphones className="h-4 w-4" />
                      )
                    }
                  >
                    {supportSubmitting ? 'Submitting Request...' : 'Submit Request'}
                  </ThreeDButton>
                </div>
              </form>
            </HolographicPanel>
          </div>

          <div className="lg:col-span-5 min-w-0">
            <HolographicPanel
              title="My Previous Support Requests"
              subtitle="Private tickets visible only to your session/account"
              icon={<Clock className="h-5 w-5 text-cyan-400" />}
              glow="purple"
            >
              {supportLoading ? (
                <div className="py-10 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
                  <span>Loading your support requests...</span>
                </div>
              ) : supportRequests.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  No support requests submitted under this session/account yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-[60dvh] sm:max-h-[520px] overflow-y-auto pr-1">
                  {supportRequests.map((reqItem) => (
                    <div
                      key={reqItem.id}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-cyan-300">
                          {reqItem.ticketId}
                        </span>
                        <span
                          className={`rounded-lg border px-2.5 py-0.5 text-xs font-mono font-bold ${statusBadgeClass(
                            reqItem.status
                          )}`}
                        >
                          {reqItem.status}
                        </span>
                      </div>
                      <div className="font-bold text-sm text-white [overflow-wrap:anywhere]">{reqItem.subject}</div>
                      <div className="text-xs text-slate-400 font-medium">{reqItem.category}</div>
                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-3 [overflow-wrap:anywhere]">
                        {reqItem.description}
                      </p>
                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
                        <span>{formatDateTime(reqItem.createdAt)}</span>
                        {reqItem.contactEmail && (
                          <span className="text-slate-400 truncate max-w-[180px]">
                            {reqItem.contactEmail}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </HolographicPanel>
          </div>
        </div>
      )}
    </div>
  );
};
