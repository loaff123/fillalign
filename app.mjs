import demo, { balcony } from './demo.mjs'
import { solve, csv, decode, settings } from './core.mjs'
const $ = (id) => document.getElementById(id)
let x = demo,
  r = solve(x),
  zh = false,
  selected = 0,
  draft = null
const t = (en, cn) => (zh ? cn : en)
const ms = (v) => String(v / 1000)
const fmt = (v) => ms(v) + ' ms'
const span = (a, b) => ms(a) + ' … ' + ms(b)
const text = (id, v) => ($(id).textContent = v)
const pairs = (c) => x.channels[c.a].name + ' → ' + x.channels[c.b].name
function node(tag, s, cls) {
  const n = document.createElement(tag)
  if (s !== undefined) n.textContent = s
  if (cls) n.className = cls
  return n
}
function render() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  const labels = {
    lang: t('简体中文', 'English'),
    local: t('Local calculation · No uploads', '本机计算 · 不上传'),
    kicker: t('LIVE SOUND   /   DELAY PLANNER', '现场扩声   /   延时规划'),
    title: t('Align speaker arrivals', '音箱到达时间对齐'),
    open: t('Open JSON', '导入 JSON'),
    save: t('Save inputs', '保存输入'),
    download: t('Positions CSV ↓', '位置 CSV ↓'),
    settings: t('Settings CSV ↓', '设置 CSV ↓'),
    hall: t('Six positions', '六点剧场'),
    balcony: t('100 ft example', '100 英尺示例'),
    edit: t('Edit inputs', '编辑输入'),
    origin:
      x === demo
        ? t('Simulated theatre · 4 outputs', '模拟剧场 · 4 路输出')
        : x === balcony
          ? t('Shure distance example · Rounded to 1 µs', 'Shure 距离算例 · 取整到 1 µs')
          : t('Custom inputs', '自定义输入'),
    outTitle: t('Delay settings', '延时设置'),
    step: t('One tick = ', '每步 ') + fmt(x.tick),
    advice: t(
      'Solo holds other outputs fixed and preserves both optima. Joint may require retuning others and a larger change. Recheck after each edit.',
      '单路范围固定其余输出并保持两项目标最优。联调范围只保留最小超限量，可能需改动其他路或增大调节量。每次改动后请复核。',
    ),
    test: t('Use proposed settings as starting point', '以建议设置为新起点'),
    arrTitle: t('Arrival windows', '到达时差范围'),
    units: t('B minus A · ms', 'B 减 A · 毫秒'),
    proofTitle: t('What limits this plan?', '方案受哪些条件限制？'),
    proofHelp: t(
      'These chains show why a tighter limit is impossible. Each line bounds the difference between two settings. The differences cancel around the loop.',
      '以下约束链说明为何无法再收紧限制。每行限制两个设置的差值，沿闭环相加时所有差值相互抵消。',
    ),
    methodTitle: t('Before adjusting a system', '调音前注意'),
    method: t(
      'Enter arrival differences with added delays removed. Negative means B is earlier. The plan minimises the worst excursion beyond your targets over all supplied intervals, then the largest change on any output, then chooses the lowest simultaneous settings. All channels share a tick.',
      '输入已扣除附加延时的到达时差，负数表示 B 先到。先最小化所有区间的最大超限量，再最小化单路最大调节量，最后选同时可行的最低设置。所有通道共用同一步长。',
    ),
    limits: t(
      'A nonzero excess means the targets cannot all be met. Check the readings and the chosen windows. Verify on site. This model does not predict phase, reflections, level or perceived quality. The theatre is synthetic. The 100 ft case uses 1130 ft/s and a zero target.',
      '只要超限量大于零，就无法同时满足全部目标。请核对读数与目标并在现场复测。模型不预测相位、反射、声级或听感。剧场数据为模拟，100 英尺算例采用每秒 1130 英尺和零时差目标。',
    ),
    editTitle: t('Edit the sound check', '编辑测量数据'),
    cancel: t('Cancel', '取消'),
    apply: t('Calculate plan', '计算方案'),
    stepLabel: t('Tick size (µs, 1–10000)', '步长（微秒，1–10000）'),
    chTitle: t('Outputs · 2–64', '输出 · 2–64 路'),
    checkTitle: t('Positions · 1–1024', '听音位置 · 1–1024 个'),
    newCh: t('+ Add output', '+ 增加输出'),
    newCheck: t('+ Add position', '+ 增加位置'),
    explain: t(
      'Limits and current settings are whole ticks from 0 to 1,000,000. Set both limits equal to lock a channel. Use unique names of 1–24 letters, digits, spaces or hyphens starting with a letter.',
      '范围和当前设置为 0 到 1,000,000 的整数步数。上下限相同即锁定。名称须唯一，1–24 个字符，字母或汉字开头，可含数字、空格和连字符。',
    ),
    sign: t(
      'Enter integer microseconds (±10,000,000). Raw = measured B − A − tick × (current B ticks − current A ticks). Target is the allowed B − A after adjustment.',
      '用整数微秒填写（±10,000,000）。原始值 = 实测 B − A − 步长 ×（B 当前步数 − A 当前步数）。目标为调整后允许的 B − A。',
    ),
  }
  Object.entries(labels).forEach(([id, v]) => text(id, v))
  for (const [id, data] of [
    ['hall', demo],
    ['balcony', balcony],
  ])
    $(id).setAttribute('aria-pressed', x === data)
  const metrics = [
    [t('Worst excess · best plan', '方案最大超限量'), fmt(r.breach)],
    [t('Current worst excess', '当前最大超限量'), fmt(r.current.breach)],
    [t('Largest adjustment', '最大调节量'), fmt(r.move * x.tick)],
    [
      t('Within target · planned', '方案达标位置'),
      r.rows.filter((v) => !v.breach).length + ' / ' + x.checks.length,
    ],
  ]
  $('metrics').replaceChildren(
    ...metrics.map(([k, v], i) => {
      const n = node('div')
      n.append(node('span', k), node('strong', v, !i && r.breach ? 'warn' : ''))
      return n
    }),
  )
  $('outputs').replaceChildren(
    ...x.channels.map((c, i) => {
      const n = node('div', undefined, 'flex')
      n.append(
        node('b', c.name),
        node('strong', fmt(r.delays[i] * x.tick)),
        node(
          'small',
          t('Current ', '现值 ') +
            fmt(c.now * x.tick) +
            '  ·  ' +
            r.delays[i] +
            t(' ticks', ' 步') +
            '  ·  ' +
            (c.min === c.max
              ? t('Locked', '已锁定')
              : t('Solo ', '单路 ') +
                r.solo[i].join('–') +
                t(' · Joint ', ' · 联调 ') +
                r.ranges[i].join('–') +
                t(' ticks', ' 步')),
        ),
      )
      if (!r.linked[i])
        n.append(
          node(
            'small',
            t('Unmeasured. Lock at current before use.', '未测量，请在使用前锁定在当前值。'),
            'bad',
          ),
        )
      return n
    }),
  )
  $('legend').replaceChildren(
    ...[
      ['band', t('Target', '目标')],
      ['old', t('Current', '当前')],
      ['new', t('In range', '达标')],
      ['out', t('Outside', '超限')],
    ].map(([cls, s]) => {
      const n = node('span')
      n.append(node('i', undefined, cls), s)
      return n
    }),
  )
  draw()
  proof()
}
function draw() {
  const plot = $('plot')
  const low = Math.min(
    0,
    ...x.checks.map((c) => c.early),
    ...r.rows.map((v) => v.lo),
    ...r.current.rows.map((v) => v.lo),
  )
  const high = Math.max(
    0,
    ...x.checks.map((c) => c.late),
    ...r.rows.map((v) => v.hi),
    ...r.current.rows.map((v) => v.hi),
  )
  const pad = Math.max(1, Math.ceil((high - low) / 16)),
    start = low - pad,
    width = high - low + pad * 2
  const axis = node('div', undefined, 'axis'),
    scale = node('div')
  scale.append(node('span', ms(start)), node('span', ms(start + width)))
  axis.append(node('span', t('Position', '位置')), scale, node('span', t('Excess', '超限量')))
  const lines = x.checks.map((c, i) => {
    const line = node('button', undefined, 'line'),
      label = node('span'),
      track = node('span', undefined, 'track')
    const now = r.current.rows[i],
      after = r.rows[i]
    track.setAttribute('aria-hidden', 'true')
    function bar(cls, a, b) {
      const n = node('i', undefined, cls)
      n.style.left = 'min(calc(100% - 3px),' + ((a - start) * 100) / width + '%)'
      n.style.width = ((b - a) * 100) / width + '%'
      track.append(n)
    }
    bar('band', c.early, c.late)
    bar('zero', 0, 0)
    bar('old', now.lo, now.hi)
    bar(after.breach ? 'out' : 'new', after.lo, after.hi)
    label.append(node('b', c.name), node('small', pairs(c)))
    const val = node('span', ms(after.breach), after.breach ? 'bad' : '')
    val.append(node('small', t('was ', '原 ') + ms(now.breach)))
    line.append(label, track, val)
    line.onclick = () => {
      selected = i
      show()
    }
    return line
  })
  function show() {
    lines.forEach((l, i) => l.setAttribute('aria-pressed', selected === i))
    const c = x.checks[selected],
      v = r.rows[selected],
      old = r.current.rows[selected]
    $('detail').replaceChildren(
      node('b', c.name + '  ·  ' + pairs(c)),
      node(
        'p',
        t('Target ', '目标 ') +
          span(c.early, c.late) +
          ' ms  ·  ' +
          t('Raw ', '原始 ') +
          span(c.lo, c.hi) +
          ' ms',
      ),
      node(
        'p',
        t('Current ', '当前 ') +
          span(old.lo, old.hi) +
          ' ms  →  ' +
          t('Plan ', '方案 ') +
          span(v.lo, v.hi) +
          ' ms',
      ),
    )
  }
  plot.replaceChildren(axis, ...lines)
  show()
}
function proof() {
  const name = (i) => x.channels[i]?.name ?? t('Zero', '零点')
  const kinds = {
    min: t('minimum', '下限'),
    max: t('maximum', '上限'),
    up: t('increase', '增加'),
    down: t('decrease', '减少'),
    early: t('lower target', '目标下限'),
    late: t('upper target', '目标上限'),
  }
  $('proof').replaceChildren(
    ...['breach', 'move'].map((key) => {
      const n = node('details'),
        cycle = r.proof[key],
        v = r[key]
      const title =
        key === 'breach'
          ? t('Worst excess', '最大超限量')
          : t('Largest change at best excess', '最优超限量下的最大变动')
      if (!cycle) return node('p', title + t(' is already zero.', '已为零。'))
      n.append(
        node(
          'summary',
          title +
            ' ≤ ' +
            (v - 1) +
            (key === 'breach' ? ' µs' : t(' ticks', ' 步')) +
            t(' is impossible', ' 不可行'),
        ),
      )
      const list = node('ol')
      for (const e of cycle) {
        const where = ['early', 'late'].includes(e.kind) ? x.checks[e.index].name : name(e.index)
        list.append(
          node(
            'li',
            where +
              ' · ' +
              kinds[e.kind] +
              '   /   ' +
              name(e.to) +
              ' − ' +
              name(e.from) +
              ' ≤ ' +
              e.weight +
              t(' ticks', ' 步'),
          ),
        )
      }
      n.append(
        list,
        node(
          'b',
          t('Sum', '求和') +
            '   0 ≤ ' +
            cycle.reduce((s, e) => s + e.weight, 0) +
            t(' ticks · contradiction', ' 步 · 矛盾'),
        ),
      )
      return n
    }),
  )
}
let first = 0
const batch = 16
function drawEditor() {
  const count = draft.checks.length
  first = Math.min(first, Math.floor((count - 1) / batch) * batch)
  $('pageLabel').hidden = count <= batch
  text('pickPage', t('Positions (index)', '位置（序号）'))
  $('page').replaceChildren(
    ...Array.from(
      { length: Math.ceil(count / batch) },
      (_, i) => new Option(i * batch + '–' + (Math.min(count, i * batch + batch) - 1), i * batch),
    ),
  )
  $('page').value = first
  $('page').onchange = () => {
    first = +$('page').value
    drawEditor()
    $('checks').scrollTop = 0
  }

  const labels = {
    name: t('Name', '名称'),
    min: t('Min', '下限'),
    max: t('Max', '上限'),
    now: t('Current', '当前'),
    a: 'A',
    b: 'B',
    lo: t('Raw min', '原始下限'),
    hi: t('Raw max', '原始上限'),
    early: t('Target min', '目标下限'),
    late: t('Target max', '目标上限'),
  }
  $('tick').value = draft.tick
  $('tick').oninput = () => (draft.tick = $('tick').value)
  function group(k) {
    const outputs = k === 'channels'
    $(k).replaceChildren(
      ...draft[k]
        .slice(outputs ? 0 : first, outputs ? undefined : first + batch)
        .map((row, offset) => {
          const i = outputs ? offset : first + offset
          const div = node('div', undefined, 'record')
          for (const field of outputs
            ? ['name', 'min', 'max', 'now']
            : ['name', 'a', 'b', 'lo', 'hi', 'early', 'late']) {
            const pair = field === 'a' || field === 'b'
            const label = node('label', (field === 'name' ? i + ' · ' : '') + labels[field]),
              input = node(pair ? 'select' : 'input')
            input.setAttribute('aria-label', k + '[' + i + '] ' + labels[field])
            if (pair) {
              for (const [j, c] of draft.channels.entries())
                input.add(new Option(j + ' · ' + c.name, j))
            } else if (field !== 'name') input.type = 'number'
            else input.maxLength = 48
            input.value = row[field]
            input.oninput = () => {
              row[field] = input.value
              if (outputs && field === 'name')
                for (const sel of $('checks').querySelectorAll('select'))
                  sel.options[i].text = i + ' · ' + input.value
            }
            label.append(input)
            div.append(label)
          }
          const del = node('button', t('Remove', '移除'))
          del.setAttribute('aria-label', del.textContent + ' ' + k + '[' + i + ']')
          del.onclick = () => {
            if (outputs && draft.checks.some((c) => +c.a === i || +c.b === i))
              return text(
                'editError',
                t('Reassign this output’s positions first.', '请先修改使用此输出的位置。'),
              )
            if (outputs)
              for (const c of draft.checks) for (const f of ['a', 'b']) if (+c[f] > i) c[f]--
            draft[k].splice(i, 1)
            text('editError', '')
            drawEditor()
            $(outputs ? 'newCh' : 'newCheck').focus()
          }
          del.disabled = draft[k].length <= (outputs ? 2 : 1)
          div.append(del)
          return div
        }),
    )
  }
  group('channels')
  group('checks')
  $('newCh').disabled = draft.channels.length >= 64
  $('newCheck').disabled = draft.checks.length >= 1024
}
function setMode(editing) {
  $('editor').hidden = !editing
  $('report').hidden = editing
  for (const id of ['edit', 'open', 'save', 'download', 'settings', 'hall', 'balcony'])
    $(id).disabled = editing
  text('alert', '')
  text('editError', '')
}
function loadCase(data) {
  const plan = solve(data)
  x = data
  r = plan
  selected = 0
  draft = null
  setMode(false)
  render()
  $('plot').scrollTop = 0
  $('outputs').scrollTop = 0
}
function begin(data) {
  first = 0
  draft = structuredClone(data)
  setMode(true)
  drawEditor()
  $('tick').focus()
}
$('edit').onclick = () => begin(x)
$('test').onclick = () =>
  begin({ ...x, channels: x.channels.map((c, i) => ({ ...c, now: r.delays[i] })) })
$('cancel').onclick = () => {
  draft = null
  setMode(false)
  $('edit').focus()
}
$('newCh').onclick = () => {
  draft.channels.push({ name: '', min: 0, max: 1000, now: 0 })
  drawEditor()
  $('channels').lastElementChild.querySelector('input').focus()
}
$('newCheck').onclick = () => {
  first = Math.floor(draft.checks.length / batch) * batch
  draft.checks.push({ name: '', a: 0, b: 1, lo: 0, hi: 0, early: 0, late: 0 })
  drawEditor()
  $('checks').lastElementChild.querySelector('input').focus()
}
$('apply').onclick = () => {
  const data = structuredClone(draft)
  for (const row of [...data.channels, ...data.checks])
    for (const k of Object.keys(row)) {
      if (k !== 'name') row[k] = row[k] === '' ? NaN : Number(row[k])
    }
  data.tick = +data.tick
  try {
    loadCase(data)
    $('edit').focus()
  } catch (e) {
    const match = /^checks\[(\d+)\]/.exec(e.message)
    if (match) {
      first = Math.floor(+match[1] / batch) * batch
      drawEditor()
      $('checks').children[+match[1] - first]?.scrollIntoView({ block: 'nearest' })
    }
    text('editError', t('Check input · ', '请检查输入 · ') + e.message)
  }
}
$('lang').onclick = () => {
  zh = !zh
  render()
  if (draft) drawEditor()
}
$('hall').onclick = () => loadCase(demo)
$('balcony').onclick = () => loadCase(balcony)
$('open').onclick = () => $('file').click()
$('file').onchange = async () => {
  const file = $('file').files[0]
  $('file').value = ''
  if (!file) return
  setMode(false)
  for (const id of ['edit', 'open', 'hall', 'balcony', 'test']) $(id).disabled = true
  try {
    if (file.size > 524288) throw Error('512 KiB')
    loadCase(decode(await file.arrayBuffer()))
  } catch (e) {
    setMode(false)
    text(
      'alert',
      t('JSON import failed. Previous plan retained. ', 'JSON 导入失败，保留原方案。') +
        (e instanceof RangeError ? e.message : 'UTF-8 · 512 KiB'),
    )
  } finally {
    $('test').disabled = false
  }
}
function download(suffix, content, type) {
  const link = node('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = 'fillalign.' + suffix
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
$('save').onclick = () => download('json', JSON.stringify(x, null, 2) + '\n', 'application/json')
$('settings').onclick = () => download('settings.csv', settings(x), 'text/csv')
$('download').onclick = () => download('csv', csv(x), 'text/csv')
render()
