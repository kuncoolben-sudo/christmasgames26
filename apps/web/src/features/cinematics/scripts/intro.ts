import type { CinematicScript } from '../script';

/**
 * The opening: how the Grinch stole Christmas and why the ten teams of reindeer are needed. About a minute, seven shots.
 *
 * The 3D stage (`scene3d/story/IntroStage.tsx`) gives every id below its picture; the captions and the sounds are here.
 * The music follows the mood: a music box over the quiet village, a dark theme for the Grinch, a sad one for Santa, and the
 * race theme (Jingle Bells) when the reindeer rally.
 */
export const INTRO_SHOT_IDS = [
  'village',
  'sleigh',
  'watcher',
  'trap',
  'sack',
  'sad-santa',
  'rally',
] as const;
export type IntroShotId = (typeof INTRO_SHOT_IDS)[number];

export const INTRO_SCRIPT: CinematicScript<IntroShotId> = {
  id: 'intro',
  shots: [
    {
      id: 'village',
      summary: 'A snowy village at night, windows glowing, the big Christmas tree in the square',
      seconds: 8,
      still: 4,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'It is Christmas Eve. Every present is ready!',
            th: 'คืนก่อนวันคริสต์มาส ของขวัญทุกชิ้นพร้อมแล้ว!',
          },
        },
      ],
      sounds: [
        { at: 0, action: { kind: 'music', id: 'music-lobby', fadeMs: 1500 } },
        { at: 0, action: { kind: 'cue', id: 'amb-wind' } },
      ],
    },
    {
      id: 'sleigh',
      summary: "Santa's sleigh flies over the rooftops, pulled by reindeer, trailing sparkles",
      seconds: 8,
      still: 3.5,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'Santa sets off in his magic sleigh.',
            th: 'ซานต้าออกเดินทางด้วยเลื่อนวิเศษ',
          },
        },
      ],
      sounds: [{ at: 0.2, action: { kind: 'cue', id: 'sfx-sleigh-bells' } }],
    },
    {
      id: 'watcher',
      summary: 'On his mountain the Grinch peers down at the sleigh and starts to grin',
      seconds: 8,
      still: 4,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'But the Grinch is watching from his mountain…',
            th: 'แต่กรินช์แอบมองอยู่บนภูเขา…',
          },
        },
      ],
      sounds: [
        { at: 0, action: { kind: 'music', id: 'music-story-dark', fadeMs: 1500 } },
        { at: 2, action: { kind: 'cue', id: 'sfx-sneer' } },
      ],
    },
    {
      id: 'trap',
      summary:
        'A giant snowball flies up and knocks the sleigh out of the sky; it crashes in the snow',
      seconds: 8,
      still: 1.7,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'The Grinch springs his trap. CRASH!',
            th: 'กรินช์วางกับดัก เลื่อนของซานต้าตกลงมา!',
          },
        },
      ],
      sounds: [
        // The catapult lets go, the snowball strikes the sleigh, and the sleigh reaches the snow (the 3D stage's
        // `THROW_AT`, `HIT_AT` and `CRASH_AT`: a test keeps the two in step).
        { at: 1, action: { kind: 'cue', id: 'sfx-throw' } },
        { at: 2.6, action: { kind: 'cue', id: 'sfx-hit' } },
        { at: 5, action: { kind: 'cue', id: 'sfx-crash' } },
      ],
    },
    {
      id: 'sack',
      summary: 'The Grinch stuffs every present into his big sack and hurries away with it',
      seconds: 9,
      still: 3.5,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'He stuffs every present into his sack and runs away!',
            th: 'เขายัดของขวัญทุกชิ้นลงกระสอบแล้ววิ่งหนีไป!',
          },
        },
      ],
      sounds: [
        // Three rounds of presents going into the sack (each rustle's thumps are the presents landing), then the getaway.
        { at: 2, action: { kind: 'cue', id: 'sfx-sack' } },
        { at: 3.2, action: { kind: 'cue', id: 'sfx-sack', rate: 1.06 } },
        { at: 4.4, action: { kind: 'cue', id: 'sfx-sack', rate: 0.94 } },
        { at: 5.9, action: { kind: 'cue', id: 'sfx-footsteps' } },
      ],
    },
    {
      id: 'sad-santa',
      summary: 'Santa sits in the snow beside the broken sleigh, with nothing left to give',
      seconds: 8,
      still: 4,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'Without the presents, there is no Christmas…',
            th: 'ถ้าไม่มีของขวัญ ก็ไม่มีวันคริสต์มาส…',
          },
        },
      ],
      sounds: [
        { at: 0, action: { kind: 'music', id: 'music-story-sad', fadeMs: 1500 } },
        { at: 1.5, action: { kind: 'cue', id: 'sfx-sad' } },
      ],
    },
    {
      id: 'rally',
      summary: 'Ten reindeer in ten team colours gallop in and line up on the hill, ready to chase',
      seconds: 12,
      still: 8,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'Santa needs you, ten teams of reindeer!',
            th: 'ซานต้าต้องการพวกเธอ กวางเรนเดียร์ทั้งสิบทีม!',
          },
        },
        {
          at: 5,
          caption: {
            en: 'Chase the Grinch and win the presents back!',
            th: 'ไล่ตามกรินช์ แล้วเอาของขวัญกลับมา!',
          },
        },
      ],
      sounds: [
        { at: 0, action: { kind: 'music', id: 'music-race', fadeMs: 1200 } },
        { at: 0, action: { kind: 'stop', id: 'amb-wind', fadeMs: 1200 } },
        { at: 0.4, action: { kind: 'cue', id: 'sfx-sleigh-bells', volume: 0.7 } },
        { at: 5.2, action: { kind: 'cue', id: 'sfx-race-start' } },
      ],
    },
  ],
};
