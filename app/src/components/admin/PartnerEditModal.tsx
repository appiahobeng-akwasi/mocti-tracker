import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Modal, Field, Button, inputClass, textareaClass } from './Modal';
import { ProposalBanner } from '../ui/ProposalBanner';
import { notifyProposers } from '../../lib/proposals';

type Commitment = Tables<'funding_commitments'>;
type GrantCycle = Tables<'grant_cycles'>;
type Stakeholder = Tables<'partner_stakeholders'>;
type Mou = Tables<'partner_mous'>;
const COMMITMENT_STATUSES = ['expected', 'committed', 'received', 'spent', 'cancelled'] as const;
const STAKEHOLDER_ROLES = [
  'champion',
  'decision_maker',
  'operational',
  'board_liaison',
  'technical_lead',
  'other',
] as const;
const STAKEHOLDER_ROLE_LABELS: Record<(typeof STAKEHOLDER_ROLES)[number], string> = {
  champion: 'Champion',
  decision_maker: 'Decision-maker',
  operational: 'Operational',
  board_liaison: 'Board liaison',
  technical_lead: 'Technical lead',
  other: 'Other',
};
const MOU_STATUSES = [
  'draft',
  'negotiating',
  'signed',
  'active',
  'expired',
  'terminated',
] as const;
type Meeting = Tables<'partner_meetings'>;
type Deliverable = Tables<'partner_deliverables'>;
const MEETING_KINDS = [
  'meeting',
  'call',
  'email',
  'workshop',
  'site_visit',
  'event',
  'note',
] as const;
const MEETING_KIND_LABELS: Record<(typeof MEETING_KINDS)[number], string> = {
  meeting: 'Meeting',
  call: 'Call',
  email: 'Email',
  workshop: 'Workshop',
  site_visit: 'Site visit',
  event: 'Event',
  note: 'Note',
};
const DELIVERABLE_STATUSES = [
  'pending',
  'in_progress',
  'completed',
  'overdue',
  'cancelled',
] as const;
// Sierra Leone districts (16, post-2017 reorganisation).
const SL_DISTRICTS = [
  'Western Area Urban',
  'Western Area Rural',
  'Bo',
  'Bombali',
  'Bonthe',
  'Falaba',
  'Kailahun',
  'Kambia',
  'Karene',
  'Kenema',
  'Koinadugu',
  'Kono',
  'Moyamba',
  'Port Loko',
  'Pujehun',
  'Tonkolili',
] as const;

type Partner = Tables<'partners'>;

interface PartnerEditModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'create' | 'edit';
  partner?: Partner;
  // When true, a non-publisher of the partners domain (p2) is creating
  // the partner. The row gets publish_status='draft' + proposed_by stamped
  // so /admin/proposals can route it through review.
  proposalMode?: boolean;
  currentUserId?: string;
  onSaved: () => void;
}

const STATUSES = [
  'Active',
  'Exploratory',
  'TA Live',
  'TA Scoping',
  'Paused',
  'Needs validation',
  'Potential',
] as const;
const STAGES = ['Mapped', 'Engaged', 'Pitched', 'Committed', 'Active'] as const;
const ORG_TYPES = [
  '',
  'NGO',
  'Government',
  'Private',
  'Multilateral',
  'Academic',
  'Foundation',
  'Other',
] as const;

export function PartnerEditModal({
  open,
  onClose,
  mode,
  partner,
  proposalMode = false,
  currentUserId,
  onSaved,
}: PartnerEditModalProps) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [isTa, setIsTa] = useState(false);
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('Active');
  const [stage, setStage] = useState<string>('');
  const [lead, setLead] = useState('');
  const [focusAreas, setFocusAreas] = useState('');
  const [note, setNote] = useState('');
  const [sizeWeight, setSizeWeight] = useState(24);

  // New profile fields
  const [description, setDescription] = useState('');
  const [fundingUsd, setFundingUsd] = useState('');
  const [fundingLabel, setFundingLabel] = useState('');
  const [projectStart, setProjectStart] = useState('');
  const [projectEnd, setProjectEnd] = useState('');
  const [location, setLocation] = useState('');
  const [country, setCountry] = useState('');
  const [website, setWebsite] = useState('');
  const [orgType, setOrgType] = useState<(typeof ORG_TYPES)[number]>('');

  // Extras
  const [contactPerson, setContactPerson] = useState('');
  const [engagementIntensity, setEngagementIntensity] = useState<'' | 'high' | 'medium' | 'low'>('');
  const [riskFlag, setRiskFlag] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [driveFolderUrl, setDriveFolderUrl] = useState('');

  // Geographic coverage — Sierra Leone districts this partner works in.
  const [districts, setDistricts] = useState<string[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && partner) {
      setId(partner.id);
      setName(partner.name);
      setIsTa(partner.is_ta);
      setStatus(partner.status as (typeof STATUSES)[number]);
      setStage(partner.stage ?? '');
      setLead(partner.lead ?? '');
      setFocusAreas((partner.focus_areas ?? []).join(', '));
      setNote(partner.note ?? '');
      setSizeWeight(partner.size_weight ?? 24);
      setDescription(partner.description ?? '');
      setFundingUsd(partner.funding_size_usd != null ? String(partner.funding_size_usd) : '');
      setFundingLabel(partner.funding_size_label ?? '');
      setProjectStart(partner.project_start_date ?? '');
      setProjectEnd(partner.project_end_date ?? '');
      setLocation(partner.location ?? '');
      setCountry(partner.country ?? '');
      setWebsite(partner.website ?? '');
      setOrgType((partner.organization_type ?? '') as (typeof ORG_TYPES)[number]);
      setContactPerson(partner.contact_person ?? '');
      setEngagementIntensity((partner.engagement_intensity ?? '') as '' | 'high' | 'medium' | 'low');
      setRiskFlag(partner.risk_flag ?? '');
      setLogoUrl(partner.logo_url ?? '');
      setDriveFolderUrl(partner.drive_folder_url ?? '');
      setDistricts(partner.districts ?? []);
    } else {
      setId('');
      setName('');
      setIsTa(false);
      setStatus('Active');
      setStage('');
      setLead('');
      setFocusAreas('');
      setNote('');
      setSizeWeight(24);
      setDescription('');
      setFundingUsd('');
      setFundingLabel('');
      setProjectStart('');
      setProjectEnd('');
      setLocation('');
      setCountry('');
      setWebsite('');
      setOrgType('');
      setContactPerson('');
      setEngagementIntensity('');
      setRiskFlag('');
      setLogoUrl('');
      setDriveFolderUrl('');
      setDistricts([]);
    }
    setBusy(false);
    setError(null);
  }, [open, mode, partner]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!id.trim() || !name.trim()) {
      setError('ID and name are required.');
      return;
    }
    if (projectEnd && projectStart && projectEnd < projectStart) {
      setError('Project end date must be on or after the start date.');
      return;
    }
    const fundingUsdNum = fundingUsd.trim() ? Number(fundingUsd) : null;
    if (fundingUsd.trim() && (fundingUsdNum === null || !Number.isFinite(fundingUsdNum))) {
      setError('Funding size must be a number (USD).');
      return;
    }
    setBusy(true);
    setError(null);

    const payload = {
      id: id.trim(),
      name: name.trim(),
      is_ta: isTa,
      status,
      stage: stage || null,
      lead: lead.trim() || null,
      focus_areas: focusAreas
        .split(',')
        .map((f) => f.trim())
        .filter(Boolean),
      note: note.trim() || null,
      size_weight: Number.isFinite(sizeWeight) ? sizeWeight : 24,
      description: description.trim() || null,
      funding_size_usd: fundingUsdNum,
      funding_size_label: fundingLabel.trim() || null,
      project_start_date: projectStart || null,
      project_end_date: projectEnd || null,
      location: location.trim() || null,
      country: country.trim() || null,
      website: website.trim() || null,
      organization_type: orgType || null,
      contact_person: contactPerson.trim() || null,
      engagement_intensity: engagementIntensity || null,
      risk_flag: riskFlag.trim() || null,
      logo_url: logoUrl.trim() || null,
      drive_folder_url: driveFolderUrl.trim() || null,
      districts: districts.length > 0 ? districts : null,
    };

    let dbError;
    let newId: string | undefined;
    if (mode === 'create') {
      const insertPayload = proposalMode
        ? { ...payload, publish_status: 'draft' as const, proposed_by: currentUserId ?? null }
        : payload;
      const insertRes = await supabase
        .from('partners')
        .insert(insertPayload)
        .select('id')
        .maybeSingle();
      dbError = insertRes.error;
      newId = insertRes.data?.id;
    } else if (partner) {
      ({ error: dbError } = await supabase
        .from('partners')
        .update(payload)
        .eq('id', partner.id));
    }

    if (proposalMode && newId && !dbError) {
      void notifyProposers('partners', newId);
    }

    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
    onClose();
  }

  async function handleDelete() {
    if (!partner) return;
    if (
      !window.confirm(
        `Delete "${partner.name}"? This also removes any pipeline engagements that reference it. This cannot be undone.`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    const { error: dbError } = await supabase.from('partners').delete().eq('id', partner.id);
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
    onClose();
  }

  const isPropose = proposalMode && mode === 'create';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        isPropose
          ? 'Propose partner'
          : mode === 'create'
          ? 'New partner'
          : 'Edit partner'
      }
      subtitle={
        isPropose
          ? 'A partners publisher will review your suggestion before it lands on the directory.'
          : mode === 'create'
          ? 'Add a partner. The ID is a short slug (e.g. pa66) used for links.'
          : 'Update the partner profile. The ID is immutable so existing links stay stable.'
      }
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {isPropose && <ProposalBanner />}
        <Section title="Identity">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[120px_1fr]">
            <Field label="ID" required hint="Lowercase slug.">
              <input
                type="text"
                value={id}
                onChange={(e) => setId(e.target.value)}
                required
                disabled={mode === 'edit'}
                placeholder="pa66"
                className={`${inputClass} ${mode === 'edit' ? 'opacity-60' : ''}`}
              />
            </Field>
            <Field label="Name" required>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="Bill & Melinda Gates Foundation"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Status" required>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as (typeof STATUSES)[number])}
                required
                className={inputClass}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Stage">
              <select value={stage} onChange={(e) => setStage(e.target.value)} className={inputClass}>
                <option value="">—</option>
                {STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Organisation type">
              <select
                value={orgType}
                onChange={(e) => setOrgType(e.target.value as (typeof ORG_TYPES)[number])}
                className={inputClass}
              >
                {ORG_TYPES.map((t) => (
                  <option key={t || 'none'} value={t}>
                    {t || '—'}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field
            label="Drive folder"
            hint="Google Drive folder for proposals, MOUs, and presentations. Opens in a new tab."
          >
            <input
              type="url"
              value={driveFolderUrl}
              onChange={(e) => setDriveFolderUrl(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/…"
              className={inputClass}
            />
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_220px]">
            <Field label="Logo URL" hint="Square logo image. Shows on the dashboard cards.">
              <input
                type="url"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://example.org/logo.png"
                className={inputClass}
              />
            </Field>
            <Field
              label="Technical Assistance"
              hint="UNDP/UNIDO-style TA partners."
            >
              <label className="flex h-[42px] items-center gap-2 rounded-md border border-border bg-surface px-3">
                <input
                  type="checkbox"
                  checked={isTa}
                  onChange={(e) => setIsTa(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-accent"
                />
                <span className="text-[13px] text-text">TA, not direct funding</span>
              </label>
            </Field>
          </div>
        </Section>

        <Section title="Engagement">
          <Field label="What this partner is doing">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={textareaClass}
              rows={3}
              placeholder="e.g. Co-designing the next phase of the Digital Transformation Project, focused on DPI service rails for the digital ID stack."
            />
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Project start">
              <input
                type="date"
                value={projectStart}
                onChange={(e) => setProjectStart(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Project end" hint="Leave blank if ongoing.">
              <input
                type="date"
                value={projectEnd}
                onChange={(e) => setProjectEnd(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1fr]">
            <Field label="Funding size (USD)" hint="Numeric only. Leave blank if not applicable.">
              <input
                type="number"
                step="any"
                min="0"
                value={fundingUsd}
                onChange={(e) => setFundingUsd(e.target.value)}
                placeholder="500000"
                className={inputClass}
              />
            </Field>
            <Field
              label="Funding label"
              hint="Optional. Use when the amount is confidential or doesn't fit a single number."
            >
              <input
                type="text"
                value={fundingLabel}
                onChange={(e) => setFundingLabel(e.target.value)}
                placeholder="Multi-year framework"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1fr]">
            <Field label="Internal lead" hint="Person on our side running the relationship.">
              <input
                type="text"
                value={lead}
                onChange={(e) => setLead(e.target.value)}
                placeholder="Akwasi"
                className={inputClass}
              />
            </Field>
            <Field label="Counterpart contact" hint="Name, title, or email on their side.">
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="Jane Doe, Director, jane@example.org"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_1fr]">
            <Field label="Engagement intensity" hint="How active is this relationship?">
              <select
                value={engagementIntensity}
                onChange={(e) =>
                  setEngagementIntensity(e.target.value as '' | 'high' | 'medium' | 'low')
                }
                className={inputClass}
              >
                <option value="">—</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </Field>
            <Field
              label="Risk flag"
              hint="Optional note. If set, the partner card shows a warning chip."
            >
              <input
                type="text"
                value={riskFlag}
                onChange={(e) => setRiskFlag(e.target.value)}
                placeholder="e.g. Compliance review pending"
                className={inputClass}
              />
            </Field>
          </div>
        </Section>

        <Section title="Location and identity">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Location" hint="City, region, or project site.">
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Freetown"
                className={inputClass}
              />
            </Field>
            <Field label="Country">
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="Sierra Leone"
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Website">
            <input
              type="url"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://example.org"
              className={inputClass}
            />
          </Field>

          <Field
            label="Sierra Leone districts"
            hint="Where this partner operates. Drives the geographic coverage view."
          >
            <div className="flex flex-wrap gap-1.5">
              {SL_DISTRICTS.map((d) => {
                const active = districts.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() =>
                      setDistricts((prev) =>
                        prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
                      )
                    }
                    className={`rounded-full border px-3 py-1 font-mono text-[11px] transition-colors ${
                      active
                        ? 'border-accent bg-surface-2 text-accent'
                        : 'border-border-soft bg-surface text-text-2 hover:border-border hover:text-text'
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </Field>
        </Section>

        <Section title="Categorisation">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_140px]">
            <Field label="Funding categories" hint="Comma-separated. AI, DPG, DPI, Youth and Jobs, Infrastructure.">
              <input
                type="text"
                value={focusAreas}
                onChange={(e) => setFocusAreas(e.target.value)}
                placeholder="AI, DPI"
                className={inputClass}
              />
            </Field>
            <Field label="Node size" hint="Network graph radius.">
              <input
                type="number"
                value={sizeWeight}
                onChange={(e) => setSizeWeight(parseInt(e.target.value, 10))}
                min={10}
                max={50}
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Note" hint="Internal context for the team.">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={textareaClass}
              rows={2}
              placeholder="Anchor strategic partner. Three engagements in flight."
            />
          </Field>
        </Section>

        {mode === 'edit' && partner && (
          <StakeholdersSection partnerId={partner.id} />
        )}

        {mode === 'edit' && partner && (
          <MousSection partnerId={partner.id} />
        )}

        {mode === 'edit' && partner && (
          <DeliverablesSection partnerId={partner.id} />
        )}

        {mode === 'edit' && partner && (
          <MeetingsSection partnerId={partner.id} />
        )}

        {mode === 'edit' && partner && (
          <CommitmentsSection partnerId={partner.id} />
        )}

        {mode === 'edit' && partner && (
          <GrantCyclesSection partnerId={partner.id} />
        )}

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] leading-relaxed text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {mode === 'edit' && !proposalMode && (
              <Button type="button" variant="danger" onClick={handleDelete} disabled={busy}>
                Delete partner
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy
                ? 'Saving'
                : isPropose
                ? 'Submit for review'
                : mode === 'create'
                ? 'Create'
                : 'Save changes'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-md border border-border-soft p-4">
      <legend className="kicker text-accent">{title}</legend>
      {children}
    </fieldset>
  );
}

/*
  Money-flow tranches for a partner. Lives in its own self-contained sub-form
  so the parent partner-save doesn't fire when we add or update a commitment.
*/
function CommitmentsSection({ partnerId }: { partnerId: string }) {
  const [rows, setRows] = useState<Commitment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // New-tranche form state
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [status, setStatus] = useState<(typeof COMMITMENT_STATUSES)[number]>('committed');
  const [committedDate, setCommittedDate] = useState('');
  const [receivedDate, setReceivedDate] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('funding_commitments')
      .select('*')
      .eq('partner_id', partnerId)
      .order('committed_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (err) {
      setError(err.message);
      setLoading(false);
      return;
    }
    setRows((data ?? []) as Commitment[]);
    setLoading(false);
  }, [partnerId]);

  useEffect(() => {
    load();
  }, [load]);

  async function add() {
    if (!label.trim() || !amount.trim()) {
      setError('Label and amount are required.');
      return;
    }
    const amountNum = Number(amount);
    if (!Number.isFinite(amountNum) || amountNum < 0) {
      setError('Amount must be a non-negative number.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data: userResp } = await supabase.auth.getUser();
    const { error: insErr } = await supabase.from('funding_commitments').insert({
      partner_id: partnerId,
      label: label.trim(),
      amount_usd: amountNum,
      status,
      committed_date: committedDate || null,
      received_date: receivedDate || null,
      created_by: userResp.user?.id ?? null,
    });
    setBusy(false);
    if (insErr) {
      setError(insErr.message);
      return;
    }
    setLabel('');
    setAmount('');
    setStatus('committed');
    setCommittedDate('');
    setReceivedDate('');
    await load();
  }

  async function setRowStatus(id: string, newStatus: (typeof COMMITMENT_STATUSES)[number]) {
    setBusy(true);
    const patch: Partial<Commitment> = { status: newStatus };
    if (newStatus === 'received' && !rows.find((r) => r.id === id)?.received_date) {
      patch.received_date = format(new Date(), 'yyyy-MM-dd');
    }
    const { error: err } = await supabase
      .from('funding_commitments')
      .update(patch)
      .eq('id', id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  async function deleteRow(id: string) {
    if (!window.confirm('Delete this tranche? This cannot be undone.')) return;
    setBusy(true);
    const { error: err } = await supabase
      .from('funding_commitments')
      .delete()
      .eq('id', id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  const totals = rows.reduce(
    (acc, r) => {
      acc[r.status as keyof typeof acc] =
        (acc[r.status as keyof typeof acc] ?? 0) + Number(r.amount_usd);
      return acc;
    },
    { expected: 0, committed: 0, received: 0, spent: 0, cancelled: 0 } as Record<
      'expected' | 'committed' | 'received' | 'spent' | 'cancelled',
      number
    >,
  );

  return (
    <fieldset className="space-y-3 rounded-md border border-border-soft p-4">
      <legend className="kicker text-accent">Funding commitments</legend>
      <p className="text-[11.5px] leading-relaxed text-text-2">
        Track each tranche: expected → committed → received → spent. The
        partner card's money-flow strip reads from here.
      </p>

      {loading ? (
        <p className="font-mono text-[11px] text-muted">Loading…</p>
      ) : rows.length > 0 ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <TotalChip label="Committed" value={totals.committed} tone="text-accent" />
            <TotalChip label="Received" value={totals.received} tone="text-status-on-track" />
            <TotalChip label="Spent" value={totals.spent} tone="text-status-done" />
            <TotalChip label="Expected" value={totals.expected} tone="text-text-2" />
          </div>
          <ul className="space-y-1.5">
            {rows.map((r) => (
              <li key={r.id} className="grid grid-cols-[1fr_100px_120px_70px] items-center gap-2 rounded-md bg-surface-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-bold text-text">{r.label}</p>
                  {(r.committed_date || r.received_date) && (
                    <p className="font-mono text-[10.5px] text-muted">
                      {r.committed_date && `committed ${format(parseISO(r.committed_date), 'd MMM yyyy')}`}
                      {r.committed_date && r.received_date && ' · '}
                      {r.received_date && `received ${format(parseISO(r.received_date), 'd MMM yyyy')}`}
                    </p>
                  )}
                </div>
                <p className="font-mono text-[13px] font-bold tabular-nums text-text">
                  {formatUsdShort(Number(r.amount_usd))}
                </p>
                <select
                  value={r.status}
                  onChange={(e) =>
                    setRowStatus(r.id, e.target.value as (typeof COMMITMENT_STATUSES)[number])
                  }
                  disabled={busy}
                  className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2"
                >
                  {COMMITMENT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => deleteRow(r.id)}
                  disabled={busy}
                  className="kicker text-muted transition-colors hover:text-status-blocked"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="font-mono text-[11px] text-muted">No tranches logged yet.</p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.5fr_120px_140px_140px_140px_auto]">
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Tranche label (e.g. Phase 2 grant)"
          className={inputClass}
        />
        <input
          type="number"
          min="0"
          step="any"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount USD"
          className={inputClass}
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as (typeof COMMITMENT_STATUSES)[number])}
          className={inputClass}
        >
          {COMMITMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={committedDate}
          onChange={(e) => setCommittedDate(e.target.value)}
          placeholder="Committed date"
          className={inputClass}
        />
        <input
          type="date"
          value={receivedDate}
          onChange={(e) => setReceivedDate(e.target.value)}
          placeholder="Received date"
          className={inputClass}
        />
        <Button type="button" onClick={add} disabled={busy}>
          {busy ? 'Adding' : '+ Add'}
        </Button>
      </div>

      {error && (
        <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12px] text-status-blocked">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function TotalChip({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-md border border-border-soft bg-surface-2 px-3 py-2">
      <p className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted">{label}</p>
      <p className={`text-[15px] font-bold tabular-nums ${tone}`}>{formatUsdShort(value)}</p>
    </div>
  );
}

function formatUsdShort(value: number): string {
  if (!value) return '$0';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}k`;
  return `$${value.toFixed(0)}`;
}

/*
  Grant cycles per partner. Application open / close / decision dates.
  Surfaces on the /calendar page with its own colour, and on the funder
  card via "next cycle closes in X days" once we wire that.
*/
function GrantCyclesSection({ partnerId }: { partnerId: string }) {
  const [rows, setRows] = useState<GrantCycle[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [applicationOpen, setApplicationOpen] = useState('');
  const [applicationClose, setApplicationClose] = useState('');
  const [decisionDate, setDecisionDate] = useState('');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('grant_cycles')
      .select('*')
      .eq('partner_id', partnerId)
      .order('application_close', { ascending: true });
    if (err) {
      setError(err.message);
      setLoading(false);
      return;
    }
    setRows((data ?? []) as GrantCycle[]);
    setLoading(false);
  }, [partnerId]);

  useEffect(() => {
    load();
  }, [load]);

  async function add() {
    if (!name.trim() || !applicationClose) {
      setError('Cycle name and application-close date are required.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: insErr } = await supabase.from('grant_cycles').insert({
      partner_id: partnerId,
      name: name.trim(),
      application_open: applicationOpen || null,
      application_close: applicationClose,
      decision_date: decisionDate || null,
      notes: notes.trim() || null,
    });
    setBusy(false);
    if (insErr) {
      setError(insErr.message);
      return;
    }
    setName('');
    setApplicationOpen('');
    setApplicationClose('');
    setDecisionDate('');
    setNotes('');
    await load();
  }

  async function deleteRow(id: string) {
    if (!window.confirm('Delete this grant cycle?')) return;
    setBusy(true);
    const { error: err } = await supabase.from('grant_cycles').delete().eq('id', id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  return (
    <fieldset className="space-y-3 rounded-md border border-border-soft p-4">
      <legend className="kicker text-accent">Grant cycles</legend>
      <p className="text-[11.5px] leading-relaxed text-text-2">
        Application windows for this funder. Each row appears on{' '}
        <a href="/calendar" className="text-accent hover:underline">/calendar</a>{' '}
        as an event so the team never misses a deadline.
      </p>

      {loading ? (
        <p className="font-mono text-[11px] text-muted">Loading…</p>
      ) : rows.length > 0 ? (
        <ul className="space-y-1.5">
          {rows.map((c) => {
            const close = parseISO(c.application_close);
            const daysOut = Math.ceil((close.getTime() - Date.now()) / 86_400_000);
            const overdue = daysOut < 0;
            return (
              <li
                key={c.id}
                className={`grid grid-cols-[1fr_120px_100px_70px] items-center gap-2 rounded-md bg-surface-2 px-3 py-2 ${overdue ? 'opacity-60' : ''}`}
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-bold text-text">{c.name}</p>
                  <p className="font-mono text-[10.5px] text-muted">
                    {c.application_open && `opens ${format(parseISO(c.application_open), 'd MMM yyyy')} · `}
                    closes {format(close, 'd MMM yyyy')}
                    {c.decision_date && ` · decision ${format(parseISO(c.decision_date), 'd MMM')}`}
                  </p>
                </div>
                <p className="font-mono text-[11.5px] text-text-2">
                  {overdue ? 'closed' : daysOut === 0 ? 'today' : `in ${daysOut}d`}
                </p>
                {c.notes ? (
                  <p
                    className="truncate font-mono text-[10.5px] text-text-2"
                    title={c.notes}
                  >
                    {c.notes}
                  </p>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => deleteRow(c.id)}
                  disabled={busy}
                  className="kicker text-muted transition-colors hover:text-status-blocked"
                >
                  Delete
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="font-mono text-[11px] text-muted">No grant cycles logged yet.</p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.5fr_140px_140px_140px_auto]">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Cycle name (e.g. Mastercard EdTech Spring 2027)"
          className={inputClass}
        />
        <input
          type="date"
          value={applicationOpen}
          onChange={(e) => setApplicationOpen(e.target.value)}
          placeholder="Opens"
          className={inputClass}
        />
        <input
          type="date"
          value={applicationClose}
          onChange={(e) => setApplicationClose(e.target.value)}
          placeholder="Closes"
          className={inputClass}
        />
        <input
          type="date"
          value={decisionDate}
          onChange={(e) => setDecisionDate(e.target.value)}
          placeholder="Decision"
          className={inputClass}
        />
        <Button type="button" onClick={add} disabled={busy}>
          {busy ? 'Adding' : '+ Add'}
        </Button>
      </div>
      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes (optional)"
        className={inputClass}
      />

      {error && (
        <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12px] text-status-blocked">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/*
  Stakeholder map — named contacts on the partner side, tagged by role so the
  team knows who actually moves things. Champion vs decision-maker vs
  operational makes a huge difference when escalation is needed.
*/
function StakeholdersSection({ partnerId }: { partnerId: string }) {
  const [rows, setRows] = useState<Stakeholder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [role, setRole] = useState<(typeof STAKEHOLDER_ROLES)[number]>('operational');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('partner_stakeholders')
      .select('*')
      .eq('partner_id', partnerId)
      .order('role', { ascending: true })
      .order('name', { ascending: true });
    if (err) {
      setError(err.message);
      setLoading(false);
      return;
    }
    setRows((data ?? []) as Stakeholder[]);
    setLoading(false);
  }, [partnerId]);

  useEffect(() => {
    load();
  }, [load]);

  async function add() {
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: insErr } = await supabase.from('partner_stakeholders').insert({
      partner_id: partnerId,
      name: name.trim(),
      title: title.trim() || null,
      role,
      email: email.trim() || null,
      phone: phone.trim() || null,
      notes: notes.trim() || null,
    });
    setBusy(false);
    if (insErr) {
      setError(insErr.message);
      return;
    }
    setName('');
    setTitle('');
    setRole('operational');
    setEmail('');
    setPhone('');
    setNotes('');
    await load();
  }

  async function setRowRole(id: string, newRole: (typeof STAKEHOLDER_ROLES)[number]) {
    setBusy(true);
    const { error: err } = await supabase
      .from('partner_stakeholders')
      .update({ role: newRole })
      .eq('id', id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  async function deleteRow(id: string) {
    if (!window.confirm('Remove this contact?')) return;
    setBusy(true);
    const { error: err } = await supabase
      .from('partner_stakeholders')
      .delete()
      .eq('id', id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  // Group rows by role for the display.
  const byRole = rows.reduce(
    (acc, r) => {
      const key = r.role as (typeof STAKEHOLDER_ROLES)[number];
      (acc[key] ??= []).push(r);
      return acc;
    },
    {} as Record<(typeof STAKEHOLDER_ROLES)[number], Stakeholder[]>,
  );

  return (
    <fieldset className="space-y-3 rounded-md border border-border-soft p-4">
      <legend className="kicker text-accent">Stakeholder map</legend>
      <p className="text-[11.5px] leading-relaxed text-text-2">
        Who actually moves things on their side. Tag each contact by role —
        the team uses this to escalate or unblock.
      </p>

      {loading ? (
        <p className="font-mono text-[11px] text-muted">Loading…</p>
      ) : rows.length > 0 ? (
        <div className="space-y-3">
          {STAKEHOLDER_ROLES.map((r) => {
            const list = byRole[r];
            if (!list || list.length === 0) return null;
            return (
              <div key={r}>
                <p className="kicker mb-1 text-text-2">{STAKEHOLDER_ROLE_LABELS[r]}</p>
                <ul className="space-y-1.5">
                  {list.map((s) => (
                    <li
                      key={s.id}
                      className="grid grid-cols-[1fr_140px_120px_70px] items-center gap-2 rounded-md bg-surface-2 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-bold text-text">{s.name}</p>
                        {(s.title || s.email || s.phone) && (
                          <p className="truncate font-mono text-[10.5px] text-muted">
                            {[s.title, s.email, s.phone].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                      {s.notes ? (
                        <p
                          className="truncate font-mono text-[10.5px] text-text-2"
                          title={s.notes}
                        >
                          {s.notes}
                        </p>
                      ) : (
                        <span />
                      )}
                      <select
                        value={s.role}
                        onChange={(e) =>
                          setRowRole(s.id, e.target.value as (typeof STAKEHOLDER_ROLES)[number])
                        }
                        disabled={busy}
                        className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2"
                      >
                        {STAKEHOLDER_ROLES.map((opt) => (
                          <option key={opt} value={opt}>
                            {STAKEHOLDER_ROLE_LABELS[opt]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => deleteRow(s.id)}
                        disabled={busy}
                        className="kicker text-muted transition-colors hover:text-status-blocked"
                      >
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="font-mono text-[11px] text-muted">No contacts logged yet.</p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.2fr_1fr_140px_auto]">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name"
          className={inputClass}
        />
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title"
          className={inputClass}
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as (typeof STAKEHOLDER_ROLES)[number])}
          className={inputClass}
        >
          {STAKEHOLDER_ROLES.map((r) => (
            <option key={r} value={r}>
              {STAKEHOLDER_ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        <Button type="button" onClick={add} disabled={busy}>
          {busy ? 'Adding' : '+ Add'}
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email (optional)"
          className={inputClass}
        />
        <input
          type="text"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone (optional)"
          className={inputClass}
        />
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notes (optional)"
          className={inputClass}
        />
      </div>

      {error && (
        <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12px] text-status-blocked">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/*
  MoU lifecycle — draft → negotiating → signed → active → expired → terminated.
  Captures signed/start/end/renewal dates and a link to the document. The
  renewal date drives the "MoU expiring in N days" alert chip on the
  partner card once we wire it.
*/
function MousSection({ partnerId }: { partnerId: string }) {
  const [rows, setRows] = useState<Mou[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<(typeof MOU_STATUSES)[number]>('draft');
  const [signedDate, setSignedDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [renewalDate, setRenewalDate] = useState('');
  const [amountUsd, setAmountUsd] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [keyClauses, setKeyClauses] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('partner_mous')
      .select('*')
      .eq('partner_id', partnerId)
      .order('signed_date', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });
    if (err) {
      setError(err.message);
      setLoading(false);
      return;
    }
    setRows((data ?? []) as Mou[]);
    setLoading(false);
  }, [partnerId]);

  useEffect(() => {
    load();
  }, [load]);

  async function add() {
    if (!title.trim()) {
      setError('MoU title is required.');
      return;
    }
    const amountNum = amountUsd.trim() ? Number(amountUsd) : null;
    if (amountUsd.trim() && (amountNum === null || !Number.isFinite(amountNum))) {
      setError('Amount must be a number (USD).');
      return;
    }
    if (endDate && startDate && endDate < startDate) {
      setError('End date must be on or after the start date.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data: userResp } = await supabase.auth.getUser();
    const { error: insErr } = await supabase.from('partner_mous').insert({
      partner_id: partnerId,
      title: title.trim(),
      status,
      signed_date: signedDate || null,
      start_date: startDate || null,
      end_date: endDate || null,
      renewal_date: renewalDate || null,
      amount_usd: amountNum,
      document_url: documentUrl.trim() || null,
      key_clauses: keyClauses.trim() || null,
      created_by: userResp.user?.id ?? null,
    });
    setBusy(false);
    if (insErr) {
      setError(insErr.message);
      return;
    }
    setTitle('');
    setStatus('draft');
    setSignedDate('');
    setStartDate('');
    setEndDate('');
    setRenewalDate('');
    setAmountUsd('');
    setDocumentUrl('');
    setKeyClauses('');
    await load();
  }

  async function setRowStatus(id: string, newStatus: (typeof MOU_STATUSES)[number]) {
    setBusy(true);
    const { error: err } = await supabase
      .from('partner_mous')
      .update({ status: newStatus })
      .eq('id', id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  async function deleteRow(id: string) {
    if (!window.confirm('Delete this MoU record? The document itself is not affected.')) return;
    setBusy(true);
    const { error: err } = await supabase.from('partner_mous').delete().eq('id', id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  return (
    <fieldset className="space-y-3 rounded-md border border-border-soft p-4">
      <legend className="kicker text-accent">MoUs &amp; agreements</legend>
      <p className="text-[11.5px] leading-relaxed text-text-2">
        Lifecycle: draft → negotiating → signed → active → expired →
        terminated. Renewal dates surface as "expiring soon" alerts.
      </p>

      {loading ? (
        <p className="font-mono text-[11px] text-muted">Loading…</p>
      ) : rows.length > 0 ? (
        <ul className="space-y-1.5">
          {rows.map((m) => {
            const renewal = m.renewal_date ? parseISO(m.renewal_date) : null;
            const daysToRenewal = renewal
              ? Math.ceil((renewal.getTime() - Date.now()) / 86_400_000)
              : null;
            const renewalChip =
              daysToRenewal === null
                ? null
                : daysToRenewal < 0
                  ? { label: `expired ${-daysToRenewal}d`, tone: 'text-status-blocked' }
                  : daysToRenewal <= 30
                    ? { label: `renews in ${daysToRenewal}d`, tone: 'text-status-warning' }
                    : { label: `renews in ${daysToRenewal}d`, tone: 'text-text-2' };
            return (
              <li
                key={m.id}
                className="grid grid-cols-[1fr_140px_120px_70px] items-center gap-2 rounded-md bg-surface-2 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-bold text-text">{m.title}</p>
                  <p className="font-mono text-[10.5px] text-muted">
                    {m.signed_date && `signed ${format(parseISO(m.signed_date), 'd MMM yyyy')}`}
                    {m.signed_date && m.end_date && ' · '}
                    {m.end_date && `expires ${format(parseISO(m.end_date), 'd MMM yyyy')}`}
                    {(m.signed_date || m.end_date) && m.amount_usd != null && ' · '}
                    {m.amount_usd != null && formatUsdShort(Number(m.amount_usd))}
                  </p>
                  {(m.document_url || renewalChip) && (
                    <p className="font-mono text-[10.5px]">
                      {m.document_url && (
                        <a
                          href={m.document_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-accent hover:underline"
                        >
                          Document ↗
                        </a>
                      )}
                      {m.document_url && renewalChip && (
                        <span className="text-muted"> · </span>
                      )}
                      {renewalChip && <span className={renewalChip.tone}>{renewalChip.label}</span>}
                    </p>
                  )}
                </div>
                <select
                  value={m.status}
                  onChange={(e) =>
                    setRowStatus(m.id, e.target.value as (typeof MOU_STATUSES)[number])
                  }
                  disabled={busy}
                  className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2"
                >
                  {MOU_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {m.key_clauses ? (
                  <p
                    className="truncate font-mono text-[10.5px] text-text-2"
                    title={m.key_clauses}
                  >
                    {m.key_clauses}
                  </p>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => deleteRow(m.id)}
                  disabled={busy}
                  className="kicker text-muted transition-colors hover:text-status-blocked"
                >
                  Delete
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="font-mono text-[11px] text-muted">No MoUs logged yet.</p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.5fr_140px_140px_auto]">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="MoU title (e.g. Phase 2 framework agreement)"
          className={inputClass}
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as (typeof MOU_STATUSES)[number])}
          className={inputClass}
        >
          {MOU_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <input
          type="number"
          step="any"
          min="0"
          value={amountUsd}
          onChange={(e) => setAmountUsd(e.target.value)}
          placeholder="Amount USD"
          className={inputClass}
        />
        <Button type="button" onClick={add} disabled={busy}>
          {busy ? 'Adding' : '+ Add'}
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
        <input
          type="date"
          value={signedDate}
          onChange={(e) => setSignedDate(e.target.value)}
          placeholder="Signed"
          className={inputClass}
        />
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          placeholder="Starts"
          className={inputClass}
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          placeholder="Ends"
          className={inputClass}
        />
        <input
          type="date"
          value={renewalDate}
          onChange={(e) => setRenewalDate(e.target.value)}
          placeholder="Renewal"
          className={inputClass}
        />
      </div>
      <input
        type="url"
        value={documentUrl}
        onChange={(e) => setDocumentUrl(e.target.value)}
        placeholder="Document URL (Drive, DocuSign, etc.)"
        className={inputClass}
      />
      <input
        type="text"
        value={keyClauses}
        onChange={(e) => setKeyClauses(e.target.value)}
        placeholder="Key clauses (optional, short summary)"
        className={inputClass}
      />

      {error && (
        <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12px] text-status-blocked">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/*
  Engagement log — running record of meetings, calls, emails, workshops, and
  site visits with this partner. The last-touch timestamp drives the partner
  health chip ("last contact 5 weeks ago").
*/
function MeetingsSection({ partnerId }: { partnerId: string }) {
  const [rows, setRows] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [occurredAt, setOccurredAt] = useState(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const [kind, setKind] = useState<(typeof MEETING_KINDS)[number]>('meeting');
  const [attendees, setAttendees] = useState('');
  const [summary, setSummary] = useState('');
  const [outcomes, setOutcomes] = useState('');
  const [actionItems, setActionItems] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('partner_meetings')
      .select('*')
      .eq('partner_id', partnerId)
      .order('occurred_at', { ascending: false })
      .limit(15);
    if (err) {
      setError(err.message);
      setLoading(false);
      return;
    }
    setRows((data ?? []) as Meeting[]);
    setLoading(false);
  }, [partnerId]);

  useEffect(() => {
    load();
  }, [load]);

  async function add() {
    if (!summary.trim()) {
      setError('Summary is required.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data: userResp } = await supabase.auth.getUser();
    const { error: insErr } = await supabase.from('partner_meetings').insert({
      partner_id: partnerId,
      occurred_at: occurredAt ? new Date(occurredAt).toISOString() : new Date().toISOString(),
      kind,
      attendees: attendees.trim() || null,
      summary: summary.trim(),
      outcomes: outcomes.trim() || null,
      action_items: actionItems.trim() || null,
      logged_by: userResp.user?.id ?? null,
    });
    setBusy(false);
    if (insErr) {
      setError(insErr.message);
      return;
    }
    setOccurredAt(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
    setKind('meeting');
    setAttendees('');
    setSummary('');
    setOutcomes('');
    setActionItems('');
    await load();
  }

  async function deleteRow(id: string) {
    if (!window.confirm('Delete this log entry?')) return;
    setBusy(true);
    const { error: err } = await supabase.from('partner_meetings').delete().eq('id', id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  return (
    <fieldset className="space-y-3 rounded-md border border-border-soft p-4">
      <legend className="kicker text-accent">Engagement log</legend>
      <p className="text-[11.5px] leading-relaxed text-text-2">
        Running record of touchpoints — meetings, calls, emails, workshops,
        site visits. The most recent timestamp drives the partner's health
        chip on the dashboard.
      </p>

      {loading ? (
        <p className="font-mono text-[11px] text-muted">Loading…</p>
      ) : rows.length > 0 ? (
        <ul className="space-y-1.5">
          {rows.map((m) => (
            <li key={m.id} className="rounded-md bg-surface-2 px-3 py-2">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[13px] font-bold text-text">
                  <span className="kicker mr-2 text-accent">
                    {MEETING_KIND_LABELS[m.kind as (typeof MEETING_KINDS)[number]] ?? m.kind}
                  </span>
                  {m.summary}
                </p>
                <p className="shrink-0 font-mono text-[10.5px] text-muted">
                  {format(parseISO(m.occurred_at), 'd MMM yyyy · HH:mm')}
                </p>
              </div>
              {(m.attendees || m.outcomes || m.action_items) && (
                <div className="mt-1 space-y-0.5 font-mono text-[10.5px] text-text-2">
                  {m.attendees && (
                    <p>
                      <span className="text-muted">attendees: </span>
                      {m.attendees}
                    </p>
                  )}
                  {m.outcomes && (
                    <p>
                      <span className="text-muted">outcomes: </span>
                      {m.outcomes}
                    </p>
                  )}
                  {m.action_items && (
                    <p>
                      <span className="text-muted">actions: </span>
                      {m.action_items}
                    </p>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => deleteRow(m.id)}
                disabled={busy}
                className="kicker mt-1 text-muted transition-colors hover:text-status-blocked"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="font-mono text-[11px] text-muted">No touchpoints logged yet.</p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[200px_140px_1fr_auto]">
        <input
          type="datetime-local"
          value={occurredAt}
          onChange={(e) => setOccurredAt(e.target.value)}
          className={inputClass}
        />
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as (typeof MEETING_KINDS)[number])}
          className={inputClass}
        >
          {MEETING_KINDS.map((k) => (
            <option key={k} value={k}>
              {MEETING_KIND_LABELS[k]}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={attendees}
          onChange={(e) => setAttendees(e.target.value)}
          placeholder="Attendees (optional)"
          className={inputClass}
        />
        <Button type="button" onClick={add} disabled={busy}>
          {busy ? 'Logging' : '+ Log'}
        </Button>
      </div>
      <textarea
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
        rows={2}
        placeholder="Summary — what happened, what was discussed."
        className={textareaClass}
      />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <textarea
          value={outcomes}
          onChange={(e) => setOutcomes(e.target.value)}
          rows={2}
          placeholder="Outcomes (optional)"
          className={textareaClass}
        />
        <textarea
          value={actionItems}
          onChange={(e) => setActionItems(e.target.value)}
          rows={2}
          placeholder="Action items (optional)"
          className={textareaClass}
        />
      </div>

      {error && (
        <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12px] text-status-blocked">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/*
  Bidirectional commitment tracker. Each row is something owed by us or by
  them — separates "what we owe the partner" from "what they owe us" so the
  next-step is always visible. Status: pending / in_progress / completed /
  overdue / cancelled.
*/
function DeliverablesSection({ partnerId }: { partnerId: string }) {
  const [rows, setRows] = useState<Deliverable[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState('');
  const [owedBy, setOwedBy] = useState<'us' | 'partner'>('partner');
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<(typeof DELIVERABLE_STATUSES)[number]>('pending');
  const [description, setDescription] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('partner_deliverables')
      .select('*')
      .eq('partner_id', partnerId)
      .order('status', { ascending: true })
      .order('due_date', { ascending: true, nullsFirst: false });
    if (err) {
      setError(err.message);
      setLoading(false);
      return;
    }
    setRows((data ?? []) as Deliverable[]);
    setLoading(false);
  }, [partnerId]);

  useEffect(() => {
    load();
  }, [load]);

  async function add() {
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data: userResp } = await supabase.auth.getUser();
    const { error: insErr } = await supabase.from('partner_deliverables').insert({
      partner_id: partnerId,
      title: title.trim(),
      description: description.trim() || null,
      owed_by: owedBy,
      due_date: dueDate || null,
      status,
      created_by: userResp.user?.id ?? null,
    });
    setBusy(false);
    if (insErr) {
      setError(insErr.message);
      return;
    }
    setTitle('');
    setOwedBy('partner');
    setDueDate('');
    setStatus('pending');
    setDescription('');
    await load();
  }

  async function setRowStatus(id: string, newStatus: (typeof DELIVERABLE_STATUSES)[number]) {
    setBusy(true);
    const patch: Partial<Deliverable> = { status: newStatus };
    if (newStatus === 'completed') {
      patch.completed_at = new Date().toISOString();
    } else {
      // Reset completed_at when status moves back away from completed.
      patch.completed_at = null;
    }
    const { error: err } = await supabase
      .from('partner_deliverables')
      .update(patch)
      .eq('id', id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  async function deleteRow(id: string) {
    if (!window.confirm('Delete this deliverable?')) return;
    setBusy(true);
    const { error: err } = await supabase
      .from('partner_deliverables')
      .delete()
      .eq('id', id);
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  const usOwes = rows.filter((r) => r.owed_by === 'us');
  const theyOwe = rows.filter((r) => r.owed_by === 'partner');

  return (
    <fieldset className="space-y-3 rounded-md border border-border-soft p-4">
      <legend className="kicker text-accent">Deliverables</legend>
      <p className="text-[11.5px] leading-relaxed text-text-2">
        Bidirectional commitment tracker. Separate what we owe the partner
        from what they owe us — the next-step is always visible.
      </p>

      {loading ? (
        <p className="font-mono text-[11px] text-muted">Loading…</p>
      ) : rows.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DeliverableColumn
            heading="We owe them"
            rows={usOwes}
            busy={busy}
            onStatus={setRowStatus}
            onDelete={deleteRow}
          />
          <DeliverableColumn
            heading="They owe us"
            rows={theyOwe}
            busy={busy}
            onStatus={setRowStatus}
            onDelete={deleteRow}
          />
        </div>
      ) : (
        <p className="font-mono text-[11px] text-muted">No deliverables tracked yet.</p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.5fr_120px_140px_140px_auto]">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title (e.g. Submit Phase 2 budget)"
          className={inputClass}
        />
        <select
          value={owedBy}
          onChange={(e) => setOwedBy(e.target.value as 'us' | 'partner')}
          className={inputClass}
        >
          <option value="partner">They owe us</option>
          <option value="us">We owe them</option>
        </select>
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className={inputClass}
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as (typeof DELIVERABLE_STATUSES)[number])}
          className={inputClass}
        >
          {DELIVERABLE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replace('_', ' ')}
            </option>
          ))}
        </select>
        <Button type="button" onClick={add} disabled={busy}>
          {busy ? 'Adding' : '+ Add'}
        </Button>
      </div>
      <input
        type="text"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Description (optional)"
        className={inputClass}
      />

      {error && (
        <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12px] text-status-blocked">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function DeliverableColumn({
  heading,
  rows,
  busy,
  onStatus,
  onDelete,
}: {
  heading: string;
  rows: Deliverable[];
  busy: boolean;
  onStatus: (id: string, status: (typeof DELIVERABLE_STATUSES)[number]) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="rounded-md border border-border-soft bg-surface-2 p-3">
      <p className="kicker mb-2 text-text-2">{heading}</p>
      {rows.length === 0 ? (
        <p className="font-mono text-[11px] text-muted">—</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((r) => {
            const due = r.due_date ? parseISO(r.due_date) : null;
            const daysOut = due
              ? Math.ceil((due.getTime() - Date.now()) / 86_400_000)
              : null;
            const tone =
              r.status === 'completed'
                ? 'text-status-done line-through opacity-60'
                : r.status === 'cancelled'
                  ? 'text-muted line-through opacity-60'
                  : daysOut !== null && daysOut < 0
                    ? 'text-status-blocked'
                    : daysOut !== null && daysOut <= 7
                      ? 'text-status-warning'
                      : 'text-text';
            return (
              <li key={r.id} className="space-y-1 rounded-md bg-surface px-2.5 py-2">
                <p className={`text-[12.5px] font-semibold ${tone}`}>{r.title}</p>
                {r.description && (
                  <p className="font-mono text-[10.5px] text-text-2">{r.description}</p>
                )}
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-[10.5px] text-muted">
                    {due
                      ? `${format(due, 'd MMM yyyy')}${
                          daysOut !== null && r.status !== 'completed' && r.status !== 'cancelled'
                            ? ` · ${
                                daysOut < 0
                                  ? `${-daysOut}d overdue`
                                  : daysOut === 0
                                    ? 'today'
                                    : `in ${daysOut}d`
                              }`
                            : ''
                        }`
                      : 'no due date'}
                  </p>
                  <div className="flex items-center gap-1">
                    <select
                      value={r.status}
                      onChange={(e) =>
                        onStatus(r.id, e.target.value as (typeof DELIVERABLE_STATUSES)[number])
                      }
                      disabled={busy}
                      className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-2"
                    >
                      {DELIVERABLE_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s.replace('_', ' ')}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onDelete(r.id)}
                      disabled={busy}
                      className="kicker text-muted transition-colors hover:text-status-blocked"
                    >
                      ×
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
