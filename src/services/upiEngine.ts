import { UpiSafetyCheck, UpiScenario, RiskLevel } from '../types';
import type { AppLanguage } from '../i18n/types';

export const UPI_DEMO_SCENARIOS: UpiScenario[] = [
  {
    id: 'upi-scen-1',
    title: 'OLX / Marketplace "Scan QR to Receive Money" Scam',
    category: 'Marketplace Buyer Scam',
    promptText:
      'A buyer on OLX agrees to buy my used bicycle for ₹8,000 without bargaining. He sends a QR code on WhatsApp and says: "I work for the Army/Govt. Just open Google Pay, scan this QR code, and enter your UPI PIN to claim the ₹8,000 deposit immediately into your account."',
    attackerTechnique: 'Reversal Fraud & QR Trap',
    warningSigns: [
      'Claims entering UPI PIN is required to receive funds (impossible on UPI architecture).',
      'Sends a QR code for "credit" when QR codes strictly initiate debit transfers.',
      'Unusual lack of negotiation and fabricated authority persona (e.g. Army officer).',
    ],
    explanation:
      'Scanning a QR code and entering your UPI PIN authorizes a withdrawal FROM your bank account to the fraudster. Receiving money on UPI requires zero user action on your phone.',
    safeAction: 'Do NOT scan the QR code and never enter your UPI PIN. Block the buyer immediately.',
  },
  {
    id: 'upi-scen-2',
    title: 'Surprise "Refund" Collect Request on PhonePe / GPay',
    category: 'Fake Refund Collect Request',
    promptText:
      'I got a notification on PhonePe: "Collect Request from merchant_refund_desk@ybl for ₹4,999 with note: Your Amazon excess delivery refund approved. Click Pay & enter PIN to credit back to your account."',
    attackerTechnique: 'Deceptive Collect Notification',
    warningSigns: [
      'Attacker uses the "Collect" (Pull) feature of UPI, disguised with misleading note text.',
      'Button says "Pay", which will deduct ₹4,999 immediately.',
      'Real merchant refunds are automatically credited via the original payment gateway without collect requests.',
    ],
    explanation:
      'A Collect Request requests money from YOU. The note "Refund" is just an unverified text message typed by the sender.',
    safeAction: 'Decline the collect request immediately and mark the VPA as spam in your UPI app.',
  },
  {
    id: 'upi-scen-3',
    title: 'Electricity / Utility Bill Disconnection Emergency',
    category: 'Utility Phishing',
    promptText:
      'SMS received: "Dear Consumer, your power supply will be disconnected tonight at 9:30 PM due to pending bill #9921. Call our billing officer immediately on 98112-XXXX or transfer ₹10 via UPI to prevent blackout."',
    attackerTechnique: 'Panic Coercion & Social Engineering',
    warningSigns: [
      'Threat of immediate evening utility disconnection.',
      'Personal mobile number provided instead of official discom board contact.',
      'Asking for a nominal ₹10 token payment to initiate account hijacking or screen-sharing.',
    ],
    explanation:
      'State electricity boards send formal billing notices with consumer CA numbers weeks in advance, never via urgent personal SMS asking for direct UPI.',
    safeAction: 'Verify pending bills only via your official state electricity board app or portal. Never call numbers from SMS.',
  },
  {
    id: 'upi-scen-4',
    title: '"Wrongly Transferred Money" Guilt Trap',
    category: 'Reverse Transfer Social Engineering',
    promptText:
      'A stranger calls in tears saying: "Sir, I accidentally sent ₹25,000 to your UPI number instead of my brother\'s hospital bill! Please send it back to this other UPI ID right now, my brother is in ICU."',
    attackerTechnique: 'Emotional Blackmail & Mule Laundering',
    warningSigns: [
      'Fabricated medical emergency to disable logical scrutiny.',
      'Asking you to send money to a DIFFERENT UPI ID than where money originated.',
      'Frequently done with forged SMS or stolen credit cards that may later be chargebacked.',
    ],
    explanation:
      'If someone genuinely sent money in error, legitimate procedure is for both parties to notify the respective banks for a formal inter-bank reversal. Sending money directly makes you an accomplice or victim of chargeback fraud.',
    safeAction: 'Check your real bank balance via your bank app (do not trust incoming SMS). Tell the caller you have informed your bank to process the reversal legally.',
  },
];

export function getUpiDemoScenarios(lang: AppLanguage = 'en'): UpiScenario[] {
  if (lang === 'kn') {
    return [
      {
        ...UPI_DEMO_SCENARIOS[0],
        title: 'OLX / ಮಾರ್ಕೆಟ್‌ಪ್ಲೇಸ್ "ಹಣ ಪಡೆಯಲು QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ" ವಂಚನೆ',
        category: 'ಮಾರ್ಕೆಟ್‌ಪ್ಲೇಸ್ ಖರೀದಿದಾರರ ವಂಚನೆ',
        promptText:
          'OLX ನಲ್ಲಿ ಖರೀದಿದಾರರೊಬ್ಬರು ಚೌಕಾಶಿ ಇಲ್ಲದೆ ₹8,000 ಗೆ ನನ್ನ ಹಳೆಯ ಸೈಕಲ್ ಖರೀದಿಸಲು ಒಪ್ಪಿದ್ದಾರೆ. ಅವರು WhatsApp ನಲ್ಲಿ QR ಕೋಡ್ ಕಳುಹಿಸಿ: "ನಾನು ಸೇನೆಯಲ್ಲಿ ಕೆಲಸ ಮಾಡುತ್ತೇನೆ. Google Pay ತೆರೆದು ಈ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಮತ್ತು ₹8,000 ಹಣ ಪಡೆಯಲು ನಿಮ್ಮ UPI PIN ನಮೂದಿಸಿ" ಎನ್ನುತ್ತಿದ್ದಾರೆ.',
        attackerTechnique: 'ರಿವರ್ಸ್ ವಂಚನೆ ಮತ್ತು QR ಬಲೆ',
        warningSigns: [
          'ಹಣ ಪಡೆಯಲು UPI PIN ನಮೂದಿಸಬೇಕು ಎಂದು ಹೇಳುವುದು (UPI ನಲ್ಲಿ ಅಸಾಧ್ಯ).',
          'QR ಕೋಡ್ ಯಾವಾಗಲೂ ಹಣ ಕಳುಹಿಸಲು ಮಾತ್ರ ಕೆಲಸ ಮಾಡುತ್ತದೆ.',
          'ಚೌಕಾಶಿ ಇಲ್ಲದೆ ಸೇನಾ ಅಧಿಕಾರಿ ಎಂದು ನಕಲಿ ಗುರುತು ಹೇಳುವುದು.',
        ],
        explanation:
          'QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ UPI PIN ನಮೂದಿಸಿದರೆ ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಹಣ ಕಡಿತವಾಗುತ್ತದೆ. ಹಣ ಪಡೆಯಲು ನಿಮ್ಮ ಫೋನ್‌ನಲ್ಲಿ ಯಾವುದೇ PIN ಅಗತ್ಯವಿಲ್ಲ.',
        safeAction: 'QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಬೇಡಿ ಮತ್ತು UPI PIN ನಮೂದಿಸಬೇಡಿ. ಖರೀದಿದಾರರನ್ನು ತಕ್ಷಣ ಬ್ಲಾಕ್ ಮಾಡಿ.',
      },
      {
        ...UPI_DEMO_SCENARIOS[1],
        title: 'PhonePe / GPay ನಲ್ಲಿ ನಕಲಿ "ಮರುಪಾವತಿ (Refund)" ಕಲೆಕ್ಟ್ ವಿನಂತಿ',
        category: 'ನಕಲಿ ಮರುಪಾವತಿ ಕಲೆಕ್ಟ್ ವಿನಂತಿ',
        promptText:
          'ನನಗೆ PhonePe ನಲ್ಲಿ ಅಧಿಸೂಚನೆ ಬಂದಿದೆ: "merchant_refund_desk@ybl ನಿಂದ ₹4,999 ಗೆ ಕಲೆಕ್ಟ್ ವಿನಂತಿ (Collect Request) — ಟಿಪ್ಪಣಿ: ನಿಮ್ಮ Amazon ಮರುಪಾವತಿ (Refund) ಅನುಮೋದಿಸಲಾಗಿದೆ. ಹಣ ಪಡೆಯಲು Pay ಒತ್ತಿ UPI PIN ನಮೂದಿಸಿ."',
        attackerTechnique: 'ಮೋಸದ ಕಲೆಕ್ಟ್ ಅಧಿಸೂಚನೆ',
        warningSigns: [
          '"Refund" ಎಂಬ ಮೋಸದ ಟಿಪ್ಪಣಿಯೊಂದಿಗೆ ಹಣ ಕೇಳುವ ಕಲೆಕ್ಟ್ ವಿನಂತಿ.',
          '"Pay" ಬಟನ್ ಒತ್ತಿದರೆ ₹4,999 ತಕ್ಷಣ ಕಡಿತವಾಗುತ್ತದೆ.',
          'ನಿಜವಾದ ಮರುಪಾವತಿಗಳಿಗೆ ಕಲೆಕ್ಟ್ ವಿನಂತಿ ಬರುವುದಿಲ್ಲ.',
        ],
        explanation:
          'ಕಲೆಕ್ಟ್ ವಿನಂತಿ ಎಂದರೆ ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಹಣ ಪಡೆಯುವ ವಿನಂತಿ. "Refund" ಎಂಬುದು ವಂಚಕರು ಬರೆದ ಕೇವಲ ಪಠ್ಯವಾಗಿದೆ.',
        safeAction: 'ಕಲೆಕ್ಟ್ ವಿನಂತಿಯನ್ನು ತಕ್ಷಣ ತಿರಸ್ಕರಿಸಿ (Decline) ಮತ್ತು ಸ್ಪ್ಯಾಮ್ ಎಂದು ವರದಿ ಮಾಡಿ.',
      },
      {
        ...UPI_DEMO_SCENARIOS[2],
        title: 'ವಿದ್ಯುತ್ ಬಿಲ್ ಸಂಪರ್ಕ ಕಡಿತದ ತುರ್ತು ಬೆದರಿಕೆ',
        category: 'ಯುಟಿಲಿಟಿ ಫಿಶಿಂಗ್',
        promptText:
          'SMS ಬಂದಿದೆ: "ಪ್ರಿಯ ಗ್ರಾಹಕರೇ, ಬಾಕಿ ಬಿಲ್ #9921 ಕಾರಣದಿಂದ ಇಂದು ರಾತ್ರಿ 9:30 ಕ್ಕೆ ನಿಮ್ಮ ವಿದ್ಯುತ್ ಸಂಪರ್ಕ ಕಡಿತಗೊಳ್ಳಲಿದೆ. ತಕ್ಷಣ ನಮ್ಮ ಅಧಿಕಾರಿಗೆ 98112-XXXX ನಲ್ಲಿ ಕರೆ ಮಾಡಿ ಅಥವಾ ತಕ್ಷಣ ₹10 UPI ಪಾವತಿಸಿ."',
        attackerTechnique: 'ಭಯ ಹುಟ್ಟಿಸುವ ತಂತ್ರ',
        warningSigns: [
          'ಇಂದು ರಾತ್ರಿಯೇ ವಿದ್ಯುತ್ ಕಡಿತಗೊಳ್ಳುತ್ತದೆ ಎಂಬ ಬೆದರಿಕೆ.',
          'ಅಧಿಕೃತ ಸಂಖ್ಯೆಯ ಬದಲು ವೈಯಕ್ತಿಕ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನೀಡಲಾಗಿದೆ.',
          'ಕೇವಲ ₹10 ಪಾವತಿಸಲು ಅಥವಾ ಸ್ಕ್ರೀನ್ ಶೇರ್ ಮಾಡಲು ಕೇಳುವುದು.',
        ],
        explanation:
          'ವಿದ್ಯುತ್ ಮಂಡಳಿಗಳು ಅಧಿಕೃತ ಗ್ರಾಹಕ ಸಂಖ್ಯೆಯೊಂದಿಗೆ ನೋಟೀಸ್ ನೀಡುತ್ತವೆ, ವೈಯಕ್ತಿಕ SMS ಮೂಲಕ UPI ಪಾವತಿ ಕೇಳುವುದಿಲ್ಲ.',
        safeAction: 'ಅಧಿಕೃತ ವಿದ್ಯುತ್ ಮಂಡಳಿ ಆ್ಯಪ್‌ನಲ್ಲಿ ಮಾತ್ರ ಬಿಲ್ ಪರಿಶೀಲಿಸಿ.',
      },
      {
        ...UPI_DEMO_SCENARIOS[3],
        title: '"ತಪ್ಪಾಗಿ ಹಣ ಕಳುಹಿಸಿದ್ದೇನೆ" ಭಾವನಾತ್ಮಕ ಬಲೆ',
        category: 'ರಿವರ್ಸ್ ವರ್ಗಾವಣೆ ವಂಚನೆ',
        promptText:
          'ಅಪರಿಚಿತರೊಬ್ಬರು ಅಳುತ್ತಾ ಕರೆ ಮಾಡಿ ಹೇಳುತ್ತಾರೆ: "ಸರ್, ನಾನು ನನ್ನ ಸಹೋದರನ ಆಸ್ಪತ್ರೆ ಬಿಲ್‌ಗೆ ಬದಲಾಗಿ ತಪ್ಪಾಗಿ ನಿಮ್ಮ UPI ಸಂಖ್ಯೆಗೆ ₹25,000 ಕಳುಹಿಸಿದ್ದೇನೆ! ದಯವಿಟ್ಟು ತಕ್ಷಣ ಈ ಬೇರೆ UPI ID ಗೆ ಹಣ ಮರಳಿ ಕಳುಹಿಸಿ, ನನ್ನ ಸಹೋದರ ICU ನಲ್ಲಿದ್ದಾನೆ."',
        attackerTechnique: 'ಭಾವನಾತ್ಮಕ ಬ್ಲ್ಯಾಕ್‌ಮೇಲ್ ಮತ್ತು ಮ್ಯೂಲ್ ವಂಚನೆ',
        warningSigns: [
          'ತುರ್ತು ಆಸ್ಪತ್ರೆ ಪರಿಸ್ಥಿತಿಯ ಕಥೆ ಹೇಳಿ ತರಾತುರಿ ಮಾಡಿಸುವುದು.',
          'ಮೂಲ ಸಂಖ್ಯೆಯ ಬದಲು ಬೇರೆ UPI ID ಗೆ ಹಣ ಕಳುಹಿಸಲು ಕೇಳುವುದು.',
          'ನಕಲಿ SMS ಮೂಲಕ ಹಣ ಬಂದಂತೆ ನಟಿಸುವುದು.',
        ],
        explanation:
          'ಮೊದಲು ನಿಮ್ಮ ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ಆ್ಯಪ್‌ನಲ್ಲಿ ಬ್ಯಾಲೆನ್ಸ್ ಪರಿಶೀಲಿಸಿ. ನಿಜವಾಗಿಯೂ ತಪ್ಪಾಗಿದ್ದರೆ ಬ್ಯಾಂಕ್ ಮೂಲಕವೇ ಪ್ರಕ್ರಿಯೆ ನಡೆಯಬೇಕು.',
        safeAction: 'ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಆ್ಯಪ್‌ನಲ್ಲಿ ಖಾತೆ ಬ್ಯಾಲೆನ್ಸ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತು ನೇರವಾಗಿ ಬೇರೆ UPI ID ಗೆ ಹಣ ಕಳುಹಿಸಬೇಡಿ.',
      },
    ];
  }
  if (lang === 'hi') {
    return [
      {
        ...UPI_DEMO_SCENARIOS[0],
        title: 'OLX / मार्केटप्लेस "पैसे पाने के लिए QR स्कैन करें" घोटाला',
        category: 'मार्केटप्लेस खरीदार घोटाला',
        promptText:
          'OLX पर एक खरीदार बिना मोलभाव किए ₹8,000 में मेरी पुरानी साइकिल खरीदने को तैयार हो गया। वह WhatsApp पर QR कोड भेजकर कहता है: "मैं सेना/सरकारी विभाग में काम करता हूँ। Google Pay खोलें, यह QR कोड स्कैन करें और ₹8,000 अपने खाते में प्राप्त करने के लिए तुरंत UPI PIN दर्ज करें।"',
        attackerTechnique: 'रिवर्सल धोखाधड़ी और QR जाल',
        warningSigns: [
          'दावा करता है कि पैसे पाने के लिए UPI PIN दर्ज करना ज़रूरी है (UPI में असंभव)।',
          'QR कोड केवल पैसे भेजने (डेबिट) के लिए होता है, प्राप्त करने के लिए नहीं।',
          'बिना मोलभाव के सेना अधिकारी बनकर भरोसा जीतने की कोशिश।',
        ],
        explanation:
          'QR कोड स्कैन करके UPI PIN डालने से आपके खाते से पैसे कटते हैं। UPI पर पैसे प्राप्त करने के लिए फ़ोन पर किसी PIN की ज़रूरत नहीं होती।',
        safeAction: 'QR कोड स्कैन न करें और कभी UPI PIN दर्ज न करें। खरीदार को तुरंत ब्लॉक करें।',
      },
      {
        ...UPI_DEMO_SCENARIOS[1],
        title: 'PhonePe / GPay पर नकली "रिफ़ंड" कलेक्ट रिक्वेस्ट',
        category: 'नकली रिफ़ंड कलेक्ट रिक्वेस्ट',
        promptText:
          'मुझे PhonePe पर नोटिफ़िकेशन मिला: "merchant_refund_desk@ybl से ₹4,999 की कलेक्ट रिक्वेस्ट (Collect Request) — नोट: आपका Amazon रिफ़ंड स्वीकृत। पैसे पाने के लिए Pay दबाएं और UPI PIN दर्ज करें।"',
        attackerTechnique: 'भ्रामक कलेक्ट नोटिफ़िकेशन',
        warningSigns: [
          'भ्रामक "Refund" संदेश के साथ पैसे निकालने की कलेक्ट रिक्वेस्ट।',
          'Pay दबाते ही ₹4,999 आपके खाते से कट जाएंगे।',
          'असली रिफ़ंड बिना किसी कलेक्ट रिक्वेस्ट के सीधे खाते में आते हैं।',
        ],
        explanation:
          'कलेक्ट रिक्वेस्ट आपसे पैसे माँगती है। "Refund" केवल भेजने वाले द्वारा लिखा गया एक झूठा टेक्स्ट है।',
        safeAction: 'कलेक्ट रिक्वेस्ट को तुरंत अस्वीकार (Decline) करें और VPA को स्पैम चिह्नित करें।',
      },
      {
        ...UPI_DEMO_SCENARIOS[2],
        title: 'बिजली / यूटिलिटी बिल कनेक्शन काटने की धमकी',
        category: 'यूटिलिटी फ़िशिंग',
        promptText:
          'SMS प्राप्त हुआ: "प्रिय उपभोक्ता, बकाया बिल #9921 के कारण आज रात 9:30 बजे आपकी बिजली काट दी जाएगी। ब्लैकआउट रोकने के लिए तुरंत हमारे अधिकारी को 98112-XXXX पर कॉल करें या UPI द्वारा ₹10 तुरंत भेजें।"',
        attackerTechnique: 'डर और जल्दबाज़ी का दबाव',
        warningSigns: [
          'आज रात तुरंत बिजली काटने की धमकी।',
          'आधिकारिक हेल्पलाइन के बजाय निजी मोबाइल नंबर दिया गया।',
          '₹10 टोकन भुगतान या स्क्रीन शेयरिंग ऐप इंस्टॉल करने को कहना।',
        ],
        explanation:
          'बिजली विभाग कभी निजी SMS द्वारा तुरंत UPI भुगतान नहीं माँगता। हमेशा आधिकारिक ऐप या पोर्टल से ही जाँच करें।',
        safeAction: 'केवल आधिकारिक बिजली बोर्ड ऐप पर बिल जांचें और SMS में दिए नंबर पर कॉल न करें।',
      },
      {
        ...UPI_DEMO_SCENARIOS[3],
        title: '"गलती से पैसे भेज दिए" भावनात्मक जाल',
        category: 'रिवर्स ट्रांसफ़र सोशल इंजीनियरिंग',
        promptText:
          'एक अनजान व्यक्ति रोते हुए कॉल करके कहता है: "सर, मैंने गलती से अपने भाई के अस्पताल बिल के बजाय आपके UPI नंबर पर ₹25,000 भेज दिए हैं! कृपया तुरंत इस दूसरे UPI ID पर पैसे वापस भेजें, मेरा भाई ICU में है।"',
        attackerTechnique: 'भावनात्मक ब्लैकमेल और म्यूल लॉन्ड्रिंग',
        warningSigns: [
          'अस्पताल की नकली इमरजेंसी बताकर सोचने का समय न देना।',
          'मूल नंबर के बजाय किसी दूसरे UPI ID पर पैसे वापस माँगना।',
          'नकली बैंक क्रेडिट SMS भेजकर भ्रमित करना।',
        ],
        explanation:
          'हमेशा अपने असली बैंक ऐप में बैलेंस जांचें। यदि किसी ने सचमुच गलती से भेजा है तो दोनों पक्ष अपने बैंकों के माध्यम से आधिकारिक रिवर्सल कराएं।',
        safeAction: 'बैंक ऐप में असली बैलेंस जांचें और किसी अनजान दूसरे UPI ID पर पैसे न भेजें।',
      },
    ];
  }
  return UPI_DEMO_SCENARIOS;
}

export const BEFORE_YOU_PAY_CHECKLIST = [
  {
    id: 'chk-1',
    rule: 'Are you trying to RECEIVE money?',
    explanation: 'If YES: Stop immediately. Receiving money on UPI NEVER requires your UPI PIN, QR code scan, or OTP.',
    isCritical: true,
  },
  {
    id: 'chk-2',
    rule: 'Did someone ask you to install an app first?',
    explanation: 'If anyone asks you to install AnyDesk, TeamViewer, RustDesk, or a custom .apk file, they are attempting full device takeover.',
    isCritical: true,
  },
  {
    id: 'chk-3',
    rule: 'Did you verify the recipient name on the UPI screen?',
    explanation: 'Before typing your PIN, examine the verified banking name shown by NPCI. Does it match the company or individual you intend to pay?',
    isCritical: false,
  },
  {
    id: 'chk-4',
    rule: 'Is there artificial time pressure or threat?',
    explanation: '"Pay within 5 minutes or police will come / electricity cut / account frozen" is a classic social engineering manipulation.',
    isCritical: true,
  },
  {
    id: 'chk-5',
    rule: 'Is this an unverified seller or social media store?',
    explanation: 'Instagram stores asking for advance UPI payment with zero cash-on-delivery or verified buyer protection often disappear post-payment.',
    isCritical: false,
  },
];

export function getBeforeYouPayChecklist(lang: AppLanguage = 'en') {
  if (lang === 'kn') {
    return [
      {
        id: 'chk-1',
        rule: 'ನೀವು ಹಣವನ್ನು ಪಡೆಯಲು (RECEIVE) ಪ್ರಯತ್ನಿಸುತ್ತಿದ್ದೀರಾ?',
        explanation: 'ಹೌದು ಎಂದಾದರೆ: ತಕ್ಷಣ ನಿಲ್ಲಿಸಿ. ಹಣ ಪಡೆಯಲು UPI PIN, QR ಸ್ಕ್ಯಾನ್ ಅಥವಾ OTP ಎಂದಿಗೂ ಅಗತ್ಯವಿಲ್ಲ.',
        isCritical: true,
      },
      {
        id: 'chk-2',
        rule: 'ಯಾರಾದರೂ ಮೊದಲು ಆ್ಯಪ್ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಲು ಹೇಳಿದ್ದಾರೆಯೇ?',
        explanation: 'AnyDesk, TeamViewer, RustDesk ಅಥವಾ .apk ಫೈಲ್ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಲು ಹೇಳಿದರೆ ಅದು ಫೋನ್ ಹ್ಯಾಕ್ ಮಾಡುವ ಪ್ರಯತ್ನವಾಗಿದೆ.',
        isCritical: true,
      },
      {
        id: 'chk-3',
        rule: 'UPI ಪರದೆಯ ಮೇಲೆ ಸ್ವೀಕರಿಸುವವರ ಹೆಸರನ್ನು ಪರಿಶೀಲಿಸಿದ್ದೀರಾ?',
        explanation: 'PIN ನಮೂದಿಸುವ ಮೊದಲು NPCI ತೋರಿಸುವ ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ಹೆಸರು ಸರಿಯಾಗಿದೆಯೇ ಎಂದು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.',
        isCritical: false,
      },
      {
        id: 'chk-4',
        rule: 'ಸಮಯದ ಒತ್ತಡ ಅಥವಾ ಬೆದರಿಕೆ ಇದೆಯೇ?',
        explanation: '"5 ನಿಮಿಷದಲ್ಲಿ ಪಾವತಿಸಿ ಇಲ್ಲದಿದ್ದರೆ ಪೊಲೀಸ್/ವಿದ್ಯುತ್ ಕಡಿತ/ಖಾತೆ ಬ್ಲಾಕ್" ಎಂಬುದು ಶುದ್ಧ ವಂಚನೆ.',
        isCritical: true,
      },
      {
        id: 'chk-5',
        rule: 'ಇದು ಪರಿಶೀಲಿಸದ ಸಾಮಾಜಿಕ ಮಾಧ್ಯಮ ಮಾರಾಟಗಾರರೇ?',
        explanation: 'ಮುಂಗಡ UPI ಪಾವತಿ ಕೇಳುವ ಅನಧಿಕೃತ ಇನ್‌ಸ್ಟಾಗ್ರಾಮ್ ಅಂಗಡಿಗಳು ಹಣ ಪಡೆದ ನಂತರ ಮಾಯವಾಗುತ್ತವೆ.',
        isCritical: false,
      },
    ];
  }
  if (lang === 'hi') {
    return [
      {
        id: 'chk-1',
        rule: 'क्या आप पैसे प्राप्त (RECEIVE) करने की कोशिश कर रहे हैं?',
        explanation: 'यदि हाँ: तुरंत रुकें। UPI पर पैसे पाने के लिए कभी भी UPI PIN, QR स्कैन या OTP की ज़रूरत नहीं होती।',
        isCritical: true,
      },
      {
        id: 'chk-2',
        rule: 'क्या किसी ने पहले कोई ऐप इंस्टॉल करने को कहा है?',
        explanation: 'यदि कोई AnyDesk, TeamViewer, RustDesk या .apk फ़ाइल इंस्टॉल कराता है, तो वह आपके फ़ोन पर नियंत्रण पाना चाहता है।',
        isCritical: true,
      },
      {
        id: 'chk-3',
        rule: 'क्या आपने UPI स्क्रीन पर प्राप्तकर्ता का असली नाम जांचा है?',
        explanation: 'PIN डालने से पहले NPCI द्वारा दिखाया गया आधिकारिक बैंकिंग नाम जांचें कि वह सही व्यक्ति या कंपनी का है।',
        isCritical: false,
      },
      {
        id: 'chk-4',
        rule: 'क्या कोई जल्दबाज़ी का दबाव या धमकी दी जा रही है?',
        explanation: '"5 मिनट में भुगतान करें वरना पुलिस/बिजली कटेगी/खाता बंद होगा" एक क्लासिक सोशल इंजीनियरिंग जाल है।',
        isCritical: true,
      },
      {
        id: 'chk-5',
        rule: 'क्या यह कोई असत्यापित सोशल मीडिया विक्रेता है?',
        explanation: 'अग्रिम UPI भुगतान माँगने वाले असत्यापित इंस्टाग्राम स्टोर पैसे लेने के बाद गायब हो जाते हैं।',
        isCritical: false,
      },
    ];
  }
  return BEFORE_YOU_PAY_CHECKLIST;
}

export function analyzeUpiScenario(text: string, language: AppLanguage = 'en'): UpiSafetyCheck {
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const lower = text.toLowerCase();
  const signals: { title: string; detail: string; criticality: RiskLevel }[] = [];
  const violations: string[] = [];
  let score = 5;

  // 1. PIN to receive money
  if (
    /(enter|type|input|share|put).*(pin|upi\s*pin).*(receive|credit|accept|claim|refund|win|cashback|prize|deposit|reward)/i.test(text) ||
    /(receive|credit|get|claim).*(pin|upi\s*pin)/i.test(text) ||
    (/(pin|ಪಿನ್|पिन)/i.test(text) && /(ಹಣ ಪಡೆಯ|ಮರುಪಾವತಿ|प्राप्त करने|पैसे पाने|रिफ़ंड|रिफंड)/i.test(text))
  ) {
    score += 50;
    signals.push({
      title: L(
        'Cardinal UPI Rule Broken: PIN Requested to Receive',
        'ಮುಖ್ಯ UPI ನಿಯಮ ಉಲ್ಲಂಘನೆ: ಹಣ ಪಡೆಯಲು PIN ಕೇಳಲಾಗಿದೆ',
        'मुख्य UPI नियम उल्लंघन: पैसे पाने के लिए PIN माँगा गया'
      ),
      detail: L(
        'The interaction claims you must enter a UPI PIN to receive money. In the UPI architecture, typing a PIN ONLY authorizes a debit transfer.',
        'ಹಣ ಪಡೆಯಲು UPI PIN ನಮೂದಿಸಬೇಕೆಂದು ಹೇಳಲಾಗಿದೆ. ಆದರೆ UPI ವ್ಯವಸ್ಥೆಯಲ್ಲಿ PIN ಕೇವಲ ಹಣ ಕಳುಹಿಸಲು ಮಾತ್ರ ಕೆಲಸ ಮಾಡುತ್ತದೆ.',
        'दावा किया गया है कि पैसे पाने के लिए UPI PIN डालना होगा। UPI में PIN केवल पैसे भेजने को अधिकृत करता है।'
      ),
      criticality: 'Critical',
    });
    violations.push(
      L(
        'Attempting to use UPI PIN for inbound credit (Architecture Violation).',
        'ಹಣ ಪಡೆಯಲು UPI PIN ಬಳಸುವ ಮೋಸದ ಪ್ರಯತ್ನ.',
        'पैसे प्राप्त करने के लिए UPI PIN का दुरुपयोग।'
      )
    );
  }

  // 2. QR Code to receive money
  if (
    /(scan|open|camera).*(qr|qr\s*code).*(receive|credit|payment|refund)/i.test(text) ||
    /(send|sent).*(qr\s*code).*(money|cash|advance)/i.test(text) ||
    (/qr/i.test(text) && /(ಸ್ಕ್ಯಾನ್|ಹಣ ಪಡೆಯ|स्कैन|प्राप्त करने|पैसे पाने)/i.test(text))
  ) {
    score += 35;
    signals.push({
      title: L('QR Code Reversal Trap', 'QR ಕೋಡ್ ರಿವರ್ಸ್ ವಂಚನೆ ಬಲೆ', 'QR कोड रिवर्सल जाल'),
      detail: L(
        'Scanning a QR code always places YOU in the payer seat. Fraudsters use this on OLX/Marketplaces to drain funds.',
        'QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡುವುದರಿಂದ ನೀವು ಹಣ ಪಾವತಿಸುವವರಾಗುತ್ತೀರಿ. ವಂಚಕರು ಇದನ್ನು ಹಣ ಕದಿಯಲು ಬಳಸುತ್ತಾರೆ.',
        'QR कोड स्कैन करने से आप भुगतानकर्ता बन जाते हैं। ठग पैसे निकालने के लिए इसका उपयोग करते हैं।'
      ),
      criticality: 'High',
    });
    violations.push(
      L(
        'Using QR scanner for receiving payment.',
        'ಹಣ ಪಡೆಯಲು QR ಸ್ಕ್ಯಾನರ್ ಬಳಕೆ.',
        'पैसे पाने के लिए QR स्कैनर का उपयोग।'
      )
    );
  }

  // 3. Collect Request Disguised as Refund
  if (
    /collect\s*request/i.test(lower) ||
    /declined\s*or\s*pay/i.test(lower) ||
    /refund.*pay/i.test(lower) ||
    /ಕಲೆಕ್ಟ್\s*ವಿನಂತಿ|ಮರುಪಾವತಿ.*pay|कलेक्ट\s*रिक्वेस्ट|रिफ़ंड.*pay/i.test(lower)
  ) {
    score += 30;
    signals.push({
      title: L(
        'Deceptive Collect / Pull Request',
        'ಮೋಸದ ಕಲೆಕ್ಟ್ / ಪುಲ್ ವಿನಂತಿ',
        'भ्रामक कलेक्ट / पुल रिक्वेस्ट'
      ),
      detail: L(
        'Attackers initiate a "Collect Request" and attach misleading memo notes such as "Refund Approved".',
        'ವಂಚಕರು "Refund Approved" ನಂತಹ ಸುಳ್ಳು ಟಿಪ್ಪಣಿಯೊಂದಿಗೆ ಹಣ ಕೇಳುವ ಕಲೆಕ್ಟ್ ವಿನಂತಿ ಕಳುಹಿಸುತ್ತಾರೆ.',
        'ठग "Refund Approved" जैसे झूठे नोट के साथ पैसे निकालने की कलेक्ट रिक्वेस्ट भेजते हैं।'
      ),
      criticality: 'High',
    });
  }

  // 4. Remote Desktop / Screen Share
  if (/anydesk|teamviewer|rustdesk|quicksupport|screen\s*share|ಸ್ಕ್ರೀನ್\s*ಶೇರ್|स्क्रीन\s*शेयर/i.test(lower)) {
    score += 45;
    signals.push({
      title: L(
        'Device Takeover Request (Remote Tool)',
        'ಸಾಧನ ನಿಯಂತ್ರಣ ವಿನಂತಿ (ರಿಮೋಟ್ ಆ್ಯಪ್)',
        'डिवाइस नियंत्रण अनुरोध (रिमोट ऐप)'
      ),
      detail: L(
        'The counterparty is instructing you to install screen-sharing software, allowing them to intercept OTPs and bank credentials.',
        'OTP ಮತ್ತು ಬ್ಯಾಂಕ್ ವಿವರಗಳನ್ನು ನೋಡಲು ಸ್ಕ್ರೀನ್-ಶೇರಿಂಗ್ ಆ್ಯಪ್ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಲು ಕೇಳಲಾಗುತ್ತಿದೆ.',
        'OTP और बैंकिंग विवरण चुराने के लिए स्क्रीन-शेयरिंग सॉफ्टवेयर इंस्टॉल करने को कहा जा रहा है।'
      ),
      criticality: 'Critical',
    });
    violations.push(
      L(
        'Installation of remote management tools requested.',
        'ರಿಮೋಟ್ ನಿಯಂತ್ರಣ ಸಾಧನ ಇನ್‌ಸ್ಟಾಲೇಶನ್ ವಿನಂತಿ.',
        'रिमोट एक्सेस टूल इंस्टॉल करने का अनुरोध।'
      )
    );
  }

  // 5. Urgency / Utility Disconnection / Legal Threats
  if (/disconnect|electricity|bill\s*due|police|arrest|legal\s*notice|immediately|ವಿದ್ಯುತ್|ಕಡಿತ|ತಕ್ಷಣ|बिजली|काट दी|तुरंत/i.test(lower)) {
    score += 20;
    signals.push({
      title: L(
        'Coercive Urgency & Threat Vector',
        'ಬಲವಂತದ ತುರ್ತು ಮತ್ತು ಬೆದರಿಕೆ ತಂತ್ರ',
        'दबाव वाली जल्दबाज़ी और धमकी'
      ),
      detail: L(
        'Creating psychological urgency to prevent victims from consulting family or verifying with the institution.',
        'ಕುಟುಂಬದವರೊಂದಿಗೆ ಚರ್ಚಿಸದಂತೆ ಅಥವಾ ಅಧಿಕೃತ ಸಂಸ್ಥೆಯಲ್ಲಿ ಪರಿಶೀಲಿಸದಂತೆ ಭಯ ಹುಟ್ಟಿಸಲಾಗುತ್ತಿದೆ.',
        'पीड़ित को परिवार से सलाह लेने या बैंक से सत्यापन करने से रोकने के लिए मानसिक डर पैदा किया जा रहा है।'
      ),
      criticality: 'Medium',
    });
  }

  const finalScore = Math.min(Math.max(score, 5), 99);

  let riskCategory: RiskLevel = 'Low';
  if (finalScore >= 75 || signals.some((s) => s.criticality === 'Critical')) {
    riskCategory = 'Critical';
  } else if (finalScore >= 45) {
    riskCategory = 'High';
  } else if (finalScore >= 25) {
    riskCategory = 'Medium';
  }

  const isCollectRequestScam = signals.some(
    (s) =>
      s.title.includes('Collect') ||
      s.title.includes('PIN') ||
      s.title.includes('ಕಲೆಕ್ಟ್') ||
      s.title.includes('कलेक्ट')
  );

  const verificationSteps = [
    L(
      'Remember: Receiving money requires zero authorization on your mobile screen.',
      'ನೆನಪಿಡಿ: ಹಣ ಪಡೆಯಲು ನಿಮ್ಮ ಮೊಬೈಲ್ ಪರದೆಯಲ್ಲಿ ಯಾವುದೇ ದೃಢೀಕರಣ ಅಗತ್ಯವಿಲ್ಲ.',
      'याद रखें: पैसे प्राप्त करने के लिए आपकी मोबाइल स्क्रीन पर किसी भी स्वीकृति की आवश्यकता नहीं होती।'
    ),
    L(
      'Never open your UPI app via a link sent over WhatsApp, SMS, or email.',
      'WhatsApp, SMS ಅಥವಾ ಇಮೇಲ್ ಮೂಲಕ ಬಂದ ಲಿಂಕ್ ಒತ್ತಿ ಎಂದಿಗೂ UPI ಆ್ಯಪ್ ತೆರೆಯಬೇಡಿ.',
      'WhatsApp, SMS या ईमेल पर आए किसी लिंक के माध्यम से कभी भी UPI ऐप न खोलें।'
    ),
    L(
      'If in doubt, call the official customer service number from the back of your debit card or the authentic bank website.',
      'ಸಂಶಯವಿದ್ದರೆ, ನಿಮ್ಮ ಡೆಬಿಟ್ ಕಾರ್ಡ್ ಹಿಂಭಾಗದ ಅಥವಾ ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ವೆಬ್‌ಸೈಟ್‌ನ ಗ್ರಾಹಕ ಸೇವಾ ಸಂಖ್ಯೆಗೆ ಕರೆ ಮಾಡಿ.',
      'संदेह होने पर अपने डेबिट कार्ड के पीछे या आधिकारिक बैंक वेबसाइट पर दिए कस्टमर केयर नंबर पर कॉल करें।'
    ),
    L(
      'If funds were fraudulently debited, immediately dial 1930 (National Cyber Crime Helpline) or submit a complaint on cybercrime.gov.in within the first two hours.',
      'ಮೋಸದಿಂದ ಹಣ ಕಡಿತವಾಗಿದ್ದರೆ, ತಕ್ಷಣ 1930 ಗೆ ಕರೆ ಮಾಡಿ ಅಥವಾ ಮೊದಲ 2 ಗಂಟೆಯೊಳಗೆ cybercrime.gov.in ನಲ್ಲಿ ದೂರು ದಾಖಲಿಸಿ.',
      'यदि धोखाधड़ी से पैसे कट गए हैं, तो तुरंत 1930 पर कॉल करें या पहले दो घंटों के भीतर cybercrime.gov.in पर शिकायत दर्ज करें।'
    ),
  ];

  return {
    riskCategory,
    riskScore: finalScore,
    isCollectRequestScam,
    signalsFound: signals,
    verificationSteps,
    ruleViolations: violations,
    guidance:
      riskCategory === 'Critical' || riskCategory === 'High'
        ? L(
            'HIGH FRAUD PROBABILITY: This scenario displays classic payment redirection indicators. Do NOT proceed with the transaction, do NOT enter your PIN, and reject any pending collect requests.',
            'ಹೆಚ್ಚಿನ ವಂಚನೆ ಸಾಧ್ಯತೆ: ಇದು ಸ್ಪಷ್ಟ ಪಾವತಿ ವಂಚನೆಯ ಲಕ್ಷಣಗಳನ್ನು ತೋರಿಸುತ್ತಿದೆ. ವಹಿವಾಟು ಮುಂದುವರಿಸಬೇಡಿ, PIN ನಮೂದಿಸಬೇಡಿ ಮತ್ತು ಕಲೆಕ್ಟ್ ವಿನಂತಿ ತಿರಸ್ಕರಿಸಿ.',
            'उच्च धोखाधड़ी की संभावना: इसमें भुगतान जालसाज़ी के स्पष्ट संकेत हैं। लेनदेन आगे न बढ़ाएं, PIN न डालें और सभी कलेक्ट रिक्वेस्ट अस्वीकार करें।'
          )
        : L(
            'Ensure you verify the verified merchant name on the NPCI screen before typing your PIN.',
            'PIN ನಮೂದಿಸುವ ಮೊದಲು NPCI ಪರದೆಯ ಮೇಲೆ ಸ್ವೀಕರಿಸುವವರ ಅಧಿಕೃತ ಹೆಸರನ್ನು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.',
            'PIN दर्ज करने से पहले NPCI स्क्रीन पर प्राप्तकर्ता का सत्यापित नाम अवश्य जांचें।'
          ),
  };
}
