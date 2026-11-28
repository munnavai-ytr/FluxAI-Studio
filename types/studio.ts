export type TabId = 'home' | 'new-project' | 'profile';

export type AspectRatio = '9:16' | '16:9' | '1:1';

export type InputMode = 'describe' | 'script';

export type StyleMode = 'auto' | 'custom';

export type SceneLayout =
  | 'map-route'
  | 'chapter-card'
  | 'comparison-vs'
  | 'evidence-board'
  | 'stat-stamp'
  | 'timeline-flow';

export type CameraMotion =
  | 'zoom-in'
  | 'pan-right'
  | 'pan-left'
  | 'pulse-focus'
  | 'drift';

export type TemplateVisualKind =
  | 'historical-map'
  | 'closed-file'
  | 'two-theories'
  | 'tech-numbers'
  | 'timeline-points'
  | 'investigative-reel';

export interface MapPoint {
  label: string;
  x: number;
  y: number;
}

export interface ComparisonCard {
  title: string;
  points: string[];
  badge?: string;
}

export interface BoardNode {
  label: string;
  role: string;
  x: number;
  y: number;
}

export interface VideoTemplate {
  id: string;
  title: string;
  subtitle: string;
  aspectRatio: Extract<AspectRatio, '9:16' | '16:9'>;
  durationLabel: string;
  category: string;
  defaultMode: InputMode;
  starterPrompt: string;
  styleDirection: string;
  visualKind: TemplateVisualKind;
}

export interface VideoScene {
  id: string;
  layout: SceneLayout;
  chapterLabel?: string;
  headline: string;
  subtext: string;
  caption: string;
  mapPoints?: MapPoint[];
  leftCard?: ComparisonCard;
  rightCard?: ComparisonCard;
  nodes?: BoardNode[];
  bigStat?: string;
  stamp?: string;
  cameraMotion: CameraMotion;
  startSec: number;
  endSec: number;
  bgColors: [string, string];
  accentColor: string;
}

export interface VideoProject {
  id: string;
  title: string;
  detectedStyle: string;
  styleNotes: string;
  mode: InputMode;
  promptText: string;
  styleMode: StyleMode;
  customStyle: string;
  aspectRatio: AspectRatio;
  totalDurationSec: number;
  scenes: VideoScene[];
  generatedCode: string;
  timestamp: string;
  templateId?: string;
  templateTitle?: string;
}
