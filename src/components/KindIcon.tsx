import { Avatar } from '@douyinfe/semi-ui';
import { IconConnectionPoint1, IconGlobe, IconMapPin } from '@douyinfe/semi-icons';
import type { CollectionKind } from '../lib/types';

const ICONS = {
  geosite: IconGlobe,
  geoip: IconMapPin,
  asn: IconConnectionPoint1,
} as const;

export const KIND_COLOR = {
  geosite: 'blue',
  geoip: 'teal',
  asn: 'violet',
} as const;

const SIZES = {
  xs: 'extra-small',
  sm: 'small',
  md: 'default',
  lg: 'medium',
} as const;

export function KindIcon({
  kind,
  size = 'md',
}: {
  kind: CollectionKind;
  size?: keyof typeof SIZES;
}) {
  const Icon = ICONS[kind];
  return (
    <Avatar shape="square" color={KIND_COLOR[kind]} size={SIZES[size]} aria-hidden="true">
      <Icon />
    </Avatar>
  );
}
