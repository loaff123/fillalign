import { openSync, readSync, closeSync } from 'node:fs'
import { csv, decode, solve, settings } from './core.mjs'
import demo from './demo.mjs'
function read(path) {
  const fd = path === '-' ? 0 : openSync(path, 'r')
  const buf = Buffer.alloc(524289)
  let offset = 0
  try {
    while (offset < buf.length) {
      const count = readSync(fd, buf, offset, buf.length - offset)
      if (!count) break
      offset += count
    }
    return decode(buf.subarray(0, offset))
  } finally {
    if (fd !== 0) closeSync(fd)
  }
}
try {
  const [path, flag, ...more] = process.argv.slice(2)
  if (!path || more.length || (flag !== undefined && !['--csv', '--settings'].includes(flag)))
    throw Error('node cli.mjs demo|input.json|- [--csv|--settings]')
  const x = path === 'demo' ? demo : read(path)
  process.stdout.write(
    flag === '--settings'
      ? settings(x)
      : flag
        ? csv(x)
        : JSON.stringify({ input: x, ...solve(x) }, null, 2) + '\n',
  )
} catch (e) {
  console.error(e instanceof SyntaxError ? 'Invalid JSON' : e.message)
  process.exitCode = 1
}
