"""Exercise the publication command with the real checker and synthetic chapters."""
import io
import json
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from chapterwise import model, recap
from chapterwise.__main__ import main
from tools import check_recap


def span(first, last):
    sentence = " ".join(["sample"] * 20) + "."

    def piece(ch, sentences):
        return {"text": " ".join([sentence] * sentences), "basis": [f"c{ch:04d}-01"]}

    return {
        "series": "lotm", "from": first, "to": last,
        "notes": [{"chapter": ch, **piece(ch, 2), "evidence": [{"quote": f"private sample {ch}"}]}
                  for ch in range(first, last + 1)],
        "blocks": [{"from": ch, "to": ch + 9, **piece(ch, 6)} for ch in range(first, last - 8, 10)],
        "rollups": [{"from": 1, "to": 50, **piece(50, 13)}] if first == 1 else [],
    }


class PublishRecap(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory(dir=Path(__file__).parent)
        self.addCleanup(tmp.cleanup)
        self.series = Path(tmp.name) / "public"
        self.sources = Path(tmp.name) / "private"
        self.input = self.sources / "recap"
        self.input.mkdir(parents=True)
        (self.sources / "text").mkdir()
        # publish-recap audits what it writes against the book: the series needs its title, the sources a ceiling.
        model.write_json(self.series / "series.json", {"id": "lotm", "title": "Sample Saga"})
        model.write_json(self.sources / "reader.json", {"ceiling": 50})
        ceiling = patch.object(check_recap, "CEILING", 50)
        ceiling.start()
        self.addCleanup(ceiling.stop)
        for ch in range(1, 51):
            model.write_json(self.series / "chapters" / model.chapter_file(ch), {
                "chapter": ch, "entities": [{"name": f"Person {ch}"}],
                "facts": [{"id": f"c{ch:04d}-01", "text": f"Fact {ch}."}],
            })
            (self.sources / "text" / f"c{ch:04d}.txt").write_text(f"private sample {ch}", encoding="utf-8")

    def publish(self, expected=0):
        output = io.StringIO()
        with redirect_stdout(output):
            status = main(["publish-recap", "--series", str(self.series), "--sources", str(self.sources)])
        self.assertEqual(status, expected, output.getvalue())
        return output.getvalue()

    def test_projection_and_cross_span_rollup_survive_updates(self):
        # A rollup for chapters 1-50 is ready in the first file, before the final notes.
        a, b = span(1, 40), span(41, 50)
        # Paragraph, escaped backslash followed by n, then backslash and a real break.
        a["rollups"][0]["text"] += "\n\nNew paragraph. Literal \\n and \\\nnew line."
        first = self.input / "recap-1-40.json"
        model.write_json(first, a)
        self.publish()
        self.assertEqual(set(recap.load(self.series)), set(range(1, 41)) | {50})
        raw = (self.series / "recap/c0050.json").read_text(encoding="utf-8")
        self.assertNotIn(r"\nNew", raw)
        self.assertEqual(json.loads(raw)["pieces"][0]["text"], a["rollups"][0]["text"])
        first.write_text("{", encoding="utf-8")
        model.write_json(self.input / "recap-41-50.json", b)
        self.publish()
        self.publish()
        actual = {}
        for path in (self.series / "recap").glob("*.json"):
            self.assertNotIn("private sample", path.read_text(encoding="utf-8"))
            doc = model.read_json(path)
            self.assertEqual(set(doc), {"chapter", "pieces"})
            self.assertEqual(path.name, model.chapter_file(doc["chapter"]))
            for p in doc["pieces"]:
                self.assertEqual(set(p), {"from", "to", "kind", "text", "basis"})
                self.assertEqual(p["to"], doc["chapter"])
                key = (p["kind"], p["from"], p["to"])
                self.assertNotIn(key, actual)
                actual[key] = (p["text"], p["basis"])
        expected = {}
        for doc in (a, b):
            for p in doc["notes"]:
                expected["note", p["chapter"], p["chapter"]] = (p["text"], p["basis"])
            for kind in ("block", "rollup"):
                for p in doc[kind + "s"]:
                    expected[kind, p["from"], p["to"]] = (p["text"], p["basis"])
        self.assertEqual(actual, expected)

    def test_unencodable_update_preserves_prior_chapters_and_allows_next_span(self):
        path = self.input / "recap-10-11.json"
        update = span(10, 11)
        model.write_json(path, update)
        self.publish()
        original = recap.load(self.series)
        update["notes"][0]["text"] = "Changed " + update["notes"][0]["text"]
        update["notes"][1]["text"] = "\udc00" + update["notes"][1]["text"]
        path.write_text(json.dumps(update), encoding="utf-8")
        model.write_json(self.input / "recap-12-13.json", span(12, 13))
        self.assertIn("skipped " + path.name, self.publish())
        after = recap.load(self.series)
        self.assertEqual(set(after), {10, 11, 12, 13})
        self.assertEqual({ch: after[ch] for ch in (10, 11)}, original)

    def test_a_span_the_spoiler_audit_flags_is_refused_and_nothing_is_written(self):
        # The book first names Quorvane in chapter 45; a note filed at chapter 10 that names them is a leak.
        (self.sources / "text" / "c0045.txt").write_text("private sample 45 Quorvane", encoding="utf-8")
        update = span(10, 11)
        clean = update["notes"][0]["text"]
        update["notes"][0]["text"] = clean.replace("sample", "Quorvane", 1)
        model.write_json(self.input / "recap-10-11.json", update)
        report = self.publish(expected=1)
        target = (self.series / "recap" / "c0010.json").as_posix()
        self.assertIn(f'ERROR: spoiler audit: {target}:8  name  "quorvane"  first in the book at chapter 45, '
                      f"file's limit 10", report)
        self.assertIn("nothing published: 1 spoiler audit error(s) in the 2 recap file(s) to write", report)
        self.assertFalse((self.series / "recap").exists(), "the clean file for chapter 11 is not written either")
        update["notes"][0]["text"] = clean
        model.write_json(self.input / "recap-10-11.json", update)
        self.publish()
        self.assertEqual(set(recap.load(self.series)), {10, 11})

    def test_reject_whole_bad_spans_and_publish_the_rest(self):
        (self.input / "recap-2-3.json").write_text("{", encoding="utf-8")
        partial = span(4, 5)
        partial["notes"].pop()
        model.write_json(self.input / "recap-4-5.json", partial)
        bad = span(6, 7)
        bad["notes"][-1]["evidence"][0]["quote"] = "absent private quote"
        model.write_json(self.input / "recap-6-7.json", bad)
        late = span(8, 9)
        late["notes"][-1]["basis"] = ["c0010-01"]
        model.write_json(self.input / "recap-8-9.json", late)
        report = self.publish(expected=1)
        self.assertFalse((self.series / "recap").exists())
        self.assertNotIn("absent private quote", report)
        for path in self.input.glob("*.json"):
            self.assertIn("skipped " + path.name, report)
        model.write_json(self.input / "recap-10-11.json", span(10, 11))
        model.write_json(self.input / "recap-12-13.json", span(12, 13))
        self.publish()
        self.assertEqual(set(recap.load(self.series)), {10, 11, 12, 13})
