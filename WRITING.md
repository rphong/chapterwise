# Writing

<!-- prose-lint: skip-file (this page lists the signs it warns about) -->

This applies to every word in the project: the site's interface copy, the README, design notes, briefs, code
comments, registry notes and commit messages.

## On the page

- Say only what the screen does not already show. A name, a number or a mark in a legend beats a sentence.
- Labels are nouns or verbs: "Index", "Read through", "Back to now". Not instructions in full sentences.
- Teach by doing, not by telling. If a reader needs a sentence to understand a control, fix the control first.
- No marketing voice: no "discover", "unlock", "journey", "explore the world of", no exclamation marks.
- Count the words of explanation visible before the reader does anything. Fewer is better; each must earn its place.

## In prose

- Plain words, specific facts. Numbers with their units and denominators.
- "Is" and "has", not "serves as", "stands as" or "features".
- One claim per sentence. Say what happened, then what it means, once.
- No puffery or inflated significance ("pivotal", "a testament to", "marks a turning point").
- No hedging filler ("it's worth noting", "it's important to note", "based on available information").
- No stock openers or closers ("In this document", "Let's take a look", "In conclusion", "I hope this helps").
- No "not just X, but Y" and no "it's not X, it's Y". State the point directly.
- Triads only when there really are three things.
- No trailing "-ing" clause that adds significance ("..., highlighting its importance").
- Bold only for a term being defined. Headings only where a document has sections. No emoji.
- Prefer a comma, colon, parentheses or a new sentence over an em dash.

## Words to avoid

delve, tapestry, testament, pivotal, crucial, underscore, landscape (figurative), showcase, vibrant, enduring,
intricate, garner, foster, meticulous, interplay, robust, leverage, multifaceted, seamless, elevate, nuanced,
realm, embark, unlock, journey (figurative), "additionally" at the start of a sentence.

## Checking

`python -I tools/prose_lint.py <files or folders>` flags the words and constructions above with file and line.
It finds signs, not proof: no single sign means a sentence is bad, and swapping a flagged word for a synonym does
not fix a sentence that says nothing. Rewrite it to say the specific thing, or delete it.

Sources for the lists: Wikipedia's "Signs of AI writing" (WikiProject AI Cleanup) and Pangram's "Signs of AI
writing".
