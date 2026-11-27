import { UrlScanResult, UrlIndicator, RiskLevel } from '../types';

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

const SUSPICIOUS_TLDS = ['.xyz', '.top', '.buzz', '.click', '.site', '.online', '.tk', '.ml', '.ga', '.cf', '.gq', '.icu', '.work'];
const FINANCIAL_BRANDS = ['sbi', 'hdfc', 'icici', 'axis', 'paytm', 'phonepe', 'gpay', 'paypal', 'chase', 'wells', 'rbi'];
const DECEPTIVE_KEYWORDS = ['kyc', 'verify', 'update', 'claim', 'reward', 'cashback', 'lottery', 'bonus', 'free', 'urgent', 'blocked', 'login', 'account', 'security', 'refund'];

export function scanUrlSafety(inputUrl: string): { valid: boolean; error?: string; result?: UrlScanResult } {
  let cleanUrl = inputUrl.trim();
  if (!cleanUrl) {
    return { valid: false, error: 'Please enter a URL to scan.' };
  }

  // Prepend protocol if missing for parsing
  let parsedUrl: URL;
  try {
    if (!/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = 'http://' + cleanUrl;
    }
    parsedUrl = new URL(cleanUrl);
  } catch {
    return { valid: false, error: 'Invalid URL format. Please enter a valid web address (e.g., https://example.com).' };
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  const protocol = parsedUrl.protocol.toLowerCase();
  const pathname = parsedUrl.pathname.toLowerCase();
  const fullHref = parsedUrl.href.toLowerCase();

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
    score += 30;
    indicators.push({
      name: 'Insecure Protocol (HTTP)',
      detail: 'Site communicates over unencrypted plain-text HTTP. Legitimate financial institutions mandate HTTPS universally.',
      level: 'danger',
    });
  }

  // 2. IP Address as Hostname
  const isIpAddress = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname);
  if (isIpAddress) {
    score += 35;
    indicators.push({
      name: 'Direct IP Hostname',
      detail: 'URL points directly to an IP address instead of an authenticated registered domain name.',
      level: 'danger',
    });
  }

  // 3. High-Risk TLD Check
  const hasSuspiciousTld = SUSPICIOUS_TLDS.some((tld) => hostname.endsWith(tld));
  if (hasSuspiciousTld) {
    score += 25;
    indicators.push({
      name: 'High-Risk TLD',
      detail: `Domain uses a low-cost, disposable top-level domain frequently associated with automated phishing campaigns.`,
      level: 'warning',
    });
  }

  // 4. Brand Impersonation / Typosquatting in Subdomain or Path
  let brandDetected: string | undefined;
  for (const brand of FINANCIAL_BRANDS) {
    if (hostname.includes(brand)) {
      // Check if it's the official domain
      const isOfficial =
        (brand === 'sbi' && (hostname.endsWith('sbi.co.in') || hostname.endsWith('onlinesbi.sbi'))) ||
        (brand === 'paytm' && hostname.endsWith('paytm.com')) ||
        (brand === 'phonepe' && hostname.endsWith('phonepe.com')) ||
        (brand === 'hdfc' && (hostname.endsWith('hdfcbank.com') || hostname.endsWith('hdfc.com'))) ||
        (brand === 'icici' && hostname.endsWith('icicibank.com')) ||
        (brand === 'paypal' && hostname.endsWith('paypal.com'));

      if (!isOfficial) {
        brandDetected = brand.toUpperCase();
        score += 35;
        indicators.push({
          name: `Brand Impersonation (${brand.toUpperCase()})`,
          detail: `Contains brand token "${brand.toUpperCase()}" inside an unauthorized third-party host string.`,
          level: 'danger',
        });
        break;
      }
    }
  }

  // 5. Deceptive Keywords (KYC, update, reward, etc.)
  const foundKeywords = DECEPTIVE_KEYWORDS.filter((k) => fullHref.includes(k));
  if (foundKeywords.length > 0) {
    const keywordScore = Math.min(foundKeywords.length * 10, 25);
    score += keywordScore;
    indicators.push({
      name: 'Deceptive Action Keywords',
      detail: `Found high-urgency keywords (${foundKeywords.slice(0, 3).join(', ')}) targeting credentials or fake rewards.`,
      level: foundKeywords.length > 1 ? 'danger' : 'warning',
    });
  }

  // 6. Excessive Subdomain Depth or Hyphen Stuffing
  const subdomains = hostname.split('.');
  if (subdomains.length > 3) {
    score += 15;
    indicators.push({
      name: 'Excessive Subdomain Depth',
      detail: `Hostname contains ${subdomains.length} segments, commonly used in masquerading subdomains.`,
      level: 'warning',
    });
  }
  const hyphenCount = (hostname.match(/-/g) || []).length;
  if (hyphenCount >= 2) {
    score += 15;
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
      url: inputUrl,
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
