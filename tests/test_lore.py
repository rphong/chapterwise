"""Lore articles: every check has a planted case that must fail for its own reason, the copy check reads no
chapter past a block's start, and the build files each block with its chapter and marks the facts the
article has absorbed. Run: python -m unittest discover -s tests -v"""
import contextlib
import copy
import io
import itertools
import json
import re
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
                hints = [w for w in warnings if "can point past" in w]
                self.assertEqual(hints, [])  # "would later" is one error, not also a "later" warning
                # A capitalised spelling also warns once per word, as a word no fact under the block gives.
                self.assertEqual(len(warnings), sum(w[0].isupper() for w in phrase.split()), warnings)
        for word in ["later", "will", "at first", "initially", "originally", "former", "until", "first", "Will"]:
            with self.subTest(word):
                arts = self.planted(lambda a: block(a, "cover-1").update(text=f"She bakes; {word} the bread rises."))
                errors, warnings = self.check(arts)
                self.assertEqual(errors, [])
                hints = [w for w in warnings if "can point past" in w]
                self.assertEqual(len(hints), 1, warnings)
                self.assertIn(f"block 'cover-1' (from 1): {word!r} can point past", hints[0])
                self.assertEqual(len(warnings), 1 + word[0].isupper(), warnings)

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

    def test_a_fact_first_cited_after_its_own_chapter_warns(self):
        # c0002-03 (ch 2) is cited by attack-1 from ch 2; drop it there and attack-1b (from 3) cites it first.
        arts = self.planted(lambda a: block(a, "attack-1").update(basis=["c0002-01"]))
        self.assertEqual(self.check(arts), ([], [
            "lore alice block 'attack-1b' (from 3): first cites c0002-03, a fact about 'alice' from ch 2; readers at "
            "ch 2 find it neither in the article nor in its list of facts not yet included, so cite it in a block "
            "from ch 2"]))
        # Not late: bob's fact from ch 2 is first cited when his article starts, at 3 (before that the page shows
        # no article), and a fact no block cites is covered by written_through.
        self.assertEqual(block(self.clean["bob"], "lede-1")["basis"][0], "c0002-02")
        self.assertEqual(self.check({"bob": self.clean["bob"]}), ([], []))
        self.assertEqual(self.check(self.planted(lambda a: block(a, "cover-1").update(basis=["c0001-03"]))), ([], []))

    def test_a_lede_whose_first_sentence_runs_over_140_characters_warns(self):
        def lede(text):
            return self.check(self.planted(lambda a: block(a, "lede-2").update(text=text)))

        def sized(n):  # a first sentence of exactly n characters, then a short second one
            return "Alice " + "a" * (n - 7) + ". She hides by the docks."
        self.assertEqual(lede(sized(140)), ([], []))
        self.assertEqual(lede(sized(141)), ([], [
            "lore alice block 'lede-2' (from 3): the lede's first sentence runs to 141 characters; previews show only "
            "that sentence, so keep it to 140 or fewer"]))
        # A bare link counts as the name a reader sees at that chapter ("The Masked Man"), not as its id.
        text = "[[masked-man]] " + "a" * 125 + "."
        self.assertEqual(len(lore.first_sentence(text.replace("[[masked-man]]", "The Masked Man"))), 141)
        self.assertEqual(len(lede(text)[1]), 1)

    def test_a_part_of_a_character_name_used_alone_is_gated_like_the_name(self):
        def docs_with(names):
            docs = copy.deepcopy(self.docs)
            for d in docs:
                for e in d["entities"]:
                    e["name"] = names.get(e["id"], e["name"])
            return docs

        def text_in(bid, text, name="alice"):
            return self.planted(lambda a: block(a, bid).update(text=text), name)
        vane = docs_with({"carol": "Carol Vane"})  # introduced in ch 4
        early = text_in("attack-1", "Vane's knife finds her at night.")  # from 2
        self.assertOnly(early, "names 'Vane', part of the name 'Carol Vane', which the published facts first show "
                               "in ch 4", vane)
        self.assertEqual(len(self.check(early, vane)[0]), 1)
        # From its introduction on, the part passes.
        self.assertEqual(self.check(text_in("duty-1", "[[carol]] reports to him. Vane hunts spies.", "bob"), vane),
                         ([], []))
        # The whole name used early is one error, for the whole name.
        errors, _ = self.check(text_in("attack-1", "Carol Vane attacks her at night."), vane)
        self.assertEqual(len(errors), 1)
        self.assertIn("names 'Carol Vane', which the published facts first give in ch 4", errors[0])
        # Facts that show the word earlier move its gate: here a ch 2 fact names Vane.
        told = docs_with({"carol": "Carol Vane"})
        told[1]["facts"][0]["text"] += " Vane is the name on the mask."
        self.assertEqual(self.check(early, told), ([], []))
        self.assertOnly(text_in("cover-1", "Vane bakes too."), "which the published facts first show in ch 2", told)
        # Never gated: an ordinary word (the facts use "masked" in lowercase), a title, and a word another
        # entity's name shows from ch 1.
        for names, text in [({"carol": "Carol Masked"}, "Masked strangers pass by."),
                            ({"carol": "Madam Vane"}, "Madam bakes."),
                            ({"carol": "Carol Vane", "tower": "Vane Tower"}, "Vane bells ring.")]:
            with self.subTest(names):
                self.assertEqual(self.check(text_in("cover-1", text), docs_with(names)), ([], []))

    def test_a_word_or_number_that_no_fact_under_the_block_gives_warns(self):
        def told(fid, text):  # the published facts with one fact's text changed
            docs = copy.deepcopy(self.docs)
            next(f for d in docs for f in d["facts"] if f["id"] == fid)["text"] = text
            return docs

        def warns(texts, docs=None):
            arts = copy.deepcopy(self.clean)
            for bid, text in texts.items():
                block(arts["alice"], bid)["text"] = text
            errors, warnings = self.check(arts, docs)
            self.assertEqual(errors, [])
            return warnings

        def one(item, bid, ch, number=False):
            fix = ("cite a fact that gives it, or cut it" if number
                   else "cite a fact that says it, link the entity it names, or cut it")
            return (f"lore alice: {item!r} in block {bid!r} (from {ch}) is in none of its basis facts and in no "
                    f"other block shown with it; {fix}")
        # Caught: attack-2 stands on c0003-03, "Alice flees to the docks.", which gives no place and no number.
        self.assertEqual(warns({"attack-2": "She runs to the docks of Varn after three days."}),
                         [one("Varn", "attack-2", 3), one("three", "attack-2", 3, number=True)])
        self.assertEqual(warns({"attack-2": "She runs to the docks after 3 days."}),
                         [one("3", "attack-2", 3, number=True)])
        self.assertEqual([v for _, v in lore.numbers("forty-two of 2,582 men, the 5th, two hundred and fifty, "
                                                     "and one thousand two hundred")], [42, 2582, 5, 250, 1200])
        # Passes once the fact gives them, in another form: a possessive, an ordinal, "a dozen".
        varn = told("c0003-03", "Alice flees to the docks of Varn on the third day, after a dozen nights.")
        self.assertEqual(warns({"attack-2": "She runs to Varn's docks after three days and twelve nights."}, varn),
                         [])
        # A chapter number is not a detail: "ch 2" asks for no fact (CHAPTER_REF has its own check).
        self.assertEqual(warns({"attack-2": "She runs to the docks, as ch 3 tells."}), [])
        # Another block on the page lends what its own facts give, but two blocks with no fact for a word do not
        # vouch for each other.
        shared = {"attack-2": "She runs to the docks of Varn.", "trade-1": "The baking was a cover. She spies in Varn."}
        self.assertEqual(warns(shared, varn), [])
        self.assertEqual(warns(shared), [
            "lore alice: 'Varn' in blocks 'trade-1' (from 3) and 'attack-2' (from 3) is in none of their basis facts "
            "and in no other block shown with them; cite a fact that says it, link the entity it names, or cut it"])
        # Only blocks on the reader's page lend: not one from a later chapter (attack-2 cannot back attack-0 at 2),
        # not one replaced by then (attack-1 at 3), and not a lede a newer lede has taken over from (lede-1 at 3).
        self.assertEqual(warns({"attack-0": "The attack comes in Varn.", "attack-2": "She runs to the docks of Varn."},
                               varn), [one("Varn", "attack-0", 2)])
        night = told("c0002-01", "A masked man attacks [[alice]] at night in Varn.")
        spies = "The baking was a cover. She spies in Varn."
        self.assertEqual(warns({"attack-1": "Someone in a mask attacks her in Varn. Afterwards she thanks [[bob]].",
                                "trade-1": spies}, night), [one("Varn", "trade-1", 3)])
        self.assertEqual(warns({"attack-0": "The attack comes in Varn.", "trade-1": spies}, night), [])
        home = told("c0001-02", "Alice lives in [[tower]] in Varn.")
        lede = "Alice is a baker who lives in [[tower|the Tower]] in Varn."
        self.assertEqual(warns({"lede-1": lede, "cover-1": "She bakes in Varn."}, home), [])
        self.assertEqual(warns({"lede-1": lede, "trade-1": spies}, home), [one("Varn", "trade-1", 3)])
        # Never checked: a word that opens a sentence, a link's label, a name or alias of an entity the block links
        # or the article is about, a form of address, and "one".
        self.assertEqual(warns({"attack-2": "Varn is far. She runs to [[tower|the Varn docks]] one night as Mr Al, "
                                            "and [[bob]] warns Bob's men."}), [])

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


class FirstSentence(unittest.TestCase):
    def test_the_lede_check_finds_the_sentence_the_preview_shows(self):
        # The same cases run against firstSentence in site/atlas/memory.js (tests/lore.test.mjs).
        cases = json.loads((ROOT / "fixtures" / "first-sentence.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(cases), 10)
        for c in cases:
            with self.subTest(c["text"]):
                self.assertEqual(lore.first_sentence(c["text"]), c["first"])


def run_main(*args):
    """(exit code, stdout, stderr) of python -m chapterwise with these arguments, run in this process."""
    from chapterwise.__main__ import main
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = main(list(args))
    return code, out.getvalue(), err.getvalue()


class CheckNamed(unittest.TestCase):
    """check --lore: a writer checks their own files while another writer's file is half written."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.series = Path(self.tmp.name) / "mini"
        shutil.copytree(MINI, self.series)
        (self.series / "lore" / "carol.json").write_text('{"about": "carol", "blocks": [{"id": "lede-', encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def check(self, *args):
        return run_main("check", "--series", str(self.series), *args)[:2]

    def write(self, name, a):
        (self.series / "lore" / f"{name}.json").write_text(json.dumps(a), encoding="utf-8")

    def test_only_the_named_files_are_checked(self):
        code, out = self.check("--lore", "alice")
        self.assertEqual(code, 0, out)
        self.assertIn(f"lore: checked alice (1 article(s), 8 block(s)); 2 other file(s) in "
                      f"{self.series / 'lore'} not opened", out)
        self.assertIn("facts, synopses and recap: not checked with --lore", out)
        code, out = self.check("--lore", "alice, bob")
        self.assertEqual(code, 0, out)
        self.assertIn("lore: checked alice, bob (2 article(s), 10 block(s)); 1 other file(s)", out)
        # The whole-series check reads every file, so the half-written one stops it.
        with self.assertRaises(SystemExit) as caught:
            self.check()
        self.assertIn("carol.json: not valid JSON", str(caught.exception))

    def test_a_fault_in_a_named_file_fails_and_so_does_a_name_with_no_file(self):
        b = article("bob")
        block(b, "duty-1")["text"] = "He would later leave."
        self.write("bob", b)
        self.assertEqual(self.check("--lore", "alice")[0], 0)
        for names, needle in [("bob", "ERROR: lore bob block 'duty-1' (from 4): 'would later' points past"),
                              ("carol", "ERROR: lore carol: " + str(self.series / "lore" / "carol.json")
                               + " is not valid JSON"),
                              ("alice,nobody", "ERROR: lore nobody: there is no file"),
                              ("../alice", "ERROR: --lore: '../alice' is not an entity id"),
                              (",", "ERROR: --lore names no article")]:
            with self.subTest(names):
                code, out = self.check("--lore", names)
                self.assertEqual(code, 1, out)
                self.assertIn(needle, out)

    def test_the_copy_check_reads_only_the_named_files(self):
        text = Path(self.tmp.name) / "sources" / "text"
        text.mkdir(parents=True)
        for ch, body in CopyCheck.TEXT.items():
            (text / f"c{ch:04d}.txt").write_text(body, encoding="utf-8")
        # With --sources, check --lore also runs the spoiler audit, which needs the reader's ceiling. This four-line
        # book never sets "she" in lower case, so the audit would read it as a name: a reviewed row says it is not.
        (text.parent / "reader.json").write_text(json.dumps({"ceiling": 4}), encoding="utf-8")
        allow = [{"kind": "name", "key": "she", "reason": "a pronoun"}]
        (text.parent / "audit-allow.json").write_text(json.dumps(allow), encoding="utf-8")
        b = article("bob")
        block(b, "duty-1")["text"] = "The crown's hunter finds her by the water and ends the chase."  # ch 4, verbatim
        self.write("bob", b)
        code, out = self.check("--lore", "alice", "--sources", str(text.parent))
        self.assertEqual(code, 0, out)
        self.assertIn("sources: copy check over 8 lore block(s)", out)
        code, out = self.check("--lore", "bob", "--sources", str(text.parent))
        self.assertEqual(code, 1, out)
        self.assertIn("ERROR: lore bob block 'duty-1' (from 4): copies 10+ words from ch 4", out)


class Todo(unittest.TestCase):
    def test_sizes_are_what_lore_sources_prints(self):
        # A copy of the fixture with a part (alice-diary) so all three kinds of fact are counted.
        with tempfile.TemporaryDirectory() as t:
            series = Path(t) / "mini"
            shutil.copytree(MINI, series)
            c3 = json.loads((series / "chapters" / "c0003.json").read_text(encoding="utf-8"))
            c3["entities"].append({"id": "alice-diary", "type": "item", "name": "Alice's diary"})
            c3["facts"].append({"id": "c0003-05", "about": "alice-diary", "text": "The diary hides a cipher."})
            (series / "chapters" / "c0003.json").write_text(json.dumps(c3), encoding="utf-8")
            size = lore.sizes(model.load_series(series)[1])
            self.assertEqual(size["alice"], 10)
            for eid, n in size.items():
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    lore.sources(str(series), eid, 4)
                m = re.search(r"Facts: (\d+) about it, (\d+) about its parts, (\d+) linking to it\.", out.getvalue())
                self.assertEqual(sum(map(int, m.groups())), n, eid)

    def test_tiers_follow_the_length_table(self):
        self.assertEqual([lore.tier(n) for n in (0, 1, 5, 6, 15, 16, 50, 51, 300, 301)],
                         [None, "tiny", "tiny", "small", "small", "mid", "mid", "major", "major", "mega"])

    def test_lists_every_entity_without_a_finished_article_by_size(self):
        code, out, _ = run_main("lore-todo", "--series", str(MINI), "--json")
        self.assertEqual(code, 0)
        # bob's article is written through 4, the last chapter, so he is not listed; alice's stops at 3.
        self.assertEqual(json.loads(out), [
            {"id": "tower", "type": "place", "size": 2, "tier": "tiny", "last": 2, "written_through": None},
            {"id": "masked-man", "type": "character", "size": 2, "tier": "tiny", "last": 3, "written_through": None},
            {"id": "carol", "type": "character", "size": 3, "tier": "tiny", "last": 4, "written_through": None},
            {"id": "alice", "type": "character", "size": 9, "tier": "small", "last": 4, "written_through": 3},
        ])
        _, out, _ = run_main("lore-todo", "--series", str(MINI), "--tier", "tiny", "--json")
        self.assertEqual([r["id"] for r in json.loads(out)], ["tower", "masked-man", "carol"])
        code, out, _ = run_main("lore-todo", "--series", str(MINI), "--tier", "tiny", "--limit", "1")
        self.assertEqual(code, 0)
        lines = out.splitlines()
        self.assertEqual(lines[0].split(), ["size", "tier", "last", "written", "type", "id"])
        self.assertEqual(lines[1].split(), ["2", "tiny", "2", "-", "place", "tower"])
        self.assertEqual(lines[2], "4 entities have no article or one written through an earlier chapter than 4: "
                                   "3 tiny, 1 small, 0 mid, 0 major, 0 mega")
        self.assertEqual(lines[3], "listed 1 in tier tiny, at most 1")

    def test_an_unreadable_article_is_noted_and_its_entity_listed(self):
        with tempfile.TemporaryDirectory() as t:
            series = Path(t) / "mini"
            shutil.copytree(MINI, series)
            (series / "lore" / "carol.json").write_text('{"about": "carol", "bl', encoding="utf-8")
            code, out, err = run_main("lore-todo", "--series", str(series), "--json")
            self.assertEqual(code, 0)
            self.assertIn("carol.json cannot be read as an article (JSONDecodeError); carol is listed as if it had "
                          "none", err)
            self.assertIn("carol", [r["id"] for r in json.loads(out)])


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


class SourcesModes(unittest.TestCase):
    """lore-sources --after and --chapters: no fact outside the window is printed, and without them the listing
    is what it was."""

    def sources(self, entity, through, **kw):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            lore.sources(str(MINI), entity, through, **kw)
        return out.getvalue()

    def test_the_default_listing_is_unchanged(self):
        self.assertEqual(self.sources("alice", 4), """\
# Alice (alice, character), first seen in chapter 1

## Chapter 1: The Tower
- [c0001-01] self about=alice slot='status': Alice is alive and well.
- [c0001-02] self about=alice slot='location': Alice lives in [[tower]].
- [c0001-03] self about=alice: Alice says she is a baker.

## Chapter 2: The Mask
- [c0002-01] link about=masked-man: A masked man attacks [[alice]] at night.
- [c0002-03] self about=alice: Alice thanks [[bob]].

## Chapter 3: Unmasked
- [c0003-02] self about=alice corrects='c0001-03': Alice is really a spy, not a baker.
- [c0003-03] self about=alice slot='location': Alice flees to the docks.
- [c0003-04] self about=alice alias='Al': Her handler calls her Al.

## Chapter 4: Carol
- [c0004-02] self about=alice slot='status': Alice is killed by [[carol]].

Facts: 8 about it, 0 about its parts, 1 linking to it.

## Existing story pieces (chronological summaries already published)
- 1-4: Alice lived in [[tower]] posing as a baker, though she was really a spy. After surviving an attack she \
fled to the docks, where [[carol]] killed her.
- 1-2: Alice, who says she bakes for a living, lives in [[tower]]. A masked man attacks her one night, and she \
thanks [[bob]] afterwards.

## Entities these facts mention: first chapter, then names the facts give and when
- alice [character] ch 1 'Alice'; also 'Al' ch 3
- tower [place] ch 1 'The Tower'
- bob [character] ch 2 'Bob'
- masked-man [character] ch 2 'The Masked Man'
- carol [character] ch 4 'Carol'
""")

    def test_after_prints_exactly_the_facts_of_chapters_a_plus_1_to_b(self):
        docs = model.load_series(MINI)[1]
        chapter = {f["id"]: d["chapter"] for d in docs for f in d["facts"]}
        intro = {e["id"]: d["chapter"] for d in docs for e in d["entities"]}

        def ids(text):
            return re.findall(r"^- \[(c\d{4}-\d{2})\]", text, re.M)
        windows = 0
        for eid, start in intro.items():
            every = ids(self.sources(eid, 4))
            for b in range(start, 5):
                for a in range(b):
                    with self.subTest(entity=eid, after=a, through=b):
                        out = self.sources(eid, b, after=a)
                        self.assertEqual(ids(out), [i for i in every if a < chapter[i] <= b])
                        # No chapter past b anywhere: headings, first chapters, names.
                        self.assertEqual([n for n in re.findall(r"(?:\bch|^## Chapter) (\d+)", out, re.M)
                                          if int(n) > b], [])
                        windows += 1
        self.assertEqual(windows, 42)
        self.assertEqual(self.sources("alice", 3, after=2), """\
# Alice (alice, character), first seen in chapter 1
Chapter 3 only: earlier facts and story pieces are left out.

## Chapter 3: Unmasked
- [c0003-02] self about=alice corrects='c0001-03': Alice is really a spy, not a baker.
- [c0003-03] self about=alice slot='location': Alice flees to the docks.
- [c0003-04] self about=alice alias='Al': Her handler calls her Al.

Facts in chapter 3: 3 about it, 0 about its parts, 0 linking to it.

## Entities these facts mention: first chapter, then every name the facts give by chapter 3 and when
- alice [character] ch 1 'Alice'; also 'Al' ch 3
""")

    def test_after_keeps_names_and_pieces_known_by_b(self):
        # A name given before the window is listed; one given after b is not.
        self.assertIn("- alice [character] ch 1 'Alice'; also 'Al' ch 3\n", self.sources("alice", 4, after=3))
        self.assertIn("- alice [character] ch 1 'Alice'\n", self.sources("alice", 2, after=1))
        # An entity first seen before the window keeps its first chapter.
        self.assertIn("- bob [character] ch 2 'Bob'\n", self.sources("bob", 4, after=3))
        # Story pieces that end inside the window, and no other.
        late = self.sources("alice", 4, after=2)
        self.assertIn("Chapters 3 to 4 only:", late)
        self.assertIn("- 1-4: Alice lived", late)
        self.assertNotIn("- 1-2:", late)
        self.assertNotIn("story pieces (", self.sources("alice", 3, after=2))
        self.assertIn("- 1-2: Alice, who says", self.sources("alice", 2, after=1))

    def test_chapters_prints_counts_and_no_fact_text(self):
        whole = self.sources("alice", 4, chapters=True)
        self.assertEqual(whole, """\
# Alice (alice, character), first seen in chapter 1

chapter  about  parts  links  facts
      1      3      0      0      3
      2      1      0      1      2
      3      3      0      0      3
      4      1      0      0      1

Facts: 8 about it, 0 about its parts, 1 linking to it, in 4 chapter(s).
""")
        late = self.sources("alice", 4, after=2, chapters=True)
        self.assertEqual(late.splitlines()[1:], [
            "Chapters 3 to 4 only: earlier facts and story pieces are left out.", "",
            "chapter  about  parts  links  facts",
            "      3      3      0      0      3",
            "      4      1      0      0      1", "",
            "Facts in chapters 3 to 4: 4 about it, 0 about its parts, 0 linking to it, in 2 chapter(s)."])
        for d in model.load_series(MINI)[1]:
            for text in [d["title"]] + [f["text"] for f in d["facts"]]:
                self.assertNotIn(text, whole)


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

    def test_after_and_chapters_give_the_same_output_from_the_script_and_the_package(self):
        def run(cmd, *args, code=0):
            r = subprocess.run([sys.executable, *cmd, *args], cwd=REPO, capture_output=True, text=True,
                               encoding="utf-8")
            self.assertEqual(r.returncode, code, r.stderr)
            return r.stdout, r.stderr
        # The script as the guide runs it (-I), the package as CI does (from the repo folder).
        script, package = ["-I", "tools/lore_sources.py"], ["-m", "chapterwise", "lore-sources"]
        base = ["--series", "tests/fixtures/mini", "--entity", "alice"]
        for extra in (["--after", "2", "--through", "3"], ["--through", "4", "--chapters"],
                      ["--after", "1", "--through", "4", "--chapters"]):
            with self.subTest(extra):
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    lore.sources("tests/fixtures/mini", "alice", int(extra[extra.index("--through") + 1]),
                                 int(extra[1]) if extra[0] == "--after" else None, "--chapters" in extra)
                self.assertEqual(run(script, *base, *extra)[0], out.getvalue())
                self.assertEqual(run(package, *base, *extra)[0], out.getvalue())
        # A window must end after it starts, and render mode takes neither option.
        for after in ("3", "-1"):
            self.assertIn("--after must be 0 or more and below --through",
                          run(script, *base, "--after", after, "--through", "3", code=2)[1])
            self.assertIn("--after must be 0 or more and below --through",
                          run(package, *base, "--after", after, "--through", "3", code=1)[1])
        self.assertIn("--after and --chapters go with --entity and --through",
                      run(script, "--series", "tests/fixtures/mini", "--render", "tests/fixtures/mini/lore/alice.json",
                          "--at", "3", "--chapters", code=2)[1])


if __name__ == "__main__":
    unittest.main()
