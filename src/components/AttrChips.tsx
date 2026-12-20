import { Space, Tag, Tooltip } from '@douyinfe/semi-ui';
import { attrMeta } from '../lib/labels';

type ChipColor = 'blue' | 'violet' | 'orange' | 'cyan' | 'grey';

export function AttrChips({ attrs, size = 'md' }: { attrs: string[]; size?: 'sm' | 'md' }) {
  if (!attrs.length) return null;
  return (
    <Space spacing={4} wrap>
      {attrs.map((key) => {
        const meta = attrMeta(key);
        const color = (meta.tone === 'gray' ? 'grey' : meta.tone) as ChipColor;
        return (
          <Tooltip key={key} content={meta.description} position="top">
            <span style={{ display: 'inline-flex' }}>
              <Tag
                color={color}
                type="light"
                size={size === 'sm' ? 'small' : 'default'}
                prefixIcon={<span style={{ opacity: 0.7 }}>@</span>}
              >
                {meta.short}
              </Tag>
            </span>
          </Tooltip>
        );
      })}
    </Space>
  );
}
