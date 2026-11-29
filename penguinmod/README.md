# Flamey's Animation Studio blocks for PenguinMod

`flameys-animation-studio.js` puts the blocks of the studio's Blocks page into PenguinMod, one category per studio category, with the studio's colours and wording.

## Loading it

In PenguinMod: **Extensions** (bottom left), then **Custom Extension**. Load `flameys-animation-studio.js` as a file or from a link, and turn on **Run without sandbox**. It has to run unsandboxed because it draws on the stage and compiles control blocks.

## Changing it

Edit the parts in `src/`, then run:

```
node penguinmod/build.js
```

This rebuilds `flameys-animation-studio.js`. The word list for `seperate` is copied from `index.html`, so it always matches the studio.

## What is different from the studio

- **Frames:** the green flag starts frame 1, and every PenguinMod frame after that is the next frame. `when frame is`, `when from frame … to …`, `frame is ?` and `wait till next frame` use this count.
- **Rigs:** `x of` and `y of` give where a sprite is.
- **Audio:** these blocks play the sprite's sounds, plus sound files from Files.
- **Look glitch:** glitches a sprite on the frame the block runs. To keep it flickering, run it every frame. It's built from PenguinMod's own effects, so it is close to the studio look, not identical.
- **Videos:** videos from `load video url` play on top of the stage.
- **Download every () minutes:** downloads the project `.sb3`.
- **Store data:** stores width, height, fps, frame now, sprites, costumes, sounds and clones.
- **Particles, hitboxes, files and Flamey variables** are saved inside the project, not in the browser.
- **Hitboxes** are drawn on the stage, but not in packaged projects. This is the same idea as the studio, which leaves them out of downloaded videos.
- **Sprites touching hitboxes** (new in PenguinMod, the studio has no sprites): `<sprite [myself ▾] touching hitbox [▾] ?>` in Hitbox. It is pixel-exact like Scratch's own `touching`, a named sprite counts its clones too, and a hidden sprite touches nothing. A hitbox is drawn red while a sprite (or a particle) touches it.
- **List blocks** (`list`, `all files of kind`, `lines of file`, `all sounds`) give JSON text like `["a","b"]`.
- **Left out:** the Settings blocks for the studio's own screens (`set slot order`, `slot order`, `remove … order option`, `go to settings`, `delete all settings`, `clear whole project`), and `set tweening for frame`. `current width` and `current height` are kept.
- **Control blocks** (`try`, the loops, `break loop`, `continue loop`, `fast`, `wait till`) become real JavaScript when PenguinMod compiles the script. Then they work exactly like the studio's.
- **If the compiler is turned off:** with PenguinMod's compiler off (Advanced settings), a failure inside `try`'s first mouth still runs `if failed`, but the blocks after the failure in that mouth also run.
