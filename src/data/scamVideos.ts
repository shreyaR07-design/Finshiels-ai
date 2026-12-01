import {
  ScamAwarenessVideo,
  VideoLanguage,
  VideoScamCategory,
} from '../types';

export const VIDEO_CATEGORIES: VideoScamCategory[] = [
  'UPI and payment fraud awareness',
  'WhatsApp scams and OTP fraud',
  'Phishing links and fake websites',
  'Fake job and internship scams',
  'Digital arrest and fake police scams',
  'Online investment and trading scams',
  'Fake loan apps and banking fraud',
  'QR code and payment screenshot scams',
  'Lottery and prize scams',
  'Social media impersonation and account hacking',
];

export const VIDEO_LANGUAGES: VideoLanguage[] = [
  'English',
  'Hindi',
  'Bilingual',
  'Gujarati',
];

function createVideoEntry(
  entry: Omit<ScamAwarenessVideo, 'videoUrl' | 'embedUrl' | 'thumbnailUrl'>
): ScamAwarenessVideo {
  return {
    ...entry,
    videoUrl: `https://www.youtube.com/watch?v=${entry.youtubeId}`,
    embedUrl: `https://www.youtube.com/embed/${entry.youtubeId}?rel=0&modestbranding=1&enablejsapi=1`,
    thumbnailUrl: `https://i.ytimg.com/vi/${entry.youtubeId}/hqdefault.jpg`,
  };
}

export const SCAM_AWARENESS_VIDEOS: ScamAwarenessVideo[] = [
  createVideoEntry({
    id: 'vid-upi-safety-01',
    youtubeId: 'swv8-dvM7Jg',
    title: 'UPI Fraud Awareness: Digital Payment Safety Campaign',
    sourceChannel: 'NPCI',
    sourceBadge: 'Official NPCI / UPI Chalega Advisory',
    category: 'UPI and payment fraud awareness',
    language: 'Bilingual',
    duration: '03:15',
    scamExplanation:
      'Explains how fraudsters exploit UPI collect requests, fake cashback links, and social-engineering phone calls to trick users into entering their UPI PIN. Reinforces the core UPI rule: your PIN is only required to debit money, never to receive funds.',
    warningSigns: [
      'Caller insists you must enter your UPI PIN to receive a refund, prize, or OLX buyer payment.',
      'Unexpected UPI collect request pops up right after a stranger calls or messages you.',
      'Links claiming instant cashback or KYC verification outside your official bank/UPI app.',
    ],
    preventionTips: [
      'Never enter your UPI PIN or scan a QR code when expecting to receive money.',
      'Decline and block unsolicited UPI collect requests immediately.',
      'Verify recipient names carefully inside your UPI app before authorizing any transfer.',
    ],
    quiz: [
      {
        id: 'upi-q1',
        question: 'When are you required to enter your 4 or 6-digit UPI PIN?',
        options: [
          'Only when sending/approving an outgoing payment from your account',
          'Whenever someone sends money to your bank account',
          'When claiming a lottery cashback from an SMS link',
          'When checking a merchant QR code without paying',
        ],
        correctIndex: 0,
        explanation:
          'A UPI PIN is strictly an authorization credential for debiting money from your account—never for receiving funds.',
      },
      {
        id: 'upi-q2',
        question: 'A marketplace buyer sends you a UPI Collect Request saying "Approve to get paid". What should you do?',
        options: [
          'Enter your UPI PIN quickly before it expires',
          'Decline the collect request immediately and block the sender',
          'Share your OTP with the buyer to verify',
          'Forward the request to a friend',
        ],
        correctIndex: 1,
        explanation:
          'Approving a UPI collect request debits money from your account instead of crediting it.',
      },
      {
        id: 'upi-q3',
        question: 'What is the emergency national cybercrime helpline number in India for reporting UPI fraud?',
        options: ['1000', '1930', '1120', '1800'],
        correctIndex: 1,
        explanation:
          'Call 1930 immediately (Golden Hour) and file a report on cybercrime.gov.in to help freeze fraudulent fund transfers.',
      },
    ],
  }),

  createVideoEntry({
    id: 'vid-upi-abhiyan-02',
    youtubeId: 'mSf0-L7ulD8',
    title: 'UPI Fraud Awareness: Digital Payment Abhiyan Guide',
    sourceChannel: 'DSCI IN',
    sourceBadge: 'DSCI Cyber Safety Awareness',
    category: 'UPI and payment fraud awareness',
    language: 'English',
    duration: '04:05',
    scamExplanation:
      'Breaks down common digital payment pitfalls including fake customer care numbers found on search engines, screen-sharing apps, and deceptive payment confirmation messages.',
    warningSigns: [
      'Customer support agent asks you to install AnyDesk, TeamViewer, or RustDesk.',
      'SMS claims your account is credited without matching balance updates in your bank app.',
      'Pressure to complete a "verification transfer" of ₹1 or ₹10 to unlock a refund.',
    ],
    preventionTips: [
      'Use only official customer support contacts listed inside your bank app or card back.',
      'Never install remote-access apps at the request of an unverified caller.',
      'Always verify incoming credits directly inside your official bank/UPI ledger.',
    ],
    quiz: [
      {
        id: 'dsci-q1',
        question: 'Why do scammers ask victims to install remote screen-sharing apps?',
        options: [
          'To speed up UPI settlement',
          'To observe OTPs, banking credentials, and control the victim’s phone',
          'To update RBI security certificates',
          'To verify Aadhaar biometrics',
        ],
        correctIndex: 1,
        explanation:
          'Remote access apps let scammers watch your screen, intercept OTPs, and even initiate unauthorized transfers.',
      },
      {
        id: 'dsci-q2',
        question: 'Where should you look for genuine bank customer care numbers?',
        options: [
          'Sponsored ads on search engines',
          'Random WhatsApp forwards',
          'Official bank website, passbook, or inside the official banking app',
          'Social media comment replies',
        ],
        correctIndex: 2,
        explanation:
          'Scammers frequently plant fake helpline numbers in search ads and social comments.',
      },
      {
        id: 'dsci-q3',
        question: 'If someone sends an SMS saying money was sent to you, what is the safest verification?',
        options: [
          'Trust the SMS sender ID alone',
          'Click the link inside the SMS',
          'Check your actual bank balance inside your official banking/UPI app',
          'Call the mobile number that sent the SMS',
        ],
        correctIndex: 2,
        explanation:
          'Scammers spoof deposit SMS messages; only your official bank ledger confirms settled funds.',
      },
    ],
  }),

  createVideoEntry({
    id: 'vid-whatsapp-otp-03',
    youtubeId: 'VZs3OOM4zwc',
    title: '5 Cyber Fraud Traps: WhatsApp OTP Scams & Malicious APKs',
    sourceChannel: 'CyberDost I4C',
    sourceBadge: 'OTP, APK & WhatsApp Fraud Advisory',
    category: 'WhatsApp scams and OTP fraud',
    language: 'Hindi',
    duration: '06:20',
    scamExplanation:
      'Covers how attackers hijack WhatsApp accounts via 6-digit verification codes, distribute malicious APK files disguised as wedding invites or RTO challans, and steal banking OTPs.',
    warningSigns: [
      'A friend or unknown contact asks for a 6-digit code sent via SMS "by mistake".',
      'WhatsApp file attachment ends in .apk (e.g., Wedding_Card.apk or eChallan.apk).',
      'Urgent claim that your bank account or SIM will be blocked tonight without OTP verification.',
    ],
    preventionTips: [
      'Enable Two-Step Verification PIN inside WhatsApp Settings > Account.',
      'Never install .apk files shared over WhatsApp, Telegram, or SMS.',
      'Never read out SMS OTPs or call-forwarding codes like *21* or *401* to any caller.',
    ],
    quiz: [
      {
        id: 'wa-q1',
        question: 'What happens if you share your 6-digit WhatsApp registration OTP with someone?',
        options: [
          'Nothing happens unless they know your email',
          'They can take over your WhatsApp account and message your contacts for money',
          'Your mobile carrier upgrades your SIM',
          'It verifies your bank KYC',
        ],
        correctIndex: 1,
        explanation:
          'Sharing the 6-digit WhatsApp code lets attackers hijack your account and impersonate you to borrow money from contacts.',
      },
      {
        id: 'wa-q2',
        question: 'Why are files like "Traffic_Challan.apk" on WhatsApp dangerous?',
        options: [
          'They are compressed PDFs',
          'APK files install Android malware that can steal SMS OTPs and banking data',
          'They require extra mobile data',
          'They only work on desktop browsers',
        ],
        correctIndex: 1,
        explanation:
          'Malicious APKs request SMS and accessibility permissions to silently exfiltrate banking OTPs.',
      },
      {
        id: 'wa-q3',
        question: 'Which WhatsApp feature best protects your account even if someone intercepts an SMS code?',
        options: [
          'Read receipts',
          'Two-Step Verification (6-digit PIN)',
          'Disappearing messages',
          'Chat wallpaper lock',
        ],
        correctIndex: 1,
        explanation:
          'WhatsApp Two-Step Verification requires an extra 6-digit PIN before registering your number on a new device.',
      },
    ],
  }),

  createVideoEntry({
    id: 'vid-phishing-rbi-04',
    youtubeId: 'B-x_9qmVADc',
    title: 'RBI Kehta Hai: Fraud Through Phishing Emails & Fake Websites',
    sourceChannel: 'Reserve Bank of India',
    sourceBadge: 'Official RBI Awareness Film',
    category: 'Phishing links and fake websites',
    language: 'English',
    duration: '01:30',
    scamExplanation:
      'Official Reserve Bank of India awareness film demonstrating how scammers send deceptive emails and lookalike website links promising RBI funds, KYC updates, or tax refunds to harvest NetBanking logins and card details.',
    warningSigns: [
      'Email claims RBI or a central bank is releasing an unclaimed fund or lottery prize.',
      'Domain name uses subtle misspellings or unusual suffixes (.xyz, .top, .icu) instead of official .gov.in / bank domains.',
      'Requests for NetBanking password, CVV, PIN, or "processing fees" via an emailed link.',
    ],
    preventionTips: [
      'Remember RBI never emails individuals asking for account credentials, PINs, or processing fees.',
      'Inspect the full URL domain carefully before logging in or submitting personal data.',
      'Bookmark official banking portals instead of clicking links inside emails or SMS alerts.',
    ],
    quiz: [
      {
        id: 'rbi-q1',
        question: 'Does the Reserve Bank of India ever ask citizens to pay a fee to release lottery or prize money?',
        options: [
          'Yes, for international transfers',
          'No—RBI never contacts individuals for lotteries, prizes, or processing fees',
          'Only via official-looking Gmail addresses',
          'Only on weekends',
        ],
        correctIndex: 1,
        explanation:
          'Any email or SMS claiming to be from RBI offering funds or demanding processing fees is a phishing scam.',
      },
      {
        id: 'rbi-q2',
        question: 'What does a padlock icon (HTTPS) on a website prove?',
        options: [
          'The business is 100% genuine and RBI-approved',
          'Only that traffic between your browser and that site is encrypted—phishing sites also use HTTPS',
          'Your bank protects all transactions on that site',
          'The site cannot steal passwords',
        ],
        correctIndex: 1,
        explanation:
          'Phishing domains routinely use free HTTPS certificates; always verify the exact domain spelling.',
      },
      {
        id: 'rbi-q3',
        question: 'What is the safest way to open your bank website after receiving an urgent KYC alert?',
        options: [
          'Click the shortened link in the SMS',
          'Reply to the email with your customer ID',
          'Open your official banking app or type the verified bank URL manually',
          'Use the phone number inside the suspicious message',
        ],
        correctIndex: 2,
        explanation:
          'Navigating independently through your trusted app or bookmark avoids lookalike phishing portals.',
      },
    ],
  }),

  createVideoEntry({
    id: 'vid-fake-jobs-05',
    youtubeId: '067EAPpLCuM',
    title: 'Part-Time Job & Prepaid Task Scam Exposed by CyberDost',
    sourceChannel: 'CyberDost I4C',
    sourceBadge: 'Official CyberDost I4C Advisory',
    category: 'Fake job and internship scams',
    language: 'Hindi',
    duration: '01:15',
    scamExplanation:
      'Illustrates the widespread Telegram/WhatsApp part-time task scam where fraudsters pay a small initial reward for liking videos or rating hotels, then demand escalating "prepaid deposits" to unlock trapped commissions.',
    warningSigns: [
      'Unsolicited WhatsApp/Telegram message offering ₹3,000–₹8,000 daily for liking YouTube videos or reviewing products.',
      'Small initial payout (₹150–₹500) used to build trust before introducing "VIP prepaid tasks".',
      'Employer asks you to transfer money via UPI to unlock higher-paying tasks or withdraw your balance.',
    ],
    preventionTips: [
      'Legitimate employers and internships never require candidates to deposit money to earn wages.',
      'Exit and report unknown WhatsApp/Telegram job groups promising effortless daily income.',
      'Never share bank accounts as "receiving accounts" for third-party commissions—that risks money mule liability.',
    ],
    quiz: [
      {
        id: 'job-q1',
        question: 'Why do task scammers send ₹150–₹300 to victims at the very beginning?',
        options: [
          'Because the company is genuinely profitable',
          'To build false trust before tricking victims into depositing large prepaid sums',
          'As a government employment stipend',
          'To test UPI server uptime',
        ],
        correctIndex: 1,
        explanation:
          'Initial micro-payouts create psychological trust so victims deposit tens of thousands on subsequent "merchant tasks".',
      },
      {
        id: 'job-q2',
        question: 'A recruiter asks for a ₹2,500 "security deposit" or "laptop registration fee" before an internship starts. Is this safe?',
        options: [
          'Yes, standard practice for remote jobs',
          'No—paying money to get a job or unlock salary is a classic job scam red flag',
          'Yes, if paid via UPI',
          'Only if they send a PDF offer letter',
        ],
        correctIndex: 1,
        explanation:
          'Genuine employers deduct taxes from payroll—they never charge job applicants upfront fees via UPI.',
      },
      {
        id: 'job-q3',
        question: 'What happens when a victim tries to withdraw their "trapped commission" in a prepaid task scam?',
        options: [
          'The platform immediately settles it',
          'Scammers invent new "tax", "credit score", or "unlock" fees until the victim stops paying',
          'The bank automatically refunds it',
          'Telegram guarantees the payout',
        ],
        correctIndex: 1,
        explanation:
          'The dashboard numbers are completely fabricated; scammers keep demanding additional deposits.',
      },
    ],
  }),

  createVideoEntry({
    id: 'vid-digital-arrest-06',
    youtubeId: 'INW2UjkgRjk',
    title: 'Digital Arrest & Fake Police Video Call Scam Explained',
    sourceChannel: 'CyberDost I4C',
    sourceBadge: 'I4C CyberSafe Live Briefing',
    category: 'Digital arrest and fake police scams',
    language: 'Bilingual',
    duration: '12:40',
    scamExplanation:
      'I4C expert briefing explaining how cybercriminals pose as CBI, Narcotics, Customs, or Police officers on Skype/WhatsApp video calls, fabricate fake arrest warrants over seized parcels, and coerce victims into transferring savings to "RBI verification accounts".',
    warningSigns: [
      'Automated IVR or video call claiming a FedEx/DHL parcel in your name contains drugs or fake passports.',
      'Caller wears a police uniform on video call and orders you not to disconnect or speak to family ("Digital Arrest").',
      'Demand to transfer funds to a "safe RBI/Supreme Court escrow account" for verification.',
    ],
    preventionTips: [
      'Remember: Indian police, CBI, ED, and courts NEVER conduct "digital arrests" or demand money transfers over video calls.',
      'Disconnect the call immediately and verify independently with local police or dial 1930.',
      'Never transfer money to prove innocence or clear an investigation.',
    ],
    quiz: [
      {
        id: 'da-q1',
        question: 'Does Indian law recognize "Digital Arrest" over WhatsApp or Skype video calls?',
        options: [
          'Yes, for parcel seizures',
          'No—"Digital Arrest" does not exist in law and is 100% a cyber scam',
          'Only when ordered by customs',
          'Yes, if they show a PDF warrant',
        ],
        correctIndex: 1,
        explanation:
          'Law enforcement agencies never place citizens under video-call arrest or demand money transfers for verification.',
      },
      {
        id: 'da-q2',
        question: 'Why do scammers insist you stay on the video call and not tell family members?',
        options: [
          'To protect classified case files',
          'To isolate you psychologically so nobody alerts you that it is a scam',
          'To record biometric attendance',
          'Because bank servers require continuous video',
        ],
        correctIndex: 1,
        explanation:
          'Isolation prevents victims from consulting relatives or police who would immediately spot the fraud.',
      },
      {
        id: 'da-q3',
        question: 'What should you do if a video caller in uniform threatens arrest unless you transfer funds?',
        options: [
          'Transfer a small amount first',
          'Show them your Aadhaar and bank balance on camera',
          'Hang up immediately, block the number, and report to 1930 / cybercrime.gov.in',
          'Stay silent on the call for 24 hours',
        ],
        correctIndex: 2,
        explanation:
          'Disconnecting immediately breaks the coercion loop; report the caller on 1930 or cybercrime.gov.in.',
      },
    ],
  }),

  createVideoEntry({
    id: 'vid-investment-scam-07',
    youtubeId: 'xFYWHjyEizQ',
    title: 'How Cybercriminals Trap Victims in Fake Investment & Trading Apps',
    sourceChannel: 'CyberDost I4C',
    sourceBadge: 'I4C CyberSafe Live Briefing',
    category: 'Online investment and trading scams',
    language: 'Bilingual',
    duration: '14:10',
    scamExplanation:
      'Details how fake WhatsApp stock-tip groups and cloned trading apps lure investors with unrealistic IPO/crypto returns, display fabricated dashboard profits, and block withdrawals.',
    warningSigns: [
      'Sponsored social media ads inviting you into VIP stock/crypto mentoring WhatsApp groups.',
      'Sideloaded APK or non-SEBI-registered app asking you to transfer funds to unrelated personal/shell UPI accounts.',
      'Guaranteed 20%–50% weekly returns or "institutional IPO allotment" promises.',
    ],
    preventionTips: [
      'Verify every broker, advisor, and trading platform on official SEBI / exchange registries before investing.',
      'Never transfer investment capital to personal bank accounts or rotating UPI IDs.',
      'Treat "guaranteed high return" claims as immediate fraud indicators.',
    ],
    quiz: [
      {
        id: 'inv-q1',
        question: 'Which regulator must stockbrokers and investment advisors in India be registered with?',
        options: ['TRAI', 'SEBI', 'FSSAI', 'IRCTC'],
        correctIndex: 1,
        explanation:
          'Verify brokers and registered investment advisors directly on SEBI’s official portal before investing.',
      },
      {
        id: 'inv-q2',
        question: 'A "VIP trading app" asks you to deposit funds into a random individual’s bank account to top up your wallet. What does this indicate?',
        options: [
          'Fast institutional clearing',
          'High likelihood of a fake trading scam using mule accounts',
          'Tax-free brokerage discount',
          'Standard NSE settlement',
        ],
        correctIndex: 1,
        explanation:
          'Legitimate SEBI-registered brokers use verified corporate escrow/clearing rails, never rotating mule accounts.',
      },
      {
        id: 'inv-q3',
        question: 'Why do fake trading apps show huge profits on screen before blocking withdrawals?',
        options: [
          'Market volatility',
          'Numbers are manipulated by scammers to persuade victims to invest even larger sums',
          'Exchange maintenance windows',
          'Browser cache issues',
        ],
        correctIndex: 1,
        explanation:
          'Scammers control the fake app UI to display illusory gains and extract larger deposits.',
      },
    ],
  }),

  createVideoEntry({
    id: 'vid-loan-apps-08',
    youtubeId: 'oXovxyS1iZY',
    title: 'How Fake Instant Loan Apps Trap Victims & Extort Contacts',
    sourceChannel: 'CyberDost I4C',
    sourceBadge: 'Official CyberDost I4C Advisory',
    category: 'Fake loan apps and banking fraud',
    language: 'Bilingual',
    duration: '11:50',
    scamExplanation:
      'Explains how unauthorized instant loan apps harvest contacts, gallery photos, and SMS logs on installation, charge predatory hidden fees, and threaten borrowers with morphed images even after repayment.',
    warningSigns: [
      'Loan app distributed via WhatsApp APK link rather than verified bank/NBFC channels.',
      'App demands full access to Contacts, Photo Gallery, Call Logs, and Storage before showing terms.',
      'Unreasonable 7-day repayment cycles and abusive threats from unknown international numbers.',
    ],
    preventionTips: [
      'Borrow only from RBI-regulated banks and verified NBFCs listed on RBI Sachet / official directories.',
      'Never grant Contacts or Gallery permissions to financial utility apps unnecessarily.',
      'Report loan-app extortion immediately to 1930 and cybercrime.gov.in without paying further extortion demands.',
    ],
    quiz: [
      {
        id: 'loan-q1',
        question: 'Why do predatory loan apps demand access to your Contacts and Photo Gallery?',
        options: [
          'To calculate credit scores accurately',
          'To blackmail and harass your contacts if you question illegal charges',
          'Required by NPCI UPI rules',
          'To improve camera focus',
        ],
        correctIndex: 1,
        explanation:
          'Unauthorized apps weaponize stolen contact lists and photos for extortion and harassment.',
      },
      {
        id: 'loan-q2',
        question: 'How should you verify whether a digital lending app is legitimate in India?',
        options: [
          'Check its star rating in a WhatsApp group',
          'Verify its partner Bank/NBFC registration on the official RBI directory',
          'Install it and test with ₹1,000',
          'Trust ads promising zero-documentation 2-minute loans',
        ],
        correctIndex: 1,
        explanation:
          'Always verify the underlying RBI-registered NBFC or bank before sharing KYC documents.',
      },
      {
        id: 'loan-q3',
        question: 'If a fake loan app threatens to message your contacts, what is the recommended response?',
        options: [
          'Keep paying endless "penalty" demands',
          'Preserve screenshots, alert close contacts, file a complaint on 1930 / cybercrime.gov.in, and uninstall the app',
          'Send more KYC documents',
          'Delete all evidence',
        ],
        correctIndex: 1,
        explanation:
          'Paying extortionists rarely stops harassment; preserve evidence and file a cybercrime complaint immediately.',
      },
    ],
  }),

  createVideoEntry({
    id: 'vid-qr-scam-09',
    youtubeId: 'wSXPB6XoGno',
    title: 'UPI QR Code & Fake Payment Screenshot Scams Explained',
    sourceChannel: 'VARINDIA',
    sourceBadge: 'Cyber Awareness Briefing',
    category: 'QR code and payment screenshot scams',
    language: 'English',
    duration: '04:45',
    scamExplanation:
      'Demonstrates how scammers send "Scan to Receive" QR codes to marketplace sellers and also use fake payment-receipt generator apps to show doctored green checkmarks at shops without transferring real funds.',
    warningSigns: [
      'Buyer asks you to scan a QR code on WhatsApp to receive payment for furniture, bikes, or rent.',
      'Customer shows a payment screenshot quickly and rushes away before your own app/SMS confirms receipt.',
      'QR code URI resolves to an unfamiliar personal handle instead of a verified merchant.',
    ],
    preventionTips: [
      'Remember: scanning a QR code ALWAYS initiates an outgoing payment—never an incoming credit.',
      'Merchants must verify funds in their own bank/UPI settlement screen or soundbox before handing over goods.',
      'Use FinShield Screenshot OCR & UPI QR Inspector to decode raw QR payloads before acting.',
    ],
    quiz: [
      {
        id: 'qr-q1',
        question: 'Can scanning a QR code in a UPI app ever put money INTO your bank account?',
        options: [
          'Yes, if it is a cashback QR code',
          'No—scanning a payment QR code only initiates sending money OUT of your account',
          'Yes, if the buyer writes "Receive" in the note',
          'Only for amounts under ₹2,000',
        ],
        correctIndex: 1,
        explanation:
          'UPI QR codes encode a payee VPA and debit action; you never scan a QR code to receive funds.',
      },
      {
        id: 'qr-q2',
        question: 'A customer shows a "Payment Successful" screenshot at your counter, but your bank app shows no credit. What should you do?',
        options: [
          'Trust the screenshot because banks are sometimes slow',
          'Wait and verify settled credit in your own official bank/UPI app or soundbox before releasing goods',
          'Accept an extra screenshot as proof',
          'Share your UPI PIN to refresh',
        ],
        correctIndex: 1,
        explanation:
          'Spoofed UPI receipt apps mimic genuine UIs; only your own app ledger or official soundbox confirms payment.',
      },
      {
        id: 'qr-q3',
        question: 'What should you inspect after decoding a QR code in FinShield?',
        options: [
          'The background color of the QR image',
          'The payee VPA (`pa`), recipient name (`pn`), and pre-filled amount (`am`)',
          'The sender’s phone battery level',
          'Only the file size',
        ],
        correctIndex: 1,
        explanation:
          'Inspecting the decoded `upi://pay` fields exposes hidden recipients or pre-filled debit amounts.',
      },
    ],
  }),

  createVideoEntry({
    id: 'vid-lottery-prize-10',
    youtubeId: 'b4X_oNUFP4E',
    title: 'Fake Ads, Prize Offers & Lottery Scams Exposed',
    sourceChannel: 'CyberDost I4C',
    sourceBadge: 'Official CyberDost I4C Advisory',
    category: 'Lottery and prize scams',
    language: 'Hindi',
    duration: '08:30',
    scamExplanation:
      'Explains how fraudsters run deceptive social media ads and WhatsApp messages announcing KBC lotteries, car prizes, or festival lucky draws, then extract "GST", "courier insurance", and "registration fees".',
    warningSigns: [
      'Notification that you won ₹25 lakh, an iPhone, or a car in a contest you never entered.',
      'Demand to pay "advance tax, GST, or clearance fee" via UPI or gift cards before prize dispatch.',
      'Fake certificates bearing stolen government emblems or TV show logos.',
    ],
    preventionTips: [
      'You cannot win a legitimate lottery or lucky draw you never entered.',
      'Never pay advance fees, taxes, or registration charges to unlock a supposed prize.',
      'Verify any brand promotion exclusively on the brand’s verified official website.',
    ],
    quiz: [
      {
        id: 'lot-q1',
        question: 'What is the clearest giveaway of a lottery or lucky-draw scam?',
        options: [
          'They send a polite greeting',
          'They ask you to pay advance taxes, GST, or processing fees to claim a prize you never entered to win',
          'They mention an official brand name',
          'They message during festive seasons',
        ],
        correctIndex: 1,
        explanation:
          'Advance-fee demands ("pay ₹2,000 to unlock ₹25 lakh") are the hallmark of prize/lottery fraud.',
      },
      {
        id: 'lot-q2',
        question: 'If a message includes a certificate with an official logo claiming you won a prize, is it authentic?',
        options: [
          'Yes, logos are legally protected',
          'No—scammers easily forge certificates and steal official logos',
          'Yes, if sent via WhatsApp Business',
          'Only if signed in blue ink',
        ],
        correctIndex: 1,
        explanation:
          'Forged PDFs and logos are trivial to fabricate; always verify independently with the official organization.',
      },
      {
        id: 'lot-q3',
        question: 'What should you do upon receiving an unsolicited prize-winner WhatsApp message?',
        options: [
          'Send your Aadhaar copy for verification',
          'Pay the ₹499 courier fee to check',
          'Ignore, block, and report the number without clicking links or sending money',
          'Share it with five friends to double the prize',
        ],
        correctIndex: 2,
        explanation:
          'Never share identity documents or fees with unsolicited prize senders.',
      },
    ],
  }),

  createVideoEntry({
    id: 'vid-impersonation-11',
    youtubeId: 'Tb-1dCVkcf0',
    title: 'Government & Social Media Impersonation Scam Warning',
    sourceChannel: 'FTCVideos',
    sourceBadge: 'Official FTC Scam Alert',
    category: 'Social media impersonation and account hacking',
    language: 'English',
    duration: '02:10',
    scamExplanation:
      'Official consumer protection warning on how scammers impersonate government agencies, trusted brands, or hacked friends on social media to pressure victims into moving money or sharing account recovery codes.',
    warningSigns: [
      'A friend’s Instagram/Facebook account suddenly promotes guaranteed crypto gains or asks for an emergency loan.',
      'Caller claims to be a government or bank fraud agent instructing you to move money "to keep it safe".',
      'Direct message asks you to send a screenshot of your password-reset link.',
    ],
    preventionTips: [
      'Enable app-based 2FA (Authenticator) on social media and email accounts—never share recovery codes.',
      'Confirm emergency money requests from friends via a separate voice call before sending anything.',
      'No genuine government agency ever tells you to move money to gift cards, crypto, or third-party accounts.',
    ],
    quiz: [
      {
        id: 'imp-q1',
        question: 'A friend messages you on Instagram asking for an urgent ₹10,000 UPI transfer to a stranger’s account. What should you do first?',
        options: [
          'Transfer immediately to help',
          'Call your friend directly on their verified phone number to confirm their account wasn’t hacked',
          'Send half the amount',
          'Reply with your UPI ID',
        ],
        correctIndex: 1,
        explanation:
          'Account-takeover scammers message victims’ followers pretending to be in an emergency; always verify by voice call.',
      },
      {
        id: 'imp-q2',
        question: 'Someone asks you to screenshot a password-reset SMS link to "help recover their account". What is the trap?',
        options: [
          'It uses up your SMS balance',
          'The link actually resets YOUR account, letting the attacker hijack your profile',
          'It slows down Wi-Fi',
          'It deletes your photos',
        ],
        correctIndex: 1,
        explanation:
          'Never forward or screenshot account recovery links or OTPs; attackers use them to take over your account.',
      },
      {
        id: 'imp-q3',
        question: 'Will a legitimate government official ever instruct you to withdraw cash or buy gift cards to protect your funds?',
        options: [
          'Yes, during fraud audits',
          'No—only scammers instruct victims to move money to "protect" it',
          'Yes, via direct message',
          'Only after 5 PM',
        ],
        correctIndex: 1,
        explanation:
          'Government agencies never ask you to transfer funds, buy gift cards, or deposit into crypto ATMs.',
      },
    ],
  }),
];
