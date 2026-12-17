/** Colours and sizes from the Player+ mobile prototype (packages/ui/src/tokens.css). Dark only. */
export const c = {
  bg: '#131019', bgDeep: '#100d16', panel: '#211c2b', panelBorder: '#342c42', line: '#373141', ink: '#fbf9ff', muted: '#c1b9ce',
  accent: '#c4b5fd', accentInk: '#1c1030', good: '#85e7ac', danger: '#ff655d', warn: '#ffc387', info: '#7ccdfb', field: '#17131f', fieldBorder: '#433a51',
};
export const tone = {
  accent: { bg: '#2c253b', fg: '#e2d8ff' }, good: { bg: '#193329', fg: '#84f3b4' }, warn: { bg: '#3a2c1c', fg: c.warn },
  danger: { bg: '#3d1c22', fg: '#ffaba6' }, info: { bg: '#17303f', fg: c.info }, muted: { bg: '#26222d', fg: c.muted },
};
export type Tone = keyof typeof tone;
