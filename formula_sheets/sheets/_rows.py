"""Tiny helpers so the sheet files read like a table."""


def F(name, f, note="", key=False):
    """One row: name, LaTeX formula (or 'TEXT:...' for plain text), note. key=True highlights it."""
    return {"name": name, "f": f, "note": note, "key": key}


def K(name, f, note=""):
    """A highlighted (most-asked) row."""
    return F(name, f, note, key=True)


def T(name, text, note="", key=False):
    """A row whose middle column is plain text (may contain $math$)."""
    return F(name, "TEXT:" + text, note, key)


def S(title):
    """Sub-heading inside a chapter."""
    return {"sub": title}
