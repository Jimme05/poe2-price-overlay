import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { OcrFrameResult, OcrTextBox } from '../models/overlay.model';

interface RawWorkerResponse {
  ready?: boolean;
  windowTitle?: string;
  processName?: string;
  boxes?: OcrTextBox | OcrTextBox[];
  latencyMs?: number;
}

export class ScreenOcrService {
  private readonly workerScriptPath: string;
  private worker: ChildProcessWithoutNullStreams | null = null;
  private readyPromise: Promise<void> | null = null;
  private buffer = '';
  private pendingResolve: ((result: OcrFrameResult) => void) | null = null;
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
              const boxes = Array.isArray(parsed.boxes)
                ? parsed.boxes
                : parsed.boxes
                  ? [parsed.boxes]
                  : [];
              res({
                windowTitle: parsed.windowTitle ?? '',
                processName: parsed.processName ?? '',
                boxes,
                latencyMs: parsed.latencyMs ?? 0,
              });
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
          res({ windowTitle: '', processName: '', boxes: [], latencyMs: 0 });
        }
      });
    });

    return this.readyPromise;
  }

  async captureFrame(onlyWhenGameFocused: boolean): Promise<OcrFrameResult> {
    if (this.isBusy) {
      return { windowTitle: '', processName: '', boxes: [], latencyMs: 0 };
    }

    this.isBusy = true;
    try {
      await this.start();
      if (!this.worker || this.worker.killed) {
        return { windowTitle: '', processName: '', boxes: [], latencyMs: 0 };
      }

      return await new Promise<OcrFrameResult>((resolve) => {
        this.pendingResolve = resolve;
        this.pendingTimeout = setTimeout(() => {
          if (this.pendingResolve) {
            const res = this.pendingResolve;
            this.clearPending();
            res({ windowTitle: '', processName: '', boxes: [], latencyMs: 0 });
          }
        }, 4000);

        const command = onlyWhenGameFocused ? 'SCAN_IF_GAME\n' : 'SCAN\n';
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
