"""Multi-file Python repairs with deterministic assertions outside the workspace."""
from tasks import Task


def build_case(name, prompt, files, checks):
    modules = {key.split(".")[0] for key in checks}
    if modules != files.keys():
        raise ValueError(f"{name} must verify every module")
    return Task(name, prompt, {f"{module}.py": text for module, text in files.items()}, checks)


TASKS = [
    build_case("inventory-reservations", "Repair stock.py, reservations.py and packing.py. "
        "totals(rows) adds quantities by SKU. reserve(on_hand, requests) consumes stock in request order, "
        "partially fills when possible, and returns per-request counts without mutating inputs. "
        "plan(rows, requests) returns [fill_counts, remaining_stock]. Keep every SKU from rows, "
        "even when its stock reaches zero. An SKU found only in requests gets zero fill and must not appear in remaining_stock.",
        {"stock": "def totals(rows):\n    return dict(rows)\n",
         "reservations": "def reserve(on_hand, requests):\n    return [on_hand.get(sku, 0) for sku, qty in requests]\n",
         "packing": "def plan(rows, requests):\n    return [[], {}]\n"},
        {"stock.totals": [([[["x", 2], ["y", 1], ["x", 3]]], {"x": 5, "y": 1}), ([[]], {})],
         "reservations.reserve": [([{"x": 5}, [["x", 3], ["x", 6], ["y", 4], ["x", 1]]], [3, 2, 0, 0]),
                                  ([{"x": 2}, [["x", 0], ["x", 2]]], [0, 2])],
         "packing.plan": [([[["x", 2], ["y", 6], ["x", 2]], [["x", 3], ["x", 2], ["z", 1]]],
                           [[3, 1, 0], {"x": 0, "y": 6}]), ([[], []], [[], {}])]}),
    build_case("fulfillment-waves", "Repair queueing.py, grouping.py and dispatch.py. "
        "ordered(rows) returns [id,priority,zone] rows by descending priority with stable ties. "
        "batches(ids, size) splits a list into consecutive nonempty batches including the last short one. "
        "waves(rows,size) returns {zone: batches} in priority order within each zone. Size is positive.",
        {"queueing": "def ordered(rows):\n    return sorted(rows)\n",
         "grouping": "def batches(ids, size):\n    return [ids[:size]]\n",
         "dispatch": "def waves(rows, size):\n    return {zone: [key] for key, priority, zone in rows}\n"},
        {"queueing.ordered": [([[["d", 2, "b"], ["z", 3, "a"], ["a", 2, "b"]]],
                               [["z", 3, "a"], ["d", 2, "b"], ["a", 2, "b"]]), ([[]], [])],
         "grouping.batches": [([["c", "a", "b", "d", "e"], 2], [["c", "a"], ["b", "d"], ["e"]]),
                              ([[], 3], [])],
         "dispatch.waves": [([[["q", 1, "w"], ["r", 4, "w"], ["x", 2, "n"], ["z", 4, "w"]], 2],
                             {"w": [["r", "z"], ["q"]], "n": [["x"]]}), ([[], 1], {})]}),
    build_case("booking-ledger", "Repair rates.py, ledger.py and report.py. "
        "cost(hours, rate, included) charges only positive hours exceeding included. "
        "balances(rows) sums signed [account,amount] entries by account and keeps zero balances. "
        "summary(bookings, credits) starts with signed [account,amount] credits, adds costs for "
        "[account,hours,rate,included] bookings, and returns a balance for every account present.",
        {"rates": "def cost(hours, rate, included):\n    return hours * rate\n",
         "ledger": "def balances(rows):\n    return dict(rows)\n",
         "report": "def summary(bookings, credits):\n    return {}\n"},
        {"rates.cost": [([4, 15, 1], 45), ([2, 10, 2], 0), ([0, 25, 1], 0)],
         "ledger.balances": [([[["p", 4], ["q", 2], ["p", -4], ["q", -3]]], {"p": 0, "q": -1}), ([[]], {})],
         "report.summary": [([[["a", 7, 10, 3], ["a", 1, 18, 2], ["b", 4, 15, 4]],
                               [["a", -40], ["c", -5]]], {"a": 0, "b": 0, "c": -5}), ([[], []], {})]}),
    build_case("calendar-clipping", "Repair clipping.py, ranges.py and calendar_report.py. "
        "clip(start,end,lo,hi) returns a positive intersection [start,end] of two half-open ranges "
        "or [] for no intersection. merge(spans) sorts and merges overlap or touch, ignoring empty "
        "and reversed ranges. free(spans,lo,hi) returns sorted [start,end] gaps in [lo,hi).",
        {"clipping": "def clip(start, end, lo, hi):\n    return [start, end]\n",
         "ranges": "def merge(spans):\n    return sorted(spans)\n",
         "calendar_report": "def free(spans, lo, hi):\n    return [[lo, hi]]\n"},
        {"clipping.clip": [([1, 6, 4, 9], [4, 6]), ([1, 4, 4, 8], []), ([7, 2, 0, 9], [])],
         "ranges.merge": [([[[6, 9], [1, 3], [3, 7], [12, 14], [11, 11], [10, 0]]],
                           [[1, 9], [12, 14]]), ([[]], [])],
         "calendar_report.free": [([[[9, 12], [-3, 2], [5, 7], [4, 6]], 0, 10], [[2, 4], [7, 9]]),
                                  ([[], 0, 0], []), ([[], 2, 8], [[2, 8]])]}),
    build_case("event-digest", "Repair normalize.py, records.py and digest.py. "
        "key(text) trims, lowercases, and joins whitespace-separated words with one hyphen. "
        "latest(rows) returns rows [name,time,status] keyed by normalized name, preferring newer "
        "timestamps and the last row on ties. counts(rows) counts statuses across only the winning rows.",
        {"normalize": "def key(text):\n    return text.lower()\n",
         "records": "def latest(rows):\n    return {row[0]: row for row in rows}\n",
         "digest": "def counts(rows):\n    return {row[2]: 1 for row in rows}\n"},
        {"normalize.key": [(["  Build \t PLAN "], "build-plan"), (["\t\n"], "")],
         "records.latest": [([[["P", 3, "done"], [" p ", 1, "new"], ["Q", 2, "done"], ["p", 3, "ready"]]],
                             {"p": ["p", 3, "ready"], "q": ["Q", 2, "done"]}), ([[]], {})],
         "digest.counts": [([[["b", 4, "done"], ["B", 3, "stale"], ["a", 1, "done"], ["z", 1, "ready"]]],
                            {"done": 2, "ready": 1}), ([[]], {})]}),
    build_case("threshold-alerts", "Repair smoothing.py, streaking.py and alerts.py. "
        "sums(values,width) gives one sum per consecutive full window. "
        "runs(flags,length) returns start indices of maximal true streaks of at least length. "
        "alert(values,width,threshold,length) finds qualifying streaks of full sums >= threshold. "
        "Return the original zero-based window start indices. Width and length are positive.",
        {"smoothing": "def sums(values, width):\n    return [sum(values)]\n",
         "streaking": "def runs(flags, length):\n    return [i for i, flag in enumerate(flags) if flag]\n",
         "alerts": "def alert(values, width, threshold, length):\n    return []\n"},
        {"smoothing.sums": [([[1, 2, 4, 0], 2], [3, 6, 4]), ([[2], 3], [])],
         "streaking.runs": [([[True, True, False, True, False, True, True, True], 2], [0, 5]),
                            ([[False, True], 1], [1]), ([[], 1], [])],
         "alerts.alert": [([[3, 4, 2, 0, 0, 3, 4, 4], 2, 6, 2], [0, 5]),
                          ([[4, 4, 0, 4, 4], 1, 4, 2], [0, 3]), ([[3], 4, 2, 1], [])]}),
    build_case("regional-routing", "Repair zones.py, shipping_cost.py and shipments.py. "
        "zone(code) uppercases trimmed region codes and maps NA or US to north, EU to europe, "
        "everything else to other. cost(region,weight) charges base north=4, europe=7, other=10 "
        "plus 2 per unit above 3. totals(rows) aggregates shipping by canonical region for [code,weight] rows.",
        {"zones": "def zone(code):\n    return code.upper()\n",
         "shipping_cost": "def cost(region, weight):\n    return weight * 2\n",
         "shipments": "def totals(rows):\n    return dict(rows)\n"},
        {"zones.zone": [([" na "], "north"), (["Us"], "north"), (["eu"], "europe"), (["N"], "other")],
         "shipping_cost.cost": [(["north", 0], 4), (["europe", 5], 11), (["other", 3], 10)],
         "shipments.totals": [([[["eu", 6], [" US ", 2], ["na", 7], ["au", 3], ["EU", 0]]],
                               {"europe": 20, "north": 16, "other": 10}), ([[]], {})]}),
    build_case("tiered-checkout", "Repair coupons.py, currency.py and checkout.py. "
        "rate(units) returns 0 below 3 units, 10 for 3 through 5, otherwise 25. "
        "deduct(cents,pct) first floors the discount amount (cents * pct / 100) to whole cents, "
        "then subtracts that integer discount from cents. "
        "total(rows) sums discounted [unit_cents,quantity] line totals using the discount rate for "
        "the entire cart's quantity. Compute rounding per line.",
        {"coupons": "def rate(units):\n    return 10\n",
         "currency": "def deduct(cents, pct):\n    return cents - pct\n",
         "checkout": "def total(rows):\n    return sum(price for price, count in rows)\n"},
        {"coupons.rate": [([0], 0), ([2], 0), ([3], 10), ([5], 10), ([6], 25)],
         "currency.deduct": [([19, 10], 18), ([1, 25], 1), ([400, 25], 300)],
         "checkout.total": [([[ [19, 2], [19, 1] ]], 53), ([[[11, 4], [9, 2]]], 47), ([[]], 0)]}),
]
