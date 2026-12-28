# Apricity

*Apricity (n., rare): the warmth of the sun on a cold winter day.*

Nine quiet places to play with a cursor. There is no score, no timer and no way to lose.
Choose a place from the drop-down and move.

| Place | What you do there | State |
|---|---|---|
| Snow mountain | Roll snowballs, build a snowman, push it off the cliff | Playable |
| Rain and paper boats | Send ripples across a filling puddle | Planned |
| Beach | Dig, heap and mould sand | Planned |
| Autumn leaves | Sweep up a pile, then scatter it | Planned |
| Lantern lake | Guide paper lanterns over dark water | Planned |
| Zen garden | Rake patterns around stones | Planned |
| Misty window | Draw on fogged glass | Planned |
| Dandelion field | Blow seeds and see where they grow | Planned |
| Pottery wheel | Shape spinning clay | Planned |

## Play

```
npm start
```

Then open http://localhost:4390. It needs Node 20 or later and installs nothing.

## Snow mountain

- Move the cursor through the snow to start a ball. Keep pushing and it grows.
- Press and hold a ball to lift it. Let go above another ball to stack them.
- Drag a hat, scarf, carrot, twig or coal from the sled.
- Press the bottom ball of a snowman to slide the whole thing, even over the edge.

On a touch screen, drag a finger through the snow instead.

## How it is made

Plain JavaScript modules and Canvas 2D, with no dependencies and no build step.

- `src/engine/`: parts every place shares (pointer, ground, particles, grain, sound).
- `src/scenes/`: one folder per place, listed in `src/scenes/index.js`.
- `tests/`: run with `npm test`.
