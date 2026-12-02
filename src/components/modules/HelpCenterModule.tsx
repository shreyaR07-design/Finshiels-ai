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
  fetchPublicReviews,
  loginHelpCenterAccount,
  logoutHelpCenterAccount,
  registerHelpCenterAccount,
  submitReview,
} from '../../services/api';
import {
  createSupportRequestInSupabase,
  fetchMySupportRequestsFromSupabase,
} from '../../services/supabaseService';
import {
  ComplaintStatus,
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
import { useLanguage } from '../../i18n/LanguageContext';
import { formatDateTimeIST } from '../../utils/dateTime';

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
    case 'Pending':
      return 'border-amber-500/40 bg-amber-950/60 text-amber-200';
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

function formatDateTime(iso: string, dateLocale?: string): string {
  return formatDateTimeIST(iso, dateLocale || 'en-IN');
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface HelpCenterModuleProps {
  authSession?: HelpCenterSessionInfo | null;
  onLogout?: () => Promise<void> | void;
  onRequireAuth?: (featureLabel?: string) => void;
}

export const HelpCenterModule: React.FC<HelpCenterModuleProps> = ({
  authSession,
  onLogout,
  onRequireAuth,
}) => {
  const { addToast } = useToast();
  const { language, t, localizeCaseStatus } = useLanguage();
  const dateLocale = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const translateComplaintCategory = (cat: string): string => {
    if (language === 'en') return cat;
    const map: Record<string, { kn: string; hi: string }> = {
      'Phishing / Scam Incident': {
        kn: 'ಫಿಶಿಂಗ್ / ವಂಚನೆ ಘಟನೆ',
        hi: 'फ़िशिंग / घोटाला घटना',
      },
      'UPI / Payment Fraud': {
        kn: 'UPI / ಪಾವತಿ ವಂಚನೆ',
        hi: 'UPI / भुगतान धोखाधड़ी',
      },
      'Account Security Concern': {
        kn: 'ಖಾತೆ ಭದ್ರತಾ ಸಮಸ್ಯೆ',
        hi: 'खाता सुरक्षा समस्या',
      },
      'Platform Bug / Error': {
        kn: 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ದೋಷ / ಬಗ್',
        hi: 'प्लेटफ़ॉर्म बग / त्रुटि',
      },
      'Privacy & Data Concern': {
        kn: 'ಗೌಪ್ಯತೆ ಮತ್ತು ಡೇಟಾ ಕಾಳಜಿ',
        hi: 'गोपनीयता और डेटा चिंता',
      },
      Other: { kn: 'ಇತರೆ', hi: 'अन्य' },
    };
    return map[cat]?.[language] || cat;
  };

  const translateSupportCategory = (cat: string): string => {
    if (language === 'en') return cat;
    const map: Record<string, { kn: string; hi: string }> = {
      'Scam Guidance & Verification': {
        kn: 'ವಂಚನೆ ಮಾರ್ಗದರ್ಶನ ಮತ್ತು ಪರಿಶೀಲನೆ',
        hi: 'घोटाला मार्गदर्शन और सत्यापन',
      },
      'UPI / Payment Safety Help': {
        kn: 'UPI / ಪಾವತಿ ಸುರಕ್ಷತಾ ಸಹಾಯ',
        hi: 'UPI / भुगतान सुरक्षा सहायता',
      },
      'Account Recovery Support': {
        kn: 'ಖಾತೆ ಮರುಪಡೆಯುವಿಕೆ ಬೆಂಬಲ',
        hi: 'खाता रिकवरी सहायता',
      },
      'Technical / App Support': {
        kn: 'ತಾಂತ್ರಿಕ / ಆ್ಯಪ್ ಬೆಂಬಲ',
        hi: 'तकनीकी / ऐप सहायता',
      },
      'General Inquiry': {
        kn: 'ಸಾಮಾನ್ಯ ವಿಚಾರಣೆ',
        hi: 'सामान्य पूछताछ',
      },
    };
    return map[cat]?.[language] || cat;
  };

  const [activeSection, setActiveSection] = useState<HelpSection>(() =>
    authSession?.isAuthenticated ? 'complaints' : 'reviews'
  );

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

  // A. Submit a Complaint state (backed by Supabase support_requests)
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
    status: SupportRequestStatus;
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

  const loadSupportRequests = async () => {
    setSupportLoading(true);
    setSupportError(null);
    try {
      const supList = await fetchMySupportRequestsFromSupabase();
      setSupportRequests(supList);
    } catch (err: any) {
      setSupportError(
        err?.message ||
          L(
            'Unable to load your support requests from Supabase.',
            'Supabase ನಿಂದ ನಿಮ್ಮ ಬೆಂಬಲ ವಿನಂತಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'Supabase से आपके सहायता अनुरोध लोड करने में असमर्थ।'
          )
      );
    } finally {
      setSupportLoading(false);
    }
  };

  const loadPrivateRecords = async () => {
    if (!authSession?.isAuthenticated) {
      setSupportRequests([]);
      setSupportError(null);
      setSupportLoading(false);
      return;
    }
    await loadSupportRequests();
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
        if (authSession?.isAuthenticated) {
          setSession(authSession);
          if (!contactEmail && authSession.email) {
            setContactEmail(authSession.email);
          }
        }
        const s = await ensureHelpCenterSession().catch(() => null);
        if (!mounted) return;
        if (!authSession?.isAuthenticated && s) {
          setSession(s);
        }
        await Promise.all([loadPrivateRecords(), loadReviews()]);
      } catch (err: any) {
        if (mounted) {
          addToast({
            type: 'warning',
            title: L(
              'Help Center Session Error',
              'ಸಹಾಯ ಕೇಂದ್ರ ಸೆಷನ್ ದೋಷ',
              'सहायता केंद्र सत्र त्रुटि'
            ),
            message:
              err?.message ||
              L(
                'Unable to initialize Help Center session.',
                'ಸಹಾಯ ಕೇಂದ್ರ ಸೆಷನ್ ಪ್ರಾರಂಭಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
                'सहायता केंद्र सत्र प्रारंभ करने में असमर्थ।'
              ),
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
  }, [authSession?.userId, authSession?.isAuthenticated]);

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
        title:
          authMode === 'register'
            ? L('Account Created', 'ಖಾತೆ ರಚಿಸಲಾಗಿದೆ', 'खाता बनाया गया')
            : L('Signed In', 'ಸೈನ್ ಇನ್ ಆಗಿದೆ', 'साइन इन सफल'),
        message: L(
          `Private complaints and support tickets are now scoped to ${nextSession.email}.`,
          `ಖಾಸಗಿ ದೂರುಗಳು ಮತ್ತು ಬೆಂಬಲ ಟಿಕೆಟ್‌ಗಳು ಈಗ ${nextSession.email} ಗೆ ಸೀಮಿತವಾಗಿವೆ.`,
          `निजी शिकायतें और सहायता टिकट अब ${nextSession.email} से जुड़े हैं।`
        ),
      });
    } catch (err: any) {
      setAuthError(
        err?.message ||
          L('Authentication failed.', 'ದೃಢೀಕರಣ ವಿಫಲವಾಗಿದೆ.', 'प्रमाणीकरण विफल रहा।')
      );
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (onLogout) {
      await onLogout();
      return;
    }
    try {
      const guestSession = await logoutHelpCenterAccount();
      setSession(guestSession);
      setComplaintSuccess(null);
      setSupportSuccess(null);
      await loadPrivateRecords();
      addToast({
        type: 'info',
        title: L('Signed Out', 'ಸೈನ್ ಔಟ್ ಆಗಿದೆ', 'साइन आउट किया गया'),
        message: L(
          'Switched to a fresh isolated guest session.',
          'ಹೊಸ ಪ್ರತ್ಯೇಕ ಅತಿಥಿ ಸೆಷನ್‌ಗೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.',
          'नए पृथक गेस्ट सत्र पर स्विच किया गया।'
        ),
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: L('Sign-Out Failed', 'ಸೈನ್ ಔಟ್ ವಿಫಲವಾಗಿದೆ', 'साइन आउट विफल'),
        message:
          err?.message ||
          L(
            'Unable to sign out right now.',
            'ಈಗ ಸೈನ್ ಔಟ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'अभी साइन आउट करने में असमर्थ।'
          ),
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
        L(
          'Unsupported attachment file type. Please upload a PNG, JPEG, WebP image or PDF document.',
          'ಬೆಂಬಲಿತವಲ್ಲದ ಲಗತ್ತು ಫೈಲ್ ಪ್ರಕಾರ. ದಯವಿಟ್ಟು PNG, JPEG, WebP ಚಿತ್ರ ಅಥವಾ PDF ಡಾಕ್ಯುಮೆಂಟ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
          'असमर्थित फ़ाइल प्रकार। कृपया PNG, JPEG, WebP छवि या PDF दस्तावेज़ अपलोड करें।'
        )
      );
      return;
    }

    if (file.size === 0 || file.size > MAX_ATTACHMENT_SIZE) {
      setComplaintError(
        L(
          'Attachment size must be between 1 byte and 2 MB.',
          'ಲಗತ್ತಿನ ಗಾತ್ರ 1 ಬೈಟ್‌ನಿಂದ 2 MB ಒಳಗಿರಬೇಕು.',
          'फ़ाइल का आकार 1 बाइट से 2 MB के बीच होना चाहिए।'
        )
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setComplaintError(
          L(
            'Failed to read the selected attachment.',
            'ಆಯ್ಕೆಮಾಡಿದ ಲಗತ್ತನ್ನು ಓದಲು ವಿಫಲವಾಗಿದೆ.',
            'चयनित फ़ाइल पढ़ने में विफल।'
          )
        );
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
      setComplaintError(
        L(
          'Could not read the selected file. Please try another attachment.',
          'ಆಯ್ಕೆಮಾಡಿದ ಫೈಲ್ ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಬೇರೆ ಲಗತ್ತನ್ನು ಪ್ರಯತ್ನಿಸಿ.',
          'चयनित फ़ाइल नहीं पढ़ी जा सकी। कृपया कोई अन्य फ़ाइल आज़माएँ।'
        )
      );
    };
    reader.readAsDataURL(file);
  };

  const handleComplaintSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authSession?.isAuthenticated) {
      onRequireAuth?.(L('Help Center Complaints', 'ಸಹಾಯ ಕೇಂದ್ರ ದೂರುಗಳು', 'सहायता केंद्र शिकायतें'));
      return;
    }
    setComplaintError(null);
    setComplaintSuccess(null);

    const title = complaintTitle.trim();
    const description = complaintDescription.trim();

    if (title.length < 5) {
      setComplaintError(
        L(
          'Please enter a complaint title of at least 5 characters.',
          'ದಯವಿಟ್ಟು ಕನಿಷ್ಠ 5 ಅಕ್ಷರಗಳ ದೂರಿನ ಶೀರ್ಷಿಕೆಯನ್ನು ನಮೂದಿಸಿ.',
          'कृपया कम से कम 5 अक्षरों का शिकायत शीर्षक दर्ज करें।'
        )
      );
      return;
    }
    if (description.length < 15) {
      setComplaintError(
        L(
          'Please provide a detailed description of at least 15 characters.',
          'ದಯವಿಟ್ಟು ಕನಿಷ್ಠ 15 ಅಕ್ಷರಗಳ ವಿವರವಾದ ವಿವರಣೆಯನ್ನು ನೀಡಿ.',
          'कृपया कम से कम 15 अक्षरों का विस्तृत विवरण प्रदान करें।'
        )
      );
      return;
    }

    setComplaintSubmitting(true);
    try {
      const saved = await createSupportRequestInSupabase({
        category: complaintCategory,
        subject: title,
        description,
        status: 'Pending',
      });

      await loadSupportRequests();
      setComplaintTitle('');
      setComplaintDescription('');
      setAttachment(null);
      setComplaintSuccess({
        referenceId: saved.ticketId,
        status: saved.status,
      });
      addToast({
        type: 'success',
        title: L('Complaint Saved', 'ದೂರು ಉಳಿಸಲಾಗಿದೆ', 'शिकायत सहेजी गई'),
        message: L(
          `Request ${saved.ticketId} saved to Supabase with status "${saved.status}".`,
          `ವಿನಂತಿ ${saved.ticketId} ಅನ್ನು "${localizeCaseStatus(saved.status)}" ಸ್ಥಿತಿಯೊಂದಿಗೆ Supabase ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.`,
          `अनुरोध ${saved.ticketId} "${localizeCaseStatus(saved.status)}" स्थिति के साथ Supabase में सहेजा गया।`
        ),
      });
    } catch (err: any) {
      const msg =
        err?.message ||
        L(
          'Unable to submit complaint to Supabase.',
          'Supabase ಗೆ ದೂರನ್ನು ಸಲ್ಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
          'Supabase में शिकायत दर्ज करने में असमर्थ।'
        );
      setComplaintError(msg);
      addToast({
        type: 'warning',
        title: L('Complaint Not Saved', 'ದೂರು ಉಳಿಸಲಾಗಿಲ್ಲ', 'शिकायत सहेजी नहीं गई'),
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
      setReviewError(
        L(
          'Please choose a star rating from 1 to 5.',
          'ದಯವಿಟ್ಟು 1 ರಿಂದ 5 ರವರೆಗೆ ಸ್ಟಾರ್ ರೇಟಿಂಗ್ ಆಯ್ಕೆಮಾಡಿ.',
          'कृपया 1 से 5 तक स्टार रेटिंग चुनें।'
        )
      );
      return;
    }
    if (reviewText.trim().length < 5) {
      setReviewError(
        L(
          'Please write a review of at least 5 characters.',
          'ದಯವಿಟ್ಟು ಕನಿಷ್ಠ 5 ಅಕ್ಷರಗಳ ವಿಮರ್ಶೆಯನ್ನು ಬರೆಯಿರಿ.',
          'कृपया कम से कम 5 अक्षरों की समीक्षा लिखें।'
        )
      );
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
      setReviewSuccess(
        L(
          `Thank you! Your ${saved.rating}-star review has been saved.`,
          `ಧನ್ಯವಾದಗಳು! ನಿಮ್ಮ ${saved.rating}-ಸ್ಟಾರ್ ವಿಮರ್ಶೆಯನ್ನು ಉಳಿಸಲಾಗಿದೆ.`,
          `धन्यवाद! आपकी ${saved.rating}-स्टार समीक्षा सहेजी गई है।`
        )
      );
      addToast({
        type: 'success',
        title: L('Review Saved', 'ವಿಮರ್ಶೆ ಉಳಿಸಲಾಗಿದೆ', 'समीक्षा सहेजी गई'),
        message: L(
          'Your feedback has been persisted and published without exposing private info.',
          'ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಖಾಸಗಿ ಮಾಹಿತಿಯನ್ನು ಬಹಿರಂಗಪಡಿಸದೆ ಉಳಿಸಲಾಗಿದೆ ಮತ್ತು ಪ್ರಕಟಿಸಲಾಗಿದೆ.',
          'आपकी प्रतिक्रिया निजी जानकारी दिखाए बिना सहेजी और प्रकाशित की गई है।'
        ),
      });
    } catch (err: any) {
      const msg =
        err?.message ||
        L(
          'Unable to save your review.',
          'ನಿಮ್ಮ ವಿಮರ್ಶೆಯನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
          'आपकी समीक्षा सहेजने में असमर्थ।'
        );
      setReviewError(msg);
      addToast({
        type: 'warning',
        title: L('Review Not Saved', 'ವಿಮರ್ಶೆ ಉಳಿಸಲಾಗಿಲ್ಲ', 'समीक्षा सहेजी नहीं गई'),
        message: msg,
      });
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authSession?.isAuthenticated) {
      onRequireAuth?.(L('Support Requests', 'ಬೆಂಬಲ ವಿನಂತಿಗಳು', 'सहायता अनुरोध'));
      return;
    }
    setSupportError(null);
    setSupportSuccess(null);

    const subject = supportSubject.trim();
    const description = supportDescription.trim();
    const email = contactEmail.trim() || authSession?.email || session?.email || '';

    if (subject.length < 5) {
      setSupportError(
        L(
          'Please enter a subject of at least 5 characters.',
          'ದಯವಿಟ್ಟು ಕನಿಷ್ಠ 5 ಅಕ್ಷರಗಳ ವಿಷಯವನ್ನು ನಮೂದಿಸಿ.',
          'कृपया कम से कम 5 अक्षरों का विषय दर्ज करें।'
        )
      );
      return;
    }
    if (description.length < 15) {
      setSupportError(
        L(
          'Please enter a description of at least 15 characters.',
          'ದಯವಿಟ್ಟು ಕನಿಷ್ಠ 15 ಅಕ್ಷರಗಳ ವಿವರಣೆಯನ್ನು ನಮೂದಿಸಿ.',
          'कृपया कम से कम 15 अक्षरों का विवरण दर्ज करें।'
        )
      );
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setSupportError(
        L(
          'Please enter a valid contact email.',
          'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಸಂಪರ್ಕ ಇಮೇಲ್ ನಮೂದಿಸಿ.',
          'कृपया मान्य संपर्क ईमेल दर्ज करें।'
        )
      );
      return;
    }

    setSupportSubmitting(true);
    try {
      const saved = await createSupportRequestInSupabase({
        category: supportCategory,
        subject,
        description,
        contactEmail: email,
        status: 'Pending',
      });

      await loadSupportRequests();
      setSupportSubject('');
      setSupportDescription('');
      setContactEmail(authSession?.email || email);
      setSupportSuccess({
        ticketId: saved.ticketId,
        status: saved.status,
      });
      addToast({
        type: 'success',
        title: L('Support Ticket Created', 'ಬೆಂಬಲ ಟಿಕೆಟ್ ರಚಿಸಲಾಗಿದೆ', 'सहायता टिकट बनाया गया'),
        message: L(
          `Ticket ${saved.ticketId} saved to Supabase with status "${saved.status}".`,
          `ಟಿಕೆಟ್ ${saved.ticketId} ಅನ್ನು "${localizeCaseStatus(saved.status)}" ಸ್ಥಿತಿಯೊಂದಿಗೆ Supabase ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.`,
          `टिकट ${saved.ticketId} "${localizeCaseStatus(saved.status)}" स्थिति के साथ Supabase में सहेजा गया।`
        ),
      });
    } catch (err: any) {
      const msg =
        err?.message ||
        L(
          'Unable to submit help request.',
          'ಸಹಾಯ ವಿನಂತಿಯನ್ನು ಸಲ್ಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
          'सहायता अनुरोध सबमिट करने में असमर्थ।'
        );
      setSupportError(msg);
      addToast({
        type: 'warning',
        title: L('Request Not Saved', 'ವಿನಂತಿ ಉಳಿಸಲಾಗಿಲ್ಲ', 'अनुरोध सहेजा नहीं गया'),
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
            <span>{t('helpCenter.title')}</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            {t('helpCenter.subtitle')}
          </p>
        </div>

        {/* User Privacy & Session Status */}
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-950/40 px-3.5 py-2 text-xs sm:text-sm text-cyan-100 max-w-full min-w-0">
            {(authSession?.isAuthenticated || session?.isAuthenticated) ? (
              <UserCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <Lock className="h-4 w-4 text-cyan-400 shrink-0" />
            )}
            <span className="font-medium break-all">
              {sessionLoading && !authSession?.isAuthenticated
                ? L('Initializing private session...', 'ಖಾಸಗಿ ಸೆಷನ್ ಪ್ರಾರಂಭಿಸಲಾಗುತ್ತಿದೆ...', 'निजी सत्र प्रारंभ हो रहा है...')
                : (authSession?.isAuthenticated || session?.isAuthenticated)
                  ? L(
                      `Signed in: ${authSession?.email || session?.email}`,
                      `ಸೈನ್ ಇನ್: ${authSession?.email || session?.email}`,
                      `साइन इन: ${authSession?.email || session?.email}`
                    )
                  : L('Private Isolated Session', 'ಖಾಸಗಿ ಪ್ರತ್ಯೇಕ ಸೆಷನ್', 'निजी पृथक सत्र')}
            </span>
          </div>

          {authSession?.isAuthenticated ? (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:border-rose-500/50 hover:text-white transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4 text-rose-400" />
              <span>{t('nav.signOut')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (onRequireAuth) {
                  onRequireAuth(
                    L(
                      'Help Center Complaints & Support Requests',
                      'ಸಹಾಯ ಕೇಂದ್ರ ದೂರುಗಳು ಮತ್ತು ಬೆಂಬಲ ವಿನಂತಿಗಳು',
                      'सहायता केंद्र शिकायतें और सहायता अनुरोध'
                    )
                  );
                } else {
                  setShowAuthPanel((prev) => !prev);
                  setAuthError(null);
                }
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-950/40 px-3.5 py-2 text-xs sm:text-sm font-semibold text-purple-200 hover:bg-purple-900/50 hover:text-white transition-colors cursor-pointer"
            >
              <LogIn className="h-4 w-4 text-purple-300" />
              <span>
                {L('Sign In for Private Requests', 'ಖಾಸಗಿ ವಿನಂತಿಗಳಿಗಾಗಿ ಸೈನ್ ಇನ್ ಮಾಡಿ', 'निजी अनुरोधों के लिए साइन इन करें')}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Optional Account Sign-In / Registration Panel */}
      {showAuthPanel && !session?.isAuthenticated && (
        <HolographicPanel
          title={
            authMode === 'login'
              ? L(
                  'Sign In to Your Help Center Account',
                  'ನಿಮ್ಮ ಸಹಾಯ ಕೇಂದ್ರ ಖಾತೆಗೆ ಸೈನ್ ಇನ್ ಮಾಡಿ',
                  'अपने सहायता केंद्र खाते में साइन इन करें'
                )
              : L(
                  'Create a Private Help Center Account',
                  'ಖಾಸಗಿ ಸಹಾಯ ಕೇಂದ್ರ ಖಾತೆಯನ್ನು ರಚಿಸಿ',
                  'निजी सहायता केंद्र खाता बनाएँ'
                )
          }
          subtitle={L(
            'Associate complaints and support tickets with your email account so only you can access them across sessions.',
            'ದೂರುಗಳು ಮತ್ತು ಬೆಂಬಲ ಟಿಕೆಟ್‌ಗಳನ್ನು ನಿಮ್ಮ ಇಮೇಲ್ ಖಾತೆಯೊಂದಿಗೆ ಲಿಂಕ್ ಮಾಡಿ ಇದರಿಂದ ನೀವು ಮಾತ್ರ ಅವುಗಳನ್ನು ವೀಕ್ಷಿಸಬಹುದು.',
            'शिकायतों और सहायता टिकटों को अपने ईमेल खाते से जोड़ें ताकि केवल आप उन्हें सभी सत्रों में देख सकें।'
          )}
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
                {t('auth.signInTab')}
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
                {t('auth.signUpTab')}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {authMode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    {L('Display Name (optional)', 'ಪ್ರದರ್ಶನ ಹೆಸರು (ಐಚ್ಛಿಕ)', 'प्रदर्शन नाम (वैकल्पिक)')}
                  </label>
                  <input
                    type="text"
                    value={authDisplayName}
                    onChange={(e) => setAuthDisplayName(e.target.value)}
                    placeholder={L('e.g. Priya S.', 'ಉದಾ. ಪ್ರಿಯಾ ಎಸ್.', 'उदा. प्रिया एस.')}
                    maxLength={60}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-purple-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {t('auth.emailLabel')}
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
                  {L('Password (min 8 chars)', 'ಪಾಸ್‌ವರ್ಡ್ (ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳು)', 'पासवर्ड (न्यूनतम 8 अक्षर)')}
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
                {authMode === 'register'
                  ? L('Create Private Account', 'ಖಾಸಗಿ ಖಾತೆ ರಚಿಸಿ', 'निजी खाता बनाएँ')
                  : t('auth.signInTab')}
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
                {L('My Submitted Requests', 'ನಾನು ಸಲ್ಲಿಸಿದ ವಿನಂತಿಗಳು', 'मेरे दर्ज किए गए अनुरोध')}
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {supportRequests.length}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-400 shrink-0">
              <FileWarning className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {L('Stored in Supabase · scoped to your account', 'Supabase ನಲ್ಲಿ ಸಂಗ್ರಹಿಸಲಾಗಿದೆ · ನಿಮ್ಮ ಖಾತೆಗೆ ಸೀಮಿತವಾಗಿದೆ', 'Supabase में सहेजा गया · आपके खाते तक सीमित')}
          </div>
        </DepthCard>

        <DepthCard
          glow="amber"
          onClick={() => setActiveSection('reviews')}
          className={activeSection === 'reviews' ? 'ring-1 ring-amber-500/50' : ''}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                {L('Community Reviews', 'ಸಮುದಾಯ ವಿಮರ್ಶೆಗಳು', 'समुदाय समीक्षाएँ')}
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
          <div className="mt-2 text-xs text-slate-400">
            {L('Public feedback (no private PII shown)', 'ಸಾರ್ವಜನಿಕ ಪ್ರತಿಕ್ರಿಯೆ (ಖಾಸಗಿ ಮಾಹಿತಿ ತೋರಿಸುವುದಿಲ್ಲ)', 'सार्वजनिक प्रतिक्रिया (निजी जानकारी नहीं दिखाई जाती)')}
          </div>
        </DepthCard>

        <DepthCard
          glow="cyan"
          onClick={() => setActiveSection('support')}
          className={activeSection === 'support' ? 'ring-1 ring-cyan-500/50' : ''}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                {L('My Support Tickets', 'ನನ್ನ ಬೆಂಬಲ ಟಿಕೆಟ್‌ಗಳು', 'मेरे सहायता टिकट')}
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {supportRequests.length}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-400 shrink-0">
              <Headphones className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {L('Private support requests & status', 'ಖಾಸಗಿ ಬೆಂಬಲ ವಿನಂತಿಗಳು ಮತ್ತು ಸ್ಥಿತಿ', 'निजी सहायता अनुरोध और स्थिति')}
          </div>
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
          <span>{L('A. Submit a Complaint', 'A. ದೂರು ಸಲ್ಲಿಸಿ', 'A. शिकायत दर्ज करें')}</span>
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
          <span>{L('B. Reviews & Feedback', 'B. ವಿಮರ್ಶೆಗಳು ಮತ್ತು ಪ್ರತಿಕ್ರಿಯೆ', 'B. समीक्षाएँ और प्रतिक्रिया')}</span>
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
          <span>{L('C. Request Help', 'C. ಸಹಾಯ ಕೋರಿ', 'C. सहायता का अनुरोध करें')}</span>
        </button>
      </div>

      {/* SECTION A: SUBMIT A COMPLAINT */}
      {activeSection === 'complaints' && !authSession?.isAuthenticated && (
        <HolographicPanel
          title={L('A. Submit a Complaint', 'A. ದೂರು ಸಲ್ಲಿಸಿ', 'A. शिकायत दर्ज करें')}
          subtitle={L(
            'Sign in required to submit complaints and view personal request status in Supabase.',
            'Supabase ನಲ್ಲಿ ದೂರುಗಳನ್ನು ಸಲ್ಲಿಸಲು ಮತ್ತು ವೈಯಕ್ತಿಕ ವಿನಂತಿಯ ಸ್ಥಿತಿಯನ್ನು ವೀಕ್ಷಿಸಲು ಸೈನ್ ಇನ್ ಅಗತ್ಯವಿದೆ.',
            'Supabase में शिकायत दर्ज करने और व्यक्तिगत अनुरोध स्थिति देखने के लिए साइन इन आवश्यक है।'
          )}
          icon={<Lock className="h-5 w-5 text-rose-400" />}
          glow="rose"
        >
          <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 text-sm text-slate-300">
              <p className="font-semibold text-white">
                {L(
                  'Account sign-in keeps your complaints & support requests private.',
                  'ಖಾತೆ ಸೈನ್-ಇನ್ ನಿಮ್ಮ ದೂರುಗಳು ಮತ್ತು ಬೆಂಬಲ ವಿನಂತಿಗಳನ್ನು ಖಾಸಗಿಯಾಗಿರಿಸುತ್ತದೆ.',
                  'खाता साइन-इन आपकी शिकायतों और सहायता अनुरोधों को निजी रखता है।'
                )}
              </p>
              <p className="text-xs text-slate-400">
                {L(
                  'Community Reviews & Feedback remain publicly accessible without signing in.',
                  'ಸಮುದಾಯ ವಿಮರ್ಶೆಗಳು ಮತ್ತು ಪ್ರತಿಕ್ರಿಯೆ ಸೈನ್ ಇನ್ ಇಲ್ಲದೆ ಸಾರ್ವಜನಿಕವಾಗಿ ಲಭ್ಯವಿದೆ.',
                  'समुदाय समीक्षाएँ और प्रतिक्रिया साइन इन किए बिना सार्वजनिक रूप से उपलब्ध हैं।'
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              {onRequireAuth && (
                <ThreeDButton
                  type="button"
                  variant="primary"
                  size="md"
                  icon={<LogIn className="h-4 w-4" />}
                  onClick={() =>
                    onRequireAuth(L('Help Center Complaints', 'ಸಹಾಯ ಕೇಂದ್ರ ದೂರುಗಳು', 'सहायता केंद्र शिकायतें'))
                  }
                >
                  {L('Sign In to Submit Complaint', 'ದೂರು ಸಲ್ಲಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ', 'शिकायत दर्ज करने के लिए साइन इन करें')}
                </ThreeDButton>
              )}
              <ThreeDButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setActiveSection('reviews')}
              >
                {L('View Public Reviews', 'ಸಾರ್ವಜನಿಕ ವಿಮರ್ಶೆಗಳನ್ನು ವೀಕ್ಷಿಸಿ', 'सार्वजनिक समीक्षाएँ देखें')}
              </ThreeDButton>
            </div>
          </div>
        </HolographicPanel>
      )}

      {activeSection === 'complaints' && authSession?.isAuthenticated && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 min-w-0">
            <HolographicPanel
              title={L('A. Submit a Complaint', 'A. ದೂರು ಸಲ್ಲಿಸಿ', 'A. शिकायत दर्ज करें')}
              subtitle={L(
                'Complaints are stored privately in the backend database and visible only to your session/account.',
                'ದೂರುಗಳನ್ನು ಬ್ಯಾಕೆಂಡ್ ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ಖಾಸಗಿಯಾಗಿ ಉಳಿಸಲಾಗುತ್ತದೆ ಮತ್ತು ನಿಮ್ಮ ಸೆಷನ್/ಖಾತೆಗೆ ಮಾತ್ರ ಗೋಚರಿಸುತ್ತದೆ.',
                'शिकायतें डेटाबेस में निजी रूप से सहेजी जाती हैं और केवल आपके सत्र/खाते को दिखाई देती हैं।'
              )}
              icon={<FileWarning className="h-5 w-5 text-rose-400" />}
              glow="rose"
            >
              <form onSubmit={handleComplaintSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    {L('Complaint Title *', 'ದೂರಿನ ಶೀರ್ಷಿಕೆ *', 'शिकायत शीर्षक *')}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={160}
                    value={complaintTitle}
                    onChange={(e) => setComplaintTitle(e.target.value)}
                    placeholder={L(
                      'Brief summary of the issue or scam complaint',
                      'ಸಮಸ್ಯೆ ಅಥವಾ ವಂಚನೆ ದೂರಿನ ಸಂಕ್ಷಿಪ್ತ ಸಾರಾಂಶ',
                      'समस्या या घोटाले की शिकायत का संक्षिप्त सारांश'
                    )}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    {L('Complaint Category *', 'ದೂರಿನ ವರ್ಗ *', 'शिकायत श्रेणी *')}
                  </label>
                  <select
                    value={complaintCategory}
                    onChange={(e) => setComplaintCategory(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white focus:border-rose-500 focus:outline-none"
                  >
                    {COMPLAINT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {translateComplaintCategory(cat)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    {L('Detailed Description *', 'ವಿವರವಾದ ವಿವರಣೆ *', 'विस्तृत विवरण *')}
                  </label>
                  <textarea
                    rows={4}
                    required
                    minLength={15}
                    maxLength={3000}
                    value={complaintDescription}
                    onChange={(e) => setComplaintDescription(e.target.value)}
                    placeholder={L(
                      'Describe what happened, relevant dates, URLs, or UPI IDs. Never include OTPs, UPI PINs, or passwords.',
                      'ಏನಾಯಿತು, ಸಂಬಂಧಿತ ದಿನಾಂಕಗಳು, URL ಗಳು ಅಥವಾ UPI ID ಗಳನ್ನು ವಿವರಿಸಿ. OTP, UPI PIN ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಎಂದಿಗೂ ನಮೂದಿಸಬೇಡಿ.',
                      'क्या हुआ, संबंधित तिथियाँ, URL या UPI ID लिखें। कभी भी OTP, UPI PIN या पासवर्ड न डालें।'
                    )}
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    {L(
                      'Screenshot or Attachment (optional — PNG, JPEG, WebP, or PDF up to 2 MB)',
                      'ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಅಥವಾ ಲಗತ್ತು (ಐಚ್ಛಿಕ — 2 MB ವರೆಗೆ PNG, JPEG, WebP ಅಥವಾ PDF)',
                      'स्क्रीनशॉट या संलग्नक (वैकल्पिक — 2 MB तक PNG, JPEG, WebP या PDF)'
                    )}
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-200 hover:border-cyan-500/50 hover:text-white transition-colors cursor-pointer">
                      <Upload className="h-4 w-4 text-cyan-400" />
                      <span>{L('Choose File', 'ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ', 'फ़ाइल चुनें')}</span>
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
                          aria-label={L('Remove attachment', 'ಲಗತ್ತು ತೆಗೆದುಹಾಕಿ', 'संलग्नक हटाएँ')}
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
                      <span>
                        {L(
                          'Complaint Saved Successfully',
                          'ದೂರು ಯಶಸ್ವಿಯಾಗಿ ಉಳಿಸಲಾಗಿದೆ',
                          'शिकायत सफलतापूर्वक सहेजी गई'
                        )}
                      </span>
                    </div>
                    <div className="text-xs text-emerald-200/90 font-mono">
                      {L('Reference ID:', 'ಉಲ್ಲೇಖ ID:', 'संदर्भ ID:')}{' '}
                      <strong>{complaintSuccess.referenceId}</strong> · {t('common.status')}:{' '}
                      <strong>{localizeCaseStatus(complaintSuccess.status)}</strong>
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
                    {complaintSubmitting
                      ? L('Saving Complaint...', 'ದೂರು ಉಳಿಸಲಾಗುತ್ತಿದೆ...', 'शिकायत सहेजी जा रही है...')
                      : L('Submit Complaint', 'ದೂರು ಸಲ್ಲಿಸಿ', 'शिकायत दर्ज करें')}
                  </ThreeDButton>
                </div>
              </form>
            </HolographicPanel>
          </div>

          <div className="lg:col-span-5 min-w-0">
            <HolographicPanel
              title={L('My Submitted Requests', 'ನಾನು ಸಲ್ಲಿಸಿದ ವಿನಂತಿಗಳು', 'मेरे दर्ज किए गए अनुरोध')}
              subtitle={L(
                'Private requests stored in Supabase and scoped to your authenticated account',
                'Supabase ನಲ್ಲಿ ಸಂಗ್ರಹಿಸಲಾದ ಮತ್ತು ನಿಮ್ಮ ದೃಢೀಕೃತ ಖಾತೆಗೆ ಸೀಮಿತವಾದ ಖಾಸಗಿ ವಿನಂತಿಗಳು',
                'Supabase में सहेजे गए और आपके सत्यापित खाते से जुड़े निजी अनुरोध'
              )}
              icon={<ShieldCheck className="h-5 w-5 text-cyan-400" />}
              glow="cyan"
              headerAction={
                <ThreeDButton
                  variant="secondary"
                  size="sm"
                  icon={<RefreshCw className={`h-3.5 w-3.5 ${supportLoading ? 'animate-spin' : ''}`} />}
                  onClick={() => void loadSupportRequests()}
                  disabled={supportLoading}
                >
                  {L('Refresh', 'ರಿಫ್ರೆಶ್', 'रीफ़्रेश')}
                </ThreeDButton>
              }
            >
              {supportLoading ? (
                <div className="py-10 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
                  <span>{L('Loading your submitted requests...', 'ನಿಮ್ಮ ಸಲ್ಲಿಸಿದ ವಿನಂತಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...', 'आपके दर्ज किए गए अनुरोध लोड हो रहे हैं...')}</span>
                </div>
              ) : supportError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5"
                >
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{supportError}</span>
                </div>
              ) : supportRequests.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  {L(
                    'No requests submitted under this account yet.',
                    'ಈ ಖಾತೆಯಡಿಯಲ್ಲಿ ಇನ್ನೂ ಯಾವುದೇ ವಿನಂತಿಗಳನ್ನು ಸಲ್ಲಿಸಲಾಗಿಲ್ಲ.',
                    'इस खाते के अंतर्गत अभी तक कोई अनुरोध दर्ज नहीं किया गया है।'
                  )}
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
                          {localizeCaseStatus(reqItem.status)}
                        </span>
                      </div>
                      <div className="font-bold text-sm text-white [overflow-wrap:anywhere]">{reqItem.subject}</div>
                      <div className="text-xs text-slate-400 font-medium">
                        {COMPLAINT_CATEGORIES.includes(reqItem.category)
                          ? translateComplaintCategory(reqItem.category)
                          : translateSupportCategory(reqItem.category)}
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-3 [overflow-wrap:anywhere]">
                        {reqItem.description}
                      </p>
                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3 shrink-0" />
                          {formatDateTime(reqItem.createdAt, dateLocale)}
                        </span>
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

      {/* SECTION B: REVIEWS AND FEEDBACK */}
      {activeSection === 'reviews' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 min-w-0">
            <HolographicPanel
              title={L('B. Reviews and Feedback', 'B. ವಿಮರ್ಶೆಗಳು ಮತ್ತು ಪ್ರತಿಕ್ರಿಯೆ', 'B. समीक्षाएँ और प्रतिक्रिया')}
              subtitle={L(
                'Rate FinShield AI and share suggestions. Private user info is never displayed publicly.',
                'FinShield AI ಗೆ ರೇಟಿಂಗ್ ನೀಡಿ ಮತ್ತು ಸಲಹೆಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಿ. ಖಾಸಗಿ ಮಾಹಿತಿಯನ್ನು ಸಾರ್ವಜನಿಕವಾಗಿ ತೋರಿಸಲಾಗುವುದಿಲ್ಲ.',
                'FinShield AI को रेटिंग दें और सुझाव साझा करें। निजी जानकारी कभी सार्वजनिक नहीं की जाती।'
              )}
              icon={<Star className="h-5 w-5 text-amber-400" />}
              glow="amber"
            >
              <form onSubmit={handleReviewSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-2">
                    {L('Star Rating (1 to 5) *', 'ಸ್ಟಾರ್ ರೇಟಿಂಗ್ (1 ರಿಂದ 5) *', 'स्टार रेटिंग (1 से 5) *')}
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
                          aria-label={L(`Rate ${starVal} stars`, `${starVal} ಸ್ಟಾರ್ ರೇಟಿಂಗ್ ನೀಡಿ`, `${starVal} स्टार रेटिंग दें`)}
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
                    {L('Written Review *', 'ಲಿಖಿತ ವಿಮರ್ಶೆ *', 'लिखित समीक्षा *')}
                  </label>
                  <textarea
                    rows={4}
                    required
                    minLength={5}
                    maxLength={1500}
                    value={reviewText}
                    onChange={(e) => setReviewText(e.target.value)}
                    placeholder={L(
                      "Share your honest experience with FinShield's scam detection, UPI safety, or Copilot...",
                      'FinShield AI ವಂಚನೆ ಪತ್ತೆ, UPI ಸುರಕ್ಷತೆ ಅಥವಾ Copilot ಕುರಿತು ನಿಮ್ಮ ಅನುಭವವನ್ನು ಹಂಚಿಕೊಳ್ಳಿ...',
                      'FinShield AI घोटाला पहचान, UPI सुरक्षा या Copilot के साथ अपना अनुभव साझा करें...'
                    )}
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    {L('Suggestions for Improvement (optional)', 'ಸುಧಾರಣೆಗೆ ಸಲಹೆಗಳು (ಐಚ್ಛಿಕ)', 'सुधार के लिए सुझाव (वैकल्पिक)')}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={suggestions}
                    onChange={(e) => setSuggestions(e.target.value)}
                    placeholder={L(
                      'Optional features or improvements you would like to see...',
                      'ನೀವು ಬಯಸುವ ಐಚ್ಛಿಕ ವೈಶಿಷ್ಟ್ಯಗಳು ಅಥವಾ ಸುಧಾರಣೆಗಳು...',
                      'वे वैकल्पिक सुविधाएँ या सुधार जो आप देखना चाहते हैं...'
                    )}
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    {L(
                      'Public Display Alias (optional — never enter email or phone)',
                      'ಸಾರ್ವಜನಿಕ ಪ್ರದರ್ಶನ ಹೆಸರು (ಐಚ್ಛಿಕ — ಇಮೇಲ್ ಅಥವಾ ಫೋನ್ ನಮೂದಿಸಬೇಡಿ)',
                      'सार्वजनिक प्रदर्शन नाम (वैकल्पिक — ईमेल या फ़ोन न डालें)'
                    )}
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={authorLabel}
                    onChange={(e) => setAuthorLabel(e.target.value)}
                    placeholder={L('Defaults to FinShield User', 'ಡೀಫಾಲ್ಟ್: FinShield User', 'डिफ़ॉल्ट: FinShield User')}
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
                  {reviewSubmitting
                    ? L('Saving Review...', 'ವಿಮರ್ಶೆ ಉಳಿಸಲಾಗುತ್ತಿದೆ...', 'समीक्षा सहेजी जा रही है...')
                    : L('Submit Review', 'ವಿಮರ್ಶೆ ಸಲ್ಲಿಸಿ', 'समीक्षा सबमिट करें')}
                </ThreeDButton>
              </form>
            </HolographicPanel>
          </div>

          <div className="lg:col-span-7 min-w-0">
            <HolographicPanel
              title={L('Submitted User Reviews', 'ಸಲ್ಲಿಸಿದ ಬಳಕೆದಾರ ವಿಮರ್ಶೆಗಳು', 'दर्ज उपयोगकर्ता समीक्षाएँ')}
              subtitle={
                reviewSummary.totalCount > 0
                  ? L(
                      `${reviewSummary.totalCount} verified submission(s) · Average ${reviewSummary.averageRating ?? '-'} / 5`,
                      `${reviewSummary.totalCount} ಪರಿಶೀಲಿಸಿದ ವಿಮರ್ಶೆಗಳು · ಸರಾಸರಿ ${reviewSummary.averageRating ?? '-'} / 5`,
                      `${reviewSummary.totalCount} सत्यापित समीक्षाएँ · औसत ${reviewSummary.averageRating ?? '-'} / 5`
                    )
                  : L(
                      'Real user reviews stored in the FinShield backend',
                      'FinShield ಬ್ಯಾಕೆಂಡ್‌ನಲ್ಲಿ ಉಳಿಸಿದ ನೈಜ ಬಳಕೆದಾರ ವಿಮರ್ಶೆಗಳು',
                      'FinShield बैकएंड में सहेजी गई वास्तविक उपयोगकर्ता समीक्षाएँ'
                    )
              }
              icon={<Star className="h-5 w-5 text-amber-400" />}
              glow="cyan"
            >
              {reviewsLoading ? (
                <div className="py-10 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
                  <span>{L('Loading reviews...', 'ವಿಮರ್ಶೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...', 'समीक्षाएँ लोड हो रही हैं...')}</span>
                </div>
              ) : reviews.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  {L(
                    'No reviews have been submitted yet. Submit the first genuine review using the form.',
                    'ಇನ್ನೂ ಯಾವುದೇ ವಿಮರ್ಶೆಗಳನ್ನು ಸಲ್ಲಿಸಲಾಗಿಲ್ಲ. ಫಾರ್ಮ್ ಬಳಸಿ ಮೊದಲ ವಿಮರ್ಶೆಯನ್ನು ಸಲ್ಲಿಸಿ.',
                    'अभी तक कोई समीक्षा दर्ज नहीं की गई है। फ़ॉर्म का उपयोग करके पहली समीक्षा दर्ज करें।'
                  )}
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
                          {formatDateTime(rev.createdAt, dateLocale)}
                        </span>
                      </div>

                      <p className="text-sm text-slate-200 leading-relaxed [overflow-wrap:anywhere]">{rev.reviewText}</p>

                      {rev.suggestions && (
                        <div className="rounded-lg border border-slate-800 bg-[#050a17] px-3 py-2 text-xs text-slate-300 [overflow-wrap:anywhere]">
                          <span className="font-semibold text-cyan-300">
                            {L('Suggestion: ', 'ಸಲಹೆ: ', 'सुझाव: ')}
                          </span>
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
      {activeSection === 'support' && !authSession?.isAuthenticated && (
        <HolographicPanel
          title={L('C. Request Help', 'C. ಸಹಾಯ ಕೋರಿ', 'C. सहायता का अनुरोध करें')}
          subtitle={L(
            'Sign in required to create private support requests and view My Submitted Requests.',
            'ಖಾಸಗಿ ಬೆಂಬಲ ವಿನಂತಿಗಳನ್ನು ರಚಿಸಲು ಮತ್ತು ನನ್ನ ಸಲ್ಲಿಸಿದ ವಿನಂತಿಗಳನ್ನು ವೀಕ್ಷಿಸಲು ಸೈನ್ ಇನ್ ಅಗತ್ಯವಿದೆ.',
            'निजी सहायता अनुरोध बनाने और मेरे दर्ज अनुरोध देखने के लिए साइन इन आवश्यक है।'
          )}
          icon={<Lock className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
        >
          <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 text-sm text-slate-300">
              <p className="font-semibold text-white">
                {L(
                  'Sign in to submit help requests and track responses.',
                  'ಸಹಾಯ ವಿನಂತಿಗಳನ್ನು ಸಲ್ಲಿಸಲು ಮತ್ತು ಪ್ರತಿಕ್ರಿಯೆಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.',
                  'सहायता अनुरोध सबमिट करने और उत्तर ट्रैक करने के लिए साइन इन करें।'
                )}
              </p>
              <p className="text-xs text-slate-400">
                {L(
                  'After signing in, you will be returned straight back to the Help Center.',
                  'ಸೈನ್ ಇನ್ ಮಾಡಿದ ನಂತರ, ನೀವು ನೇರವಾಗಿ ಸಹಾಯ ಕೇಂದ್ರಕ್ಕೆ ಹಿಂತಿರುಗುತ್ತೀರಿ.',
                  'साइन इन करने के बाद, आप सीधे सहायता केंद्र पर लौट आएंगे।'
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              {onRequireAuth && (
                <ThreeDButton
                  type="button"
                  variant="primary"
                  size="md"
                  icon={<LogIn className="h-4 w-4" />}
                  onClick={() =>
                    onRequireAuth(L('Help Center Support Requests', 'ಸಹಾಯ ಕೇಂದ್ರ ಬೆಂಬಲ ವಿನಂತಿಗಳು', 'सहायता केंद्र अनुरोध'))
                  }
                >
                  {L('Sign In to Request Help', 'ಸಹಾಯ ಕೋರಲು ಸೈನ್ ಇನ್ ಮಾಡಿ', 'सहायता का अनुरोध करने के लिए साइन इन करें')}
                </ThreeDButton>
              )}
              <ThreeDButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setActiveSection('reviews')}
              >
                {L('View Public Reviews', 'ಸಾರ್ವಜನಿಕ ವಿಮರ್ಶೆಗಳನ್ನು ವೀಕ್ಷಿಸಿ', 'सार्वजनिक समीक्षाएँ देखें')}
              </ThreeDButton>
            </div>
          </div>
        </HolographicPanel>
      )}

      {activeSection === 'support' && authSession?.isAuthenticated && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 min-w-0">
            <HolographicPanel
              title={L('C. Request Help', 'C. ಸಹಾಯ ಕೋರಿ', 'C. सहायता का अनुरोध करें')}
              subtitle={L(
                'Create a private support ticket with a unique ticket ID tracked in your session/account.',
                'ನಿಮ್ಮ ಸೆಷನ್/ಖಾತೆಯಲ್ಲಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಲಾದ ಅನನ್ಯ ಟಿಕೆಟ್ ID ಯೊಂದಿಗೆ ಖಾಸಗಿ ಬೆಂಬಲ ಟಿಕೆಟ್ ರಚಿಸಿ.',
                'अपने सत्र/खाते में ट्रैक की जाने वाली अद्वितीय टिकट ID के साथ एक निजी सहायता टिकट बनाएँ।'
              )}
              icon={<Headphones className="h-5 w-5 text-cyan-400" />}
              glow="cyan"
            >
              <form onSubmit={handleSupportSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    {L('Help Request Category *', 'ಸಹಾಯ ವಿನಂತಿ ವರ್ಗ *', 'सहायता अनुरोध श्रेणी *')}
                  </label>
                  <select
                    value={supportCategory}
                    onChange={(e) => setSupportCategory(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white focus:border-cyan-500 focus:outline-none"
                  >
                    {SUPPORT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {translateSupportCategory(cat)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    {L('Subject *', 'ವಿಷಯ *', 'विषय *')}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={160}
                    value={supportSubject}
                    onChange={(e) => setSupportSubject(e.target.value)}
                    placeholder={L(
                      'What do you need assistance with?',
                      'ನಿಮಗೆ ಯಾವ ವಿಷಯದಲ್ಲಿ ಸಹಾಯ ಬೇಕು?',
                      'आपको किस विषय में सहायता चाहिए?'
                    )}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    {L('Description *', 'ವಿವರಣೆ *', 'विवरण *')}
                  </label>
                  <textarea
                    rows={4}
                    required
                    minLength={15}
                    maxLength={3000}
                    value={supportDescription}
                    onChange={(e) => setSupportDescription(e.target.value)}
                    placeholder={L(
                      'Explain your question or issue clearly. Never include OTPs, UPI PINs, or passwords.',
                      'ನಿಮ್ಮ ಪ್ರಶ್ನೆ ಅಥವಾ ಸಮಸ್ಯೆಯನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ವಿವರಿಸಿ. OTP, UPI PIN ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಎಂದಿಗೂ ಸೇರಿಸಬೇಡಿ.',
                      'अपना प्रश्न या समस्या स्पष्ट रूप से लिखें। कभी भी OTP, UPI PIN या पासवर्ड न डालें।'
                    )}
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    {L(
                      'Contact Email (optional — kept private to your ticket)',
                      'ಸಂಪರ್ಕ ಇಮೇಲ್ (ಐಚ್ಛಿಕ — ನಿಮ್ಮ ಟಿಕೆಟ್‌ಗೆ ಖಾಸಗಿಯಾಗಿ ಇರಿಸಲಾಗುತ್ತದೆ)',
                      'संपर्क ईमेल (वैकल्पिक — आपके टिकट तक निजी रखा जाता है)'
                    )}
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
                      <span>
                        {L(
                          'Support Request Saved Successfully',
                          'ಬೆಂಬಲ ವಿನಂತಿ ಯಶಸ್ವಿಯಾಗಿ ಉಳಿಸಲಾಗಿದೆ',
                          'सहायता अनुरोध सफलतापूर्वक सहेजा गया'
                        )}
                      </span>
                    </div>
                    <div className="text-xs text-emerald-200/90 font-mono">
                      {L('Ticket ID:', 'ಟಿಕೆಟ್ ID:', 'टिकट ID:')}{' '}
                      <strong>{supportSuccess.ticketId}</strong> · {t('common.status')}:{' '}
                      <strong>{localizeCaseStatus(supportSuccess.status)}</strong>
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
                    {supportSubmitting
                      ? L('Submitting Request...', 'ವಿನಂತಿ ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...', 'अनुरोध भेजा जा रहा है...')
                      : t('helpCenter.supportSubmit')}
                  </ThreeDButton>
                </div>
              </form>
            </HolographicPanel>
          </div>

          <div className="lg:col-span-5 min-w-0">
            <HolographicPanel
              title={L('My Previous Support Requests', 'ನನ್ನ ಹಿಂದಿನ ಬೆಂಬಲ ವಿನಂತಿಗಳು', 'मेरे पिछले सहायता अनुरोध')}
              subtitle={L(
                'Private tickets visible only to your authenticated account',
                'ನಿಮ್ಮ ದೃಢೀಕೃತ ಖಾತೆಗೆ ಮಾತ್ರ ಗೋಚರಿಸುವ ಖಾಸಗಿ ಟಿಕೆಟ್‌ಗಳು',
                'केवल आपके सत्यापित खाते को दिखाई देने वाले निजी टिकट'
              )}
              icon={<Clock className="h-5 w-5 text-cyan-400" />}
              glow="purple"
              headerAction={
                <ThreeDButton
                  variant="secondary"
                  size="sm"
                  icon={<RefreshCw className={`h-3.5 w-3.5 ${supportLoading ? 'animate-spin' : ''}`} />}
                  onClick={() => void loadSupportRequests()}
                  disabled={supportLoading}
                >
                  {L('Refresh', 'ರಿಫ್ರೆಶ್', 'रीफ़्रेश')}
                </ThreeDButton>
              }
            >
              {supportLoading ? (
                <div className="py-10 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
                  <span>{L('Loading your support requests...', 'ನಿಮ್ಮ ಬೆಂಬಲ ವಿನಂತಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...', 'आपके सहायता अनुरोध लोड हो रहे हैं...')}</span>
                </div>
              ) : supportRequests.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  {L(
                    'No support requests submitted under this session/account yet.',
                    'ಈ ಸೆಷನ್/ಖಾತೆಯಡಿಯಲ್ಲಿ ಇನ್ನೂ ಯಾವುದೇ ಬೆಂಬಲ ವಿನಂತಿಗಳನ್ನು ಸಲ್ಲಿಸಲಾಗಿಲ್ಲ.',
                    'इस सत्र/खाते के अंतर्गत अभी तक कोई सहायता अनुरोध नहीं भेजा गया है।'
                  )}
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
                          {localizeCaseStatus(reqItem.status)}
                        </span>
                      </div>
                      <div className="font-bold text-sm text-white [overflow-wrap:anywhere]">{reqItem.subject}</div>
                      <div className="text-xs text-slate-400 font-medium">
                        {translateSupportCategory(reqItem.category)}
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-3 [overflow-wrap:anywhere]">
                        {reqItem.description}
                      </p>
                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
                        <span>{formatDateTime(reqItem.createdAt, dateLocale)}</span>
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
