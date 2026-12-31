// Conditional design comparisons on synthetic inputs. No venue measurements.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { performance } from 'node:perf_hooks'
import { solve } from './core.mjs'

const seed = 551803
const families = ['on-grid', 'wide', 'scatter', 'opposed', 'limited', 'in-service']
const count = 70 * families.length
const budget = { msPerJob: 3000, peakKiB: 384 * 1024 }
const sweeps = 32
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// Independent per-ID Park-Miller streams. Extra cases 420–422 are stress jobs.
function design(id) {
  assert(Number.isInteger(id) && id >= 0 && id < count + 3)
  let s = seed + id * 262147
  function int(lo, hi) {
    s = (s * 48271) % 2147483647
    return lo + Math.floor(((s - 1) * (hi - lo + 1)) / 2147483646)
  }
  const stress = id >= count
  const family = families[stress ? 2 + id - count : id % families.length]
  const tick = stress ? [1, 100, 10000][id - count] : [10, 20, 50, 100, 250, 500][int(0, 5)]
  const n = stress ? 64 : int(3, 18)
  const size = stress ? 1024 : int(3, 9) * (n - 1)
  const channels = [{ name: 'Main', min: 0, max: 0, now: 0 }]
  const planted = [0]
  for (let i = 1; i < n; i++) {
    const d = Math.round(int(4000, 90000) / tick)
    planted.push(d)
    const min = int(0, Math.floor(d / 4))
    const max =
      family === 'limited' && i % 3 === 1
        ? Math.max(min, d - Math.ceil(int(500, 6000) / tick))
        : stress
          ? 1000000
          : d + int(1, 1000)
    const now =
      family === 'in-service' ? d : clamp(d + Math.round(int(-9000, 9000) / tick), min, max)
    channels.push({ name: 'Fill ' + i, min, max, now })
  }
  const checks = []
  function add(a, b) {
    // Construct a desired latency and a possibly inconsistent observed interval.
    const cross = a !== 0 && b !== 0
    const offset = int(0, 4) * 1000
    let width = int(200, 900)
    let uncertainty = int(0, 400)
    let residual = int(-1800, 1800)
    if (family === 'on-grid') width = uncertainty = residual = 0
    if (family === 'wide' || family === 'in-service') {
      width = int(1200, 2500)
      residual = int(-600, 600)
    }
    if (family === 'opposed') residual = cross ? int(2100, 3800) : int(-250, 250)
    const obs = offset - tick * (planted[b] - planted[a]) + residual
    let lo = obs - uncertainty,
      hi = obs + uncertainty
    let early = offset - width,
      late = offset + width
    if (int(0, 1)) {
      ;[a, b] = [b, a]
      ;[lo, hi] = [-hi, -lo]
      ;[early, late] = [-late, -early]
    }
    checks.push({ name: 'Seat ' + (checks.length + 1), a, b, lo, hi, early, late })
  }
  // Each fill has a main reference and belongs to a coupled ring.
  for (let i = 1; i < n; i++) {
    add(0, i)
    add(i, i === n - 1 ? 1 : i + 1)
  }
  while (checks.length < size) {
    const a = int(0, 3) === 0 ? 0 : int(1, n - 1)
    let b = int(1, n - 1)
    if (b === a) b = b === n - 1 ? 1 : b + 1
    add(a, b)
  }
  return { family, x: { tick, channels, checks } }
}

// Direct endpoint evaluation without the solver or its audit function.
function score({ channels, checks, tick }, d) {
  assert.equal(d.length, channels.length)
  let breach = 0,
    move = 0
  for (const [i, c] of channels.entries()) {
    assert(Number.isInteger(d[i]) && d[i] >= c.min && d[i] <= c.max)
    move = Math.max(move, Math.abs(c.now - d[i]))
  }
  for (const r of checks) {
    const shift = tick * (d[r.b] - d[r.a])
    breach = Math.max(breach, r.early - (r.lo + shift), r.hi + shift - r.late)
  }
  return { breach, move }
}
function better(a, b) {
  return a.breach < b.breach || (a.breach === b.breach && a.move < b.move)
}
const current = (x) => x.channels.map((c) => c.now)

// At fixed neighbours the lower bounds combine by max and upper by min.
// On the tick grid the nearest allowed midpoint minimises local worst breach.
function intervals(x, star) {
  const rows = x.channels.map(() => [])
  for (const r of x.checks) {
    if (star && r.a && r.b) continue
    rows[r.b].push([r.a, r.early - r.lo, r.late - r.hi])
    rows[r.a].push([r.b, r.hi - r.late, r.lo - r.early])
  }
  return rows
}
function local(x, rows, d, i) {
  const c = x.channels[i]
  let lower = -Infinity,
    upper = Infinity
  for (const [j, l, u] of rows[i]) {
    lower = Math.max(lower, x.tick * d[j] + l)
    upper = Math.min(upper, x.tick * d[j] + u)
  }
  const mid = clamp(Math.round((lower + upper) / (2 * x.tick)), c.min, c.max)
  return {
    breach: Math.max(0, lower - mid * x.tick, mid * x.tick - upper),
    nearest(breach) {
      const lo = Math.max(c.min, Math.ceil((lower - breach) / x.tick))
      const hi = Math.min(c.max, Math.floor((upper + breach) / x.tick))
      assert(lo <= hi)
      return clamp(c.now, lo, hi)
    },
  }
}

// Optimal direct fit to the locked main using every main-to-fill observation.
// The second pass spends remaining slack to keep changes small.
function reference(x) {
  const d = current(x),
    rows = intervals(x, true)
  const fits = d.slice(1).map((_, i) => local(x, rows, d, i + 1))
  const breach = Math.max(...fits.map((f) => f.breach))
  return [0, ...fits.map((f) => f.nearest(breach))]
}

// Alternate sweep direction. Keep the best complete sweep across both starts.
function iterative(x) {
  const rows = intervals(x, false)
  let best
  for (const d of [current(x), reference(x)]) {
    function keep() {
      const v = score(x, d)
      if (!best || better(v, best)) best = { ...v, d: [...d] }
    }
    keep()
    for (let k = 0; k < sweeps; k++) {
      let changed = false
      for (let p = 1; p < d.length; p++) {
        const i = k % 2 ? d.length - p : p
        const fit = local(x, rows, d, i)
        const value = fit.nearest(fit.breach)
        if (value !== d[i]) changed = true
        d[i] = value
      }
      if (!changed) break
      keep()
    }
  }
  return best.d
}

const methods = { current, reference, iterative, exact: solve }
const baselines = ['current', 'reference', 'iterative']
function runCase(id) {
  const { x, family } = design(id)
  for (const rows of [x.channels, x.checks]) {
    rows.forEach(Object.freeze)
    Object.freeze(rows)
  }
  Object.freeze(x)
  const row = { id, family, n: x.channels.length, m: x.checks.length, tick: x.tick, ms: {} }
  const names = Object.keys(methods)
  for (let k = 0; k < names.length; k++) {
    const name = names[(k + id) % names.length]
    const start = performance.now()
    const v = methods[name](x)
    row.ms[name] = +(performance.now() - start).toFixed(6)
    const result = score(x, name === 'exact' ? v.delays : v)
    if (name === 'exact') {
      assert.equal(result.breach, v.breach, 'breach at ' + id)
      assert.equal(result.move, v.move, 'move at ' + id)
    }
    row[name] = result
  }
  for (const key of baselines) assert(!better(row[key], row.exact), key + ' beat solver at ' + id)
  if (family === 'in-service') assert.deepEqual(row.exact, { breach: 0, move: 0 })
  if (family === 'on-grid') assert.deepEqual(row.reference, row.exact)
  return row
}
function stats(a) {
  a.sort((x, y) => x - y)
  const n = a.length
  return {
    median: (a[(n - 1) >> 1] + a[n >> 1]) / 2,
    p95: a[Math.ceil(0.95 * n) - 1],
    max: a[n - 1],
  }
}
function compare(rows, key) {
  const gaps = rows.map((r) => r[key].breach - r.exact.breach)
  const gains = stats([...gaps])
  const worstId = gaps.indexOf(gains.max)
  const lowerBreach = gaps.filter((v) => v > 0).length
  const lessMoveAtEqualBreach = rows.filter(
    (r, i) => gaps[i] === 0 && r[key].move > r.exact.move,
  ).length
  const ties = rows.length - lowerBreach - lessMoveAtEqualBreach
  return { lowerBreach, lessMoveAtEqualBreach, ties, gains, worstId }
}
function run() {
  for (let i = 0; i < families.length; i++) runCase(i)
  const rows = Array.from({ length: count }, (_, i) => runCase(i))
  const stress = [count, count + 1, count + 2].map(runCase)
  const comparisons = Object.fromEntries(baselines.map((key) => [key, compare(rows, key)]))
  const examples = Object.fromEntries(
    baselines.map((key) => {
      const id = comparisons[key].worstId
      return [key, { id, input: design(id).x }]
    }),
  )
  const timings = Object.fromEntries(
    Object.keys(methods).map((key) => [key, stats(rows.map((r) => r.ms[key]))]),
  )
  const peakKiB = process.resourceUsage().maxRSS
  const slowest = Math.max(...rows.concat(stress).flatMap((r) => Object.values(r.ms)))
  const passed = peakKiB < budget.peakKiB && slowest < budget.msPerJob
  const summary = { cases: count, comparisons, timings, budget, peakKiB, slowest, passed }
  const metadata = {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu: cpus()[0].model,
    synthetic: true,
    seed,
    families,
    sweeps,
    units: { breach: 'us', move: 'ticks', ms: 'wall milliseconds' },
  }
  console.log(JSON.stringify({ metadata, summary, rows, stress, examples }))
  if (!passed) process.exitCode = 1
}
if (process.argv.length === 2) run()
else {
  assert(process.argv.length === 4 && process.argv[2] === '--case' && /^\d+$/.test(process.argv[3]))
  console.log(JSON.stringify(design(+process.argv[3]).x, null, 2))
}
