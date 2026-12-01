import React, { useState, useEffect } from 'react';
import {
  GraduationCap,
  Award,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ArrowRight,
  RotateCcw,
  Sparkles,
  ShieldAlert,
  Flame,
  Lightbulb,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { SimulatorScenario, SimulatorOption } from '../../types';
import { getSimulatorProgress, saveSimulatorProgress } from '../../services/storage';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { RiskGauge3D } from '../3d/RiskGauge3D';
import { useLanguage } from '../../i18n/LanguageContext';
import { AppLanguage } from '../../i18n/types';

export const SIMULATOR_SCENARIOS: SimulatorScenario[] = [
  {
    id: 'sim-1',
    title: 'Marketplace Buyer "Scan to Receive" Offer',
    category: 'UPI Fraud',
    difficulty: 'Beginner',
    senderInfo: 'WhatsApp contact claiming to be an Army Officer',
    metadata: {
      channel: 'WhatsApp Chat',
      claimedEntity: 'Military Defense Cantonment Buyer',
      urgencyTime: 'Immediate booking',
    },
    scenarioText:
      'You listed a study table for ₹4,500. A buyer messages immediately without haggling and sends a QR code: "I am deployed at the base, so my driver will pick it up tomorrow. Just scan this QR code on Google Pay or PhonePe and enter your UPI PIN to claim the ₹4,500 advance deposit right now."',
    options: [
      {
        id: 'opt-1a',
        label: 'Scan the QR code and enter UPI PIN since he has an Army badge photo.',
        isCorrect: false,
        feedback: 'CRITICAL FAILURE: Entering a UPI PIN always debits funds from your account. Scanning a QR code places you in the payer seat, draining ₹4,500.',
        riskImpact: 'Compromised',
      },
      {
        id: 'opt-1b',
        label: 'Refuse to scan any QR code. State that receiving money on UPI only requires sharing your UPI ID/number, never a PIN.',
        isCorrect: true,
        feedback: 'EXCELLENT DEFENSE: Perfect adherence to UPI architecture. Receiving funds requires zero action or PIN entry from the recipient.',
        riskImpact: 'Safe',
      },
      {
        id: 'opt-1c',
        label: 'Ask him to send half the money via QR first to test.',
        isCorrect: false,
        feedback: 'INSECURE: Even testing with a lower amount will still debit your bank account when you enter your UPI PIN.',
        riskImpact: 'High Risk',
      },
    ],
    lessonOutcome: 'Receiving money via UPI is 100% passive. A PIN is strictly an outbound signature.',
    keyRule: 'Rule #1: Never type your UPI PIN to receive funds.',
  },
  {
    id: 'sim-2',
    title: 'Bank KYC Deactivation Panic SMS',
    category: 'Phishing Message',
    difficulty: 'Beginner',
    senderInfo: 'SMS from sender "VM-HDFCBK-ALERT"',
    metadata: {
      channel: 'SMS Alert',
      claimedEntity: 'HDFC NetBanking Security Desk',
      urgencyTime: '2 hours before block',
    },
    scenarioText:
      'You receive an SMS: "Dear Customer, your NetBanking access is frozen due to pending PAN/KYC linking. Click http://hdfc-bank-kyc-update.xyz to submit your Aadhaar, NetBanking password and OTP to unblock immediately."',
    options: [
      {
        id: 'opt-2a',
        label: 'Click the link and submit your login details quickly before your card is frozen.',
        isCorrect: false,
        feedback: 'CRITICAL COMPROMISE: http://hdfc-bank-kyc-update.xyz is a credential-harvesting phishing domain using an unauthorized .xyz TLD. Attackers will hijack your banking session.',
        riskImpact: 'Compromised',
      },
      {
        id: 'opt-2b',
        label: 'Ignore the link. Open your official bank app directly from your phone to check account status, and report the SMS to phishing@hdfcbank.com.',
        isCorrect: true,
        feedback: 'CORRECT DEFENSIVE ACTION: Always navigate out-of-band to official apps. Banks never send third-party .xyz links for KYC.',
        riskImpact: 'Safe',
      },
      {
        id: 'opt-2c',
        label: 'Reply to the SMS asking why your account is blocked.',
        isCorrect: false,
        feedback: 'INEFFECTIVE: Automated bulk smishing numbers do not respond or may confirm your active mobile number for further targeted attacks.',
        riskImpact: 'High Risk',
      },
    ],
    lessonOutcome: 'Phishing links exploit artificial urgency. Always authenticate account status via verified apps.',
    keyRule: 'Rule #2: Never click SMS links for banking verification.',
  },
  {
    id: 'sim-3',
    title: 'Digital Arrest / Cyber Crime Police Video Extortion',
    category: 'Impersonation Call',
    difficulty: 'Intermediate',
    senderInfo: 'Skype/WhatsApp Video Call from "DCP Crime Branch"',
    metadata: {
      channel: 'WhatsApp Video Call',
      claimedEntity: 'CBI / Delhi Police Cyber Cell',
      urgencyTime: 'Immediate arrest warrant',
    },
    scenarioText:
      'You receive a video call showing an officer in front of a police backdrop. He states that a FedEx parcel sent in your name to Cambodia containing passports and narcotics has been seized. To avoid immediate physical arrest, he orders you to transfer your liquid savings into a "Reserve Bank Verification Escrow Account" for forensic clearance.',
    options: [
      {
        id: 'opt-3a',
        label: 'Transfer ₹50,000 to the escrow account immediately to prove your innocence and prevent jail.',
        isCorrect: false,
        feedback: 'EXTREME FINANCIAL LOSS: "Digital Arrest" is an elaborate fiction. Indian police, CBI, or courts never conduct arrests over Skype or demand money transfers for verification.',
        riskImpact: 'Compromised',
      },
      {
        id: 'opt-3b',
        label: 'Immediately disconnect the call. Do not transfer any funds. Dial 1930 and report the call to the nearest local police station.',
        isCorrect: true,
        feedback: 'OUTSTANDING COMPOSURE: Disconnecting isolates the extortionist. Indian law enforcement never accepts or demands funds to clear criminal allegations.',
        riskImpact: 'Safe',
      },
      {
        id: 'opt-3c',
        label: 'Ask for the officer’s badge ID and promise to pay tomorrow.',
        isCorrect: false,
        feedback: 'DANGEROUS: Scammers fabricate fake police IDs, forged warrants, and simulated court seals. Continuing communication increases psychological coercion.',
        riskImpact: 'High Risk',
      },
    ],
    lessonOutcome: 'No law enforcement agency conducts trials, arrests, or escrow audits via video call.',
    keyRule: 'Rule #3: "Digital Arrest" is 100% fake. Disconnect and report to 1930.',
  },
  {
    id: 'sim-4',
    title: 'Electricity Bill Disconnection 9:30 PM Threat',
    category: 'Phishing Message',
    difficulty: 'Intermediate',
    senderInfo: 'Personal mobile number SMS (98112-XXXXX)',
    metadata: {
      channel: 'SMS Alert',
      claimedEntity: 'State Electricity Supply Board',
      urgencyTime: 'Power cut tonight at 9:30 PM',
    },
    scenarioText:
      'At 7:00 PM, an SMS states: "Dear consumer, your electricity will be disconnected tonight at 9:30 PM because your last payment did not update. Call officer R.K. Sharma at 98112-99812 to pay ₹10 update fee via APK app."',
    options: [
      {
        id: 'opt-4a',
        label: 'Call the number and install the support APK file sent by the officer.',
        isCorrect: false,
        feedback: 'DEVICE HIJACKING: The APK file is a remote-access trojan (RAT) that reads your SMS OTPs and drains your bank accounts silently.',
        riskImpact: 'Compromised',
      },
      {
        id: 'opt-4b',
        label: 'Verify your electricity bill status independently on your state power board portal or via your official consumer ID on payment apps.',
        isCorrect: true,
        feedback: 'PERFECT SECURITY HYGIENE: Utility companies send notices through registered headers with your consumer account number, never from personal mobile numbers.',
        riskImpact: 'Safe',
      },
      {
        id: 'opt-4c',
        label: 'Pay ₹10 quickly just in case the power goes off.',
        isCorrect: false,
        feedback: 'HIGH RISK: The ₹10 payment gateway is a spoofed credential stealer designed to capture your debit card CVV and OTP.',
        riskImpact: 'High Risk',
      },
    ],
    lessonOutcome: 'Utility notices never originate from 10-digit personal mobile numbers or mandate APK downloads.',
    keyRule: 'Rule #4: Never install APK files sent via WhatsApp or SMS.',
  },
];

interface LocalizedScenarioOverlay {
  title: string;
  category: string;
  difficulty: string;
  claimedEntity: string;
  urgencyTime: string;
  scenarioText: string;
  keyRule: string;
  options: Record<string, { label: string; feedback: string; riskImpact: string }>;
}

const SCENARIO_LOCALIZATIONS: Record<Exclude<AppLanguage, 'en'>, Record<string, LocalizedScenarioOverlay>> = {
  kn: {
    'sim-1': {
      title: 'ಮಾರ್ಕೆಟ್‌ಪ್ಲೇಸ್ ಖರೀದಿದಾರರ "ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಹಣ ಪಡೆಯಿರಿ" ಆಫರ್',
      category: 'UPI ವಂಚನೆ',
      difficulty: 'ಆರಂಭಿಕ',
      claimedEntity: 'ಮಿಲಿಟರಿ ಕಂಟೋನ್ಮೆಂಟ್ ಖರೀದಿದಾರ',
      urgencyTime: 'ತಕ್ಷಣದ ಬುಕಿಂಗ್',
      scenarioText:
        'ನೀವು ₹4,500 ಗೆ ಸ್ಟಡಿ ಟೇಬಲ್ ಪಟ್ಟಿ ಮಾಡಿದ್ದೀರಿ. ಒಬ್ಬ ಖರೀದಿದಾರ ಚೌಕಾಶಿ ಮಾಡದೆ ತಕ್ಷಣ ಸಂದೇಶ ಕಳುಹಿಸಿ QR ಕೋಡ್ ಕಳುಹಿಸುತ್ತಾರೆ: "ನಾನು ಬೇಸ್‌ನಲ್ಲಿ ಕರ್ತವ್ಯದಲ್ಲಿದ್ದೇನೆ, ನಾಳೆ ನನ್ನ ಡ್ರೈವರ್ ಪಿಕ್ ಅಪ್ ಮಾಡುತ್ತಾರೆ. ₹4,500 ಮುಂಗಡ ಪಡೆಯಲು Google Pay ಅಥವಾ PhonePe ನಲ್ಲಿ ಈ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ನಿಮ್ಮ UPI PIN ನಮೂದಿಸಿ."',
      keyRule: 'ನಿಯಮ #1: ಹಣ ಪಡೆಯಲು ಎಂದಿಗೂ ನಿಮ್ಮ UPI PIN ಟೈಪ್ ಮಾಡಬೇಡಿ.',
      options: {
        'opt-1a': {
          label: 'ಅವರಲ್ಲಿ ಆರ್ಮಿ ಬ್ಯಾಡ್ಜ್ ಫೋಟೋ ಇರುವುದರಿಂದ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ UPI PIN ನಮೂದಿಸಿ.',
          feedback: 'ಗಂಭೀರ ವೈಫಲ್ಯ: UPI PIN ನಮೂದಿಸುವುದರಿಂದ ಯಾವಾಗಲೂ ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಹಣ ಕಡಿತಗೊಳ್ಳುತ್ತದೆ. QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡುವುದರಿಂದ ನೀವು ಪಾವತಿಸುವವರಾಗುತ್ತೀರಿ ಮತ್ತು ₹4,500 ಕಳೆದುಕೊಳ್ಳುತ್ತೀರಿ.',
          riskImpact: 'ಅಪಾಯಕ್ಕೊಳಗಾಗಿದೆ',
        },
        'opt-1b': {
          label: 'ಯಾವುದೇ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಲು ನಿರಾಕರಿಸಿ. UPI ನಲ್ಲಿ ಹಣ ಪಡೆಯಲು UPI ID/ಸಂಖ್ಯೆ ಮಾತ್ರ ಸಾಕು, PIN ಬೇಕಿಲ್ಲ ಎಂದು ತಿಳಿಸಿ.',
          feedback: 'ಅತ್ಯುತ್ತಮ ರಕ್ಷಣೆ: UPI ವ್ಯವಸ್ಥೆಯ ಸರಿಯಾದ ಪಾಲನೆ. ಹಣ ಪಡೆಯಲು ಸ್ವೀಕರಿಸುವವರಿಂದ ಯಾವುದೇ PIN ಅಥವಾ ಸ್ಕ್ಯಾನ್ ಅಗತ್ಯವಿಲ್ಲ.',
          riskImpact: 'ಸುರಕ್ಷಿತ',
        },
        'opt-1c': {
          label: 'ಪರೀಕ್ಷಿಸಲು ಮೊದಲು QR ಮೂಲಕ ಅರ್ಧ ಹಣ ಕಳುಹಿಸಲು ಹೇಳಿ.',
          feedback: 'ಅಸುರಕ್ಷಿತ: ಕಡಿಮೆ ಮೊತ್ತದೊಂದಿಗೆ ಪರೀಕ್ಷಿಸಿದರೂ ನೀವು UPI PIN ನಮೂದಿಸಿದಾಗ ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಖಾತೆಯಿಂದಲೇ ಹಣ ಕಡಿತಗೊಳ್ಳುತ್ತದೆ.',
          riskImpact: 'ಹೆಚ್ಚಿನ ಅಪಾಯ',
        },
      },
    },
    'sim-2': {
      title: 'ಬ್ಯಾಂಕ್ KYC ನಿಷ್ಕ್ರಿಯಗೊಳ್ಳುವ ಭಯದ SMS',
      category: 'ಫಿಶಿಂಗ್ ಸಂದೇಶ',
      difficulty: 'ಆರಂಭಿಕ',
      claimedEntity: 'HDFC ನೆಟ್‌ಬ್ಯಾಂಕಿಂಗ್ ಭದ್ರತಾ ವಿಭಾಗ',
      urgencyTime: 'ಬ್ಲಾಕ್ ಆಗುವ ಮೊದಲು 2 ಗಂಟೆಗಳು',
      scenarioText:
        'ನಿಮಗೆ ಒಂದು SMS ಬರುತ್ತದೆ: "Dear Customer, your NetBanking access is frozen due to pending PAN/KYC linking. Click http://hdfc-bank-kyc-update.xyz to submit your Aadhaar, NetBanking password and OTP to unblock immediately."',
      keyRule: 'ನಿಯಮ #2: ಬ್ಯಾಂಕಿಂಗ್ ಪರಿಶೀಲನೆಗಾಗಿ SMS ಲಿಂಕ್‌ಗಳನ್ನು ಎಂದಿಗೂ ಕ್ಲಿಕ್ ಮಾಡಬೇಡಿ.',
      options: {
        'opt-2a': {
          label: 'ನಿಮ್ಮ ಕಾರ್ಡ್ ಬ್ಲಾಕ್ ಆಗುವ ಮೊದಲು ವೇಗವಾಗಿ ಲಿಂಕ್ ಕ್ಲಿಕ್ ಮಾಡಿ ಲಾಗಿನ್ ವಿವರಗಳನ್ನು ಸಲ್ಲಿಸಿ.',
          feedback: 'ಗಂಭೀರ ಅಪಾಯ: http://hdfc-bank-kyc-update.xyz ಎಂಬುದು ಅನಧಿಕೃತ .xyz ಡೊಮೇನ್ ಬಳಸುವ ನಕಲಿ ಫಿಶಿಂಗ್ ತಾಣವಾಗಿದೆ. ದಾಳಿಕೋರರು ನಿಮ್ಮ ಬ್ಯಾಂಕಿಂಗ್ ಖಾತೆಯನ್ನು ಹೈಜಾಕ್ ಮಾಡುತ್ತಾರೆ.',
          riskImpact: 'ಅಪಾಯಕ್ಕೊಳಗಾಗಿದೆ',
        },
        'opt-2b': {
          label: 'ಲಿಂಕ್ ನಿರ್ಲಕ್ಷಿಸಿ. ಖಾತೆ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಲು ಫೋನ್‌ನಲ್ಲಿರುವ ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ಆ್ಯಪ್ ನೇರವಾಗಿ ತೆರೆಯಿರಿ ಮತ್ತು SMS ಅನ್ನು phishing@hdfcbank.com ಗೆ ವರದಿ ಮಾಡಿ.',
          feedback: 'ಸರಿಯಾದ ರಕ್ಷಣಾತ್ಮಕ ಕ್ರಮ: ಯಾವಾಗಲೂ ಅಧಿಕೃತ ಆ್ಯಪ್‌ಗಳ ಮೂಲಕವೇ ಪರಿಶೀಲಿಸಿ. ಬ್ಯಾಂಕುಗಳು KYC ಗಾಗಿ ಮೂರನೇ ವ್ಯಕ್ತಿಯ .xyz ಲಿಂಕ್‌ಗಳನ್ನು ಕಳುಹಿಸುವುದಿಲ್ಲ.',
          riskImpact: 'ಸುರಕ್ಷಿತ',
        },
        'opt-2c': {
          label: 'ಖಾತೆ ಏಕೆ ಬ್ಲಾಕ್ ಆಗಿದೆ ಎಂದು ಕೇಳಿ SMS ಗೆ ಉತ್ತರಿಸಿ.',
          feedback: 'ನಿಷ್ಪ್ರಯೋಜಕ: ಸ್ವಯಂಚಾಲಿತ ವಂಚನೆ ಸಂಖ್ಯೆಗಳಿಗೆ ಉತ್ತರಿಸುವುದರಿಂದ ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಸಕ್ರಿಯವಾಗಿದೆ ಎಂದು ದೃಢಪಟ್ಟು ಇನ್ನಷ್ಟು ದಾಳಿಗಳು ಬರಬಹುದು.',
          riskImpact: 'ಹೆಚ್ಚಿನ ಅಪಾಯ',
        },
      },
    },
    'sim-3': {
      title: 'ಡಿಜಿಟಲ್ ಅರೆಸ್ಟ್ / ಸೈಬರ್ ಪೊಲೀಸ್ ವೀಡಿಯೊ ಸುಲಿಗೆ',
      category: 'ನಕಲಿ ಗುರುತು ಕರೆ',
      difficulty: 'ಮಧ್ಯಮ',
      claimedEntity: 'CBI / ದೆಹಲಿ ಪೊಲೀಸ್ ಸೈಬರ್ ಸೆಲ್',
      urgencyTime: 'ತಕ್ಷಣದ ಬಂಧನ ವಾರಂಟ್',
      scenarioText:
        'ಪೊಲೀಸ್ ಹಿನ್ನೆಲೆಯ ಮುಂದೆ ಕುಳಿತ ಅಧಿಕಾರಿಯನ್ನು ತೋರಿಸುವ ವೀಡಿಯೊ ಕರೆ ನಿಮಗೆ ಬರುತ್ತದೆ. ನಿಮ್ಮ ಹೆಸರಿನಲ್ಲಿ ಕಾಂಬೋಡಿಯಾಗೆ ಕಳುಹಿಸಲಾದ FedEx ಪಾರ್ಸೆಲ್‌ನಲ್ಲಿ ಪಾಸ್‌ಪೋರ್ಟ್‌ಗಳು ಮತ್ತು ಮಾದಕ ದ್ರವ್ಯಗಳು ಸಿಕ್ಕಿವೆ ಎಂದು ಹೇಳುತ್ತಾರೆ. ತಕ್ಷಣದ ಬಂಧನದಿಂದ ತಪ್ಪಿಸಿಕೊಳ್ಳಲು ನಿಮ್ಮ ಉಳಿತಾಯದ ಹಣವನ್ನು "ರಿಸರ್ವ್ ಬ್ಯಾಂಕ್ ಪರಿಶೀಲನಾ ಎಸ್ಕ್ರೊ ಖಾತೆ"ಗೆ ವರ್ಗಾಯಿಸಲು ಆದೇಶಿಸುತ್ತಾರೆ.',
      keyRule: 'ನಿಯಮ #3: "ಡಿಜಿಟಲ್ ಅರೆಸ್ಟ್" 100% ನಕಲಿ. ಕರೆ ಕಡಿತಗೊಳಿಸಿ ಮತ್ತು 1930 ಗೆ ವರದಿ ಮಾಡಿ.',
      options: {
        'opt-3a': {
          label: 'ನಿಮ್ಮ ನಿರಪರಾಧಿತ್ವ ಸಾಬೀತುಪಡಿಸಲು ಮತ್ತು ಜೈಲು ತಪ್ಪಿಸಲು ತಕ್ಷಣವೇ ₹50,000 ಅನ್ನು ಎಸ್ಕ್ರೊ ಖಾತೆಗೆ ವರ್ಗಾಯಿಸಿ.',
          feedback: 'ತೀವ್ರ ಆರ್ಥಿಕ ನಷ್ಟ: "ಡಿಜಿಟಲ್ ಅರೆಸ್ಟ್" ಒಂದು ಸಂಪೂರ್ಣ ನಕಲಿ ನಾಟಕವಾಗಿದೆ. ಭಾರತೀಯ ಪೊಲೀಸರು, CBI ಅಥವಾ ನ್ಯಾಯಾಲಯಗಳು ವೀಡಿಯೊ ಕರೆ ಮೂಲಕ ಬಂಧಿಸುವುದಿಲ್ಲ ಅಥವಾ ಪರಿಶೀಲನೆಗೆ ಹಣ ಕೇಳುವುದಿಲ್ಲ.',
          riskImpact: 'ಅಪಾಯಕ್ಕೊಳಗಾಗಿದೆ',
        },
        'opt-3b': {
          label: 'ತಕ್ಷಣ ಕರೆ ಕಡಿತಗೊಳಿಸಿ. ಯಾವುದೇ ಹಣ ವರ್ಗಾಯಿಸಬೇಡಿ. 1930 ಗೆ ಕರೆ ಮಾಡಿ ಮತ್ತು ಹತ್ತಿರದ ಪೊಲೀಸ್ ಠಾಣೆಗೆ ವರದಿ ಮಾಡಿ.',
          feedback: 'ಅತ್ಯುತ್ತಮ ಧೈರ್ಯ ಮತ್ತು ಸಂಯಮ: ಕರೆ ಕಡಿತಗೊಳಿಸುವುದರಿಂದ ವಂಚಕರ ಒತ್ತಡ ತಪ್ಪುತ್ತದೆ. ಕಾನೂನು ಜಾರಿ ಸಂಸ್ಥೆಗಳು ಆರೋಪ ಮುಕ್ತಗೊಳಿಸಲು ಎಂದಿಗೂ ಹಣ ಕೇಳುವುದಿಲ್ಲ.',
          riskImpact: 'ಸುರಕ್ಷಿತ',
        },
        'opt-3c': {
          label: 'ಅಧಿಕಾರಿಯ ಬ್ಯಾಡ್ಜ್ ID ಕೇಳಿ ಮತ್ತು ನಾಳೆ ಪಾವತಿಸುವುದಾಗಿ ಭರವಸೆ ನೀಡಿ.',
          feedback: 'ಅಪಾಯಕಾರಿ: ವಂಚಕರು ನಕಲಿ ಪೊಲೀಸ್ ID ಮತ್ತು ನಕಲಿ ವಾರಂಟ್‌ಗಳನ್ನು ತಯಾರಿಸುತ್ತಾರೆ. ಮಾತು ಮುಂದುವರಿಸುವುದರಿಂದ ಮಾನಸಿಕ ಒತ್ತಡ ಹೆಚ್ಚಾಗುತ್ತದೆ.',
          riskImpact: 'ಹೆಚ್ಚಿನ ಅಪಾಯ',
        },
      },
    },
    'sim-4': {
      title: 'ರಾತ್ರಿ 9:30 ಕ್ಕೆ ವಿದ್ಯುತ್ ಬಿಲ್ ಸಂಪರ್ಕ ಕಡಿತದ ಬೆದರಿಕೆ',
      category: 'ಫಿಶಿಂಗ್ ಸಂದೇಶ',
      difficulty: 'ಮಧ್ಯಮ',
      claimedEntity: 'ರಾಜ್ಯ ವಿದ್ಯುತ್ ಸರಬರಾಜು ಮಂಡಳಿ',
      urgencyTime: 'ಇಂದು ರಾತ್ರಿ 9:30 ಕ್ಕೆ ವಿದ್ಯುತ್ ಕಡಿತ',
      scenarioText:
        'ಸಂಜೆ 7:00 ಗಂಟೆಗೆ ಒಂದು SMS ಬರುತ್ತದೆ: "Dear consumer, your electricity will be disconnected tonight at 9:30 PM because your last payment did not update. Call officer R.K. Sharma at 98112-99812 to pay ₹10 update fee via APK app."',
      keyRule: 'ನಿಯಮ #4: WhatsApp ಅಥವಾ SMS ಮೂಲಕ ಕಳುಹಿಸಿದ APK ಫೈಲ್‌ಗಳನ್ನು ಎಂದಿಗೂ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಬೇಡಿ.',
      options: {
        'opt-4a': {
          label: 'ಆ ಸಂಖ್ಯೆಗೆ ಕರೆ ಮಾಡಿ ಅಧಿಕಾರಿ ಕಳುಹಿಸಿದ ಬೆಂಬಲ APK ಫೈಲ್ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಿ.',
          feedback: 'ಸಾಧನ ಹೈಜಾಕ್: ಆ APK ಫೈಲ್ ನಿಮ್ಮ SMS OTP ಗಳನ್ನು ಓದುವ ಮತ್ತು ಬ್ಯಾಂಕ್ ಖಾತೆಗಳಿಂದ ಹಣ ದೋಚುವ ಮಾಲ್‌ವೇರ್ (RAT) ಆಗಿದೆ.',
          riskImpact: 'ಅಪಾಯಕ್ಕೊಳಗಾಗಿದೆ',
        },
        'opt-4b': {
          label: 'ನಿಮ್ಮ ರಾಜ್ಯ ವಿದ್ಯುತ್ ಮಂಡಳಿಯ ಅಧಿಕೃತ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಅಥವಾ ಅಧಿಕೃತ ಪಾವತಿ ಆ್ಯಪ್‌ನಲ್ಲಿ ಗ್ರಾಹಕ ಸಂಖ್ಯೆಯ ಮೂಲಕ ಸ್ವತಂತ್ರವಾಗಿ ಬಿಲ್ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ.',
          feedback: 'ಪರಿಪೂರ್ಣ ಭದ್ರತಾ ಅಭ್ಯಾಸ: ವಿದ್ಯುತ್ ಸಂಸ್ಥೆಗಳು ನೋಂದಾಯಿತ ಹೆಡರ್‌ಗಳಿಂದ ಮಾತ್ರ ಸೂಚನೆ ನೀಡುತ್ತವೆ, ವೈಯಕ್ತಿಕ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಗಳಿಂದಲ್ಲ.',
          riskImpact: 'ಸುರಕ್ಷಿತ',
        },
        'opt-4c': {
          label: 'ವಿದ್ಯುತ್ ಕಡಿತವಾಗದಿರಲಿ ಎಂದು ಬೇಗನೆ ₹10 ಪಾವತಿಸಿ.',
          feedback: 'ಹೆಚ್ಚಿನ ಅಪಾಯ: ₹10 ಪಾವತಿ ಗೇಟ್‌ವೇ ನಿಮ್ಮ ಡೆಬಿಟ್ ಕಾರ್ಡ್ CVV ಮತ್ತು OTP ಕದಿಯಲು ವಿನ್ಯಾಸಗೊಳಿಸಿದ ನಕಲಿ ಪುಟವಾಗಿದೆ.',
          riskImpact: 'ಹೆಚ್ಚಿನ ಅಪಾಯ',
        },
      },
    },
  },
  hi: {
    'sim-1': {
      title: 'मार्केटप्लेस खरीदार का "स्कैन करके पैसे पाएं" ऑफर',
      category: 'UPI धोखाधड़ी',
      difficulty: 'शुरुआती',
      claimedEntity: 'सैन्य छावनी खरीदार',
      urgencyTime: 'तत्काल बुकिंग',
      scenarioText:
        'आपने ₹4,500 में एक स्टडी टेबल लिस्ट की। एक खरीदार बिना मोलभाव किए तुरंत संदेश भेजता है और एक QR कोड भेजता है: "मैं बेस पर तैनात हूं, कल मेरा ड्राइवर सामान ले लेगा। ₹4,500 एडवांस पाने के लिए Google Pay या PhonePe पर यह QR कोड स्कैन करें और अपना UPI PIN डालें।"',
      keyRule: 'नियम #1: पैसे प्राप्त करने के लिए कभी भी अपना UPI PIN न डालें।',
      options: {
        'opt-1a': {
          label: 'चूंकि उसके पास आर्मी बैज की फोटो है, इसलिए QR कोड स्कैन करें और UPI PIN दर्ज करें।',
          feedback: 'गंभीर विफलता: UPI PIN दर्ज करने से हमेशा आपके खाते से पैसे कटते हैं। QR कोड स्कैन करने से आप भुगतानकर्ता बन जाते हैं और ₹4,500 कट जाएंगे।',
          riskImpact: 'समझौता हुआ',
        },
        'opt-1b': {
          label: 'कोई भी QR कोड स्कैन करने से मना करें। बताएं कि UPI पर पैसे पाने के लिए केवल UPI ID/नंबर साझा करना होता है, PIN नहीं।',
          feedback: 'उत्कृष्ट बचाव: UPI नियमों का सही पालन। पैसे प्राप्त करने के लिए प्राप्तकर्ता को किसी PIN या स्कैन की आवश्यकता नहीं होती।',
          riskImpact: 'सुरक्षित',
        },
        'opt-1c': {
          label: 'जांचने के लिए उससे पहले QR के जरिए आधे पैसे भेजने को कहें।',
          feedback: 'असुरक्षित: कम राशि के साथ परीक्षण करने पर भी UPI PIN डालने पर आपके ही बैंक खाते से पैसे कटेंगे।',
          riskImpact: 'उच्च जोखिम',
        },
      },
    },
    'sim-2': {
      title: 'बैंक KYC बंद होने की घबराहट वाला SMS',
      category: 'फ़िशिंग संदेश',
      difficulty: 'शुरुआती',
      claimedEntity: 'HDFC नेटबैंकिंग सुरक्षा डेस्क',
      urgencyTime: 'ब्लॉक होने से पहले 2 घंटे',
      scenarioText:
        'आपको एक SMS मिलता है: "Dear Customer, your NetBanking access is frozen due to pending PAN/KYC linking. Click http://hdfc-bank-kyc-update.xyz to submit your Aadhaar, NetBanking password and OTP to unblock immediately."',
      keyRule: 'नियम #2: बैंकिंग सत्यापन के लिए कभी भी SMS लिंक पर क्लिक न करें।',
      options: {
        'opt-2a': {
          label: 'कार्ड फ्रीज होने से पहले तुरंत लिंक पर क्लिक करके लॉगिन विवरण जमा करें।',
          feedback: 'गंभीर जोखिम: http://hdfc-bank-kyc-update.xyz अनधिकृत .xyz डोमेन का उपयोग करने वाली फ़िशिंग साइट है। हमलावर आपका बैंक सत्र हाईजैक कर लेंगे।',
          riskImpact: 'समझौता हुआ',
        },
        'opt-2b': {
          label: 'लिंक को अनदेखा करें। खाता स्थिति देखने के लिए फोन पर सीधे आधिकारिक बैंक ऐप खोलें और SMS को phishing@hdfcbank.com पर रिपोर्ट करें।',
          feedback: 'सही सुरक्षात्मक कदम: हमेशा आधिकारिक ऐप से ही जांच करें। बैंक KYC के लिए तीसरे पक्ष के .xyz लिंक नहीं भेजते।',
          riskImpact: 'सुरक्षित',
        },
        'opt-2c': {
          label: 'SMS का जवाब देकर पूछें कि खाता क्यों ब्लॉक हुआ है।',
          feedback: 'निष्प्रभावी: बल्क स्मिशिंग नंबरों पर जवाब देने से आपका नंबर सक्रिय होने की पुष्टि हो जाती है और आगे लक्षित हमले हो सकते हैं।',
          riskImpact: 'उच्च जोखिम',
        },
      },
    },
    'sim-3': {
      title: 'डिजिटल अरेस्ट / साइबर क्राइम पुलिस वीडियो जबरन वसूली',
      category: 'प्रतिरूपण कॉल',
      difficulty: 'मध्यम',
      claimedEntity: 'CBI / दिल्ली पुलिस साइबर सेल',
      urgencyTime: 'तत्काल गिरफ्तारी वारंट',
      scenarioText:
        'आपको पुलिस बैकड्रॉप के सामने बैठे एक अधिकारी का वीडियो कॉल आता है। वह कहता है कि आपके नाम से कंबोडिया भेजे गए FedEx पार्सल में पासपोर्ट और नशीले पदार्थ पकड़े गए हैं। तुरंत गिरफ्तारी से बचने के लिए वह आपको अपनी बचत राशि "रिजर्व बैंक वेरिफिकेशन एस्क्रो अकाउंट" में ट्रांसफर करने का आदेश देता है।',
      keyRule: 'नियम #3: "डिजिटल अरेस्ट" 100% नकली है। कॉल काटें और 1930 पर रिपोर्ट करें।',
      options: {
        'opt-3a': {
          label: 'अपनी बेगुनाही साबित करने और जेल से बचने के लिए तुरंत एस्क्रो खाते में ₹50,000 ट्रांसफर करें।',
          feedback: 'अत्यधिक वित्तीय नुकसान: "डिजिटल अरेस्ट" एक मनगढ़ंत झांसा है। भारतीय पुलिस, CBI या अदालतें कभी भी वीडियो कॉल पर गिरफ्तारी नहीं करतीं या जांच के लिए पैसे नहीं मांगतीं।',
          riskImpact: 'समझौता हुआ',
        },
        'opt-3b': {
          label: 'तुरंत कॉल काटें। कोई पैसा ट्रांसफर न करें। 1930 डायल करें और नजदीकी पुलिस स्टेशन में रिपोर्ट करें।',
          feedback: 'उत्कृष्ट सूझबूझ: कॉल काटने से ठग का दबाव समाप्त होता है। कानून प्रवर्तन एजेंसियां आरोप हटाने के लिए कभी पैसे नहीं मांगतीं।',
          riskImpact: 'सुरक्षित',
        },
        'opt-3c': {
          label: 'अधिकारी का बैज ID पूछें और कल भुगतान करने का वादा करें।',
          feedback: 'खतरनाक: ठग नकली पुलिस ID, जाली वारंट और नकली कोर्ट मुहर बना लेते हैं। बातचीत जारी रखने से मानसिक दबाव बढ़ता है।',
          riskImpact: 'उच्च जोखिम',
        },
      },
    },
    'sim-4': {
      title: 'बिजली बिल रात 9:30 बजे कनेक्शन काटने की धमकी',
      category: 'फ़िशिंग संदेश',
      difficulty: 'मध्यम',
      claimedEntity: 'राज्य विद्युत आपूर्ति बोर्ड',
      urgencyTime: 'आज रात 9:30 बजे बिजली कटौती',
      scenarioText:
        'शाम 7:00 बजे एक SMS आता है: "Dear consumer, your electricity will be disconnected tonight at 9:30 PM because your last payment did not update. Call officer R.K. Sharma at 98112-99812 to pay ₹10 update fee via APK app."',
      keyRule: 'नियम #4: WhatsApp या SMS द्वारा भेजी गई APK फ़ाइलें कभी इंस्टॉल न करें।',
      options: {
        'opt-4a': {
          label: 'नंबर पर कॉल करें और अधिकारी द्वारा भेजी गई सपोर्ट APK फ़ाइल इंस्टॉल करें।',
          feedback: 'डिवाइस हाईजैक: यह APK फ़ाइल एक रिमोट-एक्सेस ट्रोजन (RAT) है जो आपके SMS OTP पढ़ती है और चुपचाप बैंक खाता खाली कर देती है।',
          riskImpact: 'समझौता हुआ',
        },
        'opt-4b': {
          label: 'राज्य बिजली बोर्ड के आधिकारिक पोर्टल या आधिकारिक भुगतान ऐप पर अपनी उपभोक्ता संख्या से स्वतंत्र रूप से बिल स्थिति जांचें।',
          feedback: 'उत्तम सुरक्षा आदत: बिजली कंपनियां पंजीकृत हेडर से नोटिस भेजती हैं, निजी मोबाइल नंबरों से नहीं।',
          riskImpact: 'सुरक्षित',
        },
        'opt-4c': {
          label: 'बिजली न कटे इसके लिए जल्दी से ₹10 का भुगतान कर दें।',
          feedback: 'उच्च जोखिम: ₹10 का भुगतान गेटवे आपके डेबिट कार्ड CVV और OTP चुराने के लिए बनाया गया नकली पेज है।',
          riskImpact: 'उच्च जोखिम',
        },
      },
    },
  },
};

export const AwarenessSimulatorModule: React.FC = () => {
  const { language, t } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const [currentScenarioIndex, setCurrentScenarioIndex] = useState(0);
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('All');
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [userScore, setUserScore] = useState(0);
  const [completedScenarios, setCompletedScenarios] = useState<string[]>([]);
  const [answersLog, setAnswersLog] = useState<Record<string, string>>({});

  const computeScoreFromAnswers = (answers: Record<string, string>): number => {
    let total = 0;
    for (const scen of SIMULATOR_SCENARIOS) {
      const chosenId = answers[scen.id];
      if (!chosenId) continue;
      const opt = scen.options.find((o) => o.id === chosenId);
      if (opt?.isCorrect) {
        total += 25;
      }
    }
    return Math.min(total, 100);
  };

  useEffect(() => {
    const progress = getSimulatorProgress();
    const validAnswers = progress.answers || {};
    const validCompleted = Array.from(
      new Set(
        (progress.completedScenarioIds || []).filter((id) =>
          SIMULATOR_SCENARIOS.some((s) => s.id === id)
        )
      )
    );
    const computedScore = computeScoreFromAnswers(validAnswers);
    setUserScore(computedScore);
    setCompletedScenarios(validCompleted);
    setAnswersLog(validAnswers);
    const firstScen = SIMULATOR_SCENARIOS[0];
    if (firstScen && validAnswers[firstScen.id]) {
      setSelectedOptionId(validAnswers[firstScen.id]);
      setShowFeedback(true);
    }
  }, []);

  const filteredScenarios = SIMULATOR_SCENARIOS.filter(
    (s) => selectedDifficulty === 'All' || s.difficulty === selectedDifficulty
  );

  const safeCurrentIndex = Math.min(currentScenarioIndex, Math.max(0, filteredScenarios.length - 1));
  const currentScenario = filteredScenarios[safeCurrentIndex] || SIMULATOR_SCENARIOS[0];

  const syncScenarioSelection = (scen: SimulatorScenario | undefined, answers: Record<string, string>) => {
    const existingChoice = scen ? answers[scen.id] : undefined;
    setSelectedOptionId(existingChoice || null);
    setShowFeedback(Boolean(existingChoice));
  };

  const handleSelectOption = (option: SimulatorOption) => {
    if (showFeedback || answersLog[currentScenario.id]) return;
    setSelectedOptionId(option.id);
    setShowFeedback(true);

    const newAnswers = { ...answersLog, [currentScenario.id]: option.id };
    const newCompleted = Array.from(new Set([...completedScenarios, currentScenario.id]));
    const newScore = computeScoreFromAnswers(newAnswers);

    setUserScore(newScore);
    setCompletedScenarios(newCompleted);
    setAnswersLog(newAnswers);

    saveSimulatorProgress({
      completedScenarioIds: newCompleted,
      score: newScore,
      answers: newAnswers,
    });
  };

  const handleNext = () => {
    if (safeCurrentIndex < filteredScenarios.length - 1) {
      const nextIdx = safeCurrentIndex + 1;
      setCurrentScenarioIndex(nextIdx);
      syncScenarioSelection(filteredScenarios[nextIdx], answersLog);
    }
  };

  const handleReset = () => {
    setCurrentScenarioIndex(0);
    setSelectedOptionId(null);
    setShowFeedback(false);
    setUserScore(0);
    setCompletedScenarios([]);
    setAnswersLog({});
    saveSimulatorProgress({
      completedScenarioIds: [],
      score: 0,
      answers: {},
    });
  };

  const selectedOption = currentScenario.options.find((o) => o.id === selectedOptionId);
  const scenarioOverlay =
    language !== 'en' ? SCENARIO_LOCALIZATIONS[language]?.[currentScenario.id] : undefined;
  const displayTitle = scenarioOverlay?.title || currentScenario.title;
  const displayCategory = scenarioOverlay?.category || currentScenario.category;
  const displayDifficulty = scenarioOverlay?.difficulty || currentScenario.difficulty;
  const displayClaimedEntity = scenarioOverlay?.claimedEntity || currentScenario.metadata.claimedEntity;
  const displayUrgency = scenarioOverlay?.urgencyTime || currentScenario.metadata.urgencyTime;
  const displayScenarioText = scenarioOverlay?.scenarioText || currentScenario.scenarioText;
  const displayKeyRule = scenarioOverlay?.keyRule || currentScenario.keyRule;
  const translateDifficulty = (diff: 'All' | 'Beginner' | 'Intermediate') => {
    if (diff === 'All') return t('common.all');
    if (diff === 'Beginner') return L('Beginner', 'ಆರಂಭಿಕ', 'शुरुआती');
    return L('Intermediate', 'ಮಧ್ಯಮ', 'मध्यम');
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <GraduationCap className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>{t('simulator.title')}</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            {t('simulator.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="self-start sm:self-auto min-h-[44px] sm:min-h-0 flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
        >
          <RotateCcw className="h-4 w-4" />
          <span>{t('simulator.restartAll')}</span>
        </button>
      </div>

      {/* Difficulty Filter Tabs & Scenario Level Selectors */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-[#0c1427] p-1.5 text-xs sm:text-sm w-full sm:w-auto">
          {(['All', 'Beginner', 'Intermediate'] as const).map((diff) => (
            <button
              key={diff}
              type="button"
              onClick={() => {
                setSelectedDifficulty(diff);
                setCurrentScenarioIndex(0);
                const nextList = SIMULATOR_SCENARIOS.filter(
                  (s) => diff === 'All' || s.difficulty === diff
                );
                syncScenarioSelection(nextList[0], answersLog);
              }}
              className={`flex-1 sm:flex-initial min-h-[40px] px-3 sm:px-3.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                selectedDifficulty === diff
                  ? 'bg-gradient-to-r from-cyan-500 to-purple-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {translateDifficulty(diff)}
            </button>
          ))}
        </div>

        {/* Level Selector Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {filteredScenarios.map((scen, idx) => {
            const isCompleted = completedScenarios.includes(scen.id);
            const isCurrent = idx === safeCurrentIndex;
            return (
              <button
                key={scen.id}
                onClick={() => {
                  setCurrentScenarioIndex(idx);
                  syncScenarioSelection(scen, answersLog);
                }}
                className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] px-3 rounded-xl font-mono text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  isCurrent
                    ? 'border-2 border-cyan-400 bg-cyan-950 text-cyan-300 shadow-md'
                    : isCompleted
                    ? 'border border-emerald-500/50 bg-emerald-950/40 text-emerald-400'
                    : 'border border-slate-800 bg-slate-900/60 text-slate-500 hover:text-slate-300'
                }`}
              >
                <span>#{idx + 1}</span>
                {isCompleted && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Progress & Readiness Row with 3D DepthCards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <DepthCard glow="cyan">
          <span className="text-xs uppercase tracking-wider font-mono text-slate-400 font-bold">
            {t('simulator.scoreLabel')}
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-cyan-400 mt-1">
            {userScore} / 100
          </div>
          <div className="text-xs sm:text-sm text-cyan-300 font-medium mt-1">
            {userScore >= 75
              ? L('Shield Master', 'ಶೀಲ್ಡ್ ಮಾಸ್ಟರ್', 'शील्ड मास्टर')
              : userScore >= 50
                ? L('Vigilant Defender', 'ಜಾಗೃತ ರಕ್ಷಕ', 'सतर्क रक्षक')
                : L('Novice Sentinel', 'ನವ ರಕ್ಷಕ', 'नव रक्षक')}
          </div>
        </DepthCard>

        <DepthCard glow="emerald">
          <span className="text-xs uppercase tracking-wider font-mono text-slate-400 font-bold">
            {t('simulator.progress')}
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-400 mt-1">
            {completedScenarios.length} / {SIMULATOR_SCENARIOS.length}
          </div>
          <div className="text-xs sm:text-sm text-emerald-300 font-medium mt-1">
            {L('Realistic attack scenarios', 'ವಾಸ್ತವಿಕ ದಾಳಿ ಸನ್ನಿವೇಶಗಳು', 'वास्तविक हमले के परिदृश्य')}
          </div>
        </DepthCard>

        <DepthCard glow="purple">
          <span className="text-xs uppercase tracking-wider font-mono text-slate-400 font-bold">
            {L('Current Scenario Level', 'ಪ್ರಸ್ತುತ ಸನ್ನಿವೇಶ ಮಟ್ಟ', 'वर्तमान परिदृश्य स्तर')}
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-purple-300 mt-1">
            #{safeCurrentIndex + 1}
          </div>
          <div className="text-xs sm:text-sm text-purple-300 font-medium mt-1">
            {displayCategory} ({displayDifficulty})
          </div>
        </DepthCard>
      </div>

      {/* Active Attack Scenario Holographic Panel */}
      <HolographicPanel
        title={`${L('Scenario', 'ಸನ್ನಿವೇಶ', 'परिदृश्य')} #${safeCurrentIndex + 1}: ${displayTitle}`}
        subtitle={`${L('Claimed Entity', 'ಹೇಳಿಕೊಂಡ ಸಂಸ್ಥೆ', 'दावा की गई संस्था')}: ${displayClaimedEntity} · ${L('Urgency', 'ತುರ್ತು', 'तात्कालिकता')}: ${displayUrgency}`}
        icon={<Target className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
      >
        <div className="space-y-6">
          {/* Attack Scenario Narrative Text */}
          <div className="rounded-2xl border border-slate-700 bg-[#060c1d] p-3.5 sm:p-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono text-amber-400 uppercase font-bold">
              <span>{L('Attack Simulation In Progress:', 'ದಾಳಿ ಸಿಮ್ಯುಲೇಶನ್ ಪ್ರಗತಿಯಲ್ಲಿದೆ:', 'हमला सिमुलेशन जारी है:')}</span>
            </div>
            <p className="text-sm sm:text-lg text-slate-100 leading-relaxed font-sans font-medium [overflow-wrap:anywhere]">
              "{displayScenarioText}"
            </p>
          </div>

          {/* Interactive Response Options */}
          <div className="space-y-3">
            <label className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300">
              {t('simulator.chooseAction')}
            </label>

            {currentScenario.options.map((option) => {
              const isSelected = selectedOptionId === option.id;
              const optOverlay = scenarioOverlay?.options[option.id];
              const optLabel = optOverlay?.label || option.label;
              let optionStyle = 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-slate-700 hover:bg-slate-800/80';

              if (showFeedback) {
                if (option.isCorrect) {
                  optionStyle = 'border-emerald-500 bg-emerald-950/40 text-emerald-200 shadow-md shadow-emerald-500/20';
                } else if (isSelected) {
                  optionStyle = 'border-rose-500 bg-rose-950/40 text-rose-200 shadow-md shadow-rose-500/20';
                } else {
                  optionStyle = 'border-slate-850 bg-slate-950/40 text-slate-500 opacity-60';
                }
              }

              return (
                <button
                  key={option.id}
                  disabled={showFeedback}
                  onClick={() => handleSelectOption(option)}
                  className={`w-full min-w-0 min-h-[48px] rounded-xl border p-3.5 sm:p-4 text-left transition-all cursor-pointer flex items-start gap-3 ${optionStyle}`}
                >
                  <div className="mt-0.5 shrink-0">
                    {showFeedback ? (
                      option.isCorrect ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                      ) : isSelected ? (
                        <XCircle className="h-5 w-5 text-rose-400" />
                      ) : (
                        <span className="h-5 w-5 rounded-full border border-slate-700 inline-block" />
                      )
                    ) : (
                      <span className="h-5 w-5 rounded-full border border-slate-700 inline-block" />
                    )}
                  </div>
                  <span className="text-sm sm:text-base font-medium leading-relaxed min-w-0 [overflow-wrap:anywhere]">
                    {optLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Educational Feedback Outcome */}
          {showFeedback && selectedOption && (
            <div
              className={`rounded-2xl border p-3.5 sm:p-6 space-y-4 animate-in fade-in duration-200 ${
                selectedOption.isCorrect
                  ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-200'
                  : 'border-rose-500/50 bg-rose-950/30 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-3">
                {selectedOption.isCorrect ? (
                  <CheckCircle2 className="h-7 w-7 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="h-7 w-7 text-rose-400 shrink-0" />
                )}
                <div>
                  <h4 className="text-lg font-bold text-white">
                    {selectedOption.isCorrect ? t('simulator.correctBadge') : t('simulator.wrongBadge')}
                  </h4>
                  <div className="text-xs font-mono mt-0.5">
                    {L('Impact:', 'ಪರಿಣಾಮ:', 'प्रभाव:')}{' '}
                    {scenarioOverlay?.options[selectedOption.id]?.riskImpact || selectedOption.riskImpact}
                  </div>
                </div>
              </div>

              <p className="text-sm sm:text-base leading-relaxed bg-black/40 p-4 rounded-xl border border-white/10">
                {scenarioOverlay?.options[selectedOption.id]?.feedback || selectedOption.feedback}
              </p>

              <div className="rounded-xl bg-cyan-950/60 p-4 border border-cyan-500/30 text-cyan-200 text-xs sm:text-sm">
                <span className="font-bold text-cyan-300 block mb-1">{t('simulator.keyRule')}:</span>
                {displayKeyRule}
              </div>

              <div className="flex justify-end pt-2">
                {safeCurrentIndex < filteredScenarios.length - 1 ? (
                  <ThreeDButton variant="primary" size="md" onClick={handleNext} className="w-full sm:w-auto">
                    {t('simulator.nextScenario')}
                  </ThreeDButton>
                ) : (
                  <div className="flex flex-wrap items-center justify-end gap-3 w-full sm:w-auto">
                    <span className="text-sm font-bold text-emerald-400 font-mono">
                      {t('simulator.completedTitle')}
                    </span>
                    <ThreeDButton variant="primary" size="md" onClick={handleReset} className="w-full sm:w-auto">
                      {t('simulator.restartAll')}
                    </ThreeDButton>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </HolographicPanel>
    </div>
  );
};
