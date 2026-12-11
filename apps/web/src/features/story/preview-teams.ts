import type { PublicTeamView } from '@reindeer/shared';

/**
 * The ten reindeer of the story preview. Preview-only data: in a game the teams come from the server (the display view), and
 * their names, colours and emoji are the ones the teacher sees. These match the sample teams in `content/teams.json`.
 */
export const PREVIEW_TEAMS: readonly Pick<PublicTeamView, 'id' | 'name' | 'color' | 'emoji'>[] = [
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
