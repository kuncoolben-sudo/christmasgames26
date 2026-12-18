import type { GameId, PublicTeamView } from '@reindeer/shared';

/**
 * The ten reindeer of the story preview. Preview-only data: in a game the teams come from the server (the display view), and
 * their names, colours and emoji are the ones the teacher sees. These match the sample teams in `content/teams.json`.
 */
type PreviewTeam = Pick<PublicTeamView, 'id' | 'name' | 'color' | 'emoji'>;

export const PREVIEW_TEAMS: readonly PreviewTeam[] = [
  { id: 'preview-1', name: 'Rudolph', color: '#e63946', emoji: '⭐' },
  { id: 'preview-2', name: 'Dasher', color: '#f77f00', emoji: '🎁' },
  { id: 'preview-3', name: 'Dancer', color: '#fcbf49', emoji: '🔔' },
  { id: 'preview-4', name: 'Prancer', color: '#2a9d8f', emoji: '🍪' },
  { id: 'preview-5', name: 'Vixen', color: '#52b788', emoji: '🧦' },
  { id: 'preview-6', name: 'Comet', color: '#4cc9f0', emoji: '☄️' },
  { id: 'preview-7', name: 'Cupid', color: '#4361ee', emoji: '💘' },
  { id: 'preview-8', name: 'Donner', color: '#9b5de5', emoji: '⛈️' },
  { id: 'preview-9', name: 'Blitzen', color: '#f72585', emoji: '⚡' },
  { id: 'preview-10', name: 'Holly', color: '#a68a7e', emoji: '🌿' },
];

/** Game 2's ten sample teams, as in `content/new-year/teams.json`: the same colours, New Year names and emoji. */
export const NEW_YEAR_PREVIEW_TEAMS: readonly PreviewTeam[] = [
  { id: 'preview-1', name: 'Sparkle', color: '#e63946', emoji: '🎆' },
  { id: 'preview-2', name: 'Rocket', color: '#f77f00', emoji: '🚀' },
  { id: 'preview-3', name: 'Confetti', color: '#fcbf49', emoji: '🎊' },
  { id: 'preview-4', name: 'Balloon', color: '#2a9d8f', emoji: '🎈' },
  { id: 'preview-5', name: 'Lantern', color: '#52b788', emoji: '🏮' },
  { id: 'preview-6', name: 'Glitter', color: '#4cc9f0', emoji: '✨' },
  { id: 'preview-7', name: 'Drums', color: '#4361ee', emoji: '🥁' },
  { id: 'preview-8', name: 'Zoom', color: '#9d4edd', emoji: '⚡' },
  { id: 'preview-9', name: 'Twinkle', color: '#f72585', emoji: '🌟' },
  { id: 'preview-10', name: 'Party', color: '#a1887f', emoji: '🎉' },
];

/** The sample teams of a game's films. */
export function previewTeams(game: GameId): readonly PreviewTeam[] {
  return game === 'new_year' ? NEW_YEAR_PREVIEW_TEAMS : PREVIEW_TEAMS;
}
