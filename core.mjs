// All constraints use integer upper bounds on d[to] - d[from] in ticks.
const requireValue = (ok, key) => {
  if (!ok) throw new RangeError(key)
}
const integer = (v, min, max, key) =>
  requireValue(Number.isSafeInteger(v) && v >= min && v <= max, key)
function keys(o, list, key) {
  requireValue(
    o !== null &&
      typeof o === 'object' &&
      !Array.isArray(o) &&
      Object.keys(o).length === list.length &&
      list.every((k) => Object.hasOwn(o, k)),
    key,
  )
}
export function validate(x) {
  keys(x, ['tick', 'channels', 'checks'], 'tick, channels, checks')
  integer(x.tick, 1, 10000, 'tick')
  for (const [field, min, max, names] of [
    ['channels', 2, 64, ['name', 'min', 'max', 'now']],
    ['checks', 1, 1024, ['name', 'a', 'b', 'lo', 'hi', 'early', 'late']],
  ]) {
    requireValue(Array.isArray(x[field]), field)
    integer(x[field].length, min, max, field + ' #')
    const seen = new Set()
    for (const [i, r] of x[field].entries()) {
      const id = field + '[' + i + ']'
      keys(r, names, id)
      requireValue(
        typeof r.name === 'string' &&
          /^[\p{L}][\p{L}\p{N} -]{0,23}$/u.test(r.name) &&
          r.name.trim() === r.name &&
          !seen.has(r.name),
        id + '.name',
      )
      seen.add(r.name)
      if (field === 'channels') {
        integer(r.min, 0, 1000000, id + '.min')
        integer(r.max, r.min, 1000000, id + '.max')
        integer(r.now, r.min, r.max, id + '.now')
      } else {
        integer(r.a, 0, x.channels.length - 1, id + '.a')
        integer(r.b, 0, x.channels.length - 1, id + '.b')
        requireValue(r.a !== r.b, id + '.a=b')
        for (const [lo, hi] of [
          ['lo', 'hi'],
          ['early', 'late'],
        ]) {
          integer(r[lo], -1e7, 1e7, id + '.' + lo)
          integer(r[hi], r[lo], 1e7, id + '.' + hi)
        }
      }
    }
  }
}
function evaluate(x, d) {
  const rows = x.checks.map((r) => {
    const shift = x.tick * (d[r.b] - d[r.a])
    const lo = r.lo + shift,
      hi = r.hi + shift
    return { lo, hi, breach: Math.max(0, r.early - lo, hi - r.late) }
  })
  return {
    breach: Math.max(...rows.map((r) => r.breach)),
    move: Math.max(...d.map((v, i) => Math.abs(v - x.channels[i].now))),
    rows,
  }
}
export function audit(x, d) {
  validate(x)
  requireValue(Array.isArray(d) && d.length === x.channels.length, 'delays')
  x.channels.forEach((c, i) => integer(d[i], c.min, c.max, 'delays[' + i + ']'))
  return evaluate(x, d)
}
function graph(x, e, m) {
  const n = x.channels.length,
    edges = []
  function add(from, to, weight, kind, index) {
    edges.push({ from, to, weight: weight || 0, kind, index })
  }
  x.channels.forEach((c, i) => {
    add(i, n, -c.min, 'min', i)
    add(n, i, c.max, 'max', i)
    if (m !== undefined) {
      add(n, i, c.now + m, 'up', i)
      add(i, n, m - c.now, 'down', i)
    }
  })
  x.checks.forEach((c, i) => {
    add(c.b, c.a, Math.floor((c.lo - c.early + e) / x.tick), 'early', i)
    add(c.a, c.b, Math.floor((c.late - c.hi + e) / x.tick), 'late', i)
  })
  return { edges, n }
}
// Super-source with all initial distances zero. A relaxation in pass |V|
// leaves a predecessor chain entering a strictly negative cycle.
function cycle({ edges, n }) {
  const d = new Float64Array(n + 1),
    prev = Array(n + 1)
  let last
  for (let j = 0; j <= n; j++) {
    last = -1
    for (const edge of edges) {
      const next = d[edge.from] + edge.weight
      if (next < d[edge.to]) {
        last = edge.to
        d[last] = next
        prev[last] = edge
      }
    }
    if (last < 0) return null
  }
  for (let j = 0; j <= n; j++) last = prev[last].from
  const out = [],
    start = last
  do {
    out.push(prev[last])
    last = prev[last].from
  } while (last !== start)
  requireValue(out.reduce((s, e) => s + e.weight, 0) < 0, 'proof')
  return out.reverse()
}
// For feasible constraints, distance from ground gives the simultaneous
// upper envelope. Negated distances to ground give the lower envelope.
function bounds({ edges, n }, reverse) {
  const d = new Float64Array(n + 1).fill(Infinity)
  d[n] = 0
  for (let j = 0; j < n; j++) {
    let changed = false
    for (const edge of edges) {
      const a = reverse ? edge.to : edge.from,
        b = reverse ? edge.from : edge.to
      const next = d[a] + edge.weight
      if (next < d[b]) {
        d[b] = next
        changed = true
      }
    }
    if (!changed) break
  }
  return Array.from(d.slice(0, n), (v) => (reverse ? -v : v) || 0)
}
function firstPossible(high, make) {
  let low = -1
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2)
    if (cycle(make(mid))) low = mid
    else high = mid
  }
  return high
}
export function solve(x) {
  validate(x)
  const current = evaluate(
    x,
    x.channels.map((c) => c.now),
  )
  const breach = firstPossible(current.breach, (e) => graph(x, e))
  const primary = graph(x, breach)
  const lower = bounds(primary, true),
    upper = bounds(primary, false)
  const ranges = lower.map((v, i) => [v, upper[i]])
  const move = firstPossible(evaluate(x, lower).move, (m) => graph(x, breach, m))
  const finalGraph = graph(x, breach, move)
  const delays = bounds(finalGraph, true)
  // Hold every other channel fixed. Each incident inequality yields
  // a bound on the remaining setting. Keep both optimum costs.
  const fixed = [...delays, 0]
  const solo = x.channels.map((c) => [c.min, c.max])
  for (const { from, to, weight } of finalGraph.edges) {
    if (to < solo.length) solo[to][1] = Math.min(solo[to][1], fixed[from] + weight)
    if (from < solo.length) solo[from][0] = Math.max(solo[from][0], fixed[to] - weight)
  }
  const linked = x.channels.map(() => false)
  for (const c of x.checks) linked[c.a] = linked[c.b] = true
  const result = audit(x, delays)
  const proof = {
    breach: breach ? cycle(graph(x, breach - 1)) : null,
    move: move ? cycle(graph(x, breach, move - 1)) : null,
  }
  requireValue(
    result.breach === breach &&
      result.move === move &&
      (!breach || proof.breach) &&
      (!move || proof.move),
    'inconsistent result',
  )
  return { breach, move, delays, ranges, solo, linked, proof, rows: result.rows, current }
}
export function csv(x) {
  const r = solve(x)
  const lines = [
    [
      'location',
      'A',
      'B',
      'tick_us',
      'delay_A_ticks',
      'delay_B_ticks',
      'raw_low_us',
      'raw_high_us',
      'target_low_us',
      'target_high_us',
      'actual_low_us',
      'actual_high_us',
      'breach_us',
      'previous_breach_us',
    ],
  ]
  x.checks.forEach((c, i) =>
    lines.push([
      c.name,
      x.channels[c.a].name,
      x.channels[c.b].name,
      x.tick,
      r.delays[c.a],
      r.delays[c.b],
      c.lo,
      c.hi,
      c.early,
      c.late,
      r.rows[i].lo,
      r.rows[i].hi,
      r.rows[i].breach,
      r.current.rows[i].breach,
    ]),
  )
  return lines.map((a) => a.join(',')).join('\r\n') + '\r\n'
}
export function decode(bytes) {
  if (bytes.byteLength > 524288) throw Error('512 KiB')
  const x = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(bytes))
  validate(x)
  return x
}
export function settings(x) {
  const { delays, ranges, solo, linked } = solve(x)
  const rows = [
    [
      'output',
      'measured',
      'tick_us',
      'current_ticks',
      'plan_ticks',
      'plan_us',
      'solo_min_ticks',
      'solo_max_ticks',
      'joint_min_ticks',
      'joint_max_ticks',
    ],
  ]
  x.channels.forEach((c, i) =>
    rows.push([
      c.name,
      +linked[i],
      x.tick,
      c.now,
      delays[i],
      x.tick * delays[i],
      ...solo[i],
      ...ranges[i],
    ]),
  )
  return rows.map((row) => row.join(',')).join('\r\n') + '\r\n'
}
