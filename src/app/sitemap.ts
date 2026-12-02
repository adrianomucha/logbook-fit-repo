import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo';

/**
 * Serves /sitemap.xml.
 *
 * Only public, indexable URLs belong here. Add marketing/content routes as
 * they ship — a sitemap that lists auth-walled routes is worse than no
 * sitemap at all.
 *
 * lastModified is set by hand when a page's content actually changes.
 * `new Date()` here would stamp every entry with the build time, claiming
 * everything changed on every deploy — crawlers learn to distrust the field
 * and then ignore it when a page really does change.
 */

// Bump when the landing page's content changes meaningfully.
const LANDING_UPDATED = new Date('2026-10-23');
// Bump when /spreadsheet-migration's content changes meaningfully.
const MIGRATION_UPDATED = new Date('2026-10-23');
// Each matches the "updated" date shown on that page (and on the legal index).
const PRIVACY_UPDATED = new Date('2026-10-20');
const TERMS_UPDATED = new Date('2026-12-02');
// Bump when /support's content changes meaningfully.
const SUPPORT_UPDATED = new Date('2026-12-02');

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: absoluteUrl('/'),
      lastModified: LANDING_UPDATED,
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: absoluteUrl('/spreadsheet-migration'),
      lastModified: MIGRATION_UPDATED,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: absoluteUrl('/support'),
      lastModified: SUPPORT_UPDATED,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: absoluteUrl('/legal'),
      lastModified: TERMS_UPDATED,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: absoluteUrl('/privacy'),
      lastModified: PRIVACY_UPDATED,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: absoluteUrl('/terms'),
      lastModified: TERMS_UPDATED,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];
}
