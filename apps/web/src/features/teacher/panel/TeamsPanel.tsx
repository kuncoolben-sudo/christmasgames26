import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { TEAM_NAME_MAX_LENGTH, teamNameSchema, type TeacherTeamView } from '@reindeer/shared';
import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { describeError } from '../../../lib/error-message';
import type { CommandResult } from '../../../lib/realtime';
import { readableTextColor } from '../../../lib/color';
import { t } from '../../../i18n';

export interface TeamsPanelProps {
  teams: readonly TeacherTeamView[];
  /** Renaming needs a live connection and a running game. */
  canEdit: boolean;
  onRename: (teamId: string, name: string) => Promise<CommandResult>;
}

interface Editing {
  teamId: string;
  value: string;
  error: string | null;
  saving: boolean;
}

export function TeamsPanel({ teams, canEdit, onRename }: TeamsPanelProps) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const ordered = [...teams].sort((a, b) => a.teamNo - b.teamNo);

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!editing || editing.saving) return;
    const parsed = teamNameSchema.safeParse(editing.value);
    if (!parsed.success) {
      setEditing({
        ...editing,
        error: t('panel.teams.nameInvalid', { max: TEAM_NAME_MAX_LENGTH }),
      });
      return;
    }
    setEditing({ ...editing, saving: true, error: null });
    const result = await onRename(editing.teamId, parsed.data);
    if (result.ok) setEditing(null);
    else setEditing({ ...editing, saving: false, error: describeError(result.error.code) });
  };

  const cancelOnEscape = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') setEditing(null);
  };

  return (
    <Card heading={t('panel.teams.heading')} headingId="teams-heading">
      {/* `relative` keeps the visually hidden header inside this box, so it cannot widen the whole page. */}
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[34rem] border-separate border-spacing-y-1.5 text-left">
          <caption className="sr-only">{t('panel.teams.heading')}</caption>
          <thead>
            <tr className="text-base text-ink-soft">
              <th scope="col" className="px-2 font-semibold">
                {t('panel.teams.name')}
              </th>
              <th scope="col" className="px-2 font-semibold">
                {t('panel.teams.card')}
              </th>
              <th scope="col" className="px-2 text-right font-semibold">
                {t('panel.teams.score')}
              </th>
              <th scope="col" className="px-2 text-right font-semibold">
                {t('panel.teams.correct')}
              </th>
              <th scope="col" className="px-2">
                <span className="sr-only">{t('panel.teams.rename')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((team) => {
              const isEditing = editing?.teamId === team.id;
              return (
                <tr key={team.id} data-testid="team-row" className="bg-snow">
                  <td className="rounded-l-clay-sm px-2 py-2">
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink text-lg"
                        style={{
                          backgroundColor: team.color,
                          color: readableTextColor(team.color),
                        }}
                      >
                        {team.emoji}
                      </span>
                      {isEditing && editing ? (
                        <form onSubmit={save} className="flex min-w-0 flex-1 flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              aria-label={t('panel.teams.renameLabel', { no: team.teamNo })}
                              aria-invalid={editing.error !== null || undefined}
                              autoFocus
                              value={editing.value}
                              disabled={editing.saving}
                              onChange={(event) =>
                                setEditing({ ...editing, value: event.target.value, error: null })
                              }
                              onKeyDown={cancelOnEscape}
                              className="clay-inset min-h-11 w-44 border-edge bg-white px-3 text-lg"
                            />
                            <Button type="submit" size="md" icon="check" loading={editing.saving}>
                              {t('common.save')}
                            </Button>
                            <Button
                              variant="secondary"
                              icon="x"
                              disabled={editing.saving}
                              onClick={() => setEditing(null)}
                            >
                              {t('common.cancel')}
                            </Button>
                          </div>
                          <p
                            className={
                              editing.error
                                ? 'text-base font-semibold text-cherry-800'
                                : 'text-base text-ink-soft'
                            }
                            role={editing.error ? 'alert' : undefined}
                          >
                            {editing.error ??
                              t('panel.teams.renameHelp', { max: TEAM_NAME_MAX_LENGTH })}
                          </p>
                        </form>
                      ) : (
                        <span className="min-w-0 truncate font-display text-lg font-semibold">
                          {team.name}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-2 font-mono text-base text-ink-soft">{team.cardCode}</td>
                  <td className="px-2 py-2 text-right font-display text-xl font-bold tabular-nums">
                    {team.score}
                  </td>
                  <td className="px-2 py-2 text-right text-lg tabular-nums">{team.correctCount}</td>
                  <td className="rounded-r-clay-sm px-2 py-2 text-right">
                    {isEditing ? null : (
                      <Button
                        variant="secondary"
                        icon="pencil"
                        disabled={!canEdit}
                        aria-label={`${t('panel.teams.rename')}: ${team.name}`}
                        onClick={() =>
                          setEditing({
                            teamId: team.id,
                            value: team.name,
                            error: null,
                            saving: false,
                          })
                        }
                      >
                        {t('panel.teams.rename')}
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
