# Game Design Document — game 2: *New Year Countdown Race*

> The second game of the app. It is played with **the same ten printed QR cards, the same scanner phone, dashboard and
> projector** as the first game ([GDD.md](GDD.md)), and with exactly the same rules. This document describes only what is
> different; everything not mentioned here is as in [GDD.md](GDD.md). Thai copy: [th/GDD_NEW_YEAR.md](th/GDD_NEW_YEAR.md).
> Approved by the project owner on 2026-12-18: "a new game in the same format, New Year theme, blocky characters".
>
> **Status:** built and tested: the server side (the game of a session, its questions and race, the database, the sample
> content and pictures), the dashboard's choice of game, the New Year screens, the blocky 3D world, both films, and a whole
> game played in real browsers (`npm run e2e`). The characters and the town are code-built stand-ins, both films are
> AI-made videos (with the 3D films as the fallback) and the music is its own (synthesized, not yet listened to; the effects are game 1's, [ARCHITECTURE.md §9](ARCHITECTURE.md)); game 2 has
> not been played in a classroom yet.

## 1. Overview

| | |
| --- | --- |
| **Title** | New Year Countdown Race |
| **Subtitle** | The Clock Tower Rescue |
| **Game id** | `new_year` (the first game is `christmas`) |
| **Genre** | as game 1: classroom team quiz + race + boss battle on a shared screen |
| **Visual style** | Full 3D cartoon **[Confirmed]**, every character and building **made of blocks** (a voxel / block-toy look) |
| **Audience** | as game 1: Thai primary pupils, English New Year vocabulary at pre-A1/A1, a Thai-language round |
| **Players** | **10 teams**, **the same QR cards** as game 1 (a card only says which team it is, T01–T10) **[Confirmed]** |
| **Length** | ≈ 60 minutes (one long class period) |
| **Learning goals** | recognise and recall ≈ 12 New Year words by sound and picture; read Thai questions about New Year customs; teamwork |

The teacher chooses the game when creating a session on the dashboard (*Christmas* or *New Year*). Both games can be
played on the same day with the same cards; the default is still *Christmas*.

The blocky characters are **original designs**. They do not copy any existing game's avatars, names or logos: the look is
the generic "toy blocks" style (box head, box body, stick-like arms and legs), drawn by code like the other 3D models.

## 2. Story and characters

On New Year's Eve the whole block town waits for the countdown to midnight. **Gloomy**, a grumpy rain cloud who hates the
noise of fireworks, swallows every firework in town and freezes the hands of the clock tower. **Grandpa Tock**, the keeper
of the clock tower, asks the ten teams for help: race to the tower before midnight, light the fireworks again and win
Gloomy back. In the end Gloomy's rain runs out, he turns into a rainbow, smiles for the first time and counts down
*3 – 2 – 1 – Happy New Year!* with everybody.

| Character | Role | Notes |
| --- | --- | --- |
| Grandpa Tock | the keeper of the clock tower, who asks for help (game 1's Santa) | blocky, tall hat, pocket watch, white block beard |
| Gloomy | villain → final boss → friend (game 1's Grinch) | a cloud made of grey blocks; every hit knocks blocks off him |
| 10 block teams | the players' avatars (game 1's reindeer) | team 1–10, the **same colours** as game 1, each with a party hat and its emoji badge |

Default team roster of game 2 (editable per session, `content/new-year/teams.json`): 1 Sparkle · 2 Rocket · 3 Confetti ·
4 Balloon · 5 Lantern · 6 Glitter · 7 Drums · 8 Zoom · 9 Twinkle · 10 Party. Team *n* keeps team *n*'s colour and card.

## 3. Session flow and time budget

The phases, buttons and teacher controls are those of game 1 ([GDD.md §3](GDD.md)); only the number of questions differs.

| # | Phase | What happens | ≈ min |
| --- | --- | --- | --- |
| 0 | `lobby` | devices pair, teams confirm names, teacher presses Start | 3 |
| 1 | `intro` | **opening film**: Gloomy swallows the fireworks and stops the clock; Grandpa Tock calls the ten teams | 1 |
| 2 | `emoji_*` | **Activity 1 — New Year Emoji Challenge**, **12 questions**, then race update | 20 |
| 3 | `picture_*` | **Activity 2 — New Year Picture Quiz** (Thai), **12 questions**, then race update | 17 |
| 4 | `boss_*` | **Activity 3 — Battle of the Countdown** vs Gloomy, **8 questions** | 17 |
| 5 | `ending` | **ending film**: Gloomy becomes a rainbow, the clock strikes twelve, fireworks | 1.5 |
| 6 | `podium` → `finished` | ranking, awards, *Happy New Year!* | 1.5 |

32 questions in all (game 1: 25).

## 4. The three activities

The same three kinds of question as game 1 ([GDD.md §4](GDD.md)), with the same screens, the same read-aloud and pop-up of
the choices, and the same rules.

* **Activity 1 — New Year Emoji Challenge (12 questions).** Emoji prompt, four English words, read aloud. Words such as
  fireworks, clock, calendar, balloon, cake, party, midnight, January, confetti, gift, family, wish.
* **Activity 2 — New Year Picture Quiz (12 questions, Thai).** A Thai question about New Year and four pictures, e.g.
  making merit in the morning, sending New Year cards, counting down, the first month of the year.
* **Activity 3 — Battle of the Countdown (8 questions, boss).** Review questions from both activities, read aloud. All ten
  teams attack Gloomy together.

## 5. Scoring, race and boss rules **[Confirmed]**

Exactly as game 1: +10 points for a right answer, 0 otherwise, one answer per team per question, the server judges, the
teacher can reopen, Gloomy's HP is shared, starts at **100** and loses **10 per right team answer**.

* **Race:** the track is still 100 units long, and every question of the game is worth an equal share of it: with 32
  questions a right answer moves a team 100 ÷ 32 = 3.125 units (rounded for display), so a team with every answer right
  reaches the clock tower exactly at the end.
* **Awards:** Emoji Master, Picture Pro and Boss Buster, as in game 1.
* **Ending:** *beaten* when Gloomy has no HP left, *worn out* otherwise (only the first caption changes), as game 1's Q4.

## 6. Screens and 3D world

* Dashboard: the *New game* form has a choice of game; the games list shows each game's kind. Everything else is as game 1.
* Projector: the banners, titles and the boss meter say the New Year names (*Gloomy's strength*, *The race to the clock tower*).
* **Race:** ten block characters hop along a block road through the town towards the clock tower.
* **Boss:** Gloomy floats above the town square; each right answer is a firework that knocks blocks off him.
* **Podium:** the block characters on a block podium under falling confetti.
* Scanner phone and cards: unchanged.

## 7. Films

An opening and an ending film of about a minute each, in seven shots with English and Thai captions, played like game 1's
([GDD.md §10](GDD.md)): the teacher can leave a film at any moment, and the preview page `/story?game=new_year` plays
either film from any shot. The game plays both as **AI-made videos** (`/story/new-year-intro.mp4`, `/story/new-year-ending.mp4`), with the captions on the shot starts measured on each file and the video's own sound; if a video cannot load, the same film is **drawn in 3D** in the blocky world, as the story preview `/story` always does (N3). In the opening video the dark-town shot (36–43 s) came out shrunk inside black borders; it is replaced by its first frame, filled to the edges, slowly pushed in and darkened as the lights go out. In the ending video the model put a cross on top of the clock tower; it is painted out frame by frame with the sky around it (a soft patch remains where fireworks burst behind it). Their heaviest
moments stay far inside the 3D budget of 150 000 triangles and 400 draw calls: 37 952 / 215 in the opening, 42 310 / 218 in
the ending.

* **Opening** (61 s): `town` the block town on New Year's Eve → `tower` Grandpa Tock and the clock, five minutes to go →
  `gloomy` Gloomy drifts in, hating the noise → `swallow` he gulps down every firework → `frozen` he freezes the clock at
  one minute to midnight → `dark` the lights go out → `rally` Grandpa Tock calls, and the ten teams run up and line up.
* **Ending** (62 s), in two tellings chosen by the battle, as in game 1: *beaten* (his strength reached 0) or *worn out*;
  only the first caption differs. `rest` Gloomy sits in the square with stars around him → `hat` Grandpa Tock walks over
  and gives him a party hat → `rainbow` Gloomy smiles for the first time and turns into a rainbow → `release` the
  fireworks he swallowed fly back up → `clock` the clock thaws and ticks again, the town lights come back on →
  `countdown` the ten teams count down *3 – 2 – 1* → `new-year` midnight: *Happy New Year!* with fireworks and confetti.

## 8. Content authoring

As [GDD.md §11](GDD.md), with these counts: **12 / 12 / 8** questions in `content/new-year/questions/*.json`, ids
`emoji-01`…`emoji-12`, `picture-01`…`picture-12`, `boss-01`…`boss-08`; pictures under
`apps/web/public/images/new-year/picture-quiz/`. The shipped files are **sample content**.

## 9. Open questions (owner decisions)

| # | Question | Default used until decided |
| --- | --- | --- |
| N1 | Real questions and pictures for game 2 | sample content and generated sample pictures |
| N2 | New Year music instead of the Christmas pack (sleigh bells) | decided by the owner: game 2 has its own lobby, question, race and podium music ("Auld Lang Syne" on the podium), with no bells, music box or carols; the battle music and the effects are shared |
| N3 | AI videos for the two films | approved by the owner: the game plays the videos, the 3D films are the fallback |
