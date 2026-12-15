"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ImageSettingsPanel, type ImageSettingsValues } from "@/components/images/ImageSettingsPanel";
import { AgeGateCard } from "@/components/mature/AgeGateCard";
import { PostMediaImage } from "@/components/media/PostMediaImage";
import { CheeseSpiceGauge } from "@/components/posts/CheeseSpiceGauge";
import { PostRemixButton } from "@/components/posts/PostRemixButton";
import { PostOwnerMenu } from "@/components/posts/PostOwnerMenu";
import { CollectionQuickAdd } from "@/components/collections/CollectionQuickAdd";
import { ReportButton } from "@/components/report/ReportButton";
import { ShareLinks } from "@/components/share/ShareLinks";
import { FieldPressInvite } from "@/components/fieldpress/FieldPressInvite";
import { buildShareCodes } from "@/lib/embed-codes";
import { mediaUrl, postUrl } from "@/lib/urls";
import type { Visibility } from "@/lib/visibility";
import { commentErrorMessage } from "@/lib/comment-safety";
import { SafeVideo } from "@/components/media/SafeMedia";

type Media = {
  shortId: string;
  storageKey: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  aiEdited?: boolean;
  altText?: string | null;
  mature?: boolean;
  canRefine?: boolean;
};

type Comment = {
  id: string;
  userId?: string | null;
  body: string;
  score: number;
  parentId: string | null;
  createdAt: string;
  user: { id?: string; username: string } | null;
};

type Post = {
  shortId: string;
  title: string;
  description: string | null;
  score: number;
  upvoteCount: number;
  downvoteCount: number;
  viewCount: number;
  spiceScore: number;
  visibility: string;
  aiGenerated?: boolean;
  aiPrompt?: string | null;
  userId: string | null;
  user: { username: string } | null;
  media: Media[];
  tags: { tag: { slug: string; name: string } }[];
  remixedFrom?: { shortId: string; title: string } | null;
  canManage?: boolean;
  canDelete?: boolean;
  viewerAgeVerified?: boolean;
};

export function PostDetail({ shortId }: { shortId: string }) {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [commentError, setCommentError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [ownerSettings, setOwnerSettings] = useState<ImageSettingsValues | null>(null);
  const [revealedMediaIds, setRevealedMediaIds] = useState<Set<string>>(new Set());
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (sessionStatus === "loading") return;
    let cancelled = false;
    void fetch(`/api/posts/${shortId}`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) {
          if (!cancelled) setNotFound(true);
          return null;
        }
        return r.json();
      })
      .then((p) => {
        if (cancelled || !p) return;
        setPost(p);
        setOwnerSettings({
          title: p.title,
          description: p.description ?? "",
          tags: p.tags.map((t: { tag: { name: string } }) => t.tag.name).join(", "),
          altText: p.media[0]?.altText ?? "",
          mature: p.media[0]?.mature ?? false,
          visibility: p.visibility as Visibility,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [shortId, sessionStatus, reloadTick]);

  useEffect(() => {
    if (sessionStatus === "loading") return;
    void fetch(`/api/posts/${shortId}/comments`)
      .then((r) => r.json())
      .then(setComments);
  }, [shortId, sessionStatus]);

  const vote = async (value: number) => {
    const res = await fetch(`/api/posts/${shortId}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value }),
    });
    const data = await res.json();
    setPost((p) => (p ? { ...p, ...data } : p));
  };

  const favorite = async () => {
    const res = await fetch(`/api/posts/${shortId}/favorite`, { method: "POST" });
    if (res.status === 401) {
      setMsg("Sign in to favorite");
      return;
    }
    setMsg("Favorite updated");
  };

  const submitComment = async () => {
    setCommentError("");
    const res = await fetch(`/api/posts/${shortId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(replyTo ? { body: commentBody, parentId: replyTo } : { body: commentBody }),
    }).catch(() => null);
    if (!res) {
      setCommentError("Could not post comment. Check your connection and try again.");
      return;
    }
    const c = await res.json().catch(() => ({}));
    if (res.ok) {
      setComments((list) => [...list, c]);
      setCommentBody("");
      setReplyTo(null);
    } else {
      setCommentError(commentErrorMessage(c.code));
    }
  };

  const voteComment = async (id: string, value: number) => {
    const res = await fetch(`/api/comments/${id}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value }),
    });
    const data = await res.json();
    setComments((list) => list.map((c) => (c.id === id ? { ...c, score: data.score } : c)));
  };

  const deleteComment = async (id: string) => {
    const res = await fetch(`/api/comments/${id}`, { method: "DELETE" });
    if (res.ok) {
      setComments((list) => list.filter((c) => c.id !== id && c.parentId !== id));
      setMsg("Comment deleted");
    } else {
      const data = await res.json().catch(() => ({}));
      setMsg(data.error || "Could not delete comment");
    }
  };

  const saveOwnerSettings = async () => {
    if (!ownerSettings || !post) return;
    const tags = ownerSettings.tags?.split(/[,\s#]+/).filter(Boolean) ?? [];
    const res = await fetch(`/api/posts/${shortId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: ownerSettings.title,
        description: ownerSettings.description,
        visibility: ownerSettings.visibility,
        tags,
        media: post.media[0]
          ? [{ shortId: post.media[0].shortId, altText: ownerSettings.altText, mature: ownerSettings.mature }]
          : [],
      }),
    });
    const updated = await res.json();
    if (res.ok) setPost(updated);
    setMsg("Settings saved");
  };

  const publicShare = useMemo(() => {
    if (!post || post.visibility === "PRIVATE" || !post.media[0]) return null;
    const m = post.media[0];
    return buildShareCodes(m.shortId, m.storageKey, m.mimeType, post.title, postUrl(shortId));
  }, [post, shortId]);

  if (notFound) {
    return (
      <p className="p-8 text-center text-[var(--text-muted)]" data-testid="post-not-found">
        This post is private or does not exist.
      </p>
    );
  }
  if (!post) {
    return (
      <div className="space-y-6 animate-pulse" data-testid="post-loading" aria-busy="true" aria-live="polite">
        <div className="h-8 w-2/3 rounded-lg bg-[var(--surface-hover)]" />
        <div className="h-4 w-1/3 rounded bg-[var(--surface-hover)]" />
        <div className="aspect-[4/3] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)]" />
        <p className="text-sm text-[var(--text-muted)]">Loading post…</p>
      </div>
    );
  }

  const threaded = comments.filter((c) => !c.parentId);
  const children = (parentId: string) => comments.filter((c) => c.parentId === parentId);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{post.title}</h1>
          {post.aiGenerated ? (
            <span className="mt-1 inline-block rounded bg-[var(--surface-hover)] px-2 py-0.5 text-xs font-medium text-[var(--accent-primary)]">
              Created here
            </span>
          ) : null}
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {post.user ? (
              <Link href={`/u/${post.user.username}`}>@{post.user.username}</Link>
            ) : (
              "anonymous"
            )}{" "}
            · {post.visibility.toLowerCase()}
          </p>
          {post.remixedFrom ? (
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Remixed from{" "}
              <Link href={`/p/${post.remixedFrom.shortId}`} className="text-[var(--accent-primary)]">
                {post.remixedFrom.title}
              </Link>
            </p>
          ) : null}
          <CheeseSpiceGauge viewCount={post.viewCount} spiceScore={post.spiceScore ?? 0} />
        </div>
        <div className="flex w-full max-w-full flex-wrap items-start gap-2 sm:w-auto sm:justify-end">
          {post.canManage ? (
            <PostOwnerMenu
              postShortId={shortId}
              canDelete={Boolean(post.canDelete)}
              onDeleted={() => router.push("/")}
            />
          ) : null}
          <PostRemixButton shortId={shortId} isPublic={post.visibility === "PUBLIC"} />
          <ReportButton target={{ type: "POST", id: shortId, label: "post" }} />
          <button
            type="button"
            onClick={() => vote(1)}
            className="tap-target rounded-lg border px-3 py-1 text-sm"
            aria-label={`Upvote, ${post.upvoteCount} up`}
          >
            ▲ {post.upvoteCount}
          </button>
          <button
            type="button"
            onClick={() => vote(-1)}
            className="tap-target rounded-lg border px-3 py-1 text-sm"
            aria-label={`Downvote, ${post.downvoteCount} down`}
          >
            ▼ {post.downvoteCount}
          </button>
          <button type="button" onClick={favorite} className="tap-target rounded-lg border px-3 py-1 text-sm" aria-label="Favorite">
            ★ Favorite
          </button>
          <button
            type="button"
            onClick={async () => {
              if (typeof navigator !== "undefined" && navigator.share) {
                try {
                  await navigator.share({
                    title: post.title,
                    url: window.location.href,
                  });
                  return;
                } catch {
                  /* dismissed */
                }
              }
              await navigator.clipboard.writeText(window.location.href);
              setMsg("Post link copied to clipboard!");
              document.getElementById("share-links-section")?.scrollIntoView({ behavior: "smooth" });
            }}
            className="tap-target flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 py-1 text-sm font-semibold text-[var(--accent-primary)] hover:border-[var(--accent-primary)]"
            aria-label="Share post"
          >
            <span>🔗</span>
            <span>Share</span>
          </button>
        </div>
      </div>

      {post.description ? <p className="text-[var(--text-secondary)]">{post.description}</p> : null}

      <div className="space-y-4">
        {post.media.length === 0 ? (
          <div
            className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-sunken)] px-6 py-10 text-center"
            data-testid="post-empty-media"
          >
            <p className="text-sm font-medium text-[var(--text-primary)]">No media on this post yet</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              If you just uploaded, refresh in a moment — or head back to upload another stack.
            </p>
            <Link
              href="/upload"
              className="mt-4 inline-flex rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]"
            >
              Stack upload
            </Link>
          </div>
        ) : null}
        {post.media.map((m) => {
          if (m.mature && !post.viewerAgeVerified) {
            return (
              <AgeGateCard
                key={m.shortId}
                signedIn={Boolean(session?.user)}
                callbackUrl={`/p/${shortId}`}
                onVerified={() => setReloadTick((n) => n + 1)}
                title="18+ Age-Gated Content"
                description="Sign in and verify your age (18+) to view this uncensored post."
              />
            );
          }
          const src = mediaUrl(m.storageKey, m.mimeType);
          const ext = m.mimeType.split("/")[1] || (m.mimeType.startsWith("video/") ? "webm" : "png");
          const downloadName = `imbrgr-${post.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "media"}-${m.shortId}.${ext}`;
          return (
            <div key={m.shortId} className="relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)]">
              {m.aiEdited ? (
                <span className="absolute left-2 top-2 z-10 rounded bg-black/60 px-2 py-0.5 text-xs text-white">Edited here</span>
              ) : null}
              {m.mimeType.startsWith("video/") ? (
                m.mature && !revealedMediaIds.has(m.shortId) ? (
                  <div className="relative aspect-video w-full overflow-hidden bg-black flex flex-col items-center justify-center p-4 text-center">
                    <SafeVideo src={src} className="absolute inset-0 h-full w-full object-cover blur-2xl opacity-40" />
                    <div className="relative z-10 flex flex-col items-center">
                      <span className="text-3xl">🔞</span>
                      <span className="mt-2 text-sm font-bold uppercase tracking-wider text-white">18+ Mature Video</span>
                      <p className="mt-1 text-xs text-zinc-300">This video has been marked as containing mature content.</p>
                      <button
                        type="button"
                        onClick={() => setRevealedMediaIds((prev) => new Set(prev).add(m.shortId))}
                        className="mt-3 rounded-full border border-white/40 bg-white/20 px-4 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur-md transition hover:bg-white/30"
                      >
                        Click to View Video
                      </button>
                    </div>
                  </div>
                ) : (
                  <SafeVideo src={src} controls className="w-full" fallbackClassName="aspect-video" />
                )
              ) : (
                <PostMediaImage media={m} variant="full" className="w-full" alt={m.altText ?? ""} />
              )}
              {/* Media Action Toolbar: Download, Share & Refine for All Viewers */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={src}
                    download={downloadName}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-base)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                  >
                    <span>💾</span>
                    <span>Download original</span>
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      const fullUrl = `${window.location.origin}${src}`;
                      await navigator.clipboard.writeText(fullUrl);
                      setMsg("Direct media link copied!");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <span>🔗</span>
                    <span>Copy link</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!m.mimeType.startsWith("video/") ? (
                    <Link
                      href={`/studio?tab=video&media=${m.shortId}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary)] hover:border-[var(--accent-primary)]"
                      title="Animate in AI Video Studio"
                    >
                      <span>🎬</span>
                      <span>Animate in Video Studio</span>
                    </Link>
                  ) : null}
                  {m.canRefine ? (
                    <Link
                      href={`/studio?tab=refine&media=${m.shortId}`}
                      className="inline-flex rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--on-accent)] shadow-[var(--shadow-ember)]"
                    >
                      Refine in studio
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        {post.tags.map((t) => (
          <Link
            key={t.tag.slug}
            href={`/tags/${t.tag.slug}`}
            className="rounded-full bg-[var(--surface-hover)] px-3 py-1 text-xs font-medium"
          >
            #{t.tag.name}
          </Link>
        ))}
      </div>

      {session?.user?.id === post.userId ? (
        <CollectionQuickAdd postShortId={shortId} />
      ) : null}

      {publicShare ? (
        <div id="share-links-section">
          <ShareLinks title="Share & embed" share={publicShare} />
          {session?.user?.id === post.userId ? (
            <FieldPressInvite
              imageDirectUrl={publicShare.directUrl}
              visibility={post.visibility}
              title={post.title}
            />
          ) : null}
        </div>
      ) : null}

      {session?.user?.id === post.userId && ownerSettings ? (
        <section className="rounded-xl border border-[var(--border-subtle)] p-4">
          <h2 className="font-semibold">Image settings</h2>
          <div className="mt-3">
            <ImageSettingsPanel signedIn values={ownerSettings} onChange={setOwnerSettings} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={saveOwnerSettings} className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">
              Save settings
            </button>
            {post.media[0] ? (
              <a
                href={mediaUrl(post.media[0].storageKey, post.media[0].mimeType)}
                download
                className="rounded-lg border px-4 py-2 text-sm"
              >
                Download original
              </a>
            ) : null}
          </div>
        </section>
      ) : null}

      <section>
        <h2 className="text-lg font-semibold">Comments</h2>
        <div className="mt-3 space-y-2">
          <textarea
            value={commentBody}
            onChange={(e) => {
              setCommentBody(e.target.value);
              if (commentError) setCommentError("");
            }}
            placeholder={replyTo ? "Reply…" : "Add a comment"}
            rows={2}
            className="w-full rounded-lg border px-3 py-2"
          />
          <button type="button" onClick={submitComment} className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">
            Post comment
          </button>
          {commentError ? (
            <p role="alert" data-testid="comment-error" className="text-sm text-red-600">
              {commentError}
            </p>
          ) : null}
        </div>
        <ul className="mt-6 space-y-4">
          {threaded.map((c) => (
            <li key={c.id} className="border-b border-[var(--border-subtle)] pb-4">
              <CommentItem
                comment={c}
                currentUserId={session?.user?.id}
                postUserId={post?.userId}
                onVote={voteComment}
                onReply={() => setReplyTo(c.id)}
                onDelete={deleteComment}
              />
              <ul className="ml-6 mt-3 space-y-3 border-l border-[var(--border-subtle)] pl-4">
                {children(c.id).map((r) => (
                  <li key={r.id}>
                    <CommentItem
                      comment={r}
                      currentUserId={session?.user?.id}
                      postUserId={post?.userId}
                      onVote={voteComment}
                      onReply={() => setReplyTo(r.id)}
                      onDelete={deleteComment}
                    />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
      {msg ? <p className="text-sm text-[var(--text-muted)]">{msg}</p> : null}

    </div>
  );
}

function CommentItem({
  comment,
  currentUserId,
  postUserId,
  onVote,
  onReply,
  onDelete,
}: {
  comment: Comment;
  currentUserId?: string | null;
  postUserId?: string | null;
  onVote: (id: string, v: number) => void;
  onReply: () => void;
  onDelete: (id: string) => void;
}) {
  const canDelete = Boolean(
    currentUserId &&
      (comment.userId === currentUserId ||
        comment.user?.id === currentUserId ||
        postUserId === currentUserId),
  );

  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">
          {comment.user ? `@${comment.user.username}` : "anonymous"} · score {comment.score}
        </p>
        <ReportButton target={{ type: "COMMENT", id: comment.id, label: "comment" }} />
      </div>
      <p className="mt-1 text-[var(--text-secondary)]">{comment.body}</p>
      <div className="mt-2 flex items-center gap-2.5 text-xs">
        <button type="button" onClick={() => onVote(comment.id, 1)}>▲</button>
        <button type="button" onClick={() => onVote(comment.id, -1)}>▼</button>
        <button type="button" onClick={onReply} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">Reply</button>
        {canDelete ? (
          <button
            type="button"
            onClick={() => onDelete(comment.id)}
            className="text-[var(--danger)] hover:underline"
          >
            Delete
          </button>
        ) : null}
      </div>
    </div>
  );
}
