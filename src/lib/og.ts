import type { Metadata } from "next";
import { canViewMedia, canViewPost } from "@/lib/media-access";
import type { Actor } from "@/lib/request-identity";
import { siteUrl } from "@/lib/urls";

/** Actor with no session — matches Facebook/Google crawlers. */
export const CRAWLER_ACTOR: Actor = {
  userId: null,
  voterKey: "",
  ipHash: "",
};

const SITE_OG_IMAGE = "/og-image.png";

/** Link-only pages still get share previews, but stay out of search results. */
const NO_INDEX = { index: false, follow: false };

export function ogMediaRoutePath(mediaShortId: string): string {
  return `/api/og/m/${mediaShortId}`;
}

export function absoluteOgMediaUrl(mediaShortId: string): string {
  return siteUrl(ogMediaRoutePath(mediaShortId));
}

export function absolutePageUrl(path: string): string {
  return siteUrl(path);
}

type MediaRow = {
  shortId: string;
  mimeType: string;
  altText: string | null;
  width: number | null;
  height: number | null;
  visibility: string;
  userId: string | null;
  voterKey: string | null;
  mature?: boolean;
  post?: { userId: string | null; visibility: string } | null;
};

type PostRow = {
  shortId: string;
  title: string;
  description: string | null;
  visibility: string;
  userId: string | null;
  hiddenByAdmin?: boolean;
};

export function mediaEligibleForOg(media: MediaRow): boolean {
  if (media.mature) return false;
  if (!media.mimeType.startsWith("image/")) return false;
  return canViewMedia(media, CRAWLER_ACTOR);
}

export function defaultShareMetadata(): Metadata {
  return {
    openGraph: {
      images: [{ url: SITE_OG_IMAGE, width: 1200, height: 630, alt: "imbrgr — images, served hot" }],
    },
    twitter: {
      card: "summary_large_image",
      images: [SITE_OG_IMAGE],
    },
  };
}

export function buildImagePageMetadata(
  media: MediaRow,
  pagePath: string,
): Metadata {
  if (!mediaEligibleForOg(media)) {
    return {
      title: "imbrgr",
      robots: { index: false, follow: false },
      ...defaultShareMetadata(),
    };
  }

  const title = media.altText?.trim() || "Image on imbrgr";
  const description = "Shared on imbrgr — images, served hot.";
  const imageUrl = absoluteOgMediaUrl(media.shortId);

  const listed = media.visibility === "PUBLIC" && (media.post?.visibility ?? "PUBLIC") === "PUBLIC";

  return {
    title,
    description,
    ...(listed ? {} : { robots: NO_INDEX }),
    openGraph: {
      type: "website",
      url: absolutePageUrl(pagePath),
      title,
      description,
      images: [
        {
          url: imageUrl,
          width: media.width ?? 1200,
          height: media.height ?? 630,
          alt: media.altText ?? title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
  };
}

export function buildPostPageMetadata(
  post: PostRow,
  primaryMedia: MediaRow | null,
  pagePath: string,
): Metadata {
  if (!canViewPost(post, CRAWLER_ACTOR)) {
    return {
      title: "imbrgr",
      robots: { index: false, follow: false },
      ...defaultShareMetadata(),
    };
  }

  const description =
    post.description?.trim().slice(0, 300) ||
    "Shared on imbrgr — images, served hot.";

  const listed = post.visibility === "PUBLIC" && !primaryMedia?.mature;

  const base: Metadata = {
    title: post.title,
    description,
    ...(listed ? {} : { robots: NO_INDEX }),
    openGraph: {
      type: "article",
      url: absolutePageUrl(pagePath),
      title: post.title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description,
    },
  };

  if (primaryMedia && mediaEligibleForOg(primaryMedia)) {
    const imageUrl = absoluteOgMediaUrl(primaryMedia.shortId);
    const image = {
      url: imageUrl,
      width: primaryMedia.width ?? 1200,
      height: primaryMedia.height ?? 630,
      alt: primaryMedia.altText ?? post.title,
    };
    return {
      ...base,
      openGraph: { ...base.openGraph, images: [image] },
      twitter: { ...base.twitter, images: [imageUrl] },
    };
  }

  return { ...base, ...defaultShareMetadata() };
}

export function buildCollectionPageMetadata(
  collection: {
    title: string;
    description: string | null;
    visibility: string;
    hiddenByAdmin?: boolean;
  },
  pagePath: string,
  coverMedia?: MediaRow | null,
): Metadata {
  if (collection.hiddenByAdmin || collection.visibility === "PRIVATE") {
    return {
      title: "imbrgr",
      robots: { index: false, follow: false },
      ...defaultShareMetadata(),
    };
  }
  const description =
    collection.description?.trim().slice(0, 300) || "A collection on imbrgr — images, served hot.";
  const base: Metadata = {
    title: collection.title,
    description,
    ...(collection.visibility === "PUBLIC" ? {} : { robots: NO_INDEX }),
    openGraph: {
      type: "website",
      url: absolutePageUrl(pagePath),
      title: collection.title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title: collection.title,
      description,
    },
  };
  if (coverMedia && mediaEligibleForOg(coverMedia)) {
    const imageUrl = absoluteOgMediaUrl(coverMedia.shortId);
    return {
      ...base,
      openGraph: {
        ...base.openGraph,
        images: [{ url: imageUrl, width: coverMedia.width ?? 1200, height: coverMedia.height ?? 630, alt: collection.title }],
      },
      twitter: { ...base.twitter, images: [imageUrl] },
    };
  }
  return { ...base, ...defaultShareMetadata() };
}
