# FillAlign technical report

A rear fill can be compared with the main, a balcony fill and a side fill at different seats. Independent adjustments against the main ignore two of those relationships. The purpose here is to test whether one grid setting per output can satisfy all the measured intervals, identify the smallest unavoidable violation and explain it in the units of the processor.

## Evidence and scope

[Shure’s under-balcony example](https://content-files.shure.com/Pubs/asp-selection-and-operation-of-audio-signal-processors/us_pro_audiosignalprocessor_ea.pdf#page=17) gives a distance of 100 ft and a reference speed of 1,130 ft/s. Its diagram uses a coarse 90 ms approximation. Applying the equation before rounding gives 88,496 µs to the nearest µs. The second preset treats this as a single path difference with no extra offset. [Yamaha’s monitoring guide, §6-5](https://jp.yamaha.com/files/download/other_assets/5/331225/M2TB_r352E.pdf#page=69) discusses why electrical delays and measurements matter even with known distances.

The six-position demo and benchmark are synthetic. The targets illustrate engineering choices. They supply no evidence of listener preference or acceptable physical limits. The tool assumes adding an output delay translates every applicable arrival interval by that amount. It assumes the stated endpoints are possible, without assigning them probabilities. If a range is loose the answer may be conservative. A missing position or a wrong sign can invalidate it.

## Solver

Both the browser and Node interface call core.mjs. Let q be the integer tick size in µs, d the vector of nonnegative tick settings and E the maximum excess in µs. For each position the corrected range is [lo, hi] shifted by q(dB − dA). Its endpoints must lie within [early − E, late + E]. Equivalently,

```text
dA − dB ≤ floor((lo − early + E) / q)
dB − dA ≤ floor((late − hi + E) / q)
```

Each upper bound on a difference is a directed edge from the subtracted variable to the other variable. A reference node at index n supplies channel limits, with zero as its assigned value. Negative numerators need mathematical floor. Rounding towards zero could certify an impossible grid setting.

A negative cycle makes the sum of the left sides zero and the sum of the right sides negative. If none exists, shortest-path distances from the reference are finite integer settings satisfying every edge by the triangle inequality. Every channel has both reference edges. Those distances are simultaneous upper bounds. Negating the distances back to the reference yields the simultaneously attainable lower bounds by the same argument.

1. Binary search the first feasible integer E, bounded above by the current settings' audited excess. Bellman–Ford starts with all distances zero and checks for a further relaxation in pass n + 1.
2. At this E compute both envelopes for the joint ranges. Add reference edges for |dᵢ − nowᵢ| ≤ M. Binary search the minimum M using the first lower envelope as an initial feasible vector.
3. Return the second lower envelope. This tie-break minimises all settings simultaneously among solutions satisfying E and M. It can change a channel with no measurements. Such channels are flagged and should be locked. For each solo range substitute the final vector into every incident inequality and intersect the resulting single-variable bounds.
4. Re-evaluate every endpoint. When the optimum is positive, return a predecessor cycle for E − 1 or, at optimal E, M − 1. Each proof edge records its source constraint and tick weight. Zero is the absolute lower bound and needs no cycle.

For V vertices, A edges and initial upper bounds U and D, time is O(VA (1 + log(U + 1) + log(D + 1))) and space O(V + A). At most 65 vertices and 2,304 edges are needed. Individual offsets fit within 10,020,000,000 µs. Even bounding each relaxation by that magnitude, 65 × 2,304 updates stay within the exact integer range of JavaScript numbers. The solver uses no bitwise truncation for time values.

## A checkable failure

In the hall, attempting E = 299 µs gives three requirements in ticks.

```text
Rear − Under balcony ≥ 127
Under balcony − Main ≥ 176
Rear − Main ≤ 301
```

The first two imply at least 303 ticks. At 300 µs, [0, 175, 301, 96] works. The balcony must reach 175 ticks from 170, so the smallest maximum change is five. The side fill sits at 96 because the final lower envelope breaks ties. This objective does not minimise total changes or maximise the number of passing positions.

## Measured checks

| Acceptance gate | Result |
|---|---|
| Node regression, invalid input, CLI and public distance case | 30 passed |
| ≥500 random exhaustive comparisons, zero discrepancies | 600 random plus 7 fixed, 60,855 vectors |
| Validate proof edges and reject ≥12 corruptions | 874 cycles, 28 damaged results rejected |
| ≥300 matched layouts plus full-size stress below 3 s/job and 384 MiB process peak | 420 layouts, 3 stress cases, slowest 8.84 ms, peak 54,160 KiB |
| Keyboard, bilingual editor, reload, malformed input, both CSV files, resource and accessibility checks | Four viewport widths, twelve staged axe scans, zero detected violations |

[Python reference](reference.py) scores every product of small hardware domains, seed 551829. It derives optimum costs, the lowest tied vector, marginal ranges and fixed-neighbour ranges by enumeration. It independently checks both endpoints, the first infeasible tick for each proof edge, continuity and the negative sum. Controls alter indices, edge directions, labels, weights, cycle lengths and results. Review found a joint range could be misread as a safe individual edit. The 175 → 176 tick example now has a dedicated regression. The settings export records the range distinction and flags disconnected channels.

### Matched comparison

[Recorded run](evidence/benchmark.json) on Linux x64, AMD EPYC 9V74, Node 24.22.3. The solver uses one CPU thread. A Park–Miller generator starts from 551803 + 262147 × ID. Six families of 70 cover grid-exact, wide windows, scattered residuals, opposing requirements, restricted hardware and already compliant systems. Each has 3–18 channels, a locked main, direct observations and coupled fills. Jobs receive identical frozen inputs, rotating evaluation order after six warmups. The timing includes generating settings and, for the full solver, bounds and proofs. It excludes common independent rescoring.

| Method | Median ms | Full solver lowers excess | Equal excess, smaller maximum change | Both costs tied |
|---|---:|---:|---:|---:|
| Keep current | 0.00033 | 349 | 0 | 71 |
| Fit all direct main comparisons | 0.00349 | 278 | 0 | 142 |
| Two-start coordinate adjustment | 0.03715 | 39 | 187 | 194 |
| Full solver | 0.21582 | — | — | — |

The direct baseline optimises the main-to-fill constraints, then moves each channel as little as that fit permits. The iterative baseline starts from both this fit and the current vector. It minimises each channel's local worst miss with neighbours fixed, alternating direction for up to 32 sweeps per start, retaining the best complete sweep. No baseline beat the joint solution on either ordered objective. Its extra computation often buys no lower excess. In case 182 the iterative method stopped at 1,779 µs and 17 ticks against 1,499 µs and 16 ticks. Generate that input with `node benchmark.mjs --case 182`. The three additional 64-channel, 1,024-check runs took 8.84, 7.36 and 4.85 ms in the solver. Timings and the fraction improved depend on hardware and case mix.

## Reproduce

Use runtime.lock. Starting in the extracted source directory or a clean checkout, run

```sh
node cli.mjs demo | cmp - evidence/hall.json
node --test test.mjs
python3 -B reference.py | cmp - evidence/reference.json
node benchmark.mjs > ../rerun.json
python3 -B release.py ../bundles
```

The benchmark exits unsuccessfully if budgets fail. Compare rows excluding ms and compare the summary comparisons, excluding hardware measurements. Source and site ZIPs have a fixed timestamp, a file manifest and SHA-256 sidecars. The web build contains seven files including the MIT licence and .nojekyll.

For browser checks with Chromium on PATH run

```sh
python3 -m venv ../qa-env
../qa-env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts --no-fund --no-audit
../qa-env/bin/python -B browser.py ../shots --axe qa/node_modules/axe-core/axe.min.js
```

The test stages /fillalign/ and compares response bytes, captured downloads and CLI results. It exercises English and Chinese at 1366, 768, 390 and 320 pixels, including a 1,024-position edit on desktop and phone widths. Automated WCAG 2.0 and 2.1 A/AA scans cover the default, Chinese and edit states. Physical devices, screen readers, processors and actual venues were not tested. See [browser evidence](evidence/browser.txt).

MIT covers the implementation and original interface. System fonts and inline graphics need no external assets. Playwright (Apache-2.0) and axe-core (MPL-2.0) are test dependencies only. The requirements, CPython 3.12 Linux wheel hashes and npm lockfile are included. No dependency trees, browser binaries or private measurements are distributed.
