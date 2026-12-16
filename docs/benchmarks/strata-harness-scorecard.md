# Six-metric harness scorecard

Horizon, Claude Code, and OpenCode each attempted the same 12 Python repair tasks twice on local Qwen4-35B-A3B through Strata. The overall score weights all six metrics equally. OpenCode is the uplift baseline.

## Results

| Metric | Horizon | Claude Code | OpenCode (baseline) |
| --- | ---: | ---: | ---: |
| Resolution rate | 100.0% (24/24) | 100.0% (24/24) | 100.0% (24/24) |
| Harness uplift | 0.0 pp | 0.0 pp | 0.0 pp |
| Tool call success rate | 56.7% (68/120) | 85.7% (36/42) | 100.0% (58/58) |
| Token efficiency (tokens per verified task) | 21,657 | 5,785 | 24,736 |
| Median execution latency | 14.29 s | 9.33 s | 17.04 s |
| Reliability (task passed both runs) | 100.0% (12/12) | 100.0% (12/12) | 100.0% (12/12) |
| **Six-metric score** | **66.4/100** | **89.3/100** | **71.4/100** |

## Measurement and scoring

Each trial starts with a fresh copy of the original fixture. Both passes use the same model, prompts, harness binaries and independent verifier. The first pass supplies the [original 12 results per harness](strata-harness-2026-12-16.md). The second pass adds tool and token instrumentation. Median latency covers all 24 attempts per harness. Tool success and token efficiency use the 12 instrumented attempts.

| Metric | Raw measurement | Contribution out of 100 |
| --- | --- | --- |
| Resolution rate | Verified attempts divided by all attempts across both passes | The percentage of verified attempts |
| Harness uplift | Resolution rate minus OpenCode's resolution rate, in percentage points | 50 plus half the uplift in percentage points. Matching the baseline earns 50. |
| Tool call success rate | Successful tool results divided by observed tool calls on the instrumented pass | The percentage of successful calls |
| Token efficiency | Strata's reported prompt and output tokens on all instrumented attempts divided by verified tasks on that pass | Lowest tokens per verified task in this comparison divided by the harness's tokens per verified task, multiplied by 100 |
| Execution latency | Median elapsed time from harness startup through completion across both passes | Fastest median in this comparison divided by the harness's median, multiplied by 100 |
| Reliability | Tasks verified in both attempts divided by all 12 tasks | The percentage of tasks verified on both attempts |

The overall score averages the six contributions before rounding. The efficiency and latency scores use the best measured value in this comparison as their reference. Each tool outcome uses its harness's reported terminal status. The token metric counts logical input and output as reported by Strata, including prompt tokens reused from cache.

## Reproduce

Use the same [Strata setup and executable paths](strata-harness-2026-12-16.md#reproduce). Run the fixture suite twice and use a dedicated Strata server during measurement. Add `--strata-metrics` to the second pass to capture tool results and token counters. For the published scorecard, the first pass comes from the original trial data.

```powershell
python harness/bench/scorecard.py `
  --first docs/benchmarks/strata-harness-2026-12-16.json `
  --repeat strata-repeat.json --baseline opencode `
  --output strata-scorecard.json
```

[Scorecard data with instrumented trial rows](strata-harness-scorecard.json) · [Original trial data](strata-harness-2026-12-16.json) · [Scoring code](../../harness/bench/scorecard.py)
