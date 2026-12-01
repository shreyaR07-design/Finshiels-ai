import React, { useMemo, useState } from 'react';
import { Cpu } from 'lucide-react';
import { RiskBadge } from './RiskBadge';
import { useLanguage } from '../../i18n/LanguageContext';

export interface NetworkNode {
  id: string;
  label: string;
  type: 'VICTIM_ACCOUNT' | 'MULE_ACCOUNT' | 'CRYPTO_EXCHANGE' | 'MERCHANT_GATEWAY';
  riskLevel: 'Critical' | 'High' | 'Medium' | 'Low';
  x: number;
  y: number;
  volume: string;
  flaggedCount: number;
  description: string;
}

export interface NetworkLink {
  from: string;
  to: string;
  amount: string;
  velocity: string;
  isSuspicious: boolean;
}

export const NetworkGraph: React.FC = () => {
  const { language } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const nodes: NetworkNode[] = useMemo(
    () => [
      {
        id: 'ACC-8839',
        label: L('ACC-8839 (Primary Victim)', 'ACC-8839 (ಮೂಲ ಬಲಿಪಶು ಖಾತೆ)', 'ACC-8839 (मुख्य पीड़ित खाता)'),
        type: 'VICTIM_ACCOUNT',
        riskLevel: 'High',
        x: 80,
        y: 130,
        volume: '₹2,99,970',
        flaggedCount: 3,
        description: L(
          'Compromised retail bank account drained via rapid nocturnal collect requests.',
          'ರಾತ್ರಿ ವೇಳೆಯ ವೇಗದ ಕಲೆಕ್ಟ್ ವಿನಂತಿಗಳ ಮೂಲಕ ಹಣ ಕಳೆದುಕೊಂಡ ರಿಟೇಲ್ ಬ್ಯಾಂಕ್ ಖಾತೆ.',
          'रात में तेज़ कलेक्ट अनुरोधों के ज़रिए खाली किया गया रिटेल बैंक खाता।'
        ),
      },
      {
        id: 'MULE-9912',
        label: L('MULE-9912 (Intermediary)', 'MULE-9912 (ಮಧ್ಯವರ್ತಿ ಮ್ಯೂಲ್ ಖಾತೆ)', 'MULE-9912 (मध्यस्थ म्यूल खाता)'),
        type: 'MULE_ACCOUNT',
        riskLevel: 'Critical',
        x: 270,
        y: 90,
        volume: '₹9,80,000',
        flaggedCount: 8,
        description: L(
          'Regional mule hub flagged in inter-bank cybercrime registry for rapid pass-through laundering.',
          'ವೇಗದ ಹಣ ವರ್ಗಾವಣೆಗಾಗಿ ಅಂತರ-ಬ್ಯಾಂಕ್ ಸೈಬರ್ ಅಪರಾಧ ಪಟ್ಟಿಯಲ್ಲಿ ಗುರುತಿಸಲಾದ ಮ್ಯೂಲ್ ಖಾತೆ.',
          'तेज़ धन हस्तांतरण के लिए अंतर-बैंक साइबर अपराध रजिस्ट्री में चिह्नित म्यूल खाता।'
        ),
      },
      {
        id: 'CRYPTO-EXCHANGE',
        label: L('CRYPTO-GATEWAY (Offshore)', 'CRYPTO-GATEWAY (ವಿದೇಶಿ ವಿನಿಮಯ)', 'CRYPTO-GATEWAY (ऑफशोर एक्सचेंज)'),
        type: 'CRYPTO_EXCHANGE',
        riskLevel: 'Critical',
        x: 460,
        y: 70,
        volume: '₹14,50,000',
        flaggedCount: 6,
        description: L(
          'Unregulated cryptocurrency on-ramp converting fiat to non-custodial privacy tokens.',
          'ಹಣವನ್ನು ಗೌಪ್ಯ ಕ್ರಿಪ್ಟೋ ಟೋಕನ್‌ಗಳಾಗಿ ಪರಿವರ್ತಿಸುವ ಅನಿಯಂತ್ರಿತ ಕ್ರಿಪ್ಟೋ ವೇದಿಕೆ.',
          'नियंत्रण-रहित क्रिप्टो प्लेटफॉर्म जो राशि को प्राइवेसी टोकन में बदल रहा है।'
        ),
      },
      {
        id: 'MERCH-AMZN',
        label: L('MERCH-AMZN (Verified)', 'MERCH-AMZN (ಪರಿಶೀಲಿತ ವ್ಯಾಪಾರಿ)', 'MERCH-AMZN (सत्यापित व्यापारी)'),
        type: 'MERCHANT_GATEWAY',
        riskLevel: 'Low',
        x: 270,
        y: 200,
        volume: '₹1,450',
        flaggedCount: 0,
        description: L(
          'Standard retail e-commerce merchant checkout. Fully compliant.',
          'ಸಾಮಾನ್ಯ ರಿಟೇಲ್ ಇ-ಕಾಮರ್ಸ್ ಪಾವತಿ. ಸಂಪೂರ್ಣ ಸುರಕ್ಷಿತ.',
          'सामान्य रिटेल ई-कॉमर्स मर्चेंट भुगतान। पूरी तरह सुरक्षित।'
        ),
      },
      {
        id: 'CASINO-OFFSHORE',
        label: L('CASINO-OFFSHORE (Nicosia)', 'CASINO-OFFSHORE (ವಿದೇಶಿ ಗೇಮಿಂಗ್)', 'CASINO-OFFSHORE (विदेशी गेमिंग)'),
        type: 'MULE_ACCOUNT',
        riskLevel: 'High',
        x: 460,
        y: 180,
        volume: '₹2,25,000',
        flaggedCount: 3,
        description: L(
          'Offshore gaming platform used for layering structured micro-deposits.',
          'ಸಣ್ಣ ಪ್ರಮಾಣದ ಅನೇಕ ಠೇವಣಿಗಳನ್ನು ಸಾಗಿಸಲು ಬಳಸುವ ವಿದೇಶಿ ಗೇಮಿಂಗ್ ತಾಣ.',
          'छोटे जमा के ज़रिए धन शोधन के लिए उपयोग किया जाने वाला विदेशी गेमिंग प्लेटफॉर्म।'
        ),
      },
    ],
    [language]
  );

  const links: NetworkLink[] = useMemo(
    () => [
      {
        from: 'ACC-8839',
        to: 'MULE-9912',
        amount: '₹2,99,970',
        velocity: L('< 2 mins', '< 2 ನಿಮಿಷ', '< 2 मिनट'),
        isSuspicious: true,
      },
      {
        from: 'MULE-9912',
        to: 'CRYPTO-EXCHANGE',
        amount: '₹4,85,000',
        velocity: L('Instant', 'ತಕ್ಷಣ', 'तुरंत'),
        isSuspicious: true,
      },
      {
        from: 'ACC-8839',
        to: 'MERCH-AMZN',
        amount: '₹1,450',
        velocity: L('Normal', 'ಸಾಮಾನ್ಯ', 'सामान्य'),
        isSuspicious: false,
      },
      {
        from: 'MULE-9912',
        to: 'CASINO-OFFSHORE',
        amount: '₹2,25,000',
        velocity: L('10 mins', '10 ನಿಮಿಷ', '10 मिनट'),
        isSuspicious: true,
      },
    ],
    [language]
  );

  const [selectedNodeId, setSelectedNodeId] = useState<string>('MULE-9912');
  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || nodes[1],
    [nodes, selectedNodeId]
  );

  const getNodeColor = (risk: NetworkNode['riskLevel']) => {
    switch (risk) {
      case 'Critical':
        return '#a855f7';
      case 'High':
        return '#f43f5e';
      case 'Medium':
        return '#f59e0b';
      case 'Low':
        return '#10b981';
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0c1427]/80 backdrop-blur-md p-3.5 sm:p-5 space-y-4 min-w-0 w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Cpu className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>
              {L(
                'Connected Transaction Entity Network',
                'ಸಂಪರ್ಕಿತ ವಹಿವಾಟು ಘಟಕಗಳ ಜಾಲ',
                'जुड़े हुए लेनदेन नेटवर्क का मानचित्र'
              )}
            </span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {L(
              'Topology map of mule accounts, victim origins, and crypto layering nodes',
              'ಮ್ಯೂಲ್ ಖಾತೆಗಳು, ಮೂಲ ಖಾತೆಗಳು ಮತ್ತು ಕ್ರಿಪ್ಟೋ ಜಾಲದ ನಕ್ಷೆ',
              'म्यूल खातों, पीड़ित स्रोतों और क्रिप्टो लेयरिंग नोड्स का टोपोलॉजी मानचित्र'
            )}
          </p>
        </div>

        <span className="self-start sm:self-auto rounded bg-slate-900 border border-slate-800 px-2 py-0.5 text-[10px] font-mono text-cyan-400 shrink-0">
          {L('Synthetic Smurfing Trail', 'ಮಾದರಿ ಸ್ಮರ್ಫಿಂಗ್ ಜಾಲ', 'सिंथेटिक स्मर्फिंग ट्रेल')}
        </span>
      </div>

      {/* SVG Canvas Area */}
      <div className="relative w-full bg-[#050a17] rounded-xl border border-slate-800/80 p-1.5 sm:p-2 overflow-hidden">
        <svg viewBox="0 0 540 250" className="w-full h-auto sm:h-56 select-none block">
          <defs>
            <marker
              id="arrow-suspicious"
              viewBox="0 0 10 10"
              refX="18"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#f43f5e" />
            </marker>
            <marker
              id="arrow-safe"
              viewBox="0 0 10 10"
              refX="18"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981" />
            </marker>
          </defs>

          {/* Links */}
          {links.map((link, idx) => {
            const fromNode = nodes.find((n) => n.id === link.from);
            const toNode = nodes.find((n) => n.id === link.to);
            if (!fromNode || !toNode) return null;

            return (
              <g key={idx}>
                {/* Link line */}
                <line
                  x1={fromNode.x}
                  y1={fromNode.y}
                  x2={toNode.x}
                  y2={toNode.y}
                  stroke={link.isSuspicious ? '#f43f5e' : '#10b981'}
                  strokeWidth={link.isSuspicious ? '2.5' : '1.5'}
                  strokeDasharray={link.isSuspicious ? '5 3' : 'none'}
                  markerEnd={link.isSuspicious ? 'url(#arrow-suspicious)' : 'url(#arrow-safe)'}
                  opacity="0.8"
                />

                {/* Transfer Amount Label midway */}
                <text
                  x={(fromNode.x + toNode.x) / 2}
                  y={(fromNode.y + toNode.y) / 2 - 8}
                  fill={link.isSuspicious ? '#fda4af' : '#6ee7b7'}
                  fontSize="9"
                  fontFamily="monospace"
                  textAnchor="middle"
                  className="bg-black"
                >
                  {link.amount} ({link.velocity})
                </text>
              </g>
            );
          })}

          {/* Nodes */}
          {nodes.map((node) => {
            const isSelected = selectedNode?.id === node.id;
            const color = getNodeColor(node.riskLevel);

            return (
              <g
                key={node.id}
                className="cursor-pointer"
                onClick={() => setSelectedNodeId(node.id)}
              >
                {/* Outer halo if selected */}
                {isSelected && (
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r="18"
                    fill="none"
                    stroke={color}
                    strokeWidth="2"
                    strokeDasharray="4 2"
                  />
                )}

                {/* Transparent mobile touch target */}
                <circle cx={node.x} cy={node.y} r="24" fill="transparent" />

                {/* Node circle */}
                <circle
                  cx={node.x}
                  cy={node.y}
                  r="12"
                  fill="#0c1427"
                  stroke={color}
                  strokeWidth="2.5"
                />

                {/* Center dot */}
                <circle cx={node.x} cy={node.y} r="4" fill={color} />

                {/* Label */}
                <text
                  x={node.x}
                  y={node.y + 24}
                  fill={isSelected ? '#38bdf8' : '#94a3b8'}
                  fontSize="9.5"
                  fontWeight="600"
                  textAnchor="middle"
                  fontFamily="sans-serif"
                >
                  {node.id}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Mobile Touch Quick-Select Nodes */}
      <div className="flex sm:hidden flex-wrap gap-1.5">
        {nodes.map((node) => {
          const isSelected = selectedNode?.id === node.id;
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => setSelectedNodeId(node.id)}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                isSelected
                  ? 'border-cyan-400 bg-cyan-950/80 text-white'
                  : 'border-slate-800 bg-slate-900/70 text-slate-300'
              }`}
            >
              {node.id}
            </button>
          );
        })}
      </div>

      {/* Selected Node Details Box */}
      {selectedNode && (
        <div className="rounded-lg border border-slate-700/80 bg-slate-900/60 p-3.5 space-y-2 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="font-bold text-white text-sm break-words">{selectedNode.label}</span>
              <RiskBadge level={selectedNode.riskLevel} size="sm" />
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
              <span className="text-slate-400">
                {L('Total Volume:', 'ಒಟ್ಟು ಮೊತ್ತ:', 'कुल राशि:')}{' '}
                <strong className="text-white">{selectedNode.volume}</strong>
              </span>
              <span className="text-rose-400">
                {L('Flagged Txns:', 'ಅನುಮಾನಾಸ್ಪದ ವಹಿವಾಟು:', 'चिह्नित लेनदेन:')}{' '}
                <strong className="text-rose-300">{selectedNode.flaggedCount}</strong>
              </span>
            </div>
          </div>

          <p className="text-slate-300 text-xs leading-relaxed">
            {selectedNode.description}
          </p>
        </div>
      )}
    </div>
  );
};
