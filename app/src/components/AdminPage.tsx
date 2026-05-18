import { PageShell } from './PageShell';

/*
  Placeholder admin dashboard, gated to role = 'admin' via PageShell's
  requireAdmin prop. Real admin tooling (user management, network editor)
  lands in Steps 5 and 7.
*/
export function AdminPage() {
  return (
    <PageShell active="admin" requireAdmin>
      <div className="mx-auto max-w-3xl px-8 py-16">
        <p className="kicker mb-3">MOCTI / ADMIN</p>
        <h1 className="text-3xl font-semibold mb-3 text-text">Admin dashboard</h1>
        <p className="text-text-2 text-sm leading-relaxed mb-10">
          Placeholder. User management and the network edit view land in Steps 5
          and 7. For now this page exists to verify the requireAdmin gate works.
          If you can see this, your role is admin.
        </p>

        <div className="rounded border border-border bg-surface p-6">
          <p className="kicker mb-3">Coming next</p>
          <ul className="text-text-2 text-sm space-y-2 leading-relaxed">
            <li>· Promote viewer accounts to admin (Step 5)</li>
            <li>· Add and remove partners and network links (Step 5)</li>
            <li>· Add recognised days and link them to principal moments (Step 7)</li>
            <li>· Configure the weekly digest opt-in for viewers (Step 9)</li>
          </ul>
        </div>
      </div>
    </PageShell>
  );
}
