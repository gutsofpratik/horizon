
"""Run or compare Horizon's headless coding evaluations using the stdio protocol."""
import argparse
import ctypes
import hashlib
import json
import os
import platform
import queue
import statistics
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

from tasks import corpus

HERE = Path(__file__).resolve().parent


class Client:
    def __init__(self, binary, backend_args, state):
        self.process = subprocess.Popen(
            [binary, "--data-dir", str(state), *backend_args],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding="utf-8",
        )
        self.frames = queue.Queue()
        self.sequence = 0
        self.events = []
        self.reader = threading.Thread(target=self.read, daemon=True)
        self.reader.start()

    def read(self):
        try:
            for line in self.process.stdout:
                self.frames.put(json.loads(line))
        finally:
            self.frames.put(None)

    def call(self, method, **params):
        self.sequence += 1
        seq = self.sequence
        frame = {"jsonrpc": "2.0", "id": seq, "method": method, "params": params}
        self.process.stdin.write(json.dumps(frame) + "\n")
        self.process.stdin.flush()
        while True:
            value = self.frames.get(timeout=15)
            if value is None:
                raise RuntimeError(f"Harness closed while answering {method}")
            if value.get("method") == "run.event":
                self.events.append(value["params"])
            if value.get("id") == seq:
                if "error" in value:
                    raise RuntimeError(value["error"]["message"])
                return value["result"]

    def close(self):
        self.process.stdin.close()
        try:
            self.process.wait(timeout=12)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()
        self.reader.join(timeout=2)
        self.process.stdout.close()

    def replay(self, run_id):
        after = 0
        while page := self.call("run.events", run_id=run_id, after=after, limit=200):
            yield from page
            after = page[-1]["sequence"]

    def run(self, repo, task_id, prompt, intent, checks, timeout):
        workspace = self.call("workspace.open", root=str(repo))
        session = self.call("session.create", workspace_id=workspace["id"], title=task_id)
        self.events.clear()
        start = time.perf_counter()
        run_id = self.call("run.start", session_id=session["id"], prompt=prompt,
                           intent=intent, checks=checks)["id"]
        approvals = set()
        while time.perf_counter() - start < timeout:
            state = self.call("run.get", run_id=run_id)
            if state["status"] != "running":
                events = list(self.replay(run_id))
                models = [e["data"] for e in events if e["type"] == "metrics.model"]
                tools_started = sum(e["type"] == "tool.started" for e in events)
                tools_finished = [e["data"] for e in events if e["type"] == "tool.finished"]
                result = state["result"]
                return {
                    "run_id": run_id,
                    "status": state["status"],
                    "elapsed_ms": round(1000 * (time.perf_counter() - start)),
                    "first_model_token_ms": next((m.get("first_token_ms") for m in models if m.get("first_token_ms") is not None), None),
                    "first_model_text_ms": next((m["first_text_ms"] for m in models if m["first_text_ms"] is not None), None),
                    "generation_ms": sum(m["duration_ms"] for m in models),
                    "retrieved_bytes": sum(e["data"].get("retrieved_bytes", 0) for e in events if e["type"] == "context.compiled"),
                    "tool_calls": max(tools_started, len(tools_finished)),
                    "tool_successes": sum(tool["success"] for tool in tools_finished),
                    "tool_failures": sum(not tool["success"] for tool in tools_finished),
                    "retries": sum(e["type"] == "run.recovery" for e in events),
                    "changed_files": result["changed_files"],
                    "reason": result["reason"],
                    "checks": [{"status": check["status"], "exit_code": check["exit_code"],
                                "diagnostic": check["diagnostic"]} for check in result["checks"]],
                }
            approval = self.call("run.approval", run_id=run_id)
            if approval and approval["id"] not in approvals:
                command = approval["command"]
                allowed = approval["verification"] and Path(approval["absolute_cwd"]).samefile(repo) and any(
                    Path(command["executable"]).samefile(check["executable"])
                    and command["args"] == check["args"] and command["cwd"] == check["cwd"]
                    for check in checks
                )
                self.call("run.approve", run_id=run_id, approval_id=approval["id"], allow=allowed)
                approvals.add(approval["id"])
            time.sleep(0.12)
        self.call("run.cancel", run_id=run_id)
        return {"status": "timeout", "elapsed_ms": round(1000 * (time.perf_counter() - start)), "retries": None}


def calculate_hash(path):
    with open(path, "rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def nvidia(fields):
    try:
        result = subprocess.run(["nvidia-smi", "--query-gpu=" + fields, "--format=csv,noheader,nounits"],
                                check=True, capture_output=True, text=True, timeout=3)
        return result.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return None


def system_memory():
    if os.name == "nt":
        class Memory(ctypes.Structure):
            _fields_ = [("length", ctypes.c_uint32), ("load", ctypes.c_uint32)] + [
                (name, ctypes.c_uint64) for name in (
                    "total", "available", "page_total", "page_available",
                    "virtual_total", "virtual_available", "virtual_extended",
                )
            ]
        mem = Memory()
        mem.length = ctypes.sizeof(mem)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(mem)):
            return mem.total, mem.total - mem.available
    elif sys.platform.startswith("linux"):
        fields = dict(line.split(":", 1) for line in Path("/proc/meminfo").read_text().splitlines())
        total = int(fields["MemTotal"].split()[0]) * 1024
        return total, total - int(fields["MemAvailable"].split()[0]) * 1024
    return None, None


class Sample:
    def __init__(self):
        self.stop = threading.Event()
        self.peak_ram = None
        self.peak_vram = None
        self.thread = threading.Thread(target=self.sample, daemon=True)

    def sample(self):
        while not self.stop.is_set():
            _, used = system_memory()
            if used is not None:
                self.peak_ram = max(self.peak_ram or 0, used // (1024 * 1024))
            vram = nvidia("memory.used")
            if vram:
                used_total = sum(int(value) for value in vram.splitlines())
                self.peak_vram = max(self.peak_vram or 0, used_total)
            self.stop.wait(1.0)

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *_):
        self.stop.set()
        self.thread.join(timeout=5)


def fixture(task, directory):
    repo = directory / "repo"
    repo.mkdir()
    for filename, text in task.files.items():
        (repo / filename).write_text(text, encoding="utf-8", newline="\n")
    assertions = directory / "assertions.json"
    assertions.write_text(json.dumps(task.checks), encoding="utf-8")
    check = {"executable": str(Path(sys.executable).resolve()),
             "args": ["-I", str(HERE / "verify.py"), str(assertions)], "cwd": "."}
    return repo, [check]


def manifest(args, tasks):
    model_files = []
    profile_hash = None
    runtime_files = []
    if args.strata_profile:
        profile = json.loads(args.strata_profile.read_text(encoding="utf-8-sig"))
        profile_hash = calculate_hash(args.strata_profile)
        paths = {Path(value) for value in profile["args"] if isinstance(value, str) and value.lower().endswith(".gguf")}
        for name in ("qwen4_mtp", "tokenizer"):
            value = profile.get(name)
            if isinstance(value, str):
                asset = Path(value)
                if asset.is_file():
                    paths.add(asset)
                elif asset.is_dir():
                    paths.update(path for path in asset.rglob("*") if path.is_file()
                                 and path.suffix.lower() in (".gguf", ".json", ".bin", ".txt", ".jinja"))
        component = profile.get("exe", "")
        if component.startswith("component:"):
            name = component.split(":", 1)[1]
            engine_files = list((args.strata_root / "components").rglob(name + (".exe" if os.name == "nt" else "")))
        else:
            engine_files = [Path(component)] if component else []
        runtime_files = [{"path": str(path.resolve()), "sha256": calculate_hash(path)}
                         for path in sorted(set(engine_files + [args.strata_root / "terminal" / "0.1.79" / "serve" / "server.py"]))
                         if path.is_file()]
        for path in sorted(paths):
            stat = path.stat()
            model_files.append({"path": str(path.resolve()), "size": stat.st_size, "mtime_ns": stat.st_mtime_ns,
                                "sha256": calculate_hash(path) if args.hash_weights else None})
    return {"stage": args.suite, "thermal": args.thermal, "runs": args.repeat,
            "task_ids": [task.id for task in tasks], "timeout_s": args.timeout,
            "corpus_sha256": calculate_hash(HERE / "tasks.py"), "verifier_sha256": calculate_hash(HERE / "verify.py"),
            "os": platform.platform(), "cpu": platform.processor(), "gpus": nvidia("name,memory.total,driver_version"),
            "ram_bytes": system_memory()[0], "model": args.model, "profile_sha256": profile_hash, "files": model_files, "runtime_files": runtime_files}


def evaluate(args):
    if bool(args.strata_root) != bool(args.strata_profile) or bool(args.url) != bool(args.model) or bool(args.url) == bool(args.strata_root):
        raise ValueError("Select a managed Strata root and profile, or an explicit loopback URL and model")
    tasks = corpus(args.suite)[:args.limit]
    environment = manifest(args, tasks)
    backend = (["--strata-root", str(args.strata_root.resolve()), "--strata-profile", str(args.strata_profile.resolve())]
               if args.strata_root else ["--url", args.url, "--model", args.model, "--qwen", "yes"])
    if args.tuning:
        backend.extend(["--tuning", str(args.tuning.resolve())])
    results = []
    replay_verified = False
    replay_target = None
    with tempfile.TemporaryDirectory(prefix="horizon-evaluation-") as staging:
        root = Path(staging).resolve()
        client = None
        try:
            for repeat in range(args.repeat):
                for task in tasks:
                    directory = root / f"{repeat}-{task.id}"
                    directory.mkdir()
                    repo, checks = fixture(task, directory)
                    if client is None:
                        active_state = directory / "state"
                        client = Client(str(args.binary.resolve()), backend, active_state)
                        if args.thermal == "warm":
                            warmup = directory / "warmup"
                            warmup.mkdir()
                            warmed = client.run(warmup, "warmup", "Reply with the single word ready.", "inspect", [], args.timeout)
                            if warmed["status"] != "unverified":
                                raise RuntimeError(f"Warmup failed: {warmed}")
                    with Sample() as sample:
                        result = client.run(repo, task.id, task.prompt, "modify", checks, args.timeout)
                    result.update(task=task.id, repeat=repeat, peak_system_ram_mib=sample.peak_ram,
                                  peak_system_vram_mib=sample.peak_vram)
                    results.append(result)
                    if result["status"] == "verified":
                        replay_target = active_state, result["run_id"]
                    print(f"{task.id}: {result['status']} ({result['elapsed_ms']} ms)", flush=True)
                    if args.thermal == "cold" or result["status"] == "timeout":
                        client.close()
                        client = None
        finally:
            if client is not None:
                client.close()
        if replay_target is not None:
            data_dir, run_id = replay_target
            replay = Client(str(args.binary.resolve()), backend, data_dir)
            try:
                record = replay.call("run.get", run_id=run_id)
                events = list(replay.replay(run_id))
                replay_verified = (record["status"] == "verified" and bool(events)
                                   and events[0]["type"] == "run.started"
                                   and events[-1]["type"] == "run.finished")
            finally:
                replay.close()
            if not replay_verified:
                raise RuntimeError("Verified run could not be replayed after restart")
    verified = [result["elapsed_ms"] for result in results if result["status"] == "verified"]
    report = {"manifest": environment, "harness_sha256": calculate_hash(args.binary),
              "tuning_sha256": calculate_hash(args.tuning) if args.tuning else None,
              "solved": len(verified), "attempted": len(results),
              "median_verified_ms": statistics.median(verified) if verified else None, "replay_verified": replay_verified,
              "results": results}
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return 0 if len(verified) == len(results) else 1


def compare(args):
    base = json.loads(args.base.read_text(encoding="utf-8"))
    candidate = json.loads(args.candidate.read_text(encoding="utf-8"))
    if base["manifest"] != candidate["manifest"]:
        raise ValueError("Comparison requires the same evaluation manifest")
    if base["manifest"]["stage"] != "heldout" or len(base["manifest"]["task_ids"]) != 30:
        raise ValueError("Promotion requires the full 30-task held-out suite")
    if len(base["manifest"]["runtime_files"]) < 2 or not base["manifest"]["files"] or any(
        item["sha256"] is None for item in base["manifest"]["files"]
    ):
        raise ValueError("Promotion requires --hash-weights and a managed runtime profile")
    if not args.reliability_passed:
        raise ValueError("Run the reliability suite before considering promotion")
    scored = lambda report: {(task["task"], task["repeat"]): task["elapsed_ms"]
                             for task in report["results"] if task["status"] == "verified"}
    base_scores, candidate_scores = scored(base), scored(candidate)
    common = base_scores.keys() & candidate_scores.keys()
    faster = bool(common) and statistics.median(candidate_scores[key] for key in common) < statistics.median(
        base_scores[key] for key in common)
    promote = len(candidate_scores) >= len(base_scores) and (len(candidate_scores) > len(base_scores) or faster)
    print(json.dumps({"promote": promote, "baseline_solved": len(base_scores), "candidate_solved": len(candidate_scores),
                      "paired_solved_tasks": len(common), "faster_on_paired_tasks": faster}, indent=2))
    return 0 if promote else 1


def propose(args):
    report = json.loads(args.report.read_text(encoding="utf-8"))
    if report["manifest"]["stage"] != "dev":
        raise ValueError("Generate candidates using development reports only")
    defaults = {"context_bytes": 57000, "retrieval_bytes": 12000,
                "generation_tokens": 4096, "fast_inspection": True}
    configs = {"control": defaults}
    if any(task.get("retrieved_bytes", 0) for task in report["results"]):
        configs["smaller-context"] = {**defaults, "context_bytes": 43000, "retrieval_bytes": 6000}
    if any(task.get("retries") or task.get("tool_failures") for task in report["results"]):
        configs["larger-completions"] = {**defaults, "generation_tokens": 6144}
    else:
        configs["smaller-completions"] = {**defaults, "generation_tokens": 3072}
    args.directory.mkdir(parents=True, exist_ok=True)
    for name, config in configs.items():
        path = args.directory / (name + ".json")
        with path.open("x", encoding="utf-8") as file:
            json.dump(config, file, indent=2)
            file.write("\n")
        print(path)
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(required=True)
    run = sub.add_parser("run")
    run.add_argument("--binary", required=True, type=Path)
    run.add_argument("--strata-root", type=Path)
    run.add_argument("--strata-profile", type=Path)
    run.add_argument("--url")
    run.add_argument("--model")
    run.add_argument("--tuning", type=Path)
    run.add_argument("--report", required=True, type=Path)
    run.add_argument("--suite", choices=("dev", "heldout"), default="dev")
    run.add_argument("--thermal", choices=("cold", "warm"), default="cold")
    run.add_argument("--limit", type=int, default=50)
    run.add_argument("--repeat", type=int, default=1)
    run.add_argument("--timeout", type=int, default=240)
    run.add_argument("--hash-weights", action="store_true")
    run.set_defaults(operation=evaluate)
    comparison = sub.add_parser("compare")
    comparison.add_argument("base", type=Path)
    comparison.add_argument("candidate", type=Path)
    comparison.add_argument("--reliability-passed", action="store_true")
    comparison.set_defaults(operation=compare)
    proposals = sub.add_parser("propose")
    proposals.add_argument("report", type=Path)
    proposals.add_argument("directory", type=Path)
    proposals.set_defaults(operation=propose)
    args = parser.parse_args()
    if any(getattr(args, name, 1) <= 0 for name in ("limit", "repeat", "timeout")):
        parser.error("limit, repeat, and timeout must be positive")
    return args.operation(args)


if __name__ == "__main__":
    raise SystemExit(main())
