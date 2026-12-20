import type { CinematicScript } from '../script';

/**
 * Game 2's opening (docs/GDD_NEW_YEAR.md §7): Gloomy swallows the fireworks and freezes the clock, and the ten block teams
 * are called to bring midnight back. About a minute, seven shots, like game 1's opening.
 *
 * The 3D stage (`scene3d/story/new-year/NewYearIntroStage.tsx`) gives every id below its picture; the captions and the sounds
 * are here. The music follows the mood: the music box over the waiting town, the dark theme when Gloomy comes, the sad one
 * when the lights go out, and the race theme when the teams rally.
 */
export const NEW_YEAR_INTRO_SHOT_IDS = [
  'town',
  'tower',
  'gloomy',
  'swallow',
  'frozen',
  'dark',
  'rally',
] as const;
export type NewYearIntroShotId = (typeof NEW_YEAR_INTRO_SHOT_IDS)[number];

/** Seconds into the rally when the race horn sounds and the teams jump for joy (the stage reads the same number). */
export const NEW_YEAR_RALLY_GO_AT = 6.4;

export const NEW_YEAR_INTRO_SCRIPT: CinematicScript<NewYearIntroShotId> = {
  id: 'intro',
  shots: [
    {
      id: 'town',
      summary:
        'The block town at night, lamps glowing, the ten teams in the square; small fireworks pop over the clock tower',
      seconds: 8,
      still: 4,
      captions: [
        {
          at: 0.3,
          caption: {
            en: "It is New Year's Eve. The whole block town is waiting for midnight!",
            th: 'คืนส่งท้ายปีเก่า ทั้งเมืองบล็อกกำลังรอเวลาเที่ยงคืน!',
          },
        },
      ],
      sounds: [
        { at: 0, action: { kind: 'music', id: 'music-ny-lobby', fadeMs: 1500 } },
        { at: 1.6, action: { kind: 'cue', id: 'sfx-firework' } },
        { at: 4.4, action: { kind: 'cue', id: 'sfx-firework', rate: 1.1 } },
      ],
    },
    {
      id: 'tower',
      summary:
        'Grandpa Tock checks his pocket watch at the foot of the clock tower; the camera rises to the clock at five to midnight',
      seconds: 8,
      still: 4.5,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'Grandpa Tock keeps the clock tower. Only five minutes to go!',
            th: 'คุณปู่ต๊อกผู้ดูแลหอนาฬิกา อีกแค่ห้านาทีก็จะถึงปีใหม่แล้ว!',
          },
        },
      ],
      sounds: [{ at: 5.2, action: { kind: 'cue', id: 'sfx-firework', rate: 0.9 } }],
    },
    {
      id: 'gloomy',
      summary:
        'Gloomy, a grey block rain cloud, drifts in over the roofs; a firework bangs and he scowls',
      seconds: 8,
      still: 5,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'But Gloomy the rain cloud hates the noise of fireworks…',
            th: 'แต่เมฆฝนกลูมมี่เกลียดเสียงดังของพลุที่สุด…',
          },
        },
      ],
      sounds: [
        { at: 0, action: { kind: 'music', id: 'music-story-dark', fadeMs: 1500 } },
        { at: 1.8, action: { kind: 'cue', id: 'sfx-firework' } },
        { at: 4.6, action: { kind: 'cue', id: 'sfx-sneer' } },
      ],
    },
    {
      id: 'swallow',
      summary:
        'Rockets fly up from the square, but Gloomy gulps each one down and swells bigger and bigger',
      seconds: 9,
      still: 5.6,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'Gulp! Gloomy swallows every single firework in town!',
            th: 'อึก! กลูมมี่กลืนพลุทุกลูกในเมืองเข้าไปจนหมด!',
          },
        },
      ],
      sounds: [
        { at: 1.4, action: { kind: 'cue', id: 'sfx-sack' } },
        { at: 3.4, action: { kind: 'cue', id: 'sfx-sack', rate: 1.1 } },
        { at: 5.4, action: { kind: 'cue', id: 'sfx-sack', rate: 1.2 } },
        { at: 7.4, action: { kind: 'cue', id: 'sfx-sneer' } },
      ],
    },
    {
      id: 'frozen',
      summary:
        'Gloomy blows an icy wind at the clock; frost covers the face and the hands stop at one minute to midnight',
      seconds: 8,
      still: 5.2,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'Then he freezes the clock at one minute to midnight!',
            th: 'แล้วเขาก็แช่แข็งนาฬิกาไว้ที่ก่อนเที่ยงคืนหนึ่งนาที!',
          },
        },
      ],
      sounds: [
        { at: 1, action: { kind: 'cue', id: 'amb-wind' } },
        { at: 3.4, action: { kind: 'cue', id: 'sfx-lock' } },
      ],
    },
    {
      id: 'dark',
      summary:
        'The lamps go out and it rains; the teams hang their heads and Grandpa Tock stares at his stopped watch',
      seconds: 8,
      still: 4.6,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'The lights go out. Without midnight, the New Year cannot come.',
            th: 'ไฟทั้งเมืองดับลง ถ้าไม่ถึงเที่ยงคืน ปีใหม่ก็มาไม่ได้',
          },
        },
      ],
      sounds: [
        { at: 0, action: { kind: 'music', id: 'music-story-sad', fadeMs: 1500 } },
        { at: 1.6, action: { kind: 'cue', id: 'sfx-sad' } },
      ],
    },
    {
      id: 'rally',
      summary:
        'Grandpa Tock waves for help; the ten teams run in, line up in front of the tower and jump when the horn sounds',
      seconds: 12,
      still: 8,
      captions: [
        {
          at: 0.3,
          caption: {
            en: 'Grandpa Tock calls for help. Ten brave teams hurry over!',
            th: 'คุณปู่ต๊อกร้องขอความช่วยเหลือ สิบทีมผู้กล้ารีบวิ่งมาทันที!',
          },
        },
        {
          at: 6.2,
          caption: {
            en: 'Race to the clock tower and bring back midnight!',
            th: 'แข่งไปที่หอนาฬิกา แล้วพาเที่ยงคืนกลับมาให้ได้!',
          },
        },
      ],
      sounds: [
        { at: 0, action: { kind: 'music', id: 'music-ny-race', fadeMs: 800 } },
        { at: 0, action: { kind: 'stop', id: 'amb-wind', fadeMs: 1500 } },
        { at: NEW_YEAR_RALLY_GO_AT, action: { kind: 'cue', id: 'sfx-race-start' } },
      ],
    },
  ],
};
