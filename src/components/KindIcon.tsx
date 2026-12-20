import { ConnectionSignal, Globe, Location } from '@carbon/icons-react';
import type { CollectionKind } from '../lib/types';

const ICONS = {
  geosite: Globe,
  geoip: Location,
  asn: ConnectionSignal,
} as const;

/** Maps to Carbon Tag `type` values (and the matching icon tile tone). */
export const KIND_COLOR = {
  geosite: 'blue',
  geoip: 'teal',
  asn: 'purple',
} as const;

const ICON_SIZE = {
  xs: 16,
  sm: 16,
  md: 20,
  lg: 24,
} as const;

export function KindIcon({
  kind,
  size = 'md',
}: {
  kind: CollectionKind;
  size?: keyof typeof ICON_SIZE;
}) {
  const Icon = ICONS[kind];
  return (
    <span className={`kind-icon kind-icon--${kind} kind-icon--${size}`} aria-hidden="true">
      <Icon size={ICON_SIZE[size]} />
    </span>
  );
}
