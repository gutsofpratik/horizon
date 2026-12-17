"""Compare local coding harnesses on Horizon's versioned Python fixtures."""

import argparse
import hashlib
import json
import os
import queue
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import urlopen

import complex_tasks
import verify_complex
from evaluate import Client, calculate_hash, fixture, manifest
from tasks import corpus

RUNNERS = ("horizon", "claude", "opencode")
DEFAULT_TASKS = tuple(
    f"{family}-{variant}"
    for variant in (1, 3)
    for family in ("distinct", "overlap", "invoice", "slug", "windows", "scores")
)
BASE_PROMPT = (
    "Edit the Python source in the current workspace to satisfy this request. Make the changes on disk. "
    "If workspace access is blocked by policy, stop and report the blocker."
)


def claude_command(args, prompt):
    output = (
        ["--output-format", "stream-json", "--verbose"] if args.strata_metrics
        else ["--output-format", "json"]
    )
    return [
        str(args.claude), "-p", "--bare", "--strict-mcp-config", "--no-session-persistence",
        "--model", args.model, "--permission-mode", "acceptEdits", *output,
        "--tools", "Read,Edit,Write,Glob,Grep", "--", prompt,
    ]


def opencode_command(args, prompt):
    return [
        str(args.opencode), "--standalone", "run", "--format", "json",
        "--model", f"strata/{args.model}", "--", prompt,
    ]


def fixture_permissions(repo, args):
    config = {
        "model": f"strata/{args.model}",
        "share": "disabled",
        "providers": {
            "strata": {
                "package": "@opencode/ai/providers/openai-compatible",
                "name": "Strata (local)",
                "settings": {"baseURL": args.url, "apiKey": "local-benchmark"},
                "models": {
                    args.model: {
                        "name": args.model, "type": "chat",
                        "capabilities": {"tools": True, "input": ["text"], "output": ["text"]},
                        "compatibility": {"reasoningField": "reasoning_content"},
                        "limit": {"context": args.context, "input": args.context - 4096, "output": 4096},
                    },
                },
            },
        },
        "permissions": [
            {"action": action, "resource": "*", "effect": "deny"}
            for action in ("shell", "websearch", "webfetch", "external_directory", "task")
        ],
    }
    (repo / "opencode.json").write_text(json.dumps(config), encoding="utf-8")


def trial_environment(directory, args):
    env = {
        key: value for key, value in os.environ.items()
        if not key.upper().startswith(("ANTHROPIC_", "CLAUDE_CODE_", "OPENCODE_", "OPENAI_"))
    }
    env.update({
        "ANTHROPIC_BASE_URL": args.url.removesuffix("/v1"),
        "ANTHROPIC_API_KEY": "local-benchmark",
        "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
        "CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS": "1",
        "CLAUDE_CONFIG_DIR": str(directory / "claude-state"),
        "NO_PROXY": "127.0.0.1,localhost",
        "XDG_CONFIG_HOME": str(directory / "xdg-config"),
        "XDG_DATA_HOME": str(directory / "xdg-data"),
        "XDG_STATE_HOME": str(directory / "xdg-state"),
        "XDG_CACHE_HOME": str(directory / "xdg-cache"),
    })
    return env


def verify(repo, check):
    return subprocess.run(
        [check["executable"], *check["args"]], cwd=repo, capture_output=True,
        encoding="utf-8", errors="replace", timeout=10, check=False,
    )


def run_horizon(repo, directory, task, prompt, args):
    args_for_binary = ["--url", args.url, "--model", args.model, "--qwen", "yes"]
    client = Client(str(args.horizon), args_for_binary, directory / "horizon-state")
    try:
        return client.run(repo, task.id, prompt, "modify", [], args.timeout)
    finally:
        client.close()


def strata_totals(url):
    """Snapshot Strata's cumulative counters after pending model work has settled."""
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        with urlopen(url.removesuffix("/v1") + "/metrics", timeout=5) as response:
            stats = json.load(response)
        live = stats["live"]
        if live["state"] == "idle" and live["queued"] == 0:
            return stats["totals"]
        time.sleep(0.1)
    raise RuntimeError("Strata did not return to idle before the telemetry snapshot")


def terminal_tool_counts(runner, stream):
    calls = {}
    for line in stream.splitlines():
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if runner == "opencode" and event.get("type") == "tool_use":
            part = event["part"]
            calls[part["id"]] = part["state"]["status"] == "completed"
        if runner == "claude" and event.get("type") in ("assistant", "user"):
            content = event.get("message", {}).get("content", [])
            if not isinstance(content, list):
                continue
            for block in content:
                if block.get("type") == "tool_use":
                    calls.setdefault(block["id"], False)
                elif block.get("type") == "tool_result":
                    calls[block["tool_use_id"]] = not block.get("is_error", False)
    return {"tool_calls": len(calls), "tool_successes": sum(calls.values())}


def run_trial(runner, task, directory, args):
    directory.mkdir()
    repo, (check,) = fixture(task, directory)
    subprocess.run(["git", "init", "-q"], cwd=repo, check=True, capture_output=True)

    def validate():
        if args.complex_image:
            result = verify_complex.verify(repo, task.checks, args.complex_image)
            if result.returncode in {125, 126, 127}:
                raise RuntimeError("The isolated verifier failed to start: " + result.stderr.strip())
            return result
        return verify(repo, check)

    if validate().returncode == 0:
        raise ValueError(f"Unmodified fixture already passes: {task.id}")
    if runner == "opencode":
        fixture_permissions(repo, args)
    prompt = f"{BASE_PROMPT}\n\n{task.prompt}"
    initial_totals = strata_totals(args.url) if args.strata_metrics else None
    start = time.perf_counter()
    diagnostics = ""
    tool_counts = {}
    try:
        if runner == "horizon":
            result = run_horizon(repo, directory, task, prompt, args)
            elapsed = round(1000 * (time.perf_counter() - start))
            runner_status = result["status"]
            diagnostics = json.dumps(result, ensure_ascii=False)
            tool_counts = {key: result.get(key) for key in ("tool_calls", "tool_successes")}
        else:
            command = {"claude": claude_command, "opencode": opencode_command}[runner]
            process = subprocess.run(
                command(args, prompt), cwd=repo, env=trial_environment(directory, args),
                stdin=subprocess.DEVNULL, capture_output=True, encoding="utf-8",
                errors="replace", timeout=args.timeout,
                check=False,
            )
            elapsed = round(1000 * (time.perf_counter() - start))
            runner_status = f"exit_{process.returncode}"
            diagnostics = f"{process.stdout}\n{process.stderr}"
            if args.strata_metrics:
                tool_counts = terminal_tool_counts(runner, process.stdout)
    except subprocess.TimeoutExpired as error:
        elapsed = round(1000 * (time.perf_counter() - start))
        runner_status = "timeout"
        stream = error.stdout or b""
        diagnostics = stream.decode("utf-8", errors="replace")
        if args.strata_metrics and runner != "horizon":
            tool_counts = terminal_tool_counts(runner, diagnostics)
    except (OSError, RuntimeError, queue.Empty) as error:
        elapsed = round(1000 * (time.perf_counter() - start))
        runner_status = "runner_error"
        diagnostics = str(error)
    telemetry = {}
    if initial_totals is not None:
        final_totals = strata_totals(args.url)
        if final_totals["since"] != initial_totals["since"]:
            raise RuntimeError("Strata restarted during a trial")
        telemetry = {
            key: final_totals[key] - initial_totals[key]
            for key in ("requests", "prompt_tokens", "output_tokens")
        }
        if any(value < 0 for value in telemetry.values()):
            raise RuntimeError("Strata's token counters decreased during a trial")
        telemetry.update(tool_counts)
    try:
        checked = validate()
        verified = checked.returncode == 0
        if args.complex_image and not verified:
            diagnostics += "\nVerifier: " + checked.stderr.strip()
    except subprocess.TimeoutExpired:
        verified = False
        if args.complex_image:
            diagnostics += "\nVerifier: timed out"
    if args.logs:
        (args.logs / f"{task.id}-{runner}.txt").write_text(diagnostics, encoding="utf-8")
    changed = [
        path for path, before in task.files.items()
        if not (repo / path).is_file() or (repo / path).read_bytes() != before.encode("utf-8")
    ]
    return {
        "task": task.id, "runner": runner, "verified": verified,
        "runner_status": runner_status, "elapsed_ms": elapsed, "changed_files": changed,
        "policy_rejections": diagnostics.lower().count("rejected: blocked by policy"),
        **telemetry,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8080/v1")
    parser.add_argument("--model", required=True)
    for runner in RUNNERS:
        parser.add_argument(f"--{runner}", type=lambda value: Path(value).resolve())
    parser.add_argument("--runner", choices=RUNNERS, action="append")
    parser.add_argument("--suite", choices=("original", "complex"), default="original")
    parser.add_argument("--verifier-image", default="docker.io/library/python:3.13-slim",
                        help="An installed Python Podman image for the isolated complex-suite verifier")
    parser.add_argument("--task", action="append")
    parser.add_argument("--timeout", type=int, default=150)
    parser.add_argument("--context", type=int, default=131072)
    parser.add_argument("--report", required=True, type=lambda value: Path(value).resolve())
    parser.add_argument("--logs", type=lambda value: Path(value).resolve())
    parser.add_argument("--strata-metrics", action="store_true",
                        help="Collect token deltas from an otherwise idle Strata server and tool results")
    args = parser.parse_args()
    runners = tuple(args.runner or RUNNERS)
    complex_suite = args.suite == "complex"
    args.complex_image = verify_complex.resolve_image(args.verifier_image) if complex_suite else None
    if complex_suite:
        all_tasks = {task.id: task for task in complex_tasks.TASKS}
        task_ids = args.task or tuple(all_tasks)
    else:
        all_tasks = {task.id: task for suite in ("dev", "heldout") for task in corpus(suite)}
        task_ids = args.task or DEFAULT_TASKS
    if (len(set(task_ids)) != len(task_ids) or len(set(runners)) != len(runners)
            or not set(task_ids) <= all_tasks.keys() or args.timeout <= 0 or args.context <= 4096):
        parser.error("Invalid task, timeout, or context window.")
    target = urlparse(args.url)
    if target.scheme != "http" or target.hostname != "127.0.0.1" or target.path != "/v1":
        parser.error("Use a loopback Strata API URL ending in /v1.")
    with urlopen(args.url + "/models", timeout=5) as response:
        assert args.model in {model["id"] for model in json.load(response)["data"]}, "Strata model mismatch"
    executables = {runner: getattr(args, runner) for runner in runners}
    if any(binary is None or not binary.is_file() for binary in executables.values()):
        parser.error("Provide an executable path for every selected runner.")
    args.strata_root = args.strata_profile = None
    args.suite, args.thermal, args.repeat = "cross-harness", "warm-server", 1
    tasks = [all_tasks[task_id] for task_id in task_ids]
    report = {
        "manifest": manifest(args, tasks),
        "binary_sha256": {runner: calculate_hash(binary) for runner, binary in executables.items()},
        "prompt_sha256": {
            task.id: hashlib.sha256(f"{BASE_PROMPT}\n\n{task.prompt}".encode()).hexdigest() for task in tasks
        },
        "results": [],
    }
    report["manifest"]["strata_metrics"] = args.strata_metrics
    if complex_suite:
        report["manifest"]["stage"] = "cross-harness-complex"
        report["manifest"]["corpus_sha256"] = calculate_hash(Path(complex_tasks.__file__))
        report["manifest"]["verifier_sha256"] = calculate_hash(Path(verify_complex.__file__))
        report["manifest"]["verifier_image"] = args.complex_image
    if args.logs:
        args.logs.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="horizon-cross-harness-") as staging:
        for index, task in enumerate(tasks):
            rotation = index % len(runners)
            for runner in runners[rotation:] + runners[:rotation]:
                directory = Path(staging) / f"{task.id}-{runner}"
                result = run_trial(runner, task, directory, args)
                report["results"].append(result)
                args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
                print(json.dumps(result), flush=True)


if __name__ == "__main__":
    main()
