import type { CurrencyUnit } from '../models/overlay.model';

function escapeAttr(url: string): string {
  return url
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSafeIconUrl(url: string | undefined): url is string {
  return (
    typeof url === 'string' &&
    (url.startsWith('https://assets.poe.ninja/') ||
      url.startsWith('https://poe.ninja/') ||
      url.startsWith('https://web.poecdn.com/'))
  );
}

export function renderCurrencyUnitSvg(unit: CurrencyUnit, size = 14): string {
  if (unit === 'div') {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="#2c2419" stroke="#f0d394" stroke-width="1.6"/>
        <circle cx="12" cy="12" r="6" fill="none" stroke="#c8a258" stroke-width="1.2" stroke-dasharray="2 1.5"/>
        <path d="M12 5.5L15 12L12 18.5L9 12L12 5.5Z" fill="#f5deb3" stroke="#9a7230" stroke-width="0.9"/>
        <circle cx="12" cy="12" r="1.7" fill="#dc2626"/>
      </svg>
    `;
  }

  if (unit === 'chaos') {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="#1e1c24" stroke="#b9a892" stroke-width="1.6"/>
        <path d="M8.2 9.2C8.2 7.4 9.9 6.2 12 6.2C14.1 6.2 15.8 7.4 15.8 9.2C15.8 10.8 14.7 11.7 14.3 13.1C14 14.3 14.2 16 12 16C9.8 16 10 14.3 9.7 13.1C9.3 11.7 8.2 10.8 8.2 9.2Z" fill="#d6c8b4" fill-opacity="0.24" stroke="#e4d6c2" stroke-width="1.2"/>
        <circle cx="10.2" cy="10.5" r="1" fill="#f0d394"/>
        <circle cx="13.8" cy="10.5" r="1" fill="#f0d394"/>
        <path d="M10.4 13.6H13.6" stroke="#f0d394" stroke-width="1.2" stroke-linecap="round"/>
      </svg>
    `;
  }

  // Exalted Orb
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" fill="#2d2213" stroke="#d8ad5c" stroke-width="1.6"/>
      <path d="M12 4.8L16.5 9.3L14.8 17.6H9.2L7.5 9.3L12 4.8Z" fill="#e6be72" fill-opacity="0.28" stroke="#f2d596" stroke-width="1.2"/>
      <circle cx="10" cy="11.2" r="1" fill="#f8e4b6"/>
      <circle cx="14" cy="11.2" r="1" fill="#f8e4b6"/>
      <path d="M10.5 14.4L12 15.4L13.5 14.4" stroke="#f8e4b6" stroke-width="1.1" stroke-linecap="round"/>
    </svg>
  `;
}

function getFallbackSvg(itemId: string, category: string, size: number): string {
  if (itemId === 'divine-orb') return renderCurrencyUnitSvg('div', size);
  if (itemId === 'exalted-orb') return renderCurrencyUnitSvg('ex', size);
  if (itemId === 'chaos-orb') return renderCurrencyUnitSvg('chaos', size);

  if (itemId.includes('mirror')) {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <ellipse cx="12" cy="10.5" rx="6.5" ry="7.8" fill="#1b2638" stroke="#93c5fd" stroke-width="1.5"/>
        <ellipse cx="12" cy="10.5" rx="4" ry="5.2" fill="#e0f2fe" fill-opacity="0.28" stroke="#f0d394" stroke-width="1"/>
        <path d="M12 18.3V21.5M9.5 21.5H14.5" stroke="#d2ae6d" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
    `;
  }

  if (itemId.includes('jewellers')) {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="#231c29" stroke="#d2ae6d" stroke-width="1.5"/>
        <circle cx="9.2" cy="9.5" r="2" fill="#ef4444"/>
        <circle cx="14.8" cy="9.5" r="2" fill="#3b82f6"/>
        <circle cx="12" cy="14.8" r="2" fill="#22c55e"/>
      </svg>
    `;
  }

  if (itemId.includes('vaal') || itemId.includes('annul')) {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="#2b1216" stroke="#ef4444" stroke-width="1.6"/>
        <path d="M12 6.5L16.5 12L12 17.5L7.5 12L12 6.5Z" fill="#ef4444" fill-opacity="0.35" stroke="#fca5a5" stroke-width="1.2"/>
      </svg>
    `;
  }

  switch (category) {
    case 'Fragments':
      return `
        <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3.5L19.5 8.5L16.5 19.5L7.5 19.5L4.5 8.5L12 3.5Z" fill="#231a29" stroke="#c084fc" stroke-width="1.5"/>
          <path d="M12 7L15.5 12L12 16.5L8.5 12L12 7Z" fill="#e9d5ff" fill-opacity="0.3"/>
        </svg>
      `;
    case 'Delirium':
      return `
        <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3.5C15.5 8 18 11.5 18 14.5C18 17.8 15.3 20.5 12 20.5C8.7 20.5 6 17.8 6 14.5C6 11.5 8.5 8 12 3.5Z" fill="#1e222a" stroke="#94a3b8" stroke-width="1.5"/>
          <circle cx="12" cy="14.5" r="2.6" fill="#cbd5e1" fill-opacity="0.45"/>
        </svg>
      `;
    case 'Ritual':
      return `
        <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.8" fill="#261316" stroke="#f87171" stroke-width="1.4"/>
          <path d="M12 5.5V18.5M7 9.5L17 14.5M17 9.5L7 14.5" stroke="#fca5a5" stroke-width="1.2" stroke-linecap="round"/>
        </svg>
      `;
    case 'SoulCores':
    case 'Runes':
      return `
        <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3L18.5 9.5L12 21L5.5 9.5L12 3Z" fill="#16282a" stroke="#2dd4bf" stroke-width="1.5"/>
          <path d="M12 7.5V16M9.5 10.5L14.5 13.5" stroke="#99f6e4" stroke-width="1.2" stroke-linecap="round"/>
        </svg>
      `;
    case 'Essences':
      return `
        <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3.5L17.5 12L12 20.5L6.5 12L12 3.5Z" fill="#172438" stroke="#60a5fa" stroke-width="1.5"/>
          <circle cx="12" cy="12" r="2.4" fill="#bfdbfe"/>
        </svg>
      `;
    case 'Uniques':
      return `
        <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="13" r="6.8" fill="#2b190d" stroke="#af6025" stroke-width="1.8"/>
          <path d="M9.5 5.5L12 3.5L14.5 5.5L12 7.8L9.5 5.5Z" fill="#f0d394"/>
          <circle cx="12" cy="13" r="2.6" fill="#d97706" fill-opacity="0.5" stroke="#f0d394" stroke-width="1"/>
        </svg>
      `;
    case 'UncutGems':
      return `
        <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <polygon points="12,3 19,9 16,20 8,20 5,9" fill="#142921" stroke="#34d399" stroke-width="1.5"/>
          <polygon points="12,7 15.5,11 12,16.5 8.5,11" fill="#6ee7b7" fill-opacity="0.4"/>
        </svg>
      `;
    default:
      return renderCurrencyUnitSvg('ex', size);
  }
}

export function renderItemIcon(
  itemId: string,
  category: string,
  iconUrl?: string,
  size = 24
): string {
  const fallback = getFallbackSvg(itemId, category, size);
  const imgHtml = isSafeIconUrl(iconUrl)
    ? `<img class="item-icon-img" src="${escapeAttr(iconUrl)}" alt="" width="${size}" height="${size}" loading="lazy" />`
    : '';

  return `
    <span class="item-icon-slot" style="width:${size}px; height:${size}px;">
      ${fallback}
      ${imgHtml}
    </span>
  `;
}

export function renderHeaderOrnament(side: 'left' | 'right'): string {
  const flip = side === 'right' ? 'transform="scale(-1,1) translate(-28,0)"' : '';
  return `
    <svg class="poe-ornament" width="24" height="20" viewBox="0 0 28 24" fill="none" aria-hidden="true">
      <g ${flip}>
        <path d="M2 22V6C2 3.8 3.8 2 6 2H26" stroke="#c58a54" stroke-width="1.3" stroke-opacity="0.75"/>
        <path d="M5 18V8.5C5 6.6 6.6 5 8.5 5H20" stroke="#af6025" stroke-width="1" stroke-opacity="0.65"/>
        <path d="M5 5L11 11L5 14" stroke="#e4b77d" stroke-width="1" stroke-opacity="0.7"/>
        <circle cx="9" cy="9" r="1.4" fill="#f0d394" fill-opacity="0.8"/>
      </g>
    </svg>
  `;
}
