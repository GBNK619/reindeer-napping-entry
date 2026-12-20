# Strategy — reindeer-napping-entry

## The joke, readable at thumbnail size

One image, no words. The whole gag must land in a glance, so the composition
is built around a single dominant silhouette: the reindeer sprawled diagonally
across the lower-left and centre, occupying well over half the frame width,
head resting on its own folded front hooves. Everything else is supporting
evidence arranged around that hero:

- **Asleep, unmistakably** — closed curved eye with lashes, lolling tongue,
  breath puffs, blush, and a dream cloud containing a carrot (sleep bubbles
  instead of lettering, which the brief forbids).
- **Half-harnessed** — a snug red-and-gold chest strap with bells, a second
  strap twisted loose and dangling into the snow with its bell half-buried,
  one rein still attached and sagging, the other dropped.
- **The shift he is missing** — the sleigh waiting behind/right: red hull,
  gold runners and trim, gift sack with presents peeking out, glowing lantern
  nobody is holding, conspicuously empty seat, and a robin perched on it
  staring at him.
- **Comic specifics** — Santa hat slipped over one antler, a bauble dangling
  from a tine, tinsel tangled through the antlers, the untouched carrot snack
  inches from the red nose, hoofprints that march in and stop dead, and a
  tiny scarfed mouse hauling hopelessly on the dropped rein.

An alarm clock was deliberately skipped: numerals would break the wordless
rule, and hands alone risked reading as clutter.

## Rendering approach

- **Flat picture-book shapes, thick dark outlines.** Every major form is an
  outlined ellipse/capsule/polygon so silhouettes survive downscaling; warm
  festive foreground (red, gold, cream, brown) against a deep-blue night
  gradient for maximum contrast.
- **Hand-rolled rasteriser** in one file: alpha-blended pixel buffer, rotated
  ellipses via point transform, thick capsules, even-odd polygons, rounded
  rectangles, arcs, quadratic-bézier strokes (slack reins, tinsel, scarf),
  vertical sky gradient, and radial-gradient glows (moon, lantern, windows,
  string-light bulbs, nose).
- **Own PNG encoder**: CRC32 table, `node:zlib` deflate at level 9, filter-0
  rows, 8-bit RGBA. Flat shapes compress extremely well, so the 1024×1024
  output sits far under the 1 MiB cap; a validation step asserts the size,
  the dimensions, and a fully opaque canvas before writing.
- **Deterministic**: stars, snow, baubles, and snow sparkle come from a
  fixed-seed PRNG, so every run produces the identical image. Node built-ins
  only (`node:zlib`, `node:fs`, `node:path`, `import.meta.url`); output goes
  to `$MAKEFUN_OUTPUT_DIR` or `/output`, created recursively.

## Layering order

Sky and stars → moon → rooftops, smoke, warm windows → decorated pines →
snow drifts and hoofprints → sleigh and robin → slack reins → reindeer
(far legs, body, near legs, head, antlers, hat, harness) → dream cloud and
carrot → mouse → string lights → falling snow over everything, kept sparse
enough not to soften the outlines.
# validation: rendered twice byte-identical, 1024x1024, 147577 bytes
