import { faceRecognition } from '@context-use/context-use/face-recognition';
import { serve } from './serve.ts';

await serve({ faceRecognition: faceRecognition() });
