import { describe, expect, it } from 'vitest';
import {
  detectQuery,
  formatIPv4,
  formatIPv6,
  parseAsnQuery,
  parseDomainQuery,
  parseFuzzyQuery,
  parseIPv4,
  parseIPv4Fast,
  parseIpDetails,
  parseIpQuery,
  parseIPv6,
  quickDetect,
} from './query';

describe('IPv4 parsing', () => {
  it('parses valid addresses', () => {
    expect(parseIPv4('0.0.0.0')).toBe(0);
    expect(parseIPv4('8.8.8.8')).toBe(0x08080808);
    expect(parseIPv4('255.255.255.255')).toBe(0xffffffff);
    expect(formatIPv4(0x08080808)).toBe('8.8.8.8');
    expect(formatIPv4(0xffffffff)).toBe('255.255.255.255');
  });

  it('rejects malformed addresses', () => {
    for (const bad of ['256.1.1.1', '1.2.3', '1.2.3.4.5', '01.2.3.4', '1.2.3.a', '', ' 1.2.3.4']) {
      expect(parseIPv4(bad)).toBeNull();
    }
  });

  it('fast parser agrees with strict parser on trusted data', () => {
    for (const ip of ['0.0.0.0', '1.1.1.1', '8.8.8.8', '10.0.0.1', '172.16.0.1', '192.168.1.1', '255.255.255.255']) {
      expect(parseIPv4Fast(ip)).toBe(parseIPv4(ip));
    }
    for (const bad of ['256.1.1.1', '1.2.3', '1.2.3.4.5', 'a.b.c.d', '']) {
      expect(parseIPv4Fast(bad)).toBeNull();
    }
  });
});

describe('IPv6 parsing & formatting', () => {
  it('parses and compresses canonical forms', () => {
    expect(formatIPv6(parseIPv6('2001:4860:4860::8888')!)).toBe('2001:4860:4860::8888');
    expect(formatIPv6(parseIPv6('2001:4860:4860:0:0:0:0:8888')!)).toBe('2001:4860:4860::8888');
    expect(formatIPv6(parseIPv6('0:0:0:0:0:0:0:0')!)).toBe('::');
    expect(formatIPv6(parseIPv6('::1')!)).toBe('::1');
    expect(formatIPv6(parseIPv6('2001:db8:0:1:1:1:1:1')!)).toBe('2001:db8:0:1:1:1:1:1');
    expect(formatIPv6(parseIPv6('::ffff:192.0.2.128')!)).toBe('::ffff:c000:280');
  });

  it('parses IPv4-mapped and expanded forms consistently', () => {
    expect(parseIPv6('::ffff:1.2.3.4')).toBe(parseIPv6('::ffff:102:304'));
    expect(parseIPv6('1:2:3:4:5:6:7:8')).toBe(parseIPv6('0001:0002:0003:0004:0005:0006:0007:0008'));
  });

  it('rejects invalid IPv6 inputs', () => {
    for (const bad of ['', '1.2.3.4', '1::2::3', '12345::', 'gggg::1', '1:2:3:4:5:6:7', '1:2:3:4:5:6:7:8:9', '::1%eth0', '[::1]', ':1']) {
      expect(parseIPv6(bad), bad).toBeNull();
    }
  });
});

describe('IP / CIDR details', () => {
  it('normalizes IPv4 host and network', () => {
    const host = parseIpDetails('8.8.8.8')!;
    expect(host).toMatchObject({ version: 4, address: '8.8.8.8', prefix: 32, isCidr: false, start: '134744072', end: '134744072' });

    const net = parseIpDetails('1.1.1.7/24')!;
    expect(net).toMatchObject({ version: 4, address: '1.1.1.0', prefix: 24, isCidr: true, start: '16843008' });
    expect(net.end).toBe(String(16843008 + 255));

    const all = parseIpDetails('0.0.0.0/0')!;
    expect(all.end).toBe('4294967295');
  });

  it('normalizes IPv6 network and prefix 0', () => {
    const net = parseIpDetails('2001:4860:4860::8888/48')!;
    expect(net.version).toBe(6);
    expect(net.address).toBe('2001:4860:4860::');
    expect(net.prefix).toBe(48);
    expect(BigInt(net.end) - BigInt(net.start)).toBe((1n << 80n) - 1n);

    const all = parseIpDetails('::/0')!;
    expect(all.address).toBe('::');
    expect(all.start).toBe('0');
    expect(all.end).toBe(((1n << 128n) - 1n).toString());
  });

  it('rejects invalid prefixes and addresses', () => {
    for (const bad of ['1.2.3.4/33', '1.2.3.4/-1', '1.2.3.4/abc', '256.0.0.1', '::1/129', '1.2.3.4/24/8', '']) {
      expect(parseIpDetails(bad), bad).toBeNull();
    }
  });

  it('builds IpQuery with canonical value', () => {
    expect(parseIpQuery('1.1.1.7/24')).toMatchObject({ type: 'ip', version: 4, value: '1.1.1.0/24', isCidr: true });
    expect(parseIpQuery('2001:4860:4860::8888')).toMatchObject({ value: '2001:4860:4860::8888/128', isCidr: false });
  });
});

describe('domain parsing', () => {
  it('normalizes URLs, ports, trailing dots and rule prefixes', () => {
    expect(parseDomainQuery('Google.com')?.value).toBe('google.com');
    expect(parseDomainQuery('https://Mail.Google.com:443/inbox?x=1')?.value).toBe('mail.google.com');
    expect(parseDomainQuery('+.example.com')?.value).toBe('example.com');
    expect(parseDomainQuery('*.example.com')?.value).toBe('example.com');
    expect(parseDomainQuery('example.com.')?.value).toBe('example.com');
    expect(parseDomainQuery('sub.example.com:8080')?.value).toBe('sub.example.com');
  });

  it('converts IDN to punycode', () => {
    expect(parseDomainQuery('例子.中国')?.value).toBe('xn--fsqu00a.xn--fiqs8s');
  });

  it('rejects invalid hostnames and raw IPs', () => {
    for (const bad of ['', 'not a domain', '1.2.3.4', '-bad.com', 'bad-.com', 'a..b', 'http://', 'exa mple.com']) {
      expect(parseDomainQuery(bad), bad).toBeNull();
    }
  });
});

describe('ASN parsing & auto detection', () => {
  it('parses AS numbers', () => {
    expect(parseAsnQuery('AS13335')).toMatchObject({ asn: 13335, value: 'AS13335' });
    expect(parseAsnQuery('as 13335')?.asn).toBe(13335);
    expect(parseAsnQuery('13335')).toBeNull();
    expect(parseAsnQuery('13335', true)?.asn).toBe(13335);
    expect(parseAsnQuery('AS0')).toBeNull();
    expect(parseAsnQuery('AS99999999999')).toBeNull();
  });

  it('auto-detects query types', () => {
    expect(detectQuery('google.com').query).toMatchObject({ type: 'domain', value: 'google.com' });
    expect(detectQuery('https://example.com/a').query).toMatchObject({ type: 'domain', value: 'example.com' });
    expect(detectQuery('8.8.8.8').query).toMatchObject({ type: 'ip', version: 4 });
    expect(detectQuery('2001:4860:4860::8888').query).toMatchObject({ type: 'ip', version: 6 });
    expect(detectQuery('1.1.1.0/24').query).toMatchObject({ type: 'ip', isCidr: true, value: '1.1.1.0/24' });
    expect(detectQuery('AS13335').query).toMatchObject({ type: 'asn', value: 'AS13335' });
    expect(detectQuery('as13335').query).toMatchObject({ type: 'asn', value: 'AS13335' });
  });

  it('reports precise errors', () => {
    expect(detectQuery('').error).toBeTruthy();
    expect(detectQuery('300.1.1.1').error).toContain('IPv4');
    expect(detectQuery('1.1.1.0/33').error).toContain('IPv4');
    expect(detectQuery('AS99999999999').error).toContain('AS');
    expect(detectQuery('foo bar').error).toContain('空格');
    expect(detectQuery('http://').error).toBeTruthy();
  });

  it('respects forced types', () => {
    expect(detectQuery('google.com', 'ip').error).toBeTruthy();
    expect(detectQuery('13335', 'asn').query).toMatchObject({ type: 'asn', asn: 13335 });
    expect(detectQuery('google.com', 'domain').query).toMatchObject({ type: 'domain' });
    expect(detectQuery('8.8.8.8', 'domain').error).toBeTruthy();
    expect(detectQuery('google', 'fuzzy').query).toMatchObject({ type: 'fuzzy', value: 'google' });
  });

  it('falls back to fuzzy keywords for partial names', () => {
    expect(detectQuery('google').query).toMatchObject({ type: 'fuzzy', value: 'google' });
    expect(detectQuery('googleapis').query).toMatchObject({ type: 'fuzzy', value: 'googleapis' });
    // structured inputs stay out of the fuzzy fallback
    expect(detectQuery('google.com').query?.type).toBe('domain');
    expect(detectQuery('+.googleapis.com').query?.type).toBe('domain');
    expect(detectQuery('http://').error).toBeTruthy();
    expect(detectQuery('foo bar').error).toBeTruthy();
  });

  it('parses fuzzy keywords and strips rule syntax', () => {
    expect(parseFuzzyQuery('google')?.value).toBe('google');
    expect(parseFuzzyQuery('  +.Google  ')?.value).toBe('Google');
    expect(parseFuzzyQuery('google ads')?.value).toBe('google ads');
    expect(parseFuzzyQuery('')).toBeNull();
    expect(parseFuzzyQuery('+.')).toBeNull();
    expect(parseFuzzyQuery('x'.repeat(101))).toBeNull();
  });

  it('quickDetect highlights verifiable inputs only', () => {
    expect(quickDetect('google.com')).toBe('domain');
    expect(quickDetect('https://x.y/z')).toBe('domain');
    expect(quickDetect('8.8.8.8')).toBe('ip');
    expect(quickDetect('2001:db8::1')).toBe('ip');
    expect(quickDetect('AS13335')).toBe('asn');
    expect(quickDetect('google')).toBeNull();
    expect(quickDetect('category-ads-all')).toBeNull();
  });
});
