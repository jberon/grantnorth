import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { useAuth } from '@workspace/replit-auth-web';
import { LayoutDashboard, Search, FolderKanban, Landmark, Settings, Menu, LogOut, KeyRound, Layers, FileText, Award, CheckSquare } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { cn } from '@/lib/utils';
import { BrandLockup } from '@/components/brand';

const GROUPS = [
  { title: null, items: [{ href: '/', label: 'Dashboard', icon: LayoutDashboard }] },
  { title: 'Find', items: [
    { href: '/discover', label: 'Discover funding', icon: Search },
    { href: '/projects', label: 'Projects', icon: FolderKanban },
  ] },
  { title: 'Pursue', items: [
    { href: '/pipeline', label: 'Pipeline', icon: Layers },
    { href: '/applications', label: 'Applications', icon: FileText },
    { href: '/tasks', label: 'Tasks', icon: CheckSquare },
  ] },
  { title: 'Manage', items: [
    { href: '/awards', label: 'Awards', icon: Award },
    { href: '/municipality', label: 'Municipal profile', icon: Landmark },
    { href: '/settings', label: 'Team & settings', icon: Settings },
  ] },
];

function isActive(loc: string, href: string) {
  if (href === '/') return loc === '/';
  if (href === '/discover') return loc.startsWith('/discover') || loc.startsWith('/grants');
  return loc.startsWith(href);
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const [loc] = useLocation();
  const { municipality, workspace } = useWorkspaceCtx();
  const { logout } = useAuth();
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-2.5 px-5 pb-4 pt-6">
        <BrandLockup onDark />
      </div>
      <div className="mx-3 mb-3 border-b border-sidebar-border px-2 pb-4">
        <div className="font-mono text-[0.6rem] uppercase tracking-widest text-sidebar-foreground/55">Municipality</div>
        <div className="mt-0.5 truncate text-sm font-semibold text-white" data-testid="text-sidebar-municipality">{municipality.name}</div>
        <div className="truncate text-xs text-sidebar-foreground/65">{[municipality.state, municipality.county].filter(Boolean).join(' · ')}</div>
      </div>
      <nav className="flex-1 space-y-4 overflow-y-auto px-3" aria-label="Primary">
        {GROUPS.map((g, gi) => (
          <div key={gi}>
            {g.title && <div className="mb-1 px-3 font-mono text-[0.6rem] uppercase tracking-widest text-sidebar-foreground/45">{g.title}</div>}
            <div className="space-y-0.5">
              {g.items.map(({ href, label, icon: Icon }) => {
                const active = isActive(loc, href);
                return (
                  <Link key={href} href={href} onClick={onNavigate} data-testid={`link-nav-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`}
                    aria-current={active ? 'page' : undefined}
                    className={cn('relative flex items-center gap-3 rounded-sm px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
                      active ? 'bg-sidebar-accent text-white' : 'text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-white')}>
                    {active && <span className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r bg-sidebar-primary" />}
                    <Icon className="h-4 w-4 shrink-0" />{label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-sidebar-border p-3">
        <div className="flex items-center gap-2.5 px-2 pb-2">
          <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-sidebar-accent font-mono text-[0.65rem] font-semibold text-white">{initials(workspace.userName)}</div>
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-white" data-testid="text-user-name">{workspace.userName}</div>
            {workspace.role && <div className="text-[0.68rem] text-sidebar-foreground/60" data-testid="text-user-role">{workspace.role}</div>}
          </div>
        </div>
        <Link href="/account" onClick={onNavigate} data-testid="link-account-security" aria-current={loc === '/account' ? 'page' : undefined} className="flex min-h-11 w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white lg:min-h-0">
          <KeyRound className="h-4 w-4" />Account security
        </Link>
        <button onClick={logout} data-testid="button-sign-out" className="flex min-h-11 w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white lg:min-h-0">
          <LogOut className="h-4 w-4" />Sign out
        </button>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { municipality } = useWorkspaceCtx();
  return (
    <div className="min-h-[100dvh] bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 lg:block"><SidebarBody /></aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 border-0 p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarBody onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="lg:pl-60">
        <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-card/95 px-4 py-2.5 backdrop-blur lg:hidden">
          <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label="Open navigation" data-testid="button-open-nav"><Menu className="h-5 w-5" /></Button>
          <div className="min-w-0 truncate text-sm font-semibold">{municipality.name}</div>
        </div>
        <main className="mx-auto w-full max-w-[1280px] px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
