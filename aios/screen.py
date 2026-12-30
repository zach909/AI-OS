"""Show an expert's words as they arrive, without the action markup."""

import re

OPENERS = ("<save", "<add", "<open", "<delete", "<look")
TAG = re.compile(r'<(save|add|open|delete|look)\s+(?:name|what)="[^"\n]*"\s*(/?)>')


def clean(text):
    """Drop control characters so output cannot drive the terminal."""
    return "".join(c for c in text if c in "\n\t" or c.isprintable())


class Filter:
    def __init__(self, write):
        self.write = write
        self.buffer = ""
        self.closer = None  # set while inside a <save> or <add> block

    def feed(self, piece):
        self.buffer += piece
        while self.buffer:
            if self.closer:
                end = self.buffer.find(self.closer)
                if end < 0:
                    self.buffer = self.buffer[-len(self.closer):]
                    return
                self.buffer = self.buffer[end + len(self.closer):]
                self.closer = None
                continue
            start = self.buffer.find("<")
            if start < 0:
                self._out(self.buffer)
                self.buffer = ""
                return
            self._out(self.buffer[:start])
            self.buffer = self.buffer[start:]
            tag = TAG.match(self.buffer)
            if tag:
                verb, slash = tag.groups()
                if verb in ("save", "add") and not slash:
                    self.closer = f"</{verb}>"
                self.buffer = self.buffer[tag.end():]
            elif self._could_be_tag():
                return
            else:
                self._out("<")
                self.buffer = self.buffer[1:]

    def _could_be_tag(self):
        if "\n" in self.buffer or ">" in self.buffer or len(self.buffer) > 250:
            return False
        return any(o.startswith(self.buffer) or self.buffer.startswith(o) for o in OPENERS)

    def end(self):
        if not self.closer:
            self._out(self.buffer)
        self.buffer, self.closer = "", None

    def _out(self, text):
        if text:
            self.write(clean(text))
