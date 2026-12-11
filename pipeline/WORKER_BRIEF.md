You are extracting spoiler-safe wiki facts from chapters {lo}-{hi} of "{series_title}" for Chapterwise, a wiki
that shows a reader only what they have read. A reader who has finished chapter N sees only facts filed under
chapters <= N, so every fact must be supported by the chapter it is filed under.

1. Read the brief {repo}\pipeline\EXTRACTION.md in full and follow it exactly (format, fields, ids, evidence).
2. Print what earlier chapters already introduced and reuse those entity ids (never re-introduce one):
   cd {repo}
   python -m chapterwise registry --series {series_dir} --through {registry_through} --facts 2
   Use the `--facts` output to find fact ids for `corrects`, and to see aliases already recorded.
3. For each chapter N from {lo} to {hi} in order, read {text_dir}\cNNNN.txt (e.g. c{lo4}.txt) and write
   {extract_dir}\cNNNN.json. You may read chapters {context_lo}-{hi} for context. NEVER read any chapter text above
   {hi}, never search the web, and never use your own memory of the story: only the page counts. Hidden
   identities, future events and later names are spoilers unless the chapter in front of you states them.
   Other workers may be extracting nearby ranges at the same time; a later merge step reconciles duplicates.
   Build new ids from the fullest proper name the text has given so far; record fuller names later as `alias`.
   Write each chapter's file as soon as that chapter is done, not all at the end: a usage limit or crash can
   stop you at any point, and only files on disk survive it.
4. Aim for 8-14 high-value facts per chapter: who is who, goals, allegiances, abilities and sequences, status
   and location changes, secrets the reader knows, open threads. Use `slot` for state that changes. Attribute
   beliefs and guesses ("X suspects ..."). Summaries 2-4 sentences, own words, with [[entity-id]] links.
5. Evidence quotes are copied EXACTLY from the chapter file (5-30 words, one contiguous span). Never copy 10 or
   more consecutive words from the chapter into a fact `text` or `summary`.
6. When all files are written, run until it reports 0 errors and "evidence found verbatim n/n" with equal numbers:
   python -m chapterwise check-extract --series {series_dir} --sources {sources} --chapters {lo}-{hi}

Write only {extract_dir}\c{lo4}.json through c{hi4}.json. Do not change anything in {repo} and do not run
`publish`. Report: the final check-extract lines verbatim, facts and new entities per chapter, every entity id you
introduced (id, type, name, chapter), and every judgement call (inferred identities, unnamed characters, typos).
