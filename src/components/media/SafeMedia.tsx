"use client";

import { useCallback, useState, type ImgHTMLAttributes, type VideoHTMLAttributes } from "react";
import { MediaUnavailable } from "./MediaUnavailable";

/** <img> that swaps to a placeholder on error, including errors that fired before hydration. */
export function SafeImg({
  fallbackLabel,
  fallbackClassName,
  onError,
  alt = "",
  ...rest
}: ImgHTMLAttributes<HTMLImageElement> & { fallbackLabel?: string; fallbackClassName?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = typeof rest.src === "string" ? rest.src : "";

  const ref = useCallback(
    (el: HTMLImageElement | null) => {
      if (el && el.complete && el.naturalWidth === 0 && el.currentSrc) setFailedSrc(src);
    },
    [src],
  );

  if (failedSrc !== null && failedSrc === src) {
    return <MediaUnavailable label={fallbackLabel} className={fallbackClassName ?? rest.className} />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      ref={ref}
      alt={alt}
      onError={(e) => {
        setFailedSrc(src);
        onError?.(e);
      }}
    />
  );
}

/** <video> that swaps to a placeholder when the file can't be loaded. */
export function SafeVideo({
  fallbackLabel = "Video unavailable",
  fallbackClassName,
  onError,
  ...rest
}: VideoHTMLAttributes<HTMLVideoElement> & { fallbackLabel?: string; fallbackClassName?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = typeof rest.src === "string" ? rest.src : "";

  if (failedSrc !== null && failedSrc === src) {
    return <MediaUnavailable label={fallbackLabel} className={fallbackClassName ?? rest.className} />;
  }
  return (
    <video
      {...rest}
      onError={(e) => {
        setFailedSrc(src);
        onError?.(e);
      }}
    />
  );
}
