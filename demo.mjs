// Synthetic sound check. Input is B minus A before adding the proposed delays.
export default {
  tick: 100,
  channels: [
    { name: 'Main', min: 0, max: 0, now: 0 },
    { name: 'Under balcony', min: 0, max: 500, now: 170 },
    { name: 'Rear', min: 0, max: 500, now: 300 },
    { name: 'Side fill', min: 0, max: 250, now: 101 },
  ],
  checks: [
    { name: 'Row G', a: 0, b: 1, lo: -17800, hi: -17400, early: 0, late: 1000 },
    { name: 'Back aisle', a: 1, b: 2, lo: -12900, hi: -12500, early: 0, late: 1000 },
    { name: 'Rear centre', a: 0, b: 2, lo: -29400, hi: -28900, early: 0, late: 1000 },
    { name: 'Side aisle', a: 0, b: 3, lo: -9600, hi: -9400, early: 0, late: 1000 },
    { name: 'Row H', a: 3, b: 1, lo: -7700, hi: -7350, early: 0, late: 1000 },
    { name: 'Rear right', a: 3, b: 2, lo: -19800, hi: -19500, early: 0, late: 1000 },
  ],
}
export const balcony = {
  tick: 100,
  channels: [
    { name: 'Main', min: 0, max: 0, now: 0 },
    { name: 'Remote', min: 0, max: 1500, now: 900 },
  ],
  checks: [{ name: 'Balcony', a: 0, b: 1, lo: -88496, hi: -88496, early: 0, late: 0 }],
}
