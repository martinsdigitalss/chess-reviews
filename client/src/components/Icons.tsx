import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

const base: IconProps = {
  viewBox: '0 0 24 24',
  width: 18,
  height: 18,
  'aria-hidden': true,
  focusable: false,
};

export function GearIcon(props: IconProps) {
  return (
    <svg {...base} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" {...props}>
      <circle cx="12" cy="12" r="3.3" />
      <path d="M12 2.8v2.5M12 18.7v2.5M2.8 12h2.5M18.7 12h2.5M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8" />
    </svg>
  );
}

export function ReviewModeIcon(props: IconProps) {
  return (
    <svg {...base} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 4.8 4.8" />
    </svg>
  );
}

export function PlayModeIcon(props: IconProps) {
  return (
    <svg {...base} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="4.5" y="8" width="15" height="11" rx="3" />
      <path d="M12 4.5V8" />
      <circle cx="9.3" cy="13.2" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="14.7" cy="13.2" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function BotsModeIcon(props: IconProps) {
  return (
    <svg {...base} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="2.5" y="7.5" width="8" height="9" rx="2.2" />
      <rect x="13.5" y="7.5" width="8" height="9" rx="2.2" />
      <path d="M10.5 12h3" />
      <circle cx="6.2" cy="12" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="17.8" cy="12" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function BoardIcon(props: IconProps) {
  return (
    <svg {...base} width={40} height={40} fill="none" {...props}>
      <rect x="3" y="3" width="18" height="18" rx="3.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5 5h7v7H5zM12 12h7v7h-7z" fill="currentColor" opacity="0.9" />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...base} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <svg {...base} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  );
}

/** Green bishop brand mark used in the top bar and as the app icon. */
export function BishopIcon(props: IconProps) {
  return (
    <svg {...base} viewBox="0 0 24 24" fill="currentColor" {...props}>
      <circle cx="12" cy="3" r="1.5" />
      <path d="M12 4.7c-3.2 2.2-5.7 4.9-5.7 7.8 0 1.9 1.1 3.4 2.9 4.3h5.6c1.8-.9 2.9-2.4 2.9-4.3 0-2.9-2.5-5.6-5.7-7.8Z" />
      <path d="M14.1 8.1 10.6 11.7" fill="none" stroke="var(--bishop-slit, #1f1e1b)" strokeWidth="1.35" strokeLinecap="round" />
      <rect x="7.8" y="16.6" width="8.4" height="1.8" rx="0.9" />
      <path d="M9 18.4h6l.8 2.1H8.2L9 18.4Z" />
      <rect x="6.3" y="20.3" width="11.4" height="2" rx="0.9" />
    </svg>
  );
}

export function ChessKnightIcon(props: IconProps) {
  return (
    <svg {...base} width={22} height={22} viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M6.5 21h11v-1.4c0-.6-.5-1.1-1.1-1.1h-1.1l-1.2-2.2c2.3-1 4.1-3.4 4.1-6.3 0-1.7-.8-3.2-2-4.2L17.6 3 14 4.5 12.8 3 8.2 8.1c-.9 1-1.2 2.3-.8 3.5.4 1 1.3 1.8 2.4 2l.9.2-1.9 3.5H7.6c-.6 0-1.1.5-1.1 1.1V21Z" />
    </svg>
  );
}
