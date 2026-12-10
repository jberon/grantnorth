import { useState, type FormEvent } from 'react';
import {
  ProjectInputSector, ProjectInputStatus, StateGrantInputStatus,
  type Project, type ProjectInput, type Opportunity, type StateGrantInput, type MunicipalityInput, type Municipality,
} from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Field } from '@/components/common';
import { US_STATES, toNumOrNull } from '@/lib/format';

function FormError({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return <p role="alert" className="rounded-sm border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" data-testid="text-form-error">{msg}</p>;
}

function StateSelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} data-testid={`select-${id}`}><SelectValue placeholder="Select state" /></SelectTrigger>
      <SelectContent className="max-h-72">{US_STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/* ---------------- Project ---------------- */

export function ProjectForm({ initial, pending, serverError, onSubmit, onCancel, submitLabel }: {
  initial?: Project; pending: boolean; serverError: string | null; onSubmit: (d: ProjectInput) => void; onCancel: () => void; submitLabel: string;
}) {
  const [f, setF] = useState({
    title: initial?.title ?? '', description: initial?.description ?? '',
    sector: (initial?.sector ?? 'Infrastructure') as ProjectInput['sector'],
    status: (initial?.status ?? 'Planning') as ProjectInput['status'],
    budget: initial ? String(initial.budget) : '', fundingRequired: initial ? String(initial.fundingRequired) : '',
    matchAvailable: initial ? String(initial.matchAvailable) : '', location: initial?.location ?? '',
    timeline: initial?.timeline ?? '', startDate: initial?.startDate ?? '', endDate: initial?.endDate ?? '',
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (f.title.trim().length < 2) return setErr('Project title must be at least 2 characters.');
    const parsed = [f.budget, f.fundingRequired, f.matchAvailable].map(toNumOrNull);
    if (parsed.some((n) => n === null)) return setErr('Enter all three financial amounts. Use 0 only when you know the amount is zero; blank or invalid amounts will not be saved as zero.');
    const nums = parsed as number[];
    if (nums.some((n) => n < 0)) return setErr('Amounts cannot be negative.');
    if (nums.some((n) => Number(n.toFixed(2)) !== n)) return setErr('Use no more than two decimal places for financial amounts.');
    if (f.startDate && f.endDate && f.endDate < f.startDate) return setErr('End date must be on or after the start date.');
    setErr(null);
    onSubmit({
      title: f.title.trim(), description: f.description, sector: f.sector, status: f.status,
      budget: nums[0], fundingRequired: nums[1], matchAvailable: nums[2],
      location: f.location, timeline: f.timeline, startDate: f.startDate || null, endDate: f.endDate || null,
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <FormError msg={err ?? serverError} />
      <Field label="Project title" htmlFor="p-title"><Input id="p-title" value={f.title} onChange={(e) => set('title')(e.target.value)} maxLength={200} required data-testid="input-project-title" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Sector" htmlFor="p-sector">
          <Select value={f.sector} onValueChange={set('sector')}>
            <SelectTrigger id="p-sector" data-testid="select-project-sector"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.values(ProjectInputSector).map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="Status" htmlFor="p-status">
          <Select value={f.status} onValueChange={set('status')}>
            <SelectTrigger id="p-status" data-testid="select-project-status"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.values(ProjectInputStatus).map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
      </div>
      <Field label="Description" htmlFor="p-desc" hint="Scope, need, and community benefit. Used later to assess fit with opportunities.">
        <Textarea id="p-desc" rows={4} value={f.description} onChange={(e) => set('description')(e.target.value)} maxLength={20000} data-testid="input-project-description" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Total budget (USD)" htmlFor="p-budget"><Input id="p-budget" inputMode="decimal" value={f.budget} onChange={(e) => set('budget')(e.target.value)} placeholder="0" data-testid="input-project-budget" /></Field>
        <Field label="Funding required" htmlFor="p-fr"><Input id="p-fr" inputMode="decimal" value={f.fundingRequired} onChange={(e) => set('fundingRequired')(e.target.value)} placeholder="0" data-testid="input-project-funding" /></Field>
        <Field label="Local match available" htmlFor="p-match"><Input id="p-match" inputMode="decimal" value={f.matchAvailable} onChange={(e) => set('matchAvailable')(e.target.value)} placeholder="0" data-testid="input-project-match" /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Location" htmlFor="p-loc"><Input id="p-loc" value={f.location} onChange={(e) => set('location')(e.target.value)} maxLength={500} data-testid="input-project-location" /></Field>
        <Field label="Timeline summary" htmlFor="p-tl"><Input id="p-tl" value={f.timeline} onChange={(e) => set('timeline')(e.target.value)} maxLength={2000} placeholder="Planned phases and dates" data-testid="input-project-timeline" /></Field>
        <Field label="Start date" htmlFor="p-start"><Input id="p-start" type="date" value={f.startDate} onChange={(e) => set('startDate')(e.target.value)} data-testid="input-project-start" /></Field>
        <Field label="End date" htmlFor="p-end"><Input id="p-end" type="date" value={f.endDate} onChange={(e) => set('endDate')(e.target.value)} data-testid="input-project-end" /></Field>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} data-testid="button-cancel-project">Cancel</Button>
        <Button type="submit" disabled={pending} data-testid="button-submit-project">{pending ? 'Saving…' : submitLabel}</Button>
      </div>
    </form>
  );
}

/* ---------------- State grant ---------------- */

export function StateGrantForm({ initial, defaultState, pending, serverError, onSubmit, onCancel, submitLabel }: {
  initial?: Opportunity; defaultState: string; pending: boolean; serverError: string | null; onSubmit: (d: StateGrantInput) => void; onCancel: () => void; submitLabel: string;
}) {
  const [f, setF] = useState({
    title: initial?.title ?? '', agency: initial?.agency ?? '', state: initial?.states?.[0] ?? defaultState,
    category: initial?.category ?? '', description: initial?.description ?? '', number: initial?.number ?? '',
    sourceUrl: initial?.sourceUrl ?? '', status: (initial?.status ?? 'Open') as StateGrantInput['status'] & string,
    deadline: initial?.deadline?.slice(0, 10) ?? '', fundingMin: initial?.fundingMin != null ? String(initial.fundingMin) : '',
    fundingMax: initial?.fundingMax != null ? String(initial.fundingMax) : '', eligibility: initial?.eligibility ?? '',
    applicantTypes: (initial?.eligibleApplicantTypes ?? []).join(', '),
    requiresMatch: initial?.requiresMatch == null ? 'unknown' : initial.requiresMatch ? 'yes' : 'no',
    matchPercent: initial?.matchPercent != null ? String(initial.matchPercent) : '',
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (f.title.trim().length < 2) return setErr('Title must be at least 2 characters.');
    if (f.agency.trim().length < 2) return setErr('Agency must be at least 2 characters.');
    if (!/^[A-Z]{2}$/.test(f.state)) return setErr('Select a state.');
    const min = toNumOrNull(f.fundingMin), max = toNumOrNull(f.fundingMax), mp = toNumOrNull(f.matchPercent);
    if ([f.fundingMin, f.fundingMax, f.matchPercent].some((value) => value.trim() && toNumOrNull(value) === null)) return setErr('Enter valid numeric amounts, or leave unknown values blank.');
    if ([min, max].some((value) => value !== null && (value < 0 || Number(value.toFixed(2)) !== value))) return setErr('Award amounts must be non-negative and use no more than two decimal places.');
    if (min !== null && max !== null && min > max) return setErr('Minimum award cannot exceed maximum.');
    if (mp !== null && (mp < 0 || mp > 100)) return setErr('Match percent must be between 0 and 100.');
    if (f.sourceUrl && !/^https?:\/\//i.test(f.sourceUrl)) return setErr('Source URL must start with http:// or https://');
    setErr(null);
    onSubmit({
      title: f.title.trim(), agency: f.agency.trim(), state: f.state, category: f.category, description: f.description,
      number: f.number, sourceUrl: f.sourceUrl || null, status: f.status, deadline: f.deadline || null,
      fundingMin: min, fundingMax: max, eligibility: f.eligibility || null,
      eligibleApplicantTypes: f.applicantTypes.split(',').map((s) => s.trim()).filter(Boolean),
      requiresMatch: f.requiresMatch === 'unknown' ? null : f.requiresMatch === 'yes',
      matchPercent: mp,
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <FormError msg={err ?? serverError} />
      <p className="rounded-sm bg-muted px-3 py-2 text-xs text-muted-foreground">State programs are entered manually by your team and are not synced from any state system. Leave unknown fields blank rather than estimating.</p>
      <Field label="Program title" htmlFor="g-title"><Input id="g-title" value={f.title} onChange={(e) => set('title')(e.target.value)} maxLength={500} data-testid="input-grant-title" /></Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
        <Field label="Administering agency" htmlFor="g-agency"><Input id="g-agency" value={f.agency} onChange={(e) => set('agency')(e.target.value)} maxLength={250} data-testid="input-grant-agency" /></Field>
        <Field label="State" htmlFor="g-state"><StateSelect id="g-state" value={f.state} onChange={set('state')} /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Category" htmlFor="g-cat"><Input id="g-cat" value={f.category} onChange={(e) => set('category')(e.target.value)} maxLength={150} data-testid="input-grant-category" /></Field>
        <Field label="Program number" htmlFor="g-num"><Input id="g-num" value={f.number} onChange={(e) => set('number')(e.target.value)} maxLength={150} data-testid="input-grant-number" /></Field>
        <Field label="Status" htmlFor="g-status">
          <Select value={f.status} onValueChange={set('status')}>
            <SelectTrigger id="g-status" data-testid="select-grant-status"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.values(StateGrantInputStatus).map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
      </div>
      <Field label="Source URL" htmlFor="g-url" hint="Official program page so reviewers can verify details."><Input id="g-url" type="url" value={f.sourceUrl} onChange={(e) => set('sourceUrl')(e.target.value)} placeholder="https://" data-testid="input-grant-url" /></Field>
      <Field label="Description" htmlFor="g-desc"><Textarea id="g-desc" rows={4} value={f.description} onChange={(e) => set('description')(e.target.value)} data-testid="input-grant-description" /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Deadline" htmlFor="g-dl"><Input id="g-dl" type="date" value={f.deadline} onChange={(e) => set('deadline')(e.target.value)} data-testid="input-grant-deadline" /></Field>
        <Field label="Minimum award" htmlFor="g-min"><Input id="g-min" inputMode="decimal" value={f.fundingMin} onChange={(e) => set('fundingMin')(e.target.value)} placeholder="Unknown" data-testid="input-grant-min" /></Field>
        <Field label="Maximum award" htmlFor="g-max"><Input id="g-max" inputMode="decimal" value={f.fundingMax} onChange={(e) => set('fundingMax')(e.target.value)} placeholder="Unknown" data-testid="input-grant-max" /></Field>
      </div>
      <Field label="Eligibility" htmlFor="g-elig"><Textarea id="g-elig" rows={3} value={f.eligibility} onChange={(e) => set('eligibility')(e.target.value)} data-testid="input-grant-eligibility" /></Field>
      <Field label="Eligible applicant types" htmlFor="g-types" hint="Comma-separated, e.g. City or township governments, County governments">
        <Input id="g-types" value={f.applicantTypes} onChange={(e) => set('applicantTypes')(e.target.value)} data-testid="input-grant-types" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Requires local match" htmlFor="g-rm">
          <Select value={f.requiresMatch} onValueChange={set('requiresMatch')}>
            <SelectTrigger id="g-rm" data-testid="select-grant-match"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="unknown">Unknown</SelectItem><SelectItem value="yes">Yes</SelectItem><SelectItem value="no">No</SelectItem></SelectContent>
          </Select>
        </Field>
        <Field label="Match percent" htmlFor="g-mp" hint="Percentage of total eligible project cost. Leave blank if the notice uses a different or unclear basis."><Input id="g-mp" inputMode="decimal" value={f.matchPercent} onChange={(e) => set('matchPercent')(e.target.value)} placeholder="Unknown" data-testid="input-grant-match-percent" /></Field>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} data-testid="button-cancel-grant">Cancel</Button>
        <Button type="submit" disabled={pending} data-testid="button-submit-grant">{pending ? 'Saving…' : submitLabel}</Button>
      </div>
    </form>
  );
}

/* ---------------- Municipality ---------------- */

export function MunicipalityForm({ initial, pending, serverError, onSubmit, submitLabel, readOnly, compact }: {
  initial?: Municipality; pending: boolean; serverError: string | null; onSubmit: (d: MunicipalityInput) => void; submitLabel: string; readOnly?: boolean; compact?: boolean;
}) {
  const [f, setF] = useState({
    name: initial?.name ?? '', state: initial?.state ?? '', county: initial?.county ?? '',
    population: initial?.population ? String(initial.population) : '', contactName: initial?.contactName ?? '',
    contactEmail: initial?.contactEmail ?? '', contactPhone: initial?.contactPhone ?? '', address: initial?.address ?? '',
    website: initial?.website ?? '', priorities: (initial?.priorities ?? []).join('\n'),
    applicationInfo: initial?.applicationInfo ?? '', uei: initial?.uei ?? '',
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (f.name.trim().length < 2) return setErr('Municipality name must be at least 2 characters.');
    if (!/^[A-Z]{2}$/.test(f.state)) return setErr('Select a state.');
    const pop = toNumOrNull(f.population) ?? 0;
    if (f.population.trim() && toNumOrNull(f.population) === null) return setErr('Enter a valid population, or leave it blank if unknown.');
    if (!Number.isInteger(pop) || pop < 0 || pop > 50000000) return setErr('Population must be a whole number between 0 and 50,000,000.');
    if (f.uei.trim() && !/^[a-z0-9]{12}$/i.test(f.uei.trim())) return setErr('A UEI must contain exactly 12 letters and numbers, or be left blank if not yet recorded.');
    const priorities = f.priorities.split('\n').map((s) => s.trim()).filter(Boolean);
    if (priorities.length > 20) return setErr('List at most 20 priorities.');
    setErr(null);
    onSubmit({
      name: f.name.trim(), state: f.state, county: f.county, population: Math.round(pop), contactName: f.contactName,
      contactEmail: f.contactEmail, contactPhone: f.contactPhone, address: f.address, website: f.website,
      priorities, applicationInfo: f.applicationInfo, uei: f.uei.trim().toUpperCase(),
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <FormError msg={err ?? serverError} />
      <fieldset disabled={readOnly || pending} className="flex flex-col gap-5 disabled:opacity-90">
        <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
          <Field label="Official name" htmlFor="m-name"><Input id="m-name" value={f.name} onChange={(e) => set('name')(e.target.value)} placeholder="Official municipality name" required maxLength={200} data-testid="input-muni-name" /></Field>
          <Field label="State" htmlFor="m-state">{readOnly ? <Input id="m-state" value={f.state} readOnly /> : <StateSelect id="m-state" value={f.state} onChange={set('state')} />}</Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="County" htmlFor="m-county"><Input id="m-county" value={f.county} onChange={(e) => set('county')(e.target.value)} data-testid="input-muni-county" /></Field>
          <Field label="Population" htmlFor="m-pop" hint="Leave blank if not recorded"><Input id="m-pop" inputMode="numeric" value={f.population} onChange={(e) => set('population')(e.target.value)} data-testid="input-muni-population" /></Field>
          <Field label="UEI (SAM.gov)" htmlFor="m-uei" hint="12-character Unique Entity ID"><Input id="m-uei" value={f.uei} onChange={(e) => set('uei')(e.target.value)} maxLength={12} className="font-mono" data-testid="input-muni-uei" /></Field>
        </div>
        {!compact && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Grants contact" htmlFor="m-cn"><Input id="m-cn" value={f.contactName} onChange={(e) => set('contactName')(e.target.value)} data-testid="input-muni-contact" /></Field>
              <Field label="Contact email" htmlFor="m-ce"><Input id="m-ce" type="email" value={f.contactEmail} onChange={(e) => set('contactEmail')(e.target.value)} data-testid="input-muni-email" /></Field>
              <Field label="Contact phone" htmlFor="m-cp"><Input id="m-cp" value={f.contactPhone} onChange={(e) => set('contactPhone')(e.target.value)} data-testid="input-muni-phone" /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Mailing address" htmlFor="m-addr"><Input id="m-addr" value={f.address} onChange={(e) => set('address')(e.target.value)} data-testid="input-muni-address" /></Field>
              <Field label="Website" htmlFor="m-web"><Input id="m-web" value={f.website} onChange={(e) => set('website')(e.target.value)} placeholder="https://" data-testid="input-muni-website" /></Field>
            </div>
            <Field label="Funding priorities" htmlFor="m-pri" hint="One per line, up to 20. e.g. Lead service line replacement">
              <Textarea id="m-pri" rows={4} value={f.priorities} onChange={(e) => set('priorities')(e.target.value)} data-testid="input-muni-priorities" />
            </Field>
            <Field label="Standard application information" htmlFor="m-info" hint="Boilerplate reused across applications: governance, fiscal capacity, past awards.">
              <Textarea id="m-info" rows={6} value={f.applicationInfo} onChange={(e) => set('applicationInfo')(e.target.value)} data-testid="input-muni-appinfo" />
            </Field>
          </>
        )}
      </fieldset>
      {!readOnly && (
        <div className="flex justify-end">
          <Button type="submit" disabled={pending} data-testid="button-submit-municipality">{pending ? 'Saving…' : submitLabel}</Button>
        </div>
      )}
    </form>
  );
}
