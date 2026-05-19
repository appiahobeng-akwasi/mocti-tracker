import { PageShell } from './PageShell';

/*
  Placeholder admin dashboard, gated to role = 'admin' via PageShell's
  requireAdmin prop. Real admin tooling (user management, network editor)
  lands in Steps 5 and 7.
*/
export function AdminPage() {
  return (
    <PageShell active="admin" requireAdmin>
      <div className="px-8 py-8">
        <p className="text-[14px] text-text-2">Welcome, admin,</p>
        <h1 className="text-[34px] font-bold tracking-[-0.02em] text-text">Admin dashboard</h1>
        <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
          Placeholder. User management and the network edit view land in Steps 5 and 7.
          For now this page exists to verify the admin gate works. If you can see this,
          your role is admin.
        </p>

        <div className="card mt-8 max-w-3xl px-6 py-5">
          <p className="kicker mb-3">Coming next</p>
          <ul className="space-y-2 text-[13.5px] leading-relaxed text-text-2">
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
