import type { MouseEvent, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link } from '@carbon/react';

/** SPA link rendered with Carbon's link styling. */
export function AppLink({
  to,
  children,
  strong,
  size,
}: {
  to: string;
  children: ReactNode;
  strong?: boolean;
  size?: 'small' | 'normal' | 'inherit';
}) {
  const navigate = useNavigate();
  return (
    <Link
      href={to}
      className={strong ? 'app-link-strong' : undefined}
      size={size === 'small' ? 'sm' : size === 'normal' ? 'md' : undefined}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </Link>
  );
}
