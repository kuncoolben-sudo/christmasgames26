import { Link } from 'react-router';
import { PageShell } from '../../components/PageShell';
import { Notice } from '../../components/Notice';
import { t } from '../../i18n';

export default function NotFoundPage() {
  return (
    <PageShell width="narrow">
      <Notice
        tone="info"
        title={t('notfound.title')}
        action={
          <Link
            to="/"
            className="inline-flex min-h-12 items-center rounded-clay-sm px-1 font-display text-lg font-semibold underline underline-offset-4"
          >
            {t('notfound.home')}
          </Link>
        }
      >
        {t('notfound.body')}
      </Notice>
    </PageShell>
  );
}
