import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getLang, langFromLocale, parseLang, pick, setLang, t } from './i18n'
import { evaluateToken } from './token-check'
import { checkDestination } from './address'

test('t() follows the current language and fills placeholders', () => {
  const prev = getLang()
  try {
    setLang('en')
    assert.equal(t('Cobrar {n}', 'Collect {n}', { n: '$5.00' }), 'Collect $5.00')
    setLang('es')
    assert.equal(t('Cobrar {n}', 'Collect {n}', { n: '$5.00' }), 'Cobrar $5.00')
  } finally {
    setLang(prev)
  }
})

test('pick() is independent of the global language (Worker-safe)', () => {
  setLang('es')
  assert.equal(pick('en', 'hola', 'hello'), 'hello')
  assert.equal(pick(undefined, 'hola', 'hello'), 'hola')
})

test('locale detection and parsing', () => {
  assert.equal(langFromLocale('es-VE'), 'es')
  assert.equal(langFromLocale('es'), 'es')
  assert.equal(langFromLocale('en-US'), 'en')
  assert.equal(langFromLocale('pt-BR'), 'en')
  assert.equal(langFromLocale(undefined), 'en')
  assert.equal(parseLang('en'), 'en')
  assert.equal(parseLang('fr'), undefined)
})

test('token scanner explains its verdict in the requested language', () => {
  const facts = { mint: 'X', name: 'X', symbol: 'X', priceUsd: 1, liquidityUsd: 41_489, volume24hUsd: 1, gtScore: 70, mintAuthority: 'no', freezeAuthority: 'no', holders: 10, top10Pct: 100 }
  const en = evaluateToken(facts, 10, 'en')
  const es = evaluateToken(facts, 10, 'es')
  assert.equal(en.verdict, es.verdict)
  assert.ok(en.reasons.includes('Moderate liquidity ($41,489): discount applied.'))
  assert.ok(es.reasons.includes('Liquidez moderada ($41,489): aplica descuento.'))
})

test('address-poisoning warning is translated', () => {
  const prev = getLang()
  try {
    setLang('en')
    const book = [{ name: 'Shenzhen Ovens', address: 'HnEMPNTivfocri9hKjdbhV3RLRTw9QBcTt3aV8kDhPdf' }]
    const w = checkDestination('HnEMxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxhPdf', 'Other', book)
    assert.match(w[0].message, /address-poisoning/)
  } finally {
    setLang(prev)
  }
})
