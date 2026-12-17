import type { INestApplication } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

export type ProxyMode = 'direct' | 'trusted-reverse-proxy' | 'cloudflare';

export type ProxyConfiguration = {
  mode: ProxyMode;
  trustedCidrs: string[];
};

export function proxyConfiguration(config: ConfigService): ProxyConfiguration {
  const production = config.get<string>('NODE_ENV') === 'production';
  const configured = config.get<string>('PROXY_MODE');
  if (production && !configured) throw new Error('PROXY_MODE must be explicitly configured in production');
  const mode = (configured || 'direct') as ProxyMode;
  if (!['direct', 'trusted-reverse-proxy', 'cloudflare'].includes(mode)) {
    throw new Error('PROXY_MODE must be direct, trusted-reverse-proxy, or cloudflare');
  }
  const trustedCidrs = (config.get<string>('TRUSTED_PROXY_CIDRS') || '')
    .split(',').map(value => value.trim()).filter(Boolean);
  if (mode !== 'direct' && trustedCidrs.length === 0) {
    throw new Error(`${mode} requires TRUSTED_PROXY_CIDRS`);
  }
  if (mode === 'cloudflare' && config.get<string>('CLOUDFLARE_ORIGIN_PROTECTED') !== 'true') {
    throw new Error('cloudflare mode requires CLOUDFLARE_ORIGIN_PROTECTED=true');
  }
  return { mode, trustedCidrs };
}

export function configureProxyTrust(app: INestApplication, config: ConfigService): ProxyConfiguration {
  const proxy = proxyConfiguration(config);
  app.getHttpAdapter().getInstance().set('trust proxy', proxy.mode === 'direct' ? false : proxy.trustedCidrs);
  return proxy;
}
