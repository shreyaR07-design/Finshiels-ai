import React, { useState } from 'react';
import { ShieldAlert, AlertTriangle, ArrowRight, UserCheck, Cpu, Info } from 'lucide-react';
import { RiskBadge } from './RiskBadge';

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

const NODES: NetworkNode[] = [
  {
    id: 'ACC-8839',
    label: 'ACC-8839 (Primary Victim)',
    type: 'VICTIM_ACCOUNT',
    riskLevel: 'High',
    x: 80,
    y: 130,
    volume: '₹2,99,970',
    flaggedCount: 3,
    description: 'Compromised retail bank account drained via rapid nocturnal collect requests.',
  },
  {
    id: 'MULE-9912',
    label: 'MULE-9912 (Intermediary)',
    type: 'MULE_ACCOUNT',
    riskLevel: 'Critical',
    x: 270,
    y: 90,
    volume: '₹9,80,000',
    flaggedCount: 8,
    description: 'Regional mule hub flagged in inter-bank cybercrime registry for rapid pass-through laundering.',
  },
  {
    id: 'CRYPTO-EXCHANGE',
    label: 'CRYPTO-GATEWAY (Offshore)',
    type: 'CRYPTO_EXCHANGE',
    riskLevel: 'Critical',
    x: 460,
    y: 70,
    volume: '₹14,50,000',
    flaggedCount: 6,
    description: 'Unregulated cryptocurrency on-ramp converting fiat to non-custodial privacy tokens.',
  },
  {
    id: 'MERCH-AMZN',
    label: 'MERCH-AMZN (Verified)',
    type: 'MERCHANT_GATEWAY',
    riskLevel: 'Low',
    x: 270,
    y: 200,
    volume: '₹1,450',
    flaggedCount: 0,
    description: 'Standard retail e-commerce merchant checkout. Fully compliant.',
  },
  {
    id: 'CASINO-OFFSHORE',
    label: 'CASINO-OFFSHORE (Nicosia)',
    type: 'MULE_ACCOUNT',
    riskLevel: 'High',
    x: 460,
    y: 180,
    volume: '₹2,25,000',
    flaggedCount: 3,
    description: 'Offshore gaming platform used for layering structured micro-deposits.',
  },
];

const LINKS: NetworkLink[] = [
  {
    from: 'ACC-8839',
    to: 'MULE-9912',
    amount: '₹2,99,970',
    velocity: '< 2 mins',
    isSuspicious: true,
  },
  {
    from: 'MULE-9912',
    to: 'CRYPTO-EXCHANGE',
    amount: '₹4,85,000',
    velocity: 'Instant',
    isSuspicious: true,
  },
  {
    from: 'ACC-8839',
    to: 'MERCH-AMZN',
    amount: '₹1,450',
    velocity: 'Normal',
    isSuspicious: false,
  },
  {
    from: 'MULE-9912',
    to: 'CASINO-OFFSHORE',
    amount: '₹2,25,000',
    velocity: '10 mins',
    isSuspicious: true,
  },
];

export const NetworkGraph: React.FC = () => {
  const [selectedNode, setSelectedNode] = useState<NetworkNode | null>(NODES[1]); // Default to MULE-9912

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
            <span>Connected Transaction Entity Network</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Topology map of mule accounts, victim origins, and crypto layering nodes
          </p>
        </div>

        <span className="self-start sm:self-auto rounded bg-slate-900 border border-slate-800 px-2 py-0.5 text-[10px] font-mono text-cyan-400 shrink-0">
          Synthetic Smurfing Trail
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
          {LINKS.map((link, idx) => {
            const fromNode = NODES.find((n) => n.id === link.from);
            const toNode = NODES.find((n) => n.id === link.to);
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
          {NODES.map((node) => {
            const isSelected = selectedNode?.id === node.id;
            const color = getNodeColor(node.riskLevel);

            return (
              <g
                key={node.id}
                className="cursor-pointer"
                onClick={() => setSelectedNode(node)}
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
        {NODES.map((node) => {
          const isSelected = selectedNode?.id === node.id;
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => setSelectedNode(node)}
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
              <span className="text-slate-400">Total Volume: <strong className="text-white">{selectedNode.volume}</strong></span>
              <span className="text-rose-400">Flagged Txns: <strong className="text-rose-300">{selectedNode.flaggedCount}</strong></span>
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
