import { describe, expect, it } from 'vitest';
import { DomainIndex, IpIndexV4, IpIndexV6 } from './matcher';
import { parseIpDetails } from './query';

describe('DomainIndex', () => {
  const index = new DomainIndex({
    'geosite/google': ['+.google.com', 'google.com', 'youtube.com'].join('\n'),
    'geosite/google-cn': ['+.google.cn', 'google.com'].join('\n'),
    'geosite/ads': ['+.doubleclick.net', 'ad.example.org'].join('\n'),
    'geosite-lite/google': ['+.google.com'].join('\n'),
    'geosite/empty': '',
  });

  it('matches plain lines exactly only', () => {
    const hits = index.match('youtube.com');
    expect(hits).toEqual([{ id: 'geosite/google', rule: 'youtube.com', matchType: 'exact' }]);
    expect(index.match('www.youtube.com')).toEqual([]);
    expect(index.match('ad.example.org')).toHaveLength(1);
    expect(index.match('x.ad.example.org')).toEqual([]);
  });

  it('matches +. lines for the domain itself and every subdomain', () => {
    const apex = index.match('google.com');
    // When a collection has both an exact line and a +. line for the same domain, only the
    // more specific exact rule is reported for that collection.
    expect(apex).toEqual([
      { id: 'geosite/google', rule: 'google.com', matchType: 'exact' },
      { id: 'geosite/google-cn', rule: 'google.com', matchType: 'exact' },
      { id: 'geosite-lite/google', rule: '+.google.com', matchType: 'suffix' },
    ]);

    const deep = index.match('a.b.google.com');
    expect(deep.map((hit) => hit.id).sort()).toEqual(['geosite-lite/google', 'geosite/google']);
    expect(deep.every((hit) => hit.rule === '+.google.com' && hit.matchType === 'suffix')).toBe(true);
  });

  it('does not match suffix lookalikes', () => {
    expect(index.match('notgoogle.com')).toEqual([]);
    expect(index.match('google.com.evil.test')).toEqual([]);
    expect(index.match('doubleclick.net.evil.test')).toEqual([]);
  });

  it('chooses the most specific suffix rule per collection', () => {
    const specific = new DomainIndex({
      'geosite/multi': ['+.example.com', '+.api.example.com', 'api.example.com'].join('\n'),
    });
    const suffixHits = specific.match('v2.api.example.com');
    expect(suffixHits).toEqual([{ id: 'geosite/multi', rule: '+.api.example.com', matchType: 'suffix' }]);

    const exactAndSuffix = specific.match('api.example.com');
    expect(exactAndSuffix).toEqual([{ id: 'geosite/multi', rule: 'api.example.com', matchType: 'exact' }]);

    // A sibling suffix rule covers the parent domain but not the more specific branch.
    expect(specific.match('example.com')).toEqual([{ id: 'geosite/multi', rule: '+.example.com', matchType: 'suffix' }]);
  });

  it('handles upper-case input and reports list count', () => {
    expect(index.size).toBe(5);
    expect(index.match('WWW.GOOGLE.COM').map((hit) => hit.id)).toContain('geosite/google');
  });
});

describe('DomainIndex fuzzy search', () => {
  const index = new DomainIndex({
    'geosite/google': ['+.google.com', 'google.co.jp', '+.googleapis.com', 'youtube.com'].join('\n'),
    'geosite/google-cn': ['+.google.cn'].join('\n'),
    'geosite/ads': ['+.doubleclick.net'].join('\n'),
    'geosite-lite/google': ['+.google.com'].join('\n'),
    'geosite/empty': '',
  });

  it('finds every list whose rules contain the keyword', () => {
    const hits = index.search('google');
    expect(hits[0]).toMatchObject({ id: 'geosite/google', count: 3 });
    expect(hits.slice(1).map((hit) => hit.id).sort()).toEqual(['geosite-lite/google', 'geosite/google-cn']);
    expect(hits.every((hit) => hit.rules.length > 0)).toBe(true);
  });

  it('matches the normalized rule regardless of rule syntax and case', () => {
    expect(index.search('GoogleAPIs')).toEqual([{ id: 'geosite/google', count: 1, rules: ['+.googleapis.com'] }]);
  });

  it('reports representative rules best-first and caps samples per list', () => {
    const sample = new DomainIndex({
      'geosite/sample': ['+.googleadservices.com', 'google.com', '+.google.com', 'www.google.com', '+.a.google.com'].join('\n'),
    });
    const [hit] = sample.search('google', { perList: 2 });
    expect(hit.count).toBe(5);
    expect(hit.rules).toEqual(['google.com', '+.google.com']);
  });

  it('returns nothing for empty or unmatched keywords', () => {
    expect(index.search('')).toEqual([]);
    expect(index.search('   ')).toEqual([]);
    expect(index.search('nomatch')).toEqual([]);
  });
});

describe('IpIndexV4', () => {
  const index = new IpIndexV4({
    'geoip/a': ['1.1.1.0/24', '10.0.0.0/8'].join('\n'),
    'geoip/b': ['8.8.8.8/32', '1.0.0.0/8'].join('\n'),
    'geoip/nested': ['192.168.0.0/16', '192.168.1.0/24', '172.16.0.0/12'].join('\n'),
    'geoip/adjacent': ['2.2.2.0/25', '2.2.2.128/25'].join('\n'),
  });

  const query = (value: string) => {
    const details = parseIpDetails(value)!;
    return index.match(Number(details.start), details.prefix).map((hit) => `${hit.id} ${hit.rule}`).sort();
  };

  it('matches single addresses against covering CIDRs', () => {
    expect(query('1.1.1.1')).toEqual(['geoip/a 1.1.1.0/24', 'geoip/b 1.0.0.0/8']);
    expect(query('8.8.8.8')).toEqual(['geoip/b 8.8.8.8/32']);
    expect(query('9.9.9.9')).toEqual([]);
  });

  it('requires full containment for CIDR queries', () => {
    expect(query('1.1.1.0/24')).toEqual(['geoip/a 1.1.1.0/24', 'geoip/b 1.0.0.0/8']);
    expect(query('1.1.1.128/25')).toEqual(['geoip/a 1.1.1.0/24', 'geoip/b 1.0.0.0/8']);
    // 1.0.0.0/8 is broader than a /23, 1.1.1.0/24 is narrower than /23 → only b covers.
    expect(query('1.1.0.0/23')).toEqual(['geoip/b 1.0.0.0/8']);
    expect(query('1.2.0.0/24')).toEqual(['geoip/b 1.0.0.0/8']);
    expect(query('8.8.8.0/24')).toEqual([]);
  });

  it('canonicalises nested ranges and keeps adjacent ranges searchable', () => {
    expect(query('192.168.1.20')).toEqual(['geoip/nested 192.168.0.0/16']);
    expect(query('192.168.1.0/24')).toEqual(['geoip/nested 192.168.0.0/16']);
    expect(query('172.20.1.1')).toEqual(['geoip/nested 172.16.0.0/12']);
    expect(query('2.2.2.10')).toEqual(['geoip/adjacent 2.2.2.0/25']);
    expect(query('2.2.2.200')).toEqual(['geoip/adjacent 2.2.2.128/25']);
    expect(query('2.2.2.0/24')).toEqual([]);
    expect(index.size).toBe(4);
  });
});

describe('IpIndexV6', () => {
  const index = new IpIndexV6({
    'geoip/cloudflare': ['2400:cb00::/32', '2606:4700::/32'].join('\n'),
    'geoip/google': ['2001:4860::/32', '2001:4860:4860::8888/128'].join('\n'),
    'geoip/any': ['::/0'].join('\n'),
  });

  const query = (value: string) => {
    const details = parseIpDetails(value)!;
    return index.match(BigInt(details.start), details.prefix).map((hit) => `${hit.id} ${hit.rule}`).sort();
  };

  it('matches addresses and prefixes', () => {
    expect(query('2400:cb00:2048:1::1')).toEqual(['geoip/any ::/0', 'geoip/cloudflare 2400:cb00::/32']);
    expect(query('2001:4860:4860::8888')).toEqual(['geoip/any ::/0', 'geoip/google 2001:4860::/32']);
    expect(query('2001:4860:4860::8844')).toEqual(['geoip/any ::/0', 'geoip/google 2001:4860::/32']);
    expect(query('2606:4700::1111')).toEqual(['geoip/any ::/0', 'geoip/cloudflare 2606:4700::/32']);
    expect(query('2001:db8::1')).toEqual(['geoip/any ::/0']);
  });

  it('checks CIDR containment', () => {
    expect(query('2400:cb00:2048::/48')).toEqual(['geoip/any ::/0', 'geoip/cloudflare 2400:cb00::/32']);
    expect(query('2400:cb00::/32')).toEqual(['geoip/any ::/0', 'geoip/cloudflare 2400:cb00::/32']);
    // broader than the rule → no containment from cloudflare
    expect(query('2400::/24')).toEqual(['geoip/any ::/0']);
    expect(query('2001:4860:4860::8888/128')).toEqual(['geoip/any ::/0', 'geoip/google 2001:4860::/32']);
  });
});
