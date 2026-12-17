# Horizon 2.0.1 harness benchmark

Horizon, Claude Code, and OpenCode each ran 30 Python repair tasks on the same local Qwen4-35B-A3B model served by Strata. The six metrics are weighted equally. OpenCode is the uplift baseline. Reliability uses the 12 tasks with a matched second attempt.

## Results

| Metric | Horizon 2.0.1 | Claude Code 2.1.348 | OpenCode 2.5.1 |
| --- | ---: | ---: | ---: |
| Resolution rate | 100.0% (30/30) | 100.0% (30/30) | 100.0% (30/30) |
| Harness uplift | +0.0 pp | +0.0 pp | +0.0 pp |
| Tool call success rate | 88.1% (52/59) | 76.6% (85/111) | 100.0% (140/140) |
| Tokens per verified task | 4,318 | 5,832 | 24,922 |
| Median execution latency | 2.75 s | 7.53 s | 8.39 s |
| Reliability (passed both attempts) | 83.3% (10/12) | 100.0% (12/12) | 100.0% (12/12) |
| **Six-metric score** | **86.9/100** | **72.9/100** | **66.7/100** |

## Measurement and scoring

The 30-task pass supplies resolution, uplift, tool outcomes, token efficiency, and median latency. The repeat pass supplies reliability only. Both passes use identical prompts and file-verification rules for matched tasks, with fresh temporary repositories. The Horizon repeat used the same binary as the 30-task pass. The peer repeat data comes from the [previous instrumented benchmark](strata-harness-scorecard.md) with matching binary and prompt hashes. Horizon and Claude Code were interleaved for the 30-task pass. OpenCode ran separately with the same Strata profile and hardware.

| Metric | Score contribution |
| --- | --- |
| Resolution rate | Verified tasks on the 30-task pass, as a percentage |
| Harness uplift | 50 plus half the difference in resolution rate from OpenCode, in percentage points |
| Tool call success rate | Successful tool results divided by observed tool calls |
| Token efficiency | Lowest tokens per verified task divided by the measured value, multiplied by 100 |
| Execution latency | Fastest median elapsed time divided by the measured median, multiplied by 100 |
| Reliability | Tasks verified in both attempts divided by the 12 matched tasks |

The overall score averages the contributions before rounding. Tokens include logical prompt and output tokens reported by Strata, including cached prompt tokens. Latency covers harness startup, generation, and tool calls. The independent verifier controls whether an edited fixture passes. These results cover the standalone harness on short Python repairs.

Use the same [Strata setup and runner configuration](strata-harness-2026-12-16.md#reproduce) with the 30 task IDs in the trial data. Collect the first pass with `--strata-metrics` and run the 12 repeat tasks in fresh workspaces. Pass both trial files to `harness/bench/scorecard.py` with `--expanded --baseline opencode`.

[All 30 task attempts per harness, repeat results, and binary fingerprints](strata-harness-scorecard-2.0.1.json) · [Comparison runner](../../harness/bench/compare_agents.py) · [Scoring code](../../harness/bench/scorecard.py)
