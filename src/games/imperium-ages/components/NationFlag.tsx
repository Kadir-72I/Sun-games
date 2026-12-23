import React, { useState } from 'react';

interface NationFlagProps {
  nationId: string;
  color: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

/** ISO 3166-1 numeric -> ISO alpha-2 lowercase for crisp SVG flags */
const NUMERIC_TO_ISO2: Record<string, string> = {
  '792': 'tr', '840': 'us', '156': 'cn', '643': 'ru', '276': 'de', '250': 'fr',
  '826': 'gb', '356': 'in', '076': 'br', '380': 'it', '392': 'jp', '724': 'es',
  '804': 'ua', '364': 'ir', '818': 'eg', '682': 'sa', '368': 'iq', '760': 'sy',
  '410': 'kr', '408': 'kp', '124': 'ca', '036': 'au', '484': 'mx', '032': 'ar',
  '616': 'pl', '528': 'nl', '056': 'be', '752': 'se', '578': 'no', '208': 'dk',
  '246': 'fi', '300': 'gr', '100': 'bg', '642': 'ro', '348': 'hu', '040': 'at',
  '756': 'ch', '620': 'pt', '203': 'cz', '703': 'sk', '688': 'rs', '191': 'hr',
  '070': 'ba', '705': 'si', '008': 'al', '807': 'mk', '499': 'me', '372': 'ie',
  '352': 'is', '031': 'az', '051': 'am', '268': 'ge', '398': 'kz', '860': 'uz',
  '795': 'tm', '417': 'kg', '762': 'tj', '004': 'af', '586': 'pk', '050': 'bd',
  '360': 'id', '458': 'my', '764': 'th', '704': 'vn', '608': 'ph', '104': 'mm',
  '376': 'il', '275': 'ps', '400': 'jo', '422': 'lb', '414': 'kw', '784': 'ae',
  '634': 'qa', '512': 'om', '887': 'ye', '012': 'dz', '504': 'ma', '788': 'tn',
  '434': 'ly', '729': 'sd', '231': 'et', '566': 'ng', '710': 'za', '404': 'ke',
  '170': 'co', '862': 've', '604': 'pe', '152': 'cl', '218': 'ec', '068': 'bo',
  '192': 'cu', '554': 'nz', '196': 'cy', '112': 'by', '440': 'lt', '428': 'lv',
  '233': 'ee', '498': 'md', '496': 'mn', '158': 'tw', '144': 'lk', '524': 'np',
  // Historical / scenario codes mapped to closest modern ISO2 where appropriate
  TUR: 'tr', USA: 'us', GBR: 'gb', ENG: 'gb', FRA: 'fr', ITA: 'it',
  JPN: 'jp', CHN: 'cn', RUS: 'ru', POL: 'pl', POR: 'pt', CAS: 'es',
  ETH: 'et', AUS: 'at',
};

const SIZE_CLASS: Record<NonNullable<NationFlagProps['size']>, string> = {
  xs: 'h-3.5 w-5',
  sm: 'h-4 w-6',
  md: 'h-5 w-8',
  lg: 'h-7 w-11',
};

/** Custom crisp inline SVG flags for iconic historical / alternative nations */
const CustomHistoricalFlag: React.FC<{ nationId: string; color: string; className: string }> = ({
  nationId,
  color,
  className,
}) => {
  if (nationId === 'KUR' || nationId === 'GREATER_KURDISTAN') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="8" y="0" fill="#dc2626" />
        <rect width="36" height="8" y="8" fill="#ffffff" />
        <rect width="36" height="8" y="16" fill="#16a34a" />
        <circle cx="18" cy="12" r="3.4" fill="#facc15" />
      </svg>
    );
  }
  if (nationId === 'OTT' || nationId === 'GREAT_OTTOMAN') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#b91c1c" />
        <circle cx="15.5" cy="12" r="5.5" fill="#fef08a" />
        <circle cx="17.2" cy="12" r="4.3" fill="#b91c1c" />
        <polygon points="22,9.5 22.8,11.6 25,11.6 23.2,12.9 23.9,15 22,13.7 20.1,15 20.8,12.9 19,11.6 21.2,11.6" fill="#fef08a" />
      </svg>
    );
  }
  if (nationId === 'SOV' || nationId === 'SOVIET_UNION') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#991b1b" />
        <circle cx="9.5" cy="7.5" r="2.6" fill="#facc15" />
        <rect x="7" y="10" width="5" height="1.4" fill="#facc15" />
      </svg>
    );
  }
  if (nationId === 'GER' || nationId === 'GERMAN_EMPIRE') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="8" y="0" fill="#111827" />
        <rect width="36" height="8" y="8" fill="#f8fafc" />
        <rect width="36" height="8" y="16" fill="#dc2626" />
      </svg>
    );
  }
  if (nationId === 'AUH' || nationId === 'AUSTRO_HUNGARY') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="12" y="0" fill="#111827" />
        <rect width="36" height="12" y="12" fill="#f59e0b" />
      </svg>
    );
  }
  if (nationId === 'EU_FED') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#1d4ed8" />
        <circle cx="18" cy="12" r="6" fill="none" stroke="#facc15" strokeWidth="1.6" strokeDasharray="2 2.2" />
      </svg>
    );
  }
  if (nationId === 'BYZANTINE' || nationId === 'ROMAN_EMPIRE') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#7e22ce" />
        <rect x="16" y="3" width="4" height="18" fill="#facc15" />
        <rect x="7" y="10" width="22" height="4" fill="#facc15" />
      </svg>
    );
  }
  if (nationId === 'CAT') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#facc15" />
        <rect y="3" width="36" height="2.6" fill="#dc2626" />
        <rect y="8.2" width="36" height="2.6" fill="#dc2626" />
        <rect y="13.4" width="36" height="2.6" fill="#dc2626" />
        <rect y="18.6" width="36" height="2.6" fill="#dc2626" />
        <polygon points="0,0 14,12 0,24" fill="#1d4ed8" />
        <circle cx="4.8" cy="12" r="2.2" fill="#ffffff" />
      </svg>
    );
  }
  if (nationId === 'SCO') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#0369a1" />
        <line x1="0" y1="0" x2="36" y2="24" stroke="#ffffff" strokeWidth="4.2" />
        <line x1="36" y1="0" x2="0" y2="24" stroke="#ffffff" strokeWidth="4.2" />
      </svg>
    );
  }
  if (nationId === 'BSQ') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#dc2626" />
        <line x1="0" y1="0" x2="36" y2="24" stroke="#16a34a" strokeWidth="4.5" />
        <line x1="36" y1="0" x2="0" y2="24" stroke="#16a34a" strokeWidth="4.5" />
        <rect x="15.5" y="0" width="5" height="24" fill="#ffffff" />
        <rect x="0" y="9.5" width="36" height="5" fill="#ffffff" />
      </svg>
    );
  }
  if (nationId === 'FLA') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#facc15" />
        <circle cx="18" cy="12" r="6" fill="#111827" />
        <circle cx="18" cy="12" r="2.2" fill="#dc2626" />
      </svg>
    );
  }
  if (nationId === 'PAL') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="8" y="0" fill="#111827" />
        <rect width="36" height="8" y="8" fill="#ffffff" />
        <rect width="36" height="8" y="16" fill="#15803d" />
        <polygon points="0,0 13,12 0,24" fill="#dc2626" />
      </svg>
    );
  }
  if (nationId === 'TIB') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#1e3a8a" />
        <polygon points="18,2 36,24 0,24" fill="#dc2626" />
        <polygon points="18,10 28,24 8,24" fill="#ffffff" />
        <circle cx="18" cy="9" r="3" fill="#facc15" />
      </svg>
    );
  }
  if (nationId === 'ETK') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#38bdf8" />
        <circle cx="15" cy="12" r="5.2" fill="#ffffff" />
        <circle cx="16.8" cy="12" r="4" fill="#38bdf8" />
        <circle cx="22.5" cy="12" r="1.8" fill="#ffffff" />
      </svg>
    );
  }
  if (nationId === 'BAL') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="12" y="0" fill="#15803d" />
        <rect width="36" height="12" y="12" fill="#dc2626" />
        <polygon points="0,0 14,12 0,24" fill="#0284c7" />
        <circle cx="5" cy="12" r="2.2" fill="#ffffff" />
      </svg>
    );
  }
  if (nationId === 'KAS') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#15803d" />
        <rect x="0" y="0" width="13" height="11" fill="#f59e0b" />
        <rect x="0" y="13.5" width="36" height="2.2" fill="#ffffff" />
        <rect x="0" y="18" width="36" height="2.2" fill="#ffffff" />
      </svg>
    );
  }
  if (nationId === 'TAM') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#dc2626" />
        <circle cx="18" cy="12" r="6.5" fill="none" stroke="#facc15" strokeWidth="2.2" />
        <circle cx="18" cy="12" r="3" fill="#facc15" />
      </svg>
    );
  }
  if (nationId === 'QUE') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#1d4ed8" />
        <rect x="15.5" y="0" width="5" height="24" fill="#ffffff" />
        <rect x="0" y="9.5" width="36" height="5" fill="#ffffff" />
      </svg>
    );
  }
  if (nationId === 'WPA') {
    return (
      <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
        <rect width="36" height="24" fill="#1d4ed8" />
        <rect y="4" width="36" height="3" fill="#ffffff" />
        <rect y="10.5" width="36" height="3" fill="#ffffff" />
        <rect y="17" width="36" height="3" fill="#ffffff" />
        <rect x="0" y="0" width="11" height="24" fill="#dc2626" />
        <circle cx="5.5" cy="12" r="2.6" fill="#ffffff" />
      </svg>
    );
  }
  // Heraldic tricolor/shield fallback using the nation's unique color
  return (
    <svg viewBox="0 0 36 24" className={className} aria-hidden="true">
      <rect width="36" height="24" fill={color} />
      <rect width="36" height="24" fill="url(#flagShine)" opacity="0.22" />
      <polygon points="18,5 21,11 27,12 22,16 23,21 18,18.2 13,21 14,16 9,12 15,11" fill="#fef08a" opacity="0.88" />
      <defs>
        <linearGradient id="flagShine" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#000000" />
        </linearGradient>
      </defs>
    </svg>
  );
};

export const NationFlag: React.FC<NationFlagProps> = ({
  nationId,
  color,
  name,
  size = 'sm',
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const iso2 = NUMERIC_TO_ISO2[nationId];
  const dims = SIZE_CLASS[size];

  if (
    !iso2 ||
    failed ||
    ['KUR', 'GREATER_KURDISTAN', 'OTT', 'GREAT_OTTOMAN', 'SOV', 'SOVIET_UNION', 'GER', 'GERMAN_EMPIRE', 'AUH', 'AUSTRO_HUNGARY', 'EU_FED', 'BYZANTINE', 'ROMAN_EMPIRE', 'CAT', 'SCO', 'BSQ', 'FLA', 'PAL', 'TIB', 'ETK', 'BAL', 'KAS', 'TAM', 'QUE', 'WPA'].includes(nationId)
  ) {
    return (
      <span
        className={`inline-flex shrink-0 overflow-hidden rounded-[4px] border border-amber-200/45 shadow-sm ${dims} ${className}`}
        title={name}
      >
        <CustomHistoricalFlag nationId={nationId} color={color} className="h-full w-full" />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 overflow-hidden rounded-[4px] border border-amber-200/45 bg-slate-900 shadow-sm ${dims} ${className}`}
      title={name}
    >
      <img
        src={`https://flagcdn.com/w40/${iso2}.png`}
        alt={name ?? nationId}
        loading="lazy"
        className="h-full w-full object-cover"
        onError={() => setFailed(true)}
      />
    </span>
  );
};
