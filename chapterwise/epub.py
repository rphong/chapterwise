"""Read an EPUB (a .epub zip or an unpacked folder) into numbered chapters of plain paragraphs.

The output of `ingest` is private: it is the book's text. Write it outside this repository.
"""
from __future__ import annotations

import hashlib
import json
import posixpath
import re
import zipfile
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree as ET

NS = {
    "c": "urn:oasis:names:tc:opendocument:xmlns:container",
    "opf": "http://www.idpf.org/2007/opf",
}
# "Chapter 250 - Title", "Chapter 1430 (END) - Title", "Chapter 1051 Title" (no separator).
TITLE_RE = re.compile(r"^\s*Chapter\s+(\d+)\s*(?:\(?END\)?)?\s*(?:[-:–—]\s*)?(.*)$", re.I)  # prose-lint: allow
# Credit lines and scraper watermarks, not story text.
BOILERPLATE_RE = re.compile(
    r"^\s*(translator|editor|proofreader)\s*:|novel\s*bin|novelbin|webnovel\.com|freewebnovel|"
    r"lightnovelpub|readlightnovel",
    re.I,
)


@dataclass
class Chapter:
    number: int
    title: str
    paragraphs: list[str]
    source: str  # path of the xhtml inside the epub

    def text(self) -> str:
        return f"Chapter {self.number}: {self.title}\n\n" + "\n\n".join(self.paragraphs) + "\n"


class _Book:
    """Uniform read access to a zipped or unpacked EPUB."""

    def __init__(self, path: Path):
        self.path = path
        self.zip = None if path.is_dir() else zipfile.ZipFile(path)

    def read(self, name: str) -> bytes:
        if self.zip is not None:
            return self.zip.read(name)
        return (self.path / name).read_bytes()


class _Xhtml(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title = ""
        self.h1 = ""
        self.paragraphs: list[str] = []
        self._stack: list[str] = []
        self._buf: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in ("p", "title", "h1"):
            self._stack.append(tag)
            self._buf = []
        elif tag == "br" and self._stack:
            self._buf.append(" ")

    def handle_endtag(self, tag):
        if self._stack and self._stack[-1] == tag:
            self._stack.pop()
            text = re.sub(r"\s+", " ", "".join(self._buf)).strip()
            if tag == "p" and text:
                self.paragraphs.append(text)
            elif tag == "title":
                self.title = text
            elif tag == "h1":
                self.h1 = text

    def handle_data(self, data):
        if self._stack:
            self._buf.append(data)


def _spine(book: _Book) -> list[str]:
    container = ET.fromstring(book.read("META-INF/container.xml"))
    rootfile = container.find(".//c:rootfile", NS)
    if rootfile is None:
        raise ValueError("META-INF/container.xml names no rootfile")
    opf_path = rootfile.attrib["full-path"]
    opf = ET.fromstring(book.read(opf_path))
    base = posixpath.dirname(opf_path)
    manifest = {i.attrib["id"]: i.attrib["href"] for i in opf.findall(".//opf:manifest/opf:item", NS)}
    hrefs = [manifest[r.attrib["idref"]] for r in opf.findall(".//opf:spine/opf:itemref", NS)]
    return [posixpath.normpath(posixpath.join(base, h)) for h in hrefs]


def read_chapters(path: str | Path) -> tuple[list[Chapter], list[str]]:
    """Return (chapters in spine order, spine items skipped because they carry no chapter number)."""
    book = _Book(Path(path))
    chapters, skipped = [], []
    for item in _spine(book):
        parser = _Xhtml()
        parser.feed(book.read(item).decode("utf-8", "replace"))
        heading = parser.h1 or parser.title
        m = TITLE_RE.match(heading)
        if not m:
            skipped.append(item)
            continue
        number = int(m.group(1))
        title = (m.group(2) or "").strip()
        title = re.sub(rf"^{number}\s+", "", title)  # "<number> <title>" -> "<title>"
        paragraphs = [p for p in parser.paragraphs if not BOILERPLATE_RE.search(p)]
        chapters.append(Chapter(number, title or f"Chapter {number}", paragraphs, item))
    return chapters, skipped


def ingest(epub: str | Path, out_dir: str | Path) -> dict:
    """Write one plain-text file per chapter plus index.json into out_dir (a private folder)."""
    chapters, skipped = read_chapters(epub)
    if not chapters:
        raise SystemExit(f"no numbered chapters found in {epub}")
    numbers = [c.number for c in chapters]
    dupes = sorted({n for n in numbers if numbers.count(n) > 1})
    if dupes:
        raise SystemExit(f"duplicate chapter numbers: {dupes[:20]}")
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    index = []
    for c in chapters:
        text = c.text()
        (out / f"c{c.number:04d}.txt").write_text(text, encoding="utf-8", newline="\n")
        index.append({
            "chapter": c.number,
            "title": c.title,
            "paragraphs": len(c.paragraphs),
            "words": len(text.split()),
            "sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
            "source": c.source,
        })
    lo, hi = min(numbers), max(numbers)
    missing = sorted(set(range(lo, hi + 1)) - set(numbers))
    summary = {
        "chapters": len(chapters),
        "first": lo,
        "last": hi,
        "missing_in_range": missing,
        "skipped_spine_items": skipped,
        "empty_chapters": [c.number for c in chapters if not c.paragraphs],
    }
    (out / "index.json").write_text(
        json.dumps({"summary": summary, "chapters": index}, ensure_ascii=False, indent=1),
        encoding="utf-8", newline="\n",
    )
    return summary
