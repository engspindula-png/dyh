import React from 'react';

interface DyhLogoProps {
  size?: number;
  className?: string;
}

export const DyhLogo: React.FC<DyhLogoProps> = ({ size = 34, className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 64 64"
    width={size}
    height={size}
    fill="none"
    className={className}
    role="img"
    aria-label="DYH — Decode Your Hub"
  >
    <defs>
      <linearGradient id="dyh-logo-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0F172A" />
        <stop offset="100%" stopColor="#090D1A" />
      </linearGradient>
      <linearGradient id="dyh-logo-stroke" x1="12" y1="12" x2="54" y2="52" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#8B5CF6" />
        <stop offset="50%" stopColor="#3B82F6" />
        <stop offset="100%" stopColor="#06B6D4" />
      </linearGradient>
      <radialGradient id="dyh-logo-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.55" />
        <stop offset="100%" stopColor="#06B6D4" stopOpacity="0" />
      </radialGradient>
    </defs>
    <rect
      x="2"
      y="2"
      width="60"
      height="60"
      rx="14"
      fill="url(#dyh-logo-bg)"
      stroke="url(#dyh-logo-stroke)"
      strokeOpacity="0.45"
      strokeWidth="2"
    />
    <circle cx="33" cy="32" r="14" fill="url(#dyh-logo-glow)" />
    <path d="M18 16 V48" stroke="url(#dyh-logo-stroke)" strokeWidth="3.5" strokeLinecap="round" />
    <path
      d="M18 16 H29 C41 16 48 22.5 48 32 C48 41.5 41 48 29 48 H18"
      stroke="url(#dyh-logo-stroke)"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M18 22 L32 32 M18 42 L32 32 M32 32 L48 32"
      stroke="#38BDF8"
      strokeOpacity="0.7"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <circle cx="18" cy="16" r="3.2" fill="#8B5CF6" />
    <circle cx="18" cy="48" r="3.2" fill="#8B5CF6" />
    <circle cx="48" cy="32" r="3.4" fill="#06B6D4" />
    <circle cx="32" cy="32" r="5.5" fill="#0F172A" stroke="#38BDF8" strokeWidth="2.5" />
    <circle cx="32" cy="32" r="2.2" fill="#E0F2FE" />
  </svg>
);
