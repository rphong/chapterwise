# Extracting facts from a chapter

Everyone extracting facts, human or model, must read this brief in full.

## Spoilers

Use only this chapter and earlier ones. Ignore memory, wikis and adaptations. Even a true fact
is a spoiler until the book states it. This includes hidden identities, future deaths, true motives
and later names.

Attribute beliefs, deceptions and guesses. Write "Klein suspects ...", "X claims ..." or
"Y appears to ...". Never settle the question with outside knowledge.

## Inputs

- Read `<sources>/text/cNNNN.txt` privately. Never copy it into the repository.
- Print the registry of entities introduced before this chapter with
  `python -m chapterwise registry --series data/<series> --through <N-1> [--facts 3]`.
  Reuse those ids. Never introduce a registered entity again.

## Output

Write one `<sources>/extract/cNNNN.json` per chapter. Keep it private because it contains evidence quotes.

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

- For `title`, take the first line of the chapter file and drop "Chapter N:".
- Write `summary` in your own words for someone who read the chapter weeks ago. No quotes.
- List only first appearances in `entities`. Check both the registry and your earlier chapter files.
  Set `type` to `character`, `group`, `place`, `item`, `concept` or `event`. Each new entity must
  appear in `about` or as a link in a fact or the summary.
- Write 6-15 `facts` per chapter. Each fact id starts with `c`, followed by the 4-digit chapter,
  `-` and a 2-digit counter.

## Choosing facts

Focus on identity, goals, loyalties, employers, abilities and whereabouts. Record changes such as
a death, promotion, new ability or new name. Include open questions and what readers know that
characters don't. Skip scenery and one-off trivia.

Readers browse Characters, Places and Events separately. Give places and events their own entities.

- A **place** is a named location that matters or recurs, such as a city, street, building, room,
  ruin or realm. Say what it is, who is based there and what happened there. <!-- prose-lint: allow -->
- An **event** is a named or clearly bounded incident with consequences, such as a battle, ritual,
  meeting, death, heist or ceremony. Base the id on the book's name for it or a plain description
  (`tingen-docks-ambush`). Never reveal a later outcome in the id. Record when and where it happened,
  who took part and what changed. Add later consequences and revelations as they come out.

Each fact must stand alone. Name the subject and link other entities with `[[id]]`. Limit each fact
to 400 visible characters. Never copy 10 or more consecutive words from the chapter into `text`
or `summary`. The checker rejects such runs.

## Evidence

Copy one continuous span of 5-30 words into `evidence`, preferably from one paragraph. Match the
chapter file exactly, including punctuation and curly quotes. The checker fails the fact if it can't
find the quote in that chapter. Keep evidence in the private extract file.

## Optional fields

Omit unused fields or set them to `null`.

- A `slot` replaces the subject's earlier value. Use `status` (alive, dead, missing, imprisoned,
  sealed...), `location` (current whereabouts), `sequence` (Beyonder pathway and sequence), `role`
  (job, position or current cover identity) or `affiliation` (group membership). Write "Klein is now
  based in Backlund". "Moved" leaves out who and where.
- When the book names someone known only by description (the gray-eyed inspector), add a fact with
  `"slot": "name"` and put the name in `alias`. The page takes that name from this chapter on.
- Put any other name used or revealed here (cover identity, title, nickname or fuller name) in
  `alias`. Explain its use in `text`.
- Set `same_as` to the other entity's id when this chapter reveals they are the same being.
- Set `corrects` to the id of an earlier fact this chapter shows was false or misleading. Find the
  id in the registry with `--facts`. Readers before this chapter still see the earlier fact.

## Entity ids

Use the fullest name this chapter gives. Join lowercase ASCII words with hyphens, as in
`klein-moretti`, `sergeant-faxine`, `holy-wind-cathedral` and `sealed-artifact-2-049`.
Strip accents (`Brontë` -> `Bronte`). For unnamed characters, use the description
(`feysac-ambassador`). Give groups and families their own ids (`antigonus-family`).

## Check your work

```
python -m chapterwise check-extract --series data/<series> --sources <sources> --chapters 250-259
```

Fix every ERROR and review warnings about duplicate names. Both numbers in
`evidence found verbatim n/n` must equal the fact count.
