# The film

`demo/out/momark.mp4`: what the editor does, in a minute and a half. Nothing in it is drawn by hand: the program
plays the scenes itself, without a window, and [Bloodshot](https://github.com/anomalyco/bloodshot) adds the mouse,
the camera and the captions. After a change to the editor, make it again:

```sh
./build.sh
BLOODSHOT=~/bloodshot demo/render.sh        # all, about three minutes
node demo/record.mjs zen                    # one scene, to look at its pictures in demo/out/zen/frames
BLOODSHOT=~/bloodshot demo/render.sh film   # only the film, from what is recorded
```

It needs node, ffmpeg, ImageMagick, and the source of Bloodshot after its `scripts/bloodshot setup` (the program
that is installed can check a film, but not render it on Linux). The letters are Segoe UI, from `DEMO_FONTS`.

| File | |
| --- | --- |
| `scenes.mjs` | What happens in each scene, and its captions |
| `record.mjs` | Plays them and keeps the pictures |
| `film.mjs`, `sound.mjs` | The camera, the captions, the music and the small sounds |
| `docs` | The documents that are shown, made for this |
