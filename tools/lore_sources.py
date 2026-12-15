"""Gather what a lore writer may use for one entity, or show a lore article as a reader sees it.

    python -I tools/lore_sources.py --series data/lotm --entity city-of-silver --through 492
    python -I tools/lore_sources.py --series data/lotm --render data/lotm/lore/city-of-silver.json --at 200

Sources mode prints, chapter by chapter up to --through, every published fact about the entity,
every fact that links to it, and facts about its parts (ids that start with the entity's id and a
hyphen). It then lists each entity those facts link to, with the chapter it first appears and the
names the facts give it, so a writer knows which names a block may use from which chapter.

Render mode prints the article for a reader who has finished chapter --at: the newest lede, then
each section's blocks with from <= at, leaving out any block that a visible block replaces.

The code is in chapterwise/lore.py, which also has `python -m chapterwise lore-sources` and
`lore-render`, and the checks that `python -m chapterwise check` runs on every article.
"""
import argparse
import sys
from pathlib import Path

# -I leaves the script's folder off the path; the package sits one folder up.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from chapterwise import lore  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--series", required=True)
    parser.add_argument("--entity")
    parser.add_argument("--through", type=int)
    parser.add_argument("--render")
    parser.add_argument("--at", type=int)
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    if args.render:
        if args.at is None:
            parser.error("--render needs --at")
        lore.render(args.render, args.at)
    elif args.entity and args.through:
        lore.sources(args.series, args.entity, args.through)
    else:
        parser.error("give --entity and --through, or --render and --at")


if __name__ == "__main__":
    main()
