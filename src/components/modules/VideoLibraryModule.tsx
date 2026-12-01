import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  Film,
  Filter,
  Globe,
  HelpCircle,
  Lock,
  LogIn,
  LogOut,
  Play,
  PlaySquare,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  VideoOff,
} from 'lucide-react';
import {
  SCAM_AWARENESS_VIDEOS,
  VIDEO_CATEGORIES,
  VIDEO_LANGUAGES,
} from '../../data/scamVideos';
import {
  checkVideoAvailability,
  ensureHelpCenterSession,
  fetchVideoLibraryProgress,
  loginHelpCenterAccount,
  logoutHelpCenterAccount,
  markVideoWatched,
  registerHelpCenterAccount,
  searchVideoLibrary,
  submitVideoQuiz,
} from '../../services/api';
import {
  ExternalCyberVideoResult,
  HelpCenterSessionInfo,
  ScamAwarenessVideo,
  VideoAvailabilityStatus,
  VideoLanguage,
  VideoLibraryProgressSummary,
  VideoScamCategory,
  VideoUserProgressRecord,
} from '../../types';
import { DepthCard } from '../3d/DepthCard';
import { HolographicPanel } from '../3d/HolographicPanel';
import { ThreeDButton } from '../3d/ThreeDButton';
import { useToast } from '../common/Toast';
import { useLanguage } from '../../i18n/LanguageContext';

type WatchFilter = 'all' | 'watched' | 'unwatched';

function getCategoryAccent(category: VideoScamCategory): {
  badge: string;
  dot: string;
} {
  switch (category) {
    case 'UPI and payment fraud awareness':
      return {
        badge: 'border-cyan-500/40 bg-cyan-950/60 text-cyan-200',
        dot: 'bg-cyan-400',
      };
    case 'WhatsApp scams and OTP fraud':
      return {
        badge: 'border-teal-500/40 bg-teal-950/60 text-teal-200',
        dot: 'bg-teal-400',
      };
    case 'Phishing links and fake websites':
      return {
        badge: 'border-amber-500/40 bg-amber-950/60 text-amber-200',
        dot: 'bg-amber-400',
      };
    case 'Fake job and internship scams':
      return {
        badge: 'border-orange-500/40 bg-orange-950/60 text-orange-200',
        dot: 'bg-orange-400',
      };
    case 'Digital arrest and fake police scams':
      return {
        badge: 'border-rose-500/40 bg-rose-950/60 text-rose-200',
        dot: 'bg-rose-400',
      };
    case 'Online investment and trading scams':
      return {
        badge: 'border-indigo-500/40 bg-indigo-950/60 text-indigo-200',
        dot: 'bg-indigo-400',
      };
    case 'Fake loan apps and banking fraud':
      return {
        badge: 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200',
        dot: 'bg-emerald-400',
      };
    case 'QR code and payment screenshot scams':
      return {
        badge: 'border-sky-500/40 bg-sky-950/60 text-sky-200',
        dot: 'bg-sky-400',
      };
    case 'Lottery and prize scams':
      return {
        badge: 'border-yellow-500/40 bg-yellow-950/60 text-yellow-200',
        dot: 'bg-yellow-400',
      };
    case 'Social media impersonation and account hacking':
      return {
        badge: 'border-fuchsia-500/40 bg-fuchsia-950/60 text-fuchsia-200',
        dot: 'bg-fuchsia-400',
      };
  }
}

export const VideoLibraryModule: React.FC = () => {
  const { addToast } = useToast();
  const { language, t } = useLanguage();
  const L = useCallback(
    (enText: string, knText: string, hiText: string) =>
      language === 'kn' ? knText : language === 'hi' ? hiText : enText,
    [language]
  );

  const localizeVideoCat = (category: VideoScamCategory): string => {
    if (language === 'en') return category;
    const map: Record<VideoScamCategory, { kn: string; hi: string }> = {
      'UPI and payment fraud awareness': {
        kn: 'UPI ಮತ್ತು ಪಾವತಿ ವಂಚನೆ ಜಾಗೃತಿ',
        hi: 'UPI और भुगतान धोखाधड़ी जागरूकता',
      },
      'WhatsApp scams and OTP fraud': {
        kn: 'WhatsApp ವಂಚನೆ ಮತ್ತು OTP ಮೋಸ',
        hi: 'WhatsApp घोटाले और OTP धोखाधड़ी',
      },
      'Phishing links and fake websites': {
        kn: 'ಫಿಶಿಂಗ್ ಲಿಂಕ್‌ಗಳು ಮತ್ತು ನಕಲಿ ವೆಬ್‌ಸೈಟ್‌ಗಳು',
        hi: 'फ़िशिंग लिंक और नकली वेबसाइट',
      },
      'Fake job and internship scams': {
        kn: 'ನಕಲಿ ಉದ್ಯೋಗ ಮತ್ತು ಇಂಟರ್ನ್‌ಶಿಪ್ ವಂಚನೆಗಳು',
        hi: 'नकली नौकरी और इंटर्नशिप घोटाले',
      },
      'Digital arrest and fake police scams': {
        kn: 'ಡಿಜಿಟಲ್ ಅರೆಸ್ಟ್ ಮತ್ತು ನಕಲಿ ಪೊಲೀಸ್ ವಂಚನೆಗಳು',
        hi: 'डिजिटल अरेस्ट और नकली पुलिस घोटाले',
      },
      'Online investment and trading scams': {
        kn: 'ಆನ್‌ಲೈನ್ ಹೂಡಿಕೆ ಮತ್ತು ಟ್ರೇಡಿಂಗ್ ವಂಚನೆಗಳು',
        hi: 'ऑनलाइन निवेश और ट्रेडिंग घोटाले',
      },
      'Fake loan apps and banking fraud': {
        kn: 'ನಕಲಿ ಸಾಲದ ಆ್ಯಪ್‌ಗಳು ಮತ್ತು ಬ್ಯಾಂಕಿಂಗ್ ವಂಚನೆ',
        hi: 'नकली लोन ऐप और बैंकिंग धोखाधड़ी',
      },
      'QR code and payment screenshot scams': {
        kn: 'QR ಕೋಡ್ ಮತ್ತು ಪಾವತಿ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ವಂಚನೆಗಳು',
        hi: 'QR कोड और भुगतान स्क्रीनशॉट घोटाले',
      },
      'Lottery and prize scams': {
        kn: 'ಲಾಟರಿ ಮತ್ತು ಬಹುಮಾನ ವಂಚನೆಗಳು',
        hi: 'लॉटरी और इनाम घोटाले',
      },
      'Social media impersonation and account hacking': {
        kn: 'ಸಾಮಾಜಿಕ ಮಾಧ್ಯಮ ನಕಲು ಮತ್ತು ಖಾತೆ ಹ್ಯಾಕಿಂಗ್',
        hi: 'सोशल मीडिया नकल और खाता हैकिंग',
      },
    };
    return map[category]?.[language] || category;
  };

  const localizeVideoLang = (vidLang: VideoLanguage): string => {
    if (language === 'en') return vidLang;
    const map: Record<string, { kn: string; hi: string }> = {
      English: { kn: 'ಇಂಗ್ಲಿಷ್ (English)', hi: 'अंग्रेज़ी (English)' },
      Hindi: { kn: 'ಹಿಂದಿ (Hindi)', hi: 'हिन्दी (Hindi)' },
      Bilingual: { kn: 'ದ್ವಿಭಾಷಾ (Bilingual)', hi: 'द्विभाषी (Bilingual)' },
      Gujarati: { kn: 'ಗುಜರಾತಿ (Gujarati)', hi: 'गुजराती (Gujarati)' },
    };
    return map[vidLang]?.[language] || vidLang;
  };

  // Session & Account Auth State (shared with Help Center / FinShield SQLite users)
  const [session, setSession] = useState<HelpCenterSessionInfo | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [showAuthPanel, setShowAuthPanel] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Per-User Progress State
  const [progressRecords, setProgressRecords] = useState<VideoUserProgressRecord[]>([]);
  const [summary, setSummary] = useState<VideoLibraryProgressSummary>({
    totalVideos: SCAM_AWARENESS_VIDEOS.length,
    watchedCount: 0,
    quizzesCompleted: 0,
    quizzesPassed: 0,
    averageQuizPercent: null,
  });
  const [progressLoading, setProgressLoading] = useState(true);

  // Gallery Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | VideoScamCategory>('All');
  const [selectedLanguage, setSelectedLanguage] = useState<'All' | VideoLanguage>('All');
  const [watchFilter, setWatchFilter] = useState<WatchFilter>('all');
  const [brokenThumbIds, setBrokenThumbIds] = useState<Record<string, boolean>>({});
  const [serverFilteredIds, setServerFilteredIds] = useState<Set<string> | null>(null);
  const [externalResults, setExternalResults] = useState<ExternalCyberVideoResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  // Detail View State
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
  const [watchUpdating, setWatchUpdating] = useState(false);
  const [availabilityStatus, setAvailabilityStatus] =
    useState<VideoAvailabilityStatus | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [forceFallbackPlayer, setForceFallbackPlayer] = useState(false);

  // Quiz State for Currently Selected Video
  const [quizSelections, setQuizSelections] = useState<Record<number, number>>({});
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizRevealed, setQuizRevealed] = useState(false);
  const [latestQuizScore, setLatestQuizScore] = useState<{
    score: number;
    total: number;
    passed: boolean;
  } | null>(null);

  const progressMap = useMemo(() => {
    const map = new Map<string, VideoUserProgressRecord>();
    for (const rec of progressRecords) {
      map.set(rec.videoId, rec);
    }
    return map;
  }, [progressRecords]);

  const selectedVideo: ScamAwarenessVideo | null = useMemo(() => {
    if (!selectedVideoId) return null;
    return SCAM_AWARENESS_VIDEOS.find((v) => v.id === selectedVideoId) || null;
  }, [selectedVideoId]);

  const loadProgress = useCallback(async () => {
    setProgressLoading(true);
    try {
      const data = await fetchVideoLibraryProgress();
      setProgressRecords(data.records);
      if (data.summary) {
        setSummary(data.summary);
      }
    } catch (err: any) {
      console.error('Failed to load video library progress:', err);
    } finally {
      setProgressLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      setSessionLoading(true);
      try {
        const s = await ensureHelpCenterSession();
        if (!mounted) return;
        setSession(s);
        await loadProgress();
      } catch (err: any) {
        if (mounted) {
          addToast({
            type: 'warning',
            title: L(
              'Session Initialization Issue',
              'ಸೆಷನ್ ಪ್ರಾರಂಭ ಸಮಸ್ಯೆ',
              'सत्र प्रारंभ करने में समस्या'
            ),
            message:
              err?.message ||
              L(
                'Unable to sync progress with backend.',
                'ಬ್ಯಾಕೆಂಡ್‌ನೊಂದಿಗೆ ಪ್ರಗತಿಯನ್ನು ಸಿಂಕ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
                'बैकएंड के साथ प्रगति सिंक करने में असमर्थ।'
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
  }, [addToast, loadProgress, L]);

  // Verify live video embed availability when opening a video detail page
  const verifySelectedVideo = useCallback(
    async (youtubeId: string, fresh = false) => {
      setAvailabilityLoading(true);
      try {
        const status = await checkVideoAvailability(youtubeId, fresh);
        setAvailabilityStatus(status);
        if (!status.available) {
          setForceFallbackPlayer(true);
        }
      } catch {
        setAvailabilityStatus({
          youtubeId,
          available: false,
          reason: L(
            'Could not verify video availability right now. Use the written safety guide or watch directly on YouTube.',
            'ಈಗ ವೀಡಿಯೊ ಲಭ್ಯತೆಯನ್ನು ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಲಿಖಿತ ಸುರಕ್ಷತಾ ಮಾರ್ಗದರ್ಶಿ ಬಳಸಿ ಅಥವಾ YouTube ನಲ್ಲಿ ವೀಕ್ಷಿಸಿ.',
            'अभी वीडियो उपलब्धता सत्यापित नहीं हो सकी। लिखित सुरक्षा गाइड पढ़ें या सीधे YouTube पर देखें।'
          ),
        });
      } finally {
        setAvailabilityLoading(false);
      }
    },
    [L]
  );

  // Sync quiz UI state when switching videos or loading saved progress
  useEffect(() => {
    if (!selectedVideo) return;
    setForceFallbackPlayer(false);
    setAvailabilityStatus(null);
    setQuizError(null);
    void verifySelectedVideo(selectedVideo.youtubeId);

    const existing = progressMap.get(selectedVideo.id);
    if (
      existing?.quizAnswers &&
      existing.quizAnswers.length === selectedVideo.quiz.length
    ) {
      const restored: Record<number, number> = {};
      existing.quizAnswers.forEach((ans, idx) => {
        restored[idx] = ans;
      });
      setQuizSelections(restored);
      setQuizRevealed(true);
      const total = existing.quizTotal || selectedVideo.quiz.length;
      const score = existing.quizScore ?? 0;
      setLatestQuizScore({
        score,
        total,
        passed: (score / total) * 100 >= 66,
      });
    } else {
      setQuizSelections({});
      setQuizRevealed(false);
      setLatestQuizScore(null);
    }
  }, [selectedVideo?.id, verifySelectedVideo]); // intentionally reset only on video change

  const handleToggleWatched = useCallback(
    async (videoId: string, watched: boolean, silent = false) => {
      setWatchUpdating(true);
      try {
        const res = await markVideoWatched(videoId, watched);
        setProgressRecords(res.records);
        setSummary(res.summary);
        if (!silent) {
          addToast({
            type: watched ? 'success' : 'info',
            title: watched
              ? L('Marked as Watched', 'ವೀಕ್ಷಿಸಿದಂತೆ ಗುರುತಿಸಲಾಗಿದೆ', 'देखे गए के रूप में चिह्नित')
              : L('Marked as Unwatched', 'ವೀಕ್ಷಿಸದಂತೆ ಗುರುತಿಸಲಾಗಿದೆ', 'अनदेखे के रूप में चिह्नित'),
            message: watched
              ? L(
                  'Video watch progress saved to your account.',
                  'ವೀಡಿಯೊ ವೀಕ್ಷಣಾ ಪ್ರಗತಿಯನ್ನು ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.',
                  'वीडियो देखने की प्रगति आपके खाते में सहेजी गई।'
                )
              : L(
                  'Watch progress updated.',
                  'ವೀಕ್ಷಣಾ ಪ್ರಗತಿಯನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ.',
                  'देखने की प्रगति अपडेट की गई।'
                ),
          });
        }
      } catch (err: any) {
        if (!silent) {
          addToast({
            type: 'warning',
            title: L(
              'Could Not Save Progress',
              'ಪ್ರಗತಿಯನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ',
              'प्रगति सहेजी नहीं जा सकी'
            ),
            message:
              err?.message ||
              L(
                'Unable to update video watch status.',
                'ವೀಡಿಯೊ ವೀಕ್ಷಣಾ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
                'वीडियो देखने की स्थिति अपडेट करने में असमर्थ।'
              ),
          });
        }
      } finally {
        setWatchUpdating(false);
      }
    },
    [addToast, L]
  );

  // Listen to YouTube IFrame Player postMessage events so ending playback auto-marks watched
  useEffect(() => {
    if (!selectedVideo) return;
    const handleMessage = (event: MessageEvent) => {
      if (
        typeof event.origin !== 'string' ||
        (!event.origin.includes('youtube.com') &&
          !event.origin.includes('youtube-nocookie.com'))
      ) {
        return;
      }
      if (typeof event.data !== 'string') return;
      try {
        const payload = JSON.parse(event.data);
        if (
          payload?.event === 'onStateChange' &&
          payload?.info === 0
        ) {
          const alreadyWatched = progressMap.get(selectedVideo.id)?.watched;
          if (!alreadyWatched) {
            void handleToggleWatched(selectedVideo.id, true, false);
          }
        }
        if (payload?.event === 'onError') {
          setForceFallbackPlayer(true);
          setAvailabilityStatus({
            youtubeId: selectedVideo.youtubeId,
            available: false,
            reason: L(
              'The embedded video player reported a playback error or restriction. Review the full written guide or open directly on YouTube.',
              'ಎಂಬೆಡೆಡ್ ವೀಡಿಯೊ ಪ್ಲೇಯರ್ ದೋಷವನ್ನು ವರದಿ ಮಾಡಿದೆ. ಸಂಪೂರ್ಣ ಲಿಖಿತ ಮಾರ್ಗದರ್ಶಿಯನ್ನು ಓದಿ ಅಥವಾ ನೇರವಾಗಿ YouTube ನಲ್ಲಿ ತೆರೆಯಿರಿ.',
              'एम्बेडेड वीडियो प्लेयर में प्लेबैक त्रुटि या प्रतिबंध आया है। पूरी लिखित गाइड पढ़ें या सीधे YouTube पर खोलें।'
            ),
          });
        }
      } catch {
        // Ignore unrelated postMessage frames
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [selectedVideo, progressMap, handleToggleWatched, L]);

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
      setAuthMode('login');
      setShowAuthPanel(false);
      await loadProgress();
      addToast({
        type: 'success',
        title:
          authMode === 'register'
            ? L('Account Created', 'ಖಾತೆ ರಚಿಸಲಾಗಿದೆ', 'खाता बनाया गया')
            : L('Signed In', 'ಸೈನ್ ಇನ್ ಆಗಿದೆ', 'साइन इन सफल'),
        message: L(
          `Video progress and quiz scores are now synced for ${nextSession.email}.`,
          `ವೀಡಿಯೊ ಪ್ರಗತಿ ಮತ್ತು ರಸಪ್ರಶ್ನೆ ಅಂಕಗಳನ್ನು ${nextSession.email} ಗಾಗಿ ಸಿಂಕ್ ಮಾಡಲಾಗಿದೆ.`,
          `${nextSession.email} के लिए वीडियो प्रगति और क्विज़ स्कोर अब सिंक हो गए हैं।`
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
    try {
      const guestSession = await logoutHelpCenterAccount();
      setSession(guestSession);
      setAuthMode('login');
      setQuizSelections({});
      setQuizRevealed(false);
      setLatestQuizScore(null);
      await loadProgress();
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

  const handleSubmitQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVideo) return;
    setQuizError(null);

    const answers: number[] = [];
    for (let i = 0; i < selectedVideo.quiz.length; i += 1) {
      const val = quizSelections[i];
      if (typeof val !== 'number') {
        setQuizError(
          L(
            `Please select an answer for Question ${i + 1} before submitting.`,
            `ಸಲ್ಲಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಪ್ರಶ್ನೆ ${i + 1} ಕ್ಕೆ ಉತ್ತರವನ್ನು ಆಯ್ಕೆಮಾಡಿ.`,
            `सबमिट करने से पहले कृपया प्रश्न ${i + 1} के लिए उत्तर चुनें।`
          )
        );
        return;
      }
      answers.push(val);
    }

    setQuizSubmitting(true);
    try {
      const result = await submitVideoQuiz(selectedVideo.id, answers);
      setProgressRecords(result.records);
      setSummary(result.summary);
      setQuizRevealed(true);
      setLatestQuizScore({
        score: result.score,
        total: result.total,
        passed: result.passed,
      });
      addToast({
        type: result.passed ? 'success' : 'info',
        title: result.passed
          ? L('Quiz Passed!', 'ರಸಪ್ರಶ್ನೆಯಲ್ಲಿ ಉತ್ತೀರ್ಣರಾಗಿದ್ದೀರಿ!', 'क्विज़ पास!')
          : L('Quiz Recorded', 'ರಸಪ್ರಶ್ನೆ ದಾಖಲಾಗಿದೆ', 'क्विज़ दर्ज किया गया'),
        message: L(
          `Scored ${result.score}/${result.total} on "${selectedVideo.title}".`,
          `"${selectedVideo.title}" ನಲ್ಲಿ ${result.score}/${result.total} ಅಂಕಗಳು.`,
          `"${selectedVideo.title}" में ${result.score}/${result.total} अंक प्राप्त हुए।`
        ),
      });
    } catch (err: any) {
      const msg =
        err?.message ||
        L(
          'Unable to submit quiz right now.',
          'ಈಗ ರಸಪ್ರಶ್ನೆಯನ್ನು ಸಲ್ಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
          'अभी क्विज़ सबमिट करने में असमर्थ।'
        );
      setQuizError(msg);
      addToast({
        type: 'warning',
        title: L(
          'Quiz Submission Failed',
          'ರಸಪ್ರಶ್ನೆ ಸಲ್ಲಿಕೆ ವಿಫಲವಾಗಿದೆ',
          'क्विज़ सबमिशन विफल'
        ),
        message: msg,
      });
    } finally {
      setQuizSubmitting(false);
    }
  };

  const handleRetakeQuiz = () => {
    setQuizSelections({});
    setQuizRevealed(false);
    setQuizError(null);
    setLatestQuizScore(null);
  };

  // Backend cybersecurity relevance search & optional filtered YouTube Data API search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed && selectedCategory === 'All' && selectedLanguage === 'All') {
      setServerFilteredIds(null);
      setExternalResults([]);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchVideoLibrary({
          q: trimmed,
          category: selectedCategory,
          language: selectedLanguage,
        });
        if (cancelled) return;
        setServerFilteredIds(new Set(res.videos.map((v) => v.id)));
        setExternalResults(res.externalResults || []);
      } catch {
        if (!cancelled) {
          setServerFilteredIds(null);
          setExternalResults([]);
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, selectedCategory, selectedLanguage]);

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SCAM_AWARENESS_VIDEOS.filter((video) => {
      if (serverFilteredIds !== null && !serverFilteredIds.has(video.id)) {
        return false;
      }
      if (selectedCategory !== 'All' && video.category !== selectedCategory) {
        return false;
      }
      if (selectedLanguage !== 'All' && video.language !== selectedLanguage) {
        return false;
      }
      const isWatched = Boolean(progressMap.get(video.id)?.watched);
      if (watchFilter === 'watched' && !isWatched) return false;
      if (watchFilter === 'unwatched' && isWatched) return false;

      if (!q) return true;
      return (
        video.title.toLowerCase().includes(q) ||
        video.category.toLowerCase().includes(q) ||
        localizeVideoCat(video.category).toLowerCase().includes(q) ||
        video.language.toLowerCase().includes(q) ||
        video.sourceChannel.toLowerCase().includes(q) ||
        video.sourceBadge.toLowerCase().includes(q) ||
        video.scamExplanation.toLowerCase().includes(q) ||
        video.warningSigns.some((w) => w.toLowerCase().includes(q)) ||
        video.preventionTips.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, selectedCategory, selectedLanguage, watchFilter, progressMap, serverFilteredIds, language]);

  const categoryStats = useMemo(() => {
    return VIDEO_CATEGORIES.map((category) => {
      const items = SCAM_AWARENESS_VIDEOS.filter((v) => v.category === category);
      const watched = items.filter((v) => progressMap.get(v.id)?.watched).length;
      return {
        category,
        total: items.length,
        watched,
      };
    });
  }, [progressMap]);

  const selectedVideoIndex = selectedVideo
    ? filteredVideos.findIndex((v) => v.id === selectedVideo.id)
    : -1;
  const prevVideo =
    selectedVideoIndex > 0 ? filteredVideos[selectedVideoIndex - 1] : null;
  const nextVideo =
    selectedVideoIndex >= 0 && selectedVideoIndex < filteredVideos.length - 1
      ? filteredVideos[selectedVideoIndex + 1]
      : null;

  const overallPercent =
    summary.totalVideos > 0
      ? Math.round((summary.watchedCount / summary.totalVideos) * 100)
      : 0;

  return (
    <div className="space-y-6 sm:space-y-8 min-w-0">
      {/* Header & Account Sync Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <PlaySquare className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              {L(
                'Scam & Fraud Awareness Video Library',
                'ವಂಚನೆ ಮತ್ತು ಮೋಸ ಜಾಗೃತಿ ವೀಡಿಯೊ ಗ್ರಂಥಾಲಯ',
                'घोटाला और धोखाधड़ी जागरूकता वीडियो लाइब्रेरी'
              )}
            </span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            {L(
              'Verified scam and fraud awareness videos from official CyberDost I4C (MHA) and NPCI UPI Chalega channels across 10 focused fraud categories, complete with warning signs and quizzes.',
              'ಅಧಿಕೃತ CyberDost I4C (MHA) ಮತ್ತು NPCI UPI Chalega ಚಾನೆಲ್‌ಗಳಿಂದ 10 ಪ್ರಮುಖ ವಂಚನೆ ವಿಭಾಗಗಳ ಪರಿಶೀಲಿತ ಜಾಗೃತಿ ವೀಡಿಯೊಗಳು, ಎಚ್ಚರಿಕೆ ಚಿಹ್ನೆಗಳು ಮತ್ತು ರಸಪ್ರಶ್ನೆಗಳೊಂದಿಗೆ.',
              'आधिकारिक CyberDost I4C (MHA) और NPCI UPI Chalega चैनलों से 10 प्रमुख धोखाधड़ी श्रेणियों के सत्यापित जागरूकता वीडियो, चेतावनी संकेतों और क्विज़ के साथ।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-950/40 px-3.5 py-2 text-xs sm:text-sm text-cyan-100 max-w-full min-w-0">
            {session?.isAuthenticated ? (
              <UserCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <Lock className="h-4 w-4 text-cyan-400 shrink-0" />
            )}
            <span className="font-medium break-all">
              {sessionLoading
                ? L(
                    'Loading user progress...',
                    'ಬಳಕೆದಾರರ ಪ್ರಗತಿ ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
                    'उपयोगकर्ता प्रगति लोड हो रही है...'
                  )
                : session?.isAuthenticated
                  ? L(
                      `Signed in: ${session.email}`,
                      `ಸೈನ್ ಇನ್: ${session.email}`,
                      `साइन इन: ${session.email}`
                    )
                  : L(
                      'Private Session · Progress Saved Locally',
                      'ಖಾಸಗಿ ಸೆಷನ್ · ಪ್ರಗತಿ ಸ್ಥಳೀಯವಾಗಿ ಉಳಿಸಲಾಗಿದೆ',
                      'निजी सत्र · प्रगति स्थानीय रूप से सहेजी गई'
                    )}
            </span>
          </div>

          {session?.isAuthenticated ? (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:border-rose-500/50 hover:text-white transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4 text-rose-400" />
              <span>{L('Sign Out', 'ಸೈನ್ ಔಟ್', 'साइन आउट')}</span>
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
              <span>
                {showAuthPanel
                  ? L('Close Sign In', 'ಸೈನ್ ಇನ್ ಮುಚ್ಚಿ', 'साइन इन बंद करें')
                  : L(
                      'Sign In / Sync Progress',
                      'ಸೈನ್ ಇನ್ / ಪ್ರಗತಿ ಸಿಂಕ್ ಮಾಡಿ',
                      'साइन इन / प्रगति सिंक करें'
                    )}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Inline User Auth Panel (syncs watched videos & quiz scores per user account) */}
      {showAuthPanel && !session?.isAuthenticated && (
        <HolographicPanel
          title={
            authMode === 'login'
              ? L(
                  'Sign In to Sync Learning Progress',
                  'ಕಲಿಕೆಯ ಪ್ರಗತಿಯನ್ನು ಸಿಂಕ್ ಮಾಡಲು ಸೈನ್ ಇನ್ ಮಾಡಿ',
                  'लर्निंग प्रगति सिंक करने के लिए साइन इन करें'
                )
              : L(
                  'Create Account to Save Watch History & Quiz Scores',
                  'ವೀಕ್ಷಣೆ ಇತಿಹಾಸ ಮತ್ತು ರಸಪ್ರಶ್ನೆ ಅಂಕಗಳನ್ನು ಉಳಿಸಲು ಖಾತೆ ರಚಿಸಿ',
                  'वॉच हिस्ट्री और क्विज़ स्कोर सहेजने के लिए खाता बनाएँ'
                )
          }
          subtitle={L(
            'Track watched awareness videos and quiz scores across devices under your own account.',
            'ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ವೀಕ್ಷಿಸಿದ ಜಾಗೃತಿ ವೀಡಿಯೊಗಳು ಮತ್ತು ರಸಪ್ರಶ್ನೆ ಅಂಕಗಳನ್ನು ಸಾಧನಗಳಾದ್ಯಂತ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.',
            'अपने खाते के अंतर्गत सभी उपकरणों में देखे गए जागरूकता वीडियो और क्विज़ स्कोर ट्रैक करें।'
          )}
          icon={<Lock className="h-5 w-5 text-purple-400" />}
          glow="purple"
        >
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border min-h-[38px] ${
                  authMode === 'login'
                    ? 'border-purple-500 bg-purple-950/60 text-white'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                {L('Sign In', 'ಸೈನ್ ಇನ್', 'साइन इन')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border min-h-[38px] ${
                  authMode === 'register'
                    ? 'border-purple-500 bg-purple-950/60 text-white'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                {L('Create Account', 'ಖಾತೆ ರಚಿಸಿ', 'खाता बनाएँ')}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {authMode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    {L(
                      'Display Name (optional)',
                      'ಪ್ರದರ್ಶನ ಹೆಸರು (ಐಚ್ಛಿಕ)',
                      'प्रदर्शन नाम (वैकल्पिक)'
                    )}
                  </label>
                  <input
                    type="text"
                    value={authDisplayName}
                    onChange={(e) => setAuthDisplayName(e.target.value)}
                    placeholder={L('e.g. Aarav K.', 'ಉದಾ. ಆರವ್ ಕೆ.', 'उदा. आरव के.')}
                    maxLength={60}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-purple-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {L('Email Address', 'ಇಮೇಲ್ ವಿಳಾಸ', 'ईमेल पता')}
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
                  {L(
                    'Password (min 8 chars)',
                    'ಪಾಸ್‌ವರ್ಡ್ (ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳು)',
                    'पासवर्ड (न्यूनतम 8 अक्षर)'
                  )}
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

            <div className="flex items-center justify-end">
              <ThreeDButton
                type="submit"
                variant="ai"
                size="sm"
                disabled={authSubmitting}
                icon={
                  authSubmitting ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )
                }
              >
                {authMode === 'register'
                  ? L(
                      'Create Account & Sync',
                      'ಖಾತೆ ರಚಿಸಿ ಮತ್ತು ಸಿಂಕ್ ಮಾಡಿ',
                      'खाता बनाएँ और सिंक करें'
                    )
                  : L('Sign In to Account', 'ಖಾತೆಗೆ ಸೈನ್ ಇನ್ ಮಾಡಿ', 'खाते में साइन इन करें')}
              </ThreeDButton>
            </div>
          </form>
        </HolographicPanel>
      )}

      {/* Progress Tracking Overview Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <DepthCard glow="cyan">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                {L('Videos Watched', 'ವೀಕ್ಷಿಸಿದ ವೀಡಿಯೊಗಳು', 'देखे गए वीडियो')}
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {progressLoading ? '...' : `${summary.watchedCount} / ${summary.totalVideos}`}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-400 shrink-0">
              <Eye className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${overallPercent}%` }}
              />
            </div>
            <div className="mt-1.5 text-[11px] font-mono text-slate-400">
              {L(
                `${overallPercent}% library completion`,
                `${overallPercent}% ಗ್ರಂಥಾಲಯ ಪೂರ್ಣಗೊಂಡಿದೆ`,
                `${overallPercent}% लाइब्रेरी पूर्ण`
              )}
            </div>
          </div>
        </DepthCard>

        <DepthCard glow="emerald">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                {L('Quizzes Passed', 'ಉತ್ತೀರ್ಣರಾದ ರಸಪ್ರಶ್ನೆಗಳು', 'उत्तीर्ण क्विज़')}
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {progressLoading
                  ? '...'
                  : `${summary.quizzesPassed} / ${summary.totalVideos}`}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-emerald-400 shrink-0">
              <Award className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {L(
              `${summary.quizzesCompleted} quiz${summary.quizzesCompleted === 1 ? '' : 'zes'} completed`,
              `${summary.quizzesCompleted} ರಸಪ್ರಶ್ನೆಗಳು ಪೂರ್ಣಗೊಂಡಿವೆ`,
              `${summary.quizzesCompleted} क्विज़ पूर्ण`
            )}
          </div>
        </DepthCard>

        <DepthCard glow="purple">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                {L('Average Quiz Score', 'ಸರಾಸರಿ ರಸಪ್ರಶ್ನೆ ಅಂಕ', 'औसत क्विज़ स्कोर')}
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {progressLoading
                  ? '...'
                  : summary.averageQuizPercent !== null
                    ? `${summary.averageQuizPercent}%`
                    : '—'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 shrink-0">
              <Sparkles className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {L(
              'Based on best quiz attempts saved',
              'ಉಳಿಸಿದ ಅತ್ಯುತ್ತಮ ರಸಪ್ರಶ್ನೆ ಪ್ರಯತ್ನಗಳ ಆಧಾರದ ಮೇಲೆ',
              'सहेजे गए सर्वश्रेष्ठ क्विज़ प्रयासों के आधार पर'
            )}
          </div>
        </DepthCard>
      </div>

      {/* VIDEO DETAIL VIEW */}
      {selectedVideo ? (
        <div className="space-y-6">
          {/* Detail Top Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedVideoId(null)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-[#0c1427] px-4 py-2 text-xs sm:text-sm font-bold text-slate-200 hover:border-cyan-500/50 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 text-cyan-400" />
              <span>
                {L(
                  'Back to Video Library',
                  'ವೀಡಿಯೊ ಗ್ರಂಥಾಲಯಕ್ಕೆ ಹಿಂತಿರುಗಿ',
                  'वीडियो लाइब्रेरी पर वापस जाएँ'
                )}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {prevVideo && (
                <button
                  type="button"
                  onClick={() => setSelectedVideoId(prevVideo.id)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-700 hover:text-white transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{L('Previous', 'ಹಿಂದಿನದು', 'पिछला')}</span>
                </button>
              )}
              {nextVideo && (
                <button
                  type="button"
                  onClick={() => setSelectedVideoId(nextVideo.id)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-700 hover:text-white transition-colors cursor-pointer"
                >
                  <span>{L('Next Video', 'ಮುಂದಿನ ವೀಡಿಯೊ', 'अगला वीडियो')}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Video Player + Safety Summary Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Video Player & Scam Explanation */}
            <div className="lg:col-span-7 space-y-6 min-w-0">
              <HolographicPanel
                title={selectedVideo.title}
                subtitle={`${selectedVideo.sourceChannel} · ${localizeVideoCat(selectedVideo.category)} · ${localizeVideoLang(selectedVideo.language)}`}
                icon={<Film className="h-5 w-5 text-cyan-400" />}
                glow="cyan"
              >
                <div className="space-y-4">
                  {/* Metadata Badges */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-mono font-semibold ${
                        getCategoryAccent(selectedVideo.category).badge
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          getCategoryAccent(selectedVideo.category).dot
                        }`}
                      />
                      {localizeVideoCat(selectedVideo.category)}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1 text-xs font-mono text-slate-200">
                      <Globe className="h-3.5 w-3.5 text-cyan-400" />
                      {localizeVideoLang(selectedVideo.language)}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1 text-xs font-mono text-slate-200">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      {selectedVideo.duration}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-950/50 px-2.5 py-1 text-xs font-mono font-semibold text-emerald-200">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                      {selectedVideo.sourceBadge}
                    </span>
                  </div>

                  {/* Responsive 16:9 Embedded Player or Graceful Fallback */}
                  {forceFallbackPlayer || availabilityStatus?.available === false ? (
                    <div
                      role="region"
                      aria-label={L(
                        'Unavailable video fallback guide',
                        'ಲಭ್ಯವಿಲ್ಲದ ವೀಡಿಯೊ ಪರ್ಯಾಯ ಮಾರ್ಗದರ್ಶಿ',
                        'अनुपलब्ध वीडियो बैकअप गाइड'
                      )}
                      className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex items-start gap-3">
                        <div className="p-2.5 rounded-xl bg-amber-950/70 border border-amber-500/40 text-amber-300 shrink-0">
                          <VideoOff className="h-6 w-6" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <h3 className="text-base sm:text-lg font-bold text-amber-200">
                            {L(
                              'Embedded Video Unavailable Right Now',
                              'ಎಂಬೆಡ್ ಮಾಡಿದ ವೀಡಿಯೊ ಈಗ ಲಭ್ಯವಿಲ್ಲ',
                              'एम्बेडेड वीडियो अभी उपलब्ध नहीं है'
                            )}
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                            {availabilityStatus?.reason ||
                              L(
                                'The video embed could not load inside this network or browser context. You can still read the full scam breakdown, warning signs, prevention checklist, and complete the quiz below.',
                                'ಈ ನೆಟ್‌ವರ್ಕ್ ಅಥವಾ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ವೀಡಿಯೊ ಎಂಬೆಡ್ ಲೋಡ್ ಆಗಲಿಲ್ಲ. ನೀವು ಸಂಪೂರ್ಣ ವಂಚನೆ ವಿವರಣೆ, ಎಚ್ಚರಿಕೆ ಚಿಹ್ನೆಗಳು, ತಡೆಗಟ್ಟುವ ಸಲಹೆಗಳನ್ನು ಓದಬಹುದು ಮತ್ತು ಕೆಳಗಿನ ರಸಪ್ರಶ್ನೆ ಪೂರ್ಣಗೊಳಿಸಬಹುದು.',
                                'इस नेटवर्क या ब्राउज़र में वीडियो एम्बेड लोड नहीं हो सका। आप अभी भी नीचे पूरा घोटाला विवरण, चेतावनी संकेत, बचाव सूची पढ़ सकते हैं और क्विज़ पूरा कर सकते हैं।'
                              )}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <a
                          href={selectedVideo.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-4 py-2 text-xs sm:text-sm font-bold text-white transition-colors"
                        >
                          <ExternalLink className="h-4 w-4" />
                          <span>
                            {L(
                              'Open Original Video on YouTube',
                              'YouTube ನಲ್ಲಿ ಮೂಲ ವೀಡಿಯೊ ತೆರೆಯಿರಿ',
                              'YouTube पर मूल वीडियो खोलें'
                            )}
                          </span>
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setForceFallbackPlayer(false);
                            void verifySelectedVideo(selectedVideo.youtubeId, true);
                          }}
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:border-cyan-500/50 hover:text-white transition-colors cursor-pointer"
                        >
                          <RefreshCw
                            className={`h-4 w-4 ${availabilityLoading ? 'animate-spin' : ''}`}
                          />
                          <span>
                            {L(
                              'Retry Embedded Player',
                              'ಎಂಬೆಡ್ ಪ್ಲೇಯರ್ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
                              'एम्बेडेड प्लेयर पुनः प्रयास करें'
                            )}
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-slate-800 bg-black shadow-2xl">
                      <iframe
                        title={selectedVideo.title}
                        src={`${selectedVideo.embedUrl}${
                          typeof window !== 'undefined'
                            ? `&origin=${encodeURIComponent(window.location.origin)}`
                            : ''
                        }`}
                        className="absolute inset-0 h-full w-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allowFullScreen
                        onError={() => setForceFallbackPlayer(true)}
                      />
                    </div>
                  )}

                  {/* Player Action Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {(() => {
                        const isWatched = Boolean(
                          progressMap.get(selectedVideo.id)?.watched
                        );
                        return (
                          <button
                            type="button"
                            disabled={watchUpdating}
                            onClick={() =>
                              void handleToggleWatched(selectedVideo.id, !isWatched)
                            }
                            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                              isWatched
                                ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/50'
                                : 'border-cyan-500/50 bg-cyan-950/50 text-cyan-200 hover:bg-cyan-900/60'
                            }`}
                          >
                            {watchUpdating ? (
                              <RefreshCw className="h-4 w-4 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-4 w-4" />
                            )}
                            <span>
                              {isWatched
                                ? L(
                                    'Watched ✓ (Click to Undo)',
                                    'ವೀಕ್ಷಿಸಲಾಗಿದೆ ✓ (ರದ್ದುಗೊಳಿಸಲು ಕ್ಲಿಕ್ ಮಾಡಿ)',
                                    'देखा गया ✓ (हटाने के लिए क्लिक करें)'
                                  )
                                : L(
                                    'Mark as Watched',
                                    'ವೀಕ್ಷಿಸಿದಂತೆ ಗುರುತಿಸಿ',
                                    'देखा गया चिह्नित करें'
                                  )}
                            </span>
                          </button>
                        );
                      })()}

                      <a
                        href={selectedVideo.videoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:border-slate-500 hover:text-white transition-colors"
                      >
                        <ExternalLink className="h-4 w-4 text-slate-400" />
                        <span>
                          {L('Watch on YouTube', 'YouTube ನಲ್ಲಿ ವೀಕ್ಷಿಸಿ', 'YouTube पर देखें')}
                        </span>
                      </a>
                    </div>

                    {!forceFallbackPlayer && (
                      <button
                        type="button"
                        onClick={() => setForceFallbackPlayer(true)}
                        className="text-xs font-mono text-slate-400 hover:text-amber-300 underline cursor-pointer"
                      >
                        {L(
                          'Player blocked or unavailable? Switch to reading guide',
                          'ಪ್ಲೇಯರ್ ನಿರ್ಬಂಧಿಸಲ್ಪಟ್ಟಿದೆಯೇ? ಓದುವ ಮಾರ್ಗದರ್ಶಿಗೆ ಬದಲಿಸಿ',
                          'प्लेयर ब्लॉक या अनुपलब्ध है? पढ़ने की गाइड पर जाएँ'
                        )}
                      </button>
                    )}
                  </div>

                  {/* Scam Explanation Box */}
                  <div className="rounded-xl border border-slate-800 bg-[#050a17]/90 p-4 sm:p-5 space-y-2">
                    <div className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300">
                      {L(
                        'How This Scam Works',
                        'ಈ ವಂಚನೆ ಹೇಗೆ ನಡೆಯುತ್ತದೆ',
                        'यह घोटाला कैसे काम करता है'
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed [overflow-wrap:anywhere]">
                      {selectedVideo.scamExplanation}
                    </p>
                  </div>
                </div>
              </HolographicPanel>
            </div>

            {/* Right Column: Warning Signs & Prevention Tips */}
            <div className="lg:col-span-5 space-y-6 min-w-0">
              <HolographicPanel
                title={L(
                  'Warning Signs (Red Flags)',
                  'ಎಚ್ಚರಿಕೆ ಚಿಹ್ನೆಗಳು (ಅಪಾಯದ ಸೂಚನೆಗಳು)',
                  'चेतावनी संकेत (खतरे के निशान)'
                )}
                subtitle={L(
                  'Spot these manipulation signals before engaging',
                  'ಪ್ರತಿಕ್ರಿಯಿಸುವ ಮೊದಲು ಈ ಕುತಂತ್ರದ ಸೂಚನೆಗಳನ್ನು ಗುರುತಿಸಿ',
                  'जुड़ने से पहले इन हेरफेर संकेतों को पहचानें'
                )}
                icon={<ShieldAlert className="h-5 w-5 text-rose-400" />}
                glow="rose"
              >
                <ul className="space-y-3">
                  {selectedVideo.warningSigns.map((sign, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 rounded-xl border border-rose-500/25 bg-rose-950/20 p-3 text-xs sm:text-sm text-slate-200 leading-relaxed"
                    >
                      <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                      <span className="[overflow-wrap:anywhere]">{sign}</span>
                    </li>
                  ))}
                </ul>
              </HolographicPanel>

              <HolographicPanel
                title={L(
                  'Prevention Tips & Action Plan',
                  'ತಡೆಗಟ್ಟುವ ಸಲಹೆಗಳು ಮತ್ತು ಕ್ರಿಯಾ ಯೋಜನೆ',
                  'बचाव के उपाय और कार्य योजना'
                )}
                subtitle={L(
                  'Practical steps to protect accounts & funds',
                  'ಖಾತೆಗಳು ಮತ್ತು ಹಣವನ್ನು ರಕ್ಷಿಸಲು ಪ್ರಾಯೋಗಿಕ ಕ್ರಮಗಳು',
                  'खातों और धन की सुरक्षा के व्यावहारिक कदम'
                )}
                icon={<ShieldCheck className="h-5 w-5 text-emerald-400" />}
                glow="emerald"
              >
                <ul className="space-y-3">
                  {selectedVideo.preventionTips.map((tip, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3 text-xs sm:text-sm text-slate-200 leading-relaxed"
                    >
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span className="[overflow-wrap:anywhere]">{tip}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 rounded-xl border border-cyan-500/30 bg-cyan-950/30 p-3.5 text-xs text-cyan-100 leading-relaxed">
                  <strong>
                    {L(
                      'Emergency Fraud Reporting:',
                      'ತುರ್ತು ವಂಚನೆ ವರದಿ:',
                      'आपातकालीन धोखाधड़ी रिपोर्टिंग:'
                    )}
                  </strong>{' '}
                  {L(
                    'Call 1930 immediately or file a report at cybercrime.gov.in within the first hour to maximize fund recovery.',
                    'ಹಣವನ್ನು ಮರಳಿ ಪಡೆಯುವ ಸಾಧ್ಯತೆಯನ್ನು ಹೆಚ್ಚಿಸಲು ಮೊದಲ ಗಂಟೆಯೊಳಗೆ ತಕ್ಷಣ 1930 ಗೆ ಕರೆ ಮಾಡಿ ಅಥವಾ cybercrime.gov.in ನಲ್ಲಿ ವರದಿ ಸಲ್ಲಿಸಿ.',
                    'धन की रिकवरी अधिकतम करने के लिए पहले घंटे के भीतर तुरंत 1930 पर कॉल करें या cybercrime.gov.in पर रिपोर्ट दर्ज करें।'
                  )}
                </div>
              </HolographicPanel>
            </div>
          </div>

          {/* Interactive Post-Video Quiz */}
          <HolographicPanel
            title={L('Knowledge Check Quiz', 'ಜ್ಞಾನ ಪರೀಕ್ಷೆ ರಸಪ್ರಶ್ನೆ', 'ज्ञान जांच क्विज़')}
            subtitle={L(
              `Answer all ${selectedVideo.quiz.length} questions to verify understanding and record your score`,
              `ತಿಳುವಳಿಕೆಯನ್ನು ದೃಢೀಕರಿಸಲು ಮತ್ತು ನಿಮ್ಮ ಅಂಕವನ್ನು ದಾಖಲಿಸಲು ಎಲ್ಲಾ ${selectedVideo.quiz.length} ಪ್ರಶ್ನೆಗಳಿಗೆ ಉತ್ತರಿಸಿ`,
              `समझ की पुष्टि करने और अपना स्कोर सहेजने के लिए सभी ${selectedVideo.quiz.length} प्रश्नों के उत्तर दें`
            )}
            icon={<HelpCircle className="h-5 w-5 text-purple-400" />}
            glow="purple"
            headerAction={
              progressMap.get(selectedVideo.id)?.quizBestScore !== undefined && (
                <span className="rounded-lg border border-purple-500/40 bg-purple-950/50 px-3 py-1 text-xs font-mono font-bold text-purple-200">
                  {L('Best Score:', 'ಅತ್ಯುತ್ತಮ ಅಂಕ:', 'सर्वश्रेष्ठ स्कोर:')}{' '}
                  {progressMap.get(selectedVideo.id)?.quizBestScore}/
                  {progressMap.get(selectedVideo.id)?.quizTotal || selectedVideo.quiz.length}
                </span>
              )
            }
          >
            <form onSubmit={handleSubmitQuiz} className="space-y-6">
              {selectedVideo.quiz.map((q, qIdx) => {
                const chosen = quizSelections[qIdx];
                return (
                  <fieldset
                    key={q.id}
                    className="rounded-xl border border-slate-800 bg-[#050a17]/80 p-4 space-y-3"
                  >
                    <legend className="text-sm sm:text-base font-bold text-white px-1 [overflow-wrap:anywhere]">
                      {qIdx + 1}. {q.question}
                    </legend>

                    <div className="space-y-2">
                      {q.options.map((opt, optIdx) => {
                        const isSelected = chosen === optIdx;
                        const isCorrect = q.correctIndex === optIdx;
                        let optionStyle =
                          'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-slate-600';

                        if (quizRevealed) {
                          if (isCorrect) {
                            optionStyle =
                              'border-emerald-500/70 bg-emerald-950/45 text-emerald-100';
                          } else if (isSelected && !isCorrect) {
                            optionStyle =
                              'border-rose-500/70 bg-rose-950/45 text-rose-100';
                          } else {
                            optionStyle =
                              'border-slate-800/60 bg-slate-900/40 text-slate-400';
                          }
                        } else if (isSelected) {
                          optionStyle =
                            'border-purple-500 bg-purple-950/50 text-white shadow-sm';
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={quizRevealed}
                            onClick={() =>
                              setQuizSelections((prev) => ({
                                ...prev,
                                [qIdx]: optIdx,
                              }))
                            }
                            aria-pressed={isSelected}
                            className={`w-full min-h-[44px] text-left rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-medium transition-all flex items-start gap-3 ${
                              quizRevealed ? 'cursor-default' : 'cursor-pointer'
                            } ${optionStyle}`}
                          >
                            <span
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-mono font-bold ${
                                isSelected
                                  ? 'border-purple-400 bg-purple-500 text-white'
                                  : 'border-slate-600 text-slate-400'
                              }`}
                            >
                              {String.fromCharCode(65 + optIdx)}
                            </span>
                            <span className="flex-1 [overflow-wrap:anywhere]">{opt}</span>
                          </button>
                        );
                      })}
                    </div>

                    {quizRevealed && (
                      <div className="rounded-lg border border-slate-700/80 bg-slate-900/80 px-3.5 py-2.5 text-xs text-slate-300 leading-relaxed">
                        <strong className="text-cyan-300">
                          {L('Explanation:', 'ವಿವರಣೆ:', 'व्याख्या:')}
                        </strong>{' '}
                        {q.explanation}
                      </div>
                    )}
                  </fieldset>
                );
              })}

              {quizError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2"
                >
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{quizError}</span>
                </div>
              )}

              {quizRevealed && latestQuizScore && (
                <div
                  role="status"
                  className={`rounded-xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    latestQuizScore.passed
                      ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-100'
                      : 'border-amber-500/50 bg-amber-950/35 text-amber-100'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="text-sm sm:text-base font-bold">
                      {L('Quiz Score:', 'ರಸಪ್ರಶ್ನೆ ಅಂಕ:', 'क्विज़ स्कोर:')} {latestQuizScore.score} /{' '}
                      {latestQuizScore.total} (
                      {Math.round(
                        (latestQuizScore.score / latestQuizScore.total) * 100
                      )}
                      %) —{' '}
                      {latestQuizScore.passed
                        ? L('Passed', 'ಉತ್ತೀರ್ಣ', 'उत्तीर्ण')
                        : L(
                            'Review Tips & Retry',
                            'ಸಲಹೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
                            'सुझाव समीक्षा करें और पुनः प्रयास करें'
                          )}
                    </div>
                    <div className="text-xs opacity-90">
                      {L(
                        'Your quiz result and watch completion are saved to your account.',
                        'ನಿಮ್ಮ ರಸಪ್ರಶ್ನೆ ಫಲಿತಾಂಶ ಮತ್ತು ವೀಕ್ಷಣೆ ಪೂರ್ಣಗೊಳಿಸುವಿಕೆ ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.',
                        'आपका क्विज़ परिणाम और वीडियो पूर्णता आपके खाते में सहेजी गई है।'
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRetakeQuiz}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-900/90 px-3.5 py-2 text-xs font-bold text-white hover:border-purple-400 transition-colors cursor-pointer shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>
                      {L('Retake Quiz', 'ಮತ್ತೆ ರಸಪ್ರಶ್ನೆ ತೆಗೆದುಕೊಳ್ಳಿ', 'क्विज़ दोबारा दें')}
                    </span>
                  </button>
                </div>
              )}

              {!quizRevealed && (
                <div className="flex flex-wrap items-center justify-end gap-3">
                  <ThreeDButton
                    type="submit"
                    variant="ai"
                    size="md"
                    disabled={quizSubmitting}
                    className="w-full sm:w-auto"
                    icon={
                      quizSubmitting ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )
                    }
                  >
                    {quizSubmitting
                      ? L(
                          'Grading Quiz...',
                          'ರಸಪ್ರಶ್ನೆ ಮೌಲ್ಯಮಾಪನ ಮಾಡಲಾಗುತ್ತಿದೆ...',
                          'क्विज़ की जाँच हो रही है...'
                        )
                      : L(
                          'Submit Quiz Answers',
                          'ರಸಪ್ರಶ್ನೆ ಉತ್ತರಗಳನ್ನು ಸಲ್ಲಿಸಿ',
                          'क्विज़ उत्तर सबमिट करें'
                        )}
                  </ThreeDButton>
                </div>
              )}
            </form>
          </HolographicPanel>
        </div>
      ) : (
        /* GALLERY VIEW */
        <div className="space-y-6">
          {/* Category Completion Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {categoryStats.map((item) => {
              const active = selectedCategory === item.category;
              const accent = getCategoryAccent(item.category);
              return (
                <button
                  key={item.category}
                  type="button"
                  onClick={() =>
                    setSelectedCategory((prev) =>
                      prev === item.category ? 'All' : item.category
                    )
                  }
                  className={`rounded-xl border p-3 text-left transition-all cursor-pointer min-w-0 ${
                    active
                      ? 'border-cyan-400 bg-cyan-950/40 shadow-md ring-1 ring-cyan-500/40'
                      : 'border-slate-800/90 bg-[#0c1427]/75 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className={`h-2 w-2 rounded-full shrink-0 ${accent.dot}`} />
                    <span className="text-[11px] font-mono font-bold text-slate-300 tabular-nums">
                      {item.watched}/{item.total}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-bold text-white truncate">
                    {localizeVideoCat(item.category)}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Search, Category, Language & Progress Filters */}
          <HolographicPanel
            title={L(
              'Filter & Search Training Videos',
              'ತರಬೇತಿ ವೀಡಿಯೊಗಳನ್ನು ಫಿಲ್ಟರ್ ಮಾಡಿ ಮತ್ತು ಹುಡುಕಿ',
              'प्रशिक्षण वीडियो फ़िल्टर करें और खोजें'
            )}
            subtitle={L(
              'Explore by scam category, spoken language, keywords, or completion status',
              'ವಂಚನೆ ವಿಭಾಗ, ಭಾಷೆ, ಕೀವರ್ಡ್‌ಗಳು ಅಥವಾ ಪೂರ್ಣಗೊಳಿಸುವ ಸ್ಥಿತಿಯ ಮೂಲಕ ಅನ್ವೇಷಿಸಿ',
              'घोटाला श्रेणी, भाषा, कीवर्ड या पूर्णता स्थिति के अनुसार खोजें'
            )}
            icon={<Filter className="h-5 w-5 text-cyan-400" />}
            glow="cyan"
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-6 relative">
                  <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label={L(
                      'Search cybersecurity awareness videos',
                      'ಸೈಬರ್ ಭದ್ರತಾ ಜಾಗೃತಿ ವೀಡಿಯೊಗಳನ್ನು ಹುಡುಕಿ',
                      'साइबर सुरक्षा जागरूकता वीडियो खोजें'
                    )}
                    placeholder={L(
                      'Search UPI, QR, phishing, OTP, identity theft, deepfake...',
                      'UPI, QR, ಫಿಶಿಂಗ್, OTP, ಗುರುತು ಕಳ್ಳತನ, ಡೀಪ್‌ಫೇಕ್ ಹುಡುಕಿ...',
                      'UPI, QR, फ़िशिंग, OTP, पहचान चोरी, डीपफ़ेक खोजें...'
                    )}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] pl-10 pr-4 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <select
                    value={selectedLanguage}
                    onChange={(e) =>
                      setSelectedLanguage(e.target.value as 'All' | VideoLanguage)
                    }
                    aria-label={L(
                      'Filter by video language',
                      'ವೀಡಿಯೊ ಭಾಷೆಯ ಮೂಲಕ ಫಿಲ್ಟರ್ ಮಾಡಿ',
                      'वीडियो भाषा के अनुसार फ़िल्टर करें'
                    )}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-base sm:text-sm text-white focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="All">
                      {L('All Languages', 'ಎಲ್ಲಾ ಭಾಷೆಗಳು', 'सभी भाषाएँ')}
                    </option>
                    {VIDEO_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {localizeVideoLang(lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <select
                    value={watchFilter}
                    onChange={(e) => setWatchFilter(e.target.value as WatchFilter)}
                    aria-label={L(
                      'Filter by watch status',
                      'ವೀಕ್ಷಣೆ ಸ್ಥಿತಿಯ ಮೂಲಕ ಫಿಲ್ಟರ್ ಮಾಡಿ',
                      'देखने की स्थिति के अनुसार फ़िल्टर करें'
                    )}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-base sm:text-sm text-white focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="all">
                      {L('All Statuses', 'ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು', 'सभी स्थितियाँ')}
                    </option>
                    <option value="watched">
                      {L('Watched Only', 'ವೀಕ್ಷಿಸಿದವು ಮಾತ್ರ', 'केवल देखे गए')}
                    </option>
                    <option value="unwatched">
                      {L('Unwatched Only', 'ವೀಕ್ಷಿಸದವು ಮಾತ್ರ', 'केवल न देखे गए')}
                    </option>
                  </select>
                </div>
              </div>

              {/* Category Filter Pills */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('All')}
                  className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    selectedCategory === 'All'
                      ? 'border-cyan-400 bg-cyan-950/60 text-white'
                      : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  {L('All Categories', 'ಎಲ್ಲಾ ವಿಭಾಗಗಳು', 'सभी श्रेणियाँ')} (
                  {SCAM_AWARENESS_VIDEOS.length})
                </button>
                {VIDEO_CATEGORIES.map((category) => {
                  const active = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => setSelectedCategory(category)}
                      className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'border-cyan-400 bg-cyan-950/60 text-white'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
                      }`}
                    >
                      {localizeVideoCat(category)}
                    </button>
                  );
                })}
              </div>
            </div>
          </HolographicPanel>

          {/* Responsive Video Gallery Grid */}
          {searchLoading ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0c1427]/70 p-10 text-center space-y-3">
              <RefreshCw className="h-8 w-8 text-cyan-400 animate-spin mx-auto" />
              <div className="text-sm font-semibold text-slate-200">
                {L(
                  'Filtering verified cybersecurity briefings...',
                  'ಪರಿಶೀಲಿತ ಸೈಬರ್ ಭದ್ರತಾ ವೀಡಿಯೊಗಳನ್ನು ಫಿಲ್ಟರ್ ಮಾಡಲಾಗುತ್ತಿದೆ...',
                  'सत्यापित साइबर सुरक्षा वीडियो फ़िल्टर किए जा रहे हैं...'
                )}
              </div>
            </div>
          ) : filteredVideos.length === 0 && externalResults.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0c1427]/70 p-10 text-center space-y-3">
              <Film className="h-10 w-10 text-slate-500 mx-auto" />
              <div className="text-base font-bold text-white">
                {L(
                  'No relevant cybersecurity awareness videos found',
                  'ಯಾವುದೇ ಸಂಬಂಧಿತ ಸೈಬರ್ ಭದ್ರತಾ ಜಾಗೃತಿ ವೀಡಿಯೊಗಳು ಕಂಡುಬಂದಿಲ್ಲ',
                  'कोई प्रासंगिक साइबर सुरक्षा जागरूकता वीडियो नहीं मिला'
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-400 max-w-lg mx-auto leading-relaxed">
                {L(
                  'FinShield strictly filters out unrelated entertainment, music, rhymes, and unverified feeds. Try clearing your search term or selecting one of the 10 scam and fraud awareness categories.',
                  'FinShield ಸಂಬಂಧವಿಲ್ಲದ ಮನರಂಜನೆ, ಸಂಗೀತ ಮತ್ತು ಪರಿಶೀಲಿಸದ ವೀಡಿಯೊಗಳನ್ನು ಫಿಲ್ಟರ್ ಮಾಡುತ್ತದೆ. ನಿಮ್ಮ ಹುಡುಕಾಟ ಪದವನ್ನು ತೆರವುಗೊಳಿಸಿ ಅಥವಾ 10 ವಂಚನೆ ಜಾಗೃತಿ ವಿಭಾಗಗಳಲ್ಲಿ ಒಂದನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
                  'FinShield असंबद्ध मनोरंजन, संगीत और असत्यापित फ़ीड को सख्ती से फ़िल्टर करता है। अपना खोज शब्द साफ़ करें या 10 घोटाला और धोखाधड़ी जागरूकता श्रेणियों में से एक चुनें।'
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                  setSelectedLanguage('All');
                  setWatchFilter('all');
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-950/50 px-4 py-2 text-xs font-bold text-cyan-200 hover:text-white cursor-pointer"
              >
                {L('Reset All Filters', 'ಎಲ್ಲಾ ಫಿಲ್ಟರ್‌ಗಳನ್ನು ಮರುಹೊಂದಿಸಿ', 'सभी फ़िल्टर रीसेट करें')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredVideos.map((video) => {
                const prog = progressMap.get(video.id);
                const isWatched = Boolean(prog?.watched);
                const hasBestScore =
                  typeof prog?.quizBestScore === 'number' &&
                  typeof prog?.quizTotal === 'number';
                const accent = getCategoryAccent(video.category);
                const thumbBroken = Boolean(brokenThumbIds[video.id]);

                return (
                  <article
                    key={video.id}
                    className="group flex flex-col rounded-2xl border border-slate-800/90 bg-[#0a1122]/90 overflow-hidden shadow-lg hover:border-cyan-500/50 hover:shadow-cyan-500/10 transition-all min-w-0"
                  >
                    {/* Thumbnail Header */}
                    <button
                      type="button"
                      onClick={() => setSelectedVideoId(video.id)}
                      className="relative aspect-video w-full overflow-hidden bg-slate-950 text-left cursor-pointer"
                    >
                      {!thumbBroken ? (
                        <img
                          src={video.thumbnailUrl}
                          alt={video.title}
                          loading="lazy"
                          onError={() =>
                            setBrokenThumbIds((prev) => ({ ...prev, [video.id]: true }))
                          }
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-[#060a14] p-4 text-center">
                          <PlaySquare className="h-10 w-10 text-cyan-400 mb-2" />
                          <span className="text-xs font-mono text-slate-300">
                            {video.sourceBadge}
                          </span>
                        </div>
                      )}

                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />

                      {/* Top Badges */}
                      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-mono font-bold backdrop-blur-md ${accent.badge}`}
                        >
                          {localizeVideoCat(video.category)}
                        </span>
                        {isWatched && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/50 bg-emerald-950/85 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-200 backdrop-blur-md">
                            <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                            {L('Watched', 'ವೀಕ್ಷಿಸಲಾಗಿದೆ', 'देखा गया')}
                          </span>
                        )}
                      </div>

                      {/* Center Play Overlay */}
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/30 bg-black/60 text-white backdrop-blur-md transition-transform group-hover:scale-110 group-hover:bg-cyan-500/80">
                          <Play className="h-5 w-5 fill-current ml-0.5" />
                        </div>
                      </div>

                      {/* Bottom Metadata Overlay */}
                      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                        <span className="rounded bg-black/75 px-2 py-0.5 text-[10px] font-mono font-semibold text-slate-100 border border-white/10">
                          {localizeVideoLang(video.language)}
                        </span>
                        <span className="rounded bg-black/75 px-2 py-0.5 text-[10px] font-mono font-semibold text-cyan-200 border border-white/10">
                          {video.duration}
                        </span>
                      </div>
                    </button>

                    {/* Card Body */}
                    <div className="flex flex-1 flex-col justify-between p-4 space-y-3 min-w-0">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-cyan-300">
                          <span className="truncate font-semibold">{video.sourceChannel}</span>
                          {hasBestScore && (
                            <span className="shrink-0 rounded bg-purple-950/70 border border-purple-500/40 px-1.5 py-0.5 text-[10px] text-purple-200 font-bold">
                              {L('Quiz:', 'ರಸಪ್ರಶ್ನೆ:', 'क्विज़:')} {prog?.quizBestScore}/
                              {prog?.quizTotal}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm sm:text-base font-bold text-white leading-snug line-clamp-2 [overflow-wrap:anywhere]">
                          {video.title}
                        </h3>
                        <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed [overflow-wrap:anywhere]">
                          {video.scamExplanation}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedVideoId(video.id)}
                          className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-950/40 px-3.5 py-2 text-xs font-bold text-cyan-200 hover:border-cyan-400 hover:bg-cyan-900/50 hover:text-white transition-all cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          <span>{L('Watch Video', 'ವೀಡಿಯೊ ವೀಕ್ಷಿಸಿ', 'वीडियो देखें')}</span>
                          <ChevronRight className="h-4 w-4" />
                        </button>
                        <a
                          href={video.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={L(
                            'Open directly on YouTube',
                            'ನೇರವಾಗಿ YouTube ನಲ್ಲಿ ತೆರೆಯಿರಿ',
                            'सीधे YouTube पर खोलें'
                          )}
                          aria-label={`${L('Watch on YouTube', 'YouTube ನಲ್ಲಿ ವೀಕ್ಷಿಸಿ', 'YouTube पर देखें')}: ${video.title}`}
                          className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-cyan-400 hover:text-white transition-colors shrink-0"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}

              {externalResults.map((ext) => (
                <article
                  key={ext.youtubeId}
                  className="group flex flex-col rounded-2xl border border-emerald-500/35 bg-[#0a1122]/90 overflow-hidden shadow-lg hover:border-emerald-400 transition-all min-w-0"
                >
                  <a
                    href={ext.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative aspect-video w-full overflow-hidden bg-slate-950 block"
                  >
                    <img
                      src={ext.thumbnailUrl}
                      alt={ext.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                    <div className="absolute top-2.5 left-2.5">
                      <span className="rounded-md border border-emerald-500/40 bg-emerald-950/75 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-200 backdrop-blur-md">
                        {L(
                          'Verified YouTube Search',
                          'ಪರಿಶೀಲಿತ YouTube ಹುಡುಕಾಟ',
                          'सत्यापित YouTube खोज'
                        )}
                      </span>
                    </div>
                  </a>
                  <div className="flex flex-1 flex-col justify-between p-4 space-y-3 min-w-0">
                    <div className="space-y-1.5 min-w-0">
                      <div className="text-[11px] font-mono text-emerald-300 truncate font-semibold">
                        {ext.channelName}
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-white leading-snug line-clamp-2 [overflow-wrap:anywhere]">
                        {ext.title}
                      </h3>
                      {ext.description && (
                        <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed [overflow-wrap:anywhere]">
                          {ext.description}
                        </p>
                      )}
                    </div>
                    <a
                      href={ext.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-950/45 px-3.5 py-2 text-xs font-bold text-emerald-100 hover:bg-emerald-900/55 transition-colors"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>
                        {L(
                          'Watch Video on YouTube',
                          'YouTube ನಲ್ಲಿ ವೀಡಿಯೊ ವೀಕ್ಷಿಸಿ',
                          'YouTube पर वीडियो देखें'
                        )}
                      </span>
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
