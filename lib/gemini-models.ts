export interface GeminiModelPreset {
  id: string;
  label: string;
  badge: string;
  tierTone: 'free' | 'pro';
  description: string;
}

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export const CURATED_GEMINI_MODELS: GeminiModelPreset[] = [
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    badge: 'Free / Best & Fast',
    tierTone: 'free',
    description: 'Recommended free-tier default for multi-scene documentary planning.',
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash Lite',
    badge: 'Free / Ultra-Fast',
    tierTone: 'free',
    description: 'Lowest latency and highest throughput for quick documentary drafts.',
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    badge: 'High Reasoning / Quality',
    tierTone: 'pro',
    description: 'Deepest narrative structure and research accuracy for complex scripts.',
  },
];

export function findCuratedModel(modelId: string): GeminiModelPreset | undefined {
  return CURATED_GEMINI_MODELS.find((preset) => preset.id === modelId);
}
