import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { Tag } from '@carbon/react';
import { Close, Flash, Search } from '@carbon/icons-react';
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

const VERIFY_KIND: Record<QueryType, 'geosite' | 'geoip' | 'asn'> = {
  domain: 'geosite',
  ip: 'geoip',
  asn: 'asn',
};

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
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId().replace(/:/g, '');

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

  useEffect(() => {
    setActiveIndex(0);
  }, [suggestions]);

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

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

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

  const selectSuggestion = (item: Suggestion) => {
    choose(item);
    setValue('');
    setOpen(false);
    inputRef.current?.blur();
  };

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      event.currentTarget.blur();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (suggestions.length) setActiveIndex((index) => (index + 1) % suggestions.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (suggestions.length) setActiveIndex((index) => (index - 1 + suggestions.length) % suggestions.length);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const item = suggestions[activeIndex] ?? suggestions[0];
      if (item) selectSuggestion(item);
      return;
    }
    if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  const renderSuggestion = (item: Suggestion) => {
    if (item.type === 'verify') {
      return (
        <div className="search-option-row">
          <KindIcon kind={VERIFY_KIND[item.queryType]} size="sm" />
          <div className="search-option-main">
            <div className="search-option-title">
              <span>验证</span>
              <code className="inline-code">{item.query}</code>
              <span>是否被收录</span>
            </div>
            <span className="cds--helper-text app-muted search-option-sub">
              {VERIFY_COPY[item.queryType]}
            </span>
          </div>
          <div className="search-option-meta">
            <Tag type="blue" size="sm" renderIcon={Flash}>验证</Tag>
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
              <span className="mono search-option-name">{c.name}</span>
              {c.variant === 'lite' && (
                <Tag type="magenta" size="sm">LITE</Tag>
              )}
              <AttrChips attrs={c.attrs} size="sm" />
              <span className="search-option-friendly">{friendly}</span>
            </div>
            <span className="cds--helper-text app-muted search-option-sub">
              {collectionDescription(c)}
            </span>
          </div>
          <div className="search-option-meta">
            <span className="cds--label-01 search-option-count">{formatNumber(c.count)} 条</span>
            <span className="cds--helper-text app-muted">{KIND_META[c.kind].label}</span>
          </div>
        </div>
      );
    }
    if (item.type === 'asn') {
      return (
        <div className="search-option-row">
          <KindIcon kind="asn" size="sm" />
          <div className="search-option-main">
            <div className="search-option-title">
              <span className="mono search-option-name">{item.text}</span>
              <span className="search-option-friendly">ASN 集合</span>
            </div>
            <span className="cds--helper-text app-muted search-option-sub">
              在集合浏览中查找该自治系统的网段集合
            </span>
          </div>
          <div className="search-option-meta">
            <Tag type="purple" size="sm">浏览</Tag>
          </div>
        </div>
      );
    }
    return (
      <div className="search-option-row">
        <span className="kind-icon kind-icon--neutral kind-icon--sm" aria-hidden="true">
          <Search size={16} />
        </span>
        <div className="search-option-main">
          <div className="search-option-title">
            <span>在集合浏览中搜索</span>
            <code className="inline-code">{item.query}</code>
          </div>
          <span className="cds--helper-text app-muted search-option-sub">
            按名称、分类与属性筛选 GeoSite / GeoIP / ASN 集合
          </span>
        </div>
        <div className="search-option-meta">
          <Tag type="gray" size="sm">浏览</Tag>
        </div>
      </div>
    );
  };

  const activeId = open && suggestions[activeIndex] ? `${listboxId}-option-${activeIndex}` : undefined;

  return (
    <div ref={rootRef} className={`smart-search ${variant === 'hero' ? 'smart-search--hero' : 'smart-search--compact'}`}>
      <div className={`smart-search-box ${open ? 'smart-search-box--open' : ''}`}>
        <Search size={variant === 'hero' ? 20 : 16} className="smart-search-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          id={SEARCH_INPUT_ID}
          className="smart-search-input"
          type="text"
          role="combobox"
          aria-label="搜索集合或验证是否收录"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={activeId}
          autoComplete="off"
          spellCheck={false}
          placeholder="搜索集合，或输入域名 / IP / ASN 验证"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onInputKeyDown}
        />
        {value ? (
          <button
            type="button"
            className="smart-search-clear"
            aria-label="清空搜索"
            onClick={() => {
              setValue('');
              setOpen(true);
              inputRef.current?.focus();
            }}
          >
            <Close size={16} />
          </button>
        ) : (
          <span className="search-kbd" aria-hidden="true">/</span>
        )}
      </div>

      {open && (
        <div className="smart-search-menu" id={listboxId} role="listbox" aria-label="搜索建议">
          {suggestions.length ? (
            suggestions.map((item, index) => (
              <div
                key={item.key}
                id={`${listboxId}-option-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                className={`search-option ${index === activeIndex ? 'search-option--active' : ''}`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectSuggestion(item)}
              >
                {renderSuggestion(item)}
              </div>
            ))
          ) : (
            <div className="search-empty">
              <Search size={24} className="app-icon-muted" aria-hidden="true" />
              <strong className="cds--heading-01">没有找到匹配的集合</strong>
              <span className="cds--helper-text app-muted">
                试试更短的关键词，或直接输入域名 / IP 验证是否被规则收录。
              </span>
            </div>
          )}
        </div>
      )}

      <div className="smart-search-hint">
        <span className="cds--helper-text app-muted">支持域名 · IP / CIDR · AS 号 · 集合名称</span>
        <span className="inline-row smart-search-hint-right">
          <span className="cds--helper-text app-muted">
            按 <span className="search-kbd">/</span> 聚焦
          </span>
          {catalog && (
            <span className="cds--helper-text app-muted">
              {formatNumber(catalog.meta.counts.collections)} 个集合已索引
            </span>
          )}
        </span>
      </div>

    </div>
  );
}
