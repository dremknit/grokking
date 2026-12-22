from training.regenerate import transition_window, size_table


def test_transition_window():
    rows = [{"step": s, "test_acc": 0.01 if s < 8000 else (0.5 if s < 9000 else 1.0)} for s in range(0, 20001, 10)]
    lo, hi = transition_window(rows)
    assert lo <= 7990 - 0 and hi >= 9000
    assert lo % 10 == 0 and hi % 10 == 0 and hi - lo < 6000


def test_transition_window_none_when_never():
    assert transition_window([{"step": s, "test_acc": 0.01} for s in range(0, 1000, 10)]) is None


def test_size_table_budget():
    text, total, ok = size_table({"a": {"hero.bin": 10_000_000}, "b": {"x.bin": 6_000_000}}, budget=15_000_000)
    assert total == 16_000_000 and not ok and "hero.bin" in text
