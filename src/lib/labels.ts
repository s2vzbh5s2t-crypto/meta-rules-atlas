import type { Collection, CollectionKind, Variant } from './types';

export interface KindMeta {
  key: CollectionKind;
  label: string;
  cn: string;
  /** short description used in cards / badges */
  tagline: string;
  tone: string;
  ruleLabel: string;
}

export const KIND_META: Record<CollectionKind, KindMeta> = {
  geosite: {
    key: 'geosite',
    label: 'GeoSite',
    cn: '域名集合',
    tagline: '按域名匹配网站与服务，支持精确域名与 +. 子域通配',
    tone: 'domain',
    ruleLabel: '域名规则',
  },
  geoip: {
    key: 'geoip',
    label: 'GeoIP',
    cn: 'IP 集合',
    tagline: '按 CIDR 网段匹配 IP，覆盖国家地区与常见服务',
    tone: 'ip',
    ruleLabel: 'IP 网段规则',
  },
  asn: {
    key: 'asn',
    label: 'ASN',
    cn: '自治系统集合',
    tagline: '按自治系统编号归档的 CIDR 网段，共 8 万余个 AS',
    tone: 'asn',
    ruleLabel: 'ASN 网段规则',
  },
};

export const VARIANT_LABEL: Record<Variant, string> = {
  full: '标准版',
  lite: 'Lite',
};

export const GEOSITE_GROUP_LABELS: Record<string, string> = {
  category: '类别规则',
  region: '地区规则',
  service: '服务与品牌',
};

export const GEOIP_GROUP_LABELS: Record<string, string> = {
  country: '国家 / 地区',
  special: '特殊用途',
};

export interface AttrMeta {
  key: string;
  label: string;
  short: string;
  tone: string;
  description: string;
}

export const ATTR_META: Record<string, AttrMeta> = {
  cn: {
    key: 'cn',
    label: '中国大陆',
    short: 'CN',
    tone: 'blue',
    description: '仅保留与中国大陆网络环境相关的规则子集',
  },
  '!cn': {
    key: '!cn',
    label: '非中国大陆',
    short: '!CN',
    tone: 'violet',
    description: '仅保留非中国大陆网络环境相关的规则子集',
  },
  ads: {
    key: 'ads',
    label: '广告',
    short: 'ADS',
    tone: 'orange',
    description: '仅保留广告、营销与追踪相关的规则子集',
  },
  telemetry: {
    key: 'telemetry',
    label: '遥测上报',
    short: 'TELEMETRY',
    tone: 'cyan',
    description: '仅保留遥测、埋点与数据上报相关的规则子集',
  },
};

const CATEGORY_LABELS: Record<string, string> = {
  'category-acg': 'ACG 动漫',
  'category-ads': '广告',
  'category-ads-all': '广告拦截（汇总）',
  'category-ads-and-telemetry': '广告与遥测',
  'category-ads-ir': '伊朗广告',
  'category-ai-!cn': '海外 AI 服务',
  'category-ai-chat-!cn': '海外 AI 对话',
  'category-ai-cn': '国内 AI 服务',
  'category-ai-ru': '俄罗斯 AI 服务',
  'category-android-app-download': 'Android 应用下载',
  'category-anticensorship': '反审查工具',
  'category-antivirus': '杀毒与安全',
  'category-automobile-cn': '国内汽车',
  'category-bank-cn': '国内银行',
  'category-bank-ir': '伊朗银行',
  'category-bank-jp': '日本银行',
  'category-bank-mm': '缅甸银行',
  'category-bank-ru': '俄罗斯银行',
  'category-betting-ru': '俄罗斯博彩',
  'category-blog-cn': '国内博客',
  'category-bourse-ir': '伊朗证券',
  'category-browser-!cn': '海外浏览器',
  'category-cas': 'CAS 学术资源',
  'category-cdn-!cn': '海外 CDN',
  'category-cdn-cn': '国内 CDN',
  'category-cn-expat': '海外华人服务',
  'category-collaborate-cn': '国内协同办公',
  'category-communication': '通信与社交',
  'category-companies': '企业官网',
  'category-consent-management': 'Cookie 授权管理',
  'category-container': '容器与镜像',
  'category-cryptocurrency': '加密货币',
  'category-ddns': '动态域名（DDNS）',
  'category-dev': '开发者资源',
  'category-dev-cn': '国内开发者资源',
  'category-documents-cn': '国内文档协作',
  'category-doh': 'DNS over HTTPS',
  'category-ecommerce': '电商',
  'category-ecommerce-ru': '俄罗斯电商',
  'category-education-cn': '国内教育',
  'category-education-ir': '伊朗教育',
  'category-education-ru': '俄罗斯教育',
  'category-electronic-cn': '国内数码',
  'category-emby': 'Emby 媒体服务',
  'category-enhance-gaming': '游戏加速',
  'category-enterprise-query-platform-cn': '国内企业查询',
  'category-entertainment': '娱乐',
  'category-entertainment-cn': '国内娱乐',
  'category-entertainment-ru': '俄罗斯娱乐',
  'category-finance': '金融',
  'category-flight-simulator': '飞行模拟',
  'category-food-cn': '国内美食',
  'category-forums': '论坛社区',
  'category-forums-ir': '伊朗论坛',
  'category-forums-ru': '俄罗斯论坛',
  'category-game-accelerator-cn': '国内游戏加速器',
  'category-game-platforms-download': '游戏平台下载',
  'category-games': '游戏',
  'category-games-!cn': '海外游戏',
  'category-games-cn': '国内游戏',
  'category-gov-ir': '伊朗政府',
  'category-gov-ru': '俄罗斯政府',
  'category-hospital-cn': '国内医院',
  'category-httpdns-cn': '国内 HTTPDNS',
  'category-insurance-ir': '伊朗保险',
  'category-ip-geo-detect': 'IP 归属地检测',
  'category-ipfs': 'IPFS',
  'category-ir': '伊朗站点',
  'category-logistics-cn': '国内物流',
  'category-media': '媒体',
  'category-media-cn': '国内媒体',
  'category-media-ir': '伊朗媒体',
  'category-media-ru': '俄罗斯媒体',
  'category-media-ru-blocked': '俄罗斯被封媒体',
  'category-medicine-ru': '俄罗斯医药',
  'category-mobile-repair': '手机维修',
  'category-mooc-cn': '国内慕课',
  'category-netdisk-!cn': '海外网盘',
  'category-netdisk-cn': '国内网盘',
  'category-network-security-cn': '国内网络安全',
  'category-news-ir': '伊朗新闻',
  'category-novel': '小说阅读',
  'category-ntp': 'NTP 时间同步',
  'category-ntp-cn': '国内 NTP',
  'category-ntp-jp': '日本 NTP',
  'category-number-verification-cn': '国内号码验证',
  'category-olympiad-in-informatics': '信息学竞赛',
  'category-orgs': '国际组织与非营利',
  'category-outsource-cn': '国内外包',
  'category-password-management': '密码管理',
  'category-payment-ir': '伊朗支付',
  'category-porn': '成人内容',
  'category-proxy-tunnels': '代理与隧道',
  'category-pt': 'PT 下载',
  'category-public-tracker': '公共 Tracker',
  'category-remote-control': '远程控制',
  'category-retail-ru': '俄罗斯零售',
  'category-ru': '俄罗斯站点',
  'category-scholar-!cn': '海外学术',
  'category-scholar-cn': '国内学术',
  'category-scholar-hk': '香港学术',
  'category-scholar-ir': '伊朗学术',
  'category-scholar-uk': '英国学术',
  'category-securities-cn': '国内证券',
  'category-shopping-ir': '伊朗购物',
  'category-social-media-!cn': '海外社交媒体',
  'category-social-media-cn': '国内社交媒体',
  'category-social-media-ir': '伊朗社交媒体',
  'category-speedtest': '网络测速',
  'category-stun': 'STUN / NAT 穿透',
  'category-tech-ir': '伊朗科技',
  'category-tech-media': '科技媒体',
  'category-tech-media-ru': '俄罗斯科技媒体',
  'category-telemetry': '遥测与数据上报',
  'category-tm': '商标',
  'category-travel-ir': '伊朗旅游',
  'category-travel-ru': '俄罗斯旅游',
  'category-urlshortner': '短链接',
  'category-voip': '网络电话',
  'category-vpnservices': 'VPN 服务',
  'category-web-archive': '网页存档',
  'category-wiki-cn': '国内百科',
};

const SERVICE_LABELS: Record<string, string> = {
  google: 'Google',
  youtube: 'YouTube',
  github: 'GitHub',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  claude: 'Claude',
  gemini: 'Gemini',
  netflix: 'Netflix',
  telegram: 'Telegram',
  twitter: 'Twitter / X',
  x: 'X',
  meta: 'Meta',
  facebook: 'Facebook',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  apple: 'Apple',
  'apple-cn': 'Apple（中国）',
  microsoft: 'Microsoft',
  amazon: 'Amazon',
  aws: 'Amazon Web Services',
  'aws-cn': 'AWS 中国',
  azure: 'Microsoft Azure',
  cloudflare: 'Cloudflare',
  cloudfront: 'CloudFront',
  fastly: 'Fastly',
  steam: 'Steam',
  epicgames: 'Epic Games',
  discord: 'Discord',
  reddit: 'Reddit',
  wikipedia: 'Wikipedia',
  spotify: 'Spotify',
  tiktok: 'TikTok',
  bytedance: '字节跳动',
  alibaba: '阿里巴巴',
  aliyun: '阿里云',
  baidu: '百度',
  bilibili: '哔哩哔哩',
  bilibili2: '哔哩哔哩（备用）',
  biliintl: '哔哩哔哩国际版',
  taobao: '淘宝',
  alipay: '支付宝',
  wechat: '微信',
  qq: 'QQ',
  weibo: '微博',
  zhihu: '知乎',
  douyin: '抖音',
  jd: '京东',
  pinduoduo: '拼多多',
  netease: '网易',
  xiaomi: '小米',
  huawei: '华为',
  tencent: '腾讯',
  nvidia: 'NVIDIA',
  amd: 'AMD',
  intel: 'Intel',
  tesla: 'Tesla',
  paypal: 'PayPal',
  binance: 'Binance',
  private: '私有网络与局域网',
  gfw: 'GFW 列表',
  proxy: '代理服务',
  proxymedia: '流媒体代理',
  cn: '中国大陆',
  'geolocation-cn': '中国大陆地理定位',
  'geolocation-!cn': '非中国大陆地理定位',
  tor: 'Tor 网络',
  'cn-without-bgp': '中国大陆（排除 BGP 广播网段）',
};

const GEOIP_SPECIAL_LABELS: Record<string, string> = {
  private: '私有与保留地址',
  cloudflare: 'Cloudflare',
  cloudfront: 'Amazon CloudFront',
  facebook: 'Facebook / Meta',
  fastly: 'Fastly',
  google: 'Google',
  netflix: 'Netflix',
  telegram: 'Telegram',
  twitter: 'Twitter / X',
  apple: 'Apple',
  bilibili: '哔哩哔哩',
  tor: 'Tor 出口节点',
  'cn-without-bgp': '中国大陆（排除 BGP 广播网段）',
};

/** Friendly title for a collection (falls back to the raw upstream name). */
export function collectionTitle(collection: Pick<Collection, 'kind' | 'base' | 'name'> | { kind: 'asn'; base: string; name: string }): string {
  if (collection.kind === 'asn') return collection.name;
  if (collection.kind === 'geoip') return GEOIP_SPECIAL_LABELS[collection.base] || collection.base.toUpperCase();
  return CATEGORY_LABELS[collection.base] || SERVICE_LABELS[collection.base] || collection.base;
}

/** Compact subtitle used in list rows. */
export function collectionSubtitle(collection: Collection): string {
  if (collection.kind === 'geosite') {
    if (collection.group === 'category') return '分类规则';
    if (collection.group === 'region') return '地区规则';
    const friendly = SERVICE_LABELS[collection.base];
    return friendly && friendly !== collection.base ? '服务与品牌域名' : '品牌与服务域名集合';
  }
  return collection.group === 'country' ? '国家 / 地区 IP 网段' : '特殊用途 IP 网段';
}

/** Short Chinese descriptor for a collection, shown in the detail drawer and search. */
export function collectionDescription(collection: Collection): string {
  if (collection.kind === 'geosite') {
    if (collection.base.startsWith('category-')) {
      return CATEGORY_LABELS[collection.base]
        ? `分类规则 · ${CATEGORY_LABELS[collection.base]}`
        : '分类规则集合';
    }
    if (collection.group === 'region') {
      return SERVICE_LABELS[collection.base] || '地区规则集合';
    }
    const friendly = SERVICE_LABELS[collection.base];
    return friendly && friendly !== collection.base ? `${friendly} 相关域名` : '品牌与服务域名集合';
  }
  if (collection.group === 'country') {
    return `国家 / 地区 IP 网段 · ${collection.base.toUpperCase()}`;
  }
  return GEOIP_SPECIAL_LABELS[collection.base]
    ? `特殊用途 IP 网段 · ${collectionTitle(collection)}`
    : '特殊用途 IP 网段';
}

export function attrMeta(key: string): AttrMeta {
  return (
    ATTR_META[key] || {
      key,
      label: key,
      short: key.toUpperCase(),
      tone: 'gray',
      description: `${key} 属性子集`,
    }
  );
}

export function titleForBase(kind: CollectionKind, base: string): string {
  if (kind === 'geosite') return CATEGORY_LABELS[base] || SERVICE_LABELS[base] || base;
  if (kind === 'geoip') return GEOIP_SPECIAL_LABELS[base] || base.toUpperCase();
  return base;
}

/** Path of the raw artifacts inside the meta branch, without extension. */
export function collectionPath(kind: CollectionKind, variant: Variant, name: string): string {
  if (kind === 'asn') return `asn/${name}`;
  const prefix = variant === 'lite' ? 'geo-lite' : 'geo';
  return `${prefix}/${kind}/${name}`;
}

export interface ArtifactRef {
  kind: CollectionKind;
  variant: Variant;
  name: string;
}

export function rawUrl(collection: ArtifactRef, ext: 'list' | 'mrs' | 'yaml'): string {
  return `https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/${collectionPath(collection.kind, collection.variant, collection.name)}.${ext}`;
}

export function cdnUrl(collection: ArtifactRef, ext: 'list' | 'mrs' | 'yaml'): string {
  return `https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/${collectionPath(collection.kind, collection.variant, collection.name)}.${ext}`;
}

export function githubBlobUrl(collection: ArtifactRef): string {
  return `https://github.com/MetaCubeX/meta-rules-dat/blob/meta/${collectionPath(collection.kind, collection.variant, collection.name)}.mrs`;
}

export function formatName(collection: ArtifactRef, ext: 'list' | 'mrs' | 'yaml'): string {
  return `${collection.name}.${ext}`;
}
