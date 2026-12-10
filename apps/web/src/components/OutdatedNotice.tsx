import { t } from '../i18n';
import { Button } from './Button';
import { Notice } from './Notice';

/** Shown when the app and the server speak different protocol versions: only a reload helps. */
export function OutdatedNotice() {
  return (
    <div className="grid min-h-dvh place-items-center bg-snow p-4">
      <div className="w-full max-w-lg">
        <Notice
          tone="warn"
          title={t('error.PROTOCOL_MISMATCH')}
          action={
            <Button icon="refresh" onClick={() => window.location.reload()}>
              {t('common.reload')}
            </Button>
          }
        />
      </div>
    </div>
  );
}
