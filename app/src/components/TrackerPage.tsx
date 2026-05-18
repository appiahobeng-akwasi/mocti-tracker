import { PageShell } from './PageShell';
import { useAuth } from './AuthGate';

/*
  Placeholder TrackerPage. The kanban, pipeline table, and network graph land
  here in Step 4. For now it confirms auth gating works for both roles, and
  shows how admin vs viewer affordances will diverge.
*/
export function TrackerPage() {
  return (
    <PageShell active="tracker">
      <TrackerContent />
    </PageShell>
  );
}

function TrackerContent() {
  const { session, role } = useAuth();
  const email = session.user.email ?? '';

  return (
    <div className="mx-auto max-w-7xl px-8 py-12">
      <p className="kicker mb-3">MOCTI / TECH AND INNOVATION</p>
      <h1 className="text-4xl font-semibold mb-3 text-text">Digital Delivery Tracker</h1>
      <p className="text-text-2 max-w-2xl mb-10 leading-relaxed">
        The four-pillar workplan, fundraising pipeline, and partner network graph
        will render here in Step 4. This page exists right now to verify auth
        gating works for both roles.
      </p>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-10">
        <article className="rounded border border-border bg-surface p-5">
          <p className="kicker mb-3">Signed in</p>
          <p className="font-mono text-sm text-text mb-3 break-all">{email}</p>
          <p className="kicker mb-2">Role</p>
          <p className="font-mono text-sm">
            <span
              className={
                role === 'admin'
                  ? 'text-status-on-track'
                  : 'text-text-2'
              }
            >
              {role}
            </span>
          </p>
        </article>

        <article className="rounded border border-border bg-surface p-5">
          <p className="kicker mb-3">What admins see</p>
          {role === 'admin' ? (
            <ul className="text-text-2 text-sm space-y-2">
              <li>· "+ Add workstream" button per pillar (Step 5)</li>
              <li>· Pencil icon to edit any card inline (Step 5)</li>
              <li>· Drag handles to move cards between statuses (Step 5)</li>
              <li>· Inline edit on every pipeline row (Step 5)</li>
              <li>· Network edit view at /admin/network (Step 5)</li>
            </ul>
          ) : (
            <p className="text-muted text-sm italic leading-relaxed">
              You are signed in as a viewer. Ask an admin to elevate your role
              to see edit affordances.
            </p>
          )}
        </article>
      </section>

      <p className="kicker">Step 3 of 10 complete</p>
    </div>
  );
}
