# The answer cards — printing, assembling, using and testing

> Status: **Phase 2 — built and verified on synthetic camera frames, on the real print files and in real Chromium with a
> camera playing the printed card; acceptance with a real iPhone is still to be done by the project owner** (the
> procedure is in §8).
> Companion documents: [GDD §6](GDD.md) · [Phase 2 report](PHASE2_REPORT.md) · [Architecture](ARCHITECTURE.md) ·
> [Risks & testing](RISKS_AND_TESTING.md)

Each of the ten teams has **one** card. A card is **four A4 sheets joined into one big card** (396 × 570 mm,
portrait), so the QR symbol is large enough for the teacher's phone to read from the back of the room. The team
**answers by turning the card**: the letter at the **top** of the card, as the phone sees it, is the answer.

```
                 A
          ┌─────────────┐        The letter at the TOP is the answer.
          │ 7    Cupid  │        Held as printed (team number at the top)      → A is at the top → answer A.
          │  ┌──┐ ░░ ┌──┐ │        Turned a quarter turn clockwise                → D is at the top → answer D.
     D    │  └──┘ ░░ └──┘ │  B     Turned half a turn                             → C is at the top → answer C.
          │  ┌──┐ ░░ ░░   │        Turned a quarter turn anti-clockwise           → B is at the top → answer B.
          │  └──┘         │
          └─────────────┘
                 C
```

## 1. Files

| File | What it is |
| --- | --- |
| `print/cards/team-NN-name.pdf` | One team: **4 pages**, A4 portrait, fonts embedded. Page order: top-left, top-right, bottom-left, bottom-right. |
| `print/cards/all-teams.pdf` | All ten teams, 40 pages (team N is on pages 4N−3 … 4N). |
| `print/previews/team-NN-name.png` | The assembled card as one picture, for a quick look. |

The cards contain **only the team number and an emoji** — no team name (rename teams in the teacher dashboard; the same cards serve every class) and no quiz content — so the files may live in the public
repository. The QR symbol holds the card code (for example `RR1-T07-Q`), nothing secret: the server looks the code up
and the scanner never shows it. If `content/teams.json` changes emoji or colours, rebuild and re-print (a name change needs no re-print: names only set the file names):

```bash
npm run cards:build      # regenerates print/cards and print/previews (needs Chromium; fonts are embedded)
npm run cards:verify     # reads the real PDFs back like a camera would (needs poppler-utils: pdftoppm, pdfinfo, pdffonts)
```

## 2. Printing

1. Print **at 100 % — "Actual size"**. Never "Fit to page" / "Shrink to fit": it shrinks the symbol and the camera then
   finds the cards too small. In the print dialog also turn off "Scale to fit" and leave the margins at "default" or
   "none" — the artwork keeps its own white margin.
2. Paper: plain **matte** paper, 80–100 g/m². **No glossy paper, no glossy lamination** — a shiny card throws a white
   reflection back into the lens and the symbol disappears. Matte lamination is fine.
3. Black ink must be real black. Do not use "toner save"/"draft" mode (grey squares read badly).
4. **Check the scale:** each sheet carries a **100 mm ruler** in the margin that is cut off. Measure it. It must be
   100 mm ± 1 mm. If it is not, the print was scaled — print again.
5. Print one team first and run the check in §8 before printing all ten.

## 3. Cutting and joining

Every sheet has a white margin of 12 mm (printers cannot print to the paper edge). The margin is **cut off on the two
sides that face the middle of the card** and **kept on the two outer sides**.

| Sheet | Cut off | Keep |
| --- | --- | --- |
| 1 top-left | right edge and bottom edge | top and left |
| 2 top-right | left edge and bottom edge | top and right |
| 3 bottom-left | right edge and top edge | bottom and left |
| 4 bottom-right | left edge and top edge | bottom and right |

* **Cut exactly on the little tick marks** at the edges of the sheet (they show where the cut lines are). The artwork
  runs 2 mm past each cut line on purpose: cutting a hair *outside* the line is harmless, cutting *inside* removes
  ink.
* Lay the four pieces **face down** on a flat table, edges **touching, not overlapping**, and tape the joins on the
  back with clear tape. The QR symbol crosses both joins; the joins fall between two modules, away from the three big
  corner squares, so a thin gap (up to about 3 mm) is still read correctly — but make them as tight as you can.
* **Mount the card on a rigid board** (5 mm foam board, thick cardboard, a flat tray) with spray adhesive or
  double-sided tape. A card that bends or curls distorts the symbol and bends the reading. A student must be able to hold
  it by the board with both hands and turn it without it flexing.
* Write the team number on the back, so cards never get mixed up (the front shows the number and the team emoji).

## 4. How teams use the card

* Hold the card **up in front of you, flat, facing the teacher's phone**; do not tilt it towards the floor or the ceiling.
* **Turn the card until the letter of your answer is at the top**, then hold still for a moment (about a second). Wait
  for the teacher's phone to confirm. Do not hide the four letters/dots at the edges with your hands: **hold the board by its
  back or by the corners**, not by the edges that carry the letters and the dots.
* The four edges are labelled **A** (top as printed), **B** (right), **C** (bottom), **D** (left), each with a row of
  dots: A has one filled dot, B two, C three, D four. The phone reads these dots as a second opinion about which way up
  the card is.
* A card that is turned *between* two letters (near 45°) is **not guessed**: the phone shows "turn a little more".

**The teacher** holds the phone **upright** (not rolled to one side; the scanner does not compensate for a rolled
phone) and points it at the class from about 1–4 m (the range the tests cover; the Scanner Lab measures your own phone). The
scanner reads up to ten cards at once. Each team has a tile on the phone showing the letter its card is turned to; a tick
on the tile means the game server recognised the card. **Wait for a team's tile to show its letter before you move on.**

## 5. How the reading works, and what it tolerates

* The phone finds the QR symbol, measures how much the card is turned from the symbol's four corners, and names the
  letter whose direction is nearest — **provided it is within ±25° of one of the four directions**. The 40° around
  each diagonal are a dead zone (shown as "between two letters"); a reading there is never used.
* The dots/letters on the edges are checked as a **second opinion**: if the symbol says "D" but the printed dots say
  the card is the other way up (for example the QR sticker was glued on sideways), the card is **rejected** instead of
  reported wrongly. This check can only *veto* a reading; it can never create one.
* The phone only reports **what it saw** (a card code and a letter). The server decides whether that counts as an
  answer — known team, right moment of the game, not a duplicate. Since Phase 3 a card that *becomes steady* on a letter
  while answers are open is sent by itself (`scan:submit`) and the team's tile says *Sent C*; **the first answer counts**,
  so turning the card afterwards changes nothing (until the teacher reopens that team). A card that was already steady
  *before* answers opened is not sent by itself — tap its tile. Before the lesson the phone can still ask the server "is
  this a valid card?" (`scan:check`, a dry run that changes nothing).

| Condition | What the tests found (synthetic frames; see the [Phase 2 report](PHASE2_REPORT.md) for every number) |
| --- | --- |
| Distance | What matters is how many camera pixels one printed square (a "module", 10.5 mm) covers. **Clean pictures read down to about 2 px per module; with realistic blur and noise the safe limit is about 4 px** (4 px with blur and noise still read 24 of 24; 3 px with the same blur and noise read 1 of 24). For an iPhone filming at 1080p that is roughly **17 px at 1 m, 9 px at 2 m, 6 px at 3 m, 4.4 px at 4 m** — so **4 m is the practical limit**. These metres are *calculated* from the lens geometry (a typical 60° wide view), not measured: the Scanner Lab shows the real pixels per square, and the app says "move closer" below 3.5. |
| Card tilted away from the camera (yaw/pitch) | Read 24 of 24 up to 45° (yaw or pitch alone); about 3 in 4 at 60° yaw; hardly any beyond 65°. Misses are "not found", **never a wrong letter**. |
| Phone rolled | A roll adds to the card's turn, so it uses up the ±25° tolerance degree for degree (24° still reads, 28° is refused as "between letters"). **Keep the phone upright.** |
| Hand movement | A smear of up to 8 pixels at 6 px per module still reads; 14 pixels does not (and at 4 px per module a smear of 8 does not). The app waits for a steady reading, so hold the card still for about a second. |
| Fingers over the card | A thumb over the *middle* of the symbol is fine; a thumb over one of the **three big corner squares** makes the card unreadable (not misread). A hand over the edge dots can only make the app say "dots not clear". |
| Glare, shadow across the card, dim light | Brightness down to 15 % and a shadow at 40 % read 24 of 24; a *glossy* card in direct light is the real-world enemy. |
| A thin gap at the joins | Up to 3 mm read correctly (tested at 0, 0.5, 1, 2 and 3 mm). |
| A card glued together wrongly (QR turned) | Rejected by the dot check: 24 of 24 turned cards refused. **Without** the dot check all 24 were read as a wrong letter. |

All of these are from **simulated** frames. Real phones add autofocus hunting, rolling shutter, video compression,
and real reflections; that is why §8 exists.

**The extra clean-up.** The Details panel has a setting "Extra clean-up for cards that are hard to read" (Automatic /
Always / Never). It sharpens and enlarges a picture the normal reader gave up on, and in the simulated tests it turned
marginal pictures (2–3 px per module with blur) from 4–38 % readable into 96–100 %, but it cannot help heavy motion
blur. It is **not available on the production site**, because its loader needs a browser permission the site's security
policy withholds ([Security §6](SECURITY.md); owner decision GDD Q10). The Details panel then says *Not available* and
why. On the Scanner Lab hosted on GitHub Pages it works, so you can see what it adds with your own phone.

## 6. Card check before the lesson

Before the first activity, tap **Start card check** under the camera, then hold each of the ten cards in front of the
phone, one at a time, at about 2 m. The check shows one tile per team:

| Tile | Meaning | What to do |
| --- | --- | --- |
| **Card OK** (tick) | the symbol was read **and** the printed dots agree with it | nothing |
| **Seen, dots not clear** | the symbol was read but the dots could not be checked (too far, or a hand over them) | show it again, closer, with the edges clear |
| **Card faulty** | the dots **disagree** with the symbol — the QR piece is glued on turned | re-assemble the card; the tile stays red until *Start over* |
| **Not shown yet** | the phone has not seen this card | show it |

When every tile is a tick the phone says "All 10 cards are in order". This takes about a minute and finds the printing and
assembly mistakes that no test can predict.

## 7. Layout reference (millimetres, assembled card, origin top-left)

| Item | Value |
| --- | --- |
| Assembled card | 396 × 570 (two sheets wide, two high, 12 mm outer margin kept) |
| Sheet | A4 portrait 210 × 297, margin 12, bleed 2 past each cut line |
| QR symbol | Version 1 (21 × 21 modules), error correction **H**, module **10.5 mm**, symbol 220.5 mm |
| Quiet zone | 3 modules (31.5 mm) of plain paper, nothing printed inside it |
| Seams (joins) | Vertical and horizontal lines through the card centre, falling **between modules 9 and 10** of the symbol |
| Letter badges | Ring Ø 26 mm, letter 19 mm, centred on each edge, 4 mm from the artwork boundary |
| Marker dots | Four 14 mm dots per edge, pitch 20 mm; A 1 filled, B 2, C 3, D 4 (16 dots) |
| Identity panels | 268 × 80 mm above and below the quiet zone (team number and emoji — the lower one upside down; the right-hand part is left empty on purpose, see `packages/cards/src/drawing.ts`) |
| Payload | `RR1-T07-Q` = format `RR1`, card code `T07`, check character `Q` |

The numbers live in one file, `packages/cards/src/layout.ts`; the artwork, the synthetic test images and the phone's
dot check all read it, so they cannot disagree.

## 8. Testing with a real iPhone (acceptance, to be done by the owner)

The detection has been developed and measured on simulated frames, on the real print files and on a fake camera in a
browser. **A real iPhone must still prove it.** The **Scanner Lab** is a stand-alone page that needs no game server and
no teacher login, made for exactly this.

**1. Get the Lab onto the iPhone over https** (Safari refuses the camera on plain http). The easiest way is GitHub Pages:
*Settings → Pages → Source: GitHub Actions*, then *Actions → Scanner Lab (GitHub Pages) → Run workflow*, then open the
address it shows in **Safari**. The other ways (the deployed site's `/lab`, an https tunnel) are in
[Deployment §8](DEPLOYMENT.md). Do not open the link from inside a chat or social app such as **LINE** or Facebook: their built-in
viewers cannot use the camera (the page tells you if that happens — tap the share or "…" button and choose "Open in
Safari"). Copy the link into Safari instead.

**2. Print and assemble one card** (team 1 is enough; §2–§3).

**3. Set up.** Best with **two people**: one holds the card (by the back of the board, letters and dots clear), the other
holds the phone *upright* and taps the screen. Alone: stick the card to a wall at head height and prop the phone on a
stack of books at each measured distance (a tape measure: 1, 2, 3, 4 m).

**4. Test.** Tap *Start camera* and allow it. For each distance (1, 2, 3 m; 4 m is a bonus) and each letter (A, B, C, D):
choose the distance and the letter at the top of the card, turn the card to that letter, hold it still and tap
**Read now**. The Lab waits up to 8 seconds for a steady reading and records **right**, **wrong** or **no reading**, how
long it took and how big one printed square looked in pixels. A tick in the table means right; a cross means wrong or
no reading, and the row below says what the phone advised ("too far away", "tilted"…).

**5. Then repeat a few of them under the conditions of a real class:** the card **tilted** away about 30°, a **window
behind** the card, the lights **dimmed**, the phone **hand-held**. If your phone has more than one back camera, the Lab
offers a camera chooser — try the main one first.

**6. Send the results.** Tap **Copy results** and paste the text into a message (it holds the phone, the camera, the
resolution, the speed and every trial). If the phone refuses to copy, the text is shown to select by hand.

**Acceptance criteria** (the Lab's verdict applies them): all four letters tried at 1, 2 and 3 m; **at least 95 % read
correctly** at those distances; and **not once a wrong letter** (a missing reading is acceptable, a wrong one is not —
one wrong letter fails the test whatever else happened). Look at the median read time too: a few tenths of a second to
about 2 s is what the tests promise. If something fails, send the copied results and, if you can, a photo of the card in
place; the Lab's numbers (pixels per square, hints, details panel) say whether the problem is distance, motion blur,
glare, the card itself or the phone's camera.

What a pass **means**: the printed cards and the reader work on that phone, under those conditions. It does not replace
the card check (§6) before each lesson.

## 9. Troubleshooting

| What the scanner says / does | Likely cause | Fix |
| --- | --- | --- |
| "Move closer" | symbol smaller than about 3.5 px per module | stand nearer, or hold the card higher so it fills more of the view |
| Finds the card, no letter ("between two letters") | card turned near a diagonal | turn a little more towards one letter |
| "Card tilted" | card tipped away from the phone | hold the card facing the phone |
| "Dots hidden" | a hand or sleeve over the letters/dots at the edge | hold the board by its back |
| "This card is not put together right" | the QR sticker or a sheet is turned | re-assemble the card |
| "Not a game card" | a poster or someone's phone | ignore, or move it out of the view |
| Flickers between two letters | card held between letters, or too far | turn clearly to one letter; move closer |
| Nothing is found | glare on a glossy card, dim light, motion | matte card, light the card, hold still |
| "The camera is blocked" | camera permission was refused | iPhone: tap *aA* in the address bar → *Website Settings* → Camera → *Allow*, then tap *Try again* (or *Settings → Safari → Camera*) |
| "This page is not secure" | the page was opened over plain http | use the https address (Deployment §8) |
| "Open this page in your browser" | the link was opened inside LINE, Facebook or another app's built-in viewer | tap the share or "…" button and choose "Open in Safari" (or Chrome) |
| Details say "Extra clean-up: Not available" | the production site's security policy blocks it | expected on the game site; use the Lab on GitHub Pages to see what it adds |
