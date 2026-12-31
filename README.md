# FillAlign

[Open FillAlign](https://loaff123.github.io/fillalign/) · [简体中文](#简体中文)

One change to a balcony fill can improve the front rows and push the back aisle outside its timing window. FillAlign sets all outputs together on the processor’s delay grid. It works from ranges of measured arrival differences and shows the positions that still miss their targets.

## Try a sound check

```sh
node cli.mjs demo --settings
```

Node 24 runs the offline example without packages. For the interactive editor, serve the checkout with `python3 -m http.server 8080 --bind 127.0.0.1` and open [the local page](http://127.0.0.1:8080/). The page runs locally in your browser. It does not upload readings or connect to a processor.

The six-position theatre is a synthetic commissioning exercise. The goal is for B to arrive between 0 and 1 ms after A at each marked position. The main output is locked. The shared step is 100 µs.

| Output | Current | Proposed | Ticks |
|---|---:|---:|---:|
| Main | 0 ms | 0 ms | 0 |
| Under balcony | 17 ms | 17.5 ms | 175 |
| Rear | 30 ms | 30.1 ms | 301 |
| Side fill | 10.1 ms | 9.6 ms | 96 |

**The worst excess drops from 0.8 to 0.3 ms. Three of six checks still miss their targets.** Inspect Back aisle to see a previously compliant position lose margin. Open the first proof to see why 299 µs is impossible. The objective limits the largest miss, regardless of how many positions pass.

Try the 100 ft example for a single remote speaker. At 1,130 ft/s the path takes about 88.496 ms. With a 100 µs tick and zero target, 885 ticks leave 4 µs of error against the rounded input. This exercise uses the distance equation in [Shure’s signal processor guide](https://content-files.shure.com/Pubs/asp-selection-and-operation-of-audio-signal-processors/us_pro_audiosignalprocessor_ea.pdf#page=17).

## Enter your readings

1. Choose **Edit inputs**. Set the processor tick in microseconds. Enter channel limits and current values in whole ticks. To lock a channel, set both limits to its current value. Lock unmeasured channels before using a plan.
2. For each position, choose outputs A and B. Work in **B minus A**. A negative difference means B arrived first. If the readings include current adjustable delays, subtract `tick × (nowB − nowA)` from **both** observed endpoints. Keep fixed electrical and acoustic delays in the readings.
3. Enter the permitted lower and upper differences after adjustment. Use the targets in your own system design. All timing fields in the position editor are integer µs. Calculate and select a row for exact values in ms. Narrow bars have a minimum display width.
4. Export **Settings CSV** for every output or **Positions CSV** for the before/after audit. Save inputs as JSON to reload them. To audit a hand edit, change the current ticks while keeping the raw readings fixed and recalculate. Compare the current and proposed columns.

**Solo** shows changes you can make to just one output while retaining both optimal costs. **Joint** shows each output’s range for the best worst excess alone. It may require compensating changes elsewhere. For instance, changing the balcony from 175 to 176 while keeping the rear at 301 increases excess to 400 µs. Changing the rear to 302 as well restores 300 µs.

### Files and automation

```sh
node cli.mjs examples/hall.json --csv > positions.csv
node cli.mjs examples/hall.json --settings > settings.csv
node cli.mjs examples/balcony.json
node benchmark.mjs --case 182 | node cli.mjs -
```

The complete JSON report includes input, delays, both costs, range endpoints, per-position results, the current audit and contradiction cycles. Use the short [balcony file](examples/balcony.json) or [theatre file](examples/hall.json) as a template. The input contract is strict.

| Field | Meaning |
|---|---|
| tick | 1–10,000 µs per hardware step |
| channels | 2–64 outputs, each with name and integer min ≤ now ≤ max from 0 to 1,000,000 ticks |
| checks | 1–1,024 named observations. Use distinct zero-based channel indices a and b |
| lo, hi | Lower and upper raw B − A, integer µs within ±10,000,000 |
| early, late | Lower and upper allowed B − A, same units and bounds |

Use UTF-8 JSON up to 512 KiB. Names must be unique within each list, start with a letter, use 1–24 letters, numbers, spaces or hyphens and have no trailing spaces. Use one instance of each key. For programmatic access import `solve(input)` or `audit(input, ticks)` from core.mjs.

### Checks and limits

Run `node --test test.mjs` and `python3 -B reference.py`. See the [technical report](REPORT.md) for independent checks, baseline comparisons, a counterexample and packaging instructions. [MIT licence](LICENSE).

All channels share one grid. Results cover the supplied arrival windows only. A timing fit cannot establish phase coherence, coverage, intelligibility, perception or safe output levels. Confirm measurements, limits and settings on site.

## 简体中文

楼座下方的补声音箱调好后，后排通道可能反而超出目标。FillAlign 按处理器的固定步长，同时计算多路音箱的延时设置。先压低所有位置中最严重的超限量，再减少单路最大调节幅度，最后取同时可行的最低设置。

运行 `node cli.mjs demo --settings` 即可离线查看设置。交互版可在源码目录运行 `python3 -m http.server 8080 --bind 127.0.0.1`，打开[本机页面](http://127.0.0.1:8080/)并切换简体中文。计算在浏览器内完成，不上传读数，也不会直接控制设备。

模拟剧场有四路输出，六个听音位置，每步 100 微秒。建议设置依次为 0、175、301、96 步，最大超限量由 0.8 降至 0.3 毫秒。**仍有三个位置超限**。点击后排通道可以查看原来达标的位置如何失去余量。展开约束说明可核对为什么 299 微秒不可行。

- 在“编辑输入”中填写通道上下限和当前步数。上下限均设成当前值即可锁定。未测通道应先锁定。
- 每项测量按 B 减 A 记录，负数表示 B 先到。若测量已含当前可调延时，两个端点都要减去“步长 ×（B 当前步数 − A 当前步数）”。保留固定的设备延迟与声程差。测量和目标均用整数微秒填写。
- 单路范围固定其他设置并保持两个目标最优。联调范围只保证最大超限量最优，可能需要同步改动其他路。楼座从 175 调到 176 步时，后排也要从 301 调到 302 步才能维持原先的最大超限量。
- 导出设置表和位置表，另存 JSON 便于复查。可复制[剧场输入](examples/hall.json)或[单路算例](examples/balcony.json)。运行 `node --test test.mjs` 和 `python3 -B reference.py` 复核。详见[技术报告](REPORT.md)及 [MIT 许可](LICENSE)。

结果限于已输入的时差范围和共用步长。模型不预测相位、反射、覆盖、可懂度或听感，设备设置需在现场复测。
