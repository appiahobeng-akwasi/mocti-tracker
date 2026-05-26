import type { Role } from './auth';

/*
  Client-side mirror of the database's role-and-capability checks.
  These are UI hints only — RLS is the actual enforcement. Use
  useAuth().can.* in components instead of importing directly so the
  helpers always see the live session.

  Domain mapping — must stay in sync with the Postgres policies
  (rbac_phase2_content_tables migration, families B/C/D/E):

    fundraising → 'p1'   (pipeline_engagements, funding_commitments,
                          funder_interactions, engagement_closures,
                          grant_cycles)
    partners    → 'p2'   (partners, partner_meetings, partner_deliverables,
                          partner_mous, partner_stakeholders, network_links)
    comms       → 'p3'   (comms_audiences, comms_audience_messages,
                          comms_media_mentions, comms_press_contacts,
                          comms_reach_kpis, comms_spokespersons)
    advocacy    → 'p4'   (recognised_days, principal_moments)

  Tables with a direct pillar_id column (Family A) — workstreams,
  outcomes, risks, decisions, weekly_highlights, comms_messages,
  comms_assets, ministry_events — pass that pillar_id straight to
  editWorkstream(). Those don't go through the domain aliases.
*/

export interface Capability {
  managesMinisterCalendar: boolean;
}

export function makePermissions(
  role: Role,
  assignedPillars: string[],
  capability: Capability,
) {
  const isAdmin = role === 'super_admin' || role === 'admin';

  function canEditWorkstream(pillarId: string | null | undefined): boolean {
    if (isAdmin) return true;
    if (!pillarId) return false;
    return role === 'sub_admin' && assignedPillars.includes(pillarId);
  }

  function canProposeInWorkstream(pillarId: string | null | undefined): boolean {
    if (canEditWorkstream(pillarId)) return true;
    if (!pillarId) return false;
    return assignedPillars.includes(pillarId);
  }

  return {
    isSuperAdmin: role === 'super_admin',
    isAdmin,
    isSubAdmin: role === 'sub_admin',
    isUser: role === 'user',
    managesMinisterCalendar: capability.managesMinisterCalendar,

    editWorkstream: canEditWorkstream,
    proposeInWorkstream: canProposeInWorkstream,

    /* Domain-aliased helpers for the hardcoded-domain tables. */
    editFundraising: () => canEditWorkstream('p1'),
    editPartners:    () => canEditWorkstream('p2'),
    editComms:       () => canEditWorkstream('p3'),
    editAdvocacy:    () => canEditWorkstream('p4'),
    proposeFundraising: () => canProposeInWorkstream('p1'),
    proposePartners:    () => canProposeInWorkstream('p2'),
    proposeComms:       () => canProposeInWorkstream('p3'),
    proposeAdvocacy:    () => canProposeInWorkstream('p4'),
  };
}

export type Permissions = ReturnType<typeof makePermissions>;
