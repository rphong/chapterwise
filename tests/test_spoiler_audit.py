"""The source audit: a tiny made-up book, and files that do and do not run ahead of it."""
import importlib.util
import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("spoiler_audit", ROOT / "tools" / "spoiler_audit.py")
audit = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(audit)

BOOK = {
    1: "Alice walked to the tower in the rain, and then a man waited behind the window. A scarlet door stood open. "
       "Rain fell. Rain again. Rain forever.",
    2: "Alice met Bobby at the Scarlet gate. They spoke of the Door and of the tower. Then the Gates opened.",
    3: "Bobby and Alice read by the window.",
    4: "A stranger named Derek arrived. Alice greeted Derek at the door, and Derek bowed.",
    5: "Then Carol came. Sowing began. Alice asked Carol about the Tower card, and the Tower meant ruin.",
    6: "Carol found the Scarlet Door. Behind Alice stood Carol. Both Bobbys laughed at the Scarlet Door, "
       "and Carol lit a lantern. Carol called it the Rain, near the Gate.",
}
CEILING = 4
WITHHELD = "[withheld: past the reader's ceiling]"


class Case(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)
        self.sources = self.dir / "sources"
        (self.sources / "text").mkdir(parents=True)
        for n, text in BOOK.items():
            (self.sources / "text" / f"c{n:04d}.txt").write_text(text, encoding="utf-8")
        (self.sources / "reader.json").write_text(json.dumps({"ceiling": CEILING}), encoding="utf-8")

    def write(self, name, text):
        p = self.dir / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
        return p

    def run_scan(self, files, series=None, allow=()):
        book = audit.Book(self.sources)
        flags, stats = audit.scan(book, files, series)
        lines, failing = audit.report(book, flags, stats, 0, "test", list(allow))
        return flags, stats, "\n".join(lines), failing

    def kinds(self, flags):
        return {(kind, key) for (_, kind, key) in flags}

    def test_names_are_placed_by_where_the_book_first_uses_them(self):
        f = self.write("page.js", 'const a = "Bobby";\nconst b = "Derek";\nconst c = "Carol";\nconst d = "lantern";\n')
        flags, stats, text, failing = self.run_scan([(f, 3)])
        self.assertEqual(self.kinds(flags), {("name", "derek"), ("name", "carol")})
        self.assertEqual(failing, 2)
        self.assertEqual(stats["late_common"], 1, "lantern is an ordinary word: counted, not flagged")
        self.assertIn('"derek"  first in the book at chapter 4', text, "inside the ceiling: shown")
        self.assertNotIn("carol", text.lower(), "past the ceiling: never printed")
        self.assertIn(f"page.js:3  name  {WITHHELD}", text, "the withheld row says where to look, and no more")

    def test_the_same_file_is_clean_for_a_reader_who_got_there(self):
        f = self.write("page.js", 'const a = "Bobby";\nconst b = "Derek";\nconst c = "Carol";\n')
        flags, _, _, failing = self.run_scan([(f, 6)])
        self.assertEqual(flags, {})
        self.assertEqual(failing, 0)

    def test_phrases_and_capitalised_words_made_of_known_words(self):
        f = self.write("notes.md", "Open the Scarlet Door now.\nShe drew the Tower again.\nA scarlet door, a tower.\n")
        flags, _, text, failing = self.run_scan([(f, 3)])
        self.assertEqual(self.kinds(flags), {("phrase", "Scarlet Door"), ("capitalised word", "Tower")})
        self.assertEqual(failing, 2)
        self.assertNotIn("Scarlet", text)
        self.assertNotIn("Tower", text)
        later, _, _, _ = self.run_scan([(f, 6)])
        self.assertEqual(later, {})

    def test_a_capital_that_only_opens_a_sentence_is_not_a_name(self):
        opening = self.write("a.md", "Behind Alice there is fog.\n")
        flags, _, _, _ = self.run_scan([(opening, 3)])
        self.assertEqual(flags, {})
        inside = self.write("b.md", "It was Behind Alice again.\n")
        flags, _, _, _ = self.run_scan([(inside, 3)])
        self.assertEqual(self.kinds(flags), {("capitalised word", "Behind"), ("phrase", "Behind Alice")})

    def test_plurals_of_known_words_and_rare_lower_case_words_pass(self):
        f = self.write("a.md", "the Bobbys came, sowing discord.\n")
        flags, stats, _, _ = self.run_scan([(f, 3)])
        self.assertEqual(flags, {})
        self.assertEqual(stats["plain"], 2)
        h = self.write("c.md", "They stood at the Gate.\n")
        flags, _, _, _ = self.run_scan([(h, 3)])
        self.assertEqual(flags, {}, "the reader has met 'the Gates', so 'the Gate' is not news")
        g = self.write("b.md", "It is Sowing again.\n")
        flags, _, text, _ = self.run_scan([(g, 3)])
        self.assertEqual(self.kinds(flags), {("name", "sowing")}, "capitalised, it is read as a name")
        self.assertNotIn("sowing", text.lower())

    def test_a_word_the_reader_has_often_met_capitalised_is_not_news(self):
        f = self.write("a.md", "They met the Rain at dusk, near the Tower.\n")
        flags, _, _, _ = self.run_scan([(f, 3)])
        self.assertEqual(self.kinds(flags), {("capitalised word", "Tower")},
                         "Rain opened three sentences in chapter 1; Tower was never capitalised by chapter 3")

    def test_lower_case_is_plain_english_unless_it_sits_in_an_id(self):
        prose = self.write("a.md", "we heard carol sing\n")
        flags, _, _, _ = self.run_scan([(prose, 3)])
        self.assertEqual(flags, {})
        for name, text in (("b.json", '{"about": "carol"}\n'), ("c.md", "see [[carol-singer]]\n"),
                           ("d.js", "const carolSinger = 1;\n")):
            flags, _, shown, _ = self.run_scan([(self.write(name, text), 3)])
            self.assertEqual(self.kinds(flags), {("name", "carol")}, name)
            self.assertNotIn("carol", shown.lower().replace(name, ""))

    def test_the_books_own_title_author_and_id_are_exempt(self):
        f = self.write("readme.md", "the book Tower Tales by Carol Writes lives in data/derek\n")
        flags, _, _, _ = self.run_scan([(f, 3)])
        self.assertEqual(self.kinds(flags), {("capitalised word", "Tower"), ("name", "carol"), ("name", "derek")})
        self.write("series/series.json", json.dumps({"id": "derek", "title": "Tower Tales", "author": "Carol Writes"}))
        flags, _, _, _ = self.run_scan([(f, 3)], audit.Series(self.dir / "series"))
        self.assertEqual(flags, {})
        loose = self.write("loose.md", "They drew the Tower and met Carol.\n")
        flags, _, _, _ = self.run_scan([(loose, 3)], audit.Series(self.dir / "series"))
        self.assertEqual(self.kinds(flags), {("capitalised word", "Tower"), ("name", "carol")},
                         "outside the exact title, its words are checked as usual")
        with self.assertRaises(audit.AuditError):
            audit.Series(self.dir / "nowhere")

    def test_per_chapter_takes_each_limit_from_the_file_name(self):
        self.write("data/chapters/c0002.json", json.dumps({"text": "Derek waits"}))
        self.write("data/chapters/c0004.json", json.dumps({"text": "Derek waits"}))
        self.write("data/series.json", json.dumps({"title": "Derek"}))
        files, skipped = audit.collect([self.dir / "data"], True, None)
        self.assertEqual([(f.name, n) for f, n in files], [("c0002.json", 2), ("c0004.json", 4)])
        self.assertEqual(skipped, 1)
        flags, _, _, _ = self.run_scan(files)
        self.assertEqual([(Path(p).name, k, key) for (p, k, key) in flags], [("c0002.json", "name", "derek")])

    def test_reviewed_rows_pass_only_where_they_were_reviewed(self):
        f = self.write("page.js", 'const b = "Derek";\nconst c = "Carol";\n')
        derek = {"kind": "name", "key": "derek", "reason": "checked by hand"}
        carol_md = {"kind": "name", "key": "carol", "reason": "a font name", "files": ["*.md"]}
        carol_js = {"kind": "name", "key": "carol", "reason": "a font name", "files": ["*.js"]}
        _, _, text, failing = self.run_scan([(f, 3)], allow=[derek, carol_md])
        self.assertEqual(failing, 1, "the pattern does not cover this file")
        self.assertIn(f"page.js:2  name  {WITHHELD}", text)
        _, _, text, failing = self.run_scan([(f, 3)], allow=[derek, carol_js])
        self.assertEqual(failing, 0)
        self.assertIn("reviewed and allowed: 2", text)
        self.assertNotIn("carol", text.lower())
        bad = self.write("allow.json", json.dumps([{"kind": "name", "key": "derek"}]))
        with self.assertRaises(audit.AuditError):
            audit.load_allow(bad)

    def test_unusable_input_fails_loudly(self):
        (self.sources / "text" / "c0003.txt").unlink()
        with self.assertRaises(audit.AuditError):
            audit.Book(self.sources)
        (self.sources / "text" / "c0003.txt").write_text(BOOK[3], encoding="utf-8")
        for bad in ({}, {"ceiling": None}, {"ceiling": True}, {"ceiling": 99}, {"ceiling": "4"}):
            (self.sources / "reader.json").write_text(json.dumps(bad), encoding="utf-8")
            with self.assertRaises(audit.AuditError, msg=str(bad)):
                audit.Book(self.sources)
        with self.assertRaises(audit.AuditError):
            audit.collect([self.dir / "nowhere"], False, 3)

    def test_the_control_holds_and_can_fail(self):
        book = audit.Book(self.sources)
        lines, held = audit.control(book, 3)
        self.assertTrue(held, "\n".join(lines))
        self.assertEqual(lines[-1], "control: 5 of 5 expectation(s) held")
        self.assertNotIn("carol", "\n".join(lines).lower())
        real = audit.scan
        audit.scan = lambda book, files, series=None: ({}, real(book, files, series)[1])  # an audit that sees nothing
        try:
            lines, held = audit.control(book, 3)
        finally:
            audit.scan = real
        self.assertFalse(held)
        self.assertEqual(lines[-1], "control: 1 of 5 expectation(s) held")

    def test_exit_codes(self):
        bad = self.write("page.js", 'const c = "Carol";\n')
        good = self.write("ok.js", 'const a = "Alice";\n')
        src = str(self.sources)
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            self.assertEqual(audit.main(["--sources", src, "--through", "3", str(bad)]), 1)
            self.assertEqual(audit.main(["--sources", src, "--through", "3", str(good)]), 0)
            self.assertEqual(audit.main(["--sources", src, "--through", "3", "--control"]), 0)
            self.assertEqual(audit.main(["--sources", str(self.dir / "none"), "--through", "3", str(good)]), 2)
            self.assertEqual(audit.main(["--sources", src, "--through", "3"]), 2)
            self.assertEqual(audit.main(["--sources", src, "--through", "3", "--allow", str(self.dir / "no.json"),
                                         str(bad)]), 2)
            (self.sources / "audit-allow.json").write_text(
                json.dumps([{"kind": "name", "key": "carol", "reason": "checked"}]), encoding="utf-8")
            self.assertEqual(audit.main(["--sources", src, "--through", "3", str(bad)]), 0,
                             "the private allow file is picked up without being named")
        self.assertNotIn("carol", out.getvalue().lower())


if __name__ == "__main__":
    unittest.main()
