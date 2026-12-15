# Writing lore articles

A **lore article** tells one entity's story the way a good wiki page does: what it is, what the story has
established, what characters claim, and what is still open. It replaces the synopsis pieces
(`pipeline/SYNOPSIS.md`) on pages that have one.

A reader sees the article as of the chapter they have finished. You do not write one article per chapter. You
write **blocks**, each dated with the chapter it becomes true to say, and the page assembles the blocks a reader
has reached.

## Format

One file per entity: `data/<series>/lore/<entity-id>.json`.

```json
{
  "about": "city-of-silver",
  "written_through": 492,
  "sections": [{"key": "place", "title": "The city"}, {"key": "open", "title": "Open questions"}],
  "blocks": [
    {"id": "place-sky", "section": "place", "order": 10, "from": 137,
     "text": "No sun, moon or stars can be seen from the city. Lightning lights its streets, and residents treat the hours without lightning as night.",
     "basis": ["c0137-05"]},
    {"id": "place-sky-b", "section": "place", "order": 10, "from": 138, "replaces": ["place-sky"],
     "text": "No sun, moon or stars can be seen from the city. Lightning lights its streets, and residents treat the hours without lightning as night and mark their days by how often it strikes. Successive Chiefs count 2,582 years of [[humanitys-dark-ages|darkness]].",
     "basis": ["c0137-05", "c0138-03"]}
  ]
}
```

- A reader at chapter R sees every block with `from` <= R, except blocks that a visible block `replaces`.
- `section` is a key from `sections`, or `lede` for the opening. Sections show in the listed order. A section
  with no visible block is hidden, so a section can start late.
- Inside a section, blocks sort by (`order`, `from`). Number `order` in tens.
- `replaces` lists older blocks of the same file, in any section. There is no "until" field: an end date inside
  an early block would tell an early reader that something changes.
- `basis` lists the fact ids the text rests on. `from` is at least the chapter of the newest one.
- `written_through` is the last chapter whose facts you have read for this entity.
- Each new lede replaces the one before it.
- Ids and section keys ship to the reader with the block. Name them for what the block says at its own chapter.

## Sources

```
python -I tools/lore_sources.py --series data/lotm --entity <id> --through <chapter>
```

This prints every published fact about the entity, about its parts and linking to it, then the entities those
facts mention with the chapter and the names the data gives them.

- Use only published facts. Do not open the book. Do not use what you remember of the series or its fandom. If
  you know something the facts do not state, leave it out.
- Every claim in a block must follow from that block's `basis` facts. When a new version of a block keeps an old
  sentence, keep that sentence's basis ids.
- When the article needs an event that belongs mostly to another entity, run the tool on that entity too and
  cite its facts.
- A fact's wording carries its certainty. "Klein thinks", "Derrick says" and "is rumored" stay attributed in
  your sentence.

## Method

1. Read all the facts once. List the **beats**: the chapters where what a reader knows about this entity changes.
   A new name, a new place in the story, an answer, a new doubt and a new arc are beats. A repeated mention is
   not.
2. Write the article as of the first beat: a lede, and as many sections as the facts fill.
3. Walk the beats in order. At each one, read the article as it stands and choose:
   - **Add** a block when the beat brings something new and the existing text is still right.
   - **Replace** a block when its text has become wrong, misleading, badly framed or cramped. The new block
     repeats what still holds and works the new fact in where it belongs.
   - **Replace the lede** when the one-sentence answer to "what is this and why does it matter now" has changed.
4. Date a block that adds something at its newest basis fact. Cite each fact about the entity in a block dated
   at that fact's own chapter, even when this costs one more version of a block. A fact first cited by a block
   dated after it is missing from the page for every reader in between.
5. Render the article at every beat and at a few chapters between (see Checking). Each render must read as a
   finished article written at that chapter. If it reads as a log of additions, replace blocks until it does not.

Prefer adding to replacing in story sections, where order is chronological. Prefer replacing in descriptive
sections, where a paragraph on one subject should stay one paragraph.

### Retelling older arcs

A long story cannot keep every arc at full length. Tell the current arc and the one before it in detail. When a
new arc begins, replace the blocks of older arcs with one or two shorter blocks dated at that beat, and list
every block they stand in for in `replaces`. The trigger is length and nothing else. Decide what to keep in the
short version by how much the text dwelt on it, as you would for any block.

## Sections

Every article opens with a lede and ends with Open questions when it has any. Between them, use this menu.
Keys are fixed. Titles may fit the entity ("The city" for a city). Leave out a section the facts cannot fill.

| Type | Sections, in order (key: default title) |
|---|---|
| Character | `story`: Story. `nature`: Who he is / Who she is / Who they are. `powers`: Powers and belongings. `open`: Open questions |
| Place | `place`: The place. `past`: Its past. `events`: In the story. `open`: Open questions |
| Group | `what`: What it is. `past`: Its past. `events`: In the story. `members`: Known members. `open`: Open questions |
| Item | `what`: What it is. `past`: Where it came from. `events`: In the story. `open`: Open questions |
| Event | `before`: Before. `events`: What happened. `after`: Aftermath. `open`: Open questions |
| Concept | `what`: What is established. `claims`: What is said. `open`: Open questions |

- **Lede.** One or two sentences: what the entity is, why it matters at this chapter, and the question that hangs
  over it if there is one. Use the name the reader knows at that chapter. Before the data names a character,
  describe them ("A blond teenage boy kneels in prayer before a clear crystal ball"). Previews show only the
  first sentence, so keep it under 140 characters and make it stand alone.
- **Story / In the story / What happened.** Events in the order the story tells them, with causes, in prose. A
  character's page is mostly this section. A place's page tells only the events that happen to the place, and
  links to the character pages for the rest.
- **The place / What it is.** What a visitor would find and how it works. One block per subject (sky, law, rulers,
  worship), ordered from the most dwelt-on.
- **Its past.** History as characters tell it, attributed to the teller. Order by the time described, oldest
  first.
- **Who he is.** Aims, manner and how others read the character, each tied to something shown. No adjectives the
  facts do not support.
- **Powers and belongings.** What the character can do and carries as of this chapter. Replace the rank block at
  each advance.
- **Known members.** The only place a list is allowed.
- **Open questions.** See below.

No trivia section, no quotes section, no status line. A detail that fits no paragraph is left out.

### Open questions

This section holds the mystery and the teases. One block per question, opening with the question itself:

```
"Is this the [[forsaken-land-of-god|Forsaken Land of God]], which [[roselle-gustav|Roselle]]'s fleet sought without success? [[klein-moretti|Klein]] thinks it likely but cannot rule out other sunless regions. The story has not said."
```

- A question qualifies only if the text drew attention to it by the block's chapter: a character asks, doubts or
  wonders, the narration says something is unknown, or the point has come up at least twice. A detail that only
  looks suspicious to you does not qualify.
- Give the evidence in reading order and name who holds each view. Set conflicting accounts side by side and do
  not pick one. Theories come only from characters.
- End every open point the same flat way: "The story has not said", with the missing thing named when that
  helps. Never "not yet".
- Before you write that the story has not said something, search the facts of every entity involved, up to that
  chapter. Another page's facts may hold the answer.
- When a later beat adds a view, replace the block. When a later beat answers the question, replace the block
  with the answer, placed in the section where the answer belongs. A block in any section can replace an open
  question.

## Voice

- Story events in the present tense ("Derrick kills both of his dying parents"). The present does not hint that
  a state has ended. Use the past tense for what happened before the story and for events an older, shortened
  arc looks back on.
- Plain statements for what the narration confirms. "Says", "claims", "believes", "suspects", "wonders" for
  characters. Keep "learns", "finds" and "discovers" for things the narration confirms, because they assert
  truth.
- Write in your own words. The check rejects a block that copies a run of words from a chapter.
- Link an entity as `[[id|label]]`, once per block at most, and only with ids from the facts. Skip the link when
  an earlier block of the same section already carries it and the two are always shown together.
- Follow `WRITING.md`.

## Spoiler rules

- A block may use only facts up to its own `from`. This includes its framing: do not arrange an early paragraph
  around something that matters later.
- Weigh each detail by how many facts touch it by the block's chapter. A detail with one fact gets a clause or
  nothing, whatever you suspect about its future.
- Use a name only from the chapter where the data gives it. The sources tool lists names with chapters.
- Words that point past the reader's chapter are banned: later, eventually, would go on to, will (outside a
  character's attributed words), at first, initially, originally, the late, until (marking a change to come),
  not yet, yet to, little did, for now, for the time being, foreshadow. Use "first" only when a second instance
  is visible at the same chapter.
- Do not write "former", "current", "still alive" or any status that implies its own end. Say what the facts say
  at that chapter.
- A link may point only to an entity that exists at the block's chapter.

## Length

Count the facts the sources tool prints for the entity through a chapter. The article at that chapter stays
under these sizes:

| Facts printed | Words visible | Shape |
|---|---|---|
| 1-5 | up to 100 | lede, plus one or two blocks if the facts hold them |
| 6-15 | up to 350 | lede and two or three short sections |
| 16-50 | up to 700 | the full menu where the facts fill it |
| over 50 | about 900, never over 1,000 | the full menu, older arcs retold short |

A lede is one or two sentences. A block is one to four sentences. These are ceilings: an entity with thin facts
gets a short article. Do not pad a section to match another page.

## Checking

```
python -I tools/lore_sources.py --series data/lotm --render data/lotm/lore/<id>.json --at <chapter>
python -m chapterwise check --series data/lotm --sources <sources>
```

- Render at every chapter that appears as a `from`, and at three or four chapters between. Read each as a reader
  at that chapter. Look for a sentence said twice, a pronoun with no owner, a section holding one stray block, a
  paragraph that only makes sense with a block that is not there, and a count over the table above.
- At each render, confirm every "The story has not said" is true as of that chapter.
- The check command reports unknown basis facts, a `from` before its basis, links to entities introduced later,
  names used before the data gives them, forward-pointing words and copied runs. Fix every error. Read every
  warning: "first", "until" and "will" are allowed only when they point at nothing ahead.
- An entity's name can match an ordinary phrase. If the check says a phrase names a later entity, reword it.
- The check cannot tell whether a claim follows from its basis. Read each block against its basis facts before
  you finish.

### Before you finish

A first review of two articles found these faults most often. Check each block and each render for them.

- **Complete basis.** Every detail in a block has its fact in that block's `basis`, down to a clause such as
  "at dawn". A fact you used from memory of the sources and did not list counts as unsupported.
- **Attribution survives a retelling.** When a shorter version or a lede restates a claim, it keeps the teller.
  "By a trader's secondhand account the gate is sealed" does not become "the sealed gate".
  "Thinks" does not become "finds".
- **Qualifiers stay.** If the fact says "in his own land he has never met an outsider", the block keeps "in his
  own land". Dropping it can contradict another block in the same render.
- **Open questions follow the facts.** Search the narration before you call something unsaid. Replace the
  question at the beat that adds a view or answers part of it. Start it at the beat where the text raises it, not
  at the earliest mention.
- **Names are introduced in every render.** The earliest mention of a person in each section says who they are.
  A retelling often removes the block that did this, so check again after each one. The same goes for an event a
  block leans on: "still in exile" needs the exile told in the same render.
- **Each point once per render.** A lede, a story block and an open question may touch the same event, but each
  says something different about it.
- **One name per thing.** If the facts give two names for one god or one land, pick one for the whole article,
  or give both together once.
- **Story order inside a section.** After a replacement, check that `order` still puts events in the order they
  happened.
- **Facts cited at their own chapter.** See step 4 of the method.
- **Lede first sentence.** Under 140 characters, readable alone.
