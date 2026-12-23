# Understanding other wordings (CAT-A636)

The exact rules go first. Only a sentence they do not understand is compared, on this PC, with many ways of saying
about 40 everyday actions (`src/core/meaning-library.json`). Sure and harmless: it runs and says what it took it as.
Likely: "Did you mean …?". Closing and locking need a much closer match. Nothing that sends, deletes or buys is listed.

Model: all-MiniLM-L6-v2, int8 ONNX (Apache-2.0), 23 MB, downloaded once and pinned by revision and SHA-256.
It runs on the onnxruntime and tokenizers that the voice runtime already ships. About 2 ms per sentence.

Measured on 141 odd phrasings and 50 sentences that must not act, none of them among the examples
(`scripts/measure-meaning.cjs`, workflow "Meaning matcher"; development copy of the int8 model):

| | exact rules only | with the matcher |
|---|---|---|
| Right, at once | 20 | 73 |
| Right, after one "yes" | 0 | 22 |
| Wrong action run | 14 | 16 (the same 14 from the rules, 2 new) |
| Sentences that must not act, but did | 2 | 3 (1 new) |

The thresholds and guards were chosen while looking at this set, so live use will likely do somewhat worse.
Add new phrasings to the library, never from the held-out set.
