import { PageShell } from './PageShell';

/*
  Admin landing. Shows the available admin destinations. Real per-section
  tooling lives on dedicated sub-routes (e.g. /admin/network in Step 5).
*/
export function AdminPage() {
  return (
    <PageShell active="admin" requireAdmin>
      <div className="px-8 py-8">
        <p className="text-[14px] text-text-2">Welcome, admin,</p>
        <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">Admin</h1>
        <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
          Tools that only admins can see. Activities and pipeline rows are edited
          inline on the tracker; anything that affects the network graph happens here.
        </p>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminCard
            href="/admin/network"
            title="Network editor"
            description="Add and remove partners, themes, and the edges between any nodes."
            available
          />
          <AdminCard
            href="/admin/users"
            title="User assignments"
            description="Add users to the whitelist, set their role, and assign them to one or more workstreams. Drives the per-user weekly briefing."
            available
          />
          <AdminCard
            href="/advocacy/calendar"
            title="Recognised days editor"
            description="Edit messaging angles, lead time, production status. Add new days and principal moments. Lives on the calendar."
            available
          />
          <AdminCard
            href="/account"
            title="Digest preferences"
            description="Tune your own Monday digest: master toggle, which sections to include, and the tone Gemini uses for the opening paragraph. Admins manage other people's prefs from User assignments."
            available
          />
          <AdminCard
            href="/admin/proposals"
            title="Proposals · review queue"
            description="Drafts submitted by sub-admins and assigned users across every workstream. Approve to publish, or reject to send back."
            available
          />
          <AdminCard
            href="/admin/minister-bookings"
            title="Minister's bookings"
            description="Meeting request queue for the Minister's calendar manager. Approve / decline / cancel, with optional notes for the requester."
            available
          />
          <AdminCard
            href="/admin/ministry-events"
            title="Ministry events"
            description="Cross-pillar events that surface on the main /calendar. Use for site visits, press milestones, and ministry-wide briefings."
            available
          />
          <AdminCard
            href="/admin/audit"
            title="Audit log"
            description="Append-only record of every edit on sensitive tables. See who did what, when, with a full JSON diff."
            available
          />
          <AdminCard
            href="/admin/delivery"
            title="Delivery layer"
            description="Outcomes (quarterly targets), risk register, decision log, and weekly highlights for the Minister's board."
            available
          />
          <AdminCard
            href="/admin/comms"
            title="Strategic comms"
            description="Message hierarchy, spokesperson register, press CRM, asset library, audience × message matrix, media mentions, and quarterly reach KPIs."
            available
          />
        </div>
      </div>
    </PageShell>
  );
}

function AdminCard({
  href,
  title,
  description,
  available,
}: {
  href?: string;
  title: string;
  description: string;
  available?: boolean;
}) {
  const inner = (
    <>
      <div className="flex items-center justify-between">
        <p className="kicker">{available ? 'OPEN' : 'COMING SOON'}</p>
        {available && (
          <span className="text-accent">
            <ArrowRight />
          </span>
        )}
      </div>
      <h3 className="mt-3 text-[18px] font-bold text-text">{title}</h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-text-2">{description}</p>
    </>
  );

  const baseClass = 'card p-5 text-left';
  if (available && href) {
    return (
      <a href={href} className={`${baseClass} block transition-all hover:border-accent/40 hover:shadow-md`}>
        {inner}
      </a>
    );
  }
  return <div className={`${baseClass} opacity-60`}>{inner}</div>;
}

function ArrowRight() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}
