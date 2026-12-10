import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { snapshot } from '../../test/fixtures';
import { displayView } from '../../test/fixtures';
import { AppErrorBoundary } from './AppErrorBoundary';
import { Badge } from './Badge';
import { Button } from './Button';
import { CodeInput } from './CodeInput';
import { ConfirmDialog } from './ConfirmDialog';
import { ConnectionBadge } from './ConnectionBadge';
import { Notice } from './Notice';

describe('Button', () => {
  it('is a non-submitting button by default and reports clicks', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Go</Button>);
    const button = screen.getByRole('button', { name: 'Go' });
    expect(button).toHaveAttribute('type', 'button');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('blocks clicks and announces busy while loading', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Saving
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Saving' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('does not click when disabled', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Nope
      </Button>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Nope' }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('keeps every size at or above the 44 px touch target (min-h-12 or more)', () => {
    render(
      <>
        <Button size="md">md</Button>
        <Button size="lg">lg</Button>
        <Button size="xl">xl</Button>
      </>,
    );
    for (const name of ['md', 'lg', 'xl']) {
      expect(screen.getByRole('button', { name }).className).toMatch(/min-h-(12|14|16)\b/);
    }
  });
});

describe('Notice', () => {
  it('announces errors immediately and everything else politely', () => {
    render(
      <>
        <Notice tone="error">Broken</Notice>
        <Notice tone="info">FYI</Notice>
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Broken');
    expect(screen.getByRole('status')).toHaveTextContent('FYI');
  });

  it('shows a title and an action', () => {
    render(
      <Notice tone="warn" title="Careful" action={<button type="button">Retry</button>}>
        Body
      </Notice>,
    );
    expect(screen.getByText('Careful')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('Badge', () => {
  it('always carries its words (state is never colour alone)', () => {
    render(
      <Badge tone="ok" icon="check">
        Connected
      </Badge>,
    );
    expect(screen.getByText('Connected')).toBeVisible();
  });
});

describe('CodeInput', () => {
  function Harness({ onChange }: { onChange: (code: string) => void }) {
    const [value, setValue] = useState('');
    return (
      <CodeInput
        id="code"
        label="Pairing code"
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }

  it('normalises what is typed: upper case, alphabet only, at most six symbols', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByLabelText('Pairing code');
    await userEvent.type(input, 'ab-1o c2d3e4f5');
    expect(input).toHaveValue('ABC2D3');
    expect(onChange).toHaveBeenLastCalledWith('ABC2D3');
  });

  it('normalises a pasted code', async () => {
    render(<Harness onChange={() => undefined} />);
    const input = screen.getByLabelText('Pairing code');
    await userEvent.click(input);
    await userEvent.paste(' abc-234 ');
    expect(input).toHaveValue('ABC234');
  });

  it('marks an invalid field for assistive technology', () => {
    render(<CodeInput id="c" label="Pairing code" value="" onChange={() => undefined} invalid />);
    expect(screen.getByLabelText('Pairing code')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('ConnectionBadge', () => {
  it('says what is going on in words', () => {
    const { rerender } = render(
      <ConnectionBadge state={snapshot({ status: 'connecting', view: null })} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(/connecting/i);

    rerender(<ConnectionBadge state={snapshot({ status: 'reconnecting', view: displayView() })} />);
    expect(screen.getByRole('status')).toHaveTextContent(/reconnecting/i);

    rerender(<ConnectionBadge state={snapshot({ networkOnline: false, view: displayView() })} />);
    expect(screen.getByRole('status')).toHaveTextContent(/no internet/i);
  });

  it('adds the round-trip time only when asked and only while live', () => {
    const live = snapshot({ status: 'connected', view: displayView(), rttMs: 37 });
    const { rerender } = render(<ConnectionBadge state={live} showLatency />);
    expect(screen.getByRole('status')).toHaveTextContent('37 ms');

    rerender(<ConnectionBadge state={live} />);
    expect(screen.getByRole('status')).not.toHaveTextContent('37 ms');

    rerender(
      <ConnectionBadge state={{ ...live, status: 'reconnecting', rttMs: null }} showLatency />,
    );
    expect(screen.getByRole('status')).not.toHaveTextContent('ms');
  });
});

describe('ConfirmDialog', () => {
  function renderDialog(overrides: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="End the game?"
        body="This cannot be undone."
        confirmLabel="End game"
        onConfirm={onConfirm}
        onCancel={onCancel}
        {...overrides}
      />,
    );
    return { onConfirm, onCancel };
  }

  it('is a labelled modal dialog while open', () => {
    renderDialog();
    const dialog = screen.getByRole('dialog', { name: 'End the game?' });
    expect(dialog).toHaveAccessibleDescription('This cannot be undone.');
    expect(dialog).toHaveAttribute('open');
  });

  it('is not shown while closed', () => {
    renderDialog({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('confirms and cancels through its buttons', async () => {
    const { onConfirm, onCancel } = renderDialog();
    await userEvent.click(screen.getByRole('button', { name: 'End game' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('treats Escape (the dialog "cancel" event) as cancel, but not while busy', () => {
    const { onCancel } = renderDialog();
    fireEvent(
      document.querySelector('dialog') as HTMLDialogElement,
      new Event('cancel', { cancelable: true }),
    );
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('ignores Escape and disables Cancel while busy', () => {
    const { onCancel } = renderDialog({ busy: true });
    fireEvent(
      document.querySelector('dialog') as HTMLDialogElement,
      new Event('cancel', { cancelable: true }),
    );
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });
});

describe('AppErrorBoundary', () => {
  function Bomb(): never {
    throw new Error('boom');
  }

  it('shows a readable message and a reload button instead of a blank page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <AppErrorBoundary>
        <Bomb />
      </AppErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reload/i })).toBeInTheDocument();
  });

  it('renders its children when nothing is wrong', () => {
    render(
      <AppErrorBoundary>
        <p>All good</p>
      </AppErrorBoundary>,
    );
    expect(screen.getByText('All good')).toBeInTheDocument();
  });
});
