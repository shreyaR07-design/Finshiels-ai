import { UrlScanResult, UrlIndicator, RiskLevel } from '../types';
import { getStoredRuleSensitivity } from './storage';
import type { AppLanguage } from '../i18n/types';

export const SAMPLE_URLS = [
  {
    label: '🚨 Fake Bank KYC Phishing',
    url: 'http://sbi-online-kyc-update.xyz/login.php?ref=sms_alert',
    type: 'Critical Phishing',
  },
  {
    label: '🚨 Fake Lottery & Cashback Portal',
    url: 'http://gpay-scratch-reward99.buzz/claim-cashback.html',
    type: 'Financial Scam',
  },
  {
    label: '⚠️ Suspicious IP Direct Gateway',
    url: 'http://192.168.1.104:8080/secure-banking/verify-card',
    type: 'Suspicious IP Host',
  },
  {
    label: '✅ Legitimate Official Banking Portal',
    url: 'https://retail.onlinesbi.sbi/retail/login.htm',
    type: 'Safe Verified Official',
  },
  {
    label: '✅ Official Payment Provider',
    url: 'https://paytm.com/recharge',
    type: 'Safe Verified',
  },
];

export function getSampleUrls(lang: AppLanguage = 'en') {
  if (lang === 'kn') {
    return [
      { ...SAMPLE_URLS[0], label: '🚨 ನಕಲಿ ಬ್ಯಾಂಕ್ KYC ಫಿಶಿಂಗ್', type: 'ಗಂಭೀರ ಫಿಶಿಂಗ್' },
      { ...SAMPLE_URLS[1], label: '🚨 ನಕಲಿ ಲಾಟರಿ ಮತ್ತು ಕ್ಯಾಶ್‌ಬ್ಯಾಕ್ ಪೋರ್ಟಲ್', type: 'ಹಣಕಾಸು ವಂಚನೆ' },
      { ...SAMPLE_URLS[2], label: '⚠️ ಅನುಮಾನಾಸ್ಪದ ನೇರ IP ಗೇಟ್‌ವೇ', type: 'ಅನುಮಾನಾಸ್ಪದ IP ಹೋಸ್ಟ್' },
      { ...SAMPLE_URLS[3], label: '✅ ಅಧಿಕೃತ ಬ್ಯಾಂಕಿಂಗ್ ಪೋರ್ಟಲ್', type: 'ಸುರಕ್ಷಿತ ಅಧಿಕೃತ' },
      { ...SAMPLE_URLS[4], label: '✅ ಅಧಿಕೃತ ಪಾವತಿ ಸೇವೆ', type: 'ಸುರಕ್ಷಿತ ಪರಿಶೀಲಿತ' },
    ];
  }
  if (lang === 'hi') {
    return [
      { ...SAMPLE_URLS[0], label: '🚨 नकली बैंक KYC फ़िशिंग', type: 'गंभीर फ़िशिंग' },
      { ...SAMPLE_URLS[1], label: '🚨 नकली लॉटरी और कैशबैक पोर्टल', type: 'वित्तीय धोखाधड़ी' },
      { ...SAMPLE_URLS[2], label: '⚠️ संदिग्ध सीधा IP गेटवे', type: 'संदिग्ध IP होस्ट' },
      { ...SAMPLE_URLS[3], label: '✅ आधिकारिक बैंकिंग पोर्टल', type: 'सुरक्षित आधिकारिक' },
      { ...SAMPLE_URLS[4], label: '✅ आधिकारिक भुगतान प्रदाता', type: 'सुरक्षित सत्यापित' },
    ];
  }
  return SAMPLE_URLS;
}

const SUSPICIOUS_TLDS = ['.xyz', '.top', '.buzz', '.click', '.site', '.online', '.tk', '.ml', '.ga', '.cf', '.gq', '.icu', '.work', '.loan'];
const URL_SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'cutt.ly', 'rb.gy', 'is.gd', 'ow.ly', 'tiny.cc'];
const FINANCIAL_BRANDS = ['sbi', 'hdfc', 'icici', 'axis', 'paytm', 'phonepe', 'gpay', 'paypal', 'chase', 'wells', 'rbi'];
const DECEPTIVE_KEYWORDS = ['kyc', 'verify', 'update', 'claim', 'reward', 'cashback', 'lottery', 'bonus', 'free', 'urgent', 'blocked', 'login', 'account', 'security', 'refund'];

function hostMatchesDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function scanUrlSafety(
  inputUrl: string,
  language: AppLanguage = 'en'
): { valid: boolean; error?: string; result?: UrlScanResult } {
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  let cleanUrl = inputUrl.trim();
  if (!cleanUrl) {
    return {
      valid: false,
      error: L(
        'Please enter a URL to scan.',
        'ಸ್ಕ್ಯಾನ್ ಮಾಡಲು ದಯವಿಟ್ಟು URL ನಮೂದಿಸಿ.',
        'स्कैन करने के लिए कृपया एक URL दर्ज करें।'
      ),
    };
  }

  if (/^(javascript|data|vbscript|file):/i.test(cleanUrl)) {
    return {
      valid: false,
      error: L(
        'Unsafe non-web URI scheme detected (javascript:/data:/file:). FinShield only scans http:// and https:// web URLs.',
        'ಅಸುರಕ್ಷಿತ ವೆಬ್‌ಯೇತರ URI ಸ್ಕೀಮ್ ಪತ್ತೆಯಾಗಿದೆ. FinShield ಕೇವಲ http:// ಮತ್ತು https:// ಲಿಂಕ್‌ಗಳನ್ನು ಮಾತ್ರ ಸ್ಕ್ಯಾನ್ ಮಾಡುತ್ತದೆ.',
        'असुरक्षित गैर-वेब URI स्कीम पाई गई। FinShield केवल http:// और https:// वेब URL को स्कैन करता है।'
      ),
    };
  }

  let parsedUrl: URL;
  try {
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(cleanUrl)) {
      cleanUrl = 'http://' + cleanUrl;
    }
    parsedUrl = new URL(cleanUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return {
        valid: false,
        error: L(
          `Unsupported URL protocol "${parsedUrl.protocol}". Only http:// and https:// links are supported.`,
          `ಬೆಂಬಲವಿಲ್ಲದ URL ಪ್ರೋಟೋಕಾಲ್ "${parsedUrl.protocol}". ಕೇವಲ http:// ಮತ್ತು https:// ಲಿಂಕ್‌ಗಳು ಮಾತ್ರ ಬೆಂಬಲಿತವಾಗಿವೆ.`,
          `असमर्थित URL प्रोटोकॉल "${parsedUrl.protocol}"। केवल http:// और https:// लिंक समर्थित हैं।`
        ),
      };
    }
    if (!parsedUrl.hostname || (!parsedUrl.hostname.includes('.') && !/^(\d{1,3}\.){3}\d{1,3}$/.test(parsedUrl.hostname))) {
      return {
        valid: false,
        error: L(
          'Invalid domain name. Enter a complete web address (e.g., https://example.com).',
          'ಅಮಾನ್ಯ ಡೊಮೇನ್ ಹೆಸರು. ಸಂಪೂರ್ಣ ವೆಬ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ (ಉದಾ., https://example.com).',
          'अमान्य डोमेन नाम। पूरा वेब पता दर्ज करें (जैसे, https://example.com)।'
        ),
      };
    }
  } catch {
    return {
      valid: false,
      error: L(
        'Invalid URL format. Please enter a valid web address (e.g., https://example.com).',
        'ಅಮಾನ್ಯ URL ಸ್ವರೂಪ. ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ವೆಬ್ ವಿಳಾಸ ನಮೂದಿಸಿ (ಉದಾ., https://example.com).',
        'अमान्य URL प्रारूप। कृपया मान्य वेब पता दर्ज करें (जैसे, https://example.com)।'
      ),
    };
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  const protocol = parsedUrl.protocol.toLowerCase();
  const fullHref = parsedUrl.href.toLowerCase();

  const sensitivity = typeof localStorage !== 'undefined' ? getStoredRuleSensitivity() : 'Standard';
  const multiplier = sensitivity === 'Strict' ? 1.15 : sensitivity === 'Relaxed' ? 0.85 : 1.0;

  const indicators: UrlIndicator[] = [];
  let score = 5;

  // 1. HTTPS Protocol Check
  const isHttps = protocol === 'https:';
  if (isHttps) {
    indicators.push({
      name: L('Transport Layer Security', 'ಟ್ರಾನ್ಸ್‌ಪೋರ್ಟ್ ಲೇಯರ್ ಭದ್ರತೆ (HTTPS)', 'ट्रांसपोर्ट लेयर सुरक्षा (HTTPS)'),
      detail: L(
        'Connection uses HTTPS encryption (does not guarantee trustworthiness, but protects against MITM sniffing).',
        'ಸಂಪರ್ಕವು HTTPS ಎನ್‌ಕ್ರಿಪ್ಶನ್ ಬಳಸುತ್ತದೆ (ಇದು ವಿಶ್ವಾಸಾರ್ಹತೆಯನ್ನು ಖಾತರಿಪಡಿಸುವುದಿಲ್ಲ, ಆದರೆ ಡೇಟಾ ಕಳ್ಳತನದಿಂದ ರಕ್ಷಿಸುತ್ತದೆ).',
        'कनेक्शन HTTPS एन्क्रिप्शन का उपयोग करता है (यह विश्वसनीयता की गारंटी नहीं देता, पर ट्रैफ़िक सुरक्षित रखता है)।'
      ),
      level: 'safe',
    });
  } else {
    score += Math.round(30 * multiplier);
    indicators.push({
      name: L('Insecure Protocol (HTTP)', 'ಅಸುರಕ್ಷಿತ ಪ್ರೋಟೋಕಾಲ್ (HTTP)', 'असुरक्षित प्रोटोकॉल (HTTP)'),
      detail: L(
        'Site communicates over unencrypted plain-text HTTP. Legitimate financial institutions mandate HTTPS universally.',
        'ಸೈಟ್ ಎನ್‌ಕ್ರಿಪ್ಟ್ ಮಾಡದ HTTP ಬಳಸುತ್ತಿದೆ. ನಿಜವಾದ ಬ್ಯಾಂಕ್‌ಗಳು ಯಾವಾಗಲೂ ಸುರಕ್ಷಿತ HTTPS ಬಳಸುತ್ತವೆ.',
        'साइट अनएन्क्रिप्टेड HTTP पर चल रही है। वैध वित्तीय संस्थान हमेशा HTTPS का उपयोग करते हैं।'
      ),
      level: 'danger',
    });
  }

  // 2. Credential / Userinfo @ Spoofing & Punycode IDN Homograph Check
  if (parsedUrl.username || parsedUrl.password) {
    score += Math.round(35 * multiplier);
    indicators.push({
      name: L('URL Userinfo (@) Spoofing', 'URL "@" ವಂಚನೆ ತಂತ್ರ', 'URL "@" स्पूफ़िंग तकनीक'),
      detail: L(
        'URL contains embedded credentials before "@", a classic trick to disguise the true destination host.',
        'URL ನಲ್ಲಿ "@" ಮೊದಲು ಗುಪ್ತ ವಿವರಗಳಿವೆ; ಇದು ನಿಜವಾದ ವೆಬ್‌ಸೈಟ್ ವಿಳಾಸವನ್ನು ಮರೆಮಾಚುವ ತಂತ್ರವಾಗಿದೆ.',
        'URL में "@" से पहले छिपे क्रेडेंशियल हैं, जो असली वेबसाइट को छिपाने की क्लासिक चाल है।'
      ),
      level: 'danger',
    });
  }

  if (hostname.includes('xn--')) {
    score += Math.round(30 * multiplier);
    indicators.push({
      name: L('Punycode Homograph Domain', 'ಪ್ಯೂನಿಕೋಡ್ ನಕಲಿ ಡೊಮೇನ್', 'प्यूनिकोड नकली डोमेन'),
      detail: L(
        'Domain uses internationalized Punycode (xn--), which can visually impersonate trusted brand characters.',
        'ಡೊಮೇನ್ Punycode (xn--) ಬಳಸುತ್ತಿದೆ, ಇದು ವಿಶ್ವಾಸಾರ್ಹ ಬ್ರ್ಯಾಂಡ್ ಹೆಸರುಗಳಂತೆ ನಕಲು ಮಾಡಬಹುದು.',
        'डोमेन Punycode (xn--) का उपयोग करता है, जो विश्वसनीय ब्रांड के नाम की नकल कर सकता है।'
      ),
      level: 'danger',
    });
  }

  // 3. IP Address as Hostname
  const isIpAddress = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname);
  if (isIpAddress) {
    score += Math.round(35 * multiplier);
    indicators.push({
      name: L('Direct IP Hostname', 'ನೇರ IP ವಿಳಾಸ ಹೋಸ್ಟ್', 'सीधा IP पता होस्ट'),
      detail: L(
        'URL points directly to an IP address instead of an authenticated registered domain name.',
        'ಅಧಿಕೃತ ನೋಂದಾಯಿತ ಡೊಮೇನ್ ಬದಲು URL ನೇರವಾಗಿ IP ವಿಳಾಸವನ್ನು ಸೂಚಿಸುತ್ತದೆ.',
        'आधिकारिक पंजीकृत डोमेन के बजाय URL सीधे IP पते पर ले जाता है।'
      ),
      level: 'danger',
    });
  }

  // 4. URL Shortener Obfuscation
  if (URL_SHORTENERS.some((s) => hostMatchesDomain(hostname, s))) {
    score += Math.round(25 * multiplier);
    indicators.push({
      name: L('Obfuscated Link Shortener', 'ಮರೆಮಾಚಿದ ಸಂಕ್ಷಿಪ್ತ ಲಿಂಕ್', 'छिपा हुआ छोटा लिंक (URL Shortener)'),
      detail: L(
        'Destination is masked behind a public URL shortener; real phishing target cannot be verified without expansion.',
        'ನಿಜವಾದ ವೆಬ್ ವಿಳಾಸವನ್ನು URL ಶಾರ್ಟ್‌ನರ್ ಹಿಂದೆ ಮರೆಮಾಡಲಾಗಿದೆ; ಲಿಂಕ್ ತೆರೆಯದೆ ಅಂತಿಮ ತಾಣವನ್ನು ಪರಿಶೀಲಿಸಲಾಗುವುದಿಲ್ಲ.',
        'असली गंतव्य को URL शॉर्टनर के पीछे छिपाया गया है; इसे खोले बिना असली लक्ष्य सत्यापित नहीं किया जा सकता।'
      ),
      level: 'warning',
    });
  }

  // 5. High-Risk TLD Check
  const hasSuspiciousTld = SUSPICIOUS_TLDS.some((tld) => hostname.endsWith(tld));
  if (hasSuspiciousTld) {
    score += Math.round(25 * multiplier);
    indicators.push({
      name: L('High-Risk TLD', 'ಹೆಚ್ಚಿನ ಅಪಾಯದ ಡೊಮೇನ್ ವಿಸ್ತರಣೆ (TLD)', 'उच्च जोखिम वाला डोमेन एक्सटेंशन (TLD)'),
      detail: L(
        'Domain uses a low-cost, disposable top-level domain frequently associated with automated phishing campaigns.',
        'ಈ ಡೊಮೇನ್ ಫಿಶಿಂಗ್ ದಾಳಿಗಳಲ್ಲಿ ಹೆಚ್ಚಾಗಿ ಬಳಸುವ ಅಗ್ಗದ ವಿಸ್ತರಣೆಯನ್ನು (.xyz/.top/.buzz ಇತ್ಯಾದಿ) ಹೊಂದಿದೆ.',
        'यह डोमेन अक्सर फ़िशिंग अभियानों में उपयोग होने वाले अस्थायी एक्सटेंशन का उपयोग करता है।'
      ),
      level: 'warning',
    });
  }

  // 6. Brand Impersonation / Typosquatting in Hostname
  let brandDetected: string | undefined;
  for (const brand of FINANCIAL_BRANDS) {
    if (hostname.includes(brand)) {
      const isOfficial =
        (brand === 'sbi' && (hostMatchesDomain(hostname, 'sbi.co.in') || hostMatchesDomain(hostname, 'onlinesbi.sbi'))) ||
        (brand === 'paytm' && hostMatchesDomain(hostname, 'paytm.com')) ||
        (brand === 'phonepe' && hostMatchesDomain(hostname, 'phonepe.com')) ||
        (brand === 'hdfc' && (hostMatchesDomain(hostname, 'hdfcbank.com') || hostMatchesDomain(hostname, 'hdfc.com'))) ||
        (brand === 'icici' && hostMatchesDomain(hostname, 'icicibank.com')) ||
        (brand === 'axis' && hostMatchesDomain(hostname, 'axisbank.com')) ||
        (brand === 'rbi' && hostMatchesDomain(hostname, 'rbi.org.in')) ||
        (brand === 'gpay' && hostMatchesDomain(hostname, 'pay.google.com')) ||
        (brand === 'chase' && hostMatchesDomain(hostname, 'chase.com')) ||
        (brand === 'wells' && hostMatchesDomain(hostname, 'wellsfargo.com')) ||
        (brand === 'paypal' && hostMatchesDomain(hostname, 'paypal.com'));

      if (!isOfficial) {
        brandDetected = brand.toUpperCase();
        score += Math.round(35 * multiplier);
        indicators.push({
          name: L(
            `Brand Impersonation (${brand.toUpperCase()})`,
            `ಬ್ರ್ಯಾಂಡ್ ನಕಲು (${brand.toUpperCase()})`,
            `ब्रांड की नकल (${brand.toUpperCase()})`
          ),
          detail: L(
            `Contains brand token "${brand.toUpperCase()}" inside an unauthorized third-party host string.`,
            `ಅನಧಿಕೃತ ಮೂರನೇ ವ್ಯಕ್ತಿಯ ಡೊಮೇನ್ ಒಳಗೆ "${brand.toUpperCase()}" ಬ್ರ್ಯಾಂಡ್ ಹೆಸರನ್ನು ಬಳಸಲಾಗಿದೆ.`,
            `अनधिकृत तृतीय-पक्ष डोमेन में "${brand.toUpperCase()}" ब्रांड नाम का उपयोग किया गया है।`
          ),
          level: 'danger',
        });
        break;
      }
    }
  }

  // 7. Deceptive Keywords
  const foundKeywords = DECEPTIVE_KEYWORDS.filter((k) => fullHref.includes(k));
  if (foundKeywords.length > 0) {
    const keywordScore = Math.min(foundKeywords.length * 10, 25);
    score += Math.round(keywordScore * multiplier);
    indicators.push({
      name: L('Deceptive Action Keywords', 'ವಂಚನೆಯ ಕ್ರಿಯಾ ಕೀವರ್ಡ್‌ಗಳು', 'भ्रामक कार्रवाई कीवर्ड'),
      detail: L(
        `Found high-urgency keywords (${foundKeywords.slice(0, 3).join(', ')}) targeting credentials or fake rewards.`,
        `ಪಾಸ್‌ವರ್ಡ್ ಕದಿಯುವ ಅಥವಾ ನಕಲಿ ಬಹುಮಾನದ ಆಮಿಷ ತೋರುವ ಪದಗಳು ಪತ್ತೆಯಾಗಿವೆ (${foundKeywords.slice(0, 3).join(', ')}).`,
        `क्रेडेंशियल चुराने या नकली इनाम का लालच देने वाले शब्द मिले (${foundKeywords.slice(0, 3).join(', ')})।`
      ),
      level: foundKeywords.length > 1 ? 'danger' : 'warning',
    });
  }

  // 8. Excessive Subdomain Depth or Hyphen Stuffing
  const subdomains = hostname.split('.');
  if (subdomains.length > 3) {
    score += Math.round(15 * multiplier);
    indicators.push({
      name: L('Excessive Subdomain Depth', 'ಅತಿಯಾದ ಸಬ್‌ಡೊಮೇನ್ ಪದರಗಳು', 'अत्यधिक सबडोमेन स्तर'),
      detail: L(
        `Hostname contains ${subdomains.length} segments, commonly used in masquerading subdomains.`,
        `ಹೋಸ್ಟ್ ಹೆಸರು ${subdomains.length} ಭಾಗಗಳನ್ನು ಹೊಂದಿದೆ; ಇದನ್ನು ನಕಲಿ ವೆಬ್‌ಸೈಟ್ ತೋರಿಸಲು ಬಳಸಲಾಗುತ್ತದೆ.`,
        `होस्ट नाम में ${subdomains.length} भाग हैं, जिनका उपयोग अक्सर नकली डोमेन छिपाने के लिए होता है।`
      ),
      level: 'warning',
    });
  }
  const hyphenCount = (hostname.match(/-/g) || []).length;
  if (hyphenCount >= 2) {
    score += Math.round(15 * multiplier);
    indicators.push({
      name: L('Hyphen-Loaded Domain Name', 'ಹೆಚ್ಚು ಹೈಫನ್ (-) ಇರುವ ಡೊಮೇನ್', 'अधिक हाइफ़न (-) वाला डोमेन नाम'),
      detail: L(
        `Hostname contains ${hyphenCount} hyphens, a technique often used to disguise fake lookalike domains.`,
        `ಡೊಮೇನ್‌ನಲ್ಲಿ ${hyphenCount} ಹೈಫನ್‌ಗಳಿವೆ; ಅಧಿಕೃತ ಸೈಟ್‌ನಂತೆ ಕಾಣಿಸಲು ವಂಚಕರು ಇದನ್ನು ಬಳಸುತ್ತಾರೆ.`,
        `डोमेन में ${hyphenCount} हाइफ़न हैं, जो असली जैसी दिखने वाली नकली वेबसाइट बनाने का तरीका है।`
      ),
      level: 'warning',
    });
  }

  const finalScore = Math.min(Math.max(score, 5), 98);

  let riskCategory: RiskLevel = 'Low';
  if (finalScore >= 75 || indicators.some((i) => i.level === 'danger')) {
    riskCategory = 'Critical';
  } else if (finalScore >= 50) {
    riskCategory = 'High';
  } else if (finalScore >= 25) {
    riskCategory = 'Medium';
  }

  const recommendedActions: string[] = [];
  if (riskCategory === 'Critical' || riskCategory === 'High') {
    recommendedActions.push(
      L(
        'DO NOT enter any banking login, UPI PIN, OTP, or credit card numbers on this destination.',
        'ಈ ವೆಬ್‌ಸೈಟ್‌ನಲ್ಲಿ ಯಾವುದೇ ಬ್ಯಾಂಕ್ ಲಾಗಿನ್, UPI PIN, OTP ಅಥವಾ ಕಾರ್ಡ್ ಸಂಖ್ಯೆಗಳನ್ನು ನಮೂದಿಸಬೇಡಿ.',
        'इस वेबसाइट पर कोई भी बैंकिंग लॉगिन, UPI PIN, OTP या कार्ड नंबर दर्ज न करें।'
      )
    );
    recommendedActions.push(
      L(
        'Close the browser tab immediately and avoid downloading any files (.apk, .exe, or profile configurations).',
        'ತಕ್ಷಣ ಬ್ರೌಸರ್ ಟ್ಯಾಬ್ ಮುಚ್ಚಿ ಮತ್ತು ಯಾವುದೇ ಫೈಲ್‌ಗಳನ್ನು (.apk, .exe) ಡೌನ್‌ಲೋಡ್ ಮಾಡಬೇಡಿ.',
        'तुरंत ब्राउज़र टैब बंद करें और कोई भी फ़ाइल (.apk, .exe) डाउनलोड न करें।'
      )
    );
    recommendedActions.push(
      L(
        'If you already visited and submitted credentials, change your banking passwords and notify your bank immediately.',
        'ನೀವು ಈಗಾಗಲೇ ವಿವರಗಳನ್ನು ಸಲ್ಲಿಸಿದ್ದರೆ, ತಕ್ಷಣ ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಪಾಸ್‌ವರ್ಡ್ ಬದಲಾಯಿಸಿ ಮತ್ತು ಬ್ಯಾಂಕ್‌ಗೆ ತಿಳಿಸಿ.',
        'यदि आप पहले ही विवरण दर्ज कर चुके हैं, तो तुरंत अपने बैंकिंग पासवर्ड बदलें और बैंक को सूचित करें।'
      )
    );
  } else if (riskCategory === 'Medium') {
    recommendedActions.push(
      L(
        'Proceed with caution: double check the exact domain spelling in your browser address bar.',
        'ಎಚ್ಚರಿಕೆಯಿಂದ ಮುಂದುವರಿಯಿರಿ: ಬ್ರೌಸರ್ ವಿಳಾಸ ಪಟ್ಟಿಯಲ್ಲಿ ಡೊಮೇನ್ ಕಾಗುಣಿತವನ್ನು ಎರಡು ಬಾರಿ ಪರಿಶೀಲಿಸಿ.',
        'सावधानी से आगे बढ़ें: अपने ब्राउज़र एड्रेस बार में डोमेन की वर्तनी ध्यान से जांचें।'
      )
    );
    recommendedActions.push(
      L(
        'Never trust financial links received via unverified SMS or WhatsApp chats.',
        'ಪರಿಶೀಲಿಸದ SMS ಅಥವಾ WhatsApp ಚಾಟ್‌ಗಳಲ್ಲಿ ಬರುವ ಹಣಕಾಸು ಲಿಂಕ್‌ಗಳನ್ನು ಎಂದಿಗೂ ನಂಬಬೇಡಿ.',
        'असत्यापित SMS या WhatsApp चैट में आने वाले वित्तीय लिंक पर कभी भरोसा न करें।'
      )
    );
  } else {
    recommendedActions.push(
      L(
        'No immediate structural or brand-spoofing red flags detected in URL syntax.',
        'URL ಸ್ವರೂಪದಲ್ಲಿ ತಕ್ಷಣದ ತಾಂತ್ರಿಕ ಅಥವಾ ಬ್ರ್ಯಾಂಡ್-ನಕಲು ಅಪಾಯಗಳು ಪತ್ತೆಯಾಗಿಲ್ಲ.',
        'URL संरचना में कोई तत्काल तकनीकी या ब्रांड नकल का संकेत नहीं मिला।'
      )
    );
    recommendedActions.push(
      L(
        'Always ensure the website SSL certificate matches the authentic organization before logging in.',
        'ಲಾಗಿನ್ ಆಗುವ ಮೊದಲು ವೆಬ್‌ಸೈಟ್‌ನ SSL ಪ್ರಮಾಣಪತ್ರವು ಅಧಿಕೃತ ಸಂಸ್ಥೆಗೆ ಸೇರಿದೆಯೇ ಎಂದು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.',
        'लॉगिन करने से पहले हमेशा सुनिश्चित करें कि वेबसाइट का SSL प्रमाणपत्र असली संगठन का ही है।'
      )
    );
  }

  return {
    valid: true,
    result: {
      url: inputUrl.trim(),
      domain: hostname,
      isHttps,
      hasIpHost: isIpAddress,
      suspiciousTld: hasSuspiciousTld,
      brandImpersonation: brandDetected,
      riskScore: finalScore,
      riskCategory,
      indicators,
      recommendedActions,
      scannedAt: new Date().toISOString(),
      safeToVisit: riskCategory === 'Low',
    },
  };
}
