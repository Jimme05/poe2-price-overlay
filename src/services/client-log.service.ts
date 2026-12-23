import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs';

export type ClientLogEvent =
  | {
      type: 'area';
      areaId: string;
      seed: string;
      areaLevel: number;
      isTownOrHideout: boolean;
    }
  | {
      type: 'area_name';
      name: string;
    }
  | {
      type: 'death';
      characterName: string;
    };

const AREA_RE = /\] Generating level (\d+) area "([^"]+)"(?: with seed (\d+))?/i;
const LOADING_NAME_RE = /\[LOADING SCREEN\] \(([^)]+)\) Duration =/i;
const DEATH_RE = /\] : (.+?) (?:has been slain\.|ถูกสังหารแล้ว\.?)\s*$/i;

const CANDIDATE_LOG_PATHS = [
  'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt',
  'C:\\Program Files\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt',
  'C:\\Program Files (x86)\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt',
  'D:\\SteamLibrary\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt',
  'E:\\SteamLibrary\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt',
  'D:\\Games\\Path of Exile 2\\logs\\Client.txt',
];

export function isTownOrHideoutArea(areaId: string): boolean {
  return /hideout|_town\b|town$|encampment|caravan|refuge/i.test(areaId);
}

export function formatAreaIdFallback(areaId: string): string {
  return areaId
    .replace(/^Map/i, '')
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim() || areaId;
}

export function parseClientLogLine(line: string): ClientLogEvent | null {
  const areaMatch = line.match(AREA_RE);
  if (areaMatch) {
    const areaLevel = parseInt(areaMatch[1], 10) || 1;
    const areaId = areaMatch[2];
    const seed = areaMatch[3] ?? '0';
    return {
      type: 'area',
      areaId,
      seed,
      areaLevel,
      isTownOrHideout: isTownOrHideoutArea(areaId),
    };
  }

  const loadMatch = line.match(LOADING_NAME_RE);
  if (loadMatch) {
    const name = loadMatch[1].trim();
    if (name.length > 0) {
      return { type: 'area_name', name };
    }
  }

  const deathMatch = line.match(DEATH_RE);
  if (deathMatch) {
    const characterName = deathMatch[1].trim();
    if (characterName.length > 0) {
      return { type: 'death', characterName };
    }
  }

  return null;
}

export function findPoE2ClientLogPath(): string | null {
  for (const p of CANDIDATE_LOG_PATHS) {
    if (existsSync(p)) return p;
  }
  return null;
}

export class ClientLogService {
  private logPath: string | null = null;
  private fileOffset = 0;
  private pollTimer: NodeJS.Timeout | null = null;
  private remainder = '';

  getLogPath(): string | null {
    if (!this.logPath) {
      this.logPath = findPoE2ClientLogPath();
    }
    return this.logPath;
  }

  start(onEvent: (event: ClientLogEvent) => void): string | null {
    this.stop();
    this.logPath = findPoE2ClientLogPath();
    if (!this.logPath) return null;

    try {
      // Start tailing from the current end of Client.txt (avoid replaying gigabytes of history)
      this.fileOffset = statSync(this.logPath).size;
    } catch {
      this.fileOffset = 0;
    }

    this.pollTimer = setInterval(() => {
      this.pollNewLines(onEvent);
    }, 1000);

    return this.logPath;
  }

  stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private pollNewLines(onEvent: (event: ClientLogEvent) => void): void {
    if (!this.logPath) return;
    try {
      const size = statSync(this.logPath).size;
      if (size < this.fileOffset) {
        // Log file rotated/truncated
        this.fileOffset = 0;
        this.remainder = '';
      }
      if (size === this.fileOffset) return;

      const bytesToRead = Math.min(size - this.fileOffset, 512 * 1024);
      const buffer = Buffer.alloc(bytesToRead);
      const fd = openSync(this.logPath, 'r');
      try {
        readSync(fd, buffer, 0, bytesToRead, this.fileOffset);
      } finally {
        closeSync(fd);
      }
      this.fileOffset += bytesToRead;

      const text = this.remainder + buffer.toString('utf-8');
      const lines = text.split(/\r?\n/);
      this.remainder = lines.pop() ?? '';

      for (const line of lines) {
        const event = parseClientLogLine(line);
        if (event) onEvent(event);
      }
    } catch {
      // Ignore transient file-lock errors while game writes to Client.txt
    }
  }
}
