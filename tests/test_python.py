"""Python side: validation rules, evidence and copy checks, block building, epub reading.

Each rule is tested on a planted violation (a positive control) as well as on clean data.
Run: python -m unittest discover -s tests
"""
import copy
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

from chapterwise import build, epub, model, sources

ROOT = Path(__file__).resolve().parent
MINI = ROOT / "fixtures" / "mini"


def mini_docs():
    return model.load_series(MINI)[1]


def errors_of(docs, **kw):
    return model.validate(docs, **kw)[0]


class Validation(unittest.TestCase):
    def test_fixture_is_clean(self):
        errors, warnings = model.validate(mini_docs())
        self.assertEqual(errors, [])

    def test_future_entity_reference_is_caught(self):
        docs = mini_docs()
        docs[1]["facts"][0]["text"] += " Watched by [[carol]]."  # carol arrives in ch 4
        errs = errors_of(docs)
        self.assertTrue(any("'carol' is introduced later, in ch 4" in e for e in errs), errs)

    def test_future_entity_in_summary_and_about_is_caught(self):
        docs = mini_docs()
        docs[0]["summary"] += " [[bob]]"
        docs[0]["facts"][0]["about"] = "carol"
        errs = errors_of(docs)
        self.assertTrue(any("summary" in e and "'bob'" in e for e in errs), errs)
        self.assertTrue(any("'carol'" in e and "ch 1" in e for e in errs), errs)

    def test_correction_must_point_back(self):
        docs = mini_docs()
        docs[0]["facts"][2]["corrects"] = "c0003-02"
        errs = errors_of(docs)
        self.assertTrue(any("corrects 'c0003-02'" in e for e in errs), errs)

    def test_ranges(self):
        self.assertEqual(model.ranges([5, 3, 4, 9, 7, 8, 1]), [[1, 1], [3, 5], [7, 9]])
        self.assertEqual(model.fmt_ranges(model.ranges([1, 3, 4])), "1, 3-4")

    def test_norm_name_treats_curly_and_straight_apostrophes_alike(self):
        self.assertEqual(model.norm_name("Azik\u2019s copper whistle"), model.norm_name("Azik's copper whistle"))
        self.assertEqual(model.norm_name("Azik's copper whistle"), "aziks copper whistle")
        self.assertNotEqual(model.norm_name("Mr. Maynard"), model.norm_name("Mrs. Maynard"))

    def test_reintroduced_entity_is_caught(self):
        docs = mini_docs()
        docs[3]["entities"].append({"id": "alice", "type": "character", "name": "Alice"})
        self.assertTrue(any("re-introduced" in e for e in errors_of(docs)))

    def test_fact_id_must_match_chapter(self):
        docs = mini_docs()
        docs[1]["facts"][0]["id"] = "c0001-09"
        self.assertTrue(any("id is for chapter 1" in e for e in errors_of(docs)))

    def test_unknown_keys_are_rejected(self):
        docs = mini_docs()
        docs[2]["facts"][0]["same-as"] = docs[2]["facts"][0].pop("same_as")
        self.assertTrue(any("unknown keys ['same-as']" in e for e in errors_of(docs)))

    def test_extract_mode_requires_evidence(self):
        docs = mini_docs()
        errs = errors_of(docs, extract=True)
        self.assertEqual(sum("evidence must be" in e for e in errs), sum(len(d["facts"]) for d in docs))

    def test_known_before_lets_later_batches_validate(self):
        docs = mini_docs()
        ents, facts = model.known_before(docs, 3)
        self.assertEqual(errors_of(docs[2:], known_entities=ents, known_facts=facts), [])
        self.assertNotEqual(errors_of(docs[2:]), [])  # without the registry, ch 3 refers to unknowns

    def test_projection_drops_evidence_and_nulls(self):
        doc = copy.deepcopy(mini_docs()[0])
        doc["facts"][0]["evidence"] = "some quote here"
        doc["facts"][0]["alias"] = None
        out = model.public_projection(doc)
        self.assertNotIn("evidence", out["facts"][0])
        self.assertNotIn("alias", out["facts"][0])
        self.assertEqual(out["facts"][0]["slot"], "status")


class SourceChecks(unittest.TestCase):
    TEXT = ("Chapter 1: The Tower\n\n“I bake bread every morning,” Alice said, smiling at the guard.\n\n"
            "The tower stood over the harbor like a finger raised in warning against the grey northern sea.\n")

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.text_dir = Path(self.tmp.name)
        (self.text_dir / "c0001.txt").write_text(self.TEXT, encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def doc(self, evidence, text="Alice claims to be a baker."):
        return {"chapter": 1, "title": "T", "summary": "Alice arrives.", "entities": [],
                "facts": [{"id": "c0001-01", "about": "alice", "text": text, "evidence": evidence}]}

    def test_real_quote_is_found_despite_straight_quotes(self):
        errs, stats = sources.check_extracts([self.doc('"I bake bread every morning," Alice said')], self.text_dir)
        self.assertEqual((errs, stats["evidence_found"], stats["facts"]), ([], 1, 1))

    def test_fabricated_quote_fails(self):
        errs, stats = sources.check_extracts([self.doc("Alice was secretly a spy all along")], self.text_dir)
        self.assertEqual(stats["evidence_found"], 0)
        self.assertTrue(any("evidence not found" in e for e in errs))

    def test_copied_run_fails(self):
        copied = "The tower stood over the harbor like a finger raised in warning."
        errs, _ = sources.check_extracts([self.doc("I bake bread every morning", text=copied)], self.text_dir)
        self.assertTrue(any("copies 10+ words" in e for e in errs), errs)

    def test_nine_words_pass(self):
        nine = "The tower stood over the harbor like a finger, they say."
        errs, _ = sources.check_extracts([self.doc("I bake bread every morning", text=nine)], self.text_dir)
        self.assertEqual(errs, [])


class Blocks(unittest.TestCase):
    def make_series(self, folder: Path, first: int, last: int):
        (folder / "chapters").mkdir(parents=True)
        model.write_json(folder / "series.json", {"id": "synth", "title": "Synth", "first_chapter": first,
                                                  "last_chapter": last + 50})
        for ch in range(first, last + 1):
            ents = [{"id": "hero", "type": "character", "name": "Hero"}] if ch == first else []
            model.write_json(folder / "chapters" / model.chapter_file(ch), {
                "chapter": ch, "title": f"T{ch}", "summary": f"[[hero]] in {ch}.", "entities": ents,
                "facts": [{"id": f"c{ch:04d}-01", "about": "hero", "text": f"Hero acts in chapter {ch}."}]})

    def test_aligned_blocks_end_at_extracted_range(self):
        with tempfile.TemporaryDirectory() as t:
            series, out = Path(t) / "s", Path(t) / "out"
            self.make_series(series, 7, 215)
            build.build([series], out)
            files = sorted(p.relative_to(out / "synth").as_posix() for p in (out / "synth").rglob("b*/*.json"))
            self.assertIn("b100/0100.json", files)
            self.assertNotIn("b100/0200.json", files)  # 200-299 is not complete through 215
            self.assertIn("b10/0200.json", files)
            self.assertNotIn("b10/0210.json", files)  # 210-219 runs past 215
            self.assertNotIn("b10/0000.json", files)  # would include chapters before 7
            self.assertEqual(sum(f.startswith("b1/") for f in files), 215 - 7 + 1)
            for f in files:
                block = json.loads((out / "synth" / f).read_text(encoding="utf-8"))
                chs = [c["chapter"] for c in block["chapters"]]
                self.assertEqual(chs, list(range(block["start"], block["start"] + block["level"])), f)
            manifest = json.loads((out / "synth" / "manifest.json").read_text(encoding="utf-8"))
            self.assertEqual((manifest["first_chapter"], manifest["extracted_through"]), (7, 215))

    def test_gaps_become_placeholders(self):
        with tempfile.TemporaryDirectory() as t:
            series, out = Path(t) / "s", Path(t) / "out"
            self.make_series(series, 7, 30)
            for ch in range(12, 25):
                (series / "chapters" / model.chapter_file(ch)).unlink()
            meta = model.read_json(series / "series.json")
            model.write_json(series / "series.json", {**meta, "first_chapter": 1})
            build.build([series], out)
            block = json.loads((out / "synth" / "b10" / "0010.json").read_text(encoding="utf-8"))
            self.assertEqual([c["chapter"] for c in block["chapters"]], list(range(10, 20)))
            self.assertEqual([c["chapter"] for c in block["chapters"] if c.get("missing")], list(range(12, 20)))
            first = json.loads((out / "synth" / "b1" / "0001.json").read_text(encoding="utf-8"))
            self.assertEqual(first["chapters"], [build.placeholder(1)])
            manifest = json.loads((out / "synth" / "manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(manifest["covered"], [[7, 11], [25, 30]])

    def test_build_refuses_invalid_series(self):
        with tempfile.TemporaryDirectory() as t:
            series = Path(t) / "s"
            self.make_series(series, 1, 5)
            d = model.read_json(series / "chapters" / "c0003.json")
            d["facts"][0]["about"] = "nobody"
            model.write_json(series / "chapters" / "c0003.json", d)
            with self.assertRaises(SystemExit):
                build.build([series], Path(t) / "out")


class Reconcile(unittest.TestCase):
    """dedupe and merge-entity, the tools that reconcile batches extracted in parallel."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.src = Path(self.tmp.name)
        ex = self.src / "extract"

        def doc(ch, ents, facts, summary):
            model.write_json(ex / model.chapter_file(ch), {"chapter": ch, "title": f"T{ch}", "summary": summary,
                                                            "entities": ents, "facts": facts})
        doc(1, [{"id": "klein", "type": "character", "name": "Klein"}],
            [{"id": "c0001-01", "about": "klein", "text": "Klein wakes.", "evidence": "a b c"}], "[[klein]] wakes.")
        doc(2, [{"id": "klein-moretti", "type": "character", "name": "Klein Moretti"},
                {"id": "klein", "type": "character", "name": "Klein"}],
            [{"id": "c0002-01", "about": "klein-moretti", "text": "He meets [[klein|himself]].", "evidence": "a b c"}],
            "[[klein-moretti]] reflects.")
        text = self.src / "text"
        text.mkdir()
        (text / "c0001.txt").write_text("Chapter 1: T1\n\nKlein wakes up in a strange room today.\n",
                                        encoding="utf-8")
        (text / "c0002.txt").write_text("Chapter 2: T2\n\nThe man said, “Klein Moretti, you are late again,” "
                                        "and laughed.\n", encoding="utf-8")
        # A merge is audited against the book before it writes: the reader's ceiling, and a series for its title,
        # synopsis pieces and ledger.
        model.write_json(self.src / "reader.json", {"ceiling": 2})
        self.series = self.src / "series"
        model.write_json(self.series / "series.json", {"id": "test", "title": "Test Tale", "first_chapter": 1,
                                                       "last_chapter": 2})

    def tearDown(self):
        self.tmp.cleanup()

    def run_cli(self, *args):
        from chapterwise.__main__ import main
        import contextlib, io
        with contextlib.redirect_stdout(io.StringIO()):
            return main(list(args))

    def test_dedupe_keeps_earliest_definition(self):
        self.assertEqual(self.run_cli("dedupe", "--sources", str(self.src)), 0)
        docs = model.load_docs(self.src / "extract")
        self.assertEqual([e["id"] for e in docs[1]["entities"]], ["klein-moretti"])
        self.assertEqual([e["id"] for e in docs[0]["entities"]], ["klein"])

    def test_dedupe_by_name_merges_identical_names_only(self):
        ex = self.src / "extract"
        d2 = model.read_json(ex / "c0002.json")
        d2["entities"].append({"id": "klein-2", "type": "character", "name": "KLEIN"})
        d2["facts"].append({"id": "c0002-02", "about": "klein-2", "text": "Klein again.", "evidence": "a b c"})
        model.write_json(ex / "c0002.json", d2)
        self.assertEqual(self.run_cli("dedupe", "--sources", str(self.src), "--series", str(self.series), "--by-name"),
                         0)
        docs = model.load_docs(ex)
        ids = [e["id"] for d in docs for e in d["entities"]]
        self.assertEqual(sorted(ids), ["klein", "klein-moretti"])  # "Klein Moretti" is not identical to "Klein"
        self.assertEqual(docs[1]["facts"][1]["about"], "klein")

    def test_merge_keeps_earliest_id_and_adds_later_name_as_alias(self):
        self.run_cli("dedupe", "--sources", str(self.src))
        self.assertEqual(self.run_cli("merge-entity", "--sources", str(self.src), "--series", str(self.series),
                                      "klein-moretti", "klein"), 0)
        docs = model.load_docs(self.src / "extract")
        # The earlier id and name win: ids appear in links, so "klein-moretti" must not reach ch 1.
        self.assertEqual(docs[0]["entities"], [{"id": "klein", "type": "character", "name": "Klein"}])
        self.assertEqual(docs[1]["entities"], [])
        self.assertEqual(docs[1]["facts"][0]["about"], "klein")
        self.assertEqual(docs[1]["summary"], "[[klein]] reflects.")
        alias = [f for f in docs[1]["facts"] if f.get("alias")]
        self.assertEqual([(f["id"], f["alias"]) for f in alias], [("c0002-02", "Klein Moretti")])
        self.assertNotIn("klein-moretti", json.dumps(docs))
        errors, _ = model.validate(docs, extract=True)
        self.assertEqual(errors, [])
        ev_errors, stats = sources.check_extracts(docs[1:], self.src / "text")
        self.assertEqual([e for e in ev_errors if "c0002-02" in e], [])  # the generated quote is verbatim


class Epub(unittest.TestCase):
    def test_reads_numbered_chapters_and_drops_credits(self):
        def page(title, paras):
            body = "".join(f"<p>{p}</p>" for p in paras)
            return (f'<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>{title}</title>'
                    f"</head><body><h1>{title}</h1>{body}</body></html>")
        with tempfile.TemporaryDirectory() as t:
            path = Path(t) / "b.epub"
            with zipfile.ZipFile(path, "w") as z:
                z.writestr("META-INF/container.xml",
                           '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>'
                           '<rootfile full-path="OEBPS/content.opf"/></rootfiles></container>')
                z.writestr("OEBPS/content.opf",
                           '<package xmlns="http://www.idpf.org/2007/opf"><manifest>'
                           '<item id="i" href="Text/info.xhtml"/><item id="a" href="Text/a.xhtml"/>'
                           '<item id="b" href="Text/b.xhtml"/><item id="c" href="Text/c.xhtml"/></manifest>'
                           '<spine><itemref idref="i"/><itemref idref="a"/><itemref idref="b"/>'
                           '<itemref idref="c"/></spine></package>')
                z.writestr("OEBPS/Text/info.xhtml", page("Information", ["About this book"]))
                z.writestr("OEBPS/Text/a.xhtml", page("Chapter 7 - First Light",
                                                      ["<strong>Translator: </strong>Someone", "It began.", " "]))
                z.writestr("OEBPS/Text/b.xhtml", page("Chapter 8 (END) - Last &amp; Least", ["It ended."]))
                z.writestr("OEBPS/Text/c.xhtml", page("Chapter 9 No Separator", ["Then this."]))
            summary = epub.ingest(path, Path(t) / "text")
            self.assertEqual((summary["chapters"], summary["first"], summary["last"]), (3, 7, 9))
            self.assertEqual(summary["skipped_spine_items"], ["OEBPS/Text/info.xhtml"])
            self.assertEqual((Path(t) / "text" / "c0007.txt").read_text(encoding="utf-8"),
                             "Chapter 7: First Light\n\nIt began.\n")
            idx = json.loads((Path(t) / "text" / "index.json").read_text(encoding="utf-8"))
            self.assertEqual([c["title"] for c in idx["chapters"]], ["First Light", "Last & Least", "No Separator"])


if __name__ == "__main__":
    unittest.main()


class Pipeline(unittest.TestCase):
    def test_worker_brief_has_no_unfilled_placeholders(self):
        from chapterwise import pipeline
        template = (ROOT.parent / "pipeline" / "WORKER_BRIEF.md").read_text(encoding="utf-8")
        values = dict(series_title="S", lo=1, hi=10, lo4="0001", hi4="0010", context_lo=1, registry_through=0,
                      repo="R", series_dir="D", sources="X", text_dir="T", extract_dir="E")
        out = pipeline.render_brief(template, **values)
        self.assertNotRegex(out, r"\{[a-z_][a-z0-9_]*\}")
        self.assertIn("c0001.txt", out)
        with self.assertRaises(SystemExit):  # a placeholder the caller does not supply fails loudly
            pipeline.render_brief("{lo} {nope}", lo=1)

    def test_plan_batches_lowest_first_and_capped_by_ceiling(self):
        from chapterwise import pipeline
        meta = {"first_chapter": 1, "last_chapter": 100}
        plan = pipeline.plan_batches(meta, published=set(range(5, 9)), extracted={1, 2}, ceiling=30,
                                     batches=4, size=10)
        self.assertEqual(plan, [(3, 4), (9, 18), (19, 28), (29, 30)])
        self.assertEqual(pipeline.plan_batches(meta, set(), set(), 0, 3, 10), [])

    def test_ledger_appends(self):
        from chapterwise import pipeline
        with tempfile.TemporaryDirectory() as t:
            pipeline.log(Path(t), "publish", chapters="1-10", facts=5)
            pipeline.log(Path(t), "merge", detail="x")
            led = pipeline.read_ledger(Path(t))
            self.assertEqual([r["kind"] for r in led], ["publish", "merge"])
            self.assertEqual(led[0]["facts"], 5)
            with self.assertRaises(ValueError):
                pipeline.log(Path(t), "publish", evidence="1/1")

    def test_duplicate_candidates_skip_pairs_joined_through_same_as(self):
        from chapterwise import pipeline
        ents = lambda ch, i, n: {"chapter": ch, "entities": [{"id": i, "type": "character", "name": n}], "facts": []}
        docs = [ents(1, "tris", "Tris"), ents(2, "trissy", "Trissy"), ents(3, "commoner-tris", "Commoner Tris")]
        found = lambda ds: [(c[1], c[4]) for c in pipeline.duplicate_candidates(ds)]
        self.assertIn(("tris", "commoner-tris"), found(docs))  # control: the names alone make them a candidate
        linked = copy.deepcopy(docs)
        linked[1]["facts"] = [{"id": "c0002-01", "about": "tris", "text": "x", "same_as": "trissy"}]
        linked[2]["facts"] = [{"id": "c0003-01", "about": "commoner-tris", "text": "x", "same_as": "trissy"}]
        self.assertNotIn(("tris", "commoner-tris"), found(linked))  # each revealed to be Trissy: not a merge
        one_link = copy.deepcopy(docs)
        one_link[1]["facts"] = linked[1]["facts"]
        self.assertIn(("tris", "commoner-tris"), found(one_link))  # only one of them linked: still a candidate


class GapFilling(unittest.TestCase):
    """Filling an early gap must not leave a later chapter re-introducing an entity (publish checks this)."""

    def doc(self, ch, ents, facts):
        return {"chapter": ch, "title": f"T{ch}", "summary": "S.", "entities": ents, "facts": facts}

    def test_reintroduction_after_filling_gap_is_caught(self):
        later = self.doc(250, [{"id": "klein", "type": "character", "name": "Klein"}],
                         [{"id": "c0250-01", "about": "klein", "text": "Klein reads."}])
        early = self.doc(1, [{"id": "klein", "type": "character", "name": "Klein"}],
                         [{"id": "c0001-01", "about": "klein", "text": "Klein wakes."}])
        self.assertEqual(model.validate([later])[0], [])  # each half is valid on its own
        self.assertEqual(model.validate([early])[0], [])
        errors, _ = model.validate([early, later])
        self.assertTrue(any(model.error_chapter(e) == 250 and "re-introduced" in e for e in errors), errors)
        self.assertEqual(model.error_chapter("ch 25 fact 2: x"), 25)
        self.assertEqual(model.error_chapter("ch 250: x"), 250)
        self.assertIsNone(model.error_chapter("chapter docs are not in strictly increasing order"))


class Synopses(unittest.TestCase):
    def setUp(self):
        from chapterwise import synopsis
        self.s = synopsis
        self.docs = mini_docs()
        self.syn = synopsis.load(ROOT.parent / "tests" / "fixtures" / "mini")

    def errs(self, syn):
        return self.s.validate(self.docs, syn)[0]

    def test_fixture_is_valid_and_cover_prefers_longest(self):
        self.assertEqual(self.errs(self.syn), [])
        alice = [p for ps in self.syn.values() for p in ps if p["about"] == "alice"]
        self.assertEqual([(p["from"], p["to"]) for p in self.s.cover(alice)], [(1, 4)])
        self.assertEqual([(p["from"], p["to"]) for p in self.s.cover([p for p in alice if p["to"] <= 3])], [(1, 2)])

    def piece(self, **kw):
        base = {"about": "alice", "from": 3, "to": 3, "text": "Alice runs to the docks.", "basis": ["c0003-03"]}
        return {**base, **kw}

    def test_each_broken_piece_is_caught(self):
        cases = {
            "filed under another chapter": ({3: [self.piece(to=2)]}, "to = 3"),
            "basis outside its range": ({3: [self.piece(basis=["c0001-01"])]}, "outside 3-3"),
            "basis fact missing": ({3: [self.piece(basis=["c0003-99"])]}, "does not exist"),
            "no basis": ({3: [self.piece(basis=[])]}, "basis must list"),
            "basis not about it": ({3: [self.piece(basis=["c0003-01"])]}, "no basis fact is about"),
            "entity from a later chapter": ({3: [self.piece(about="carol", basis=["c0003-01"])]}, "introduced later"),
            "links a later entity": ({3: [self.piece(text="Alice fears [[carol]].")]}, "links 'carol'"),
            "unpublished chapter": ({9: [self.piece(to=9, **{"from": 9})]}, "no published facts"),
            "extra key": ({3: [{**self.piece(), "evidence": "x"}]}, "exactly keys"),
            "partial overlap": ({3: [self.piece(**{"from": 2}, basis=["c0003-03"])],
                                 4: [self.piece(**{"from": 3, "to": 4}, basis=["c0004-02"])]}, "partly overlap"),
        }
        for name, (syn, needle) in cases.items():
            with self.subTest(name):
                errs = self.errs(syn)
                self.assertTrue(any(needle in e for e in errs), f"{name}: {errs}")

    def test_todo_lists_active_entities_without_a_piece(self):
        self.assertEqual(self.s.todo(self.docs, self.syn, 3, 4, 2), [])  # 1-4 covers alice, 4-4 covers carol
        rows = self.s.todo(self.docs, {2: self.syn[2]}, 3, 4, 2)  # only alice's 1-2 piece exists
        self.assertEqual([(r["id"], len(r["own"])) for r in rows], [("alice", 4), ("carol", 2)])
        self.assertEqual([(p["from"], p["to"]) for p in rows[0]["prior"]], [(1, 2)])

    def test_merge_rewrites_synopses(self):
        with tempfile.TemporaryDirectory() as t:
            self.s.write_pieces(Path(t), 4, [{"about": "carol", "from": 4, "to": 4,
                                             "text": "[[carol]] meets [[bob|the guard]].", "basis": ["c0004-01"]}])
            self.assertEqual(self.s.rewrite_ids(Path(t), "carol", "hunter"), 1)
            p = self.s.load(Path(t))[4][0]
            self.assertEqual((p["about"], p["text"]), ("hunter", "[[hunter]] meets [[bob|the guard]]."))


class Rollups(unittest.TestCase):
    def test_rollup_todo(self):
        from chapterwise import synopsis
        pc = lambda a, lo, hi: {"about": a, "from": lo, "to": hi, "text": "t", "basis": ["x"]}
        syn = {10: [pc("a", 1, 10), pc("b", 1, 10)], 20: [pc("a", 11, 20), pc("b", 11, 20)], 30: [pc("a", 21, 30)],
               50: [pc("b", 1, 50)]}
        rows = synopsis.rollup_todo(syn, 1, 50, 2)
        self.assertEqual([(r["id"], len(r["pieces"])) for r in rows], [("a", 3)])  # b already has 1-50


class NameEvidence(unittest.TestCase):
    def test_matches_across_quote_style_and_case(self):
        from chapterwise.__main__ import _name_evidence
        text = "Chapter 1: T\n\nHe wanted to read all of Emperor Roselle’s diary from cover to cover, slowly.\n\nThe mysterious Space Above the gray fog."
        ev = _name_evidence(text, "Emperor Roselle's diary", span=2)
        self.assertEqual(ev, "all of Emperor Roselle’s diary from cover")  # verbatim, curly apostrophe kept
        self.assertIn("Space Above the gray fog", _name_evidence(text, "space above the gray fog", span=1))
        self.assertIsNone(_name_evidence(text, "Melissa Moretti"))
