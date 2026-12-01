import React from 'react';
import { RiskLevel } from '../../types';
import { ShieldCheck, AlertTriangle, AlertOctagon, Flame } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

interface RiskBadgeProps {
  level: RiskLevel | string;
  score?: number;
  size?: 'sm' | 'md' | 'lg';
  showIcon?: boolean;
  className?: string;
}

export const RiskBadge: React.FC<RiskBadgeProps> = ({
  level,
  score,
  size = 'md',
  showIcon = true,
  className = '',
}) => {
  const { localizeRisk } = useLanguage();
  const normalizedLevel = (level.charAt(0).toUpperCase() + level.slice(1).toLowerCase()) as RiskLevel;
  const displayLabel = localizeRisk(level);

  const config = {
    Low: {
      bg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
      dot: 'bg-emerald-400',
      icon: ShieldCheck,
      glow: 'shadow-[0_0_12px_rgba(16,185,129,0.2)]',
    },
    Medium: {
      bg: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
      dot: 'bg-amber-400',
      icon: AlertTriangle,
      glow: 'shadow-[0_0_12px_rgba(245,158,11,0.2)]',
    },
    High: {
      bg: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
      dot: 'bg-rose-400',
      icon: AlertOctagon,
      glow: 'shadow-[0_0_12px_rgba(244,63,94,0.25)]',
    },
    Critical: {
      bg: 'bg-purple-900/30 text-purple-300 border-purple-500/40',
      dot: 'bg-purple-400 animate-ping',
      icon: Flame,
      glow: 'shadow-[0_0_16px_rgba(168,85,247,0.35)]',
    },
  }[normalizedLevel] || {
    bg: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
    dot: 'bg-slate-400',
    icon: ShieldCheck,
    glow: '',
  };

  const IconComponent = config.icon;

  const sizeClasses = {
    sm: 'text-xs px-2.5 py-0.5 gap-1.5 font-medium',
    md: 'text-sm px-3 py-1 gap-2 font-semibold',
    lg: 'text-base px-4 py-2 gap-2.5 font-bold',
  }[size];

  return (
    <span
      className={`inline-flex items-center rounded-full border font-medium tracking-wide ${config.bg} ${config.glow} ${sizeClasses} ${className}`}
    >
      <span className="relative flex h-2 w-2">
        <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${config.dot}`}></span>
        <span className={`relative inline-flex rounded-full h-2 w-2 ${config.dot.replace('animate-ping', '')}`}></span>
      </span>
      {showIcon && <IconComponent className={size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'} />}
      <span>{displayLabel}</span>
      {typeof score === 'number' && (
        <span className="ml-1 opacity-75 font-mono text-[10px]">
          ({score})
        </span>
      )}
    </span>
  );
};
