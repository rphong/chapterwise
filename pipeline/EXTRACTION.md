# Extracting facts from a chapter

This is the brief for whoever (person or model) turns chapter text into facts. Read all of it once.

## The one rule

**Write only what this chapter and the chapters before it put on the page.** If you already know the
story (from memory, a wiki, an adaptation), that knowledge is the enemy here. A fact that is true later
but not yet stated is a spoiler. Hidden identities, future deaths, true motives and later names stay out
until the chapter you are reading states them.

When the chapter shows a belief, deception or guess, attribute it: "Klein suspects ...", "X claims ...",
"Y appears to ...". Do not resolve it from outside knowledge.

## Inputs

- The chapter text: `<sources>/text/cNNNN.txt` (private; never copy it into the repository).
- The registry: what earlier chapters already introduced. Print it with
  `python -m chapterwise registry --series data/<series> --through <N-1> [--facts 3]`.
  Reuse those entity ids. Never introduce an entity that the registry already has.

## Output

One file per chapter: `<sources>/extract/cNNNN.json` (private, because it holds evidence quotes).

```json
{
  "chapter": 250,
  "title": "Rich Experience in Courting Death",
  "summary": "2-4 sentences in your own words, with [[entity-id]] or [[entity-id|label]] links.",
  "entities": [
    {"id": "klein-moretti", "type": "character", "name": "Klein Moretti"}
  ],
  "facts": [
    {
      "id": "c0250-01",
      "about": "klein-moretti",
      "text": "Own-words statement, may link [[other-id]].",
      "evidence": "A verbatim quote from this chapter, 5-30 words, that supports the fact.",
      "slot": "location",
      "alias": null,
      "same_as": null,
      "corrects": null
    }
  ]
}
```

- `title`: the chapter title from the first line of the text file, without "Chapter N:".
- `summary`: what happens, for someone who read it weeks ago. Own words. No quotes.
- `entities`: only the entities **first introduced in this chapter** (not already in the registry or in
  your own earlier chapter files). `type` is one of `character`, `group`, `place`, `item`, `concept`,
  `event`. Every entity you introduce must be the `about` of a fact or linked from a fact or the summary.
- `facts`: 6-15 per chapter. Fact ids are `c` + 4-digit chapter + `-` + 2-digit counter.

### What makes a good fact

Pick what a returning reader needs: who someone is, what they want, who they work for, what they can do,
where they are, what changed (death, promotion, new ability, new name), what the reader now knows that
characters do not, and open threads. Skip scenery and one-off trivia.

**Places and events get their own pages, so give them entities.** Readers browse Characters, Places and
Events separately.
- A **place** is any named location the story returns to or that matters: a city, street, building, room,
  ruin or realm. Facts say what it is, who is based there and what happened there. <!-- prose-lint: allow -->
- An **event** is a named or clearly bounded happening with consequences: a battle, ritual, meeting, death,
  heist, incident or ceremony. Give it an id from the text's own name for it, or a plain descriptive one
  (`tingen-docks-ambush`), never one that gives away a later outcome. Facts say where and when it happened,
  who took part and what it changed. Later chapters add facts as its consequences or truth come out.

Each fact stands alone: name the subject, and link other entities with `[[id]]`. Max 400 characters.
**Never copy a run of 10 or more words from the chapter** into `text` or `summary`; the checker rejects it.

### Evidence

`evidence` is copied **exactly** from the chapter text file: one contiguous span, 5-30 words, ideally from
one paragraph, keeping the original punctuation and curly quotes. The checker searches for it in that
chapter and fails the fact if it is not there. Evidence never leaves the private extract file.

### Optional fields (omit or null when unused)

- `slot`: the fact replaces the subject's earlier value for this slot. Use `status` (alive, dead, missing,
  imprisoned, sealed...), `location` (where they are now), `sequence` (Beyonder pathway and sequence),
  `role` (job, position, cover identity in use), `affiliation` (group membership). Write the text so it
  reads on its own: "Klein is now based in Backlund", not "Moved".
  `name` is special: when a character known only by a description (the gray-eyed inspector) is named,
  add a fact with `"slot": "name"` and the name in `alias`. From that chapter the page goes by the new name.
- `alias`: this chapter reveals or uses another name for the subject (cover identity, title, nickname,
  fuller name). Put the name in `alias`, and say in `text` how it is used.
- `same_as`: this chapter reveals the subject is the same being as another entity id.
- `corrects`: this chapter reveals that an earlier fact (by id, from the registry with `--facts`) was false
  or misleading. The earlier fact stays visible to readers before this chapter.

### Entity ids

Lowercase ASCII words joined by hyphens, from the fullest name **this chapter** gives: `klein-moretti`,
`sergeant-faxine`, `holy-wind-cathedral`, `sealed-artifact-2-049`. Strip accents (`Brontë` -> `Bronte`).
A character known only by a description gets an id from it (`feysac-ambassador`). Groups and families keep
their own ids (`antigonus-family`).

## Check your work

```
python -m chapterwise check-extract --series data/<series> --sources <sources> --chapters 250-259
```

Fix every ERROR. Warnings about possible duplicate names deserve a look. "Evidence found verbatim n/n" must
show n equal to the fact count.
