import { useEffect, useRef, useState } from 'react';
import { Button } from '@carbon/react';
import { Checkmark, Copy } from '@carbon/icons-react';
import { copyText } from '../lib/clipboard';

export function CopyButton({
  text,
  label = '复制',
  copiedLabel = '已复制',
  className = '',
  message,
  iconOnly = false,
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  message?: string;
  iconOnly?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  const onCopy = async () => {
    const ok = await copyText(text);
    if (!ok) {
      setAnnouncement('复制失败，请手动选择文本复制');
      return;
    }
    setCopied(true);
    setAnnouncement(message ?? `${label}成功`);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  const Icon = copied ? Checkmark : Copy;
  const title = copied ? copiedLabel : label;

  return (
    <>
      <Button
        className={className}
        kind="ghost"
        size="sm"
        renderIcon={Icon}
        iconDescription={title}
        hasIconOnly={iconOnly}
        aria-label={title}
        title={title}
        onClick={(event) => {
          event.stopPropagation();
          void onCopy();
        }}
      >
        {iconOnly ? undefined : title}
      </Button>
      <span className="cds--visually-hidden" role="status" aria-live="polite">
        {announcement}
      </span>
    </>
  );
}
