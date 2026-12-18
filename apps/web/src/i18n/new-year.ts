import type { MessageKey } from './en';

/**
 * Game 2, *New Year Countdown Race* (docs/GDD_NEW_YEAR.md): the messages that tell game 1's story — its title, its
 * characters, its activities — in the New Year's words. Every message not listed here is the same in both games, and
 * nothing here may name game 1's story (the Grinch, Santa, reindeer, Christmas): `game-text.test.ts` checks it.
 *
 * A Thai interface would need a Thai copy of these as well as of `en.ts`.
 */
export const NEW_YEAR_MESSAGES = {
  'app.title': 'New Year Countdown Race',
  'app.subtitle': 'The Clock Tower Rescue',
  'teacher.sessions.new.placeholder': 'e.g. Class 5/2 New Year party',

  'group.emoji': 'New Year Emoji Challenge',
  'group.picture': 'New Year Picture Quiz',
  'group.boss': 'Battle of the Countdown',

  'phase.lobby.headline': 'New Year Countdown Race',
  'phase.lobby.subtitle': 'Get ready, teams! The teacher will start the game soon.',
  'phase.intro.headline': 'Gloomy stopped the clock!',
  'phase.intro.subtitle':
    'Grandpa Tock needs ten teams to race to the clock tower and bring back the New Year.',
  'phase.emoji_intro.headline': 'New Year Emoji Challenge',
  'phase.emoji_question.headline': 'New Year Emoji Challenge',
  'phase.emoji_race.headline': 'The countdown race!',
  'phase.picture_intro.headline': 'New Year Picture Quiz',
  'phase.picture_question.headline': 'New Year Picture Quiz',
  'phase.picture_race.headline': 'The race goes on!',
  'phase.picture_race.subtitle': 'Who is closest to the clock tower?',
  'phase.boss_intro.headline': 'Battle of the Countdown',
  'phase.boss_intro.subtitle': 'Together we can win Gloomy back!',
  'phase.boss_question.headline': 'Battle of the Countdown',
  'phase.boss_question.subtitle': 'Every correct answer is a firework for Gloomy!',
  'phase.ending.headline': 'Gloomy turns into a rainbow',
  'phase.ending.subtitle': 'The clock strikes twelve!',
  'phase.podium.subtitle': 'Congratulations, teams!',
  'phase.finished.headline': 'Happy New Year!',

  'story.page.lead':
    'Watch the opening and the closing films as the class will see them, with ten sample teams. Nothing here changes a game.',
  'story.page.film.intro': 'Opening: Gloomy stops the clock',
  'story.page.film.ending-beaten': 'Ending: Gloomy was beaten',
  'story.page.film.ending-worn-out': 'Ending: Gloomy is only worn out',
  'story.intro.label':
    'The opening film: Gloomy swallows the fireworks and stops the clock, and the ten teams set off for the clock tower.',
  'story.ending.label':
    'The closing film: Gloomy turns into a rainbow, the clock strikes twelve and everybody counts down to the New Year.',
  'display.boss.title': "Gloomy's strength",
  'display.boss.arena': 'The battle against Gloomy',
  'display.boss.down': "Gloomy's rain has run out! Every right answer still scores points.",
  'display.boss.defeated': 'Gloomy is beaten!',
  'display.boss.worn': 'Gloomy is worn out!',
  'display.race.label': 'The race to the clock tower',
} as const satisfies Partial<Record<MessageKey, string>>;
