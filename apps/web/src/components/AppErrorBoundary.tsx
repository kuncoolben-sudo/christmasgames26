import { Component, type ErrorInfo, type ReactNode } from 'react';
import { t } from '../i18n';
import { Button } from './Button';
import { Notice } from './Notice';

interface State {
  failed: boolean;
}

/** Last line of defence: an unexpected render error shows a readable message and a reload button, never a blank page. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unexpected error', error.message, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="grid min-h-dvh place-items-center bg-snow p-4">
        <div className="w-full max-w-lg">
          <Notice
            tone="error"
            title={t('app.crash.title')}
            action={
              <Button icon="refresh" onClick={() => window.location.reload()}>
                {t('common.reload')}
              </Button>
            }
          >
            {t('error.INTERNAL')}
          </Notice>
        </div>
      </div>
    );
  }
}
