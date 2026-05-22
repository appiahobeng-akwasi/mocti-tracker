import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Modal, Field, Button, inputClass, textareaClass } from './Modal';

type Partner = Tables<'partners'>;

interface PartnerEditModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'create' | 'edit';
  partner?: Partner;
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

export function PartnerEditModal({ open, onClose, mode, partner, onSaved }: PartnerEditModalProps) {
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
    };

    let dbError;
    if (mode === 'create') {
      ({ error: dbError } = await supabase.from('partners').insert(payload));
    } else if (partner) {
      ({ error: dbError } = await supabase
        .from('partners')
        .update(payload)
        .eq('id', partner.id));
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'create' ? 'New partner' : 'Edit partner'}
      subtitle={
        mode === 'create'
          ? 'Add a partner. The ID is a short slug (e.g. pa66) used for links.'
          : 'Update the partner profile. The ID is immutable so existing links stay stable.'
      }
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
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

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] leading-relaxed text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {mode === 'edit' && (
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
              {busy ? 'Saving' : mode === 'create' ? 'Create' : 'Save changes'}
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
