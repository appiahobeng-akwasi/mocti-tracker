import type { ReactNode } from 'react';
import type { Role } from '../lib/auth';
import { MoctiMark } from './MoctiMark';

type ActiveNav = 'board' | 'tracker' | 'advocacy' | 'calendar' | 'admin' | 'account' | 'display';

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

      <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
        <NavItem href="/board" active={active === 'board'} icon={<BoardIcon />}>
          Board
        </NavItem>
        <NavItem href="/tracker" active={active === 'tracker'} icon={<TrackerIcon />}>
          Tracker
        </NavItem>
        <NavItem href="/advocacy" active={active === 'advocacy'} icon={<AdvocacyIcon />}>
          Advocacy
        </NavItem>
        <NavItem href="/calendar" active={active === 'calendar'} icon={<CalendarIcon />}>
          Calendar
        </NavItem>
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
        {role === 'admin' && (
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
}: {
  href: string;
  active?: boolean;
  icon: ReactNode;
  children: ReactNode;
  external?: boolean;
}) {
  return (
    <a
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      className={`flex items-center gap-3 rounded-md px-3 py-2 text-[13.5px] font-medium transition-colors ${
        active
          ? 'bg-accent text-white shadow-sm shadow-accent/30'
          : 'text-sidebar-text-2 hover:bg-sidebar-2 hover:text-sidebar-text'
      }`}
    >
      <span className="shrink-0">{icon}</span>
      <span className="flex-1">{children}</span>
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
