import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { OcrFrameResult, OcrTextBox } from '../models/overlay.model';

export interface ScreenPngFrame {
  windowTitle: string;
  processName: string;
  latencyMs: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  pngBase64: string;
}

interface RawWorkerResponse {
  ready?: boolean;
  windowTitle?: string;
  processName?: string;
  boxes?: OcrTextBox | OcrTextBox[];
  latencyMs?: number;
  scale?: number;
  offsetX?: number;
  offsetY?: number;
  pngBase64?: string;
}

export class ScreenOcrService {
  private readonly workerScriptPath: string;
  private worker: ChildProcessWithoutNullStreams | null = null;
  private readyPromise: Promise<void> | null = null;
  private buffer = '';
  private pendingResolve: ((result: RawWorkerResponse) => void) | null = null;
  private pendingTimeout: NodeJS.Timeout | null = null;
  private isBusy = false;

  constructor(projectRoot: string) {
    const packagedScript =
      typeof process.resourcesPath === 'string'
        ? join(process.resourcesPath, 'scripts', 'ocr-worker.ps1')
        : '';
    this.workerScriptPath =
      packagedScript && existsSync(packagedScript)
        ? packagedScript
        : join(projectRoot, 'scripts', 'ocr-worker.ps1');
  }

  start(): Promise<void> {
    if (this.worker && this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = new Promise<void>((resolve) => {
      const child = spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          this.workerScriptPath,
        ],
        { stdio: ['pipe', 'pipe', 'pipe'] }
      );

      this.worker = child;
      this.buffer = '';
      let resolvedReady = false;

      child.stdout.setEncoding('utf-8');
      child.stdout.on('data', (chunk: string) => {
        this.buffer += chunk;
        let nlIndex: number;
        while ((nlIndex = this.buffer.indexOf('\n')) !== -1) {
          const line = this.buffer.slice(0, nlIndex).trim();
          this.buffer = this.buffer.slice(nlIndex + 1);
          if (!line) continue;

          try {
            const parsed = JSON.parse(line) as RawWorkerResponse;
            if (parsed.ready && !resolvedReady) {
              resolvedReady = true;
              resolve();
              continue;
            }
            if (this.pendingResolve) {
              const res = this.pendingResolve;
              this.clearPending();
              res(parsed);
            }
          } catch {
            // Ignore malformed stdout lines
          }
        }
      });

      child.on('exit', () => {
        this.worker = null;
        this.readyPromise = null;
        if (!resolvedReady) {
          resolvedReady = true;
          resolve();
        }
        if (this.pendingResolve) {
          const res = this.pendingResolve;
          this.clearPending();
          res({});
        }
      });
    });

    return this.readyPromise;
  }

  async captureFrame(onlyWhenGameFocused: boolean): Promise<OcrFrameResult> {
    const parsed = await this.sendCommand(
      onlyWhenGameFocused ? 'SCAN_IF_GAME\n' : 'SCAN\n',
      4000
    );
    if (!parsed) {
      return { windowTitle: '', processName: '', boxes: [], latencyMs: 0 };
    }
    const boxes = Array.isArray(parsed.boxes)
      ? parsed.boxes
      : parsed.boxes
        ? [parsed.boxes]
        : [];
    return {
      windowTitle: parsed.windowTitle ?? '',
      processName: parsed.processName ?? '',
      boxes,
      latencyMs: parsed.latencyMs ?? 0,
    };
  }

  async capturePng(onlyWhenGameFocused: boolean): Promise<ScreenPngFrame | null> {
    const parsed = await this.sendCommand(
      onlyWhenGameFocused ? 'CAPTURE_PNG_IF_GAME\n' : 'CAPTURE_PNG\n',
      4000
    );
    if (!parsed) return null;
    return {
      windowTitle: parsed.windowTitle ?? '',
      processName: parsed.processName ?? '',
      latencyMs: parsed.latencyMs ?? 0,
      scale: parsed.scale ?? 0.8,
      offsetX: parsed.offsetX ?? 0,
      offsetY: parsed.offsetY ?? 0,
      pngBase64: parsed.pngBase64 ?? '',
    };
  }

  private async sendCommand(
    command: string,
    timeoutMs: number
  ): Promise<RawWorkerResponse | null> {
    if (this.isBusy) return null;

    this.isBusy = true;
    try {
      await this.start();
      if (!this.worker || this.worker.killed) {
        return null;
      }

      return await new Promise<RawWorkerResponse>((resolve) => {
        this.pendingResolve = resolve;
        this.pendingTimeout = setTimeout(() => {
          if (this.pendingResolve) {
            const res = this.pendingResolve;
            this.clearPending();
            res({});
          }
        }, timeoutMs);

        this.worker?.stdin.write(command);
      });
    } finally {
      this.isBusy = false;
    }
  }

  stop(): void {
    this.clearPending();
    if (this.worker && !this.worker.killed) {
      try {
        this.worker.stdin.write('QUIT\n');
      } catch {
        // Ignore
      }
      this.worker.kill();
    }
    this.worker = null;
    this.readyPromise = null;
  }

  private clearPending(): void {
    this.pendingResolve = null;
    if (this.pendingTimeout) {
      clearTimeout(this.pendingTimeout);
      this.pendingTimeout = null;
    }
  }
}
