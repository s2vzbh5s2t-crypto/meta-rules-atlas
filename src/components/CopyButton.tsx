import { useEffect, useRef, useState } from 'react';
import { Button } from '@douyinfe/semi-ui';
import { IconCopy, IconTick } from '@douyinfe/semi-icons';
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
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  const onCopy = async () => {
    const ok = await copyText(text, message);
    if (!ok) return;
    setCopied(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Button
      className={className}
      theme="borderless"
      type={copied ? 'primary' : 'tertiary'}
      size="small"
      icon={copied ? <IconTick /> : <IconCopy />}
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        void onCopy();
      }}
    >
      {iconOnly ? undefined : copied ? copiedLabel : label}
    </Button>
  );
}
