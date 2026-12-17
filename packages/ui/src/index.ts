/** Design tokens from the mobile prototype, for React Native and anywhere CSS variables are unavailable. */
export const color = {
  bg: '#131019',
  bgDeep: '#100d16',
  panel: '#211c2b',
  panelBorder: '#342c42',
  line: '#373141',
  ink: '#fbf9ff',
  muted: '#c1b9ce',
  accent: '#c4b5fd',
  accentInk: '#1c1030',
  good: '#85e7ac',
  danger: '#ff655d',
  warn: '#ffc387',
  info: '#7ccdfb',
  focus: '#6ecbfd',
} as const;

export const type = { family: 'Inter', text: 15, small: 13, micro: 11, h1: 32, h2: 22, h3: 17 } as const;
export const radius = { panel: 18, control: 30, media: 14 } as const;
export const size = { touchMin: 44, buttonHeight: 52 } as const;

/** Every state is shown as a label as well as a color (PRD accessibility rule). */
export const clipState = {
  checking: { label: 'Checking on device', tone: 'accent' },
  check_interrupted: { label: 'Check interrupted', tone: 'warn' },
  waiting_for_connection: { label: 'Waiting for connection', tone: 'warn' },
  uploading: { label: 'Uploading', tone: 'accent' },
  awaiting_review: { label: 'Awaiting human review', tone: 'accent' },
  held: { label: 'Held for review', tone: 'warn' },
  approved_aligning: { label: 'Approved · Aligning', tone: 'good' },
  approved: { label: 'Approved', tone: 'good' },
  rejected: { label: 'Rejected', tone: 'danger' },
  withdrawn: { label: 'Withdrawn', tone: 'muted' },
} as const satisfies Record<string, { label: string; tone: keyof typeof color }>;
