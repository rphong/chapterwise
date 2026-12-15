"""Lore articles: every check has a planted case that must fail for its own reason, the copy check reads no
chapter past a block's start, and the build files each block with its chapter and marks the facts the
article has absorbed. Run: python -m unittest discover -s tests -v"""
import contextlib
import copy
import io
import itertools
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from chapterwise import build, lore, model, sources

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
MINI = ROOT / "fixtures" / "mini"


def article(name):
    return json.loads((MINI / "lore" / f"{name}.json").read_text(encoding="utf-8"))


def block(a, bid):
    return next(b for b in a["blocks"] if b["id"] == bid)


class Checks(unittest.TestCase):
    def setUp(self):
        self.docs = model.load_series(MINI)[1]
        self.clean = {"alice": article("alice"), "bob": article("bob")}

    def check(self, articles, docs=None):
        return lore.validate(docs or self.docs, articles)

    def planted(self, change, name="alice"):
        arts = copy.deepcopy(self.clean)
        change(arts[name])
        return arts

    def assertOnly(self, articles, needle, docs=None):
        """The planted change is caught, and every error it causes names that rule."""
        errors, _ = self.check(articles, docs)
        self.assertTrue(errors, f"not caught: {needle}")
        for e in errors:
            self.assertIn(needle, e)

    def test_fixture_articles_are_clean(self):
        self.assertEqual(self.check(self.clean), ([], []))

    def test_each_broken_article_is_caught_for_its_own_reason(self):
        def put(a, bid, **kw):
            block(a, bid).update(kw)

        cases = {
            "top-level key missing": (lambda a: a.pop("written_through"), "must have exactly keys"),
            "until instead of replaces": (lambda a: put(a, "cover-1", until=2), "unknown keys ['until']"),
            "block key missing": (lambda a: block(a, "cover-1").pop("basis"), "missing keys ['basis']"),
            "id used twice": (lambda a: put(a, "attack-2", id="attack-0"), "id is used twice"),
            "id not an id": (lambda a: put(a, "attack-2", id="Attack 2"), "id must be lowercase"),
            "about is not the file's name": (lambda a: a.update(about="tower"), "but the file is named alice.json"),
            "basis fact missing": (lambda a: put(a, "cover-1", basis=["c0001-99"]), "basis fact 'c0001-99' does not exist"),
            "from before its newest basis": (lambda a: put(a, "cover-1", basis=["c0002-01"]),
                                             "from is before its newest basis fact, from ch 2"),
            "from after the last chapter": (lambda a: put(a, "attack-2", **{"from": 5}),
                                            "from is after the last published chapter, 4"),
            "from not a chapter": (lambda a: put(a, "attack-2", **{"from": "3"}), "from must be a chapter number"),
            "written_through after the last chapter": (lambda a: a.update(written_through=5),
                                                       "written_through 5 is after the last published chapter"),
            "written_through before a block": (lambda a: a.update(written_through=2), "written_through 2 is before block"),
            "written_through not a chapter": (lambda a: a.update(written_through="3"),
                                              "written_through must be a chapter number"),
            "replaces a missing block": (lambda a: put(a, "trade-1", replaces=["cover-9"]), "replaces 'cover-9', which is not"),
            "replaces a block of the same chapter": (lambda a: put(a, "attack-2", replaces=["attack-1b"]),
                                                     "replaces 'attack-1b', which is not"),
            "replaces a later block": (lambda a: put(a, "cover-1", replaces=["trade-1"]), "replaces 'trade-1', which is not"),
            "replaces itself": (lambda a: put(a, "trade-1", replaces=["trade-1"]), "replaces 'trade-1', which is not"),
            "section not declared": (lambda a: put(a, "attack-2", section="aftermath"),
                                     "section 'aftermath' is not declared"),
            "lede declared as a section": (lambda a: a["sections"].append({"key": "lede", "title": "Lede"}),
                                           "other than 'lede'"),
            "section declared twice": (lambda a: a["sections"].append({"key": "attack", "title": "Again"}),
                                       "declared twice"),
            "section title empty": (lambda a: a["sections"][0].update(title=" "), "title must be plain"),
            "two ledes from one chapter": (lambda a: a["blocks"].append(
                {"id": "lede-3", "section": "lede", "from": 3, "text": "Alice hides.", "basis": ["c0003-03"]}),
                "a second lede from ch 3"),
            "links an unknown entity": (lambda a: put(a, "cover-1", text="She bakes for [[nobody]]."),
                                        "links unknown entity 'nobody'"),
            "links an entity before it appears": (lambda a: put(a, "attack-1", text="[[carol]] attacks her at night."),
                                                  "links 'carol', introduced later, in ch 4"),
            "a label names someone early": (lambda a: put(a, "attack-1", text="[[bob|Carol]] attacks her at night."),
                                            "names 'Carol', which the published facts first give in ch 4"),
            "a name in plain text early": (lambda a: put(a, "attack-1", text="Carol attacks her at night."),
                                           "names 'Carol', which the published facts first give in ch 4"),
            "an alias before it is given": (lambda a: put(a, "cover-1", text="Al says she bakes for a living."),
                                            "names 'Al', which the published facts first give in ch 3"),
            "a section title names someone early": (lambda a: a["sections"][2].update(title="Carol in the dark"),
                                                    "title (shown from ch 2): names 'Carol'"),
            "forward wording in a section title": (lambda a: a["sections"][2].update(title="The night attack, for now"),
                                                   "'for now' points past the reader's chapter"),
            "forward wording in a block": (lambda a: put(a, "attack-2", text="She would later run to the docks."),
                                           "'would later' points past the reader's chapter"),
            "a later chapter number in a block": (lambda a: put(a, "cover-1", text="She bakes, as chapter 4 shows."),
                                                  "'chapter 4' names chapter 4, which is after chapter 1"),
            "a later chapter in a list": (lambda a: put(a, "attack-1", text="She is attacked (chapters 1, 2 and 3)."),
                                          "names chapter 3, which is after chapter 2"),
            "a later chapter number in a title": (lambda a: a["sections"][2].update(title="Ch. 3 and before"),
                                                  "names chapter 3, which is after chapter 2"),
        }
        for name, (change, needle) in cases.items():
            with self.subTest(name):
                self.assertOnly(self.planted(change), needle)

    def test_about_must_name_a_published_entity(self):
        a = article("alice")
        a["about"] = "nobody"
        self.assertOnly({"nobody": a}, "about names no published entity")

    def test_article_cannot_start_before_its_entity(self):
        carol = {"about": "carol", "written_through": 4, "sections": [],
                 "blocks": [{"id": "lede-1", "section": "lede", "from": 3, "text": "A hunter is near.", "basis": ["c0003-03"]}]}
        self.assertOnly({"carol": carol}, "'carol' is introduced later, in ch 4")

    def test_from_must_be_a_published_chapter(self):
        # Publish chapter 6 so that 5 is a gap below the latest chapter.
        docs = self.docs + [{"chapter": 6, "title": "Six", "summary": "", "entities": [],
                             "facts": [{"id": "c0006-01", "about": "alice", "text": "Alice is buried."}]}]
        arts = self.planted(lambda a: a["blocks"].append(
            {"id": "gap-1", "section": "attack", "order": 30, "from": 5, "text": "She hides.", "basis": ["c0003-03"]}))
        self.assertOnly(arts, "chapter 5 has no published facts", docs)

    def test_every_forward_phrase_fails_and_every_hint_only_warns(self):
        for phrase in ["would later", "would go on to", "would one day", "eventually", "little did", "for now",
                       "for the time being", "at this point in the story", "foreshadow", "foreshadowing",
                       "foreshadowed", "not yet", "yet to", "as yet", "the late", "Would  Later", "EVENTUALLY"]:
            with self.subTest(phrase):
                arts = self.planted(lambda a: block(a, "cover-1").update(text=f"She bakes; {phrase} the bread rises."))
                errors, warnings = self.check(arts)
                self.assertEqual(len(errors), 1, errors)
                self.assertIn("points past the reader's chapter", errors[0])
                self.assertIn("block 'cover-1'", errors[0])
                self.assertEqual(warnings, [])  # "would later" is one error, not also a "later" warning
        for word in ["later", "will", "at first", "initially", "originally", "former", "until", "first", "Will"]:
            with self.subTest(word):
                arts = self.planted(lambda a: block(a, "cover-1").update(text=f"She bakes; {word} the bread rises."))
                errors, warnings = self.check(arts)
                self.assertEqual(errors, [])
                self.assertEqual(len(warnings), 1, warnings)
                self.assertIn(f"block 'cover-1' (from 1): {word!r} can point past", warnings[0])

    def test_wording_checks_match_whole_words_only(self):
        arts = self.planted(lambda a: block(a, "cover-1").update(
            text="Lately she is willing to bake firsthand, and the formerly late baker translates notes."))
        self.assertEqual(self.check(arts), ([], []))

    def test_chapter_numbers_up_to_from_pass_and_an_id_holding_a_later_one_warns(self):
        arts = self.planted(lambda a: block(a, "attack-1b").update(text="As chapters 2 and 3 show, [[bob]] wore the mask."))
        self.assertEqual(self.check(arts), ([], []))
        arts = self.planted(lambda a: block(a, "attack-2").update(id="attack-12"))
        errors, warnings = self.check(arts)
        self.assertEqual(errors, [])
        self.assertEqual(warnings, ["lore alice block 'attack-12' (from 3): the id holds 12, a number above its from; "
                                    "ids reach the reader, so a later chapter number must not appear in one"])

    def test_a_declared_section_with_no_blocks_warns(self):
        arts = self.planted(lambda a: a["sections"].append({"key": "spare", "title": "Spare"}))
        errors, warnings = self.check(arts)
        self.assertEqual(errors, [])
        self.assertEqual(warnings, ["lore alice: section 'spare' has no blocks and is never shown"])

    def test_check_command_fails_on_a_broken_article(self):
        from chapterwise.__main__ import main
        with tempfile.TemporaryDirectory() as t:
            series = Path(t) / "mini"
            shutil.copytree(MINI, series)
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                self.assertEqual(main(["check", "--series", str(series)]), 0)
            self.assertIn("lore: 2 article(s), 10 block(s)", out.getvalue())
            a = article("alice")
            block(a, "attack-2")["text"] = "She would later run to the docks."
            (series / "lore" / "alice.json").write_text(json.dumps(a), encoding="utf-8")
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                self.assertEqual(main(["check", "--series", str(series)]), 1)
            self.assertIn("ERROR: lore alice block 'attack-2' (from 3): 'would later' points past", out.getvalue())


class CountingRuns(sources.ChapterRuns):
    """Records every chapter whose text the copy check opens."""

    def __init__(self, text_dir):
        super().__init__(text_dir)
        self.opened = set()

    def __call__(self, ch):
        self.opened.add(ch)
        return super().__call__(ch)


class CopyCheck(unittest.TestCase):
    TEXT = {
        1: "Chapter 1\n\nThe old baker kneads the dough at dawn while the tower bells ring over the quiet square.",
        2: "Chapter 2\n\nA figure in a black mask slips through the alley and strikes without a single word.",
        3: "Chapter 3\n\nShe packs her knives and her letters and runs for the docks before the tide turns.",
        4: "Chapter 4\n\nThe crown's hunter finds her by the water and ends the chase with one clean blow.",
    }

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.text = Path(self.tmp.name)
        for ch, body in self.TEXT.items():
            (self.text / f"c{ch:04d}.txt").write_text(body, encoding="utf-8")
        for ch in range(5, 10):  # chapters past the published ones exist on disk but must never be opened
            (self.text / f"c{ch:04d}.txt").write_text("Chapter\n\nNot for this reader.", encoding="utf-8")
        self.docs = model.load_series(MINI)[1]

    def tearDown(self):
        self.tmp.cleanup()

    def run_check(self, text, start, ceiling=None):
        a = article("alice")
        block(a, "attack-2").update(text=text, **{"from": start})
        runs = CountingRuns(self.text)
        errors, n = lore.copy_check({"alice": a}, self.docs, runs, ceiling)
        return errors, n, runs.opened

    def test_ten_copied_words_fail_and_nine_pass(self):
        errors, n, _ = self.run_check("She packs her knives and her letters and runs for the docks.", 3)
        self.assertEqual(n, 8)
        self.assertEqual(len(errors), 1)
        self.assertIn("block 'attack-2' (from 3): copies 10+ words from ch 3", errors[0])
        errors, _, _ = self.run_check("She packs her knives and her letters and runs off.", 3)  # 9 words in a row
        self.assertEqual(errors, [])

    def test_links_count_as_the_words_a_reader_sees(self):
        errors, _, _ = self.run_check("The old baker kneads the dough at dawn while the [[tower]] bells ring.", 3)
        self.assertEqual(len(errors), 1)
        self.assertIn("from ch 1", errors[0])

    def test_reads_no_chapter_after_from_or_the_ceiling(self):
        # The block copies chapter 4, but it starts at 3: chapter 4 is never opened.
        errors, _, opened = self.run_check("The crown's hunter finds her by the water and ends the chase.", 3)
        self.assertEqual(errors, [])
        self.assertEqual(max(opened), 3)
        # Ten words or more, so the block opens every chapter it may (shorter text opens none).
        long = "Any words at all will do here as long as there are ten."
        _, _, opened = self.run_check(long, 9)  # an invalid from past the last chapter
        self.assertEqual(opened, {1, 2, 3, 4})
        _, _, opened = self.run_check(long, 3, ceiling=2)
        self.assertEqual(opened, {1, 2})


class LoreBuildTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.out = Path(self.tmp.name)
        build.build_series(MINI, self.out)

    def tearDown(self):
        self.tmp.cleanup()

    def chapter(self, n):
        return json.loads((self.out / "mini" / "b1" / f"{n:04d}.json").read_text(encoding="utf-8"))["chapters"][0]

    def test_blocks_ride_with_their_chapter_and_sections_with_their_first_block(self):
        got = {}
        for n in range(1, 5):
            for rec in self.chapter(n).get("lore", []):
                got[(n, rec["about"])] = ([b["id"] for b in rec["blocks"]],
                                          [(s["key"], s["rank"]) for s in rec.get("sections", [])])
        self.assertEqual(got, {
            (1, "alice"): (["lede-1", "cover-1"], [("cover", 1)]),
            (2, "alice"): (["attack-1", "attack-0"], [("attack", 2)]),
            (3, "alice"): (["lede-2", "trade-1", "attack-1b", "attack-2"], [("trade", 1.5)]),
            (3, "bob"): (["lede-1"], []),
            (4, "bob"): (["duty-1"], [("duty", 1)]),
        })
        self.assertEqual(self.chapter(3)["lore"][0]["blocks"][1], block(article("alice"), "trade-1"))

    def test_facts_from_the_first_block_through_written_through_are_marked(self):
        marked = {f["id"] for n in range(1, 5) for f in self.chapter(n)["facts"] if f.get("lore")}
        # alice: chapters 1-3 (written through 3); bob starts at 3, so his chapter-2 fact stays unmarked.
        self.assertEqual(marked, {"c0001-01", "c0001-02", "c0001-03", "c0002-03", "c0003-02", "c0003-03", "c0003-04"})
        for n in range(1, 5):
            for f in self.chapter(n)["facts"]:
                self.assertIn(f.get("lore"), (None, True))

    def test_nothing_says_how_far_an_article_reaches(self):
        files = list((self.out / "mini").rglob("*.json"))
        self.assertTrue(files)
        for p in files:
            self.assertNotIn("written_through", p.read_text(encoding="utf-8"), p)
        self.assertFalse((self.out / "mini" / "lore").exists())
        self.assertEqual(set(json.loads((self.out / "mini" / "manifest.json").read_text(encoding="utf-8"))),
                         {"id", "title", "author", "first_chapter", "last_chapter", "extracted_through", "covered",
                          "levels", "recap", "note"})

    def test_build_refuses_a_broken_article(self):
        with tempfile.TemporaryDirectory() as t:
            series = Path(t) / "mini"
            shutil.copytree(MINI, series)
            a = article("alice")
            block(a, "cover-1")["basis"] = ["c0002-01"]
            (series / "lore" / "alice.json").write_text(json.dumps(a), encoding="utf-8")
            with self.assertRaises(SystemExit) as caught:
                build.build_series(series, Path(t) / "out")
            self.assertIn("from is before its newest basis fact", str(caught.exception))


class SectionRanks(unittest.TestCase):
    def test_ranks_keep_file_order_and_ignore_sections_still_to_come(self):
        keys = ["a", "b", "c", "d", "e"]
        layouts = 0
        for starts in itertools.product([1, 2, 3], repeat=len(keys)):
            first = dict(zip(keys, starts))
            ranks = lore._ranks(keys, first)
            for at in (1, 2, 3):
                shown = [k for k in keys if first[k] <= at]
                self.assertEqual(sorted(shown, key=ranks.get), shown, (first, at))
                # A reader at `at` gets the same ranks if later sections did not exist at all.
                self.assertEqual(lore._ranks(shown, first), {k: ranks[k] for k in shown}, (first, at))
            layouts += 1
        self.assertEqual(layouts, 3 ** len(keys))


class Tools(unittest.TestCase):
    def test_lore_sources_script_runs_both_modes_with_isolated_python(self):
        def run(*args):
            r = subprocess.run([sys.executable, "-I", "tools/lore_sources.py", *args], cwd=REPO,
                               capture_output=True, text=True, encoding="utf-8")
            self.assertEqual(r.returncode, 0, r.stderr)
            return r.stdout
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            lore.render(MINI / "lore" / "alice.json", 3)
        rendered = run("--series", "tests/fixtures/mini", "--render", "tests/fixtures/mini/lore/alice.json", "--at", "3")
        self.assertEqual(rendered, out.getvalue())
        self.assertIn("Alice, called Al by her handler", rendered)
        self.assertNotIn("She says she bakes for a living", rendered)  # replaced at 3
        listed = run("--series", "tests/fixtures/mini", "--entity", "alice", "--through", "4")
        self.assertIn("# Alice (alice, character), first seen in chapter 1", listed)
        self.assertIn("Facts: 8 about it, 0 about its parts, 1 linking to it.", listed)


if __name__ == "__main__":
    unittest.main()
