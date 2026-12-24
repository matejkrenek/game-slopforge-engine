#!/usr/bin/env python3
"""Makes a pack for spoken voices (speech/): python3 tools/speech-pack.py <new folder>

Downloads the model Supertonic 3 (MIT code, weights under BigScience Open RAIL-M) and ONNX Runtime Web (MIT), stores what is left
of the large float weights as 8 bit integers and cuts everything into parts that any host takes. Needs: pip install onnx numpy
"""
import io, json, pathlib, sys, tarfile, urllib.request
import numpy as np
import onnx
from onnx import helper, numpy_helper

MODEL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2'
ORT = '1.31.1'
RUNTIME = f'https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-{ORT}.tgz'
LICENSE = 'https://raw.githubusercontent.com/aboutcode-org/scancode-toolkit/develop/src/licensedcode/data/licenses/bigscience-open-rail-m.LICENSE'
PART = 20_000_000   # bytes
FILES = {'duration': 'duration_predictor.int8.onnx', 'text': 'text_encoder.int8.onnx', 'vector': 'vector_estimator.int8.onnx', 'vocoder': 'vocoder.int8.onnx', 'letters': 'unicode_indexer.bin', 'voices': 'voice.bin'}
NOTICE = f'''This folder is made by tools/speech-pack.py of Slopforge Engine.

Model: Supertonic 3, Copyright (c) 2026 Supertone Inc., https://huggingface.co/Supertone/supertonic-3
Weights are under the BigScience Open RAIL-M License, its text follows. Whoever uses the model, also as a part of a game, has to keep
the use restrictions of its Attachment A. CHANGED: weights were stored as 8 bit integers and the files joined into parts.
Voices made with it are synthetic, no real person speaks.

Runtime: ONNX Runtime Web {ORT}, Copyright (c) Microsoft Corporation, MIT License, https://github.com/microsoft/onnxruntime

'''


def fetch(url):
    with urllib.request.urlopen(url) as r:
        return r.read()


def unpacked(url, wanted):
    """{name: bytes} of the files whose path ends with one of `wanted`"""
    out = {}
    with tarfile.open(fileobj=io.BytesIO(fetch(url))) as tar:
        for m in tar:
            name = m.name.split('/')[-1]
            if m.isfile() and name in wanted:
                out[name] = tar.extractfile(m).read()
    missing = set(wanted) - set(out)
    if missing:
        raise SystemExit(f'{url} has no {missing}')
    return out


def small(data):
    """Large float weights become 8 bit integers that the runtime turns back while it loads the model"""
    model = onnx.load_from_string(data)
    graph, nodes = model.graph, []
    for t in list(graph.initializer):
        a = numpy_helper.to_array(t)
        if t.data_type != onnx.TensorProto.FLOAT or a.ndim < 2 or a.size < 20000:
            continue
        most = np.abs(a).max(axis=tuple(range(1, a.ndim)))
        scale = np.where(most > 0, most / 127, 1e-9).astype(np.float32)
        whole = np.clip(np.round(a / scale.reshape(-1, *[1] * (a.ndim - 1))), -127, 127).astype(np.int8)
        graph.initializer.remove(t)
        graph.initializer.extend([numpy_helper.from_array(whole, t.name + '_q'), numpy_helper.from_array(scale, t.name + '_s')])
        nodes.append(helper.make_node('DequantizeLinear', [t.name + '_q', t.name + '_s'], [t.name], axis=0, name=t.name + '_dq'))
    for n in reversed(nodes):
        graph.node.insert(0, n)
    return model.SerializeToString()


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    out = pathlib.Path(sys.argv[1])
    out.mkdir(parents=True)
    model = unpacked(MODEL, FILES.values())
    runtime = unpacked(RUNTIME, ['ort.wasm.bundle.min.mjs', 'ort-wasm-simd-threaded.wasm'])
    whole, files = b'', {}
    for name, data in [('runtime', runtime['ort-wasm-simd-threaded.wasm']), *((k, small(model[f]) if f.endswith('.onnx') else model[f]) for k, f in FILES.items())]:
        files[name] = [len(whole), len(data)]
        whole += data
    parts = [whole[i:i + PART] for i in range(0, len(whole), PART)]
    for i, p in enumerate(parts):
        (out / f'pack-{i}.bin').write_bytes(p)
    (out / 'ort.js').write_bytes(runtime['ort.wasm.bundle.min.mjs'])
    pack = {'id': 'supertonic-3-a', 'rate': 44100, 'steps': 4, 'parts': [len(p) for p in parts], 'files': files}
    (out / 'pack.js').write_text('// Made by tools/speech-pack.py of the engine\nexport default ' + json.dumps(pack) + ';\n')
    (out / 'LICENSE.txt').write_text(NOTICE + fetch(LICENSE).decode().split('---\n', 2)[-1])
    print(f'{len(whole):,} bytes in {len(parts)} parts')


main()
