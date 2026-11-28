'use client';

import { useCallback, useState } from 'react';
import {
  AlertCircle,
  Clapperboard,
  Cpu,
  FileText,
  KeyRound,
  Loader2,
  Minus,
  Palette,
  Plus,
  RefreshCw,
  Sparkles,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { CanvasVideoPlayer } from '@/components/CanvasVideoPlayer';
import { useVoiceover } from '@/hooks/use-voiceover';
import { CURATED_GEMINI_MODELS, findCuratedModel } from '@/lib/gemini-models';
import {
  buildDocumentaryGeneratedCode,
  generateVideoPlan,
  type PlannerError,
} from '@/lib/gemini-planner';
import { STYLE_PRESETS } from '@/lib/templates';
import type {
  AspectRatio,
  InputMode,
  StyleMode,
  VideoProject,
  VideoScene,
  VideoTemplate,
} from '@/types/studio';

interface NewProjectViewProps {
  apiKey: string;
  hasApiKey: boolean;
  selectedModel: string;
  mode: InputMode;
  promptText: string;
  styleMode: StyleMode;
  customStyle: string;
  aspectRatio: AspectRatio;
  selectedTemplate: VideoTemplate | null;
  activeProject: VideoProject | null;
  onModeChange: (mode: InputMode) => void;
  onPromptTextChange: (text: string) => void;
  onStyleModeChange: (mode: StyleMode) => void;
  onCustomStyleChange: (text: string) => void;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  onSelectModel: (modelId: string) => void;
  onClearTemplate: () => void;
  onProjectGenerated: (project: VideoProject) => void;
  onUpdateActiveProject: (project: VideoProject) => void;
  onGoToProfile: () => void;
}

const ASPECT_OPTIONS: Array<{
  value: AspectRatio;
  label: string;
  frameClass: string;
}> = [
  { value: '9:16', label: 'Portrait', frameClass: 'h-5 w-3' },
  { value: '16:9', label: 'Widescreen', frameClass: 'h-3.5 w-6' },
  { value: '1:1', label: 'Square', frameClass: 'h-4 w-4' },
];

const SPEED_OPTIONS = [0.9, 1.0, 1.15] as const;

export function NewProjectView({
  apiKey,
  hasApiKey,
  selectedModel,
  mode,
  promptText,
  styleMode,
  customStyle,
  aspectRatio,
  selectedTemplate,
  activeProject,
  onModeChange,
  onPromptTextChange,
  onStyleModeChange,
  onCustomStyleChange,
  onAspectRatioChange,
  onSelectModel,
  onClearTemplate,
  onProjectGenerated,
  onUpdateActiveProject,
  onGoToProfile,
}: NewProjectViewProps) {
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{
    message: string;
    isKeyIssue: boolean;
    isModelIssue: boolean;
  } | null>(null);
  const [needsKeyPrompt, setNeedsKeyPrompt] = useState(false);

  const [voiceoverEnabled, setVoiceoverEnabled] = useState(false);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('');
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const {
    isSupported: voiceoverSupported,
    voices,
    speakText,
    stopSpeaking,
  } = useVoiceover();

  const handleSpeakScene = useCallback(
    (text: string) => {
      speakText(text, {
        voiceURI: selectedVoiceURI || undefined,
        rate: speechRate,
      });
    },
    [speakText, selectedVoiceURI, speechRate]
  );

  const curatedMatch = findCuratedModel(selectedModel);

  async function handleGenerate() {
    setErrorInfo(null);

    if (!hasApiKey || !apiKey.trim()) {
      setNeedsKeyPrompt(true);
      return;
    }

    if (!promptText.trim()) {
      setErrorInfo({
        isKeyIssue: false,
        isModelIssue: false,
        message:
          mode === 'describe'
            ? 'Please enter a documentary topic or idea first. (অনুগ্রহ করে ডকুমেন্টারি বিষয়টি লিখুন।)'
            : 'Please enter or paste your narration script first. (অনুগ্রহ করে আপনার স্ক্রিপ্ট লিখুন।)',
      });
      return;
    }

    setNeedsKeyPrompt(false);
    setIsGenerating(true);
    stopSpeaking();

    try {
      const project = await generateVideoPlan({
        apiKey,
        model: selectedModel,
        mode,
        promptText,
        styleMode,
        customStyle,
        aspectRatio,
        templateId: selectedTemplate?.id,
        templateTitle: selectedTemplate?.title,
        styleDirection: selectedTemplate?.styleDirection,
      });

      onProjectGenerated(project);
    } catch (err: unknown) {
      const plannerErr = err as Partial<PlannerError>;
      setErrorInfo({
        isKeyIssue:
          plannerErr.code === 'missing_key' || plannerErr.code === 'invalid_key',
        isModelIssue:
          plannerErr.code === 'invalid_model' || plannerErr.code === 'quota',
        message:
          plannerErr.message ??
          'Unexpected error while generating documentary plan. Please retry.',
      });
    } finally {
      setIsGenerating(false);
    }
  }

  function handleSceneUpdate(
    sceneIndex: number,
    patch: { durationDelta?: number; caption?: string }
  ) {
    if (!activeProject) return;

    let cursor = 0;
    const updatedScenes: VideoScene[] = activeProject.scenes.map((scene, idx) => {
      const currentDuration = Math.max(2, Math.round(scene.endSec - scene.startSec));
      const nextDuration =
        idx === sceneIndex && typeof patch.durationDelta === 'number'
          ? Math.max(2, Math.min(20, currentDuration + patch.durationDelta))
          : currentDuration;

      const startSec = cursor;
      const endSec = startSec + nextDuration;
      cursor = endSec;

      return {
        ...scene,
        startSec,
        endSec,
        caption:
          idx === sceneIndex && typeof patch.caption === 'string'
            ? patch.caption
            : scene.caption,
      };
    });

    const updatedProject: VideoProject = {
      ...activeProject,
      totalDurationSec: cursor,
      scenes: updatedScenes,
      generatedCode: buildDocumentaryGeneratedCode({
        title: activeProject.title,
        detectedStyle: activeProject.detectedStyle,
        aspectRatio: activeProject.aspectRatio,
        totalDurationSec: cursor,
        scenes: updatedScenes,
      }),
    };

    onUpdateActiveProject(updatedProject);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#232938] pb-5">
        <div className="space-y-1.5 min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Documentary Studio
          </h1>
          <p className="text-sm sm:text-base text-slate-400">
            AI adapts map routes, evidence boards, comparisons, stats, and stamps to your topic.
          </p>
        </div>

        {/* Active Model Indicator */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#141821] border border-[#232938] px-3 py-2 self-start sm:self-auto max-w-full">
          <Cpu className="h-4 w-4 text-[#8B5CF6] shrink-0" aria-hidden="true" />
          <span className="text-xs font-mono text-white truncate max-w-[150px] sm:max-w-[180px]">
            {selectedModel}
          </span>
          <span
            className={`rounded-md px-2 py-0.5 text-[10px] font-medium whitespace-nowrap ${
              curatedMatch?.tierTone === 'pro'
                ? 'bg-indigo-500/15 text-indigo-300'
                : 'bg-emerald-500/15 text-emerald-300'
            }`}
          >
            {curatedMatch ? curatedMatch.badge : 'Custom'}
          </span>
          <button
            type="button"
            onClick={onGoToProfile}
            className="text-xs font-medium text-[#A5B4FC] hover:text-white underline underline-offset-2 whitespace-nowrap ml-0.5"
          >
            Change
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Controls, Mode, Style Direction & Voiceover */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          {selectedTemplate && (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#141821] border border-[#6366F1]/40 px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs text-[#A5B4FC] font-medium">Active Template</p>
                <p className="text-sm font-medium text-white truncate">
                  {selectedTemplate.title} · {selectedTemplate.aspectRatio}
                </p>
              </div>
              <button
                type="button"
                onClick={onClearTemplate}
                aria-label="Clear selected template"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[#1C2230] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <section className="rounded-2xl bg-[#141821] border border-[#232938] p-4 sm:p-5 space-y-5">
            {/* Quick Model Switcher */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="quick-model-select"
                  className="text-xs font-medium text-slate-300"
                >
                  Gemini Model
                </label>
                <button
                  type="button"
                  onClick={onGoToProfile}
                  className="text-xs text-[#A5B4FC] hover:text-white transition-colors"
                >
                  Custom ID in Profile
                </button>
              </div>
              <select
                id="quick-model-select"
                value={curatedMatch ? selectedModel : '__custom__'}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__custom__') {
                    onGoToProfile();
                  } else {
                    onSelectModel(val);
                    setErrorInfo(null);
                  }
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#0B0D12] border border-[#232938] focus:border-[#6366F1] px-3.5 py-2 text-xs sm:text-sm text-white outline-none transition-colors"
              >
                {CURATED_GEMINI_MODELS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.id} — {preset.badge}
                  </option>
                ))}
                {!curatedMatch && (
                  <option value="__custom__">
                    Custom: {selectedModel}
                  </option>
                )}
              </select>
            </div>

            {/* Input Mode Toggle */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-300">
                Input Mode
              </span>
              <div
                role="tablist"
                aria-label="Video Input Mode"
                className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0B0D12] border border-[#232938] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'describe'}
                  onClick={() => onModeChange('describe')}
                  className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] ${
                    mode === 'describe'
                      ? 'bg-[#1D2333] text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Sparkles className="h-4 w-4 shrink-0 text-[#8B5CF6]" aria-hidden="true" />
                  <span>Describe</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'script'}
                  onClick={() => onModeChange('script')}
                  className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] ${
                    mode === 'script'
                      ? 'bg-[#1D2333] text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <FileText className="h-4 w-4 shrink-0 text-[#6366F1]" aria-hidden="true" />
                  <span>Script</span>
                </button>
              </div>
            </div>

            {/* Topic / Script Input */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-4">
                <label
                  htmlFor="project-prompt-input"
                  className="text-xs font-medium text-slate-300"
                >
                  {mode === 'describe'
                    ? 'Documentary Topic or Story Idea'
                    : 'Full Narration / Script'}
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {promptText.length} chars
                </span>
              </div>

              <textarea
                id="project-prompt-input"
                value={promptText}
                onChange={(e) => {
                  onPromptTextChange(e.target.value);
                  if (errorInfo) setErrorInfo(null);
                }}
                rows={4}
                placeholder={
                  mode === 'describe'
                    ? 'Example: Explain the 1971 D.B. Cooper skyjacking, the two main suspect theories, and why the FBI closed the case...'
                    : 'Paste your documentary narration script here. Gemini will segment it into 6-12 visual scenes...'
                }
                className="w-full min-h-[120px] rounded-xl bg-[#0B0D12] border border-[#232938] focus:border-[#6366F1] p-3.5 text-sm text-white placeholder:text-slate-500 outline-none transition-colors resize-y"
              />
            </div>

            {/* Documentary Style Mode & Custom Creative Direction */}
            <div className="space-y-3 rounded-xl bg-[#0B0D12] border border-[#232938] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
                  <Palette className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
                  <span>Visual Style Direction</span>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#141821] border border-[#232938] p-1">
                <button
                  type="button"
                  onClick={() => onStyleModeChange('auto')}
                  aria-pressed={styleMode === 'auto'}
                  className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    styleMode === 'auto'
                      ? 'bg-[#6366F1]/20 text-white border border-[#6366F1]/40'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  <Wand2 className="h-3.5 w-3.5 text-[#A5B4FC]" aria-hidden="true" />
                  <span>Auto by Topic</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStyleModeChange('custom')}
                  aria-pressed={styleMode === 'custom'}
                  className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    styleMode === 'custom'
                      ? 'bg-[#6366F1]/20 text-white border border-[#6366F1]/40'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  <span>Custom Style</span>
                </button>
              </div>

              {/* Quick Style Preset Chips */}
              <div className="flex flex-wrap gap-1.5">
                {STYLE_PRESETS.map((preset) => {
                  const isActive =
                    styleMode === 'custom' &&
                    customStyle.trim() === preset.instruction.trim();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onStyleModeChange('custom');
                        onCustomStyleChange(preset.instruction);
                      }}
                      className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[#6366F1]/20 border-[#6366F1] text-white'
                          : 'bg-[#141821] border-[#232938] text-slate-300 hover:text-white hover:border-[#343D54]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {styleMode === 'custom' ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-style-input"
                    className="block text-[11px] font-medium text-slate-400"
                  >
                    Custom Style / Creative Direction
                  </label>
                  <textarea
                    id="custom-style-input"
                    rows={2}
                    value={customStyle}
                    onChange={(e) => onCustomStyleChange(e.target.value)}
                    placeholder="e.g. Use map routes with crimson pins, CLOSED FILE chapter cards, two-theory comparison boards, and UNCONFIRMED stamps..."
                    className="w-full rounded-lg bg-[#141821] border border-[#232938] focus:border-[#6366F1] p-2.5 text-xs text-white placeholder:text-slate-500 outline-none resize-y"
                  />
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Gemini automatically picks the best mix of map routes, case-file boards, comparisons, stats, and stamps for your topic.
                </p>
              )}
            </div>

            {/* Aspect Ratio Selector */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-300">
                Aspect Ratio
              </span>
              <div className="grid grid-cols-3 gap-2">
                {ASPECT_OPTIONS.map((option) => {
                  const selected = aspectRatio === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => onAspectRatioChange(option.value)}
                      aria-pressed={selected}
                      className={`min-h-[50px] flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs sm:text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] ${
                        selected
                          ? 'bg-[#6366F1]/15 border-[#6366F1] text-white'
                          : 'bg-[#0B0D12] border-[#232938] text-slate-400 hover:text-white hover:border-[#343D54]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`rounded-[3px] border-2 ${option.frameClass} ${
                          selected ? 'border-[#A5B4FC]' : 'border-slate-500'
                        }`}
                      />
                      <span className="font-mono tabular-nums">{option.value}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Free Browser AI Voiceover Controls */}
            <div className="rounded-xl bg-[#0B0D12] border border-[#232938] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {voiceoverEnabled ? (
                    <Volume2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <span className="block text-xs font-medium text-white">
                      Enable Voiceover
                    </span>
                    <span className="block text-[11px] text-slate-400 truncate">
                      Free browser narration in sync
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={voiceoverEnabled}
                  disabled={!voiceoverSupported}
                  onClick={() => {
                    const next = !voiceoverEnabled;
                    setVoiceoverEnabled(next);
                    if (!next) stopSpeaking();
                  }}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] ${
                    voiceoverEnabled
                      ? 'bg-[#6366F1] border-[#8B5CF6]'
                      : 'bg-[#1B2130] border-[#2B3347]'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      voiceoverEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {!voiceoverSupported && (
                <p className="text-[11px] text-amber-300/80">
                  Voiceover speech synthesis is unavailable on this browser or device.
                </p>
              )}

              {voiceoverSupported && voiceoverEnabled && (
                <div className="space-y-2.5 pt-1 border-t border-[#232938]">
                  <div className="space-y-1">
                    <label
                      htmlFor="voiceover-voice-select"
                      className="block text-[11px] font-medium text-slate-400"
                    >
                      Voice
                    </label>
                    <select
                      id="voiceover-voice-select"
                      value={selectedVoiceURI}
                      onChange={(e) => setSelectedVoiceURI(e.target.value)}
                      className="w-full min-h-[40px] rounded-lg bg-[#141821] border border-[#232938] focus:border-[#6366F1] px-3 py-1.5 text-xs text-white outline-none"
                    >
                      <option value="">System Default Voice</option>
                      {voices.map((voice) => (
                        <option key={voice.voiceURI} value={voice.voiceURI}>
                          {voice.name} ({voice.lang})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-400">
                      Speed
                    </span>
                    <div className="flex items-center gap-1.5">
                      {SPEED_OPTIONS.map((rate) => {
                        const active = speechRate === rate;
                        return (
                          <button
                            key={rate}
                            type="button"
                            onClick={() => setSpeechRate(rate)}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg font-mono text-xs tabular-nums border transition-colors ${
                              active
                                ? 'bg-[#6366F1]/20 border-[#6366F1] text-white'
                                : 'bg-[#141821] border-[#232938] text-slate-400 hover:text-white'
                            }`}
                          >
                            {rate}x
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Missing Key Alert */}
            {(!hasApiKey || needsKeyPrompt) && (
              <div
                role="alert"
                className="flex flex-col gap-3 rounded-xl bg-amber-500/10 border border-amber-500/30 p-4"
              >
                <div className="flex items-start gap-3">
                  <KeyRound
                    className="h-5 w-5 text-amber-300 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-amber-100">
                      Gemini API key required
                    </p>
                    <p className="text-xs text-amber-200/80">
                      Save your personal Gemini API key in Profile to generate documentaries. (ডকুমেন্টারি তৈরি করতে Profile থেকে আপনার Gemini API key যোগ করুন।)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onGoToProfile}
                  className="min-h-[44px] w-full rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 px-4 py-2 text-xs font-semibold text-amber-100 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  Go to Profile &amp; Add API Key
                </button>
              </div>
            )}

            {/* Generation Error Alert with Retry */}
            {errorInfo && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 space-y-3"
              >
                <div className="flex items-start gap-3 text-sm text-rose-200">
                  <AlertCircle
                    className="h-5 w-5 text-rose-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span className="leading-relaxed break-words">{errorInfo.message}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGenerate}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 px-3.5 py-2 text-xs font-medium text-rose-100 transition-colors"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                  {(errorInfo.isKeyIssue || errorInfo.isModelIssue) && (
                    <button
                      type="button"
                      onClick={onGoToProfile}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#1B2130] hover:bg-[#232B3E] border border-[#2B3347] px-3.5 py-2 text-xs font-medium text-white transition-colors"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {errorInfo.isModelIssue
                          ? 'Switch Model in Profile'
                          : 'Check Key in Profile'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Generate Documentary Video CTA */}
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-6 py-3 text-sm sm:text-base font-semibold text-white shadow-lg shadow-indigo-500/20 hover:opacity-95 active:scale-[0.99] disabled:opacity-60 transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin shrink-0" aria-hidden="true" />
                  <span>Generating Documentary...</span>
                </>
              ) : (
                <>
                  <Clapperboard className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>
                    {activeProject
                      ? 'Regenerate Documentary Video'
                      : 'Generate Documentary Video'}
                  </span>
                </>
              )}
            </button>
          </section>
        </div>

        {/* Right Column: Live Documentary Canvas Player & Scene Timing Editor */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          <CanvasVideoPlayer
            key={activeProject?.id ?? 'empty-stage'}
            project={activeProject}
            previewAspectRatio={aspectRatio}
            isGenerating={isGenerating}
            voiceoverEnabled={voiceoverSupported && voiceoverEnabled}
            onSpeakScene={handleSpeakScene}
            onStopVoiceover={stopSpeaking}
          />

          {activeProject && !isGenerating && (
            <section
              aria-label="Documentary Style and Scene Timing"
              className="rounded-2xl bg-[#141821] border border-[#232938] p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#232938] pb-3.5">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-semibold text-white">
                      Scene Timing &amp; Captions
                    </h2>
                    <span className="text-xs font-mono text-[#A5B4FC]">
                      {activeProject.detectedStyle}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">{activeProject.styleNotes}</p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-300 shrink-0">
                  Total: {activeProject.totalDurationSec}s
                </span>
              </div>

              <div className="divide-y divide-[#232938]">
                {activeProject.scenes.map((scene, idx) => {
                  const durationSec = Math.max(
                    2,
                    Math.round(scene.endSec - scene.startSec)
                  );
                  return (
                    <div
                      key={scene.id}
                      className="py-4 first:pt-0 last:pb-0 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                          <span className="text-[#A5B4FC]">
                            Scene {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="text-slate-300">{scene.layout}</span>
                          {scene.stamp && (
                            <>
                              <span aria-hidden="true" className="text-slate-600">·</span>
                              <span className="text-amber-300">{scene.stamp}</span>
                            </>
                          )}
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="text-slate-400">
                            {scene.startSec}s–{scene.endSec}s
                          </span>
                        </div>

                        <div className="inline-flex items-center gap-1 rounded-lg bg-[#0B0D12] border border-[#232938] p-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleSceneUpdate(idx, { durationDelta: -1 })
                            }
                            disabled={durationSec <= 2}
                            aria-label={`Decrease scene ${idx + 1} duration`}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-md text-slate-300 hover:bg-[#1B2130] disabled:opacity-40"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <span className="px-2 text-xs font-mono tabular-nums text-white">
                            {durationSec}s
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleSceneUpdate(idx, { durationDelta: 1 })
                            }
                            disabled={durationSec >= 20}
                            aria-label={`Increase scene ${idx + 1} duration`}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-md text-slate-300 hover:bg-[#1B2130] disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <h3 className="font-display text-sm sm:text-base font-semibold text-white">
                        {scene.headline}
                      </h3>

                      <div className="space-y-1">
                        <label
                          htmlFor={`scene-caption-${scene.id}`}
                          className="block text-[11px] font-medium text-slate-400"
                        >
                          Synced Caption / Narration
                        </label>
                        <input
                          id={`scene-caption-${scene.id}`}
                          type="text"
                          value={scene.caption}
                          onChange={(e) =>
                            handleSceneUpdate(idx, { caption: e.target.value })
                          }
                          placeholder="Enter synced caption for this scene..."
                          className="w-full min-h-[42px] rounded-xl bg-[#0B0D12] border border-[#232938] focus:border-[#6366F1] px-3 py-1.5 text-xs sm:text-sm text-white placeholder:text-slate-600 outline-none transition-colors"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
