import React from 'react';
import { site } from './content';

function setMeta(selector: string, attributes: Record<string, string>) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) { element = document.createElement('meta'); document.head.appendChild(element); }
  Object.entries(attributes).forEach(([key, value]) => element!.setAttribute(key, value));
}

export function Seo({ title, description }: { title: string; description: string }) {
  React.useEffect(() => {
    const fullTitle = `${title} | ${site.name}`;
    const canonicalUrl = new URL(window.location.pathname, window.location.origin).toString();
    document.title = fullTitle;
    setMeta('meta[name="description"]', { name: 'description', content: description });
    setMeta('meta[property="og:title"]', { property: 'og:title', content: fullTitle });
    setMeta('meta[property="og:description"]', { property: 'og:description', content: description });
    setMeta('meta[property="og:type"]', { property: 'og:type', content: 'website' });
    setMeta('meta[property="og:url"]', { property: 'og:url', content: canonicalUrl });
    setMeta('meta[property="og:image"]', { property: 'og:image', content: new URL('/shruti-kulkarni-cutout.webp', window.location.origin).toString() });
    setMeta('meta[name="twitter:card"]', { name: 'twitter:card', content: 'summary_large_image' });
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
    canonical.href = canonicalUrl;
    let structured = document.head.querySelector<HTMLScriptElement>('script[data-ayu-structured-data]');
    if (!structured) { structured = document.createElement('script'); structured.type = 'application/ld+json'; structured.dataset.ayuStructuredData = 'true'; document.head.appendChild(structured); }
    structured.textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'ProfessionalService', name: site.name, description: site.description, url: window.location.origin, image: new URL('/shruti-kulkarni-cutout.webp', window.location.origin).toString(), founder: { '@type': 'Person', name: site.professional, jobTitle: 'Dietitian, Lifestyle Coach and Certified Diabetes Educator' }, areaServed: 'India', availableLanguage: ['English'] });
  }, [title, description]);
  return null;
}
