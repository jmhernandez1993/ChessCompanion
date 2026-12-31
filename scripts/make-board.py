"""Draws the wooden board, src/assets/board.webp: python3 scripts/make-board.py

One picture serves both views, because a board turned round has the same pattern: a1 and h8 are dark."""
from pathlib import Path
import numpy as np
from PIL import Image

LIGHT, DARK = np.array([190, 167, 136.]), np.array([121, 92, 70.])  # sampled from the look the owner asked for
SQ, rng = 128, np.random.default_rng(1921)

def smooth(shape, cells):
    """Soft noise: random values on a coarse grid, blown up."""
    g = rng.normal(size=(cells[0] + 3, cells[1] + 3))
    im = Image.fromarray(g.astype('float32')).resize((shape[1], shape[0]), Image.BICUBIC)
    a = np.asarray(im)
    return (a - a.mean()) / a.std()

def plank(n, light):
    """Grain running up and down, bent a little, with fine fibres and a few pores."""
    y, x = np.mgrid[0:n, 0:n]
    bend = smooth((n, n), (3, 2)) * 5
    u = x + bend
    rings = np.interp(u.ravel() % n, np.arange(n), smooth((1, n), (1, 26))[0]).reshape(n, n)
    veins = np.interp((u * 1.7).ravel() % n, np.arange(n), smooth((1, n), (1, 90))[0]).reshape(n, n)
    fibre = smooth((n, n), (10, n // 2))
    cloud = smooth((n, n), (4, 4))
    g = rings * .5 + veins * .3 + fibre * .3 + cloud * .4
    base, amp = (LIGHT, 5.5) if light else (DARK, 6.5)
    a = base + g[..., None] * amp * np.array([1.05, 1, .9])
    pores = smooth((n, n), (14, n)) > 2.7
    a[pores] *= .9
    return a

woods = {True: plank(768, True), False: plank(768, False)}
board = np.zeros((8 * SQ, 8 * SQ, 3))
for r in range(8):
    for f in range(8):
        light = (r + f) % 2 == 0  # r counts down from the 8th rank, so a8 is light and a1 dark
        oy, ox = rng.integers(0, 768 - SQ, 2)
        t = woods[light][oy:oy + SQ, ox:ox + SQ]
        if rng.random() < .5: t = t[:, ::-1]
        t = t + (rng.normal() * 2.2)
        edge = np.ones((SQ, SQ, 1)); edge[0] = edge[:, 0] = .95; edge[-1] = edge[:, -1] = .97  # a hint of a joint
        board[r * SQ:(r + 1) * SQ, f * SQ:(f + 1) * SQ] = t * edge
out = Path(__file__).parent.parent / 'src/assets/board.webp'
Image.fromarray(board.clip(0, 255).astype('uint8')).save(out, quality=62, method=6)
print(out.name, out.stat().st_size, 'bytes')
