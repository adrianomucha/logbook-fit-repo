'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { CoachNav } from '@/components/coach/CoachNav';
import { PageHeader } from '@/components/coach/PageHeader';
import {
  AccountSection,
  PreferencesSection,
  ProfileSection,
  SETTINGS_SECTIONS,
  resolveSettingsSection,
  settingsCardClass,
  type SettingsSectionId,
} from '@/components/settings/sections';
import { SETTINGS_SUMMARY } from '@logbook/shared/settings-sections';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { SETTINGS_LOAD_ERROR_COPY } from '@logbook/shared/state-copy';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const SECTION_PANES: Record<SettingsSectionId, () => React.JSX.Element> = {
  profile: () => <ProfileSection role="coach" />,
  preferences: () => <PreferencesSection role="coach" />,
  account: () => <AccountSection role="coach" />,
};

export function CoachSettingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, error, isLoading, refresh } = useCurrentUser();

  // Old ?section=password / =notifications links land on the tab that now holds them
  const section = resolveSettingsSection(searchParams?.get('section'));

  const Pane = SECTION_PANES[section];

  return (
    <div className="min-h-dvh bg-background pb-24 sm:pb-4">
      <CoachNav activeTab="settings" />

      {/* Narrower measure than the roster pages: the rail plus one form
          column is all this page is, and centering it keeps a wide screen
          balanced instead of stranding the content on the left */}
      <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8 px-4 pt-5 sm:px-6 sm:pt-10 lg:px-8">
        <div className="animate-enter">
          <PageHeader
            eyebrow="Your account"
            title="Settings"
            subtitle={SETTINGS_SUMMARY}
            breadcrumb={{ label: 'Clients', onClick: () => router.push('/coach') }}
          />
        </div>

        <div className="flex flex-col lg:flex-row gap-4 sm:gap-5 lg:gap-8 animate-enter">
          {/* Section rail: underline tabs on mobile (the nav's idiom), a
              side-rail list on desktop. Fixed segments below lg — three tabs
              share the row, so nothing scrolls or pans under a thumb; icons
              yield below 400px so the labels always fit. */}
          <nav aria-label="Settings sections" className="lg:w-44 shrink-0">
            <ul className="flex border-b border-border lg:flex-col lg:gap-1 lg:border-b-0">
              {SETTINGS_SECTIONS.map(({ id, label, icon: Icon }) => (
                <li key={id} className="flex-1 min-w-0 lg:flex-none">
                  {/* Real links: the sections are deep-linkable URLs, so they
                      earn cmd-click and copy-link for free */}
                  <Link
                    href={`/coach/settings?section=${id}`}
                    replace
                    scroll={false}
                    aria-current={section === id ? 'page' : undefined}
                    className={cn(
                      'inline-flex w-full items-center justify-center gap-1.5 lg:justify-start lg:gap-2 text-[11px] font-medium uppercase tracking-[0.12em]',
                      'transition-colors touch-manipulation tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                      'border-b-2 px-1 pb-2.5 pt-1',
                      'lg:border-b-0 lg:border-s-2 lg:px-3 lg:py-2',
                      // Lime underline, as the client's settings and the nav tabs
                      section === id
                        ? 'border-brand text-foreground'
                        : 'border-transparent text-muted-foreground hover:text-foreground active:text-foreground'
                    )}
                  >
                    <Icon
                      className="hidden min-[400px]:block h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <main className="flex-1 min-w-0">
            {error && !user ? (
              <div className="py-12 text-center" role="alert">
                <p className="text-sm font-semibold antialiased">{SETTINGS_LOAD_ERROR_COPY.title}</p>
                <p className="mt-1 mb-4 text-sm text-muted-foreground antialiased">{SETTINGS_LOAD_ERROR_COPY.tail}</p>
                <Button variant="outline" onClick={() => refresh()}>
                  {SETTINGS_LOAD_ERROR_COPY.retry}
                </Button>
              </div>
            ) : isLoading || !user ? (
              <div className="flex items-center justify-center py-12" role="status">
                <Loader2
                  className="w-6 h-6 animate-spin text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="sr-only">Loading settings</span>
              </div>
            ) : (
              // The page wrapper already animates in once; section switches
              // swap instantly — repeated interactions get instant feedback
              <div className={settingsCardClass}>
                <Pane />
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
