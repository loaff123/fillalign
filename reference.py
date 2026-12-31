"""Exhaust the hardware grid and audit the two impossibility certificates.

Python 3.12 and Node 24. Run python3 -B reference.py in the source directory.
The Python search uses no graphs or relaxation. It scores every delay vector.
"""
from copy import deepcopy
from itertools import product
import json
from pathlib import Path
from random import Random
import subprocess


SEED = 551829
SAMPLES = 600
BATCH = """
import {solve} from './core.mjs'
import {readFileSync} from 'node:fs'
const cases = JSON.parse(readFileSync(0,'utf8'))
console.log(JSON.stringify(cases.map(x => solve(x))))
"""


def design(tick, channels, checks):
    return dict(
        tick=tick,
        channels=[dict(name=f'Ch {i}', min=l, max=h, now=v)
                  for i, (l, h, v) in enumerate(channels)],
        checks=[dict(name=f'Seat {i}', a=a, b=b, lo=l, hi=h, early=e, late=t)
                for i, (a, b, l, h, e, t) in enumerate(checks)],
    )


def fixtures():
    # Two equal primary optima at half a tick, only one nearest to current.
    yield design(10, [(0, 0, 0), (0, 4, 0)], [(0, 1, 0, 0, 25, 25)])
    # Two joint optima for the two objectives. Return the lower one.
    yield design(1, [(0, 1, 0), (0, 1, 1)], [(0, 1, 0, 0, 0, 0)])
    # Overlapping pairs are locally feasible, but their offsets sum to 3.
    yield design(125, [(0, 3, 1)] * 3,
                 [(i, (i + 1) % 3, 0, 0, 125, 125) for i in range(3)])
    # An interval is wider than the target. Channel 2 is disconnected.
    yield design(50, [(0, 2, 0), (0, 3, 2), (4, 7, 6)], [(1, 0, -81, 86, 0, 5)])
    # Force arithmetic well beyond signed 32-bit microseconds.
    yield design(10000, [(999999, 1000000, 1000000), (0, 1, 0)],
                 [(0, 1, -10000000, -10000000, 10000000, 10000000)])
    # Feasible on the boundary, no adjustment, no negative cycles required.
    yield design(37, [(1, 1, 1), (0, 0, 0)], [(0, 1, -3, 5, -40, -32)])
    # Every channel fixed, jointly unattainable.
    yield design(23, [(2, 2, 2), (3, 3, 3)], [(1, 0, 0, 0, -22, -22)])


def random_cases():
    rng = Random(SEED)
    for k in range(SAMPLES):
        count = rng.randint(2, 5)
        step = rng.choice([1, 2, 7, 10, 30, 50, 125, 999, 10000])
        channels, intended, checks = [], [], []
        for i in range(count):
            low = rng.randint(0, 4)
            high = low + rng.randint(0, 4)
            channels.append((low, high, rng.randint(low, high)))
            intended.append(rng.randint(low, high))
        for _ in range(rng.randint(1, count * 2 + 3)):
            a, b = rng.sample(range(count), 2)
            low = rng.randint(-5 * step, 5 * step)
            high = low + rng.randint(0, step)
            centre = (intended[b] - intended[a]) * step
            if k % 3:
                centre += rng.randint(-step * 3, step * 3)
            early = low + centre - rng.randint(0, step)
            late = high + centre + rng.randint(0, step)
            checks.append((a, b, low, high, early, late))
        yield design(step, channels, checks)


def check_rows(x, vector):
    times = [d * x['tick'] for d in vector]
    rows = []
    for c in x['checks']:
        lo, hi = [raw + times[c['b']] - times[c['a']] for raw in (c['lo'], c['hi'])]
        residuals = [abs(t - min(c['late'], max(c['early'], t))) for t in (lo, hi)]
        rows.append(dict(lo=lo, hi=hi, breach=max(residuals)))
    return rows


def exhaustive(x):
    grid = [range(c['min'], c['max'] + 1) for c in x['channels']]
    best, count = None, 0
    for vector in product(*grid):
        count += 1
        risk = 0
        for c in x['checks']:
            lag = (vector[c['b']] - vector[c['a']]) * x['tick']
            for edge in (c['lo'], c['hi']):
                arrival = edge + lag
                risk = max(risk, c['early'] - arrival, arrival - c['late'])
        move = max(abs(v - c['now']) for v, c in zip(vector, x['channels']))
        if best is None or risk < best[0]:
            ranges = [[v, v] for v in vector]
        elif risk == best[0]:
            for bounds, v in zip(ranges, vector):
                bounds[0], bounds[1] = min(bounds[0], v), max(bounds[1], v)
        if best is None or (risk, move) < best:
            best, chosen = (risk, move), vector
        elif (risk, move) == best:
            chosen = tuple(map(min, chosen, vector))
    current_rows = check_rows(x, [c['now'] for c in x['channels']])
    current = dict(breach=max(r['breach'] for r in current_rows), move=0, rows=current_rows)
    rows = check_rows(x, chosen)
    assert max(r['breach'] for r in rows) == best[0]
    solo = []
    for i, domain in enumerate(grid):
        feasible = []
        for v in domain:
            trial = list(chosen)
            trial[i] = v
            if abs(v - x['channels'][i]['now']) <= best[1] and max(
                    row['breach'] for row in check_rows(x, trial)) <= best[0]:
                feasible.append(v)
        assert feasible == list(range(min(feasible), max(feasible) + 1))
        solo.append([min(feasible), max(feasible)])
    linked = [any(i in (c['a'], c['b']) for c in x['checks']) for i in range(len(grid))]
    return dict(breach=best[0], move=best[1], delays=list(chosen), ranges=ranges, solo=solo, linked=linked,
                rows=rows, current=current), count


def audit_edge(x, edge, breach, move):
    """A valid edge accepts its integer limit and fails just one tick above."""
    u, v, w = edge['from'], edge['to'], edge['weight']
    kind, i = edge['kind'], edge['index']
    assert all(type(k) is int for k in [u, v, w, i])
    ground = len(x['channels'])
    if kind in ('early', 'late'):
        assert 0 <= i < len(x['checks'])
        c = x['checks'][i]
        if kind == 'early':
            assert (u, v) == (c['b'], c['a'])
            assert c['lo'] - w * x['tick'] >= c['early'] - breach
            assert c['lo'] - (w + 1) * x['tick'] < c['early'] - breach
        else:
            assert (u, v) == (c['a'], c['b'])
            assert c['hi'] + w * x['tick'] <= c['late'] + breach
            assert c['hi'] + (w + 1) * x['tick'] > c['late'] + breach
    else:
        assert 0 <= i < ground
        c = x['channels'][i]
        limits = {'max': (ground, i, c['max']), 'min': (i, ground, -c['min'])}
        if move is not None:
            limits['up'] = (ground, i, c['now'] + move)
            limits['down'] = (i, ground, move - c['now'])
        assert limits.get(kind) == (u, v, w)


def verify(x, result, expected):
    for field, target in expected.items():
        # JSON equality here distinguishes integer values from booleans.
        assert json.dumps(result[field], sort_keys=True) == json.dumps(target, sort_keys=True), (
            field, result[field], target
        )
    proof = result['proof']
    for field in ['breach', 'move']:
        edges = proof[field]
        if not expected[field]:
            assert edges is None
            continue
        assert isinstance(edges, list) and edges
        b = expected['breach'] - (field == 'breach')
        m = expected['move'] - 1 if field == 'move' else None
        for index, edge in enumerate(edges):
            audit_edge(x, edge, b, m)
            assert edges[index - 1]['to'] == edge['from']
        assert sum(edge['weight'] for edge in edges) < 0


def controls(inputs, results, targets):
    # Deliberately change one fact at a time. The second fixture's [1,1]
    # satisfies both objectives but violates the componentwise tie break.
    mutations = [
        (0, ['rows', 0, 'lo'], 21), (0, ['rows', 0, 'hi'], 19),
        (0, ['rows', 0, 'breach'], 4), (0, ['current', 'rows', 0, 'breach'], 0),
        (0, ['current', 'breach'], 5),
        (0, ['breach'], 4), (0, ['move'], 3), (0, ['delays'], [0, 3]),
        (0, ['ranges', 1], [2, 2]), (0, ['ranges', 1], [1, 3]),
        (1, ['delays'], [1, 1]), (1, ['breach'], False),
        (1, ['proof', 'breach'], []), (0, ['proof', 'move'], None),
        (0, ['proof', 'breach'], []),
        (0, ['proof', 'breach'], results[0]['proof']['move']),
        (0, ['proof', 'move'], results[0]['proof']['breach']),
    ]
    # Both edges are valid. Their sum is zero, so there is no contradiction.
    zero = [{'from': 0, 'to': 2, 'kind': 'min', 'index': 0, 'weight': 0},
            {'from': 2, 'to': 0, 'kind': 'max', 'index': 0, 'weight': 0}]
    mutations.append((0, ['proof', 'breach'], zero))
    for field in ['breach', 'move']:
        cycle = results[0]['proof'][field]
        mutations.append((0, ['proof', field], cycle[:-1]))
        for key, bad in [('index', -1), ('weight', cycle[0]['weight'] - 1),
                         ('from', cycle[0]['to']), ('kind', 'bad')]:
            mutations.append((0, ['proof', field, 0, key], bad))
    for case_id, path, bad in mutations:
        corrupt = deepcopy(results[case_id])
        parent = corrupt
        for key in path[:-1]:
            parent = parent[key]
        parent[path[-1]] = bad
        try:
            verify(inputs[case_id], corrupt, targets[case_id])
        except AssertionError:
            continue
        raise AssertionError(('corruption escaped', case_id, path, bad))
    return len(mutations)


def main():
    if not __debug__:
        raise RuntimeError('Python assertions must be enabled')
    inputs = [*fixtures(), *random_cases()]
    out = subprocess.run(['node', '--input-type=module', '-e', BATCH],
                         cwd=Path(__file__).resolve().parent, check=True,
                         text=True, input=json.dumps(inputs), stdout=subprocess.PIPE)
    results = json.loads(out.stdout)
    assert len(results) == len(inputs)
    targets, vectors, cycles = [], 0, 0
    for i, (x, result) in enumerate(zip(inputs, results)):
        expected, count = exhaustive(x)
        try:
            verify(x, result, expected)
        except Exception:
            print(json.dumps(dict(case=i, input=x, expected=expected, actual=result)))
            raise
        targets.append(expected)
        vectors += count
        cycles += int(expected['breach'] > 0) + int(expected['move'] > 0)
    rejected = controls(inputs, results, targets)
    print(json.dumps(dict(seed=SEED, cases=len(inputs), random=SAMPLES,
                          vectors=vectors, cycles=cycles, rejected=rejected)))


if __name__ == '__main__':
    main()
