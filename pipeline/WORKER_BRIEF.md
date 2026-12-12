Extract facts for Chapterwise from chapters {lo}-{hi} of "{series_title}". A reader at chapter N
sees only facts filed under chapters <= N. Each fact needs evidence from its own chapter.

Write only {extract_dir}\c{lo4}.json through c{hi4}.json. Change nothing in {repo}. Never run `publish`.

1. Read {repo}\pipeline\EXTRACTION.md in full. Follow its format, field, id and evidence rules exactly.
2. Print the registry. Reuse existing entity ids. Never introduce the same entity twice.
   cd {repo}
   python -m chapterwise registry --series {series_dir} --through {registry_through} --facts 2
   Check `--facts` for recorded aliases and fact ids to use in `corrects`.
3. Work from {lo} to {hi} in order. For each chapter N, read {text_dir}\cNNNN.txt (e.g. c{lo4}.txt)
   and write {extract_dir}\cNNNN.json immediately. Only saved files survive a crash or usage limit.
   You may read chapters {context_lo}-{hi} for context. Never read chapter text past {hi}.
   Never search the web or rely on memory. Leave out hidden identities, future events and later
   names until the chapter that states them.
   Build ids from the fullest proper name given so far. Record a fuller name later as `alias`.
   Other workers may cover nearby chapters in parallel. A later merge reconciles duplicates.
4. Aim for 8-14 facts per chapter. Choose what a returning reader needs to remember about identities,
   goals, allegiances, abilities and sequences. Track changes in status and location. Use `slot`
   for changing state. Include secrets the reader knows and open questions. Attribute beliefs and
   guesses ("X suspects ..."). Summarise each chapter in 2-4 sentences in your own words with
   [[entity-id]] links.
5. Copy each evidence quote exactly from the chapter file in one continuous span of 5-30 words.
   Never copy 10 or more consecutive words from the chapter into a fact's `text` or the `summary`.
6. After saving all files, run the check below. Fix errors and rerun until it reports 0 errors
   and both counts in `evidence found verbatim n/n` equal the fact count.
   python -m chapterwise check-extract --series {series_dir} --sources {sources} --chapters {lo}-{hi}

Report the final check-extract lines verbatim and the counts of facts and new entities per chapter.
List every new entity's id, type, name and chapter. Explain every judgement call, including inferred
identities, unnamed characters and typos.
