"""Score a published Strata pass and a matching instrumented repeat."""

import argparse
import json
import statistics
from pathlib import Path


def match_trials(first, repeat):
    for field in ("task_ids", "model", "corpus_sha256", "verifier_sha256"):
        if first["manifest"][field] != repeat["manifest"][field]:
            raise ValueError(f"Both passes must agree on {field}")
    for field in ("binary_sha256", "prompt_sha256"):
        if first[field] != repeat[field]:
            raise ValueError(f"Both passes must agree on {field}")
    if not repeat["manifest"].get("strata_metrics"):
        raise ValueError("Collect Strata counters and tool results on the repeat pass")
    runners = tuple(first["binary_sha256"])
    tasks = first["manifest"]["task_ids"]
    if not runners or not tasks or len(set(tasks)) != len(tasks):
        raise ValueError("The benchmark needs unique tasks and at least one harness")
    keys = {(runner, task) for runner in runners for task in tasks}
    results = []
    for report in (first, repeat):
        rows = report["results"]
        keyed = {(row["runner"], row["task"]): row for row in rows}
        if len(rows) != len(keyed) or keyed.keys() != keys:
            raise ValueError("Each pass must contain exactly one attempt per task and harness")
        results.append(keyed)
    return runners, tasks, *results


def measure(pairs):
    first, second = zip(*pairs)
    all_trials = first + second
    if any(
        row["requests"] <= 0
        or row["prompt_tokens"] < 0
        or row["output_tokens"] < 0
        or row["tool_calls"] is None
        or row["tool_successes"] is None
        or not 0 <= row["tool_successes"] <= row["tool_calls"]
        for row in second
    ):
        raise ValueError("A repeat is missing complete token or tool telemetry")
    attempts = len(all_trials)
    verified = sum(row["verified"] for row in all_trials)
    repeated_verified = sum(a["verified"] and b["verified"] for a, b in pairs)
    repeat_verified = sum(row["verified"] for row in second)
    tool_calls = sum(row["tool_calls"] for row in second)
    tool_successes = sum(row["tool_successes"] for row in second)
    tokens = sum(row["prompt_tokens"] + row["output_tokens"] for row in second)
    median_ms = statistics.median(row["elapsed_ms"] for row in all_trials)
    if not tool_calls or not repeat_verified or not tokens or median_ms <= 0:
        raise ValueError("Efficiency and tool reliability require measured successful work")
    return {
        "attempts": attempts,
        "verified": verified,
        "resolution_rate_pct": 100 * verified / attempts,
        "tool_calls": tool_calls,
        "tool_successes": tool_successes,
        "tool_call_success_rate_pct": 100 * tool_successes / tool_calls,
        "tracked_tokens": tokens,
        "token_tracked_verified": repeat_verified,
        "tokens_per_verified_task": tokens / repeat_verified,
        "median_latency_ms": median_ms,
        "tasks": len(pairs),
        "repeated_verified": repeated_verified,
        "reliability_pct": 100 * repeated_verified / len(pairs),
    }


def score(first, repeat, baseline):
    runners, tasks, initial, instrumented = match_trials(first, repeat)
    measured = {
        runner: measure([(initial[runner, task], instrumented[runner, task]) for task in tasks])
        for runner in runners
    }
    if baseline not in measured:
        raise ValueError("The baseline must be one of the measured harnesses")
    baseline_resolution = measured[baseline]["resolution_rate_pct"]
    lowest_tokens = min(row["tokens_per_verified_task"] for row in measured.values())
    lowest_latency = min(row["median_latency_ms"] for row in measured.values())
    for row in measured.values():
        uplift = row["resolution_rate_pct"] - baseline_resolution
        row["harness_uplift_pp"] = uplift
        components = {
            "resolution": row["resolution_rate_pct"],
            "uplift": 50 + uplift / 2,
            "tool_success": row["tool_call_success_rate_pct"],
            "token_efficiency": 100 * lowest_tokens / row["tokens_per_verified_task"],
            "latency": 100 * lowest_latency / row["median_latency_ms"],
            "reliability": row["reliability_pct"],
        }
        row["components_out_of_100"] = components
        row["score_out_of_100"] = statistics.mean(components.values())
    return {
        "model": first["manifest"]["model"],
        "baseline": baseline,
        "task_ids": tasks,
        "metrics": measured,
        "instrumented_pass": repeat,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--first", type=Path, required=True)
    parser.add_argument("--repeat", type=Path, required=True)
    parser.add_argument("--baseline", default="opencode")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    first = json.loads(args.first.read_text(encoding="utf-8"))
    repeat = json.loads(args.repeat.read_text(encoding="utf-8"))
    result = score(first, repeat, args.baseline)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
