import type { ScannerView } from '@reindeer/shared';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flow, questionFlow, scannerView, snapshot } from '../../../test/fixtures';
import type { CameraPanelProps } from './CameraPanel';
import { ScannerScreen } from './ScannerScreen';
import type { SubmitAnswer } from './use-answer-submission';

// The camera has its own tests (CameraPanel.test.tsx); here only what the screen hands to it is looked at.
const captured: { props: CameraPanelProps | null } = { props: null };
vi.mock('./CameraPanel', () => ({
  CameraPanel: (props: CameraPanelProps) => {
    captured.props = props;
    return <div data-testid="camera-panel" />;
  },
}));

beforeEach(() => {
  captured.props = null;
});

function renderScreen(view: ScannerView, submitAnswer?: SubmitAnswer) {
  return render(
    <ScannerScreen
      state={snapshot<ScannerView>({ view, lastSyncAt: Date.now() })}
      onUnpair={vi.fn()}
      {...(submitAnswer ? { submitAnswer } : {})}
    />,
  );
}

describe('what the screen hands to the camera', () => {
  it('gives it the live view and the way to send answers', () => {
    const submit = vi.fn<SubmitAnswer>();
    const view = scannerView({ flow: questionFlow('open'), acceptingAnswers: true });
    renderScreen(view, submit);
    expect(captured.props?.answering?.view).toBe(view);
    expect(captured.props?.answering?.submit).toBe(submit);
    expect(captured.props?.teams).toBe(view.teams);
  });

  it('gives it no way to answer where there is no game (the screen was not given one)', () => {
    renderScreen(scannerView());
    expect(captured.props).not.toBeNull();
    expect(captured.props?.answering).toBeUndefined();
  });
});

describe('the team list while the camera is off', () => {
  it('counts the teams that have answered once a question is on the screen', () => {
    renderScreen(
      scannerView({
        flow: questionFlow('open'),
        acceptingAnswers: true,
        answeredTeamIds: ['team-1', 'team-4', 'team-9'],
      }),
    );
    expect(screen.getByTestId('answered-summary')).toHaveTextContent('3 of 10 teams have answered');
  });

  it('has no count between questions', () => {
    renderScreen(scannerView({ flow: flow() }));
    expect(screen.queryByTestId('answered-summary')).not.toBeInTheDocument();
  });

  it('ticks the teams that have answered, and marks the ones the teacher let answer again', () => {
    renderScreen(
      scannerView({
        flow: questionFlow('closed'),
        answeredTeamIds: ['team-2'],
        reopenedTeamIds: ['team-5'],
      }),
    );
    const answered = screen.getByTestId('team-2');
    expect(answered).toHaveAttribute('data-answered', 'true');
    expect(answered).toHaveAttribute('data-reopened', 'false');
    expect(answered.querySelector('svg')).not.toBeNull();
    expect(screen.getByLabelText('Team 2 Dasher: has answered.')).toBeInTheDocument();

    const reopened = screen.getByTestId('team-5');
    expect(reopened).toHaveAttribute('data-answered', 'false');
    expect(reopened).toHaveAttribute('data-reopened', 'true');
    expect(reopened.querySelector('svg')).not.toBeNull();
    expect(
      screen.getByLabelText('Team 5 Vixen: the teacher let them answer again.'),
    ).toBeInTheDocument();

    const plain = screen.getByTestId('team-1');
    expect(plain).toHaveAttribute('data-answered', 'false');
    expect(plain.querySelector('svg')).toBeNull();
    expect(plain).not.toHaveAttribute('aria-label');
  });

  it('is replaced by the readings inside the camera card while the camera is live', () => {
    renderScreen(scannerView({ flow: questionFlow('open'), acceptingAnswers: true }));
    expect(screen.getByRole('heading', { name: 'Teams' })).toBeInTheDocument();

    act(() => captured.props?.onLiveChange?.(true));
    expect(screen.queryByRole('heading', { name: 'Teams' })).not.toBeInTheDocument();

    act(() => captured.props?.onLiveChange?.(false));
    expect(screen.getByRole('heading', { name: 'Teams' })).toBeInTheDocument();
  });
});
