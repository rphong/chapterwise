import shutil
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from chapterwise import build, model


class RecapBuild(unittest.TestCase):
    def test_files_match_manifest_and_source(self):
        source = Path(__file__).parent / "fixtures" / "mini"
        with TemporaryDirectory() as tmp:
            out = Path(tmp)
            build.build([source], out)
            manifest = model.read_json(out / "mini/manifest.json")
            files = sorted((source / "recap").glob("c*.json"))
            self.assertTrue(files)
            self.assertEqual(manifest["recap"], [int(p.stem[1:]) for p in files])
            for path in files:
                self.assertEqual(model.read_json(out / "mini/recap" / path.name), model.read_json(path))

    def test_refuse_misplaced_piece_private_field_and_late_basis(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            series = root / "mini"
            shutil.copytree(Path(__file__).parent / "fixtures" / "mini", series)
            path = series / "recap/c0002.json"
            for change in ({"to": 3}, {"evidence": []}, {"basis": ["c0003-01"]}, {"basis": None}):
                with self.subTest(change=change):
                    doc = model.read_json(Path(__file__).parent / "fixtures/mini/recap/c0002.json")
                    doc["pieces"][0].update(change)
                    model.write_json(path, doc)
                    with self.assertRaises(SystemExit):
                        build.build([series], root / "out")
