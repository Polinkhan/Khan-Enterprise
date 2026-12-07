// Design tokens. The palette comes from the shop floor itself:
// glazed tile white, PVC-pipe cobalt, brass tap fittings, and the red cloth of the baki khata.

export const color = {
  glaze: '#F2F4F6',     // app background, cool ceramic tile
  surface: '#FFFFFF',
  ink: '#14212E',       // primary text, slate
  inkSoft: '#3A4856',
  muted: '#647384',
  faint: '#98A4B0',
  line: '#E1E6EB',
  lineStrong: '#CBD3DB',

  cobalt: '#0E4C92',    // primary actions, PVC pipe blue
  cobaltDeep: '#0A3A70',
  cobaltSoft: '#E6EEF8',

  brass: '#C08A2B',     // selection & highlights, brass fittings
  brassSoft: '#F7EEDC',

  khata: '#B3261E',     // money owed (baki)
  khataSoft: '#FBEAE8',
  ledger: '#13795B',    // money received / settled
  ledgerSoft: '#E4F3EC',
  amber: '#A35F00',     // low stock
  amberSoft: '#FFF1DB',

  scrim: 'rgba(20,33,46,0.45)',
} as const;

export const font = {
  light: 'HindSiliguri_300Light',
  regular: 'HindSiliguri_400Regular',
  medium: 'HindSiliguri_500Medium',
  semibold: 'HindSiliguri_600SemiBold',
  bold: 'HindSiliguri_700Bold',
} as const;

// Type scale (modular, ~1.25). Bangla glyphs sit tall, so line heights are generous.
export const type = {
  hero: { fontFamily: font.bold, fontSize: 40, lineHeight: 50 },
  display: { fontFamily: font.bold, fontSize: 28, lineHeight: 38 },
  title: { fontFamily: font.semibold, fontSize: 22, lineHeight: 32 },
  heading: { fontFamily: font.semibold, fontSize: 18, lineHeight: 26 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: font.semibold, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  micro: { fontFamily: font.medium, fontSize: 11, lineHeight: 15 },
} as const;

export type TypeVariant = keyof typeof type;

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const spring = { damping: 18, stiffness: 220, mass: 0.9 } as const;
export const springSoft = { damping: 20, stiffness: 160 } as const;
