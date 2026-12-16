interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-4 w-4' }: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="nexcode-grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="100%" stopColor="#818cf8" />
        </linearGradient>
      </defs>
      <rect
        x="2.5"
        y="2.5"
        width="19"
        height="19"
        rx="5"
        stroke="url(#nexcode-grad)"
        strokeWidth="1.75"
      />
      <path
        d="M8.5 8.5L5.5 12L8.5 15.5M15.5 8.5L18.5 12L15.5 15.5M13.2 7.5L10.8 16.5"
        stroke="url(#nexcode-grad)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
