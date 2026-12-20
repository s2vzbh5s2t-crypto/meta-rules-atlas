import type { MouseEvent, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Typography } from '@douyinfe/semi-ui';

/** SPA link rendered with Semi's Typography link styling. */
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
    <Typography.Text
      link={{
        href: to,
        onClick: (event: MouseEvent<HTMLAnchorElement>) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          navigate(to);
        },
      }}
      strong={strong}
      size={size}
    >
      {children}
    </Typography.Text>
  );
}
