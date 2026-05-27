import { useEffect, useState, type ReactNode } from 'react';
import type { Role } from '../lib/auth';
import { MoctiMark } from './MoctiMark';
import { fetchChannelsForUser, subscribeToAllMessages } from '../lib/chat';
import { supabase } from '../lib/supabase';

type ActiveNav =
  | 'board'
  | 'tracker'
  | 'workplan'
  | 'advocacy'
  | 'calendar'
  | 'chat'
  | 'admin'
  | 'account'
  | 'display'
  | 'p1'
  | 'p2'
  | 'p3'
  | 'p4';

/*
  The MOCTI Delivery root folder lives in Akwasi's Google Drive at the URL
  below (created via the Drive MCP, see commit history). Editing here is a
  one-liner if the folder ever moves — could also be lifted into an env var
  later if more flexibility is needed.
*/
const DRIVE_ROOT_URL =
  'https://drive.google.com/drive/folders/1jhguKdAWMGAvTp4T6amkPhfQ4GG8u4F5';

interface NavSidebarProps {
  email: string;
  role: Role;
  active?: ActiveNav;
  onSignOut: () => void;
  onCloseMobile?: () => void;
  mobileOpen?: boolean;
}

export function NavSidebar({
  email,
  role,
  active,
  onSignOut,
  onCloseMobile,
  mobileOpen,
}: NavSidebarProps) {
  const initials = email
    .split('@')[0]
    .split(/[.\-_]/)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 2);

  return (
    <aside
      className="flex h-screen w-[244px] shrink-0 flex-col bg-sidebar text-sidebar-text"
      aria-hidden={onCloseMobile && !mobileOpen ? 'true' : undefined}
    >
      <div className="flex items-start justify-between border-b border-white/5 px-5 py-5">
        <a
          href="/tracker"
          aria-label="MOCTI Delivery Tracker — go home"
          className="-mx-1 -my-1 block rounded-md px-1 py-1 transition-colors hover:bg-sidebar-2 focus:outline-none focus:ring-2 focus:ring-accent/40"
        >
          <MoctiMark variant="inline" tone="light" />
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.18em] text-sidebar-muted">
            Digital Delivery Tracker
          </p>
        </a>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="-mr-2 -mt-1 rounded-md p-1.5 text-sidebar-text-2 transition-colors hover:bg-sidebar-2 hover:text-sidebar-text lg:hidden"
          >
            <CloseIcon />
          </button>
        )}
      </div>

      <div className="border-b border-white/5 px-5 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sidebar-2 font-mono text-[12px] font-semibold text-sidebar-text">
            {initials || '·'}
          </div>
          <div className="min-w-0">
            <p
              className="truncate text-[13px] font-bold text-sidebar-text"
              title={email}
            >
              {email}
            </p>
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-sidebar-muted">
              {role}
            </p>
          </div>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-4">
        <NavItem href="/board" active={active === 'board'} icon={<BoardIcon />}>
          Board
        </NavItem>
        <NavItem href="/tracker" active={active === 'tracker'} icon={<TrackerIcon />}>
          Tracker
        </NavItem>
        <NavItem href="/workplan" active={active === 'workplan'} icon={<WorkplanIcon />}>
          Workplan
        </NavItem>

        {/*
          One-click deep-links to each of the four workstreams. Each lands
          on the Pillar kanban view of /tracker and the browser auto-scrolls
          to that pillar's column via the #pillar-{id} anchor (anchors
          attached in PillarColumn).
        */}
        <p className="mt-3 px-3 pb-1 font-mono text-[9.5px] uppercase tracking-[0.16em] text-sidebar-muted">
          Workstreams
        </p>
        <NavItem
          href="/workstream/p1"
          active={active === 'p1'}
          icon={<FundraisingIcon />}
        >
          P1 · Fundraising
        </NavItem>
        <NavItem
          href="/workstream/p2"
          active={active === 'p2'}
          icon={<PartnerCoordIcon />}
        >
          P2 · Partners
        </NavItem>
        <NavItem
          href="/workstream/p3"
          active={active === 'p3'}
          icon={<CommsIcon />}
        >
          P3 · Strategic comms
        </NavItem>
        <NavItem
          href="/workstream/p4"
          active={active === 'p4'}
          icon={<MegaphoneIcon />}
        >
          P4 · Advocacy
        </NavItem>

        <p className="mt-3 px-3 pb-1 font-mono text-[9.5px] uppercase tracking-[0.16em] text-sidebar-muted">
          Resources
        </p>
        <NavItem href="/advocacy" active={active === 'advocacy'} icon={<AdvocacyIcon />}>
          Advocacy hub
        </NavItem>
        <NavItem href="/calendar" active={active === 'calendar'} icon={<CalendarIcon />}>
          Calendar
        </NavItem>
        <NavItem href="/minister" active={active === 'minister'} icon={<MinisterIcon />}>
          Minister's diary
        </NavItem>
        <ChatNavItem active={active === 'chat'} />
        <NavItem
          href={DRIVE_ROOT_URL}
          icon={<DriveIcon />}
          external
        >
          Drive
        </NavItem>
        <NavItem href="/display" active={active === 'display'} icon={<DisplayIcon />}>
          Display
        </NavItem>
        <NavItem href="/account" active={active === 'account'} icon={<AccountIcon />}>
          Account
        </NavItem>
        {(role === 'admin' || role === 'super_admin') && (
          <NavItem href="/admin" active={active === 'admin'} icon={<AdminIcon />}>
            Admin
          </NavItem>
        )}
      </nav>

      <div className="border-t border-white/5 px-3 py-4">
        <button
          type="button"
          onClick={onSignOut}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium text-sidebar-text-2 transition-colors hover:bg-sidebar-2 hover:text-sidebar-text"
        >
          <SignOutIcon />
          Sign out
        </button>
      </div>
    </aside>
  );
}

function NavItem({
  href,
  active,
  icon,
  children,
  external,
  badge,
}: {
  href: string;
  active?: boolean;
  icon: ReactNode;
  children: ReactNode;
  external?: boolean;
  badge?: number;
}) {
  return (
    <a
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      className={`flex items-center gap-3 rounded-md px-3 py-2 text-[13.5px] font-medium transition-colors ${
        active
          ? 'bg-white/10 text-sidebar-text'
          : 'text-sidebar-text-2 hover:bg-white/5 hover:text-sidebar-text'
      }`}
    >
      <span className="shrink-0">{icon}</span>
      <span className="flex-1">{children}</span>
      {badge !== undefined && badge > 0 && (
        <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-white/15 px-1.5 font-mono text-[10px] font-semibold text-sidebar-text">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
      {external && (
        <svg
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          className="shrink-0 opacity-60"
        >
          <path d="M7 17 17 7" />
          <path d="M8 7h9v9" />
        </svg>
      )}
    </a>
  );
}

/*
  Sidebar item for /chat. Subscribes to chat_messages inserts so the
  unread badge ticks up live without a page reload. Initial counts come
  from a single fetchChannelsForUser call.
*/
function ChatNavItem({ active }: { active: boolean }) {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let cleanupSub: (() => void) | null = null;

    (async () => {
      const { data: userResp } = await supabase.auth.getUser();
      const userId = userResp.user?.id;
      if (!userId || cancelled) return;

      try {
        const channels = await fetchChannelsForUser(userId);
        if (cancelled) return;
        const total = channels.reduce((sum, c) => sum + c.unread, 0);
        setUnread(total);

        const channelIds = new Set(channels.map((c) => c.channel.id));
        cleanupSub = subscribeToAllMessages(channelIds, (msg) => {
          // Only count messages from other people, and only when /chat
          // isn't already open with that channel in view (handled by
          // mark_channel_read elsewhere).
          if (msg.sender_id !== userId && !active) {
            setUnread((u) => u + 1);
          }
        });
      } catch (e) {
        console.warn('[chat unread] init failed', e);
      }
    })();

    return () => {
      cancelled = true;
      cleanupSub?.();
    };
  }, [active]);

  // When the chat page is open, the badge should drop to zero — opening
  // /chat marks the active channel read. The badge does not perfectly
  // reflect per-channel state but is good enough as a top-level hint.
  useEffect(() => {
    if (active) setUnread(0);
  }, [active]);

  return (
    <NavItem href="/chat" active={active} icon={<ChatIcon />} badge={unread}>
      Chat
    </NavItem>
  );
}

// Icons (Heroicons-inspired, inline SVG to avoid an extra dependency)

function BoardIcon() {
  // Minister's brief — a clipboard with three lines.
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <rect x="9" y="2" width="6" height="4" rx="1" />
      <path d="M9 11h6" />
      <path d="M9 15h6" />
      <path d="M9 19h3" />
    </svg>
  );
}

function TrackerIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="5" rx="1" />
      <rect x="14" y="12" width="7" height="9" rx="1" />
      <rect x="3" y="16" width="7" height="5" rx="1" />
    </svg>
  );
}

function WorkplanIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 9h10" />
      <path d="M7 13h6" />
      <path d="M7 17h4" />
    </svg>
  );
}

function AdvocacyIcon() {
  // Megaphone — advocacy / announcement.
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3 11v2a1 1 0 0 0 1 1h2l8 5V5L6 10H4a1 1 0 0 0-1 1z" />
      <path d="M18 8a4 4 0 0 1 0 8" />
    </svg>
  );
}

function AdminIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 3 4 6v6c0 5 3.5 8.5 8 9 4.5-.5 8-4 8-9V6l-8-3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function DriveIcon() {
  // Google Drive triangle mark, simplified to two strokes.
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M9 3h6l6 10-3 5H6l-3-5z" />
      <path d="M9 3 3 13" />
      <path d="m15 3 6 10" />
      <path d="M6 18h12" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18" />
      <path d="M8 3v4" />
      <path d="M16 3v4" />
    </svg>
  );
}

function MinisterIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="7" r="4" />
      <path d="M5 21v-1a7 7 0 0 1 14 0v1" />
    </svg>
  );
}

function ChatIcon() {
  // Speech-bubble glyph with two short message lines inside, hinting at
  // both DMs and group chat without leaning on a single metaphor.
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M21 11.5a8 8 0 0 1-11.6 7.16L4 20l1.4-4.05A8 8 0 1 1 21 11.5z" />
      <path d="M8 11h6" />
      <path d="M8 14h4" />
    </svg>
  );
}

function DisplayIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="2" y="4" width="20" height="13" rx="2" />
      <path d="M8 21h8" />
      <path d="M12 17v4" />
      <path d="M7 9h10" />
      <path d="M7 13h6" />
    </svg>
  );
}

function AccountIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

// --- Workstream pillar icons ---------------------------------------------
// One per pillar so users can identify them at a glance in the sidebar.

function FundraisingIcon() {
  // P1 Fundraising — stacked coins.
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <ellipse cx="12" cy="5" rx="7" ry="2.5" />
      <path d="M5 5v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V5" />
      <path d="M5 11v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-4" />
      <path d="M5 17v2c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-2" />
    </svg>
  );
}

function PartnerCoordIcon() {
  // P2 Partner Coordination — two interlocked nodes / users.
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="9" cy="8" r="3" />
      <circle cx="17" cy="13" r="2.5" />
      <path d="M3 20v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1" />
      <path d="M15 20v-.5a3 3 0 0 1 3-3h1a3 3 0 0 1 3 3v.5" />
    </svg>
  );
}

function CommsIcon() {
  // P3 Strategic Comms — speech bubble with lines.
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M21 12a8 8 0 0 1-11.4 7.3L4 21l1.7-5.6A8 8 0 1 1 21 12Z" />
      <path d="M8 10h8" />
      <path d="M8 14h5" />
    </svg>
  );
}

function MegaphoneIcon() {
  // P4 Advocacy — solid megaphone, distinct from the outline one used
  // for the top-level Advocacy hub nav.
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m3 11 14-6v14L3 13z" />
      <path d="M17 9a3 3 0 0 1 0 6" />
      <path d="M7 14v3a2 2 0 0 0 2 2h1l-1-5" />
    </svg>
  );
}
