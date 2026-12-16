"""The spoiler audit on what readers see (tools/spoiler_audit.py and chapterwise/spoilers.py).

Link markup is rendered at each file's chapter before the rules run, lore is read block by block, a title that opens
a sentence is read with its name, and check, publish, publish-recap and merge-entity run the audit. The book is a few
made-up chapters; no real text. Run: python -m unittest discover -s tests
"""
import contextlib
import io
import json
import re
import shutil
import tempfile
import unittest
from pathlib import Path

from chapterwise import model, spoilers
from chapterwise.__main__ import main

audit = spoilers.tool()
ROOT = Path(__file__).resolve().parent
MINI = ROOT / "fixtures" / "mini"
WITHHELD = "[withheld: past the reader's ceiling]"

# Made-up words. Each pair of names is kept apart until the chapter a test needs: "Olkin Tarsh" first stands together
# in chapter 6, "Vey Morrow" in chapter 5, "Brevant Ilsa" (a title before a name) in chapter 6. "Corwen" is first
# used in chapter 5. "brevant", "when", "an" and "old" are ordinary words: the book sets them in lower case.
BOOK = {
    1: "Chapter 1: Grey Morning\n\nOlkin rode north with Tarsh, and Vey rode out with Morrow while they sang. The "
       "brevant watched them go. Ilsa kept the mill and Mossbeard slept by the well, and when the bells rang at the "
       "gate nobody moved. They found the hermit, who spoke of old roads and sang the Old Song, an old tune.",
    2: "Chapter 2: The Mill\n\nIlsa met Olkin at the mill. Mossbeard woke when the cart came. Tarsh and Vey argued.",
    3: "Chapter 3: Rain\n\nMorrow walked to the well with Ilsa. The brevant spoke again.",
    4: "Chapter 4: Night\n\nMossbeard told a tale by the well. The hermit listened.",
    # A paragraph that ends without a stop, then one that opens with "When": in the joined text "When Ilsa" follows a
    # lower-case word, but it opens a paragraph, and the heading of chapter 6 sets it after a colon. Neither is a
    # title.
    5: "Chapter 5: Bells\n\nThe bells rang\n\nWhen Ilsa came, nobody spoke. Mossbeard was Corwen all along. Corwen "
       "smiled, and Corwen left. They met Vey Morrow at the gate.",
    6: "Chapter 6: When Ilsa Wept\n\nThey knelt before Brevant Ilsa, and Ilsa read An Old Song aloud. Olkin Tarsh "
       "rode home.",
}
CEILING = 4

# The series' chapters as Names reads them: who is introduced when, and a rename in chapter 5.
DOCS = [
    {"chapter": 1, "entities": [{"id": i, "type": "character", "name": n} for i, n in (
        ("olkin", "Olkin"), ("tarsh", "Tarsh"), ("vey", "Vey Morrow"), ("mossbeard", "Mossbeard"), ("ilsa", "Ilsa"))],
     "facts": []},
    {"chapter": 5, "entities": [],
     "facts": [{"id": "c0005-01", "about": "mossbeard", "text": "He was Corwen.", "slot": "name", "alias": "Corwen"}]},
]


class Base(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)
        self.sources = self.dir / "sources"
        (self.sources / "text").mkdir(parents=True)
        for n, text in BOOK.items():
            (self.sources / "text" / f"c{n:04d}.txt").write_text(text, encoding="utf-8")
        (self.sources / "reader.json").write_text(json.dumps({"ceiling": CEILING}), encoding="utf-8")
        self.book = audit.Book(self.sources)
        self.names = audit.Names(DOCS)

    def flags(self, text, limit, names=None, path="data/lotm/chapters/c0003.json"):
        shown = audit.render(text, limit, names) if names is not None else text
        flags, _ = audit.scan_units(self.book, [audit.Unit(path, 1, shown, limit, "file")])
        return {(kind, key) for (_, kind, key) in flags}

    def printed(self, flags_dict):
        return "\n".join(audit.describe(self.book, r) for r in flags_dict.values())


class Rendering(Base):
    def test_a_phrase_split_by_a_labelled_link_is_flagged_once_rendered(self):
        line = '      "text": "At dawn [[olkin|Olkin]] Tarsh rode out.",'
        self.assertEqual(self.flags(line, 3), set(), "as written, the link's brackets split the phrase")
        self.assertEqual(self.flags(line, 3, self.names), {("phrase", "Olkin Tarsh")})
        self.assertEqual(self.flags(line, 6, self.names), set())

    def test_a_bare_link_shows_the_entitys_name_at_the_files_chapter(self):
        line = '      "text": "they found [[vey]] at the mill.",'
        self.assertEqual(self.flags(line, 3), set())
        self.assertEqual(audit.render(line, 3, self.names), '      "text": "they found Vey Morrow at the mill.",')
        self.assertEqual(self.flags(line, 3, self.names), {("phrase", "Vey Morrow")},
                         "the name the link shows is a pairing the book first makes in chapter 5")
        flags, _ = audit.scan_units(self.book, [audit.Unit("c0003.json", 1, audit.render(line, 3, self.names), 3,
                                                            "file")])
        shown = self.printed(flags)
        self.assertIn(f"c0003.json:1  phrase  {WITHHELD}", shown)
        self.assertNotIn("Morrow", shown, "chapter 5 is past the reader's ceiling: the key is never printed")

    def test_a_bare_link_before_a_rename_shows_the_old_name(self):
        line = '      "text": "[[mossbeard]] waits by the well.",'
        self.assertEqual((self.names.shown("mossbeard", 4), self.names.shown("mossbeard", 5)), ("Mossbeard", "Corwen"))
        self.assertEqual(self.flags(line, 3, self.names), set(), "in chapter 3 the link shows Mossbeard")
        self.assertEqual(self.flags(line, 5, self.names), set(), "in chapter 5 it shows Corwen, whom the reader has met")
        # The control: showing the later name in chapter 3, as a renderer that ignored the chapter would, is a leak.
        self.assertEqual(self.flags('      "text": "Corwen waits by the well.",', 3), {("name", "corwen")})

    def test_a_link_target_id_is_not_read_as_text(self):
        line = '      "text": "The hermit [[corwen-mill|sang]] again.",'
        self.assertEqual(self.flags(line, 3), {("name", "corwen")}, "as written, the id holds a later name")
        self.assertEqual(self.flags(line, 3, self.names), set(), "the reader sees the label, not the id")
        # A link to an entity the reader has not met shows its id, so that link is read as an id.
        unmet = '      "text": "The hermit met [[corwen-mill]] again.",'
        self.assertEqual(audit.render(unmet, 3, self.names), unmet)
        self.assertEqual(self.flags(unmet, 3, self.names), {("name", "corwen")})

    def test_names_follow_build_view(self):
        docs = [
            {"chapter": 1, "entities": [{"id": "a", "name": "Ash"}], "facts": []},
            {"chapter": 2, "missing": True, "entities": [{"id": "a", "name": "Placeholder"}], "facts": []},
            {"chapter": 3, "entities": [], "facts": [
                {"about": "a", "slot": "name", "alias": "ASH!"},  # the same name once case and marks are dropped
                {"about": "a", "alias": "Ashen"},  # an alias without slot "name" does not rename
                {"about": "a", "slot": "name", "alias": "Ashen Vale"},
                {"about": "nobody", "slot": "name", "alias": "Ghost"}]},
            {"chapter": 5, "entities": [{"id": "a", "name": "Ash Again"}], "facts": []},  # introduced again
        ]
        names = audit.Names(list(reversed(docs)))
        self.assertEqual([names.shown("a", n) for n in range(6)],
                         [None, "Ash", "Ash", "Ashen Vale", "Ashen Vale", "Ash Again"])
        self.assertIsNone(names.shown("nobody", 3))
        quoted = audit.Names([{"chapter": 1, "entities": [{"id": "q", "name": 'Ilsa "Mill" Vey'}], "facts": []}])
        self.assertEqual(audit.render('"text": "[[q]] waits."', 1, quoted), '"text": "Ilsa \\"Mill\\" Vey waits."',
                         "a name goes into the JSON line as JSON holds it")


class Openers(Base):
    def test_a_title_opening_a_sentence_is_read_with_its_name(self):
        opening = '      "text": "Brevant Ilsa spoke first.",'
        self.assertEqual(self.flags(opening, 3), {("phrase", "Brevant Ilsa")},
                         "the book sets the title before the name inside a sentence first in chapter 6")
        self.assertEqual(self.flags(opening, 6), set())
        # Inside a sentence the capital also gives the title away on its own; at the start only the phrase does.
        inside = '      "text": "they knelt before Brevant Ilsa.",'
        self.assertEqual(self.flags(inside, 3), {("phrase", "Brevant Ilsa"), ("capitalised word", "Brevant")})

    def test_an_ordinary_opener_before_a_known_name_is_not_flagged(self):
        line = '      "text": "When Ilsa spoke, the bells rang.",'
        self.assertEqual(self.book.phrase_first("When Ilsa"), 5, "the trap is live: the run as a whole is late")
        self.assertIn("rang When Ilsa", self.book.big, "and in the joined text it follows a lower-case word")
        self.assertFalse(self.book.set_as_title("When Ilsa"), "a paragraph start and a heading are not titles")
        self.assertTrue(self.book.set_as_title("Brevant Ilsa"))
        self.assertEqual(self.flags(line, 3), set())

    def test_a_joining_word_is_never_read_as_a_title(self):
        line = '      "text": "An Old Song was sung.",'
        self.assertTrue(self.book.set_as_title("An Old Song"), "the book sets it after a lower-case word in chapter 6")
        self.assertEqual(self.book.phrase_first("Old Song"), 1)
        self.assertEqual(self.flags(line, 3), set(), "An is capitalised by its place; Old Song is known")


class Lore(Base):
    def article(self, early, late, compact=False):
        a = {"about": "olkin", "sections": [{"key": "road", "title": "The Road"}],
             "blocks": [{"id": "road-1", "section": "road", "from": 1, "text": early},
                        {"id": "road-2", "section": "road", "from": 5, "text": late}]}
        return json.dumps(a) + "\n" if compact else model.json_text(a)

    def lore_flags(self, text, path="data/lotm/lore/olkin.json"):
        flags, _ = audit.scan_units(self.book, audit.file_units(path, text, None, self.names))
        return flags

    def test_each_block_is_read_at_its_own_from(self):
        for compact in (False, True):
            with self.subTest(compact=compact):
                clean = self.article("[[olkin]] rides north.", "[[olkin]] meets Corwen at the gate.", compact)
                self.assertEqual(self.lore_flags(clean), {})
                early = self.article("[[olkin]] meets Corwen at the gate.", "[[olkin]] rides north.", compact)
                flags = self.lore_flags(early)
                self.assertEqual([(k[1], k[2], r["limit"], r["scope"]) for k, r in flags.items()],
                                 [("name", "corwen", 1, "block")])
                line = next(n for n, x in enumerate(early.splitlines(), 1) if "Corwen" in x)
                self.assertEqual(line, 1 if compact else 14)
                self.assertIn(f"olkin.json:{line}  name  {WITHHELD}", self.printed(flags))

    def test_a_bare_link_in_a_block_shows_the_name_at_that_block(self):
        text = self.article("[[mossbeard]] sleeps by the well.", "[[mossbeard]] was never Mossbeard.")
        self.assertEqual(self.lore_flags(text), {})
        units = {u.text.strip(): u.limit for u in audit.file_units("lore/olkin.json", text, None, self.names)}
        self.assertEqual(units['"text": "Mossbeard sleeps by the well."'], 1)
        self.assertEqual(units['"text": "Corwen was never Mossbeard."'], 5)

    def test_values_a_page_never_shows_are_not_read(self):
        a = json.loads(self.article("[[olkin]] rides north.", "[[olkin]] meets the gate."))
        a["sections"][0]["key"] = "corwen-road"
        for b in a["blocks"]:
            b.update(section="corwen-road", basis=["c0005-01"], replaces="corwen-old")
        a["blocks"][0]["id"] = "ev-corwen"
        text = model.json_text(a)
        self.assertEqual(self.lore_flags(text), {}, "block ids, section keys, basis and replaces are not shown")
        a["about"] = "corwen"
        flags = self.lore_flags(model.json_text(a))
        self.assertEqual([(k[1], k[2], r["line"], r["scope"]) for k, r in flags.items()],
                         [("name", "corwen", 2, "article")], "the article's entity id is read as written")

    def test_a_section_title_is_read_at_its_first_block(self):
        a = json.loads(self.article("[[olkin]] rides north.", "[[olkin]] meets the gate."))
        a["sections"][0]["title"] = "Corwen's Road"
        self.assertEqual({k[2] for k in self.lore_flags(model.json_text(a))}, {"corwen"})
        a["blocks"][0]["section"] = "lede"  # now the section's first block is from 5
        self.assertEqual(self.lore_flags(model.json_text(a)), {})

    def test_reviewed_rows_for_lore_paths_keep_working(self):
        text = self.article("[[olkin]] meets Corwen at the gate.", "[[olkin]] rides north.")
        row = next(iter(self.lore_flags(text, "C:/repo/data/lotm/lore/olkin.json").values()))
        for pattern, covered in (("*data/lotm/lore/*", True), ("*data/lotm/*", True), ("*data/lotm/chapters/*", False)):
            allow = [{"kind": "name", "key": "corwen", "reason": "checked", "files": [pattern]}]
            self.assertEqual(audit.allowed(row, allow), covered, pattern)

    def test_an_unreadable_article_is_an_error(self):
        for text in ("[1, 2]\n", '{"blocks": [1,\n'):
            with self.assertRaises(audit.AuditError):
                list(audit.file_units("lore/x.json", text, None, self.names))


def run(*args):
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
        code = main([str(a) for a in args])
    return code, out.getvalue()


class Commands(unittest.TestCase):
    """check --sources, publish and merge-entity over a copy of tests/fixtures/mini, with a book written for it: each
    fact's evidence quote, and two made-up names the tests plant, "Zorvath" first used in chapter 4 and "Quillon" in
    chapter 5. The reader's ceiling is 3, so neither may ever be printed."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)
        self.series = self.dir / "data" / "lotm"
        shutil.copytree(MINI, self.series)
        self.sources = self.dir / "sources"
        (self.sources / "extract").mkdir(parents=True)
        (self.sources / "text").mkdir()
        for doc in model.load_docs(self.series / "chapters"):
            for f in doc["facts"]:
                f["evidence"] = f"the {f['id']} record says so"
            model.write_json(self.sources / "extract" / model.chapter_file(doc["chapter"]), doc)
            quotes = ", and ".join(f["evidence"] for f in doc["facts"])
            late = " Zorvath came at last." if doc["chapter"] == 4 else ""
            (self.sources / "text" / f"c{doc['chapter']:04d}.txt").write_text(
                f"Chapter {doc['chapter']}\n\nWe read that {quotes}.{late}", encoding="utf-8")
        (self.sources / "text" / "c0005.txt").write_text("Chapter 5\n\nQuillon came at last.", encoding="utf-8")
        (self.sources / "reader.json").write_text(json.dumps({"ceiling": 3}), encoding="utf-8")

    def edit(self, path, old, new):
        text = path.read_text(encoding="utf-8")
        self.assertIn(old, text)
        path.write_text(text.replace(old, new, 1), encoding="utf-8")

    def test_check_runs_the_audit_over_every_kind_and_masks_late_words(self):
        code, out = run("check", "--series", self.series, "--sources", self.sources)
        self.assertEqual(code, 0, out)
        self.assertIn("sources: spoiler audit, links as the site shows them, over 4 chapter, 2 synopsis and 2 recap "
                      "file(s) and 10 lore block(s) in 2 article(s): 0 flagged", out)
        self.edit(self.series / "synopses" / "c0002.json", "thanks [[bob]] afterwards.",
                  "thanks [[bob]] afterwards. Zorvath watches.")
        self.edit(self.series / "recap" / "c0003.json", '"text": "', '"text": "Zorvath waits. ')
        self.edit(self.series / "lore" / "bob.json", "[[carol]] reports to him.",
                  "[[carol]] reports to him. Zorvath waits.")  # block from 4
        code, out = run("check", "--series", self.series, "--sources", self.sources)
        self.assertEqual(code, 1, out)
        errors = [line for line in out.splitlines() if line.startswith("ERROR: spoiler audit: ")]
        where = ["/".join(line[len("ERROR: spoiler audit: "):].split("  ")[0].rsplit("/", 2)[-2:]) for line in errors]
        self.assertEqual(sorted(where), ["recap/c0003.json:8", "synopses/c0002.json:4"],
                         "the lore block is from 4, the chapter the book first uses the name")
        self.assertTrue(all(line.endswith(f"name  {WITHHELD}") for line in errors), errors)
        self.assertNotIn("zorvath", out.lower())
        self.assertIn("lore block(s) in 2 article(s): 2 flagged (2 with the key withheld, past the reader's ceiling), "
                      "0 reviewed and allowed", out)

    def test_check_without_a_readers_ceiling_fails(self):
        (self.sources / "reader.json").unlink()
        code, out = run("check", "--series", self.series, "--sources", self.sources)
        self.assertEqual(code, 1, out)
        self.assertIn("ERROR: spoiler audit: no reader.json", out)

    def test_publish_refuses_a_flagged_chapter_and_writes_nothing(self):
        published = self.series / "chapters" / "c0004.json"
        published.unlink()
        ledger = self.series / "ledger.jsonl"
        before = ledger.read_bytes() if ledger.exists() else None
        extract = self.sources / "extract" / "c0004.json"
        self.edit(extract, "[[carol]] finds [[alice]].", "[[carol]] finds [[alice]] and Quillon.")
        code, out = run("publish", "--series", self.series, "--sources", self.sources, "--chapters", "4")
        self.assertEqual(code, 1, out)
        self.assertIn("nothing published", out)
        self.assertRegex(out, r"ERROR: spoiler audit: \S+/chapters/c0004\.json:4  name  " + re.escape(WITHHELD))
        self.assertNotIn("quillon", out.lower())
        self.assertFalse(published.exists())
        self.assertEqual(ledger.read_bytes() if ledger.exists() else None, before)
        self.edit(extract, " and Quillon.", ".")
        code, out = run("publish", "--series", self.series, "--sources", self.sources, "--chapters", "4")
        self.assertEqual(code, 0, out)
        self.assertIn("spoiler audit: 1 chapter file(s) to write, links as the site shows them: 0 error(s)", out)
        self.assertEqual(model.read_json(published), model.public_projection(model.read_json(extract)))

    def test_a_writer_does_not_write_unaudited(self):
        (self.sources / "reader.json").unlink()
        (self.series / "chapters" / "c0004.json").unlink()
        code, out = run("publish", "--series", self.series, "--sources", self.sources, "--chapters", "4")
        self.assertEqual(code, 1, out)
        self.assertIn("nothing is written unaudited", out)
        self.assertFalse((self.series / "chapters" / "c0004.json").exists())

    def test_merge_entity_writes_all_or_nothing(self):
        # Two ids for the masked man: the merge rewrites extract 3 and synopsis 4. Extract 3 also holds a late name,
        # so the merge is refused and neither file changes.
        ex3 = self.sources / "extract" / "c0003.json"
        doc = model.read_json(ex3)
        doc["entities"].append({"id": "mask", "type": "character", "name": "The Mask"})
        doc["facts"].append({"id": "c0003-09", "about": "mask", "text": "[[mask]] meets Zorvath.",
                             "evidence": "the c0003-01 record says so"})
        model.write_json(ex3, doc)
        syn = self.series / "synopses" / "c0004.json"
        self.edit(syn, '"text": "', '"text": "[[mask]] is seen. ')
        files = sorted((self.sources / "extract").glob("*.json")) + [syn]
        before = {p: p.read_bytes() for p in files}
        code, out = run("merge-entity", "--sources", self.sources, "--series", self.series, "masked-man", "mask")
        self.assertEqual(code, 1, out)
        self.assertIn("nothing merged: no file written", out)
        self.assertRegex(out, r"ERROR: spoiler audit: \S+/chapters/c0003\.json:\d+  name  ")
        self.assertNotIn("zorvath", out.lower())
        self.assertEqual({p: p.read_bytes() for p in files}, before)
        self.assertFalse((self.series / "ledger.jsonl").exists())
        self.edit(ex3, "[[mask]] meets Zorvath.", "[[mask]] meets nobody.")
        code, out = run("merge-entity", "--sources", self.sources, "--series", self.series, "masked-man", "mask")
        self.assertEqual(code, 0, out)
        self.assertIn("[[masked-man]] is seen.", syn.read_text(encoding="utf-8"))
        self.assertNotIn("[[mask]]", model.read_json(ex3)["facts"][-1]["text"])
        self.assertEqual(len((self.series / "ledger.jsonl").read_text(encoding="utf-8").splitlines()), 1)


if __name__ == "__main__":
    unittest.main()
