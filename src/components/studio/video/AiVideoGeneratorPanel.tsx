"use client";

import Link from "next/link";
import { useState } from "react";
import { btnPrimary, btnSecondary } from "@/lib/ui/button-classes";
import {
  CHARACTER_MOTIONS,
  type CharacterMotion,
} from "@/lib/ai/character-motion";
import {
  CAMERA_MOTIONS,
  VIDEO_STYLES,
  type CameraMotion,
} from "@/lib/ai/video-provider";
import { VIDEO_PROMPT_EXAMPLES, type VideoEnhancePreset } from "@/lib/ai/video-prompt";
import { getVideoLimits, type VideoMode } from "@/lib/ai/video-limits";
import { captureAndUploadLastFrame } from "@/lib/video-client/capture-last-frame";
import type { VisualClip } from "@/lib/video-timeline/timeline-types";
import { PromptAssistCard, type PromptAssistResult } from "./PromptAssistCard";
import { PromptImproveControl } from "./PromptImproveControl";
import { SafeImg, SafeVideo } from "@/components/media/SafeMedia";

const CONTINUE_TRANSITION_SEC = 0.25;

/** Client-side frame capture is best effort; stop retrying a shot so failures can't stall generation. */
const MAX_CAPTURE_ATTEMPTS = 2;

type JobState = {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  durationSec: number;
  mature: boolean;
  total: number;
  completed: number;
  canContinue?: boolean;
  promptUsed?: string;
  promptSource?: string;
  captureTarget?: { shotIndex: number; videoUrl: string };
  continuationLabel?: string;
  error?: string;
  shots?: {
    durationSec: number;
    motion: CameraMotion;
    caption?: string;
    imageUrl?: string;
    videoUrl?: string;
    mediaType?: "image" | "video";
    sourceDurationSec?: number;
    creditName?: string;
    creditUrl?: string;
  }[];
};

type Props = {
  onAddClip: (clip: VisualClip) => void;
  availableAssets: { id: string; name: string; url: string; kind: "image" | "video" | "gif"; mature?: boolean }[];
  initialPrompt?: string;
  initialMotion?: CameraMotion;
  initialCharacterMotion?: CharacterMotion;
  initialMotionLoop?: boolean;
  initialStyle?: string;
};

export function AiVideoGeneratorPanel({
  onAddClip,
  availableAssets,
  initialPrompt,
  initialMotion,
  initialCharacterMotion,
  initialMotionLoop,
  initialStyle,
}: Props) {
  const [mode, setMode] = useState<"text" | "image">("text");
  const [prompt, setPrompt] = useState(() => initialPrompt ?? "");
  const [selectedStyle, setSelectedStyle] = useState<string>(() => initialStyle ?? "cinematic");
  const [selectedMotion, setSelectedMotion] = useState<CameraMotion>(() => initialMotion ?? "zoom-in");
  const [selectedCharacterMotion, setSelectedCharacterMotion] = useState<CharacterMotion | "">(
    () => initialCharacterMotion ?? "",
  );
  const [motionLoop, setMotionLoop] = useState<boolean>(() => Boolean(initialMotionLoop));
  const [clipKind, setClipKind] = useState<VideoMode>("video");
  const [durationSec, setDurationSec] = useState<number>(getVideoLimits("video").defaultSec);
  const limits = getVideoLimits(clipKind);
  const [aspectRatio, setAspectRatio] = useState<"16:9" | "9:16" | "1:1">("16:9");
  const [selectedAssetId, setSelectedAssetId] = useState<string>("");
  const [generating, setGenerating] = useState(false);
  const [mature, setMature] = useState(false);
  const [autoImprove, setAutoImprove] = useState(true);
  const [improving, setImproving] = useState(false);
  const [assistResult, setAssistResult] = useState<PromptAssistResult | null>(null);
  const [undoState, setUndoState] = useState<{ previousPrompt: string; wasAccepted: boolean } | null>(null);
  const [acceptedAssist, setAcceptedAssist] = useState(false);
  const [copiedPromptUsed, setCopiedPromptUsed] = useState(false);
  const [error, setError] = useState("");
  const [savingToGallery, setSavingToGallery] = useState(false);
  const [savedGalleryPost, setSavedGalleryPost] = useState<{
    shortId: string;
    pageUrl: string;
    mature: boolean;
    visibility: string;
  } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [generatedPreview, setGeneratedPreview] = useState<{
    shots: {
      url: string;
      motion: CameraMotion;
      durationSec: number;
      caption?: string;
      mediaType: "image" | "video";
      sourceDurationSec?: number;
      creditName?: string;
      creditUrl?: string;
    }[];
    durationSec: number;
    prompt: string;
    promptUsed?: string;
    promptSource?: string;
    mature?: boolean;
    jobId: string;
    canContinue: boolean;
    continued: boolean;
    continuationLabel?: string;
    added?: boolean;
  } | null>(null);
  const [continueFrom, setContinueFrom] = useState<{ jobId: string; mode: "extend" | "next-shot" } | null>(null);

  const switchClipKind = (kind: VideoMode) => {
    setClipKind(kind);
    setDurationSec(getVideoLimits(kind).defaultSec);
  };

  const startContinue = (jobId: string, mode: "extend" | "next-shot") => {
    setContinueFrom({ jobId, mode });
    if (clipKind !== "video") switchClipKind("video");
    setMature(false);
    setError("");
    if (mode === "next-shot") {
      setPrompt("");
      setAcceptedAssist(false);
      setUndoState(null);
      setAssistResult(null);
    }
  };

  const handleImprovePrompt = async (preset: VideoEnhancePreset) => {
    const trimmed = prompt.trim();
    if (trimmed.length < 3) {
      setError("Prompt must be at least 3 characters.");
      return;
    }
    if (prompt.length > 500) {
      setError("Prompt must be 500 characters or fewer.");
      return;
    }
    setError("");
    setImproving(true);
    try {
      const res = await fetch("/api/ai/video/enhance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          preset,
          style: selectedStyle,
          motion: selectedMotion,
          ...(selectedCharacterMotion ? { characterMotion: selectedCharacterMotion } : {}),
          mode: clipKind,
          aspectRatio,
          safe: !mature,
          mature,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not improve prompt");
      }
      setAssistResult({
        original: data.original ?? trimmed,
        improved: data.improved,
        variants: data.variants,
        preset,
        source: data.source ?? "local",
        preserved: Array.isArray(data.preserved) ? data.preserved : [],
        added: Array.isArray(data.added) ? data.added : [],
        rejectedReason: data.rejectedReason,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not improve prompt");
    } finally {
      setImproving(false);
    }
  };

  const handleAcceptAssist = (acceptedText: string) => {
    setUndoState({ previousPrompt: prompt, wasAccepted: acceptedAssist });
    setPrompt(acceptedText);
    setAcceptedAssist(true);
    setAssistResult(null);
    setError("");
  };

  const handleUndoAssist = () => {
    if (!undoState) return;
    setPrompt(undoState.previousPrompt);
    setAcceptedAssist(undoState.wasAccepted);
    setUndoState(null);
    setError("");
  };

  const handleCopyPromptUsed = async () => {
    if (!generatedPreview?.promptUsed) return;
    try {
      await navigator.clipboard?.writeText(generatedPreview.promptUsed);
      setCopiedPromptUsed(true);
      setTimeout(() => setCopiedPromptUsed(false), 2000);
    } catch {
      /* ignore clipboard denial */
    }
  };

  const handleUsePromptUsed = () => {
    if (!generatedPreview?.promptUsed) return;
    setPrompt(generatedPreview.promptUsed.slice(0, 500));
    setAcceptedAssist(true);
    setUndoState(null);
    setAssistResult(null);
    setError("");
  };

  const handleSaveGeneratedToGallery = async () => {
    if (!generatedPreview || savingToGallery) return;
    setError("");
    setSavingToGallery(true);
    try {
      const res = await fetch(`/api/ai/video/jobs/${encodeURIComponent(generatedPreview.jobId)}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: (generatedPreview.prompt || "AI Video Creation").slice(0, 120),
          mature: Boolean(generatedPreview.mature),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        shortId?: string;
        pageUrl?: string;
        mature?: boolean;
        visibility?: string;
      };
      if (!res.ok || !data.shortId || !data.pageUrl) {
        throw new Error(data.error || "Failed to save video to gallery.");
      }
      setSavedGalleryPost({
        shortId: data.shortId,
        pageUrl: data.pageUrl,
        mature: Boolean(data.mature),
        visibility: data.visibility ?? "UNLISTED",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save video to gallery.");
    } finally {
      setSavingToGallery(false);
    }
  };

  const handleGenerateTextToVideo = async () => {
    if (!prompt.trim() || prompt.trim().length < 3) {
      setError("Prompt must be at least 3 characters.");
      return;
    }
    if (prompt.length > 500) {
      setError("Prompt must be 500 characters or fewer.");
      return;
    }
    if (durationSec < limits.minSec || durationSec > limits.maxSec) {
      setError(
        `Duration must be between ${limits.minSec} and ${limits.maxSec} seconds for ${clipKind === "gif" ? "GIFs" : "videos"}.`,
      );
      return;
    }
    setError("");
    setSavedGalleryPost(null);
    setGenerating(true);
    try {
      const created = await fetch("/api/ai/video/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          enhance: autoImprove && !acceptedAssist,
          style: selectedStyle,
          motion: selectedMotion,
          ...(selectedCharacterMotion ? { characterMotion: selectedCharacterMotion } : {}),
          mode: clipKind,
          durationSec,
          aspectRatio,
          safe: !mature,
          mature,
          ...(continueFrom ? { parentJobId: continueFrom.jobId, continueMode: continueFrom.mode } : {}),
        }),
      });
      const createdData = await created.json();
      if (!created.ok || !createdData.success) {
        throw new Error(createdData.error || "Failed to generate video");
      }
      let job: JobState = createdData.job;
      setProgress({ done: job.completed, total: job.total });
      const captureAttempts = new Map<number, number>();
      while (job.status === "queued" || job.status === "running") {
        const before = job.completed;
        const stepRes = await fetch(`/api/ai/video/jobs/${job.id}/step`, { method: "POST" });
        const stepData = await stepRes.json();
        if (!stepRes.ok || !stepData.success) {
          throw new Error(stepData.error || "Failed to generate video");
        }
        job = stepData.job;
        setProgress({ done: job.completed, total: job.total });
        const target = job.captureTarget;
        if (target && !job.mature) {
          const attempts = captureAttempts.get(target.shotIndex) ?? 0;
          if (attempts < MAX_CAPTURE_ATTEMPTS) {
            captureAttempts.set(target.shotIndex, attempts + 1);
            const captured = await captureAndUploadLastFrame<JobState>(job.id, target.shotIndex, target.videoUrl);
            if (captured) job = captured;
          }
        }
        if (job.completed === before && job.status === "running") {
          await new Promise((resolve) => setTimeout(resolve, 3000));
        }
      }
      if (job.status === "failed" || !job.shots) {
        throw new Error(job.error || "Video generation failed");
      }
      setGeneratedPreview({
        shots: job.shots.map((shot) => {
          const isVideo = Boolean(shot.videoUrl) || shot.mediaType === "video";
          return {
            url: (isVideo ? shot.videoUrl : shot.imageUrl) ?? shot.imageUrl ?? "",
            motion: shot.motion,
            durationSec: shot.durationSec,
            caption: shot.caption,
            mediaType: isVideo ? "video" : "image",
            sourceDurationSec: shot.sourceDurationSec,
            creditName: shot.creditName,
            creditUrl: shot.creditUrl,
          };
        }),
        durationSec: job.durationSec,
        prompt,
        promptUsed: job.promptUsed,
        promptSource: job.promptSource,
        mature: job.mature,
        jobId: job.id,
        canContinue: Boolean(job.canContinue),
        continued: Boolean(continueFrom),
        continuationLabel: job.continuationLabel,
      });
      setContinueFrom(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Video generation failed");
    } finally {
      setGenerating(false);
      setProgress(null);
    }
  };

  const handleAnimateImageToVideo = (assetUrl: string, assetName: string) => {
    const clipId = `clip-motion-${Date.now()}`;
    const newClip: VisualClip = {
      id: clipId,
      trackId: "visual-1",
      assetId: `asset-${Date.now()}`,
      url: assetUrl,
      name: `${assetName} (${selectedMotion}${motionLoop ? " loop" : ""})`,
      kind: "image",
      startSec: 0,
      endSec: durationSec,
      sourceStartSec: 0,
      sourceDurationSec: durationSec,
      motion: selectedMotion,
      motionLoop,
      characterMotion: selectedCharacterMotion || undefined,
      transition: "fade",
      transitionDurationSec: 0.5,
    };
    onAddClip(newClip);
  };

  const handleInsertGenerated = () => {
    if (!generatedPreview) return;
    const stamp = Date.now();
    generatedPreview.shots.forEach((shot, i) => {
      const isVideo = shot.mediaType === "video" || shot.url.split("?")[0].endsWith(".mp4");
      const newClip: VisualClip = {
        id: `clip-ai-${stamp}-${i}`,
        trackId: "visual-1",
        assetId: `asset-ai-${stamp}-${i}`,
        url: shot.url,
        name: `AI: ${(shot.caption ?? generatedPreview.prompt).slice(0, 24)}…`,
        kind: isVideo ? "video" : "image",
        startSec: 0,
        endSec: isVideo ? Math.min(shot.durationSec, shot.sourceDurationSec ?? shot.durationSec) : shot.durationSec,
        sourceStartSec: 0,
        sourceDurationSec: isVideo ? (shot.sourceDurationSec ?? shot.durationSec) : shot.durationSec,
        motion: isVideo ? undefined : shot.motion,
        motionLoop: isVideo ? undefined : motionLoop,
        characterMotion: isVideo ? undefined : selectedCharacterMotion || undefined,
        transition: "dissolve",
        transitionDurationSec:
          generatedPreview.continued && i === 0 ? CONTINUE_TRANSITION_SEC : Math.min(0.5, shot.durationSec / 2),
        mature: generatedPreview.mature,
      };
      onAddClip(newClip);
    });
    setGeneratedPreview((prev) => (prev ? { ...prev, added: true } : prev));
  };

  return (
    <div className="space-y-4" data-testid="video-generator-panel">
      <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-1" data-testid="clip-kind-toggle">
        {(["video", "gif"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => switchClipKind(kind)}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              clipKind === kind
                ? "bg-[var(--surface-raised)] text-[var(--accent-primary)] shadow-sm"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {kind === "video" ? `Video (${getVideoLimits("video").minSec}-${getVideoLimits("video").maxSec}s)` : `GIF (${getVideoLimits("gif").minSec}-${getVideoLimits("gif").maxSec}s)`}
          </button>
        ))}
      </div>

      <p className="text-xs text-[var(--text-muted)]">
        Planning a multi-beat pack?{" "}
        <Link href="/sequences" className="font-medium text-[var(--accent-primary)] hover:underline">
          Open shot sequence builder
        </Link>
      </p>

      {/* Tab toggle between Text-to-Video and Image-to-Video */}
      <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-1">
        <button
          type="button"
          onClick={() => setMode("text")}
          className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
            mode === "text"
              ? "bg-[var(--surface-raised)] text-[var(--accent-primary)] shadow-sm"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          }`}
        >
          ✨ Text-to-Video
        </button>
        <button
          type="button"
          onClick={() => setMode("image")}
          className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
            mode === "image"
              ? "bg-[var(--surface-raised)] text-[var(--accent-primary)] shadow-sm"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          }`}
        >
          🎬 Image-to-Video (Motion)
        </button>
      </div>

      {mode === "text" ? (
        <div className="space-y-3">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label
                htmlFor="ai-video-prompt-textarea"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                AI Video Prompt
              </label>
              <span
                id="ai-video-prompt-counter"
                data-testid="prompt-char-counter"
                aria-live="polite"
                className={`text-[11px] tabular-nums ${
                  prompt.length >= 500
                    ? "font-semibold text-[var(--danger)]"
                    : prompt.length >= 420
                      ? "font-medium text-[var(--accent-amber)]"
                      : "text-[var(--text-muted)]"
                }`}
              >
                {prompt.length}/500
                {prompt.length >= 500 ? (
                  <span data-testid="prompt-char-warning"> · Limit reached</span>
                ) : prompt.length >= 420 ? (
                  <span data-testid="prompt-char-warning"> · Near limit</span>
                ) : null}
              </span>
            </div>
            <textarea
              id="ai-video-prompt-textarea"
              rows={3}
              maxLength={500}
              value={prompt}
              onChange={(e) => {
                const next = e.target.value;
                setPrompt(next);
                if (!next.trim()) setAcceptedAssist(false);
              }}
              aria-describedby="ai-video-prompt-counter ai-video-prompt-tip"
              placeholder="Subject + action, setting, camera move, lighting — e.g. smashed burger searing, neon alley rain, slow push-in, warm rim light…"
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] p-2.5 text-sm outline-none focus:border-[var(--accent-primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              data-testid="ai-video-prompt-input"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <PromptImproveControl
                disabled={generating || prompt.trim().length < 3}
                improving={improving}
                onImprove={(preset) => void handleImprovePrompt(preset)}
              />
            </div>

            {undoState ? (
              <div
                className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-2.5 py-1.5 text-xs"
                data-testid="prompt-assist-undo-bar"
              >
                <span className="text-[var(--text-secondary)]">Improved prompt applied.</span>
                <button
                  type="button"
                  onClick={handleUndoAssist}
                  data-testid="prompt-assist-undo"
                  className="min-h-11 min-w-11 rounded-lg px-2.5 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  Undo
                </button>
              </div>
            ) : null}

            {assistResult ? (
              <div className="mt-2">
                <PromptAssistCard
                  result={assistResult}
                  onAccept={handleAcceptAssist}
                  onDismiss={() => setAssistResult(null)}
                />
              </div>
            ) : null}

            <p id="ai-video-prompt-tip" className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              Tip: name what moves and how the camera travels. Short ideas are auto-expanded before render.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5" data-testid="ai-video-prompt-examples">
              {VIDEO_PROMPT_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => {
                    setPrompt(ex.prompt);
                    setAcceptedAssist(false);
                    setUndoState(null);
                    setAssistResult(null);
                    setError("");
                  }}
                  className="min-h-9 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-muted)]">
              Cinematic Style
            </label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {VIDEO_STYLES.map((style) => (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => setSelectedStyle(style.id)}
                  className={`rounded-full border px-2.5 py-1 text-xs transition ${
                    selectedStyle === style.id
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)] font-medium text-[var(--accent-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  {style.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-muted)]">
                Camera Motion
              </label>
              <select
                value={selectedMotion}
                onChange={(e) => setSelectedMotion(e.target.value as CameraMotion)}
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] px-2.5 py-1.5 text-xs"
                data-testid="ai-video-camera-motion"
              >
                {CAMERA_MOTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-muted)]">
                Duration ({durationSec}s)
              </label>
              <input
                type="range"
                min={limits.minSec}
                max={limits.maxSec}
                step={limits.stepSec}
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="mt-1 w-full"
                data-testid="video-duration-slider"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-muted)]">
                Subject Motion
              </label>
              <select
                value={selectedCharacterMotion}
                onChange={(e) =>
                  setSelectedCharacterMotion((e.target.value || "") as CharacterMotion | "")
                }
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] px-2.5 py-1.5 text-xs"
                data-testid="ai-video-character-motion"
              >
                <option value="">None (prompt only)</option>
                {CHARACTER_MOTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-end gap-2 pb-1.5 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={motionLoop}
                onChange={(e) => setMotionLoop(e.target.checked)}
                data-testid="ai-video-motion-loop"
              />
              Loop still-plate camera
            </label>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--text-muted)]">Aspect ratio</span>
            <div className="flex gap-1">
              {(["16:9", "9:16", "1:1"] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setAspectRatio(ratio)}
                  className={`rounded border px-2 py-0.5 text-xs ${
                    aspectRatio === ratio
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)] font-medium text-[var(--accent-primary)]"
                      : "border-[var(--border-subtle)] text-[var(--text-muted)]"
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={autoImprove}
                onChange={(e) => setAutoImprove(e.target.checked)}
                data-testid="auto-improve-toggle"
                className="h-4 w-4 rounded border-[var(--border-subtle)] focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              />
              <span>Auto-improve on generate</span>
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={mature}
                disabled={Boolean(continueFrom)}
                onChange={(e) => setMature(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--border-subtle)] focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              />
              <span>18+ Mature Video</span>
            </label>
          </div>

          {continueFrom ? (
            <p className="text-xs text-[var(--text-secondary)]" data-testid="continue-banner">
              Continuing from the last frame of the previous clip ({continueFrom.mode === "extend" ? "Extend" : "Next shot"}).{" "}
              <button type="button" className="underline" onClick={() => setContinueFrom(null)}>
                Cancel
              </button>
            </p>
          ) : null}

          <button
            type="button"
            disabled={generating || !prompt.trim()}
            onClick={() => void handleGenerateTextToVideo()}
            data-testid="ai-video-generate-button"
            className={`${btnPrimary} w-full py-2.5 text-sm font-semibold`}
          >
            {generating
              ? progress
                ? `Rendering shot ${Math.min(progress.done + 1, progress.total)} of ${progress.total}...`
                : "Starting..."
              : "✨ Generate AI Video Clip"}
          </button>

          {generatedPreview ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-3">
              <p className="text-xs font-semibold text-[var(--accent-primary)]">
                AI Clip Ready ({generatedPreview.durationSec}s · {generatedPreview.shots.length} {generatedPreview.shots.length === 1 ? "shot" : "shots"})
              </p>
              <div className="mt-2 overflow-hidden rounded-lg bg-black">
                {generatedPreview.shots[0]?.mediaType === "video" ||
                generatedPreview.shots[0]?.url.endsWith(".mp4") ? (
                  <SafeVideo
                    src={generatedPreview.shots[0]?.url}
                    controls
                    playsInline
                    className="max-h-36 w-full object-contain"
                  />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={generatedPreview.shots[0]?.url}
                    alt={generatedPreview.prompt}
                    className="max-h-36 w-full object-contain"
                    onError={() => {
                      setGeneratedPreview(null);
                      setError("The preview couldn't load — try generating again.");
                    }}
                  />
                )}
              </div>
              {generatedPreview.shots.length > 1 ? (
                <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
                  {generatedPreview.shots.map((shot, idx) => (
                    <div
                      key={idx}
                      className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--surface-frame)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
                    >
                      Shot {idx + 1}: {shot.durationSec}s {shot.mediaType === "video" ? "📹" : "🖼️"}
                    </div>
                  ))}
                </div>
              ) : null}
              {generatedPreview.shots.some((shot) => shot.creditName) ? (
                <p className="mt-2 text-[11px] text-[var(--text-muted)]" data-testid="stock-credit">
                  Stock footage from{" "}
                  {[...new Map(generatedPreview.shots.filter((s) => s.creditName).map((s) => [s.creditName, s])).values()].map(
                    (s, i) => (
                      <span key={s.creditName}>
                        {i > 0 ? ", " : ""}
                        <a
                          href={s.creditUrl ?? `https://${s.creditName}.com`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline"
                        >
                          {s.creditName === "pixabay" ? "Pixabay" : s.creditName}
                        </a>
                      </span>
                    ),
                  )}
                </p>
              ) : null}
              {generatedPreview.continuationLabel ? (
                <p
                  className="mt-2 rounded border border-[var(--border-subtle)] bg-[var(--surface-base)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
                  data-testid="continuation-label"
                >
                  Note: {generatedPreview.continuationLabel}
                </p>
              ) : null}
              {generatedPreview.canContinue ? (
                <div className="mt-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-testid="continue-extend"
                      aria-label="Extend previous clip"
                      onClick={() => startContinue(generatedPreview.jobId, "extend")}
                      className={`${btnSecondary} min-h-[44px] py-2 text-xs font-medium`}
                    >
                      Extend
                    </button>
                    <button
                      type="button"
                      data-testid="continue-next-shot"
                      aria-label="Generate next shot from previous clip"
                      onClick={() => startContinue(generatedPreview.jobId, "next-shot")}
                      className={`${btnSecondary} min-h-[44px] py-2 text-xs font-medium`}
                    >
                      Next shot
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    Add this clip to the timeline first; a new generation replaces this preview.
                  </p>
                </div>
              ) : null}
              {generatedPreview.promptUsed ? (
                <div
                  className="mt-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] p-2.5"
                  data-testid="prompt-used-section"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Prompt used
                    </span>
                    {generatedPreview.promptSource ? (
                      <span
                        data-testid="prompt-used-source"
                        className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--text-muted)]"
                      >
                        {generatedPreview.promptSource}
                      </span>
                    ) : null}
                  </div>
                  <p
                    className="mt-1 break-words text-xs text-[var(--text-primary)]"
                    data-testid="prompt-used-text"
                  >
                    {generatedPreview.promptUsed}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyPromptUsed()}
                      data-testid="prompt-used-copy"
                      className={`${btnSecondary} min-h-11 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]`}
                    >
                      {copiedPromptUsed ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={handleUsePromptUsed}
                      data-testid="prompt-used-apply"
                      className={`${btnSecondary} min-h-11 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]`}
                    >
                      Use this prompt
                    </button>
                  </div>
                </div>
              ) : null}
              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleInsertGenerated}
                  className={`${btnSecondary} w-full py-1.5 text-xs font-medium`}
                >
                  {generatedPreview.added ? "✓ Added to Timeline (+ Add Again)" : "+ Add Clip to Timeline"}
                </button>
                <button
                  type="button"
                  disabled={savingToGallery}
                  data-testid="ai-video-save-gallery"
                  onClick={() => void handleSaveGeneratedToGallery()}
                  className={`${btnPrimary} w-full py-1.5 text-xs font-semibold disabled:opacity-50`}
                >
                  {savingToGallery
                    ? "Saving…"
                    : savedGalleryPost
                      ? "✓ Saved to Gallery"
                      : "💾 Save to Gallery"}
                </button>
              </div>
              {savedGalleryPost ? (
                <div
                  className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] px-2.5 py-2 text-xs"
                  data-testid="ai-video-saved-banner"
                >
                  <span className="text-[var(--text-secondary)]">
                    {savedGalleryPost.mature
                      ? "Saved as 18+ Unlisted (reachable via Uncensored share in menu)."
                      : `Saved to gallery (${savedGalleryPost.visibility.toLowerCase()}).`}
                  </span>
                  <Link
                    href={savedGalleryPost.pageUrl}
                    data-testid="ai-video-saved-link"
                    className="font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    View Post →
                  </Link>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        /* Image-to-Video Animation Mode */
        <div className="space-y-3">
          <p className="text-xs text-[var(--text-muted)]">
            Transform any static image into dynamic cinematic video with smooth AI camera motions (Ken Burns push, pull, orbital drift, or beat pulse).
          </p>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-muted)]">
              Choose Camera Motion
            </label>
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              {CAMERA_MOTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMotion(m.id)}
                  className={`rounded-lg border p-2 text-left transition ${
                    selectedMotion === m.id
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)] text-[var(--accent-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <p className="text-xs font-semibold">{m.label}</p>
                  <p className="text-[10px] text-[var(--text-muted)]">{m.description}</p>
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={motionLoop}
              onChange={(e) => setMotionLoop(e.target.checked)}
            />
            Loop camera move on the plate
          </label>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-muted)]">
              Clip Duration
            </label>
            <input
              type="range"
              min={limits.minSec}
              max={limits.maxSec}
              step={limits.stepSec}
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              className="mt-1 w-full"
            />
            <div className="flex justify-between text-[10px] text-[var(--text-muted)]">
              <span>{limits.minSec}s</span>
              <span>{durationSec}s</span>
              <span>{limits.maxSec}s</span>
            </div>
          </div>

          {availableAssets.length > 0 ? (
            <div>
              <label className="block text-xs font-semibold text-[var(--text-muted)]">
                Select Asset to Animate
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                {availableAssets
                  .filter((a) => a.kind === "image" || a.kind === "gif")
                  .map((asset) => (
                    <div
                      key={asset.id}
                      onClick={() => setSelectedAssetId(asset.id)}
                      className={`cursor-pointer overflow-hidden rounded-lg border p-1 text-center transition ${
                        selectedAssetId === asset.id
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]"
                          : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <SafeImg src={asset.url} alt={asset.name} className="h-16 w-full rounded object-cover" fallbackClassName="h-16 rounded" />
                      <p className="mt-1 truncate text-[10px] text-[var(--text-muted)]">{asset.name}</p>
                    </div>
                  ))}
              </div>

              {selectedAssetId ? (
                <button
                  type="button"
                  onClick={() => {
                    const hit = availableAssets.find((a) => a.id === selectedAssetId);
                    if (hit) handleAnimateImageToVideo(hit.url, hit.name);
                  }}
                  className={`${btnPrimary} mt-3 w-full py-2 text-xs font-semibold`}
                >
                  🎬 Animate Asset into Timeline Clip ({selectedMotion})
                </button>
              ) : null}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-[var(--border-subtle)] p-3 text-center text-xs text-[var(--text-muted)]">
              Import images in the Media tab or generate an image in Studio first to animate them.
            </p>
          )}
        </div>
      )}

      {error ? (
        <p role="alert" data-testid="video-generator-error" className="text-xs text-[var(--danger)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
