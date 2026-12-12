import { StyleSheet } from 'react-native'

/*
  Kasa brand: "Dólar de noche"
  60%  Night green  #03160F / #0A3326  hero panels, tab bar, ink
  30%  Paper + pastels                light canvas, tiles (mint, butter, peach, sky, lilac)
  10%  Sun          #FF6D04           ONLY the primary action of a screen
  Mint #6EF2B8 is the glow on dark panels. Green/red only for results (ok/bad).
*/
export const colors = {
  night: '#03160F',
  teal: '#0A3326',
  deep: '#0F4A37',
  mint: '#6EF2B8',
  mintInk: '#1F7A55',
  sun: '#FF6D04',
  sunInk: '#1A0B00',
  sunSoft: '#FFE2CC',

  paper: '#F1F4EF',
  paper2: '#E4EAE3',
  card: '#FFFFFF',
  ink: '#06140F',
  ink2: '#5B6B64',
  ink3: '#95A39C',
  line: 'rgba(6,20,15,0.08)',
  onDark: '#EAF6F0',
  onDarkMuted: 'rgba(234,246,240,0.62)',
  glass: 'rgba(234,246,240,0.10)',
  glassLine: 'rgba(234,246,240,0.18)',

  mintSoft: '#D8F5E7',
  butter: '#FFF0C2',
  peach: '#FFE2CC',
  sky: '#DCEEF3',
  lilac: '#ECE4FF',

  ok: '#17613A',
  okSoft: '#DDF2E4',
  bad: '#A8261B',
  badSoft: '#FBE1DE',
  warn: '#7A5100',
  warnSoft: '#FFF0C2',

  // Legacy aliases used across screens
  bg: '#F1F4EF',
  muted: '#5B6B64',
  brand: '#0A3326',
  brandSoft: '#D8F5E7',
  accent: '#FF6D04',
  danger: '#A8261B',
  dangerSoft: '#FBE1DE',
  success: '#17613A',
  successSoft: '#DDF2E4',
  warnSoftLegacy: '#FFF0C2',
}

export const PASTELS = [colors.mintSoft, colors.butter, colors.peach, colors.sky, colors.lilac]

/** Manrope weights (Android ignores fontWeight with custom fonts, so pick the family). */
export const F = {
  r: 'Manrope_400Regular',
  m: 'Manrope_500Medium',
  sb: 'Manrope_600SemiBold',
  b: 'Manrope_700Bold',
  xb: 'Manrope_800ExtraBold',
}

export const R = { sm: 12, md: 16, lg: 24, xl: 28, pill: 999 }

export const appStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { padding: 16, gap: 14, paddingBottom: 48 },
  scrollTabbed: { paddingHorizontal: 16, gap: 14, paddingBottom: 130 },
  stack: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderRadius: R.lg,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  title: { fontSize: 30, fontFamily: F.b, color: colors.ink, letterSpacing: -1 },
  h2: { fontSize: 18, fontFamily: F.b, color: colors.ink, letterSpacing: -0.4 },
  text: { fontSize: 15, fontFamily: F.m, color: colors.ink, lineHeight: 21 },
  strong: { fontFamily: F.b },
  muted: { fontSize: 13, fontFamily: F.m, color: colors.ink2, lineHeight: 18 },
  big: { fontSize: 40, fontFamily: F.b, color: colors.ink, letterSpacing: -1.8 },
  eyebrow: { fontSize: 11, fontFamily: F.b, letterSpacing: 1.3, textTransform: 'uppercase', color: colors.ink2 },
  mono: { fontFamily: 'monospace', fontSize: 13, color: colors.ink2 },
  input: {
    borderWidth: 1.5,
    borderColor: 'transparent',
    borderRadius: R.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    fontFamily: F.sb,
    backgroundColor: colors.paper,
    color: colors.ink,
  },
  label: { fontSize: 12, fontFamily: F.b, color: colors.ink2, letterSpacing: 0.2 },
  textDanger: { color: colors.bad },
  textSuccess: { color: colors.ok, fontFamily: F.b },
})
