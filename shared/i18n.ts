/**
 * Minimal bilingual layer (Spanish / English).
 *
 * Every user-facing string is written as an inline pair, `t('Cobrar', 'Collect')`,
 * so a translation can never drift away from its source text and there is no
 * key file to keep in sync. `{name}` placeholders are filled from `vars`.
 *
 * The app keeps one current language (set by the store from the user's choice or
 * the phone's locale). Code that also runs in the Worker must not rely on that
 * global, because one isolate serves many requests: it takes a `lang` argument
 * and uses `pick` instead.
 */
export type Lang = 'es' | 'en'

let current: Lang = 'es'

export function setLang(lang: Lang) {
  current = lang
}

export function getLang(): Lang {
  return current
}

function fill(s: string, vars?: Record<string, string | number>) {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s
}

/** Translate with the app's current language. */
export function t(es: string, en: string, vars?: Record<string, string | number>): string {
  return fill(current === 'en' ? en : es, vars)
}

/** Translate for an explicit language (Worker-safe). */
export function pick(lang: Lang | undefined, es: string, en: string, vars?: Record<string, string | number>): string {
  return fill(lang === 'en' ? en : es, vars)
}

export function parseLang(v: unknown): Lang | undefined {
  return v === 'en' || v === 'es' ? v : undefined
}

/** Spanish for Spanish-locale phones, English for everything else. */
export function langFromLocale(locale: string | undefined): Lang {
  return locale && /^es\b/i.test(locale) ? 'es' : 'en'
}
