import {
  customFaceRecognition,
  type FaceAnalyzer,
} from '@context-use/context-use/face-recognition/custom';
import { serve } from './serve.ts';

const model: FaceAnalyzer['model'] = {
  name: 'Fixture analyzer',
  analysisVersion: 'fixture-v1',
  embeddingSpace: 'fixture-space',
  dimensions: 2,
  metric: 'cosine',
  defaultThreshold: 0.5,
  supportedMediaTypes: ['image/jpeg'],
};

await serve({
  faceRecognition: customFaceRecognition(({ dataDirectory }) => ({
    model,
    status: async () => ({ state: 'ready', downloaded: false, checkedAt: null, error: null }),
    check: async () => {},
    async analyze({ image }) {
      if (image.type !== 'image/jpeg' || !(await image.bytes()).length) {
        throw new Error('Expected an uploaded JPEG');
      }
      return { model, faces: [] };
    },
    async close() {
      await Bun.write(`${dataDirectory}/analyzer-closed`, model.name);
    },
  })),
});
