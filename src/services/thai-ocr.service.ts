import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createWorker, type Worker } from 'tesseract.js';
import type { OcrFrameResult, OcrTextBox } from '../models/overlay.model';
import type { ScreenOcrService } from './screen-ocr.service';

export class ThaiOcrService {
  private readonly screenOcr: ScreenOcrService;
  private readonly cacheDir: string;
  private worker: Worker | null = null;
  private initPromise: Promise<Worker | null> | null = null;
  private isBusy = false;

  constructor(screenOcr: ScreenOcrService, dataDir: string) {
    this.screenOcr = screenOcr;
    this.cacheDir = join(dataDir, 'tessdata');
  }

  private async ensureWorker(): Promise<Worker | null> {
    if (this.worker) return this.worker;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        mkdirSync(this.cacheDir, { recursive: true });
        const worker = await createWorker(['tha', 'eng'], 1, {
          cachePath: this.cacheDir,
          logger: () => undefined,
        });
        this.worker = worker;
        return worker;
      } catch {
        this.initPromise = null;
        return null;
      }
    })();

    return this.initPromise;
  }

  async captureFrame(onlyWhenGameFocused: boolean): Promise<OcrFrameResult> {
    if (this.isBusy) {
      return { windowTitle: '', processName: '', boxes: [], latencyMs: 0 };
    }

    this.isBusy = true;
    const t0 = Date.now();
    try {
      const pngFrame = await this.screenOcr.capturePng(onlyWhenGameFocused);
      if (!pngFrame) {
        return { windowTitle: '', processName: '', boxes: [], latencyMs: 0 };
      }

      if (!pngFrame.pngBase64) {
        return {
          windowTitle: pngFrame.windowTitle,
          processName: pngFrame.processName,
          boxes: [],
          latencyMs: pngFrame.latencyMs,
        };
      }

      const worker = await this.ensureWorker();
      if (!worker) {
        return {
          windowTitle: pngFrame.windowTitle,
          processName: pngFrame.processName,
          boxes: [],
          latencyMs: Date.now() - t0,
        };
      }

      const imgBuffer = Buffer.from(pngFrame.pngBase64, 'base64');
      const result = await worker.recognize(imgBuffer, {}, { blocks: true });
      const invScale = pngFrame.scale > 0 ? 1 / pngFrame.scale : 1;
      const boxes: OcrTextBox[] = [];

      const blocks = result.data.blocks ?? [];
      for (const block of blocks) {
        for (const para of block.paragraphs) {
          for (const line of para.lines) {
            const text = line.text.trim();
            if (!text) continue;
            const b = line.bbox;
            boxes.push({
              text,
              x: Math.round(pngFrame.offsetX + b.x0 * invScale),
              y: Math.round(pngFrame.offsetY + b.y0 * invScale),
              width: Math.round(Math.max(1, (b.x1 - b.x0) * invScale)),
              height: Math.round(Math.max(1, (b.y1 - b.y0) * invScale)),
            });
          }
        }
      }

      return {
        windowTitle: pngFrame.windowTitle,
        processName: pngFrame.processName,
        boxes,
        latencyMs: Date.now() - t0,
      };
    } catch {
      return {
        windowTitle: '',
        processName: '',
        boxes: [],
        latencyMs: Date.now() - t0,
      };
    } finally {
      this.isBusy = false;
    }
  }

  async stop(): Promise<void> {
    const w = this.worker;
    this.worker = null;
    this.initPromise = null;
    if (w) {
      try {
        await w.terminate();
      } catch {
        // Ignore termination errors
      }
    }
  }
}
