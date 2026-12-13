import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/i18n.tsx';

/** Consistent page header with breadcrumb for inner pages. */
export function PageHeader({ title, lead, children }: { title: string; lead?: string; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="page-header">
      <div className="container">
        <nav aria-label="Breadcrumb" className="crumbs">
          <Link to="/">{t('crumb.home')}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{title}</span>
        </nav>
        <h1>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
        {children}
      </div>
    </div>
  );
}
