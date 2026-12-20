import { Tag, Tooltip } from '@carbon/react';
import { attrMeta } from '../lib/labels';

type TagType = 'blue' | 'purple' | 'magenta' | 'cyan' | 'gray' | 'warm-gray';

const TONE_TO_TAG: Record<string, TagType> = {
  blue: 'blue',
  violet: 'purple',
  orange: 'magenta',
  cyan: 'cyan',
  gray: 'gray',
};

export function AttrChips({ attrs, size = 'md' }: { attrs: string[]; size?: 'sm' | 'md' }) {
  if (!attrs.length) return null;
  return (
    <span className="attr-chips">
      {attrs.map((key) => {
        const meta = attrMeta(key);
        const type = TONE_TO_TAG[meta.tone] ?? 'gray';
        return (
          <Tooltip key={key} label={meta.description} align="top">
            <span className="attr-chip-wrap" tabIndex={0}>
              <Tag type={type} size={size === 'sm' ? 'sm' : 'md'} className="attr-chip">
                <span className="attr-chip-at" aria-hidden="true">@</span>
                {meta.short}
              </Tag>
            </span>
          </Tooltip>
        );
      })}
    </span>
  );
}
