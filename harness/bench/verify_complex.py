"""Verify Python changes in an isolated, disposable Podman container."""
import json
import subprocess
from pathlib import Path


CHECK_SOURCE = """
import copy
import importlib
import json
import resource
import sys
from pathlib import Path

resource.setrlimit(resource.RLIMIT_AS, (256 * 1024 * 1024,) * 2)
resource.setrlimit(resource.RLIMIT_CPU, (8, 8))
resource.setrlimit(resource.RLIMIT_NPROC, (16, 16))
files, checks = json.load(sys.stdin)
sys.path.insert(0, '/tmp')
for name, source in files.items():
    Path('/tmp', name).write_text(source, encoding='utf-8')

for name, cases in checks.items():
    module, function = name.split('.')
    operation = getattr(importlib.import_module(module), function)
    for args, expected in cases:
        original = copy.deepcopy(args)
        actual = operation(*args)
        if actual != expected:
            raise AssertionError(f'{name}{original!r}: expected {expected!r}, got {actual!r}')
        if original != args:
            raise AssertionError(f'{name} mutated its inputs')
print('All assertions passed')
"""


def resolve_image(name):
    result = subprocess.run(
        ["podman", "image", "inspect", "--format", "{{.Id}}", name],
        check=True, capture_output=True, text=True, timeout=15,
    )
    return result.stdout.strip()


def verify(repo, checks, image):
    paths = sorted(repo.glob("*.py"))
    if len(paths) > 32:
        raise ValueError("The fixture has more than 32 Python modules")
    files = {}
    for path in paths:
        if path.is_symlink() or path.resolve().parent != repo.resolve() or not path.is_file():
            raise ValueError("The fixture contains a nonlocal source file")
        if path.stat().st_size > 256_000:
            raise ValueError("The fixture source file is too large")
        files[path.name] = path.read_text(encoding="utf-8-sig")
    return subprocess.run(
        [
            "podman", "run", "--rm", "-i", "--pull=never", "--network=none", "--read-only",
            "--timeout=12", "--pids-limit=0", "--cap-drop=all",
            "--security-opt=no-new-privileges", "--user=65534", "--workdir=/tmp",
            "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=8m,mode=1777",
            image, "python", "-I", "-B", "-c", CHECK_SOURCE,
        ],
        input=json.dumps([files, checks]), capture_output=True, encoding="utf-8",
        errors="replace", timeout=20, check=False,
    )
