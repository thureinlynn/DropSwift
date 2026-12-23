import { splitAddressLines } from '../utils/cargoLogic';

interface FormattedAddressProps {
  address?: string | null;
  city?: string;
  country?: string;
  className?: string;
  secondaryClassName?: string;
  showCityCountry?: boolean;
}

export function FormattedAddress({
  address,
  city,
  country,
  className = 'text-sm font-extrabold leading-snug text-[#0B3C5D] dark:text-white',
  secondaryClassName = 'text-xs font-semibold leading-snug text-[#0B3C5D]/85 dark:text-slate-200',
  showCityCountry = false,
}: FormattedAddressProps) {
  const { line1, line2 } = splitAddressLines(address);
  if (!line1 && !line2) return null;

  const locationLine = [city?.trim(), country?.trim()].filter(Boolean).join(', ');
  const combinedLower = `${line1} ${line2}`.toLowerCase();
  const shouldAppendLocation =
    showCityCountry &&
    Boolean(locationLine) &&
    !(country?.trim() && combinedLower.includes(country.trim().toLowerCase()));

  return (
    <div className="select-all space-y-0.5">
      {line1 && <p className={className}>{line1}</p>}
      {line2 && <p className={`${secondaryClassName} whitespace-pre-line`}>{line2}</p>}
      {shouldAppendLocation && (
        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{locationLine}</p>
      )}
    </div>
  );
}

interface FormattedAddressGuideProps {
  text?: string | null;
}

export function FormattedAddressGuide({ text }: FormattedAddressGuideProps) {
  const lines = (text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return null;

  return (
    <dl className="mt-2 select-all divide-y divide-amber-200/60 overflow-hidden rounded-xl border border-amber-200/80 bg-white/80 dark:divide-amber-500/20 dark:border-amber-500/25 dark:bg-[#0A1A2A]/70">
      {lines.map((line, idx) => {
        const colonIdx = line.indexOf(':');
        if (colonIdx > 0 && colonIdx < 28) {
          const label = line.slice(0, colonIdx).trim();
          const value = line.slice(colonIdx + 1).trim();
          return (
            <div
              key={`${idx}-${label}`}
              className="grid grid-cols-[minmax(88px,auto)_1fr] items-baseline gap-2.5 px-3 py-1.5 text-xs"
            >
              <dt className="font-semibold text-amber-900/80 dark:text-amber-200/80">{label}</dt>
              <dd className="min-w-0 break-words font-bold text-slate-900 dark:text-slate-100">
                {value}
              </dd>
            </div>
          );
        }
        return (
          <div key={`${idx}-note`} className="px-3 py-1.5 text-xs font-medium text-amber-950/90 dark:text-amber-100/90">
            {line}
          </div>
        );
      })}
    </dl>
  );
}
