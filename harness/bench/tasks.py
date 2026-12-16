
"""Versioned synthetic coding tasks, split by problem family."""
from dataclasses import dataclass


@dataclass(frozen=True)
class Task:
    id: str
    prompt: str
    files: dict[str, str]
    checks: dict[str, list]


def corpus(suite):
    families = ("shipping", "range", "titles", "units") if suite == "dev" else (
        "distinct", "overlap", "invoice", "slug", "windows", "scores",
    )
    return [task(family, variant) for family in families for variant in range(1, 6)]


def task(family, n):
    cases = {
        "shipping": (
            "Fix both shipping.py and receipt.py. Shipping costs {n} cents per parcel, except orders of at least {limit} parcels ship free. A receipt total must include shipping. Preserve both public function names.",
            {"shipping": "def shipping(count):\n    return count * 2\n", "receipt": "def total(count, subtotal):\n    return subtotal\n"},
            {"shipping.shipping": [([0], 0), ([2], 2 * n), ([n + 3], 0), ([n + 4], 0)],
             "receipt.total": [([2, 25], 25 + 2 * n), ([n + 3, 50], 50)]},
        ),
        "range": (
            "In limits.py, clamp(value) must restrict an integer to [{n}, {limit}] inclusively.",
            {"limits": "def clamp(value):\n    return value\n"},
            {"limits.clamp": [([0], n), ([n + 1], n + 1), ([n + 8], n + 3)]},
        ),
        "titles": (
            "Fix labels.py so display(text) strips leading and trailing whitespace and lowercases the result. Keep internal whitespace.",
            {"labels": "def display(text):\n    return text.upper()\n"},
            {"labels.display": [([f" ITEM {n} "], f"item {n}"), (["  MiX  Case  "], "mix  case"), ([" "], "")]},
        ),
        "units": (
            "Fix units.py so total_boxes(items) returns the number of boxes needed when each box holds {limit} items, including a partially filled box.",
            {"units": "def total_boxes(items):\n    return items // 2\n"},
            {"units.total_boxes": [([0], 0), ([1], 1), ([n + 3], 1), ([n + 4], 2), ([2 * (n + 3)], 2)]},
        ),
        "distinct": (
            "Fix cleanup.py so unique(values) removes duplicates while preserving the first appearance of each item.",
            {"cleanup": "def unique(values):\n    return list(set(values))\n"},
            {"cleanup.unique": [([[3, n + 4, 1, 3, 1]], [3, n + 4, 1]), ([[]], []), ([[2, 1, 2]], [2, 1])]},
        ),
        "overlap": (
            "Fix intervals.py so overlap(a, b, c, d) returns the length of intersection of half-open integer intervals [a,b) and [c,d).",
            {"intervals": "def overlap(a, b, c, d):\n    return (b - a) + (d - c)\n"},
            {"intervals.overlap": [([0, n + 3, n, n + 5], 3), ([0, n, n, n + 1], 0), ([0, 1, 4, 5], 0), ([1, 8, 2, 4], 2)]},
        ),
        "invoice": (
            "Fix fees.py and invoice.py. service_fee(quantity) returns {n} cents per item. invoice_total(quantity, subtotal) must add the fee to the subtotal.",
            {"fees": "def service_fee(quantity):\n    return 0\n", "invoice": "def invoice_total(quantity, subtotal):\n    return subtotal + 1\n"},
            {"fees.service_fee": [([0], 0), ([3], 3 * n)], "invoice.invoice_total": [([0, 99], 99), ([4, 20], 20 + 4 * n)]},
        ),
        "slug": (
            "Fix urls.py so slug(text) lowercases the text and joins whitespace-separated words with one hyphen. Ignore outer whitespace.",
            {"urls": "def slug(text):\n    return text.replace(' ', '-')\n"},
            {"urls.slug": [([f"  Build   {n}  "], f"build-{n}"), (["A\tB\nC"], "a-b-c"), ([" "], "")]},
        ),
        "windows": (
            "Fix series.py so windows(values, width) returns the sums of all consecutive full windows, one step at a time. Width is positive.",
            {"series": "def windows(values, width):\n    return [sum(values)]\n"},
            {"series.windows": [([[n, 3, 5, 6], 2], [n + 3, 8, 11]), ([[2], 4], []), ([[1, 2], 1], [1, 2])]},
        ),
        "scores": (
            "Fix leaderboard.py so top(scores, limit) returns the highest scores in descending order, including ties, up to limit.",
            {"leaderboard": "def top(scores, limit):\n    return sorted(scores)[:limit]\n"},
            {"leaderboard.top": [([[0, n + 4, 2, n + 4], 3], [n + 4, n + 4, 2]), ([[], 3], []), ([[2, 7], 0], [])]},
        ),
    }
    prompt, files, checks = cases[family]
    return Task(f"{family}-{n}", prompt.format(n=n, limit=n + 3),
                {f"{module}.py": source for module, source in files.items()}, checks)
