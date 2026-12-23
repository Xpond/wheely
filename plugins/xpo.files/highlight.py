"""Colour files' first lines for Qt's StyledText. A line of stdin asks, as JSON: [number, path, lines].
A line of stdout answers: that number, a space, the markup."""
from fnmatch import fnmatchcase
import json
import os
import re
import select

from pygments import format
from pygments.formatters import HtmlFormatter
from pygments.lexers import find_lexer_class, get_lexer_for_filename
from pygments.lexers._mapping import LEXERS
from pygments.lexers.special import TextLexer

# Unbuffered, so select() sees a request that waits.
requests = open(0, "rb", buffering=0)


# Pygments' own choice by file name, without compiling all of its ~900 name patterns: a plain
# *.ext is a suffix test. An exact name beats a pattern, then the higher priority.
def lexer_for(name):
    found = [(cls.priority + ("*" not in glob) * 0.5, cls.__name__, cls)
             for _, lexer, _, globs, _ in LEXERS.values() for glob in globs
             if (name.endswith(glob[1:]) if glob.startswith("*.") and not any(c in glob[2:] for c in "*?[")
                 else fnmatchcase(name, glob))
             for cls in [find_lexer_class(lexer)]]
    return max(found)[2](stripnl=False) if found else TextLexer(stripnl=False)


def first_tokens(lexer, src, lines):
    # Keep lookahead past the cut for comments and heredocs; stop consuming tokens at the cut.
    # The cut keeps the break after its last line, for the strip below to take rather than a blank line.
    body = src.removeprefix("\ufeff")
    parts = body.split("\n", lines)
    prefix = "\n".join(parts[:lines]) + "\n" * (len(parts) > lines)
    left = len(prefix)
    for token, text in lexer.get_tokens(src):
        yield token, text[:left]
        left -= len(text)
        # With a request waiting, this file is no longer the one shown.
        if left <= 0 or select.select([requests], [], [], 0)[0]:
            break


# The same rules as FilesIndex.styledCode(), which shows the file until this answers.
space = re.compile("[\t\x0b\x0c \xa0\u1680\u2000-\u200a\u202f\u205f\u3000]")
closers = []


def styled(piece):
    if piece == "</span>":
        return closers.pop()
    if piece.startswith("<span"):
        color = re.search(r"color: (#\w+)", piece)
        opened, closer = ('<font color="%s">' % color.group(1), "</font>") if color else ("", "")
        for word, tag in (("bold", "b"), ("italic", "i")):
            if word in piece:
                opened, closer = opened + "<%s>" % tag, "</%s>" % tag + closer
        closers.append(closer)
        return opened
    piece = piece.replace("\n", "<br>")
    # Qt reads &#133; as an ellipsis; another glyphless control keeps NEL's box.
    piece = piece.replace("\x85", "\x80")
    return space.sub(lambda m: "&#%d;" % ord(m.group()), piece)


def coloured(path, lines):
    # A row a line, as FilesIndex.drawnText() has it.
    src = re.sub("[\r\u2028\u2029\ufdd0\ufdd1]", " ", open(path, errors="replace", newline="").read().replace("\r\n", "\n"))
    try:
        lexer = lexer_for(os.path.basename(path))
    except Exception:
        # pygments' table changed shape: its own, slower lookup. Failing that, the preview stays plain.
        lexer = get_lexer_for_filename(path, stripnl=False)
    html = format(first_tokens(lexer, src, lines), HtmlFormatter(nowrap=True, noclasses=True, style="one-dark"))
    return "".join(map(styled, re.split("(<[^>]*>)", html.removesuffix("\n"))))


for request in requests:
    asked, path, lines = json.loads(request)
    try:
        html = coloured(path, lines)
    except Exception:
        html = ""  # This file stays plain.
    print(asked, html, flush=True)
