// US states, DC and territories first; every other IANA zone the browser knows follows.
// Nothing here is auto-selected: the admin must choose explicitly.
export const US_TIMEZONES: { value: string; label: string }[] = [
  { value: 'America/New_York', label: 'Eastern - New York (most of the East Coast)' },
  { value: 'America/Detroit', label: 'Eastern - Michigan' },
  { value: 'America/Indiana/Indianapolis', label: 'Eastern - Indiana (most areas)' },
  { value: 'America/Kentucky/Louisville', label: 'Eastern - Kentucky (Louisville)' },
  { value: 'America/Chicago', label: 'Central - Chicago (most of the Central zone)' },
  { value: 'America/Indiana/Knox', label: 'Central - Indiana (Starke County)' },
  { value: 'America/Menominee', label: 'Central - Michigan (Menominee)' },
  { value: 'America/North_Dakota/Center', label: 'Central - North Dakota (Oliver County)' },
  { value: 'America/Denver', label: 'Mountain - Denver (observes DST)' },
  { value: 'America/Boise', label: 'Mountain - Idaho (south)' },
  { value: 'America/Phoenix', label: 'Mountain - Arizona (no DST)' },
  { value: 'America/Los_Angeles', label: 'Pacific - Los Angeles' },
  { value: 'America/Anchorage', label: 'Alaska - Anchorage' },
  { value: 'America/Juneau', label: 'Alaska - Juneau' },
  { value: 'America/Adak', label: 'Hawaii-Aleutian - Adak' },
  { value: 'Pacific/Honolulu', label: 'Hawaii - Honolulu (no DST)' },
  { value: 'America/Puerto_Rico', label: 'Atlantic - Puerto Rico / U.S. Virgin Islands' },
  { value: 'America/St_Thomas', label: 'Atlantic - U.S. Virgin Islands (St. Thomas)' },
  { value: 'Pacific/Guam', label: 'Chamorro - Guam' },
  { value: 'Pacific/Saipan', label: 'Chamorro - Northern Mariana Islands' },
  { value: 'Pacific/Pago_Pago', label: 'Samoa - American Samoa' },
];

export function otherTimezones(): string[] {
  const us = new Set(US_TIMEZONES.map((z) => z.value));
  let all: string[] = [];
  try {
    const fn = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    all = fn ? fn('timeZone') : [];
  } catch { all = []; }
  return all.filter((z) => !us.has(z)).sort();
}

export function hourLabel(h: number) {
  const suffix = h < 12 ? 'a.m.' : 'p.m.';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:00 ${suffix}`;
}

export function formatInZone(iso: string | null | undefined, tz: string | null | undefined) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: tz ?? 'UTC', timeZoneName: 'short' }).format(d);
  } catch {
    return d.toISOString();
  }
}
