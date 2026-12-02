import React, { useState } from 'react';
import {
  ScanEye,
  Upload,
  Sparkles,
  FileText,
  AlertTriangle,
  BookmarkPlus,
  RefreshCw,
  Edit3,
  CheckCircle2,
  Image as ImageIcon,
  ShieldAlert,
  Info,
} from 'lucide-react';
import { analyzeScreenshotImage, analyzeScamMessage } from '../../services/api';
import { extractQrPayloadFromDataUrl } from '../../services/imageQrHelper';
import { AiStatusInfo, ScreenshotAnalysisResult, IncidentRecord } from '../../types';
import { RiskBadge } from '../common/RiskBadge';
import { RiskGauge3D } from '../3d/RiskGauge3D';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { useLanguage } from '../../i18n/LanguageContext';

interface ScreenshotAnalysisModuleProps {
  onSaveAsIncident: (incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>) => void;
  aiStatus?: AiStatusInfo;
  isAuthenticated?: boolean;
  onRequireAuth?: (featureLabel?: string) => void;
}

const SAMPLE_SCREENSHOT_PRESETS = [
  {
    title: 'Bank KYC Threat Screenshot',
    type: 'SMS Screen',
    previewText: 'SBI NetBanking Alert: Account #9012 has been temporarily suspended due to pending KYC verification. Click http://sbi-kyc-verify.online to submit PAN within 24 hours.',
    mockBase64: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="380" height="200" viewBox="0 0 380 200"><rect width="380" height="200" fill="%230c1427" rx="10"/><rect x="15" y="15" width="350" height="170" fill="%231e293b" rx="8"/><text x="30" y="50" fill="%23e2e8f0" font-family="sans-serif" font-size="14" font-weight="bold">SMS: State Bank Alert</text><text x="30" y="80" fill="%2394a3b8" font-family="sans-serif" font-size="12">Dear Customer, Your SBI account #9012 is blocked.</text><text x="30" y="105" fill="%2394a3b8" font-family="sans-serif" font-size="12">Update KYC immediately at:</text><text x="30" y="130" fill="%2338bdf8" font-family="monospace" font-size="12">http://sbi-kyc-verify.online</text><text x="30" y="160" fill="%23f43f5e" font-family="sans-serif" font-size="11">Failing which penalty will be imposed.</text></svg>',
  },
  {
    title: 'UPI Reverse PIN OLX Chat',
    type: 'Chat Screen',
    previewText: 'Buyer: I sent you QR code for ₹15,000 for your dining table. Scan QR and type your 6-digit UPI PIN to claim money into your bank.',
    mockBase64: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="380" height="200" viewBox="0 0 380 200"><rect width="380" height="200" fill="%230c1427" rx="10"/><rect x="15" y="15" width="350" height="170" fill="%2314532d" rx="8"/><text x="30" y="50" fill="%23ffffff" font-family="sans-serif" font-size="14" font-weight="bold">WhatsApp: Army Officer Buyer</text><text x="30" y="85" fill="%23dcfce7" font-family="sans-serif" font-size="12">"Please scan this QR code on Google Pay"</text><text x="30" y="115" fill="%23dcfce7" font-family="sans-serif" font-size="12">"Enter your UPI PIN to claim Rs. 15,000 deposit"</text><text x="30" y="155" fill="%23fef08a" font-family="sans-serif" font-size="11">Warning: Never enter PIN to receive!</text></svg>',
  },
];

export const ScreenshotAnalysisModule: React.FC<ScreenshotAnalysisModuleProps> = ({
  onSaveAsIncident,
  aiStatus,
  isAuthenticated = false,
  onRequireAuth,
}) => {
  const { language, t, localizeRisk } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const [imagePreview, setImagePreview] = useState<string | null>(SAMPLE_SCREENSHOT_PRESETS[0].mockBase64);
  const [imageMime, setImageMime] = useState<string>('image/svg+xml');
  const [extractedText, setExtractedText] = useState(SAMPLE_SCREENSHOT_PRESETS[0].previewText);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ScreenshotAnalysisResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const rasterizeToPngDataUrl = (src: string): Promise<string> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width || 760;
        canvas.height = img.height || 400;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable for image rasterization.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Failed to load image for Vision OCR.'));
      img.src = src;
    });

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type)) {
      setErrorMsg(
        L(
          'Unsupported file format. Please upload a PNG, JPEG, WebP, or GIF screenshot.',
          'ಬೆಂಬಲವಿಲ್ಲದ ಫೈಲ್ ಸ್ವರೂಪ. ದಯವಿಟ್ಟು PNG, JPEG, WebP ಅಥವಾ GIF ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
          'असमर्थित फ़ाइल प्रारूप। कृपया PNG, JPEG, WebP या GIF स्क्रीनशॉट अपलोड करें।'
        )
      );
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg(
        L(
          'Image size exceeds 10MB limit. Please upload a smaller screenshot.',
          'ಚಿತ್ರದ ಗಾತ್ರ 10MB ಮಿತಿಯನ್ನು ಮೀರಿದೆ. ದಯವಿಟ್ಟು ಚಿಕ್ಕ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
          'छवि का आकार 10MB सीमा से अधिक है। कृपया छोटा स्क्रीनशॉट अपलोड करें।'
        )
      );
      return;
    }

    setErrorMsg(null);
    setResult(null);
    setSavedSuccess(false);

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result;
      if (typeof base64 !== 'string' || !base64.startsWith('data:image/')) {
        setErrorMsg(L('Could not read image contents cleanly.', 'ಚಿತ್ರವನ್ನು ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'छवि को सही ढंग से पढ़ा नहीं जा सका।'));
        return;
      }
      setImagePreview(base64);
      setImageMime(file.type);
      void runOcrAnalysis(base64, file.type);
    };
    reader.onerror = () => {
      setErrorMsg(
        L(
          'Failed to read the selected screenshot file. Please try another file.',
          'ಆಯ್ಕೆಮಾಡಿದ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಓದಲು ವಿಫಲವಾಗಿದೆ. ಬೇರೆ ಫೈಲ್ ಪ್ರಯತ್ನಿಸಿ.',
          'चयनित स्क्रीनशॉट फ़ाइल पढ़ने में विफल। कृपया दूसरी फ़ाइल आज़माएं।'
        )
      );
    };
    reader.readAsDataURL(file);
  };

  const handleSelectPreset = (idx: number) => {
    const preset = SAMPLE_SCREENSHOT_PRESETS[idx];
    setImagePreview(preset.mockBase64);
    setImageMime('image/svg+xml');
    setExtractedText(preset.previewText);
    setResult(null);
    setErrorMsg(null);
    setSavedSuccess(false);
  };

  const runOcrAnalysis = async (base64Img: string, mime: string) => {
    setLoading(true);
    setErrorMsg(null);
    setResult(null);
    try {
      let payloadImg = base64Img;
      let payloadMime = mime;
      if (mime === 'image/svg+xml' || base64Img.startsWith('data:image/svg+xml')) {
        payloadImg = await rasterizeToPngDataUrl(base64Img);
        payloadMime = 'image/png';
      }
      const qrPayload = await extractQrPayloadFromDataUrl(payloadImg);
      const ocrResult = await analyzeScreenshotImage(payloadImg, payloadMime, qrPayload || undefined);
      if (ocrResult.extractedText.trim()) {
        setExtractedText(ocrResult.extractedText);
      }
      setResult(ocrResult);
    } catch (err: any) {
      console.error('OCR analysis error:', err);
      setResult(null);
      setErrorMsg(
        err?.message ||
          L(
            'Vision OCR could not complete. You can edit the extracted text on the right and click "Scan Extracted Text" to analyze text manually.',
            'ವಿಷನ್ OCR ಪೂರ್ಣಗೊಳ್ಳಲಿಲ್ಲ. ನೀವು ಬಲಭಾಗದಲ್ಲಿ ಪಠ್ಯವನ್ನು ಸರಿಪಡಿಸಿ "ಪಠ್ಯವನ್ನು ಸ್ಕ್ಯಾನ್ ಮಾಡಿ" ಕ್ಲಿಕ್ ಮಾಡಬಹುದು.',
            'विज़न OCR पूरा नहीं हो सका। आप दाईं ओर टेक्स्ट संपादित करके "निकाला गया टेक्स्ट स्कैन करें" पर क्लिक कर सकते हैं।'
          )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRunManualScan = async () => {
    if (!extractedText.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const scamRes = await analyzeScamMessage(extractedText, 'Screenshot OCR Review');
      setResult({
        extractedText,
        riskScore: scamRes.riskScore,
        riskCategory: scamRes.riskCategory,
        scamTypeDetected: scamRes.scamTypeDetected,
        summary: scamRes.summary,
        detectedIndicators: scamRes.detectedIndicators,
        recommendedActions: scamRes.recommendedActions,
        aiPowered: scamRes.aiPowered,
        analysisMode: scamRes.analysisMode,
        modelName: scamRes.modelName,
        fallbackReason: scamRes.fallbackReason,
        extractedViaOcr: false,
      });
    } catch (err: any) {
      console.error(err);
      setResult(null);
      setErrorMsg(
        err?.message ||
          L(
            'Unable to analyze extracted text right now.',
            'ಈಗ ಪಠ್ಯವನ್ನು ವಿಶ್ಲೇಷಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'अभी निकाले गए टेक्स्ट का विश्लेषण करने में असमर्थ।'
          )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSaveIncident = async () => {
    if (!result) return;
    if (!isAuthenticated) {
      onRequireAuth?.(L('Save Screenshot Threat Report', 'ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಅಪಾಯ ವರದಿ ಉಳಿಸಿ', 'स्क्रीनशॉट खतरा रिपोर्ट सहेजें'));
      return;
    }
    try {
      await onSaveAsIncident({
        title: `Screenshot Forensic: ${result.scamTypeDetected || 'Suspicious Screen OCR'}`,
        source: 'Screenshot OCR',
        riskLevel: result.riskCategory,
        riskScore: result.riskScore,
        status: 'New',
        summary: result.summary,
        rawDataSnippet: extractedText,
        detectedIndicators: result.detectedIndicators.map((i) => `${i.category}: ${i.flaggedText}`),
        recommendedActions: result.recommendedActions,
      });
      setSavedSuccess(true);
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          L('Unable to save spam report.', 'ಸ್ಪ್ಯಾಮ್ ವರದಿಯನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'स्पैम रिपोर्ट सहेजने में असमर्थ।')
      );
    }
  };

  const presetTitles = [
    L('Bank KYC Threat Screenshot', 'ಬ್ಯಾಂಕ್ KYC ಬೆದರಿಕೆ ಸ್ಕ್ರೀನ್‌ಶಾಟ್', 'बैंक KYC धमकी स्क्रीनशॉट'),
    L('UPI Reverse PIN OLX Chat', 'UPI ಪಿನ್ ವಂಚನೆ OLX ಚಾಟ್', 'UPI पिन धोखाधड़ी OLX चैट'),
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <ScanEye className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>{t('screenshot.title')}</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            {t('screenshot.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <span
            title={aiStatus?.reason || undefined}
            className="text-xs sm:text-sm font-mono text-purple-300 bg-purple-950/60 border border-purple-500/40 px-3 py-1.5 rounded-xl font-semibold shadow-sm flex items-center gap-2"
          >
            <Sparkles className="h-4 w-4 text-purple-400 shrink-0" />
            <span>
              {aiStatus?.aiAvailable
                ? `${aiStatus.model} + OCR`
                : L('Local OCR + Rule-Based Engine', 'ಸ್ಥಳೀಯ OCR + ನಿಯಮ ಎಂಜಿನ್', 'स्थानीय OCR + नियम-आधारित इंजन')}
            </span>
          </span>
        </div>
      </div>

      {/* Preset Test Case Chips */}
      <div>
        <label className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 mb-3">
          {L('Test Synthetic Attack Screenshots:', 'ಮಾದರಿ ವಂಚನೆ ಸ್ಕ್ರೀನ್‌ಶಾಟ್‌ಗಳನ್ನು ಪರೀಕ್ಷಿಸಿ:', 'नकली धोखाधड़ी स्क्रीनशॉट आज़माएं:')}
        </label>
        <div className="flex flex-wrap gap-2.5">
          {SAMPLE_SCREENSHOT_PRESETS.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSelectPreset(idx)}
              className="min-h-[44px] sm:min-h-[38px] rounded-xl border border-slate-800 bg-[#0c1427]/90 px-3.5 py-2 text-xs sm:text-sm text-slate-200 hover:border-cyan-500/50 hover:bg-[#112040] hover:text-white transition-all text-left cursor-pointer font-medium [overflow-wrap:anywhere]"
            >
              {presetTitles[idx]}
            </button>
          ))}
        </div>
      </div>

      {/* Upload and OCR Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload Container */}
        <HolographicPanel
          title={L('Image Artifact & Preview', 'ಚಿತ್ರ ಮತ್ತು ಮುನ್ನೋಟ', 'छवि पूर्वावलोकन')}
          subtitle={t('screenshot.uploadPrompt')}
          icon={<ImageIcon className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
        >
          <div className="space-y-4">
            <div className="relative border-2 border-dashed border-slate-700 rounded-2xl bg-[#060c1d] p-4 sm:p-6 flex flex-col items-center justify-center text-center min-h-[200px] sm:min-h-[260px] overflow-hidden">
              {imagePreview ? (
                <div className="space-y-3 w-full flex flex-col items-center">
                  <img
                    src={imagePreview}
                    alt={L('Uploaded screenshot', 'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಸ್ಕ್ರೀನ್‌ಶಾಟ್', 'अपलोड किया गया स्क्रीनशॉट')}
                    className="max-h-[200px] sm:max-h-[220px] max-w-full rounded-xl object-contain shadow-md border border-slate-700"
                  />
                  <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
                    <label className="inline-flex min-h-[42px] items-center justify-center px-3.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 cursor-pointer hover:bg-slate-700 hover:text-white transition-colors">
                      {L('Upload Another Image', 'ಬೇರೆ ಚಿತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ', 'दूसरी छवि अपलोड करें')}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void runOcrAnalysis(imagePreview, imageMime)}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-950/60 border border-purple-500/40 text-xs font-semibold text-purple-200 hover:bg-purple-900/60 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                      <span>{loading ? t('screenshot.analyzing') : t('screenshot.analyzeBtn')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <Upload className="h-10 w-10 text-cyan-400 mx-auto" />
                  <div>
                    <label className="inline-block px-4 py-2 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-sm font-bold text-cyan-300 cursor-pointer hover:bg-cyan-500/30 transition-colors">
                      {L('Choose Screenshot', 'ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಆಯ್ಕೆಮಾಡಿ', 'स्क्रीनशॉट चुनें')}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </label>
                    <p className="text-xs text-slate-400 mt-2">
                      {t('screenshot.uploadPrompt')}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {errorMsg && (
              <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-sm text-rose-300">
                {errorMsg}
              </div>
            )}
          </div>
        </HolographicPanel>

        {/* Extracted Text & Inspection Panel */}
        <HolographicPanel
          title={t('screenshot.extractedText')}
          subtitle={L(
            'Editable OCR string ready for semantic safety verification',
            'ಭದ್ರತಾ ಪರಿಶೀಲನೆಗಾಗಿ ಸಂಪಾದಿಸಬಹುದಾದ OCR ಪಠ್ಯ',
            'सुरक्षा जांच के लिए संपादन योग्य OCR टेक्स्ट'
          )}
          icon={<FileText className="h-5 w-5 text-purple-400" />}
          glow="purple"
          headerAction={
            <button
              type="button"
              onClick={() => setIsEditing(!isEditing)}
              className="min-h-[40px] sm:min-h-0 flex items-center gap-1.5 text-xs sm:text-sm font-mono font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              <Edit3 className="h-4 w-4" />
              <span>
                {isEditing
                  ? L('Lock Text', 'ಪಠ್ಯ ಲಾಕ್ ಮಾಡಿ', 'टेक्स्ट लॉक करें')
                  : L('Edit Text', 'ಪಠ್ಯ ಸಂಪಾದಿಸಿ', 'टेक्स्ट संपादित करें')}
              </span>
            </button>
          }
        >
          <div className="space-y-4">
            <textarea
              rows={8}
              readOnly={!isEditing}
              value={extractedText}
              onChange={(e) => setExtractedText(e.target.value)}
              placeholder={L(
                'OCR extracted text will appear here. You can manually edit or correct any OCR misreads...',
                'ಚಿತ್ರದಿಂದ ತೆಗೆದ ಪಠ್ಯ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ. ಅಗತ್ಯವಿದ್ದರೆ ನೀವು ಪಠ್ಯವನ್ನು ಸರಿಪಡಿಸಬಹುದು...',
                'छवि से निकाला गया टेक्स्ट यहाँ दिखाई देगा। आप आवश्यकता होने पर इसे संपादित कर सकते हैं...'
              )}
              className={`w-full rounded-xl border p-3.5 sm:p-4 text-base text-slate-100 font-sans leading-relaxed transition-all ${
                isEditing
                  ? 'border-cyan-500 bg-[#050a17] focus:outline-none focus:ring-1 focus:ring-cyan-500'
                  : 'border-slate-800 bg-[#060c1d] cursor-default'
              }`}
            />

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
              <span className="text-xs sm:text-sm font-mono text-slate-400">
                {extractedText.length} {L('characters', 'ಅಕ್ಷರಗಳು', 'अक्षर')}
              </span>

              <ThreeDButton
                variant="primary"
                size="md"
                onClick={handleRunManualScan}
                disabled={loading || !extractedText.trim()}
                loading={loading}
                className="w-full sm:w-auto"
                icon={<Sparkles className="h-5 w-5" />}
              >
                {L('Scan Extracted Text', 'ತೆಗೆದ ಪಠ್ಯವನ್ನು ಸ್ಕ್ಯಾನ್ ಮಾಡಿ', 'निकाला गया टेक्स्ट स्कैन करें')}
              </ThreeDButton>
            </div>
          </div>
        </HolographicPanel>
      </div>

      {/* Analysis Results with 3D Risk Gauge */}
      {result && (
        <HolographicPanel
          title={L('OCR Threat Analysis & Scam Classification', 'OCR ಅಪಾಯ ವಿಶ್ಲೇಷಣೆ ಮತ್ತು ವಂಚನೆ ವರ್ಗೀಕರಣ', 'OCR जोखिम विश्लेषण और घोटाला वर्गीकरण')}
          subtitle={`${t('scamDetection.scamType')}: ${result.scamTypeDetected || L('Visual Fraud Inspection', 'ಚಿತ್ರ ವಂಚನೆ ಪರಿಶೀಲನೆ', 'छवि धोखाधड़ी जांच')}`}
          glow={result.riskCategory === 'Critical' || result.riskCategory === 'High' ? 'rose' : 'emerald'}
          headerAction={
            <ThreeDButton
              variant={savedSuccess ? 'success' : 'secondary'}
              size="sm"
              icon={<BookmarkPlus className="h-4 w-4" />}
              onClick={handleSaveIncident}
              disabled={savedSuccess}
            >
              {savedSuccess
                ? L('Logged ✓', 'ದಾಖಲಿಸಲಾಗಿದೆ ✓', 'दर्ज हो गया ✓')
                : t('scamDetection.reportAsCase')}
            </ThreeDButton>
          }
        >
          <div className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pb-6 border-b border-slate-800">
              <div className="rounded-2xl border border-slate-800 bg-[#060c1d] p-6 flex flex-col items-center justify-center text-center space-y-3">
                <span className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                  {L('Vision Risk Telemetry', 'ದೃಶ್ಯ ಅಪಾಯ ಮಾಪನ', 'विज़न जोखिम स्कोर')}
                </span>

                <RiskGauge3D
                  score={result.riskScore}
                  level={result.riskCategory}
                  size={200}
                  label={L('Threat Score', 'ಅಪಾಯ ಸ್ಕೋರ್', 'जोखिम स्कोर')}
                />

                <div className="text-sm sm:text-base font-bold text-white pt-2">
                  {result.scamTypeDetected || localizeRisk(result.riskCategory)}
                </div>

                <span
                  className={`text-xs font-mono px-3 py-1 rounded-lg border font-semibold ${
                    result.aiPowered
                      ? 'text-purple-300 bg-purple-950/60 border-purple-500/40'
                      : 'text-cyan-200 bg-cyan-950/50 border-cyan-500/40'
                  }`}
                >
                  {result.modelName ||
                    (result.aiPowered ? t('common.aiPowered') : t('common.ruleBased'))}
                </span>
                {result.fallbackReason && (
                  <span className="text-[11px] font-mono text-slate-400 leading-snug">
                    {result.fallbackReason}
                  </span>
                )}
              </div>

              <div className="lg:col-span-2 min-w-0 space-y-4">
                <h3 className="text-lg sm:text-xl font-bold text-white">
                  {t('scamDetection.resultTitle')}
                </h3>
                <p className="text-sm sm:text-base text-slate-200 leading-relaxed bg-slate-900/70 p-4 rounded-xl border border-slate-800 [overflow-wrap:anywhere]">
                  {result.summary}
                </p>

                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs sm:text-sm text-slate-300 font-mono leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                  <span className="text-cyan-400 font-bold block mb-1">{t('screenshot.extractedText')}:</span>
                  {result.extractedText}
                </div>
              </div>
            </div>

            {/* Indicators */}
            <div className="space-y-4">
              <h4 className="text-sm sm:text-base font-bold uppercase tracking-wider text-slate-300">
                {t('scamDetection.indicators')} ({result.detectedIndicators.length})
              </h4>

              {result.detectedIndicators.length === 0 ? (
                <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20 p-4 text-sm text-emerald-300 flex items-center gap-2.5">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                  <span>{t('scamDetection.noIndicators')}</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {result.detectedIndicators.map((ind, i) => (
                    <DepthCard key={i} glow="rose">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-mono font-bold uppercase text-rose-400 bg-rose-950/80 px-2.5 py-1 rounded-lg border border-rose-500/30">
                          {ind.category}
                        </span>
                        <RiskBadge level={ind.severity} size="sm" />
                      </div>
                      <div className="text-sm sm:text-base font-bold text-white font-mono bg-slate-950/70 p-2.5 rounded-lg border border-slate-800 [overflow-wrap:anywhere]">
                        &ldquo;{ind.flaggedText}&rdquo;
                      </div>
                      <p className="text-xs sm:text-sm text-slate-300 mt-2.5 leading-relaxed">
                        {ind.explanation}
                      </p>
                    </DepthCard>
                  ))}
                </div>
              )}
            </div>

            {/* Recommended Safety Actions */}
            {result.recommendedActions.length > 0 && (
              <div className="space-y-3 pt-2">
                <h4 className="text-sm sm:text-base font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  <span>{t('scamDetection.actions')}</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {result.recommendedActions.map((action, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs sm:text-sm text-slate-200"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cyan-950/80 text-cyan-300 font-mono text-xs font-bold border border-cyan-500/30">
                        {i + 1}
                      </span>
                      <span className="leading-relaxed">{action}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </HolographicPanel>
      )}
    </div>
  );
};
