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
    return [
        str(args.claude), "-p", "--bare", "--strict-mcp-config", "--no-session-persistence",
        "--model", args.model, "--permission-mode", "acceptEdits", "--output-format", "json",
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


def run_trial(runner, task, directory, args):
    directory.mkdir()
    repo, (check,) = fixture(task, directory)
    subprocess.run(["git", "init", "-q"], cwd=repo, check=True, capture_output=True)
    if verify(repo, check).returncode == 0:
        raise ValueError(f"Unmodified fixture already passes: {task.id}")
    if runner == "opencode":
        fixture_permissions(repo, args)
    prompt = f"{BASE_PROMPT}\n\n{task.prompt}"
    start = time.perf_counter()
    diagnostics = ""
    try:
        if runner == "horizon":
            result = run_horizon(repo, directory, task, prompt, args)
            elapsed = round(1000 * (time.perf_counter() - start))
            runner_status = result["status"]
            diagnostics = json.dumps(result, ensure_ascii=False)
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
    except subprocess.TimeoutExpired as error:
        elapsed = round(1000 * (time.perf_counter() - start))
        runner_status = "timeout"
        diagnostics = str(error.stdout or "")
    except (OSError, RuntimeError, queue.Empty) as error:
        elapsed = round(1000 * (time.perf_counter() - start))
        runner_status = "runner_error"
        diagnostics = str(error)
    if args.logs:
        (args.logs / f"{task.id}-{runner}.txt").write_text(diagnostics, encoding="utf-8")
    try:
        checked = verify(repo, check)
        verified = checked.returncode == 0
    except subprocess.TimeoutExpired:
        verified = False
    changed = [
        path for path, before in task.files.items()
        if not (repo / path).is_file() or (repo / path).read_bytes() != before.encode("utf-8")
    ]
    return {
        "task": task.id, "runner": runner, "verified": verified,
        "runner_status": runner_status, "elapsed_ms": elapsed, "changed_files": changed,
        "policy_rejections": diagnostics.lower().count("rejected: blocked by policy"),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8080/v1")
    parser.add_argument("--model", required=True)
    for runner in RUNNERS:
        parser.add_argument(f"--{runner}", type=lambda value: Path(value).resolve())
    parser.add_argument("--runner", choices=RUNNERS, action="append")
    parser.add_argument("--task", action="append")
    parser.add_argument("--timeout", type=int, default=150)
    parser.add_argument("--context", type=int, default=131072)
    parser.add_argument("--report", required=True, type=lambda value: Path(value).resolve())
    parser.add_argument("--logs", type=lambda value: Path(value).resolve())
    args = parser.parse_args()
    runners = tuple(args.runner or RUNNERS)
    task_ids = args.task or DEFAULT_TASKS
    all_tasks = {task.id: task for suite in ("dev", "heldout") for task in corpus(suite)}
    if not set(task_ids) <= all_tasks.keys() or args.timeout <= 0 or args.context <= 4096:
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
