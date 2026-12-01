import type { MetadataRoute } from 'next';
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/cuenta', '/reserva/'] },
    sitemap:
      (process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:5175') + '/sitemap.xml',
  };
}
