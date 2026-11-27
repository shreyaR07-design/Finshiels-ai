import { UrlScanResult, UrlIndicator, RiskLevel } from '../types';
import { getStoredRuleSensitivity } from './storage';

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

const SUSPICIOUS_TLDS = ['.xyz', '.top', '.buzz', '.click', '.site', '.online', '.tk', '.ml', '.ga', '.cf', '.gq', '.icu', '.work', '.loan'];
const URL_SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'cutt.ly', 'rb.gy', 'is.gd', 'ow.ly', 'tiny.cc'];
const FINANCIAL_BRANDS = ['sbi', 'hdfc', 'icici', 'axis', 'paytm', 'phonepe', 'gpay', 'paypal', 'chase', 'wells', 'rbi'];
const DECEPTIVE_KEYWORDS = ['kyc', 'verify', 'update', 'claim', 'reward', 'cashback', 'lottery', 'bonus', 'free', 'urgent', 'blocked', 'login', 'account', 'security', 'refund'];

function hostMatchesDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function scanUrlSafety(inputUrl: string): { valid: boolean; error?: string; result?: UrlScanResult } {
  let cleanUrl = inputUrl.trim();
  if (!cleanUrl) {
    return { valid: false, error: 'Please enter a URL to scan.' };
  }

  if (/^(javascript|data|vbscript|file):/i.test(cleanUrl)) {
    return {
      valid: false,
      error: 'Unsafe non-web URI scheme detected (javascript:/data:/file:). FinShield only scans http:// and https:// web URLs.',
    };
  }

  // Prepend protocol if missing for parsing
  let parsedUrl: URL;
  try {
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(cleanUrl)) {
      cleanUrl = 'http://' + cleanUrl;
    }
    parsedUrl = new URL(cleanUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return {
        valid: false,
        error: `Unsupported URL protocol "${parsedUrl.protocol}". Only http:// and https:// links are supported.`,
      };
    }
    if (!parsedUrl.hostname || (!parsedUrl.hostname.includes('.') && !/^(\d{1,3}\.){3}\d{1,3}$/.test(parsedUrl.hostname))) {
      return {
        valid: false,
        error: 'Invalid domain name. Enter a complete web address (e.g., https://example.com).',
      };
    }
  } catch {
    return { valid: false, error: 'Invalid URL format. Please enter a valid web address (e.g., https://example.com).' };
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
      name: 'Transport Layer Security',
      detail: 'Connection uses HTTPS encryption (does not guarantee trustworthiness, but protects against MITM sniffing).',
      level: 'safe',
    });
  } else {
    score += Math.round(30 * multiplier);
    indicators.push({
      name: 'Insecure Protocol (HTTP)',
      detail: 'Site communicates over unencrypted plain-text HTTP. Legitimate financial institutions mandate HTTPS universally.',
      level: 'danger',
    });
  }

  // 2. Credential / Userinfo @ Spoofing & Punycode IDN Homograph Check
  if (parsedUrl.username || parsedUrl.password) {
    score += Math.round(35 * multiplier);
    indicators.push({
      name: 'URL Userinfo (@) Spoofing',
      detail: 'URL contains embedded credentials before "@", a classic trick to disguise the true destination host.',
      level: 'danger',
    });
  }

  if (hostname.includes('xn--')) {
    score += Math.round(30 * multiplier);
    indicators.push({
      name: 'Punycode Homograph Domain',
      detail: 'Domain uses internationalized Punycode (xn--), which can visually impersonate trusted brand characters.',
      level: 'danger',
    });
  }

  // 3. IP Address as Hostname
  const isIpAddress = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname);
  if (isIpAddress) {
    score += Math.round(35 * multiplier);
    indicators.push({
      name: 'Direct IP Hostname',
      detail: 'URL points directly to an IP address instead of an authenticated registered domain name.',
      level: 'danger',
    });
  }

  // 4. URL Shortener Obfuscation
  if (URL_SHORTENERS.some((s) => hostMatchesDomain(hostname, s))) {
    score += Math.round(25 * multiplier);
    indicators.push({
      name: 'Obfuscated Link Shortener',
      detail: 'Destination is masked behind a public URL shortener; real phishing target cannot be verified without expansion.',
      level: 'warning',
    });
  }

  // 5. High-Risk TLD Check
  const hasSuspiciousTld = SUSPICIOUS_TLDS.some((tld) => hostname.endsWith(tld));
  if (hasSuspiciousTld) {
    score += Math.round(25 * multiplier);
    indicators.push({
      name: 'High-Risk TLD',
      detail: 'Domain uses a low-cost, disposable top-level domain frequently associated with automated phishing campaigns.',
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
          name: `Brand Impersonation (${brand.toUpperCase()})`,
          detail: `Contains brand token "${brand.toUpperCase()}" inside an unauthorized third-party host string.`,
          level: 'danger',
        });
        break;
      }
    }
  }

  // 7. Deceptive Keywords (KYC, update, reward, etc.)
  const foundKeywords = DECEPTIVE_KEYWORDS.filter((k) => fullHref.includes(k));
  if (foundKeywords.length > 0) {
    const keywordScore = Math.min(foundKeywords.length * 10, 25);
    score += Math.round(keywordScore * multiplier);
    indicators.push({
      name: 'Deceptive Action Keywords',
      detail: `Found high-urgency keywords (${foundKeywords.slice(0, 3).join(', ')}) targeting credentials or fake rewards.`,
      level: foundKeywords.length > 1 ? 'danger' : 'warning',
    });
  }

  // 8. Excessive Subdomain Depth or Hyphen Stuffing
  const subdomains = hostname.split('.');
  if (subdomains.length > 3) {
    score += Math.round(15 * multiplier);
    indicators.push({
      name: 'Excessive Subdomain Depth',
      detail: `Hostname contains ${subdomains.length} segments, commonly used in masquerading subdomains.`,
      level: 'warning',
    });
  }
  const hyphenCount = (hostname.match(/-/g) || []).length;
  if (hyphenCount >= 2) {
    score += Math.round(15 * multiplier);
    indicators.push({
      name: 'Hyphen-Loaded Domain Name',
      detail: `Hostname contains ${hyphenCount} hyphens, a technique often used to disguise fake lookalike domains.`,
      level: 'warning',
    });
  }

  // Cap score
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
    recommendedActions.push('DO NOT enter any banking login, UPI PIN, OTP, or credit card numbers on this destination.');
    recommendedActions.push('Close the browser tab immediately and avoid downloading any files (.apk, .exe, or profile configurations).');
    recommendedActions.push('If you already visited and submitted credentials, change your banking passwords and notify your bank immediately.');
  } else if (riskCategory === 'Medium') {
    recommendedActions.push('Proceed with caution: double check the exact domain spelling in your browser address bar.');
    recommendedActions.push('Never trust financial links received via unverified SMS or WhatsApp chats.');
  } else {
    recommendedActions.push('No immediate structural or brand-spoofing red flags detected in URL syntax.');
    recommendedActions.push('Always ensure the website SSL certificate matches the authentic organization before logging in.');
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
