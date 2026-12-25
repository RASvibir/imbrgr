"use client";

import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ImageEditor } from "@/components/editor/ImageEditor";
import { CollectionSettings } from "@/components/collections/CollectionSettings";
import { AgeGateCard } from "@/components/mature/AgeGateCard";
import { StorageMeter } from "@/components/storage/StorageMeter";
import { SupportCard } from "@/components/support/SupportCard";
import { profileImageUrlBusted } from "@/lib/urls";

type LinkItem = { label: string; url: string };

type Profile = {
  email: string;
  username: string;
  displayName: string | null;
  bio: string | null;
  avatarKey: string | null;
  bannerKey: string | null;
  links: LinkItem[] | null;
  favoritesPublic: boolean;
  defaultPostVisibility: string;
  ageVerified?: boolean;
};

export default function SettingsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [crop, setCrop] = useState<{ kind: "avatar" | "banner"; src: string } | null>(null);
  const [imageCacheBust, setImageCacheBust] = useState<{ avatar?: number; banner?: number }>({});

  useEffect(() => {
    if (status === "unauthenticated") router.push("/auth/signin?callbackUrl=/settings");
  }, [status, router]);

  useEffect(() => {
    if (!session?.user) return;
    void fetch("/api/me")
      .then((r) => r.json())
      .then((data) => {
        setProfile({
          ...data,
          links: (data.links as LinkItem[] | null) ?? [],
        });
      });
  }, [session?.user]);

  const saveProfile = async () => {
    if (!profile) return;
    setErr("");
    setMsg("");
    const res = await fetch("/api/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: profile.username,
        displayName: profile.displayName,
        bio: profile.bio,
        links: profile.links?.filter((l) => l.label && l.url) ?? [],
        favoritesPublic: profile.favoritesPublic,
        defaultPostVisibility: profile.defaultPostVisibility,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error ?? "Save failed");
      return;
    }
    setMsg("Profile saved");
    if (data.username !== session?.user?.username) {
      router.push(`/settings`);
    }
  };

  const uploadProfileImage = async (kind: "avatar" | "banner", blob: Blob) => {
    const form = new FormData();
    form.set("file", blob, `${kind}.jpg`);
    const res = await fetch(`/api/me/${kind}`, { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error ?? "Upload failed");
      return;
    }
    setProfile((p) =>
      p
        ? {
            ...p,
            avatarKey: kind === "avatar" ? data.avatarKey : p.avatarKey,
            bannerKey: kind === "banner" ? data.bannerKey : p.bannerKey,
          }
        : p,
    );
    setImageCacheBust((b) => ({ ...b, [kind]: Date.now() }));
    setCrop(null);
    setMsg(kind === "avatar" ? "Profile photo updated" : "Banner updated");
  };

  const deleteAccount = async () => {
    if (!confirm("Delete your account and all posts? This cannot be undone.")) return;
    const res = await fetch("/api/me/delete", { method: "POST" });
    if (res.ok) {
      await signOut({ callbackUrl: "/" });
    } else {
      const data = await res.json();
      setErr(data.error ?? "Delete failed");
    }
  };

  if (!profile) {
    return <p className="p-8 text-center text-[var(--text-muted)]">Loading settings…</p>;
  }

  const avatarSrc = profileImageUrlBusted(profile.avatarKey, imageCacheBust.avatar);
  const bannerSrc = profileImageUrlBusted(profile.bannerKey, imageCacheBust.banner);

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold">Settings</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        <Link href={`/u/${profile.username}`} className="text-[var(--accent-primary)]">View public profile</Link>
      </p>

      {msg || err ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="settings-feedback"
          className={`sticky top-16 z-40 mt-4 rounded-xl border px-4 py-3 text-sm font-medium shadow-sm ${
            err
              ? "border-[var(--danger)]/40 bg-[var(--danger)]/10 text-[var(--danger)]"
              : "border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
          }`}
        >
          {err || msg}
        </div>
      ) : null}

      <section
        className="mt-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4"
        data-testid="settings-user-manual-card"
      >
        <h2 className="font-semibold">User Manual</h2>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Short guide to hosting, Studio, library, kits, brands, sequences, animation presets, guests, and sharing.
        </p>
        <Link
          href="/settings/manual"
          className="tap-target mt-3 inline-flex rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]"
        >
          Open User Manual
        </Link>
      </section>

      <SupportCard defaultEmail={profile.email} />

      <div className="mt-6">
        <StorageMeter />
      </div>

      <section className="mt-8 space-y-4 rounded-xl border border-[var(--border-subtle)] p-4">
        <h2 className="font-semibold">Profile images</h2>
        <div className="relative h-32 overflow-hidden rounded-lg bg-[var(--surface-sunken)]">
          {bannerSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bannerSrc} alt="" className="h-full w-full object-cover" />
          ) : null}
        </div>
        <div className="flex items-end gap-4">
          <div className="h-20 w-20 overflow-hidden rounded-full border-2 border-[var(--border-strong)] bg-[var(--surface-sunken)]">
            {avatarSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarSrc}
                alt=""
                data-testid="settings-avatar-preview"
                className="h-full w-full object-cover"
              />
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="tap-target min-h-11 cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--surface-hover)]">
              Avatar
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setCrop({ kind: "avatar", src: URL.createObjectURL(f) });
                }}
              />
            </label>
            <label className="tap-target min-h-11 cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--surface-hover)]">
              Banner
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setCrop({ kind: "banner", src: URL.createObjectURL(f) });
                }}
              />
            </label>
          </div>
        </div>
      </section>

      <section className="mt-6 space-y-3">
        <label className="block text-sm">
          Username
          <input
            value={profile.username}
            onChange={(e) => setProfile({ ...profile, username: e.target.value })}
            className="tap-target mt-1 min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
          />
        </label>
        <label className="block text-sm">
          Display name
          <input
            value={profile.displayName ?? ""}
            onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
            className="tap-target mt-1 min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
          />
        </label>
        <label className="block text-sm">
          Bio
          <textarea
            value={profile.bio ?? ""}
            onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
            rows={4}
            className="tap-target mt-1 min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={profile.favoritesPublic}
            onChange={(e) => setProfile({ ...profile, favoritesPublic: e.target.checked })}
          />
          Show favorites on public profile
        </label>
        <label className="block text-sm">
          Default visibility for new uploads
          <select
            value={profile.defaultPostVisibility}
            onChange={(e) => setProfile({ ...profile, defaultPostVisibility: e.target.value })}
            className="tap-target mt-1 min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
          >
            <option value="PUBLIC">Public</option>
            <option value="UNLISTED">Unlisted</option>
            <option value="PRIVATE">Private</option>
          </select>
        </label>
        <div>
          <p className="text-sm font-medium">Links (up to 5)</p>
          {(profile.links ?? []).map((link, i) => (
            <div key={i} className="mt-2 flex gap-2">
              <input
                placeholder="Label"
                value={link.label}
                onChange={(e) => {
                  const links = [...(profile.links ?? [])];
                  links[i] = { ...links[i], label: e.target.value };
                  setProfile({ ...profile, links });
                }}
                className="min-h-11 w-1/3 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-base)] px-2 py-1 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <input
                placeholder="https://"
                value={link.url}
                onChange={(e) => {
                  const links = [...(profile.links ?? [])];
                  links[i] = { ...links[i], url: e.target.value };
                  setProfile({ ...profile, links });
                }}
                className="min-h-11 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-base)] px-2 py-1 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
          ))}
          <button
            type="button"
            className="mt-2 text-sm text-[var(--accent-primary)]"
            onClick={() =>
              setProfile({
                ...profile,
                links: [...(profile.links ?? []), { label: "", url: "" }].slice(0, 5),
              })
            }
          >
            + Add link
          </button>
        </div>
      </section>

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={saveProfile}
          className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 font-semibold text-[var(--on-accent)]"
        >
          Save profile
        </button>
      </div>

      <CollectionSettings />

      <section
        className="mt-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4"
        data-testid="settings-age-verification"
      >
        <h2 className="font-semibold">18+ Age Verification &amp; Uncensored Share</h2>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Adult shares stay off public feeds and are only reachable through your private share portal or direct post links by age-verified (18+) users.
        </p>
        {profile.ageVerified ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] p-3">
            <div className="text-sm">
              <span className="font-semibold text-[var(--accent-primary)]">✓ Age verified (18+)</span>
            </div>
            <Link
              href={`/u/${profile.username}/mature`}
              data-testid="settings-open-uncensored-share"
              className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--on-accent)]"
            >
              Open Uncensored Share →
            </Link>
          </div>
        ) : (
          <div className="mt-3">
            <AgeGateCard
              signedIn
              callbackUrl="/settings"
              title="Verify your age (18+)"
              description="Verify your birth date once to unlock your Uncensored Share portal and view 18+ posts."
              onVerified={() => {
                void fetch("/api/me")
                  .then((r) => r.json())
                  .then((data) => {
                    setProfile((prev) =>
                      prev ? { ...prev, ageVerified: data.ageVerified } : prev,
                    );
                    setMsg("Age verified (18+)");
                  });
              }}
            />
          </div>
        )}
      </section>

      <section className="mt-10 rounded-xl border border-[var(--danger)]/40 p-4">
        <h2 className="font-semibold text-[var(--danger)]">Delete account</h2>
        <button type="button" onClick={deleteAccount} className="mt-3 rounded-lg border border-[var(--danger)] px-4 py-2 text-sm text-[var(--danger)]">
          Delete my account
        </button>
      </section>

      {crop ? (
        <ImageEditor
          imageSrc={crop.src}
          aspectPreset={crop.kind === "avatar" ? 1 : 3}
          onCancel={() => setCrop(null)}
          onExport={(blob) => uploadProfileImage(crop.kind, blob)}
        />
      ) : null}
    </div>
  );
}
