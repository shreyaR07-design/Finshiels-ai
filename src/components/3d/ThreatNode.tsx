import React from 'react';
import { RiskLevel } from '../../types';
import { ShieldAlert, AlertTriangle, ArrowRight, ExternalLink } from 'lucide-react';

export interface ThreatNodeData {
  id: string;
  name: string;
  category: string;
  severity: RiskLevel;
  description: string;
  targetModule: string;
  position: [number, number, number];
  color: number;
}

interface ThreatNodeCardProps {
  threat: ThreatNodeData;
  isSelected?: boolean;
  onSelect?: (threat: ThreatNodeData) => void;
  onNavigate?: (module: string) => void;
}

export const ThreatNodeCard: React.FC<ThreatNodeCardProps> = ({
  threat,
  isSelected = false,
  onSelect,
  onNavigate,
}) => {
  const severityBadge =
    threat.severity === 'Critical'
      ? 'bg-rose-950/80 border-rose-500/50 text-rose-300'
      : threat.severity === 'High'
      ? 'bg-amber-950/80 border-amber-500/50 text-amber-300'
      : threat.severity === 'Medium'
      ? 'bg-cyan-950/80 border-cyan-500/50 text-cyan-300'
      : 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300';

  return (
    <div
      onClick={() => onSelect?.(threat)}
      className={`group relative p-4 rounded-xl border transition-all duration-200 cursor-pointer select-none ${
        isSelected
          ? 'bg-cyan-950/40 border-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.25)]'
          : 'bg-[#081226]/80 border-slate-800/80 hover:border-slate-700 hover:bg-[#0c1a36]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className="w-3.5 h-3.5 rounded-full shrink-0 shadow-sm"
            style={{ backgroundColor: `#${threat.color.toString(16).padStart(6, '0')}` }}
          />
          <div>
            <h4 className="text-sm sm:text-base font-bold text-white group-hover:text-cyan-300 transition-colors">
              {threat.name}
            </h4>
            <div className="text-xs text-slate-400 font-mono mt-0.5">{threat.category}</div>
          </div>
        </div>

        <span className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold border shrink-0 ${severityBadge}`}>
          {threat.severity}
        </span>
      </div>

      <p className="text-xs sm:text-sm text-slate-300 mt-2.5 leading-relaxed line-clamp-2">
        {threat.description}
      </p>

      {onNavigate && (
        <div className="mt-3 pt-2.5 border-t border-slate-800/60 flex items-center justify-between">
          <span className="text-xs font-mono text-cyan-400 font-semibold flex items-center gap-1 group-hover:underline">
            Investigate in {threat.targetModule.toUpperCase()} Module
            <ArrowRight className="h-3 w-3" />
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onNavigate(threat.targetModule);
            }}
            className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md transition-colors"
            title="Open Module"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
