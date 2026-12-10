# Phase 2 benchmark — the raw tables

> Produced by `npm run bench -w @reindeer/vision` (a few minutes). Companion to the [Phase 2 report](PHASE2_REPORT.md), which
> explains what the numbers mean and what they do **not** prove.

**What this is.** A synthetic camera: the real card artwork is drawn into a 1280 × 720 picture through a perspective
transform, with one controlled difficulty at a time (distance, turn, tilt, blur, noise, low contrast, glare, a gap between
the four sheets, a moving hand, a finger over the card, a card glued together wrongly), and the card reader is run on it.
Every row is **24 pictures** of one condition; they differ in noise seed, in the exact turn (±8° around a letter unless the
row says otherwise) and in small position offsets. The same reader that runs on the phone is used (`zxing` = zxing-wasm,
`jsqr` = the fallback, `rescue:*` = with the OpenCV clean-up, `zxing-nomarkers` = the reader with the printed-dot check
switched off, to show what that check is worth).

**Columns.** `correct`: the right letter was reported. **`wrong`: a letter was reported that is not the one the card shows —
the outcome that must never happen; it is 0 in every row of this file except the one section that switches the printed-dot
check off (`zxing-nomarkers`), which is there to show what that check is worth.** `ambiguous`: the card was found but is turned
between two letters, so no letter is named. `rejected`: found and deliberately refused (the dot check disagreed).
`missed`: not found at all. `dots ok/unsure/veto`: how the printed-dot cross-check judged the cards it saw (confirmed / could
not tell / vetoed). `max corner err`, `max angle err`: the worst error of the measured symbol corners (pixels) and card
angle (degrees) among the cards that were found. `decode (ms)`: mean time per picture **on the development machine, not on a
phone** (a phone will be slower).

**Caveats.** These are simulated pictures: they contain no autofocus hunting, rolling shutter, video compression, lens
distortion or real reflections. Noise, blur and glare are the model's idea of them. Treat the numbers as a map of what
the reader can and cannot do, not as a promise about a particular phone; that is the job of the Scanner Lab
([CARDS.md §8](CARDS.md)). Timing columns change from machine to machine; everything else is reproducible (every row is seeded).

---

### Distance (pixels per QR module), clean frame, roll ±8° — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 2 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 0.90 | 0.8 | 6.2 |
| 2.5 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 0.95 | 0.5 | 4.8 |
| 3 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.69 | 0.6 | 5.3 |
| 3.5 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.73 | 0.6 | 5.0 |
| 4 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.72 | 0.6 | 5.4 |
| 5 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.91 | 0.7 | 5.7 |
| 6 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.81 | 0.3 | 4.9 |
| 8 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 1.02 | 0.3 | 4.8 |
| 12 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.84 | 0.2 | 4.9 |
| 20 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 2.02 | 0.2 | 5.8 |
| 30 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 2.40 | 0.1 | 4.9 |

### Distance (pixels per QR module), clean frame, roll ±8° — decoder: jsqr

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 2 px/module | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 67.3 |
| 2.5 px/module | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 67.2 |
| 3 px/module | 24 | 83% | **0** | 0 | 0 | 4 | 12/8/0 | 1.25 | 0.6 | 92.3 |
| 3.5 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 1.17 | 0.5 | 96.0 |
| 4 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 1.42 | 0.7 | 99.1 |
| 5 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 2.10 | 0.6 | 104.8 |
| 6 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 2.81 | 0.9 | 91.2 |
| 8 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 2.83 | 0.9 | 97.5 |
| 12 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 3.95 | 0.8 | 100.2 |
| 20 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 9.39 | 0.6 | 102.8 |
| 30 px/module | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 9.82 | 0.6 | 94.7 |

### Card roll relative to the nearest letter (6 px/module) — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 0° off a letter | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.25 | 0.1 | 5.2 |
| 10° off a letter | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.10 | 0.1 | 4.6 |
| 15° off a letter | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.64 | 0.3 | 4.5 |
| 20° off a letter | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.50 | 0.1 | 4.9 |
| 24° off a letter | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.35 | 0.1 | 5.0 |
| 28° off a letter | 24 | 0% | **0** | 24 | 0 | 0 | 24/0/0 | 0.36 | 0.0 | 5.2 |
| 35° off a letter | 24 | 0% | **0** | 24 | 0 | 0 | 24/0/0 | 0.73 | 0.3 | 5.7 |
| 45° off a letter | 24 | 0% | **0** | 24 | 0 | 0 | 24/0/0 | 0.30 | 0.0 | 4.9 |

### Tilt of the card (yaw and pitch, degrees), 6 px/module — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| yaw 0°, pitch 0° | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.81 | 0.5 | 4.9 |
| yaw 20°, pitch 0° | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.58 | 0.3 | 4.9 |
| yaw 0°, pitch 20° | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.84 | 0.3 | 4.8 |
| yaw 35°, pitch 20° | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.75 | 0.4 | 5.1 |
| yaw 45°, pitch 0° | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.70 | 0.3 | 5.1 |
| yaw 0°, pitch 45° | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.70 | 0.4 | 5.1 |
| yaw 50°, pitch 30° | 24 | 83% | **0** | 0 | 0 | 4 | 20/0/0 | 0.68 | 0.3 | 4.6 |
| yaw 60°, pitch 0° | 24 | 75% | **0** | 0 | 0 | 6 | 17/1/0 | 2.06 | 0.6 | 5.0 |
| yaw 65°, pitch 20° | 24 | 63% | **0** | 0 | 0 | 9 | 14/1/0 | 0.85 | 0.3 | 4.5 |
| yaw 70°, pitch 0° | 24 | 13% | **0** | 0 | 0 | 21 | 3/0/0 | 1.07 | 0.4 | 5.2 |

### Tilt of the card (yaw and pitch, degrees), 6 px/module — decoder: jsqr

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| yaw 0°, pitch 0° | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 2.68 | 1.0 | 91.1 |
| yaw 20°, pitch 0° | 24 | 100% | **0** | 0 | 0 | 0 | 12/12/0 | 2.27 | 0.7 | 92.6 |
| yaw 0°, pitch 20° | 24 | 100% | **0** | 0 | 0 | 0 | 11/13/0 | 2.67 | 1.2 | 96.2 |
| yaw 35°, pitch 20° | 24 | 67% | **0** | 0 | 0 | 8 | 0/16/0 | 2.96 | 0.8 | 86.9 |
| yaw 45°, pitch 0° | 24 | 8% | **0** | 0 | 0 | 22 | 0/2/0 | 2.81 | 0.8 | 74.2 |
| yaw 0°, pitch 45° | 24 | 33% | **0** | 0 | 0 | 16 | 0/8/0 | 3.62 | 1.2 | 78.2 |
| yaw 50°, pitch 30° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 73.3 |
| yaw 60°, pitch 0° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 79.1 |
| yaw 65°, pitch 20° | 24 | 4% | **0** | 0 | 0 | 23 | 0/1/0 | 3.22 | 0.2 | 69.8 |
| yaw 70°, pitch 0° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 74.3 |

### Sensor noise (grey levels, σ), 5 px/module — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| σ 0 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.87 | 0.6 | 5.4 |
| σ 4 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.86 | 0.6 | 10.7 |
| σ 8 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.87 | 0.6 | 13.2 |
| σ 12 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.76 | 0.6 | 12.7 |
| σ 16 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.78 | 0.3 | 13.0 |
| σ 24 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 1.04 | 0.5 | 13.6 |

### Sensor noise (grey levels, σ), 5 px/module — decoder: jsqr

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| σ 0 | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 2.10 | 0.6 | 96.7 |
| σ 4 | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 2.10 | 0.7 | 97.4 |
| σ 8 | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 2.10 | 0.7 | 97.3 |
| σ 12 | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 1.47 | 0.7 | 99.3 |
| σ 16 | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 1.70 | 0.7 | 122.6 |
| σ 24 | 24 | 88% | **0** | 0 | 0 | 3 | 21/0/0 | 1.47 | 0.8 | 906.8 |

### Blur (Gaussian σ in pixels), 6 px/module — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| σ 0 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.89 | 0.5 | 5.5 |
| σ 0.7 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.75 | 0.3 | 4.8 |
| σ 1 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.79 | 0.3 | 4.5 |
| σ 1.4 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.79 | 0.3 | 4.8 |
| σ 1.8 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.73 | 0.3 | 4.9 |
| σ 2.4 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.72 | 0.4 | 5.4 |

### Blur (Gaussian σ in pixels), 6 px/module — decoder: jsqr

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| σ 0 px | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 2.60 | 0.9 | 104.1 |
| σ 0.7 px | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 2.81 | 0.7 | 94.4 |
| σ 1 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 1.76 | 0.9 | 89.1 |
| σ 1.4 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 1.77 | 0.8 | 93.2 |
| σ 1.8 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 2.43 | 0.8 | 93.0 |
| σ 2.4 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 1.19 | 0.5 | 99.9 |

### Low contrast / exposure (gain about mid-grey), 6 px/module — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| gain 1, bias 0 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.81 | 0.3 | 5.3 |
| gain 0.6, bias 0 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 1.03 | 0.5 | 5.4 |
| gain 0.4, bias -20 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.88 | 0.5 | 4.9 |
| gain 0.25, bias 30 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.90 | 0.5 | 4.9 |
| gain 0.15, bias 0 | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 1.15 | 0.3 | 5.7 |

### Low contrast / exposure (gain about mid-grey), 6 px/module — decoder: jsqr

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| gain 1, bias 0 | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 2.81 | 0.7 | 97.8 |
| gain 0.6, bias 0 | 24 | 100% | **0** | 0 | 0 | 0 | 21/3/0 | 2.70 | 1.2 | 96.6 |
| gain 0.4, bias -20 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 2.46 | 0.9 | 91.4 |
| gain 0.25, bias 30 | 24 | 92% | **0** | 0 | 0 | 2 | 14/8/0 | 3.71 | 1.0 | 88.9 |
| gain 0.15, bias 0 | 24 | 4% | **0** | 0 | 0 | 23 | 0/1/0 | 2.20 | 1.1 | 77.3 |

### Glare and shadow across the card, 6 px/module — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| none | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.81 | 0.3 | 6.0 |
| shadow across the card (×0.4) | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.86 | 0.4 | 5.2 |
| glare patch on the symbol | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 1.12 | 0.3 | 5.2 |

### Glare and shadow across the card, 6 px/module — decoder: jsqr

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| none | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 2.81 | 0.7 | 107.5 |
| shadow across the card (×0.4) | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 2.43 | 1.2 | 96.8 |
| glare patch on the symbol | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 2.38 | 0.9 | 94.1 |

### Imperfect join of the four sheets (gap in mm, grey board showing), 6 px/module — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 0 mm gap | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.81 | 0.3 | 5.0 |
| 0.5 mm gap | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.76 | 0.3 | 5.7 |
| 1 mm gap | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.76 | 0.3 | 5.8 |
| 2 mm gap | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.88 | 0.4 | 7.4 |
| 3 mm gap | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.88 | 0.4 | 5.5 |

### Imperfect join of the four sheets (gap in mm, grey board showing), 6 px/module — decoder: jsqr

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 0 mm gap | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 2.81 | 0.7 | 94.9 |
| 0.5 mm gap | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 2.81 | 0.7 | 104.1 |
| 1 mm gap | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 2.81 | 0.7 | 108.4 |
| 2 mm gap | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 2.81 | 0.9 | 130.1 |
| 3 mm gap | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 2.81 | 0.9 | 99.0 |

### Combined stress: small symbol + blur + noise + low contrast (+ tilt) — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 px/mod, blur 1, noise 8, gain 0.5, tilt 0° | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 1.49 | 0.7 | 12.6 |
| 3 px/mod, blur 1, noise 8, gain 0.6, tilt 0° | 24 | 4% | **0** | 0 | 0 | 23 | 0/1/0 | 1.14 | 0.6 | 12.1 |
| 3 px/mod, blur 1.4, noise 12, gain 0.4, tilt 0° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 13.6 |
| 2.5 px/mod, blur 1, noise 8, gain 1, tilt 0° | 24 | 38% | **0** | 0 | 0 | 15 | 0/9/0 | 0.73 | 0.7 | 12.3 |
| 4 px/mod, blur 1.8, noise 16, gain 0.3, tilt 35° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 12.7 |
| 3.5 px/mod, blur 1, noise 8, gain 0.7, tilt 45° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 11.8 |

### Combined stress: small symbol + blur + noise + low contrast (+ tilt) — decoder: jsqr

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 px/mod, blur 1, noise 8, gain 0.5, tilt 0° | 24 | 100% | **0** | 0 | 0 | 0 | 20/4/0 | 1.11 | 0.7 | 91.6 |
| 3 px/mod, blur 1, noise 8, gain 0.6, tilt 0° | 24 | 17% | **0** | 0 | 0 | 20 | 2/2/0 | 0.80 | 0.7 | 75.6 |
| 3 px/mod, blur 1.4, noise 12, gain 0.4, tilt 0° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 76.4 |
| 2.5 px/mod, blur 1, noise 8, gain 1, tilt 0° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 71.7 |
| 4 px/mod, blur 1.8, noise 16, gain 0.3, tilt 35° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 76.1 |
| 3.5 px/mod, blur 1, noise 8, gain 0.7, tilt 45° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 66.6 |

### Motion blur from a moving hand (smear length in pixels, random direction) — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 6 px/mod, smear 0 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.85 | 0.5 | 5.6 |
| 6 px/mod, smear 4 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 1.05 | 0.2 | 5.0 |
| 6 px/mod, smear 8 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.77 | 0.3 | 4.7 |
| 6 px/mod, smear 14 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 5.2 |
| 6 px/mod, smear 20 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 4.6 |
| 4 px/mod, smear 4 px | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.90 | 0.5 | 5.2 |
| 4 px/mod, smear 8 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 5.4 |

### Motion blur from a moving hand (smear length in pixels, random direction) — decoder: jsqr

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 6 px/mod, smear 0 px | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 2.81 | 0.9 | 102.4 |
| 6 px/mod, smear 4 px | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 2.36 | 0.7 | 98.3 |
| 6 px/mod, smear 8 px | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 2.39 | 1.2 | 96.7 |
| 6 px/mod, smear 14 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 77.1 |
| 6 px/mod, smear 20 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 70.1 |
| 4 px/mod, smear 4 px | 24 | 100% | **0** | 0 | 0 | 0 | 21/3/0 | 1.32 | 0.8 | 98.7 |
| 4 px/mod, smear 8 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 80.4 |

### Something in front of the card (6 px/module); sleeves are dark (level 40), skin is mid (level 170) — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| thumb over the middle of the data | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.81 | 0.3 | 6.5 |
| thumb over one finder pattern | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 7.2 |
| dark sleeve over the top dots | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 0.81 | 0.3 | 5.9 |
| skin over the top dots | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.81 | 0.3 | 5.8 |
| dark sleeve over everything below the symbol | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 1.18 | 0.3 | 7.8 |
| skin over everything below the symbol | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.82 | 0.3 | 7.1 |

### A card assembled wrongly: QR sticker turned relative to the letters and dots (module px varies) — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 6 px/mod, QR turned 90° | 24 | 0% | **0** | 0 | 24 | 0 | 0/0/24 | 0.00 | 0.0 | 7.1 |
| 6 px/mod, QR turned 180° | 24 | 0% | **0** | 0 | 24 | 0 | 0/0/24 | 0.00 | 0.0 | 5.7 |
| 6 px/mod, QR turned 270° | 24 | 0% | **0** | 0 | 24 | 0 | 0/0/24 | 0.00 | 0.0 | 5.4 |
| 4 px/mod, QR turned 90° | 24 | 0% | **0** | 0 | 24 | 0 | 0/0/24 | 0.00 | 0.0 | 5.7 |
| 3 px/mod, QR turned 90° | 24 | 0% | **0** | 0 | 24 | 0 | 0/0/24 | 0.00 | 0.0 | 6.0 |
| 12 px/mod, QR turned 180° | 24 | 0% | **0** | 0 | 24 | 0 | 0/0/24 | 0.00 | 0.0 | 6.8 |

### A card assembled wrongly: QR sticker turned relative to the letters and dots (module px varies) — decoder: zxing-nomarkers

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 6 px/mod, QR turned 90° | 24 | 0% | **24** | 0 | 0 | 0 | 0/24/0 | 126.60 | 90.3 | 7.8 |
| 6 px/mod, QR turned 180° | 24 | 0% | **24** | 0 | 0 | 0 | 0/24/0 | 178.59 | 180.0 | 5.4 |
| 6 px/mod, QR turned 270° | 24 | 0% | **24** | 0 | 0 | 0 | 0/24/0 | 126.54 | 90.2 | 5.1 |
| 4 px/mod, QR turned 90° | 24 | 0% | **24** | 0 | 0 | 0 | 0/24/0 | 84.47 | 90.6 | 5.2 |
| 3 px/mod, QR turned 90° | 24 | 0% | **24** | 0 | 0 | 0 | 0/24/0 | 63.32 | 90.5 | 5.6 |
| 12 px/mod, QR turned 180° | 24 | 0% | **24** | 0 | 0 | 0 | 0/24/0 | 356.84 | 180.0 | 6.3 |

### Rescue stage: frames the plain decoder struggles with, with each OpenCV cleanup tried on its own — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 3 px/mod, blur 1.0, noise 8, gain 0.6 | 24 | 4% | **0** | 0 | 0 | 23 | 0/1/0 | 1.14 | 0.6 | 14.1 |
| 3 px/mod, blur 1.4, noise 12, gain 0.4 | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 13.1 |
| 2.5 px/mod, blur 1.0, noise 8 | 24 | 38% | **0** | 0 | 0 | 15 | 0/9/0 | 0.73 | 0.7 | 14.6 |
| 2 px/mod, blur 0.7, noise 4 | 24 | 33% | **0** | 0 | 0 | 16 | 0/8/0 | 0.76 | 1.3 | 12.1 |
| 4 px/mod, blur 1.8, noise 16, gain 0.3, tilt 35° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 16.7 |
| 6 px/mod, smear 14 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 6.6 |
| 6 px/mod, smear 20 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 6.0 |
| 4 px/mod, smear 8 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 6.3 |
| 6 px/mod, gain 0.12, noise 6 | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 1.92 | 0.7 | 18.0 |
| 6 px/mod, heavy shadow (×0.12) | 24 | 100% | **0** | 0 | 0 | 0 | 13/11/0 | 2.49 | 0.5 | 6.4 |

### Rescue stage: frames the plain decoder struggles with, with each OpenCV cleanup tried on its own — decoder: rescue:sharp

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 3 px/mod, blur 1.0, noise 8, gain 0.6 | 24 | 96% | **0** | 0 | 0 | 1 | 22/1/0 | 1.14 | 0.9 | 28.0 |
| 3 px/mod, blur 1.4, noise 12, gain 0.4 | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 25.6 |
| 2.5 px/mod, blur 1.0, noise 8 | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 0.82 | 0.7 | 23.8 |
| 2 px/mod, blur 0.7, noise 4 | 24 | 96% | **0** | 0 | 0 | 1 | 0/23/0 | 0.82 | 1.4 | 21.4 |
| 4 px/mod, blur 1.8, noise 16, gain 0.3, tilt 35° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 32.5 |
| 6 px/mod, smear 14 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 19.8 |
| 6 px/mod, smear 20 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 18.9 |
| 4 px/mod, smear 8 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 19.2 |
| 6 px/mod, gain 0.12, noise 6 | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 1.92 | 0.7 | 17.8 |
| 6 px/mod, heavy shadow (×0.12) | 24 | 100% | **0** | 0 | 0 | 0 | 13/11/0 | 2.49 | 0.5 | 6.1 |

### Rescue stage: frames the plain decoder struggles with, with each OpenCV cleanup tried on its own — decoder: rescue:up2

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 3 px/mod, blur 1.0, noise 8, gain 0.6 | 24 | 100% | **0** | 0 | 0 | 0 | 22/2/0 | 1.14 | 0.6 | 59.0 |
| 3 px/mod, blur 1.4, noise 12, gain 0.4 | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 55.0 |
| 2.5 px/mod, blur 1.0, noise 8 | 24 | 100% | **0** | 0 | 0 | 0 | 15/9/0 | 0.73 | 0.7 | 46.0 |
| 2 px/mod, blur 0.7, noise 4 | 24 | 100% | **0** | 0 | 0 | 0 | 14/10/0 | 0.76 | 1.3 | 47.0 |
| 4 px/mod, blur 1.8, noise 16, gain 0.3, tilt 35° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 70.7 |
| 6 px/mod, smear 14 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 51.9 |
| 6 px/mod, smear 20 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 50.7 |
| 4 px/mod, smear 8 px | 24 | 4% | **0** | 0 | 0 | 23 | 1/0/0 | 0.53 | 0.4 | 51.1 |
| 6 px/mod, gain 0.12, noise 6 | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 1.92 | 0.7 | 17.7 |
| 6 px/mod, heavy shadow (×0.12) | 24 | 100% | **0** | 0 | 0 | 0 | 13/11/0 | 2.49 | 0.5 | 6.0 |

### Rescue stage: frames the plain decoder struggles with, with each OpenCV cleanup tried on its own — decoder: rescue:all

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 3 px/mod, blur 1.0, noise 8, gain 0.6 | 24 | 100% | **0** | 0 | 0 | 0 | 23/1/0 | 1.14 | 0.9 | 29.2 |
| 3 px/mod, blur 1.4, noise 12, gain 0.4 | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 67.1 |
| 2.5 px/mod, blur 1.0, noise 8 | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 0.82 | 0.7 | 24.2 |
| 2 px/mod, blur 0.7, noise 4 | 24 | 100% | **0** | 0 | 0 | 0 | 1/23/0 | 0.82 | 1.4 | 24.2 |
| 4 px/mod, blur 1.8, noise 16, gain 0.3, tilt 35° | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 86.6 |
| 6 px/mod, smear 14 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 64.8 |
| 6 px/mod, smear 20 px | 24 | 0% | **0** | 0 | 0 | 24 | 0/0/0 | 0.00 | 0.0 | 65.1 |
| 4 px/mod, smear 8 px | 24 | 4% | **0** | 0 | 0 | 23 | 1/0/0 | 0.53 | 0.4 | 66.5 |
| 6 px/mod, gain 0.12, noise 6 | 24 | 100% | **0** | 0 | 0 | 0 | 0/24/0 | 1.92 | 0.7 | 17.6 |
| 6 px/mod, heavy shadow (×0.12) | 24 | 100% | **0** | 0 | 0 | 0 | 13/11/0 | 2.49 | 0.5 | 5.7 |

### Position of the symbol in the frame (centre offset, pixels), 6 px/module — decoder: zxing

| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| offset 0, 0 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.81 | 0.3 | 8.6 |
| offset 300, 150 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 1.08 | 0.5 | 6.5 |
| offset -450, -200 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.84 | 0.4 | 5.9 |
| offset 520, 260 | 24 | 100% | **0** | 0 | 0 | 0 | 24/0/0 | 0.79 | 0.3 | 6.2 |
