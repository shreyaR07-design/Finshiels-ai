export type RiskLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export type ScamClassification = 'Safe' | 'Suspicious' | 'High Risk';

export type ScamIndicatorCategory =
  | 'Suspicious Words'
  | 'Urgency Tactics'
  | 'Fake Rewards'
  | 'Impersonation'
  | 'Payment Requests';

export interface ScamIndicator {
  category: ScamIndicatorCategory | string;
  flaggedText: string;
  explanation: string;
  severity: RiskLevel;
}

export interface ScamAnalysisResult {
  classification: ScamClassification;
  riskCategory: RiskLevel;
  riskScore: number;
  summary: string;
  detectedIndicators: ScamIndicator[];
  suspiciousKeywords?: string[];
  recommendedActions: string[];
  safeToEngage: boolean;
  scamTypeDetected: string;
  aiPowered?: boolean;
  analysisMode?: 'ai' | 'rule-based';
  modelName?: string;
  fallbackReason?: string;
  timestamp: string;
  sourceText?: string;
  extractedText?: string;
}

export type RuleSensitivity = 'Relaxed' | 'Standard' | 'Strict';

export interface AnalystFeedbackItem {
  id: string;
  rule: string;
  type: 'True Positive' | 'False Positive';
  comment: string;
  timestamp: string;
}

export interface ScamScanHistoryEntry {
  id: string;
  channel: string;
  messageText: string;
  result: ScamAnalysisResult;
  scannedAt: string;
}

export interface TransactionRecord {
  id: string;
  timestamp: string;
  accountId: string;
  recipientId: string;
  amount: number;
  currency: string;
  type: 'P2P_TRANSFER' | 'CARD_PURCHASE' | 'UPI_COLLECT' | 'CRYPTO_EXCHANGE' | 'ATM_WITHDRAWAL' | 'ONLINE_GATEWAY';
  status: 'COMPLETED' | 'FLAGGED' | 'BLOCKED' | 'PENDING';
  riskScore: number;
  riskLevel: RiskLevel;
  riskFactors: string[];
  flagged: boolean;
  deviceCity?: string;
}

export interface TransactionAnalysisSummary {
  datasetName: string;
  totalTransactions: number;
  flaggedCount: number;
  totalFlaggedAmount: number;
  totalVolume: number;
  avgRiskScore: number;
  riskDistribution: {
    Low: number;
    Medium: number;
    High: number;
    Critical: number;
  };
  anomaliesDetected: {
    type: string;
    count: number;
    description: string;
  }[];
  records: TransactionRecord[];
}

export interface UrlIndicator {
  name: string;
  detail: string;
  level: 'safe' | 'warning' | 'danger';
}

export interface UrlScanResult {
  url: string;
  domain: string;
  isHttps: boolean;
  hasIpHost: boolean;
  suspiciousTld: boolean;
  brandImpersonation?: string;
  riskScore: number;
  riskCategory: RiskLevel;
  indicators: UrlIndicator[];
  recommendedActions: string[];
  scannedAt: string;
  safeToVisit: boolean;
}

export interface UpiSafetyCheck {
  riskCategory: RiskLevel;
  riskScore: number;
  isCollectRequestScam: boolean;
  signalsFound: {
    title: string;
    detail: string;
    criticality: RiskLevel;
  }[];
  verificationSteps: string[];
  ruleViolations: string[];
  guidance: string;
}

export interface UpiScenario {
  id: string;
  title: string;
  category: string;
  promptText: string;
  attackerTechnique: string;
  warningSigns: string[];
  explanation: string;
  safeAction: string;
}

export interface ScreenshotAnalysisResult {
  extractedText: string;
  riskCategory: RiskLevel;
  riskScore: number;
  summary: string;
  detectedIndicators: ScamIndicator[];
  recommendedActions: string[];
  aiPowered?: boolean;
  analysisMode?: 'ai' | 'rule-based';
  modelName?: string;
  fallbackReason?: string;
  extractedViaOcr: boolean;
  scamTypeDetected?: string;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  aiPowered?: boolean;
  analysisMode?: 'ai' | 'rule-based';
  modelName?: string;
  fallbackReason?: string;
}

export interface IncidentNote {
  id: string;
  text: string;
  createdAt: string;
  author: string;
}

export interface IncidentRecord {
  id: string;
  caseNumber: string;
  title: string;
  source:
    | 'Message Scanner'
    | 'Transaction CSV'
    | 'URL Scanner'
    | 'UPI Assistant'
    | 'Screenshot OCR'
    | 'Manual Report'
    | 'FinShield Secure Pay'
    | 'SMS'
    | 'Email'
    | 'WhatsApp Message'
    | 'Payment Request'
    | 'Voice Call / Audio'
    | 'Telegram / Other';
  riskLevel: RiskLevel;
  riskScore: number;
  status: 'Scanned' | 'Reported' | 'New' | 'Under Review' | 'Resolved' | 'False Positive';
  senderName?: string;
  senderContact?: string;
  userId?: string;
  suspectedAmount?: number;
  caseReport?: DualCsvCaseDraftSummary;
  summary: string;
  rawDataSnippet: string;
  detectedIndicators: string[];
  recommendedActions: string[];
  notes: IncidentNote[];
  createdAt: string;
  updatedAt: string;
}

export interface SimulatorOption {
  id: string;
  label: string;
  isCorrect: boolean;
  feedback: string;
  riskImpact: 'Safe' | 'Compromised' | 'High Risk';
}

export interface SimulatorScenario {
  id: string;
  title: string;
  category: 'UPI Fraud' | 'Phishing Message' | 'Impersonation Call' | 'Investment Ponzi' | 'Fake Delivery Link';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  scenarioText: string;
  senderInfo: string;
  metadata: {
    channel: string;
    claimedEntity: string;
    urgencyTime: string;
  };
  options: SimulatorOption[];
  lessonOutcome: string;
  keyRule: string;
}

export interface ModelBenchmark {
  evaluated: boolean;
  datasetName: string;
  sampleSize: number;
  evaluatedAt: string;
  precision: number;
  recall: number;
  f1Score: number;
  falsePositiveRate: number;
  confusionMatrix: {
    truePositives: number;
    falsePositives: number;
    trueNegatives: number;
    falseNegatives: number;
  };
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  level: RiskLevel | 'Info';
  timestamp: string;
  read: boolean;
  linkModule?: string;
}

export interface AiStatusInfo {
  aiAvailable: boolean;
  provider?: string;
  model: string;
  ruleBasedReady?: boolean;
  localOcrReady?: boolean;
  reason?: string;
}

export type SecurePayRiskVerdict = 'Low Risk' | 'Suspicious' | 'High Risk';

export type PaymentLifecycleStatus =
  | 'Created'
  | 'Risk Check Completed'
  | 'Awaiting Payment'
  | 'Pending Verification'
  | 'Successful'
  | 'Failed'
  | 'Cancelled';

export type PaymentMethodType =
  | 'UPI QR'
  | 'Cashfree Secure Checkout'
  | 'Mobile UPI Intent'
  | 'Mobile Handoff'
  | 'Manual UTR Record';

export interface PaymentRecord {
  id: string;
  recipientUpiId: string;
  recipientName?: string;
  amount: number;
  currency: 'INR';
  paymentNote?: string;
  transactionRef?: string;
  riskScore: number;
  riskClassification: SecurePayRiskVerdict;
  paymentMethod: PaymentMethodType;
  providerOrderId?: string;
  cfOrderId?: string;
  cfPaymentId?: string;
  providerPaymentMethod?: string;
  paymentStatus: PaymentLifecycleStatus;
  statusMessage?: string;
  utrRef?: string;
  serverVerified: boolean;
  webhookVerified: boolean;
  webhookEventType?: string;
  createdAt: string;
  updatedAt: string;
}

export type SecurePayTransactionStatus = PaymentLifecycleStatus;

export type MobileHandoffStatus =
  | 'awaiting_open'
  | 'awaiting_scan'
  | 'mobile_opened'
  | 'app_launched'
  | 'completed_unverified'
  | 'failed'
  | 'cancelled';

export interface MobileHandoffSession {
  handoffId: string;
  upiId: string;
  effectiveVpa: string;
  inputType: 'vpa' | 'mobile';
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef?: string;
  verdict: SecurePayRiskVerdict;
  riskScore: number;
  status: MobileHandoffStatus;
  selectedApp?: string;
  utrRef?: string;
  statusMessage?: string;
  handoffUrl: string;
  singleUseConsumed?: boolean;
  claimedAt?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export type DirectUpiIntentStatus =
  | 'intent_prepared'
  | 'app_launched'
  | 'returned_unconfirmed'
  | 'user_confirmed_paid'
  | 'failed'
  | 'cancelled';

export interface DirectUpiIntentSession {
  intentId: string;
  upiId: string;
  effectiveVpa: string;
  inputType: 'vpa' | 'mobile';
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef: string;
  verdict: SecurePayRiskVerdict;
  riskScore: number;
  selectedApp: string;
  intentUri: string;
  status: DirectUpiIntentStatus;
  gatewayVerified: false;
  utrRef?: string;
  statusMessage?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface UpiQrParsedDetails {
  rawUri: string;
  upiId: string;
  inputType?: 'vpa' | 'mobile';
  recipientName?: string;
  amount?: string;
  currency?: string;
  transactionNote?: string;
  merchantCode?: string;
  transactionRef?: string;
  mode?: string;
  source: 'qr_camera' | 'qr_image' | 'qr_uri' | 'manual';
  isVerifiedQrFormat: boolean;
}

export interface UpiWarningItem {
  category: string;
  title: string;
  explanation: string;
  severity: RiskLevel;
  evidenceSource: 'Fraud Database' | 'Pattern Analysis' | 'AI Risk Estimate';
}

export interface UpiFraudDatabaseEntry {
  upiId: string;
  reportCount: number;
  category: string;
  reportedReason: string;
  lastReported: string;
  severity: RiskLevel;
}

export interface UpiScoreBreakdownEntry {
  factor: string;
  points: number;
  reason: string;
  source: 'Baseline Uncertainty' | 'Fraud Database' | 'Pattern Analysis' | 'AI Risk Estimate';
}

export interface UpiPaymentRiskAnalysis {
  upiId: string;
  effectiveVpa?: string;
  inputType?: 'vpa' | 'mobile';
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef?: string;
  riskScore: number;
  riskCategory: RiskLevel;
  verdict: SecurePayRiskVerdict;
  paymentBlocked: boolean;
  databaseMatch: {
    matched: boolean;
    matchType?: 'exact' | 'keyword_pattern';
    reportCount?: number;
    reportedReason?: string;
    lastReported?: string;
  };
  verifiedFacts: string[];
  verifiedInformation: string[];
  unverifiedInformation: string[];
  scoreBreakdown: UpiScoreBreakdownEntry[];
  warnings: UpiWarningItem[];
  aiSummary: string;
  recommendedActions: string[];
  aiPowered: boolean;
  analysisMode?: 'ai' | 'rule-based';
  modelName?: string;
  fallbackReason?: string;
  unreportedDisclaimer: string;
  analyzedAt: string;
}

export interface SecurePayTransactionRecord {
  id: string;
  utrOrTxnId: string;
  upiId: string;
  recipientName?: string;
  amount: number;
  currency: string;
  transactionNote?: string;
  transactionRef?: string;
  status: SecurePayTransactionStatus;
  providerMode:
    | 'UPI App Intent (External)'
    | 'Mobile Handoff UPI Intent (External)'
    | 'External UPI QR (Unverified)'
    | 'Demo Sandbox Provider'
    | 'Manual UTR Record'
    | 'Cashfree Test Gateway';
  riskScore: number;
  verdict: SecurePayRiskVerdict;
  providerMessage: string;
  isDemo: boolean;
  cashfreeOrderId?: string;
  cfOrderId?: string;
  cfPaymentId?: string;
  paymentMethod?: string;
  backendVerified?: boolean;
  webhookVerified?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CashfreeConfigStatus {
  configured: boolean;
  environment: 'sandbox' | 'production';
  missingVars?: string[];
  webhookSecretConfigured?: boolean;
}

export interface CashfreeCreateOrderResponse {
  paymentRecordId?: string;
  orderId: string;
  cfOrderId: string;
  paymentSessionId: string;
  payment_session_id?: string;
  orderStatus: string;
  amount: number;
  currency: 'INR';
  environment: 'sandbox' | 'production';
}

export interface CashfreeVerifyOrderResponse {
  paymentRecordId?: string;
  orderId: string;
  cfOrderId: string;
  upiId?: string;
  recipientName?: string;
  transactionNote?: string;
  status: PaymentLifecycleStatus;
  cashfreeOrderStatus: string;
  cfPaymentId?: string;
  paymentMethod?: string;
  paymentMessage: string;
  amount: number;
  currency: string;
  serverVerified?: boolean;
  webhookVerified: boolean;
  webhookEventType?: string;
  verifiedAt: string;
  environment: 'sandbox' | 'production';
}

export interface CashfreeServerTransaction {
  orderId: string;
  cfOrderId?: string;
  amount: number;
  currency: 'INR';
  upiId: string;
  recipientName?: string;
  transactionNote?: string;
  status: PaymentLifecycleStatus;
  cashfreeOrderStatus: string;
  cfPaymentId?: string;
  paymentMethod?: string;
  paymentMessage: string;
  serverVerified: boolean;
  webhookVerified: boolean;
  webhookEventType?: string;
  createdAt: string;
  updatedAt: string;
}

export type ComplaintStatus =
  | 'Pending'
  | 'Submitted'
  | 'Under Review'
  | 'In Progress'
  | 'Resolved'
  | 'Rejected';

export type SupportRequestStatus =
  | 'Pending'
  | 'Submitted'
  | 'Under Review'
  | 'In Progress'
  | 'Resolved';

export interface HelpCenterSessionInfo {
  userId: string;
  isAuthenticated: boolean;
  email?: string;
  displayName?: string;
  role?: 'user' | 'admin';
}

export interface HelpCenterComplaint {
  id: string;
  referenceId: string;
  title: string;
  category: string;
  description: string;
  hasAttachment: boolean;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentSize?: number;
  attachmentDataUrl?: string;
  status: ComplaintStatus;
  createdAt: string;
  updatedAt: string;
}

export interface HelpCenterReview {
  id: string;
  authorLabel: string;
  rating: number;
  reviewText: string;
  suggestions?: string;
  createdAt: string;
}

export interface HelpCenterReviewSummary {
  totalCount: number;
  averageRating: number | null;
}

export interface HelpCenterSupportRequest {
  id: string;
  ticketId: string;
  category: string;
  subject: string;
  description: string;
  contactEmail?: string;
  status: SupportRequestStatus;
  createdAt: string;
  updatedAt: string;
}

export type VideoScamCategory =
  | 'UPI and payment fraud awareness'
  | 'WhatsApp scams and OTP fraud'
  | 'Phishing links and fake websites'
  | 'Fake job and internship scams'
  | 'Digital arrest and fake police scams'
  | 'Online investment and trading scams'
  | 'Fake loan apps and banking fraud'
  | 'QR code and payment screenshot scams'
  | 'Lottery and prize scams'
  | 'Social media impersonation and account hacking';

export type VideoLanguage = 'English' | 'Hindi' | 'Bilingual' | 'Gujarati';

export interface VideoQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface ScamAwarenessVideo {
  id: string;
  youtubeId: string;
  videoUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
  title: string;
  sourceChannel: string;
  sourceBadge: string;
  category: VideoScamCategory;
  language: VideoLanguage;
  duration: string;
  scamExplanation: string;
  warningSigns: string[];
  preventionTips: string[];
  quiz: VideoQuizQuestion[];
}

export interface ExternalCyberVideoResult {
  youtubeId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  videoUrl: string;
  embedUrl: string;
  publishedAt?: string;
  description?: string;
}

export interface VideoSearchResponse {
  videos: ScamAwarenessVideo[];
  externalResults: ExternalCyberVideoResult[];
  youtubeApiConfigured: boolean;
  rejectedCount: number;
}

export interface VideoUserProgressRecord {
  videoId: string;
  watched: boolean;
  watchedAt?: string;
  quizScore?: number;
  quizTotal?: number;
  quizBestScore?: number;
  quizAnswers?: number[];
  updatedAt: string;
}

export interface VideoLibraryProgressSummary {
  totalVideos: number;
  watchedCount: number;
  quizzesCompleted: number;
  quizzesPassed: number;
  averageQuizPercent: number | null;
}

export interface VideoAvailabilityStatus {
  youtubeId: string;
  available: boolean;
  title?: string;
  authorName?: string;
  thumbnailUrl?: string;
  reason?: string;
}

// =============================================================================
// Cybercrime Incident Reporting & Anonymised Community Awareness Types
// =============================================================================

export type CybercrimeIncidentType =
  | 'UPI and QR code scams'
  | 'Phishing and fake websites'
  | 'OTP and banking fraud'
  | 'WhatsApp and social media scams'
  | 'Online shopping fraud'
  | 'Identity theft'
  | 'Investment and job scams'
  | 'Cyberbullying and online safety'
  | 'AI-generated scams and deepfakes'
  | 'Other Financial Cyber Fraud';

export interface CybercrimeReportDraft {
  rowNumber?: number;
  incidentType: string;
  incidentDateTime: string;
  suspectedAmount: string;
  transactionRef: string;
  suspectedContact: string;
  description: string;
  warnings?: string[];
}

export interface CsvReportParseResponse {
  fileName: string;
  totalRowsParsed: number;
  detectedColumns: string[];
  warnings: string[];
  reports: CybercrimeReportDraft[];
}

export interface AnonymizedPatternPreview {
  incidentType: string;
  timeframeLabel: string;
  amountBand: string;
  anonymizedIndicator: string;
  anonymizedSummary: string;
  redactedFieldsCount: number;
  redactionNotes: string[];
}

export interface CommunityAwarenessReport {
  id: string;
  incidentType: string;
  timeframeLabel: string;
  amountBand: string;
  anonymizedIndicator: string;
  anonymizedSummary: string;
  redactionNotes: string[];
  createdAt: string;
}

// =============================================================================
// Real-Time Protection Module Types
// =============================================================================

export type ProtectionMasterStatus = 'active' | 'paused';

export type ProtectionChannel = 'sms' | 'gmail' | 'whatsapp' | 'browser_url' | 'upi';

export type IntegrationSourceId = 'android' | 'gmail' | 'chrome' | 'browser_notifications';

export type IntegrationConnectionStatus =
  | 'connected'
  | 'paused'
  | 'not_connected'
  | 'permission_denied';

export type ThreatClassification = 'Safe' | 'Suspicious' | 'High Risk';

export interface ProtectionIntegrationState {
  id: IntegrationSourceId;
  name: string;
  status: IntegrationConnectionStatus;
  consentGranted: boolean;
  permissions: string[];
  channelsSupported: ProtectionChannel[];
  accountLabel?: string;
  tokenPrefix?: string;
  connectedAt?: string;
  lastHeartbeatAt?: string;
  lastEventAt?: string;
  eventsProcessed: number;
}

export interface ProtectionSettingsState {
  masterStatus: ProtectionMasterStatus;
  smsEnabled: boolean;
  gmailEnabled: boolean;
  whatsappEnabled: boolean;
  urlEnabled: boolean;
  upiEnabled: boolean;
  updatedAt: string;
}

export interface RealTimeThreatEvent {
  id: string;
  channel: ProtectionChannel;
  integrationSource: IntegrationSourceId;
  senderOrSource: string;
  subjectOrTarget: string;
  contentSnippet: string;
  classification: ThreatClassification;
  riskScore: number;
  indicators: string[];
  explanation: string;
  recommendedAction: string;
  detectedAt: string;
}

export interface ProtectionNotificationItem {
  id: string;
  eventId?: string;
  channel: ProtectionChannel;
  classification: ThreatClassification;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface ProtectionDashboardState {
  settings: ProtectionSettingsState;
  integrations: ProtectionIntegrationState[];
  recentEvents: RealTimeThreatEvent[];
  notifications: ProtectionNotificationItem[];
  stats: {
    totalScanned: number;
    safeCount: number;
    suspiciousCount: number;
    highRiskCount: number;
    unreadNotifications: number;
  };
}

export interface GmailScanMessageInput {
  messageId: string;
  threadId?: string;
  from: string;
  subject: string;
  snippet: string;
  date?: string;
  urls?: string[];
}

export interface DualCsvSuspiciousTransaction {
  transactionId: string;
  timestamp: string;
  accountId: string;
  recipientId: string;
  upiId?: string;
  utrRef?: string;
  bankChannel?: string;
  amount: number;
  type: string;
  status: string;
  riskScore: number;
  riskLevel: RiskLevel;
  fraudIndicators: string[];
  supportingEvidence: string[];
  matchedSupportingRow?: boolean;
}

export interface DualCsvCaseDraftSummary {
  batchFingerprint?: string;
  suspectedFileName: string;
  supportingFileName?: string;
  totalTransactionsReviewed: number;
  suspiciousCount: number;
  suspectedFraudAmount: number;
  dateRangeLabel: string;
  transactionIds: string[];
  timestamps: string[];
  paymentReferences: string[];
  fraudIndicators: string[];
  supportingEvidence: string[];
  suspiciousTransactions: DualCsvSuspiciousTransaction[];
  complainantNote: string;
  reportText: string;
  portalSubmissionStatus?: 'Ready for Official Submission' | 'Complaint Successfully Submitted';
  portalReferenceNumber?: string;
  portalSubmittedAt?: string;
}

export type TransactionFraudCaseStatus =
  | 'Prepared for Portal Filing'
  | 'Report Downloaded'
  | 'Submitted on Portal by User';

export interface TransactionFraudCaseRecord extends DualCsvCaseDraftSummary {
  id: string;
  caseRef: string;
  status: TransactionFraudCaseStatus;
  createdAt: string;
}

// =============================================================================
// Cybersecurity Case Management System Types (CybersecurityCases DB Entity)
// =============================================================================

export type CybersecurityCaseStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Investigation in Progress'
  | 'Resolved'
  | 'Rejected';

export type CybersecuritySeverityLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export interface CybersecurityCaseUpdate {
  id: string;
  status: CybersecurityCaseStatus;
  message: string;
  author: string;
  createdAt: string;
}

export interface CybersecurityCaseRecord {
  id: string;
  caseId: string;
  userId: string;
  reporterName: string;
  reporterEmail: string;
  caseTitle: string;
  incidentType: string;
  description: string;
  hasEvidence: boolean;
  evidenceName?: string;
  evidenceMime?: string;
  evidenceSize?: number;
  evidenceDataUrl?: string;
  evidenceNotes?: string;
  submittedAt: string;
  severityLevel: CybersecuritySeverityLevel;
  caseStatus: CybersecurityCaseStatus;
  assignedOfficer?: string;
  updates: CybersecurityCaseUpdate[];
  updatedAt: string;
}

export interface CybersecurityAdminAuthStatus {
  isAdmin: boolean;
  mode: 'env' | 'claimed' | 'unclaimed';
}

