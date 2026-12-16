"""Gather what a lore writer may use for one entity, or show a lore article as a reader sees it.

    python -I tools/lore_sources.py --series data/lotm --entity city-of-silver --through 492
    python -I tools/lore_sources.py --series data/lotm --entity city-of-silver --through 492 --chapters
    python -I tools/lore_sources.py --series data/lotm --entity city-of-silver --after 180 --through 250
    python -I tools/lore_sources.py --series data/lotm --render data/lotm/lore/city-of-silver.json --at 200
    python -I tools/lore_sources.py --series data/lotm --render data/lotm/lore/city-of-silver.json --lengths

Sources mode prints, chapter by chapter up to --through, every published fact about the entity,
about its parts and linking to it. A part is an entity whose id starts with the entity's id and a
hyphen and that a published fact up to --through links to the entity, either way: the data has no
part-of field, and the id alone is not enough. The Facts line counts these, as the length table does.
Then, apart and not counted, come the facts whose text names the entity without a link: by its name,
or by an alias from the chapter the facts give it. Last comes each entity those facts mention, with
the chapter it first appears and every name the facts give it up to --through, so a writer knows
which names a block may use from which chapter.

--chapters prints only the chapters that have such facts, with a count of each kind and no fact
text, so a writer can plan the beats without reading ahead.

--after A prints only the facts from chapters A+1 to --through, the story pieces that end in those
chapters, and the entities those facts mention, with every name the facts give them up to --through.
Writing one stretch at a time this way keeps facts from later chapters off the screen.

Render mode prints the article for a reader who has finished chapter --at: the newest lede, then
each section's blocks with from <= at, leaving out any block that a visible block replaces.

--lengths, with --render, prints instead the article's length at each chapter where it changes:
the words shown, the facts the sources tool counts then, the limit the length table in
pipeline/LORE.md sets for that count, and the two as a fraction. With --at, the table stops there;
without it, at the last published chapter.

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
    parser.add_argument("--after", type=int)
    parser.add_argument("--chapters", action="store_true")
    parser.add_argument("--render")
    parser.add_argument("--at", type=int)
    parser.add_argument("--lengths", action="store_true")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    if args.render:
        if args.at is None and not args.lengths:
            parser.error("--render needs --at, or --lengths")
        if args.after is not None or args.chapters:
            parser.error("--after and --chapters go with --entity and --through")
        if args.lengths:
            lore.lengths(args.render, args.series, args.at)
        else:
            lore.render(args.render, args.at)
    elif args.lengths:
        parser.error("--lengths goes with --render")
    elif args.entity and args.through:
        if args.after is not None and not 0 <= args.after < args.through:
            parser.error("--after must be 0 or more and below --through")
        lore.sources(args.series, args.entity, args.through, args.after, args.chapters)
    else:
        parser.error("give --entity and --through, or --render and --at")


if __name__ == "__main__":
    main()
