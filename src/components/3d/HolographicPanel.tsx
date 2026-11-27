import React from 'react';

interface HolographicPanelProps {
  title?: string;
  subtitle?: string;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  glow?: 'cyan' | 'purple' | 'rose' | 'amber' | 'emerald' | 'none';
  className?: string;
  headerAction?: React.ReactNode;
}

export const HolographicPanel: React.FC<HolographicPanelProps> = ({
  title,
  subtitle,
  badge,
  icon,
  children,
  glow = 'cyan',
  className = '',
  headerAction,
}) => {
  const glowBorder =
    glow === 'cyan'
      ? 'border-cyan-500/30 hover:border-cyan-400/60 shadow-[0_0_20px_-5px_rgba(6,182,212,0.15)]'
      : glow === 'purple'
      ? 'border-purple-500/30 hover:border-purple-400/60 shadow-[0_0_20px_-5px_rgba(168,85,247,0.15)]'
      : glow === 'rose'
      ? 'border-rose-500/30 hover:border-rose-400/60 shadow-[0_0_20px_-5px_rgba(244,63,94,0.15)]'
      : glow === 'amber'
      ? 'border-amber-500/30 hover:border-amber-400/60 shadow-[0_0_20px_-5px_rgba(245,158,11,0.15)]'
      : glow === 'emerald'
      ? 'border-emerald-500/30 hover:border-emerald-400/60 shadow-[0_0_20px_-5px_rgba(16,185,129,0.15)]'
      : 'border-slate-800 hover:border-slate-700';

  return (
    <div
      className={`relative rounded-2xl bg-[#081024]/85 backdrop-blur-md border ${glowBorder} transition-all duration-300 ${className}`}
      style={{
        transformStyle: 'preserve-3d',
      }}
    >
      {/* Top subtle holographic specular highlight line */}
      <div className="absolute top-0 inset-x-8 h-[1px] bg-gradient-to-r from-transparent via-cyan-400/40 to-transparent pointer-events-none" />

      {/* Panel Header */}
      {(title || icon || badge || headerAction) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            {icon && (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-400 shadow-sm">
                {icon}
              </div>
            )}
            <div>
              {title && (
                <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white flex items-center gap-2">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-xs sm:text-sm text-slate-400 font-medium mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 self-end sm:self-center">
            {badge}
            {headerAction}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="p-5 sm:p-6 text-slate-200">{children}</div>
    </div>
  );
};
