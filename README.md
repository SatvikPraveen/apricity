# Apricity

*Apricity (n., rare): the warmth of the sun on a cold winter day.*

![A snowman in a top hat and scarf on a snowy cliff at sunset](docs/snowman.jpg)

Nine quiet places to play with a cursor. There is no score, no timer and no way to lose.
Choose a place from the drop-down and move.

| Place | What you do there |
|---|---|
| Snow mountain | Roll snowballs, build a snowman, push it off the cliff |
| Rain and paper boats | Send ripples across a filling puddle |
| Beach | Dig, heap and mould sand |
| Autumn leaves | Sweep up a pile, then scatter it |
| Lantern lake | Guide paper lanterns over dark water |
| Zen garden | Rake patterns around stones |
| Misty window | Draw on fogged glass |
| Dandelion field | Blow seeds and see where they grow |
| Pottery wheel | Shape spinning clay |

![All nine places in a grid, in the order of the table above](docs/places.jpg)

## Run it on your own computer

```
npm start
```

Then open http://localhost:4390. It needs Node 20 or later and installs nothing.

## Snow mountain, in more detail

- Move the cursor through the snow to start a ball. Keep pushing and it grows.
- Press and hold a ball to lift it. Let go above another ball to stack them.
- Drag a hat, scarf, carrot, twig or coal from the sled.
- Press the bottom ball of a snowman to slide the whole thing, even over the edge.

Each place shows short hints until you have tried what it offers. Everything also works with a finger.
Nothing is stored: a place starts fresh each time, and **Save picture** keeps a copy.

## How it is made

Plain JavaScript modules and Canvas 2D, with no dependencies and no build step.

- `src/engine/`: parts every place shares (pointer, ground, particles, grain, sound).
- `src/scenes/`: one folder per place, listed in `src/scenes/index.js`.
- `tests/`: run with `npm test`.

To add a place, make a folder with an `index.js` that exports a function returning
`{ resize, update, draw, ambience, hint, cursor }`, then list it in `src/scenes/index.js`.

## Licence

Apricity is released under the [Apache License 2.0](LICENSE); see [NOTICE](NOTICE).
