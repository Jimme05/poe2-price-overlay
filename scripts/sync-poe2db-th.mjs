import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, '..');

const POE2DB_TH_PAGES = [
  'https://poe2db.tw/th/Stackable_Currency',
  'https://poe2db.tw/th/Currency',
  'https://poe2db.tw/th/Rune',
  'https://poe2db.tw/th/Soul_Core',
  'https://poe2db.tw/th/Omen',
  'https://poe2db.tw/th/Essence',
  'https://poe2db.tw/th/Fragments',
  'https://poe2db.tw/th/Liquid_Emotion',
  'https://poe2db.tw/th/Breach_Catalyst',
  'https://poe2db.tw/th/Idol',
  'https://poe2db.tw/th/Talisman',
];

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function slugToEnglishName(slug) {
  try {
    return decodeURIComponent(slug).replace(/_/g, ' ').trim();
  } catch {
    return slug.replace(/_/g, ' ').trim();
  }
}

async function fetchPage(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'PoE2-Price-Overlay/0.1 (Thai Index Sync)',
      Accept: 'text/html',
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.text();
}

async function main() {
  /** @type {Record<string, string>} */
  const thaiToEnglish = {};
  const anchorRe = /<a\b[^>]*href="([^"#?/:]+)"[^>]*>([\s\S]{1,400}?)<\/a>/gi;

  for (const url of POE2DB_TH_PAGES) {
    try {
      const html = await fetchPage(url);
      let count = 0;
      let match;
      while ((match = anchorRe.exec(html)) !== null) {
        const slug = match[1].trim();
        const label = decodeHtmlEntities(match[2]);
        // Only keep links whose text contains Thai characters and whose slug looks like an English item name
        if (!/[\u0E00-\u0E7F]/.test(label)) continue;
        if (!/^[A-Za-z][A-Za-z0-9_'%-]+$/.test(slug)) continue;
        if (label.length < 3 || label.length > 80) continue;

        const englishName = slugToEnglishName(slug);
        if (englishName.length < 3) continue;

        if (!thaiToEnglish[label]) {
          thaiToEnglish[label] = englishName;
          count++;
        }
      }
      console.log(`Synced ${url}: +${count} Thai entries`);
    } catch (err) {
      console.warn(`Skipped ${url}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Sort keys deterministically for clean git diffs
  const sorted = {};
  for (const key of Object.keys(thaiToEnglish).sort((a, b) => a.localeCompare(b, 'th'))) {
    sorted[key] = thaiToEnglish[key];
  }

  const outPath = join(projectRoot, 'src', 'models', 'thai-item-index.json');
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(sorted, null, 2) + '\n', 'utf-8');
  console.log(`Total Thai->English index entries written: ${Object.keys(sorted).length} -> ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
