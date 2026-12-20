import { useId } from 'react';

/** Carbon-blue brand mark used in the header, footer and boot screens. */
export function LogoMark({ size = 38 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`lg-${id}`} x1="2" y1="0" x2="38" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4589FF" />
          <stop offset="0.55" stopColor="#0F62FE" />
          <stop offset="1" stopColor="#002D9C" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill={`url(#lg-${id})`} />
      <path d="M20 7.4L32.2 14.2L20 21L7.8 14.2L20 7.4Z" fill="white" />
      <path d="M8.6 20.1L20 26.4L31.4 20.1" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" opacity="0.72" />
      <path d="M8.6 25.8L20 32.1L31.4 25.8" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" opacity="0.42" />
      <circle cx="20" cy="14.2" r="2.1" fill="#0F62FE" />
    </svg>
  );
}
