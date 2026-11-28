import React from 'react';

interface ThreeDButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ai' | 'danger' | 'success';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
  children: React.ReactNode;
  loading?: boolean;
}

export const ThreeDButton: React.FC<ThreeDButtonProps> = ({
  variant = 'primary',
  size = 'md',
  icon,
  children,
  loading = false,
  className = '',
  disabled,
  ...props
}) => {
  const sizeStyles =
    size === 'sm'
      ? 'px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs sm:text-sm font-semibold gap-1.5'
      : size === 'lg'
      ? 'px-5 sm:px-6 py-3 min-h-[46px] text-base sm:text-lg font-bold gap-2.5 sm:gap-3'
      : 'px-4 sm:px-5 py-2.5 min-h-[44px] sm:min-h-0 text-sm sm:text-base font-bold gap-2';

  const variantStyles =
    variant === 'primary'
      ? 'bg-gradient-to-b from-cyan-500 to-cyan-600 text-slate-950 shadow-[0_4px_0_0_#0e7490,0_10px_20px_-3px_rgba(6,182,212,0.4)] hover:brightness-110 active:shadow-[0_1px_0_0_#0e7490] active:translate-y-[3px]'
      : variant === 'ai'
      ? 'bg-gradient-to-b from-purple-500 to-indigo-600 text-white shadow-[0_4px_0_0_#6b21a8,0_10px_20px_-3px_rgba(168,85,247,0.4)] hover:brightness-110 active:shadow-[0_1px_0_0_#6b21a8] active:translate-y-[3px]'
      : variant === 'danger'
      ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-[0_4px_0_0_#9f1239,0_10px_20px_-3px_rgba(244,63,94,0.4)] hover:brightness-110 active:shadow-[0_1px_0_0_#9f1239] active:translate-y-[3px]'
      : variant === 'success'
      ? 'bg-gradient-to-b from-emerald-500 to-emerald-600 text-slate-950 shadow-[0_4px_0_0_#047857,0_10px_20px_-3px_rgba(16,185,129,0.4)] hover:brightness-110 active:shadow-[0_1px_0_0_#047857] active:translate-y-[3px]'
      : 'bg-gradient-to-b from-slate-800 to-slate-900 text-slate-200 border border-slate-700 shadow-[0_4px_0_0_#0f172a,0_8px_16px_-3px_rgba(0,0,0,0.5)] hover:bg-slate-750 hover:text-white active:shadow-[0_1px_0_0_#0f172a] active:translate-y-[3px]';

  return (
    <button
      disabled={disabled || loading}
      className={`relative inline-flex items-center justify-center rounded-xl transition-all duration-150 cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none disabled:shadow-none whitespace-normal text-center leading-snug sm:whitespace-nowrap max-w-full ${sizeStyles} ${variantStyles} ${className}`}
      {...props}
    >
      {/* Top bevel highlight */}
      <div className="absolute top-0 inset-x-2 h-[1px] bg-white/30 rounded-t-xl pointer-events-none" />

      {loading ? (
        <span className="flex items-center gap-2">
          <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
            />
          </svg>
          <span>Processing...</span>
        </span>
      ) : (
        <>
          {icon && <span className="shrink-0">{icon}</span>}
          <span>{children}</span>
        </>
      )}
    </button>
  );
};
