# AETHON EON v0.21 — Memory Retrieval Engine

Baseline: v0.20 input-hardening patch. This release improves how existing local memories are selected for cognition; it does not change the storage schema or claim vector/embedding-based semantic search.

## Changes

- Added a deterministic memory-ranking module in `functions/_memory.js`.
- Ranks the supplied memory set using normalized Arabic/Latin token overlap, recency, and memory-type weighting.
- Deduplicates identical memory text and limits each selected memory to 300 characters.
- Selects up to 24 relevant memories for chat, EONP and evolution prompts instead of always taking the first entries.
- Uses recent conversation text as the retrieval query for evolution proposals.
- Added `tests/memory-engine-regression.mjs` covering relevance ordering, duplicate removal, malformed records, type fallback, and invalid inputs.

## Scope and limitations

- Memories remain stored in the user's browser and synchronized as before.
- Retrieval is lexical ranking with Arabic normalization, not embeddings or a vector database.
- The model still receives memory as untrusted data and must not treat memory content as instructions.
- No migration is required; no existing memory records are rewritten.

## Validation

Run the memory regression test plus the v0.20 security, reliability and input-hardening regression tests. Cloudflare staging, D1 integration, and browser tests remain separate release gates.
