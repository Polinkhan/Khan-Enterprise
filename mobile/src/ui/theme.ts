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

// Inter for English: neutral, highly legible UI sans. Hind Siliguri for Bangla, which Inter lacks.
type Weight = 'regular' | 'medium' | 'semibold' | 'bold';
const FONTS: Record<'en' | 'bn', Record<Weight, string>> = {
  en: { regular: 'Inter_400Regular', medium: 'Inter_500Medium', semibold: 'Inter_600SemiBold', bold: 'Inter_700Bold' },
  bn: { regular: 'HindSiliguri_400Regular', medium: 'HindSiliguri_500Medium', semibold: 'HindSiliguri_600SemiBold', bold: 'HindSiliguri_700Bold' },
};

export function fontFor(lang: 'en' | 'bn', weight: Weight = 'regular'): string {
  return FONTS[lang][weight];
}

// Type scale. Bangla glyphs sit taller, so they get more line height.
const SCALE = {
  hero: { size: 36, weight: 'bold' },
  display: { size: 26, weight: 'bold' },
  title: { size: 20, weight: 'semibold' },
  heading: { size: 17, weight: 'semibold' },
  body: { size: 15, weight: 'regular' },
  bodyStrong: { size: 15, weight: 'semibold' },
  label: { size: 13, weight: 'medium' },
  caption: { size: 12.5, weight: 'regular' },
  micro: { size: 11, weight: 'medium' },
} as const satisfies Record<string, { size: number; weight: Weight }>;

export type TypeVariant = keyof typeof SCALE;

export function textStyle(v: TypeVariant, lang: 'en' | 'bn') {
  const { size, weight } = SCALE[v];
  const lh = lang === 'bn' ? 1.5 : v === 'hero' || v === 'display' ? 1.2 : 1.4;
  return {
    fontFamily: fontFor(lang, weight),
    fontSize: size,
    lineHeight: Math.round(size * lh),
    letterSpacing: lang === 'en' && (v === 'hero' || v === 'display') ? -0.5 : 0,
  };
}


export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

// Motion: short, ease-out, no overshoot. Durations in ms.
export const motion = { press: 90, fast: 150, base: 200, sheet: 240 } as const;
