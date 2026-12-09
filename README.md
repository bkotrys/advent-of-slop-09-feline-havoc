# Seven lives

A 3D game in the browser. You are a cat in a flat with a Christmas tree. [Open the page](https://bkotrys.github.io/advent-of-slop-09-feline-havoc/).

Made for Day 9, "Feline havoc", of [Advent of AI Slop](https://advent-of-slop.quesma.com). The game takes two sayings about cats: a cat always lands on four paws, and a cat has seven lives.

## How to play

- **Jump.** Click or tap a place in the flat. A dotted line shows the path before the jump. The cat pushes all that it touches. Glass and ceramic things break when they land hard.
- **Land on four paws.** A jump longer than half a second makes the cat spin, and time slows down. Click, tap or press Space one time when the paws point down. The cat stops the spin and holds that position until it lands. Within 35 degrees of paws down the landing is good. Within 12 degrees it is exact and gives a bonus.
- **Seven lives.** A landing on the back or the side costs one life. Each good landing in a row raises the multiplier for the things that you knock down, up to 5. The spin gets faster with each good landing.
- **The end.** The game ends when the lives are gone, or when all 87 things are down. The browser keeps your best score.

A path with red dots hits a wall or a shelf on the way, and the cat falls from there. A short hop has no spin. The cat rises 1.8 m at most in one jump, so the high shelves need a step between.

## Limits

- A jump needs a mouse or a touch screen. The keyboard stops the spin and starts a new game, and no more.
- The cat cannot jump to a shelf from directly below it. It has to come from the side or from the front.
- The sounds were not tested by ear.
- The page was tested in Chromium at a desktop size and a phone size, not on a phone.

## How it was made

Claude Code used Claude Fable 5.2, TypeScript and Vite, with three.js for the picture and the Rapier physics engine for the things that fall.

The room, the 87 things and the cat are built in code from simple shapes. There are no model files, pictures or sound files. The body of the cat is a tube that bends and twists along its spine, and the front half turns before the back half. Each paw goes to a target and the knee follows. The tail trails behind its root. In the air the cat is a ball of 12 cm radius: the path of a jump is this ball moved in steps of 1/120 s against the walls and the furniture, and the same path draws the dotted line. The cat tries a normal arc, then lower and higher arcs, and takes the first that arrives with no hit.

The built page was tested in headless Chromium: 43 checks of the page, the path, the spin, the lives, the score, the end of the game, reduced motion, touch at a phone size and the message shown without WebGL, and 90 jumps to random places with no cat left in the air or out of the room. The page puts its state in `window.game` for these tests.

The local Claude Code usage record for this page, through the final browser tests, totaled 11,916,791 tokens, including 11,189,922 cached input tokens and 216,131 output tokens.

## Sources

- [three.js](https://threejs.org) draws the picture, MIT License.
- [Rapier](https://rapier.rs) moves the things that fall, Apache License 2.0: the `@dimforge/rapier3d-compat` package.
- [Fraunces](https://fontsource.org/fonts/fraunces) and [DM Sans](https://fontsource.org/fonts/dm-sans) are bundled locally under the SIL Open Font License 1.1.
- The four colors of the page are those of the Advent of AI Slop badge. The badge and the deployment workflow come from the [Advent of AI Slop template](https://github.com/QuesmaOrg/advent-of-slop-template).
- [1200 × 630 browser screenshot](./public/preview.png).

## Run locally

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Run `pnpm build` to type-check and build. GitHub Actions publishes pushes to `main`.
