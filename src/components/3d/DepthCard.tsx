import React, { useEffect, useRef, useState } from 'react';

interface DepthCardProps {
  children: React.ReactNode;
  className?: string;
  glow?: 'cyan' | 'purple' | 'amber' | 'rose' | 'emerald' | 'none';
  onClick?: () => void;
  interactive?: boolean;
}

export const DepthCard: React.FC<DepthCardProps> = ({
  children,
  className = '',
  glow = 'cyan',
  onClick,
  interactive = true,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [rotateX, setRotateX] = useState(0);
  const [rotateY, setRotateY] = useState(0);
  const [glarePos, setGlarePos] = useState({ x: 50, y: 50, opacity: 0 });
  const [isHovered, setIsHovered] = useState(false);
  const [canHover, setCanHover] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    setCanHover(mq.matches);
    const handler = (e: MediaQueryListEvent) => {
      setCanHover(e.matches);
      if (!e.matches) {
        setIsHovered(false);
        setRotateX(0);
        setRotateY(0);
        setGlarePos({ x: 50, y: 50, opacity: 0 });
      }
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const enableTilt = interactive && canHover;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!enableTilt || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const centerX = rect.width / 2;
    const centerY = rect.height / 2;

    // Subtle 3D tilt: max 9 degrees for refined feel
    const rotX = -((y - centerY) / centerY) * 9;
    const rotY = ((x - centerX) / centerX) * 9;

    setRotateX(rotX);
    setRotateY(rotY);

    setGlarePos({
      x: (x / rect.width) * 100,
      y: (y / rect.height) * 100,
      opacity: 0.15,
    });
  };

  const handleMouseEnter = () => {
    if (!enableTilt) return;
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (!enableTilt) return;
    setIsHovered(false);
    setRotateX(0);
    setRotateY(0);
    setGlarePos((prev) => ({ ...prev, opacity: 0 }));
  };

  const glowBorder =
    glow === 'cyan'
      ? 'border-cyan-500/25 hover:border-cyan-400/60 shadow-[0_4px_24px_-4px_rgba(6,182,212,0.12)]'
      : glow === 'purple'
      ? 'border-purple-500/25 hover:border-purple-400/60 shadow-[0_4px_24px_-4px_rgba(168,85,247,0.12)]'
      : glow === 'amber'
      ? 'border-amber-500/25 hover:border-amber-400/60 shadow-[0_4px_24px_-4px_rgba(245,158,11,0.12)]'
      : glow === 'rose'
      ? 'border-rose-500/25 hover:border-rose-400/60 shadow-[0_4px_24px_-4px_rgba(244,63,94,0.12)]'
      : glow === 'emerald'
      ? 'border-emerald-500/25 hover:border-emerald-400/60 shadow-[0_4px_24px_-4px_rgba(16,185,129,0.12)]'
      : 'border-slate-800 hover:border-slate-700';

  return (
    <div
      style={enableTilt ? { perspective: 1000 } : undefined}
      className={`block w-full min-w-0 ${onClick ? 'cursor-pointer' : ''}`}
      onClick={onClick}
    >
      <div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        style={
          enableTilt
            ? {
                transform: `rotateX(${rotateX}deg) rotateY(${rotateY}deg) ${isHovered ? 'translateZ(6px)' : 'translateZ(0)'}`,
                transformStyle: 'preserve-3d',
                transition: isHovered ? 'transform 0.08s ease-out' : 'transform 0.5s ease-out',
              }
            : undefined
        }
        className={`relative overflow-hidden rounded-2xl bg-[#09122a]/90 backdrop-blur-md border ${glowBorder} p-4 sm:p-6 text-slate-100 min-w-0 ${className}`}
      >
        {/* Dynamic Specular Glare Overlay */}
        {enableTilt && (
          <div
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: glarePos.opacity,
              background: `radial-gradient(circle 280px at ${glarePos.x}% ${glarePos.y}%, rgba(255,255,255,0.22), transparent 80%)`,
            }}
          />
        )}

        {/* Content with 3D elevation on desktop */}
        <div
          className="min-w-0"
          style={enableTilt ? { transform: 'translateZ(14px)' } : undefined}
        >
          {children}
        </div>
      </div>
    </div>
  );
};
