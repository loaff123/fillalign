import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { solve, audit, decode, csv, settings } from './core.mjs'
import demo, { balcony } from './demo.mjs'

test('Theatre handover from JSON to settings and checks', () => {
  const x = decode(readFileSync('examples/hall.json'))
  assert.deepEqual(x, demo)
  const r = solve(x)
  assert.equal(r.current.breach, 800)
  assert.equal(r.breach, 300)
  assert.equal(r.move, 5)
  assert.deepEqual(r.delays, [0, 175, 301, 96])
  assert.deepEqual(
    r.rows.map((v) => v.breach),
    [300, 300, 200, 0, 0, 0],
  )
  assert.deepEqual(audit(x, r.delays), { breach: r.breach, move: r.move, rows: r.rows })
  for (const c of Object.values(r.proof)) {
    assert.ok(c.reduce((s, e) => s + e.weight, 0) < 0)
    c.forEach((e, i) => assert.equal(e.to, c[(i + 1) % c.length].from))
  }
})
test('Shure 100 foot example uses distance equation before display rounding', () => {
  const x = decode(readFileSync('examples/balcony.json'))
  assert.deepEqual(x, balcony)
  assert.equal(-x.checks[0].lo, Math.round((1e6 * 100) / 1130))
  assert.deepEqual(solve(x).delays, [0, 885])
  assert.equal(solve(x).breach, 4)
})
test('Single channel edits can violate a joint range', () => {
  const r = solve(demo)
  assert.deepEqual(r.ranges[1], [175, 176])
  assert.deepEqual(r.solo[1], [175, 175])
  assert.equal(audit(demo, [0, 176, 301, 96]).breach, 400)
  assert.equal(audit(demo, [0, 176, 302, 96]).breach, 300)
  assert.equal(audit(demo, [0, 175, 301, 93]).move, 8)
})
test('Audit rejects illegal settings, including holes', () => {
  for (const d of [null, [], [1, 175, 301, 96], [0, 175.1, 301, 96], [0, 175, , 96]])
    assert.throws(() => audit(demo, d))
})
test('Unused channel is marked and appears in output sheet', () => {
  const x = structuredClone(demo)
  x.channels.push({ name: 'Loft', min: 0, max: 500, now: 100 })
  assert.equal(solve(x).linked.at(-1), false)
  assert.match(settings(x), /Loft,0,100,100,95,/)
  x.channels[4].min = x.channels[4].max = 100
  assert.equal(solve(x).delays.at(-1), 100)
})
test('Reverse every observation, preserving signed target', () => {
  const x = structuredClone(demo)
  for (const c of x.checks)
    Object.assign(c, { a: c.b, b: c.a, lo: -c.hi, hi: -c.lo, early: -c.late, late: -c.early })
  assert.deepEqual(solve(x).delays, solve(demo).delays)
})
test('Integer overflow beyond 32 bits and maximum grid', () => {
  const x = structuredClone(balcony)
  x.tick = 10000
  Object.assign(x.channels[1], { min: 1e6, max: 1e6, now: 1e6 })
  Object.assign(x.checks[0], { lo: 1e7, hi: 1e7, early: -1e7, late: -1e7 })
  assert.equal(solve(x).breach, 10020000000)
})
test('Half a tick tie favours current, forcing a separate grid certificate', () => {
  const x = structuredClone(balcony)
  x.checks[0].hi = x.checks[0].lo = -88550
  const r = solve(x)
  assert.equal(r.breach, 50)
  assert.deepEqual(r.ranges[1], [885, 886])
  assert.deepEqual(r.delays, [0, 886])
})
test('Locally consistent but globally impossible triangle', () => {
  const x = structuredClone(demo)
  x.checks = x.checks
    .slice(0, 3)
    .map((v, i) => ({ ...v, a: i, b: (i + 1) % 3, early: 100, late: 100, lo: 0, hi: 0 }))
  x.channels[0].max = 100
  for (const c of x.checks) assert.equal(solve({ ...x, checks: [c] }).breach, 0)
  assert.equal(solve(x).breach, 100)
})
test('Two export tables are rectangular with translated names', () => {
  const x = structuredClone(demo)
  x.channels[1].name = '二楼'
  for (const fn of [csv, settings]) {
    const rows = fn(x).trim().split('\r\n')
    assert.ok(rows[1].includes('二楼') || rows[2].includes('二楼'))
    assert.equal(new Set(rows.map((s) => s.split(',').length)).size, 1)
  }
})
test('CLI rejects invalid UTF8, unknown flags, malformed and oversized stdin', () => {
  for (const [input, ...flags] of [
    [Buffer.from([255])],
    ['{'],
    [' '.repeat(524289)],
    [JSON.stringify(demo), '--hidden'],
  ]) {
    const q = spawnSync(process.execPath, ['cli.mjs', '-', ...flags], { input })
    assert.equal(q.status, 1)
    assert.equal(q.stdout.length, 0)
  }
})
const invalid = {
  negative: (x) => (x.tick = -1),
  zero: (x) => (x.tick = 0),
  large: (x) => (x.tick = 10001),
  frac: (x) => (x.tick = 0.5),
  extra: (x) => (x.now = 0),
  empty: (x) => (x.checks = []),
  missing: (x) => delete x.checks[0].b,
  duplicate: (x) => (x.channels[1].name = 'Main'),
  formula: (x) => (x.channels[0].name = '=SUM(A1)'),
  markup: (x) => (x.checks[0].name = '<img>'),
  wide: (x) => (x.checks[0].name = 'A'.repeat(25)),
  same: (x) => (x.checks[0].a = 1),
  index: (x) => (x.checks[0].b = 4),
  bounds: (x) => (x.channels[0].now = 1),
  order: (x) => (x.checks[0].lo = 0),
  target: (x) => (x.checks[0].late = -1),
  nan: (x) => (x.channels[1].min = NaN),
  units: (x) => (x.checks[0].hi = '10'),
  oversize: (x) => (x.checks = Array(1025).fill(x.checks[0])),
}
for (const [k, mutate] of Object.entries(invalid))
  test('Invalid input · ' + k, () => {
    const x = structuredClone(demo)
    mutate(x)
    assert.throws(() => solve(x), RangeError)
  })
