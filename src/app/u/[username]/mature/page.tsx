import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adultContentEnabled } from "@/lib/age-gate";
import { MatureSharePortal } from "@/components/mature/MatureSharePortal";

export const metadata: Metadata = {
  title: "Uncensored Share (18+) | imbrgr",
  robots: { index: false, follow: false },
};

export default async function UserMaturePortalPage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  if (!adultContentEnabled()) notFound();
  const { username } = await params;
  return <MatureSharePortal username={username} />;
}
