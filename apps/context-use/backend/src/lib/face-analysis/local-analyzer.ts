import { chmod, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { ReadableStreamDefaultReader } from 'node:stream/web';
import type { BunFile, Subprocess } from 'bun';
import { z } from 'zod';
import { MAX_FACES_PER_IMAGE } from '#backend/models/faces/model.ts';
import type { FaceModelStatus } from '#backend/models/faces/processing.ts';
import {
  type AnalyzedFace,
  AnalyzedFaceSchema,
  type FaceAnalysis,
  FaceAnalysisError,
  type FaceAnalyzer,
  MAX_FACE_CROP_BYTES,
} from './analyzer.ts';
import { faceModelsDownloaded, prepareFaceModels } from './model-files.ts';
import { LOCAL_FACE_MODEL } from './models.ts';

const MAX_RESPONSE_CHARACTERS = 2_000_000;
const MAX_IMAGE_BYTES = 20_971_520;
const OWNER_EXECUTABLE_MODE = 0o700;
const MAX_DECODED_PIXELS = 16_000_000;

import { FACE_ENGINE_ASSET_FOLDER } from '../embedded-folders.ts';

const PREPARATION_TIMEOUT_MS = 90_000;
const NativeFaceSchema = z.object({
  box: AnalyzedFaceSchema.shape.box,
  score: AnalyzedFaceSchema.shape.detectionScore,
  embedding: AnalyzedFaceSchema.shape.embedding,
});
const NativeResultSchema = z.object({ faces: z.array(NativeFaceSchema).max(MAX_FACES_PER_IMAGE) });

type NativeProcess = Subprocess<'pipe', 'pipe', 'inherit'>;
type PreparedRuntime = { binary: string; models: string[] };

/** An inference-only child per image; release its model memory before the next upload. */
export class LocalFaceAnalyzer implements FaceAnalyzer {
  readonly model = LOCAL_FACE_MODEL;
  private health: FaceModelStatus = {
    state: 'unchecked',
    downloaded: false,
    error: null,
    checkedAt: null,
  };
  private inspected = false;
  private readonly directory: string;
  private child: NativeProcess | null = null;
  private reader: ReadableStreamDefaultReader<string> | null = null;
  private buffered = '';
  private busy = false;
  private preparation: Promise<PreparedRuntime> | null = null;
  private readonly stopping = new AbortController();

  private readonly binaryPath?: string;

  constructor({ dataFolder, binaryPath }: { dataFolder: string; binaryPath?: string }) {
    this.binaryPath = binaryPath;
    this.directory = join(dataFolder, 'runtime', 'face-analysis');
  }

  async status(): Promise<FaceModelStatus> {
    if (!this.inspected && this.health.state === 'unchecked') {
      const downloaded = await faceModelsDownloaded(join(this.directory, 'models'));
      if (!this.inspected && this.health.state === 'unchecked') {
        this.health = {
          ...this.health,
          downloaded,
          state: downloaded ? 'unchecked' : 'not_downloaded',
        };
        this.inspected = true;
      }
    }
    return { ...this.health };
  }

  async check(signal: AbortSignal): Promise<void> {
    if (this.busy) {
      throw new FaceAnalysisError('An image is processing. Check the model after it finishes.');
    }
    this.busy = true;
    this.health = { ...this.health, state: 'checking', error: null };
    const bounded = AbortSignal.any([
      signal,
      this.stopping.signal,
      AbortSignal.timeout(PREPARATION_TIMEOUT_MS),
    ]);
    const interrupted = Promise.withResolvers<never>();
    const abort = () => {
      this.child?.kill();
      interrupted.reject(bounded.reason);
    };
    bounded.addEventListener('abort', abort, { once: true });
    try {
      // An explicit check revalidates cached bytes before proving the native model handshake.
      bounded.throwIfAborted();
      this.health.downloaded = await Promise.race([
        faceModelsDownloaded(join(this.directory, 'models')),
        interrupted.promise,
      ]);
      this.preparation = null;
      bounded.throwIfAborted();
      await Promise.race([this.start(bounded), interrupted.promise]);
    } catch (error) {
      this.markUnavailable(error);
      throw error;
    } finally {
      bounded.removeEventListener('abort', abort);
      await this.stop();
      this.busy = false;
    }
  }

  async prepare(): Promise<void> {
    await this.runtime();
  }

  async analyze({
    ownerId,
    image,
    signal,
  }: Parameters<FaceAnalyzer['analyze']>[0]): Promise<FaceAnalysis> {
    if (this.busy) {
      throw new FaceAnalysisError(
        'Face analysis is busy. Retry this image when the current analysis finishes.',
      );
    }
    if (image.size > MAX_IMAGE_BYTES) {
      throw new FaceAnalysisError(
        'Face analysis supports images up to 20 MB. The original asset is saved.',
      );
    }
    this.busy = true;
    let workspace: string | undefined;
    let started = false;
    const interrupted = Promise.withResolvers<never>();
    const abort = () => {
      this.child?.kill();
      interrupted.reject(signal.reason);
    };
    signal.addEventListener('abort', abort, { once: true });
    try {
      signal.throwIfAborted();
      await Promise.race([this.start(signal), interrupted.promise]);
      started = true;
      signal.throwIfAborted();
      const ownerFolder = join(
        this.directory,
        new Bun.CryptoHasher('sha256').update(ownerId).digest('hex'),
      );
      await mkdir(ownerFolder, { recursive: true, mode: 0o700 });
      workspace = await mkdtemp(join(ownerFolder, 'request-'));
      const imagePath = join(workspace, 'image');
      await Bun.write(imagePath, image);
      this.child!.stdin.write(`${JSON.stringify({ image: imagePath, crops: workspace })}\n`);
      await this.child!.stdin.flush();
      const value: unknown = JSON.parse(await this.line());
      if (typeof value === 'object' && value !== null && 'error' in value) {
        throw new FaceAnalysisError(
          'Image could not be analyzed. It may be damaged or exceed the 16-megapixel limit.',
        );
      }
      const { faces } = NativeResultSchema.parse(value);
      const result: AnalyzedFace[] = [];
      for (const [index, face] of faces.entries()) {
        const file = Bun.file(join(workspace, `${index}.jpg`));
        if (file.size === 0 || file.size > MAX_FACE_CROP_BYTES) {
          throw new FaceAnalysisError('Face analyzer returned an invalid crop.');
        }
        result.push({
          box: face.box,
          detectionScore: face.score,
          embedding: face.embedding,
          crop: new Blob([await file.bytes()], { type: 'image/jpeg' }),
        });
      }
      return { model: this.model, faces: result };
    } catch (error) {
      await this.stop();
      if (!started) {
        this.markUnavailable(error);
      }
      if (signal.aborted) {
        throw new FaceAnalysisError(
          'Face analysis timed out. The original asset is saved; you can retry it.',
        );
      }
      throw error;
    } finally {
      signal.removeEventListener('abort', abort);
      await this.stop();
      if (workspace) {
        await rm(workspace, { recursive: true, force: true });
      }
      this.busy = false;
    }
  }

  private markUnavailable(error: unknown) {
    this.health = {
      ...this.health,
      state: 'unavailable',
      error:
        error instanceof FaceAnalysisError
          ? error.message
          : 'The face model could not be loaded. Check the model to retry.',
      checkedAt: new Date().toISOString(),
    };
  }

  async close(): Promise<void> {
    this.stopping.abort();
    await Promise.allSettled([this.preparation, this.stop()]);
  }

  private runtime(): Promise<PreparedRuntime> {
    this.preparation ??= this.prepareRuntime().catch((error) => {
      this.preparation = null;
      throw error;
    });
    return this.preparation;
  }

  private async prepareRuntime(): Promise<PreparedRuntime> {
    const signal = AbortSignal.any([
      this.stopping.signal,
      AbortSignal.timeout(PREPARATION_TIMEOUT_MS),
    ]);
    signal.throwIfAborted();
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const binary = await this.binary();
    const models = await prepareFaceModels({
      directory: join(this.directory, 'models'),
      signal,
    });
    this.inspected = true;
    this.health = { ...this.health, downloaded: true };
    return { binary, models };
  }

  private async start(signal: AbortSignal): Promise<void> {
    const { binary, models } = await this.runtime();
    signal.throwIfAborted();
    this.stopping.signal.throwIfAborted();
    const [detector, recognizer] = models;
    // Model verification and saved uploads leave temporary byte buffers. Reclaim them
    // before loading native weights so both runtimes fit on small instances.
    Bun.gc(true);
    this.child = Bun.spawn([binary, detector!, recognizer!], {
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'inherit',
      env: {
        ...process.env,
        OPENCV_IO_MAX_IMAGE_PIXELS: String(MAX_DECODED_PIXELS),
        OPENCV_LOG_LEVEL: 'ERROR',
      },
    });
    if (process.platform === 'linux') {
      // Prefer losing this disposable child over the app if the instance runs out of memory.
      // Some hosts restrict procfs writes; normal bounds still apply there.
      await Bun.write(`/proc/${this.child.pid}/oom_score_adj`, '1000').catch(() => undefined);
    }
    this.reader = this.child.stdout.pipeThrough(new TextDecoderStream()).getReader();
    this.buffered = '';
    const ready: unknown = JSON.parse(await this.line());
    if (!ready || typeof ready !== 'object' || !('ready' in ready) || ready.ready !== true) {
      throw new FaceAnalysisError('Face analyzer did not become ready.');
    }
    this.health = {
      state: 'ready',
      downloaded: true,
      error: null,
      checkedAt: new Date().toISOString(),
    };
  }

  private async binary(): Promise<string> {
    if (this.binaryPath) {
      return this.binaryPath;
    }
    if (!Bun.isStandaloneExecutable) {
      const sourceBinary = resolve(
        import.meta.dir,
        '../../../.cache/face-engine-host/face-analyzer',
      );
      if (!(await Bun.file(sourceBinary).exists())) {
        throw new FaceAnalysisError(
          'Face analyzer is unavailable. Build the native engine or supply its executable using faceAnalyzerPath.',
        );
      }
      return sourceBinary;
    }
    const embedded = (Bun.embeddedFiles as readonly BunFile[]).find(
      (file) => file.name === `${FACE_ENGINE_ASSET_FOLDER}/face-analyzer`,
    );
    if (!embedded) {
      throw new FaceAnalysisError('The application does not contain its face analyzer.');
    }
    const bytes = await embedded.bytes();
    const hash = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
    const destination = join(this.directory, `analyzer-${hash}`);
    const installed = Bun.file(destination);
    if (
      !(await installed.exists()) ||
      installed.size !== bytes.byteLength ||
      new Bun.CryptoHasher('sha256').update(await installed.bytes()).digest('hex') !== hash
    ) {
      await Bun.write(destination, bytes);
    }
    await chmod(destination, OWNER_EXECUTABLE_MODE);
    return destination;
  }

  private async line(): Promise<string> {
    while (!this.buffered.includes('\n')) {
      const next = await this.reader!.read();
      if (next.done) {
        throw new FaceAnalysisError('Face analyzer stopped unexpectedly. Retry the image.');
      }
      this.buffered += next.value;
      if (this.buffered.length > MAX_RESPONSE_CHARACTERS) {
        throw new FaceAnalysisError('Face analyzer response exceeds its size limit.');
      }
    }
    const end = this.buffered.indexOf('\n');
    const line = this.buffered.slice(0, end);
    this.buffered = this.buffered.slice(end + 1);
    return line;
  }

  private async stop(): Promise<void> {
    const child = this.child;
    this.child = null;
    if (child) {
      child.kill();
      await child.exited;
    }
    const reader = this.reader;
    this.reader = null;
    await reader?.cancel().catch(() => undefined);
    this.buffered = '';
  }
}
