import React, { useId } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '@/stores';

export interface LogoMarkProps {
  /** Icon width & height in pixels or CSS size (defaults to 36) */
  size?: number | string;
  className?: string;
  style?: React.CSSProperties;
  /** Accessible title; when omitted the SVG is marked decorative */
  title?: string;
}

/**
 * Unified brand mark for the Enterprise Knowledge Base:
 * sculpted open knowledge pages + rising AI insight spark & accent node
 * inside a blue-to-indigo squircle container.
 */
export const LogoMark: React.FC<LogoMarkProps> = ({
  size = 36,
  className,
  style,
  title,
}) => {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const bgId = `kb-bg-${uid}`;
  const glowId = `kb-glow-${uid}`;
  const rimId = `kb-rim-${uid}`;
  const pageLeftId = `kb-pl-${uid}`;
  const pageRightId = `kb-pr-${uid}`;
  const sparkId = `kb-sp-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={{ display: 'block', flexShrink: 0, ...style }}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id={bgId} x1="4" y1="2" x2="60" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="50%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
        <radialGradient
          id={glowId}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(50 12) rotate(135) scale(36)"
        >
          <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.52" />
          <stop offset="60%" stopColor="#8B5CF6" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#4F46E5" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={rimId} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id={pageLeftId} x1="13" y1="27" x2="31" y2="49" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#EFF6FF" />
        </linearGradient>
        <linearGradient id={pageRightId} x1="51" y1="27" x2="33" y2="49" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#DBEAFE" stopOpacity="0.74" />
        </linearGradient>
        <linearGradient id={sparkId} x1="32" y1="9.5" x2="32" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E0E7FF" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${bgId})`} />
      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${glowId})`} />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="14.25"
        stroke={`url(#${rimId})`}
        strokeWidth="1.25"
      />

      <circle cx="21.2" cy="16.2" r="1.8" fill="#FFFFFF" fillOpacity="0.62" />

      <path
        d="M42.8 10.6C43.1 12.6 44.3 13.8 46.3 14.1C44.3 14.4 43.1 15.6 42.8 17.6C42.5 15.6 41.3 14.4 39.3 14.1C41.3 13.8 42.5 12.6 42.8 10.6Z"
        fill="#FFFFFF"
        fillOpacity="0.88"
      />

      <path
        d="M32 10.2C32.8 15.0 35.6 17.8 40.4 18.6C35.6 19.4 32.8 22.2 32 27.0C31.2 22.2 28.4 19.4 23.6 18.6C28.4 17.8 31.2 15.0 32 10.2Z"
        fill={`url(#${sparkId})`}
      />

      <path
        d="M15.4 27.8C21.3 27.8 26.6 29.6 30.5 32.9V48.2C30.5 49.2 29.5 49.7 28.7 49.2C25.0 46.7 20.4 45.4 15.4 45.4C14.1 45.4 13.0 44.3 13.0 43.0V30.2C13.0 28.9 14.1 27.8 15.4 27.8Z"
        fill={`url(#${pageLeftId})`}
      />

      <path
        d="M48.6 27.8C42.7 27.8 37.4 29.6 33.5 32.9V48.2C33.5 49.2 34.5 49.7 35.3 49.2C39.0 46.7 43.6 45.4 48.6 45.4C49.9 45.4 51.0 44.3 51.0 43.0V30.2C51.0 28.9 49.9 27.8 48.6 27.8Z"
        fill={`url(#${pageRightId})`}
      />

      <path
        d="M16.0 48.5C21.5 48.6 26.7 50.1 31.1 52.8C31.6 53.1 32.4 53.1 32.9 52.8C37.3 50.1 42.5 48.6 48.0 48.5"
        stroke="#FFFFFF"
        strokeOpacity="0.46"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
};

interface LogoProps {
  size?: 'small' | 'medium' | 'large';
  showText?: boolean;
  onClick?: (e?: React.MouseEvent) => void;
  className?: string;
}

export const Logo: React.FC<LogoProps> = ({
  size = 'medium',
  showText = true,
  onClick,
  className = '',
}) => {
  const navigate = useNavigate();
  const systemName = useAppStore((s) => s.systemName);

  const handleClick = (e: React.MouseEvent) => {
    if (onClick) {
      onClick(e);
    } else {
      navigate('/');
    }
  };

  const sizes = {
    small: {
      iconSize: 28,
      fontSize: 16,
      gap: 8,
    },
    medium: {
      iconSize: 36,
      fontSize: 18,
      gap: 10,
    },
    large: {
      iconSize: 44,
      fontSize: 22,
      gap: 12,
    },
  };

  const currentSize = sizes[size];

  return (
    <div
      className={`logo ${className}`}
      onClick={handleClick}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: currentSize.gap,
        cursor: 'pointer',
        textDecoration: 'none',
        transition: 'all var(--transition-fast)',
      }}
    >
      <div
        className="logo-icon"
        style={{
          width: currentSize.iconSize,
          height: currentSize.iconSize,
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <LogoMark size="100%" />
      </div>
      {showText && (
        <span
          style={{
            fontSize: currentSize.fontSize,
            fontWeight: 700,
            color: 'var(--text-primary)',
            letterSpacing: '-0.01em',
          }}
        >
          {systemName}
        </span>
      )}
    </div>
  );
};

export default Logo;
