"""Exercise Horizon with large repos and files on a local Strata server."""
import argparse
import json
import subprocess
import tempfile
import time
from pathlib import Path
from queue import Empty

from compare_agents import strata_totals
from evaluate import Client, calculate_hash
from verify_complex import resolve_image, verify


DEFECT = "def select(values, count):\n    return sorted(values)[:count]\n"
CHECKS = {
    "ranking.select": [([[3, 1, 9, 2, 9], 3], [9, 9, 3]), ([[], 4], []), ([[1, 2], 0], [])],
    "summary.report": [([[3, 1, 9, 2, 9], 3], {"selected": [9, 9, 3], "total": 21}),
                       ([[], 4], {"selected": [], "total": 0})],
}
SUMMARY = (
    "from ranking import select\n"
    "def report(values, count):\n"
    "    return {'selected': select(values, count), 'total': 0}\n"
)


def prepare(root, file_count, padding):
    repo = root / "repo"
    repo.mkdir()
    for number in range(file_count):
        folder = repo / "archive" / f"{number // 50:03}"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"schema-{number:04}.txt").write_text(
            f"Historical schema {number}\nScore selectors must preserve explicit duplicates.\n",
            encoding="utf-8",
        )
    prefix = "".join(
        f"def fixture_{number}(values):\n    return values[:{number % 100 + 1}]\n\n"
        for number in range(padding)
    )
    (repo / "ranking.py").write_text(prefix + DEFECT, encoding="utf-8", newline="\n")
    (repo / "summary.py").write_text(SUMMARY, encoding="utf-8", newline="\n")
    subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
    subprocess.run(["git", "add", "."], cwd=repo, check=True, capture_output=True)
    empty_hooks = root / "no-hooks"
    empty_hooks.mkdir()
    subprocess.run(
        ["git", "-c", "user.name=Horizon benchmark", "-c", "user.email=fixture@example.invalid",
         "-c", f"core.hooksPath={empty_hooks}", "commit", "--no-gpg-sign", "-qm", "Seed benchmark fixture"],
        cwd=repo, check=True, capture_output=True,
    )
    return repo, prefix


def run_case(args, image, workspace, file_count, padding, number):
    directory = workspace / f"stress-{number}"
    directory.mkdir()
    repo, prefix = prepare(directory, file_count, padding)
    assert verify(repo, CHECKS, image).returncode == 1, "The original stress fixture must fail"
    client = Client(
        str(args.horizon), ["--url", args.url, "--model", args.model, "--qwen", "yes"],
        directory / "horizon-state",
    )
    before = strata_totals(args.url)
    start = time.perf_counter()
    try:
        result = client.run(repo, f"stress-{number}",
            "Fix ranking.py select() to return the highest count values in descending order, including ties. "
            "Fix summary.py report() to sum the selected values. Preserve the other functions and files.",
            "modify", [], args.timeout)
    except (BrokenPipeError, RuntimeError, Empty):
        result = {"status": "runner_error"}
    finally:
        client.close()
    elapsed_ms = round(1000 * (time.perf_counter() - start))
    after = strata_totals(args.url)
    if after["since"] != before["since"]:
        raise RuntimeError("Strata restarted during stress measurement")
    process = subprocess.run(["git", "status", "--porcelain=v1", "--untracked-files=all"], cwd=repo, check=True,
                             capture_output=True, text=True)
    touched = {line[3:] for line in process.stdout.splitlines()}
    preserved = (
        touched == {"ranking.py", "summary.py"}
        and (repo / "ranking.py").read_text(encoding="utf-8").startswith(prefix)
    )
    verified = verify(repo, CHECKS, image).returncode == 0
    return {
        "tracked_files": file_count + 2,
        "rank_source_lines": len((prefix + DEFECT).splitlines()),
        "verified": verified and preserved,
        "functional_checks_passed": verified,
        "unrelated_source_preserved": preserved,
        "unexpected_paths": sorted(touched - {"ranking.py", "summary.py"}),
        "elapsed_ms": elapsed_ms,
        "runner_status": result["status"],
        "tool_calls": result.get("tool_calls"),
        "tool_successes": result.get("tool_successes"),
        "tokens": (after["prompt_tokens"] - before["prompt_tokens"]
                   + after["output_tokens"] - before["output_tokens"]),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--horizon", type=Path, required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--url", default="http://127.0.0.1:8080/v1")
    parser.add_argument("--timeout", type=int, default=135)
    parser.add_argument("--verifier-image", default="docker.io/library/python:3.13-slim")
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    if args.url != "http://127.0.0.1:8080/v1" or args.timeout <= 0:
        parser.error("Use the local Strata endpoint and a positive timeout")
    args.horizon = args.horizon.resolve(strict=True)
    image = resolve_image(args.verifier_image)
    report = {
        "model": args.model, "horizon_binary_sha256": calculate_hash(args.horizon),
        "verifier_image": image, "results": [],
    }
    with tempfile.TemporaryDirectory(prefix="horizon-stress-") as workspace:
        scenarios = ((250, 0), (1500, 220), (3000, 680), (8000, 1800))
        for index, (file_count, padding) in enumerate(scenarios, start=1):
            row = run_case(args, image, Path(workspace), file_count, padding, index)
            report["results"].append(row)
            args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
            print(json.dumps(row), flush=True)


if __name__ == "__main__":
    main()
