import { useId } from 'react';

interface JarvisLogoProps {
  size?: number;
  className?: string;
}

export function JarvisLogo({ size = 26, className = '' }: JarvisLogoProps) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`logoCore-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ecfeff" />
          <stop offset="55%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.15" />
        </radialGradient>
      </defs>
      <circle cx="18" cy="18" r="15.5" stroke="#22d3ee" strokeOpacity="0.28" strokeWidth="1.2" />
      <path
        d="M18 3.5 A14.5 14.5 0 0 1 31.8 13.4"
        stroke="#22d3ee"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M18 32.5 A14.5 14.5 0 0 1 4.2 22.6"
        stroke="#3b82f6"
        strokeWidth="2"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
      <circle
        cx="18"
        cy="18"
        r="10"
        stroke="#67e8f9"
        strokeOpacity="0.5"
        strokeWidth="1"
        strokeDasharray="4 3"
      />
      <circle cx="18" cy="18" r="6" fill={`url(#logoCore-${uid})`} />
      <circle cx="18" cy="18" r="2.2" fill="#f0fdfa" />
    </svg>
  );
}
