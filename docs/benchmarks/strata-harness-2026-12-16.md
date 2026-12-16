# Horizon harness benchmark with Strata

December 16, 2026. Horizon, Claude Code, and OpenCode each attempted the same 12 synthetic Python repair tasks on one warm Strata server running `qwen4-35b-a3b-gsq-rco-iq3_xxs`.

## Results

| Harness | Verified tasks | Median verified time | Fastest–slowest verified run |
| --- | ---: | ---: | ---: |
| Horizon v2.0.0 bundle | 12/12 | 13.34 s | 7.22 s – 20.42 s |
| Claude Code 2.1.348 | 12/12 | 10.86 s | 6.22 s – 18.25 s |
| OpenCode 2.5.1 | 12/12 | 17.04 s | 13.65 s – 18.77 s |

### Per-task results

| Task | Horizon | Claude Code | OpenCode |
| --- | --- | --- | --- |
| `distinct-1` | Pass, 16.26 s | Pass, 7.96 s | Pass, 17.80 s |
| `overlap-1` | Pass, 10.38 s | Pass, 10.70 s | Pass, 18.77 s |
| `invoice-1` | Pass, 17.04 s | Pass, 8.45 s | Pass, 17.20 s |
| `slug-1` | Pass, 7.22 s | Pass, 15.80 s | Pass, 16.96 s |
| `windows-1` | Pass, 15.57 s | Pass, 11.59 s | Pass, 16.47 s |
| `scores-1` | Pass, 15.36 s | Pass, 6.22 s | Pass, 15.89 s |
| `distinct-3` | Pass, 12.62 s | Pass, 8.16 s | Pass, 16.27 s |
| `overlap-3` | Pass, 9.52 s | Pass, 9.41 s | Pass, 17.12 s |
| `invoice-3` | Pass, 20.42 s | Pass, 16.97 s | Pass, 14.33 s |
| `slug-3` | Pass, 11.38 s | Pass, 11.01 s | Pass, 13.65 s |
| `windows-3` | Pass, 14.06 s | Pass, 13.06 s | Pass, 17.56 s |
| `scores-3` | Pass, 12.07 s | Pass, 18.25 s | Pass, 17.33 s |

## Method

- Two cases from each of six families cover stable deduplication, interval intersection, a two-file invoice, slug normalization, rolling sums, and leaderboard ordering. Every original fixture fails its checks before the run. Every pass satisfies all checks in the independent verifier.
- Every trial starts a fresh process in a fresh temporary Git repository. Prompt text and initial files match across runners. Harness launch order rotates by task. The model stays loaded and trials run one at a time with a 100-second run timeout. A timer measures startup through completion, including generation and tool calls. Fixture setup and the final verifier run outside the timer.
- Horizon and OpenCode use Chat Completions and Claude Code uses Messages on the same Strata server. Harnesses keep their own tool definitions and request settings. Claude Code has file tools enabled. The OpenCode run uses file tools with shell and web tools denied.
- Horizon's internal status can say `unverified` because the harness does not receive the private verifier inputs during a trial. The published pass count uses the independent checks for every runner.
- The original verifier rejected the standard `dict.fromkeys` idiom even when it preserved insertion order. Final scoring ran the corrected verifier on every saved trial output. Elapsed times come from the original runs.
- Hardware was Windows 11 Pro 10.0.26300, Intel Core i7-14700, 31.7 GiB visible RAM and an NVIDIA RTX 5070 with 12,227 MiB VRAM. Strata was 0.1.79 with a 131,072-token context.

These results measure short Python edits on one local model and machine. Trial-level results and binary, corpus, and verifier fingerprints are in the [JSON report](strata-harness-2026-12-16.json).

## Reproduce

Start the original Strata profile. Confirm `GET /health` returns the selected model as loaded. With Git and Python on the path, pass the three executable paths to the runner from the repository root.

```powershell
python harness/bench/compare_agents.py `
  --url http://127.0.0.1:8080/v1 `
  --model qwen4-35b-a3b-gsq-rco-iq3_xxs `
  --horizon $HorizonHarnessExe --claude $ClaudeCodeExe --opencode $OpenCodeExe `
  --runner horizon --runner claude --runner opencode `
  --timeout 100 --report strata-harness.json
```

Runner and fixture references. [Comparison runner](../../harness/bench/compare_agents.py) · [Task definitions](../../harness/bench/tasks.py) · [Verifier](../../harness/bench/verify.py) · [Claude Code CLI](https://code.claude.com/docs/en/cli-reference) · [OpenCode providers](https://opencode.ai/docs/providers).

### Model weights

Strata launch profile SHA-256. `116ea2ec82840959a5af50e75bb3a8e79b5ca86ad3842ab191f4fd6cda30ac8e`

- `Qwen4-35B-A3B-UD-Q6_K_XL-00002-of-00002.gguf` · `537fac733dd303202d4d13e517fd27eb0726b4e6452a45ae6540fa5db067ba0e`
- `trunk40-GSQ-RCO-IQ3_XXS.gguf` · `9d64929a3823271cf857eeae5e2e237c706dbbdb3fa5d976af8540be27d0a23b`
- `dense.bin` · `cb512f573d974727a837ff88e91bc34069fe51882e778d8618a97375dea05bea`
- `dense.txt` · `e6be583a122872803dd3c02b476ca5a31de32e9c3a882c254b43a5d8830aad83`
- `draft_vocab.bin` · `b1e1d3a7a9e4bf862dcd5923ce661fb59bbd07907e594df5cf86a62ac235cb91`
- `experts.bin` · `c123e97c0b9d763cb3954f72882f55e6d3319ca54f586571283e834df0298f4b`
- `experts.txt` · `3e4feb5c22de67a3f02049bec1491167d15d1ffb9e490428e4088e2c4d210ad1`
- `chat_template.jinja` · `fa5c7fb06ab489f810663114f507c0473460162d89721c3b6b85081a1b65da4f`
- `merges.txt` · `080cf95432173729d160346b7882bd2a644b07f7a3813a3eb73f4e66787bfde9`
- `token_type.json` · `4b6efcb1612066847b5ad7522d44908d311484f022bd521f470daa621c29db36`
- `tokenizer.json` · `3fb7a67360ce4d41c7092eb6411f8f4925bed65ea99cbe57ed19f2ffe4ae7ea5`
- `vocab.json` · `4ba64f0332abcfb0b600b7df1537d1e836e68009d5fb7cdb77339738dc6365c4`
