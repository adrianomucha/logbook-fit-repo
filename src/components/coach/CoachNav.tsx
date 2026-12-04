import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { MobileBottomNav } from '@/components/ui/mobile-bottom-nav';
import { AccountMenu } from '@/components/AccountMenu';
import { Logo } from '@/components/brand/LogoMark';
import { useUnreadMessages } from '@/hooks/api/useUnreadMessages';
import { Users, Dumbbell } from 'lucide-react';
import { cn } from '@/lib/utils';

// 'settings' has no tab of its own, the settings page reaches through the
// AccountMenu, but the nav accepts it so nothing else highlights there.
export type CoachNavTab = 'clients' | 'plans' | 'settings';

interface CoachNavProps {
  /** Currently active tab */
  activeTab: CoachNavTab;
  /**
   * Override the unread-message badge on the Clients tab. Left unset the nav
   * counts them itself, so every coach page gets the badge without threading
   * the number through five call sites.
   */
  unreadCount?: number;
}

// The roster is home: there's no separate dashboard to keep in step with it
// Links, not buttons: they navigate, so they open in a new tab with
// Cmd/Ctrl/middle-click and a screen reader lists them with the page's links
const DESKTOP_TABS: { id: CoachNavTab; label: string; href: string }[] = [
  { id: 'clients', label: 'Clients', href: '/coach' },
  { id: 'plans', label: 'Plans', href: '/coach?view=plans' },
];

export function CoachNav({
  activeTab,
  unreadCount: unreadOverride,
}: CoachNavProps) {
  const router = useRouter();
  const { total } = useUnreadMessages();
  const unreadCount = unreadOverride ?? total;

  const handleTabClick = (tab: CoachNavTab) => {
    switch (tab) {
      case 'clients':
        router.push('/coach');
        break;
      case 'plans':
        router.push('/coach?view=plans');
        break;
      case 'settings':
        router.push('/coach/settings');
        break;
    }
  };

  // Mobile bottom nav items
  const mobileNavItems = [
    { id: 'clients' as const, label: 'Clients', icon: Users, badge: unreadCount },
    { id: 'plans' as const, label: 'Plans', icon: Dumbbell },
  ];

  return (
    <>
      <header data-sticky-nav className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-sm">
        {/* Same gutters as every coach page container, so the logotype and
            the account menu sit on the content's left and right edges */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex h-12 items-center justify-between">
          <div className="flex items-center self-stretch gap-4 sm:gap-6">
            {/* Logotype */}
            <Link
              href="/coach"
              className="flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              aria-label="Logbook Fitness home"
            >
              <Logo markSize={20} />
            </Link>

            {/* Brand / nav divider */}
            <div className="hidden sm:block h-3.5 w-px bg-border" aria-hidden="true" />

            {/* Desktop tabs: underline indicator sits on the header hairline */}
            <nav className="hidden sm:flex items-stretch self-stretch gap-5" aria-label="Main navigation">
              {DESKTOP_TABS.map(({ id, label, href }) => (
                <Link
                  key={id}
                  href={href}
                  aria-current={activeTab === id ? 'page' : undefined}
                  className={cn(
                    'inline-flex items-center gap-1.5 border-b-2 px-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                    activeTab === id
                      ? 'border-foreground text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  )}
                >
                  {label}
                  {id === 'clients' && unreadCount > 0 && (
                    <>
                      <Badge
                        variant="destructive"
                        className="h-4 min-w-4 justify-center px-1 py-0 text-[10px] tabular-nums"
                        aria-hidden="true"
                      >
                        {unreadCount}
                      </Badge>
                      {/* Same wording the mobile tab bar reads out */}
                      <span className="sr-only">, {unreadCount} unread</span>
                    </>
                  )}
                </Link>
              ))}
            </nav>
          </div>

          <AccountMenu />
        </div>
      </header>

      {/* Mobile bottom navigation */}
      <MobileBottomNav
        items={mobileNavItems}
        activeId={activeTab}
        onSelect={(id) => handleTabClick(id as CoachNavTab)}
      />
    </>
  );
}
