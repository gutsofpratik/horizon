
"""Run the independent fixture checks with a bounded language and file surface."""
import ast
import json
import sys
from pathlib import Path

SAFE = {builtin.__name__: builtin for builtin in
        (abs, all, any, bool, dict, enumerate, int, len, list, max, min,
         range, reversed, round, set, sorted, str, sum, tuple, zip)}
SAFE.update(ValueError=ValueError)
METHODS = {"add", "append", "casefold", "get", "join", "lower", "lstrip",
           "replace", "rstrip", "split", "strip", "upper", "extend", "items",
           "keys", "values", "sort", "count", "index", "reverse", "copy"}
DENIED = (ast.AsyncFunctionDef, ast.Await, ast.ClassDef, ast.Delete, ast.Global,
          ast.Import, ast.ImportFrom, ast.Lambda, ast.Nonlocal, ast.With, ast.AsyncWith,
          ast.Try, ast.While, ast.Yield, ast.YieldFrom)


def load_modules(root, names):
    maps = {}
    pending = {}
    for name in names:
        path = root / (name + ".py")
        if path.is_symlink() or path.resolve().parent != root:
            raise ValueError("fixture source must stay inside the workspace")
        if path.stat().st_size > 16000:
            raise ValueError("fixture source is too large")
        tree = ast.parse(path.read_text(encoding="utf-8"))
        imports = []
        code = []
        for statement in tree.body:
            if isinstance(statement, ast.ImportFrom) and statement.level == 0 and statement.module in names:
                if any(alias.name.startswith("_") or (alias.asname or "").startswith("_")
                       or alias.name == "*" for alias in statement.names):
                    raise ValueError("invalid fixture import")
                imports.append(statement)
            elif isinstance(statement, (ast.FunctionDef, ast.Assign, ast.AnnAssign, ast.Expr)):
                code.append(statement)
            else:
                raise ValueError("unsupported top-level statement")
        for node in ast.walk(ast.Module(body=code, type_ignores=[])):
            if isinstance(node, DENIED):
                raise ValueError(f"fixture verifier does not permit {type(node).__name__}")
            if isinstance(node, ast.Attribute) and node.attr not in METHODS:
                dict_fromkeys = (
                    isinstance(node.value, ast.Name)
                    and node.value.id == "dict"
                    and node.attr == "fromkeys"
                )
                if not dict_fromkeys:
                    raise ValueError("fixture verifier does not permit this attribute")
            if isinstance(node, ast.Name) and node.id.startswith("__"):
                raise ValueError("fixture verifier does not permit private runtime access")
            if isinstance(node, ast.FunctionDef) and (node.decorator_list or node.name.startswith("__")):
                raise ValueError("fixture verifier does not permit decorated or private functions")
        pending[name] = (imports, code, str(path))
    # Fixture modules may import a public function from another fixture module.
    while pending:
        ready = [name for name, (imports, _, _) in pending.items()
                 if all(statement.module in maps for statement in imports)]
        if not ready:
            raise ValueError("fixture files have a circular import")
        for name in ready:
            imports, code, path = pending.pop(name)
            namespace = {"__builtins__": SAFE}
            for statement in imports:
                for alias in statement.names:
                    namespace[alias.asname or alias.name] = maps[statement.module][alias.name]
            exec(compile(ast.Module(body=code, type_ignores=[]), path, "exec"), namespace)
            maps[name] = namespace
    return maps


def main():
    checks = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    names = {key.split(".")[0] for key in checks}
    modules = load_modules(Path.cwd().resolve(), names)
    for name, cases in checks.items():
        module, function = name.split(".")
        for args, expected in cases:
            actual = modules[module][function](*args)
            if actual != expected:
                raise ValueError(f"{name}{tuple(args)!r}: expected {expected!r}, got {actual!r}")
    print(f"Verified {sum(map(len, checks.values()))} cases across {len(checks)} functions")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(error, file=sys.stderr)
        raise SystemExit(1)
