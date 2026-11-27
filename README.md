# FinShield AI — Financial Fraud & Scam Prevention Platform

**FinShield AI** is a functional, full-stack cybersecurity web platform engineered for a national-level engineering hackathon. It combines multimodal AI threat detection (powered by Gemini 3.8 Flash), transaction anomaly analytics, deceptive URL scanning, digital payment (UPI) safeguards, and interactive scam awareness simulations.

---

## 🚀 Key Modules & Capabilities

1. **AI Scam Detection**: Evaluates suspicious SMS, WhatsApp, Telegram, and email messages for social-engineering triggers (urgency, impersonation, advance-fee promises, credential harvesting) with explainable risk scoring (0–100) and phrase highlights.
2. **Financial Fraud Detection**: Ingests payment CSV streams to calculate statistical Z-score outliers, rapid-velocity bursts (< 3 min gaps), threshold structuring (smurfing), and off-hours execution windows. Includes downloadable synthetic datasets.
3. **URL Safety Scanner**: Passive syntax and reputation analyzer inspecting brand typosquatting, high-risk TLDs (.xyz, .buzz, etc.), direct IP hosts, and deceptive phishing paths.
4. **UPI Payment Safety**: Dedicated assistant detailing the fundamental UPI architecture rule (*a UPI PIN is strictly for paying out, never for receiving*), collect request traps, and an interactive "Before You Pay" checklist.
5. **Screenshot & OCR Analysis**: Multimodal vision OCR to extract text from screenshots (SMS alerts, WhatsApp offers, fake receipts), edit extracted text, and run fraud triage.
6. **AI Safety Copilot**: Interactive conversational assistant primed with cybersecurity defense protocols and immediate incident-response guidance (freezing cards, dialing 1930).
7. **Incident Reporting Center**: Case triage repository assigning unique case numbers (`CASE-2026-XXXX`), status transitions (*New*, *Under Review*, *Resolved*, *False Positive*), analyst notes, and printable reports.
8. **Scam Awareness Simulator**: Interactive gamified training challenges across multiple difficulty levels with immediate educational feedback and defense readiness scoring.
9. **Admin Intelligence & Benchmarking**: Prototype telemetry dashboard with ground-truth confusion matrix metrics (*FinShield Synthetic Anti-Fraud Benchmark v2.4*) and rule feedback calibration.

---

## 🛠️ Technology Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide React, Motion.
- **Visualizations**: Interactive SVG Data Visualizers (Area Velocity Trends, Segmented Donut Risk Distribution, Dynamic Risk Gauge).
- **Backend**: Node.js Express server mounting Vite middleware in development.
- **AI Engine**: `@google/genai` TypeScript SDK utilizing `gemini-3.8-flash` on the server-side with fallback heuristic security guards.
- **Persistence**: Browser LocalStorage with pre-seeded demo incidents and live user updates.

---

## 🔐 Environment Variables

| Variable | Description |
|---|---|
| `GEMINI_API_KEY` | Gemini API Key for server-side AI evaluation (automatically injected in Google AI Studio). |
| `PORT` | Server listening port (default: `3000`). |

*Note: If no API key is present or when offline, the application seamlessly switches to its local heuristic rule engine, ensuring 100% demo reliability without errors.*

---

## 🧪 Demo Presentation Instructions

1. **Dashboard**: Observe real-time KPI metrics, velocity trend chart, and risk breakdown.
2. **Module 1 (Scam Detection)**: Click any test preset (e.g. *Bank KYC Deactivation Phishing*) and click **Analyze Message**. Observe phrase highlights, risk score, and click **Save as Incident Case**.
3. **Module 2 (Transaction Fraud)**: Select the synthetic dataset *Mixed Digital Payment Traffic* or upload a custom CSV. Review the flagged records table and statistical Z-score triggers.
4. **Module 3 (URL Scanner)**: Click *Fake Bank KYC Phishing* preset and click **Scan URL** to view brand impersonation alerts.
5. **Module 4 (UPI Safety)**: Click *OLX Buyer "Scan to Receive" Scam* and test the interactive *Before You Pay* checklist.
6. **Module 5 (Screenshot OCR)**: Select a sample screenshot or upload your own, review the extracted OCR text, and run fraud scoring.
7. **Module 6 (Copilot)**: Ask follow-up questions such as *"What should I do if I clicked a phishing link?"*.
8. **Module 7 (Incident Center)**: View all saved cases, update status to *Resolved*, and test the *Print Case Report* feature.
9. **Module 8 (Simulator)**: Complete the 4 interactive challenges and view your defense readiness score.
10. **Module 9 (Admin Bench)**: Inspect the 2x2 confusion matrix (Precision, Recall, F1-Score) and submit rule calibration feedback.

---

## ⚠️ Compliance & Disclaimer

FinShield AI is an engineering hackathon prototype built for educational fraud awareness and security research. It does not connect to live banking networks or process real transactions. Simulated outputs denote risk indicators for review rather than verified criminal fraud.
