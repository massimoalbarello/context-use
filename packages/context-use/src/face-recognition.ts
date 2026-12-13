import { customFaceRecognition } from '#backend/face-recognition/main.ts';
import { LocalFaceAnalyzer } from '#backend/lib/face-analysis/local-analyzer.ts';

/** Analyze existing and new images with the local model. Compiled hosts also need
 * faceRecognitionBuild() from @context-use/context-use/face-recognition/build.
 */
export function faceRecognition({ faceAnalyzerPath }: { faceAnalyzerPath?: string } = {}) {
  return customFaceRecognition(
    ({ dataDirectory }) =>
      new LocalFaceAnalyzer({ dataFolder: dataDirectory, binaryPath: faceAnalyzerPath }),
  );
}
