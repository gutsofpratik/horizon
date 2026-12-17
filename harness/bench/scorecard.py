"""Score a published Strata pass and a matching instrumented repeat."""

import argparse
import json
import statistics
from pathlib import Path


def index_trials(report, runners, tasks):
    keys = {(runner, task) for runner in runners for task in tasks}
    rows = report["results"]
    keyed = {(row["runner"], row["task"]): row for row in rows}
    if len(rows) != len(keyed) or keyed.keys() != keys:
        raise ValueError("Each pass must contain exactly one attempt per selected task and harness")
    return keyed


def match_trials(first, repeat, expanded):
    for field in ("model", "corpus_sha256", "verifier_sha256"):
        if first["manifest"][field] != repeat["manifest"][field]:
            raise ValueError(f"Both passes must agree on {field}")
    if first["binary_sha256"] != repeat["binary_sha256"]:
        raise ValueError("Both passes must use the same harness binaries")
    instrumented = first if expanded else repeat
    if not instrumented["manifest"].get("strata_metrics"):
        raise ValueError("Collect Strata counters and tool results on the measured pass")
    runners = tuple(first["binary_sha256"])
    tasks = first["manifest"]["task_ids"]
    repeat_tasks = repeat["manifest"]["task_ids"]
    if not runners or not tasks or len(set(tasks)) != len(tasks) or not repeat_tasks:
        raise ValueError("The benchmark needs unique tasks and at least one harness")
    if expanded:
        if len(set(repeat_tasks)) != len(repeat_tasks) or not set(repeat_tasks) <= set(tasks):
            raise ValueError("Reliability requires a unique subset of measured tasks")
    elif tasks != repeat_tasks:
        raise ValueError("Both passes must have the same task order")
    prompts = {task: first["prompt_sha256"][task] for task in repeat_tasks}
    if prompts != repeat["prompt_sha256"]:
        raise ValueError("Matched tasks must use the same prompts")
    return (
        runners, tasks, repeat_tasks,
        index_trials(first, runners, tasks), index_trials(repeat, runners, repeat_tasks),
    )


def measure(trials, instrumented, pairs):
    if any(
        row["requests"] <= 0
        or row["prompt_tokens"] < 0
        or row["output_tokens"] < 0
        or row["tool_calls"] is None
        or row["tool_successes"] is None
        or not 0 <= row["tool_successes"] <= row["tool_calls"]
        for row in instrumented
    ):
        raise ValueError("A measured trial is missing complete token or tool telemetry")
    attempts = len(trials)
    verified = sum(row["verified"] for row in trials)
    repeated_verified = sum(a["verified"] and b["verified"] for a, b in pairs)
    instrumented_verified = sum(row["verified"] for row in instrumented)
    tool_calls = sum(row["tool_calls"] for row in instrumented)
    tool_successes = sum(row["tool_successes"] for row in instrumented)
    tokens = sum(row["prompt_tokens"] + row["output_tokens"] for row in instrumented)
    median_ms = statistics.median(row["elapsed_ms"] for row in trials)
    if not tool_calls or not instrumented_verified or not tokens or median_ms <= 0:
        raise ValueError("Efficiency and tool reliability require measured successful work")
    return {
        "attempts": attempts,
        "verified": verified,
        "resolution_rate_pct": 100 * verified / attempts,
        "tool_calls": tool_calls,
        "tool_successes": tool_successes,
        "tool_call_success_rate_pct": 100 * tool_successes / tool_calls,
        "tracked_tokens": tokens,
        "token_tracked_verified": instrumented_verified,
        "tokens_per_verified_task": tokens / instrumented_verified,
        "median_latency_ms": median_ms,
        "tasks": len(pairs),
        "repeated_verified": repeated_verified,
        "reliability_pct": 100 * repeated_verified / len(pairs),
    }


def score(first, repeat, baseline, expanded=False):
    runners, tasks, repeat_tasks, first_index, repeat_index = match_trials(first, repeat, expanded)
    measured = {}
    for runner in runners:
        primary = [first_index[runner, task] for task in tasks]
        repeated = [repeat_index[runner, task] for task in repeat_tasks]
        pairs = [(first_index[runner, task], repeat_index[runner, task]) for task in repeat_tasks]
        trials = primary if expanded else primary + repeated
        measured[runner] = measure(trials, primary if expanded else repeated, pairs)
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
    result = {
        "model": first["manifest"]["model"],
        "baseline": baseline,
        "task_ids": tasks,
        "metrics": measured,
        "instrumented_pass": first if expanded else repeat,
    }
    if expanded:
        result["reliability_pass"] = repeat
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--first", type=Path, required=True)
    parser.add_argument("--repeat", type=Path, required=True)
    parser.add_argument("--baseline", default="opencode")
    parser.add_argument("--expanded", action="store_true",
                        help="Measure the first instrumented pass and use a matched repeat subset for reliability")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    first = json.loads(args.first.read_text(encoding="utf-8"))
    repeat = json.loads(args.repeat.read_text(encoding="utf-8"))
    result = score(first, repeat, args.baseline, expanded=args.expanded)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
