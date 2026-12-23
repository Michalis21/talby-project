"""Turns short sentences into meaning vectors with a small on-PC model (CAT-A636).

One JSON line in: {"id": 1, "texts": ["..."]}. One JSON line out: {"id": 1, "vectors": [[...]]}.
Nothing is stored or sent anywhere.
"""
import argparse
import json
import sys

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


def load(model, tokenizer):
    tok = Tokenizer.from_file(tokenizer)
    tok.no_padding()
    tok.enable_truncation(64)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    session = ort.InferenceSession(model, sess_options=options, providers=["CPUExecutionProvider"])
    return tok, session


def embed(tok, session, text):
    encoded = tok.encode(text.lower())
    ids = np.array([encoded.ids], dtype=np.int64)
    feed = {"input_ids": ids, "attention_mask": np.ones_like(ids), "token_type_ids": np.zeros_like(ids)}
    hidden = session.run(None, {i.name: feed[i.name] for i in session.get_inputs()})[0][0]
    vector = hidden.mean(0)
    return vector / (np.linalg.norm(vector) or 1.0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--tokenizer", required=True)
    args = parser.parse_args()
    tok, session = load(args.model, args.tokenizer)
    print(json.dumps({"type": "ready"}), flush=True)
    for line in sys.stdin:
        try:
            request = json.loads(line)
            vectors = [[round(float(x), 5) for x in embed(tok, session, str(t)[:300])] for t in request["texts"][:600]]
            print(json.dumps({"id": request["id"], "vectors": vectors}), flush=True)
        except Exception as error:  # one bad request must not stop the worker
            print(json.dumps({"error": type(error).__name__}), flush=True)


if __name__ == "__main__":
    main()
