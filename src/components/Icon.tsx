const P: Record<string, string> = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  swap: 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01',
  target: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 16.5a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM12 12h.01',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  piggy: 'M5 11a7 6 0 0114 0v2a4 4 0 01-2 3.4V19h-3v-1.5H10V19H7v-2.6A4 4 0 015 13zM15 8.5h.01M3 9.5c0 1 .5 1.5 1 1.5',
  wallet: 'M3 7a2 2 0 012-2h13v4M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2zM16 14.5h.01',
  file: 'M14 3H6a1 1 0 00-1 1v16a1 1 0 001 1h12a1 1 0 001-1V8zM14 3v5h5M9 13h6M9 17h6',
  data: 'M12 3v12M7 10l5 5 5-5M4 20h16',
  chat: 'M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1-2 2-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V20h-3v-.1a1.7 1.7 0 00-1-1.5 1.7 1.7 0 00-1.8.3l-.1.1-2-2 .1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H4v-3h.1a1.7 1.7 0 001.5-1 1.7 1.7 0 00-.3-1.8l-.1-.1 2-2 .1.1a1.7 1.7 0 001.8.3h0a1.7 1.7 0 001-1.5V4h3v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1 2 2-.1.1a1.7 1.7 0 00-.3 1.8v0a1.7 1.7 0 001.5 1H20v3h-.1a1.7 1.7 0 00-1.5 1z',
  shield: 'M12 3l8 3v6c0 5-3.4 8.3-8 10-4.6-1.7-8-5-8-10V6zM9 12l2 2 4-4',
  logout: 'M9 4H5a1 1 0 00-1 1v14a1 1 0 001 1h4M16 8l4 4-4 4M20 12H9',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  eyeOff: 'M3 3l18 18M10.6 5.1A9.7 9.7 0 0112 5c6.4 0 10 7 10 7a17 17 0 01-3.3 4.2M6.5 6.6A16.6 16.6 0 002 12s3.6 7 10 7a9.8 9.8 0 004.2-.9M9.9 9.9a3 3 0 004.2 4.2',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  x: 'M6 6l12 12M18 6L6 18',
  menu: 'M4 6h16M4 12h16M4 18h16',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 118 0v3',
  print: 'M7 8V4h10v4M7 17H5a1 1 0 01-1-1v-6a1 1 0 011-1h14a1 1 0 011 1v6a1 1 0 01-1 1h-2M7 14h10v6H7z',
  send: 'M21 3L10 14M21 3l-7 18-4-7-7-4z',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5M12 8h.01',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  chevron: 'M6 9l6 6 6-6',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
};
export type IconName = keyof typeof P;
export function Icon({ name, label }: { name: IconName; label?: string }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      <path d={P[name]} />
    </svg>
  );
}
