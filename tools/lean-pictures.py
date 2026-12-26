# Smaller copies of the pictures of a game for its package: python3 tools/lean-pictures.py <folder of the game> <folder for the copies>, then node tools/pack.mjs <folder of the game> --lean <folder for the copies>
# The game keeps its own pictures. A copy is AVIF, named by what is in the picture, so only new pictures are made next time. It is empty where it would save under a tenth or where the difference could be seen
import glob, hashlib, io, os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image

LEAST, WORTH, ALIKE = 30000, 0.9, 38   # bytes a picture has to have, share of its size a copy may have, dB of likeness (38 = about 3 levels of 255)
root, out = sys.argv[1:3]


def make(path):
    data = open(path, 'rb').read()
    to = os.path.join(out, hashlib.sha1(data).hexdigest())
    if os.path.exists(to): return len(data), os.path.getsize(to) or len(data)
    picture, best = Image.open(io.BytesIO(data)), b''
    picture.load()
    old = np.asarray(picture).astype(np.float32)
    for quality in (75, 85):
        copy = io.BytesIO()
        picture.save(copy, 'avif', quality=quality, speed=6)
        if copy.tell() > len(data) * WORTH: break
        error = float(((np.asarray(Image.open(copy).convert(picture.mode)) - old) ** 2).mean())
        if 10 * np.log10(255 ** 2 / max(1e-9, error)) >= ALIKE:
            best = copy.getvalue()
            break
    with open(to + '.part', 'wb') as f: f.write(best)
    os.replace(to + '.part', to)
    return len(data), len(best) or len(data)


if __name__ == '__main__':
    os.makedirs(out, exist_ok=True)
    skip = tuple(os.path.join(root, d) + os.sep for d in ('engine', 'node_modules', 'dist'))
    files = [f for f in glob.glob(os.path.join(root, '**', '*.webp'), recursive=True) if not f.startswith(skip) and os.path.getsize(f) >= LEAST]
    with ProcessPoolExecutor(max(1, (os.cpu_count() or 2) - 1)) as pool: sizes = list(pool.map(make, files))
    print(f'{len(files)} pictures, {sum(a for a, _ in sizes) / 1e6:.1f} MB, {sum(b for _, b in sizes) / 1e6:.1f} MB as copies')
