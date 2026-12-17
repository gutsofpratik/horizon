# Horizon 2.0.1 multi-file harness benchmark

Horizon, Claude Code, and OpenCode each attempted eight three-module Python repairs and repeated every task. The suite covers inventory, dispatch, billing, calendars, status aggregation, alerts, shipping, and checkout. Every harness received the same prompts and used the same local Qwen4-35B-A3B model served by Strata.

| Metric | Horizon 2.0.1 | Claude Code 2.1.348 | OpenCode 2.5.1 |
| --- | ---: | ---: | ---: |
| Resolution rate | 100.0% (8/8) | 100.0% (8/8) | 87.5% (7/8) |
| Harness uplift | +12.5 pp | +12.5 pp | +0.0 pp |
| Tool call success rate | 74.1% (60/81) | 98.4% (60/61) | 100.0% (94/94) |
| Tokens per verified task | 22,405 | 9,719 | 57,142 |
| Median execution latency | 14.04 s | 13.27 s | 26.43 s |
| Reliability (passed both attempts) | 75.0% (6/8) | 87.5% (7/8) | 87.5% (7/8) |
| **Six-metric score** | **73.9/100** | **90.4/100** | **65.4/100** |

The first pass supplies resolution, uplift, successful tool calls, token efficiency, and latency. Reliability counts tasks that passed both runs. The score weights all six metrics equally and uses OpenCode as the uplift baseline. Token and latency contributions are relative to the best measured result in this suite. See the [scoring formulas and 30-task benchmark](strata-harness-scorecard-2.0.1.md#measurement-and-scoring).

An independent verifier ran each edited fixture in a disposable Python container with networking disabled. It checked the required functions and whether they mutated input arguments. The model ran on a GeForce RTX 5070 with a warm Strata server. The harness launch order rotated by task, with a different starting harness on the second pass. The inventory and checkout prompts were clarified and both passes for those tasks were run again for every harness. Two regional-routing repeat attempts resumed after the same Strata profile was restarted and warmed.

## Horizon workspace stress test

The task repairs a ranking function near the end of a Python file and fixes the downstream summary. The verifier checks the outputs, preserves the surrounding source, and requires all unrelated tracked files to stay unchanged.

| Tracked files | Ranking file lines | Result | Latency | Successful tool calls | Tokens |
| ---: | ---: | --- | ---: | ---: | ---: |
| 252 | 2 | Passed | 5.44 s | 2/2 | 3,177 |
| 1,502 | 662 | Passed | 10.53 s | 4/7 | 18,874 |
| 3,002 | 2,042 | Passed | 10.77 s | 4/6 | 18,930 |
| 8,002 | 5,402 | Failed | 32.49 s | 24/36 | 44,777 |

## Reproduce

Use the [Strata and harness setup](strata-harness-2026-12-16.md#reproduce), select `--suite complex --strata-metrics --timeout 135` in the comparison runner, and use the same binaries and Python Podman image recorded in the data. Repeat the suite with `--runner claude --runner opencode --runner horizon` before invoking the scorecard with `--expanded --baseline opencode`. Use `stress.py` with the same Horizon binary for the workspace cases.

[Trial and stress data](strata-harness-complex-2.0.1.json) · [Tasks](../../harness/bench/complex_tasks.py) · [Stress script](../../harness/bench/stress.py)

## Follow-up on the v2.0.1 results

The original 8,002-file run made 36 tool calls and consumed 44,777 tokens without passing the functional checks. Horizon's repository context searched only the first 6,000 eligible files, even when the prompt named a file exactly. It also supplied the beginning of long files, which could omit the requested function. Multiple hashless edits to the same file in one batch could also reuse the hash from before the first edit.

The [follow-up change](https://github.com/gutsofpratik/horizon/commit/c32f1908d1c22b3d454e4d59112547596538b8b6) opens explicitly named workspace files ahead of the limited scan, includes a relevant function excerpt in long Python files, and lets later calls in a batch use the hash from the previous successful edit. The harness continues to check the file on disk before writing. On the same Strata model, the follow-up harness passed all four stress cases. The 8,002-file case passed with 8 calls, 20,664 tokens, and a 9.11-second run. The independent verifier confirmed both the fix and preservation of the unrelated source. These figures are one attempt per size.

On the original multi-file suite, Horizon and Claude Code each had 60 successful tool calls. Horizon attempted 81 calls to Claude Code's 61 and made 51 model requests to Claude Code's 33. The measured prompt totals were 161,050 and 61,799 tokens, respectively. The output totals were 18,192 and 15,953 tokens. This identifies repeated model input as the largest measured part of the token gap. The follow-up harness also starts with a smaller tool menu when an edit names up to four files and their full source fits in the supplied context.
