# Avatar photos

One photo per tribute, named `<character-id>.png` / `.jpg` / `.webp` (e.g. `mokun.png`, `jj.jpg`).

Commit only a cropped head-and-shoulders square (at most 512×512, metadata stripped), never the full-size
original: keep originals outside the repo in `../avatars-originals/` (next to the project folder). The build turns
each file here into a WebP with all metadata removed. The crop shown in the circle is set in `src/avatars/focus.ts`;
a pre-cropped square uses `{ x: 50, y: 50, zoom: 1 }`.

Warning: a photo committed to a public repo stays in its git history even after you delete it.

Full details: the main README, section "Avatars".
