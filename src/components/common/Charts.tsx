import React, { useState } from 'react';
import { RiskLevel } from '../../types';
import { useLanguage } from '../../i18n/LanguageContext';

// 1. Area Trend Chart
interface TrendPoint {
  date: string;
  total: number;
  flagged: number;
}

export const AreaTrendChart: React.FC<{ data: TrendPoint[]; height?: number }> = ({
  data,
  height = 200,
}) => {
  const { language, t } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return <div className="h-48 flex items-center justify-center text-slate-500 text-sm">{t('charts.noHistory')}</div>;
  }

  const width = 600;
  const padding = { top: 20, right: 24, bottom: 32, left: 42 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  const maxVal = Math.max(...data.map((d) => Math.max(d.total, d.flagged, 10)), 20);

  const getX = (idx: number) =>
    data.length <= 1 ? padding.left + innerWidth / 2 : padding.left + (idx / (data.length - 1)) * innerWidth;
  const getY = (val: number) => padding.top + innerHeight - (val / maxVal) * innerHeight;

  // Path generators
  const totalPoints = data.map((d, i) => `${getX(i)},${getY(d.total)}`).join(' ');
  const flaggedPoints = data.map((d, i) => `${getX(i)},${getY(d.flagged)}`).join(' ');

  const totalArea = `${getX(0)},${padding.top + innerHeight} ${totalPoints} ${getX(data.length - 1)},${padding.top + innerHeight}`;
  const flaggedArea = `${getX(0)},${padding.top + innerHeight} ${flaggedPoints} ${getX(data.length - 1)},${padding.top + innerHeight}`;

  return (
    <div className="relative w-full overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block select-none"
      >
        <defs>
          <linearGradient id="totalGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.0" />
          </linearGradient>
          <linearGradient id="flaggedGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((p, idx) => {
          const y = padding.top + innerHeight * p;
          const val = Math.round(maxVal * (1 - p));
          return (
            <g key={idx}>
              <line
                x1={padding.left}
                y1={y}
                x2={width - padding.right}
                y2={y}
                stroke="#1e293b"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={padding.left - 8}
                y={y + 3}
                fill="#64748b"
                fontSize="10"
                textAnchor="end"
                fontFamily="monospace"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Total Analyses Area */}
        <polygon points={totalArea} fill="url(#totalGradient)" />
        <polyline
          points={totalPoints}
          fill="none"
          stroke="#06b6d4"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Flagged High-Risk Area */}
        <polygon points={flaggedArea} fill="url(#flaggedGradient)" />
        <polyline
          points={flaggedPoints}
          fill="none"
          stroke="#f43f5e"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Interactive points */}
        {data.map((d, i) => {
          const cx = getX(i);
          const cyTotal = getY(d.total);
          const cyFlagged = getY(d.flagged);
          const isHovered = hoverIndex === i;

          return (
            <g
              key={i}
              className="cursor-pointer"
              onMouseEnter={() => setHoverIndex(i)}
              onMouseLeave={() => setHoverIndex(null)}
              onClick={() => setHoverIndex(hoverIndex === i ? null : i)}
            >
              {isHovered && (
                <line
                  x1={cx}
                  y1={padding.top}
                  x2={cx}
                  y2={padding.top + innerHeight}
                  stroke="#94a3b8"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              )}
              <circle
                cx={cx}
                cy={cyTotal}
                r={isHovered ? 5 : 3.5}
                fill="#06b6d4"
                stroke="#0c1427"
                strokeWidth="2"
              />
              <circle
                cx={cx}
                cy={cyFlagged}
                r={isHovered ? 5 : 3.5}
                fill="#f43f5e"
                stroke="#0c1427"
                strokeWidth="2"
              />
              {/* X label */}
              <text
                x={cx}
                y={padding.top + innerHeight + 16}
                fill={isHovered ? '#38bdf8' : '#64748b'}
                fontSize="10"
                textAnchor="middle"
                fontFamily="sans-serif"
              >
                {d.date}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Floating tooltip */}
      {hoverIndex !== null && data[hoverIndex] && (
        <div className="absolute top-2 right-2 max-w-[calc(100%-1rem)] rounded-lg border border-slate-700 bg-slate-900/95 px-2.5 sm:px-3 py-2 text-xs shadow-xl backdrop-blur-md">
          <div className="font-semibold text-slate-200">{data[hoverIndex].date}</div>
          <div className="flex items-center gap-2 mt-1">
            <span className="h-2 w-2 rounded-full bg-cyan-400 shrink-0"></span>
            <span className="text-slate-400">{t('charts.scansTotal')}:</span>
            <span className="font-mono font-bold text-white">{data[hoverIndex].total}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-rose-400 shrink-0"></span>
            <span className="text-slate-400">{t('charts.highRisk')}:</span>
            <span className="font-mono font-bold text-rose-400">{data[hoverIndex].flagged}</span>
          </div>
        </div>
      )}
    </div>
  );
};

// 2. Risk Distribution Donut Chart
export const RiskDonutChart: React.FC<{
  distribution: { Low: number; Medium: number; High: number; Critical: number };
  size?: number;
}> = ({ distribution, size = 180 }) => {
  const { language, localizeRisk } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;
  const [hoveredSlice, setHoveredSlice] = useState<RiskLevel | null>(null);

  const total = distribution.Low + distribution.Medium + distribution.High + distribution.Critical;
  const safeTotal = total === 0 ? 1 : total;

  const slices: { level: RiskLevel; count: number; color: string; label: string }[] = [
    { level: 'Critical', count: distribution.Critical, color: '#a855f7', label: localizeRisk('Critical') },
    { level: 'High', count: distribution.High, color: '#f43f5e', label: localizeRisk('High') },
    { level: 'Medium', count: distribution.Medium, color: '#f59e0b', label: localizeRisk('Medium') },
    { level: 'Low', count: distribution.Low, color: '#10b981', label: localizeRisk('Low') },
  ];

  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let accumulatedPercent = 0;

  return (
    <div className="flex flex-col sm:flex-row lg:flex-col 2xl:flex-row items-center gap-4 justify-center w-full min-w-0">
      <div
        className="relative aspect-square w-full max-w-[165px] sm:max-w-[180px] select-none shrink-0"
        style={{ maxWidth: size }}
      >
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full block transform -rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#1e293b"
            strokeWidth={strokeWidth}
            fill="transparent"
          />

          {slices.map((slice) => {
            const percent = slice.count / safeTotal;
            const strokeDasharray = `${circumference * percent} ${circumference * (1 - percent)}`;
            const strokeDashoffset = -circumference * accumulatedPercent;
            accumulatedPercent += percent;

            if (slice.count === 0) return null;

            return (
              <circle
                key={slice.level}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke={slice.color}
                strokeWidth={hoveredSlice === slice.level ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={strokeDasharray}
                strokeDashoffset={strokeDashoffset}
                fill="transparent"
                strokeLinecap="round"
                className="transition-all duration-300 cursor-pointer"
                onMouseEnter={() => setHoveredSlice(slice.level)}
                onMouseLeave={() => setHoveredSlice(null)}
                onClick={() => setHoveredSlice(hoveredSlice === slice.level ? null : slice.level)}
              />
            );
          })}
        </svg>

        {/* Center label */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-2xl font-bold font-mono text-white">
            {hoveredSlice
              ? slices.find((s) => s.level === hoveredSlice)?.count
              : total}
          </span>
          <span className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider">
            {hoveredSlice ? localizeRisk(hoveredSlice) : L('Total Evaluated', 'ಒಟ್ಟು ಮೌಲ್ಯಮಾಪನ', 'कुल मूल्यांकित')}
          </span>
        </div>
      </div>

      {/* Legend */}
      <div className="grid grid-cols-2 gap-2 w-full sm:w-auto lg:w-full 2xl:w-auto min-w-0 text-xs">
        {slices.map((slice) => {
          const pct = total > 0 ? Math.round((slice.count / total) * 100) : 0;
          return (
            <div
              key={slice.level}
              className={`flex items-center gap-2 p-2 rounded-lg border transition-all cursor-pointer min-w-0 ${
                hoveredSlice === slice.level
                  ? 'border-slate-600 bg-slate-800/80 shadow-md'
                  : 'border-transparent bg-slate-900/40'
              }`}
              onMouseEnter={() => setHoveredSlice(slice.level)}
              onMouseLeave={() => setHoveredSlice(null)}
              onClick={() => setHoveredSlice(hoveredSlice === slice.level ? null : slice.level)}
            >
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: slice.color }}
              ></span>
              <div className="min-w-0">
                <div className="text-slate-300 font-medium truncate">{slice.label}</div>
                <div className="text-slate-400 font-mono text-[11px] truncate">
                  {slice.count} ({pct}%)
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// 3. Risk Gauge Meter
export const RiskGauge: React.FC<{ score: number; size?: number; label?: string }> = ({
  score,
  size = 160,
  label,
}) => {
  const { language } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;
  const resolvedLabel = label || L('Risk Index', 'ಅಪಾಯ ಸೂಚ್ಯಂಕ', 'जोखिम सूचकांक');
  const normalized = Math.min(Math.max(score, 0), 100);
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const arcLength = Math.PI * radius; // Semi-circle

  const getColor = (s: number) => {
    if (s >= 75) return '#a855f7'; // Critical purple
    if (s >= 50) return '#f43f5e'; // High rose
    if (s >= 25) return '#f59e0b'; // Medium amber
    return '#10b981'; // Low emerald
  };

  const getStatusText = (s: number) => {
    if (s >= 75) return L('CRITICAL THREAT', 'ಗಂಭೀರ ಅಪಾಯ', 'गंभीर खतरा');
    if (s >= 50) return L('HIGH SUSPICION', 'ಹೆಚ್ಚಿನ ಅನುಮಾನ', 'उच्च संदेह');
    if (s >= 25) return L('MODERATE CAUTION', 'ಮಧ್ಯಮ ಎಚ್ಚರಿಕೆ', 'मध्यम सावधानी');
    return L('NOMINAL SAFE', 'ಸುರಕ್ಷಿತ', 'सुरक्षित');
  };

  const strokeDashoffset = arcLength * (1 - normalized / 100);

  return (
    <div className="flex flex-col items-center justify-center select-none w-full max-w-full">
      <div className="relative w-full" style={{ maxWidth: size, aspectRatio: '1.7 / 1' }}>
        <svg viewBox={`0 0 ${size} ${Math.round(size / 1.7)}`} className="w-full h-full block overflow-visible">
          {/* Background Arc */}
          <path
            d={`M ${strokeWidth / 2} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - strokeWidth / 2} ${size / 2}`}
            fill="none"
            stroke="#1e293b"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />

          {/* Value Arc */}
          <path
            d={`M ${strokeWidth / 2} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - strokeWidth / 2} ${size / 2}`}
            fill="none"
            stroke={getColor(normalized)}
            strokeWidth={strokeWidth}
            strokeDasharray={arcLength}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-700 ease-out"
            style={{
              filter: `drop-shadow(0 0 8px ${getColor(normalized)}80)`,
            }}
          />
        </svg>

        {/* Center Metric */}
        <div className="absolute inset-x-0 bottom-1 flex flex-col items-center">
          <span className="text-3xl font-extrabold font-mono text-white tracking-tight">
            {normalized}
            <span className="text-xs text-slate-400 font-normal">/100</span>
          </span>
          <span
            className="text-[10px] font-bold tracking-wider uppercase mt-0.5"
            style={{ color: getColor(normalized) }}
          >
            {getStatusText(normalized)}
          </span>
        </div>
      </div>
      <span className="text-xs text-slate-400 mt-2">{resolvedLabel}</span>
    </div>
  );
};
