import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AutoComplete, Avatar, Space, Tag, Typography } from '@douyinfe/semi-ui';
import {
  IconBolt,
  IconConnectionPoint1,
  IconGlobe,
  IconMapPin,
  IconSearch,
} from '@douyinfe/semi-icons';
import { useApp } from '../context/AppContext';
import { quickDetect, type QueryType } from '../lib/query';
import { collectionDescription, collectionTitle, KIND_META } from '../lib/labels';
import { formatNumber } from '../lib/format';
import type { Collection } from '../lib/types';
import { KindIcon } from './KindIcon';
import { AttrChips } from './AttrChips';

type Suggestion =
  | { key: string; type: 'verify'; query: string; queryType: QueryType }
  | { key: string; type: 'collection'; collection: Collection }
  | { key: string; type: 'asn'; text: string; num: number }
  | { key: string; type: 'all'; query: string };

type SuggestionOption = {
  value: string;
  label: string;
  key: string;
  suggestion: Suggestion;
};

interface SearchEntry {
  collection: Collection;
  name: string;
  base: string;
  title: string;
}

const VERIFY_COPY: Record<QueryType, string> = {
  domain: '搜索全部 GeoSite 集合，查看命中的精确 / 子域规则',
  ip: '搜索全部 GeoIP 与 ASN 集合，查看命中的 CIDR 网段',
  asn: '检查 ASN 集合是否存在，并查看条目统计与接入配置',
};

const VERIFY_COLOR: Record<QueryType, 'blue' | 'teal' | 'violet'> = {
  domain: 'blue',
  ip: 'teal',
  asn: 'violet',
};

const VERIFY_ICON = {
  domain: IconGlobe,
  ip: IconMapPin,
  asn: IconConnectionPoint1,
} as const;

const SEARCH_INPUT_ID = 'smart-search-input';

function scoreEntry(entry: SearchEntry, q: string): number | null {
  if (entry.name === q) return 0;
  if (entry.name.startsWith(q)) return 1;
  if (entry.base === q) return 2;
  if (entry.base.startsWith(q)) return 3;
  if (entry.name.includes(q)) return 4;
  if (entry.title.toLowerCase().includes(q)) return 5;
  if (entry.base.includes(q)) return 6;
  return null;
}

export function SmartSearch({ variant = 'hero' }: { variant?: 'hero' | 'compact' }) {
  const { catalog, openCollection } = useApp();
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  const entries = useMemo<SearchEntry[]>(() => {
    if (!catalog) return [];
    return catalog.collections.map((collection) => ({
      collection,
      name: collection.name.toLowerCase(),
      base: collection.base.toLowerCase(),
      title: collectionTitle(collection).toLowerCase(),
    }));
  }, [catalog]);

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!catalog) return [];
    const q = value.trim();
    const ql = q.toLowerCase();
    if (!q) {
      const defaults: Suggestion[] = [
        { key: 'verify:google.com', type: 'verify', query: 'google.com', queryType: 'domain' },
        { key: 'verify:8.8.8.8', type: 'verify', query: '8.8.8.8', queryType: 'ip' },
        { key: 'verify:AS13335', type: 'verify', query: 'AS13335', queryType: 'asn' },
      ];
      const popular = ['geosite/google', 'geosite/category-ai-!cn', 'geoip/telegram', 'geosite/category-ads-all', 'geosite/openai'];
      for (const id of popular) {
        const c = catalog.collections.find((item) => item.id === id);
        if (c) defaults.push({ key: `col:${id}`, type: 'collection', collection: c });
      }
      return defaults;
    }

    const out: Suggestion[] = [];
    const type = quickDetect(q);
    if (type) {
      out.push({ key: `verify:${q}`, type: 'verify', query: q, queryType: type });
    } else if (/^\d{3,10}$/.test(q)) {
      out.push({ key: `asn:${q}`, type: 'asn', text: `AS${q}`, num: Number(q) });
    }

    const matched = entries
      .map((entry) => ({ entry, score: scoreEntry(entry, ql) }))
      .filter((item): item is { entry: SearchEntry; score: number } => item.score !== null)
      .sort(
        (a, b) =>
          a.score - b.score ||
          (a.entry.collection.variant === b.entry.collection.variant ? 0 : a.entry.collection.variant === 'full' ? -1 : 1) ||
          a.entry.collection.kind.localeCompare(b.entry.collection.kind) ||
          a.entry.name.localeCompare(b.entry.name),
      );
    const limit = type ? 6 : 8;
    for (const { entry } of matched.slice(0, limit)) {
      out.push({ key: `col:${entry.collection.id}`, type: 'collection', collection: entry.collection });
    }
    if (type === 'asn') {
      const num = /(\d+)/.exec(q)?.[1];
      if (num) out.push({ key: `asn:${num}`, type: 'asn', text: `AS${Number(num)}`, num: Number(num) });
    }
    if (!type) {
      out.push({ key: `all:${q}`, type: 'all', query: q });
    }
    return out;
  }, [catalog, entries, value]);

  const options = useMemo<SuggestionOption[]>(
    () =>
      suggestions.map((item) => ({
        value: item.key,
        label: item.key,
        key: item.key,
        suggestion: item,
      })),
    [suggestions],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      ) {
        return;
      }
      const input = rootRef.current?.querySelector('input');
      if (input) {
        event.preventDefault();
        input.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const choose = useCallback(
    (item: Suggestion) => {
      if (item.type === 'verify') {
        navigate(`/check?q=${encodeURIComponent(item.query)}&type=auto`);
        return;
      }
      if (item.type === 'collection') {
        openCollection(item.collection.id);
        return;
      }
      if (item.type === 'asn') {
        navigate(`/collections?tab=asn&q=${item.num}`);
        return;
      }
      navigate(`/collections?q=${encodeURIComponent(item.query)}`);
    },
    [navigate, openCollection],
  );

  const renderSuggestion = (item: Suggestion) => {
    if (item.type === 'verify') {
      const Icon = VERIFY_ICON[item.queryType];
      return (
        <div className="search-option-row">
          <Avatar shape="square" color={VERIFY_COLOR[item.queryType]} size="small" aria-hidden="true">
            <Icon />
          </Avatar>
          <div className="search-option-main">
            <div className="search-option-title">
              <Typography.Text>验证</Typography.Text>
              <Typography.Text code>{item.query}</Typography.Text>
              <Typography.Text>是否被收录</Typography.Text>
            </div>
            <Typography.Text type="tertiary" size="small" className="search-option-sub">
              {VERIFY_COPY[item.queryType]}
            </Typography.Text>
          </div>
          <div className="search-option-meta">
            <Tag color="blue" type="light" size="small" prefixIcon={<IconBolt size="small" />}>
              验证
            </Tag>
          </div>
        </div>
      );
    }
    if (item.type === 'collection') {
      const c = item.collection;
      const friendly = collectionTitle(c);
      return (
        <div className="search-option-row">
          <KindIcon kind={c.kind} size="sm" />
          <div className="search-option-main">
            <div className="search-option-title">
              <Typography.Text strong className="mono">
                {c.name}
              </Typography.Text>
              {c.variant === 'lite' && (
                <Tag color="orange" type="light" size="small">
                  LITE
                </Tag>
              )}
              <AttrChips attrs={c.attrs} size="sm" />
              <Typography.Text type="secondary">{friendly}</Typography.Text>
            </div>
            <Typography.Text type="tertiary" size="small" className="search-option-sub">
              {collectionDescription(c)}
            </Typography.Text>
          </div>
          <div className="search-option-meta">
            <Typography.Text strong size="small">
              {formatNumber(c.count)} 条
            </Typography.Text>
            <Typography.Text type="tertiary" size="small">
              {KIND_META[c.kind].label}
            </Typography.Text>
          </div>
        </div>
      );
    }
    if (item.type === 'asn') {
      return (
        <div className="search-option-row">
          <Avatar shape="square" color="violet" size="small" aria-hidden="true">
            <IconConnectionPoint1 />
          </Avatar>
          <div className="search-option-main">
            <div className="search-option-title">
              <Typography.Text strong className="mono">
                {item.text}
              </Typography.Text>
              <Typography.Text type="secondary">ASN 集合</Typography.Text>
            </div>
            <Typography.Text type="tertiary" size="small" className="search-option-sub">
              在集合浏览中查找该自治系统的网段集合
            </Typography.Text>
          </div>
          <div className="search-option-meta">
            <Tag color="violet" type="light" size="small">
              浏览
            </Tag>
          </div>
        </div>
      );
    }
    return (
      <div className="search-option-row">
        <Avatar shape="square" color="grey" size="small" aria-hidden="true">
          <IconSearch />
        </Avatar>
        <div className="search-option-main">
          <div className="search-option-title">
            <Typography.Text>在集合浏览中搜索</Typography.Text>
            <Typography.Text code>{item.query}</Typography.Text>
          </div>
          <Typography.Text type="tertiary" size="small" className="search-option-sub">
            按名称、分类与属性筛选 GeoSite / GeoIP / ASN 集合
          </Typography.Text>
        </div>
        <div className="search-option-meta">
          <Tag color="grey" type="light" size="small">
            浏览
          </Tag>
        </div>
      </div>
    );
  };

  return (
    <div ref={rootRef}>
      <AutoComplete<SuggestionOption>
        id={SEARCH_INPUT_ID}
        className="smart-search"
        data={options}
        value={value}
        onChange={(next) => setValue(String(next))}
        onSelectWithObject
        onSelect={(option) => {
          if (option.suggestion) choose(option.suggestion);
          setValue('');
        }}
        onClear={() => setValue('')}
        renderSelectedItem={() => ''}
        renderItem={(option) => (option.suggestion ? renderSuggestion(option.suggestion) : option.label)}
        emptyContent={
          <div className="search-empty">
            <Space vertical align="center" spacing={4}>
              <IconSearch size="large" style={{ color: 'var(--semi-color-text-3)' }} />
              <Typography.Text strong>没有找到匹配的集合</Typography.Text>
              <Typography.Text type="tertiary" size="small">
                试试更短的关键词，或直接输入域名 / IP 验证是否被规则收录。
              </Typography.Text>
            </Space>
          </div>
        }
        size={variant === 'hero' ? 'large' : 'default'}
        prefix={<IconSearch />}
        suffix={value ? undefined : <span className="search-kbd">/</span>}
        showClear
        defaultActiveFirstOption
        dropdownMatchSelectWidth
        dropdownStyle={{ maxWidth: 'calc(100vw - 32px)' }}
        maxHeight={420}
        placeholder="搜索集合，或输入域名 / IP / ASN 验证"
        aria-label="搜索集合或验证是否收录"
        onKeyDown={(event) => {
          if (event.key === 'Escape') (event.target as HTMLInputElement).blur();
        }}
      />

      <div className="smart-search-hint">
        <Typography.Text type="tertiary" size="small">
          支持域名 · IP / CIDR · AS 号 · 集合名称
        </Typography.Text>
        <Space align="center" spacing={8} wrap>
          <Typography.Text type="tertiary" size="small">
            按 <span className="search-kbd">/</span> 聚焦
          </Typography.Text>
          {catalog && (
            <Typography.Text type="tertiary" size="small">
              {formatNumber(catalog.meta.counts.collections)} 个集合已索引
            </Typography.Text>
          )}
        </Space>
      </div>
    </div>
  );
}
