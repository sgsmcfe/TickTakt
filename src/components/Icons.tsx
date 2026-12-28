import type { ReactNode } from 'react';

export type IconName =
  | 'video' | 'overview' | 'variations' | 'gantt' | 'pert' | 'yamazumi'
  | 'sop' | 'smed' | 'spaghetti' | 'vsm' | 'capacity' | 'pdca'
  | 'settings' | 'exports'
  | 'folder' | 'trash' | 'sun' | 'moon' | 'ruler' | 'flask'
  | 'present' | 'stopwatch' | 'search' | 'camera' | 'printer'
  | 'bolt' | 'alert' | 'link' | 'download' | 'eyeOff' | 'shield'
  | 'wrench' | 'box' | 'scale' | 'route' | 'scissors' | 'image'
  | 'ergo' | 'check' | 'table' | 'edit' | 'map' | 'pause' | 'filter';

const PATHS: Record<IconName, ReactNode> = {
  video: <><rect x="1.5" y="3.2" width="9.5" height="9.6" rx="1.4" /><path d="M11 6.3 14.5 4.2v7.6L11 9.7" /></>,
  overview: <><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="5" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /><rect x="9" y="9" width="5" height="5" rx="1" /></>,
  variations: <><path d="M2 13h12" /><path d="M3 10.5 6.4 6l3 2.5 4.1-5" /></>,
  gantt: <><path d="M2 3v10h12" /><path d="M4.5 5.5h5M6.5 8.5h6M4.5 11.5h4" /></>,
  pert: <><circle cx="3.2" cy="8" r="1.7" /><circle cx="12.8" cy="4.2" r="1.7" /><circle cx="12.8" cy="11.8" r="1.7" /><path d="M4.8 7.3 11.2 4.8M4.8 8.7l6.4 2.5" /></>,
  yamazumi: <><path d="M1.5 5.5h13" strokeDasharray="2 2" /><rect x="2.5" y="7.2" width="2.8" height="6.3" /><rect x="6.6" y="3.5" width="2.8" height="10" /><rect x="10.7" y="8.5" width="2.8" height="5" /></>,
  sop: <><rect x="3" y="2" width="10" height="12" rx="1.2" /><path d="M5.5 5.5h5M5.5 8.3h5M5.5 11.1h3" /></>,
  smed: <path d="M9 1.6 3.5 9H8l-1 5.4L12.5 7H8l1-5.4Z" />,
  spaghetti: <><circle cx="3.5" cy="4" r="1.4" /><circle cx="12.5" cy="12" r="1.4" /><path d="M4.9 4h4.6a2 2 0 0 1 0 4h-3a2 2 0 0 0 0 4h4.6" /></>,
  vsm: <><rect x="1.5" y="3.8" width="4" height="5" rx=".8" /><rect x="10.5" y="3.8" width="4" height="5" rx=".8" /><path d="M5.5 6.3h5M8.5 4.3l2 2-2 2M2 12.5h4V11h4v1.5h4" /></>,
  capacity: <><circle cx="8" cy="9" r="5" /><path d="M8 9V6.2M6 2h4M11.8 4.6l1-1" /></>,
  pdca: <><circle cx="8" cy="8" r="5.5" /><path d="m5.6 8.2 1.7 1.7 3.2-3.5" /></>,
  settings: <><circle cx="8" cy="8" r="2.3" /><path d="M8 2v1.6M8 12.4V14M2 8h1.6M12.4 8H14M3.8 3.8l1.1 1.1M11.1 11.1l1.1 1.1M12.2 3.8l-1.1 1.1M4.9 11.1l-1.1 1.1" /></>,
  exports: <><path d="M8 10.5V2.5M5.2 5.2 8 2.5l2.8 2.7" /><path d="M2.5 9.8v2.7a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V9.8" /></>,
  folder: <path d="M2 4.2a1 1 0 0 1 1-1h3.2l1.3 1.5H13a1 1 0 0 1 1 1v6.6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4.2Z" />,
  trash: <><path d="M2.8 4.3h10.4M6 4.3V3a.8.8 0 0 1 .8-.8h2.4a.8.8 0 0 1 .8.8v1.3" /><path d="M4.2 4.3 4.8 13a1 1 0 0 0 1 .9h4.4a1 1 0 0 0 1-.9l.6-8.7" /></>,
  sun: <><circle cx="8" cy="8" r="2.8" /><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1" /></>,
  moon: <path d="M12.6 9.8A5.2 5.2 0 0 1 6.2 3.4a5.4 5.4 0 1 0 6.4 6.4Z" />,
  ruler: <><path d="M2 10.5 10.5 2 14 5.5 5.5 14 2 10.5Z" /><path d="m5.5 7 1.3 1.3M8 4.5 9.3 5.8" /></>,
  flask: <><path d="M6 2.2h4M6.8 2.2v3.6L3.4 12a1.2 1.2 0 0 0 1 1.8h7.2a1.2 1.2 0 0 0 1-1.8L9.2 5.8V2.2" /><path d="M5 10h6" /></>,
  present: <><rect x="2" y="2.8" width="12" height="8.2" rx="1" /><path d="M8 11v2.8M5.2 13.8h5.6" /></>,
  stopwatch: <><circle cx="8" cy="9" r="5" /><path d="M8 9V6.2M6.2 2h3.6M11.8 4.7l1-1" /></>,
  search: <><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3.3 3.3" /></>,
  camera: <><path d="M2 5.3a1 1 0 0 1 1-1h2l1-1.5h4l1 1.5h2a1 1 0 0 1 1 1v6.8a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5.3Z" /><circle cx="8" cy="8.7" r="2.2" /></>,
  printer: <><path d="M4.5 5V2.3h7V5M4.5 10.8H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v3.8a1 1 0 0 1-1 1h-1.5" /><rect x="4.5" y="8.6" width="7" height="5" rx=".5" /></>,
  bolt: <path d="M9 1.6 3.5 9H8l-1 5.4L12.5 7H8l1-5.4Z" />,
  alert: <><path d="M8 2.2 14 13H2L8 2.2Z" /><path d="M8 6.5v3M8 11.4h.01" /></>,
  link: <><path d="M6.7 9.3a2.8 2.8 0 0 0 4 0l2-2a2.8 2.8 0 0 0-4-4l-1.1 1.1" /><path d="M9.3 6.7a2.8 2.8 0 0 0-4 0l-2 2a2.8 2.8 0 0 0 4 4l1.1-1.1" /></>,
  download: <><path d="M8 2.5v7.8M5.2 7.6 8 10.4l2.8-2.8" /><path d="M2.5 12.8h11" /></>,
  eyeOff: <><path d="M2.2 2.2 13.8 13.8" /><path d="M6.4 4.2A6.6 6.6 0 0 1 8 4c3.4 0 5.8 4 5.8 4a9.8 9.8 0 0 1-1.8 2.2M9.6 11.8A6.5 6.5 0 0 1 8 12C4.6 12 2.2 8 2.2 8a9.8 9.8 0 0 1 2.2-2.6" /></>,
  shield: <><path d="M8 2 3 4v4.2c0 3 2.1 5 5 5.8 2.9-.8 5-2.8 5-5.8V4L8 2Z" /><path d="M8 5.8v4.4M5.8 8h4.4" /></>,
  wrench: <path d="M10.8 2.6a3.2 3.2 0 0 0-3.9 4.3L2.8 11a1.3 1.3 0 1 0 1.8 1.8l4.1-4.1a3.2 3.2 0 0 0 4.3-3.9l-1.8 1.8-1.6-.4-.4-1.6 1.6-2Z" />,
  box: <><path d="M2.5 5 8 2.2 13.5 5v6L8 13.8 2.5 11V5Z" /><path d="M2.5 5 8 7.8 13.5 5M8 7.8v6" /></>,
  scale: <><path d="M8 2.5v11M4.5 13.5h7M3 5.5h10" /><path d="M3.5 5.5 2 9.2h3L3.5 5.5ZM12.5 5.5 11 9.2h3l-1.5-3.7Z" /></>,
  route: <><circle cx="3.5" cy="12.5" r="1.5" /><circle cx="12.5" cy="3.5" r="1.5" /><path d="M5 12.5h4a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H7a2 2 0 0 1-2-2V3.5h6" /></>,
  scissors: <><circle cx="4.5" cy="4.5" r="1.8" /><circle cx="4.5" cy="11.5" r="1.8" /><path d="M6 5.6 13.5 11.5M6 10.4 13.5 4.5" /></>,
  image: <><rect x="2" y="3" width="12" height="10" rx="1.2" /><circle cx="5.5" cy="6.2" r="1" /><path d="m2.5 11.5 3.3-3.2 2.4 2.2 2.1-2 3.2 3" /></>,
  ergo: <><circle cx="8" cy="3.2" r="1.4" /><path d="M4.2 6.8 8 6l3.8.8M8 6v4l-2.3 3.8M8 10l2.3 3.8" /></>,
  check: <path d="m3.2 8.4 3.1 3.1 6.5-6.8" />,
  table: <><rect x="2" y="2.8" width="12" height="10.4" rx="1.2" /><path d="M2 6.2h12M6.2 6.2v7M10.2 6.2v7" /></>,
  edit: <path d="m10.8 2.7 2.5 2.5-7.4 7.4-3.1.6.6-3.1 7.4-7.4Z" />,
  map: <path d="M2 3.8 6 2.5l4 1.3 4-1.3v9.7L10 13.5l-4-1.3-4 1.3V3.8ZM6 2.5v9.7M10 3.8v9.7" />,
  pause: <><rect x="3.8" y="3" width="2.8" height="10" rx=".7" /><rect x="9.4" y="3" width="2.8" height="10" rx=".7" /></>,
  filter: <path d="M2.2 3.2h11.6l-4.4 5.1v3.8l-2.8 1.4V8.3L2.2 3.2Z" />,
};

export function Icon({ name, size = 15, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <span className={`ico ${className}`.trim()} aria-hidden="true">
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {PATHS[name]}
      </svg>
    </span>
  );
}

/** TickTakt monochrome geometric metronome mark: pyramid, stepped horizontal Yamazumi bars, Takt ticks & pendulum. */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        {/* Subtle oscillation arc & lateral Takt ticks */}
        <path d="M 19.8 6.4 A 11.5 11.5 0 0 1 27.6 13.8" strokeWidth="1.15" strokeDasharray="1.6 2.1" />
        <line x1="2.2" y1="22.8" x2="5.8" y2="22.8" strokeWidth="1.2" strokeDasharray="1.5 1.5" />
        <line x1="26.2" y1="22.8" x2="29.8" y2="22.8" strokeWidth="1.2" strokeDasharray="1.5 1.5" />
        {/* Pyramid body, crown cap, pivot divider, feet & ground */}
        <polygon points="16,3.2 6.6,26.6 25.4,26.6" strokeWidth="1.5" />
        <line x1="14" y1="8.2" x2="18" y2="8.2" strokeWidth="1.25" />
        <line x1="8.2" y1="22.8" x2="23.8" y2="22.8" strokeWidth="1.35" />
        <path d="M 8.6 26.6 L 9.2 28.8 L 11.8 28.8 L 12.4 26.6" strokeWidth="1.3" />
        <path d="M 19.6 26.6 L 20.2 28.8 L 22.8 28.8 L 23.4 26.6" strokeWidth="1.3" />
        <line x1="5.6" y1="28.8" x2="26.4" y2="28.8" strokeWidth="1.3" />
        {/* Stepped horizontal Yamazumi bars (left of pendulum) */}
        <line x1="16" y1="8.4" x2="16" y2="20.4" strokeWidth="1.1" />
        <line x1="13.5" y1="12.6" x2="18.2" y2="12.6" strokeWidth="1.7" />
        <line x1="12.2" y1="15.6" x2="19.0" y2="15.6" strokeWidth="1.7" />
        <line x1="10.9" y1="18.6" x2="17.8" y2="18.6" strokeWidth="1.7" />
        <line x1="9.8" y1="20.8" x2="14.5" y2="20.8" strokeWidth="1.5" />
        <line x1="20.4" y1="18.6" x2="21.4" y2="18.6" strokeWidth="1.7" />
        <line x1="19.6" y1="20.8" x2="22.2" y2="20.8" strokeWidth="1.5" />
        {/* Pendulum rod, sliding weight & pivot */}
        <line x1="16" y1="22.8" x2="24.6" y2="8.2" strokeWidth="1.8" />
        <path d="M 21.3 10.6 L 24.7 12.6 L 23.2 15.1 L 19.8 13.1 Z" fill="var(--sidebar, #ffffff)" strokeWidth="1.35" />
        <circle cx="16" cy="22.8" r="1.9" fill="var(--sidebar, #ffffff)" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

/** Clean TickTakt wordmark without subtitle: Tick (400) + Takt (700). */
export function BrandWordmark({ className = 'brand-name' }: { className?: string }) {
  return (
    <span className={className}>
      <span className="brand-tick">Tick</span>
      <span className="brand-takt">Takt</span>
    </span>
  );
}

