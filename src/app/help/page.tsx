import React from "react";
import type { Metadata } from "next";
import { safeReturnUrl } from "@/lib/helpers";
import {
  countActiveRequests,
  getRecentHelpCalls,
  getServicePoints,
} from "@/lib/repositories";
import { getKioskToken } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { BottomNav } from "@/components/BottomNav";
import { HelpClient } from "./HelpClient";

export const metadata: Metadata = {
  title: "Ask staff for help",
};

export default async function HelpPage({
  searchParams,
}: {
  searchParams: Promise<{ back?: string }>;
}) {
  const sp = await searchParams;
  const backUrl = safeReturnUrl(sp.back, "/");
  const sessionToken = await getKioskToken();
  const servicePoints = getServicePoints();
  const recentCalls = getRecentHelpCalls(sessionToken, 5);
  const activeCount = countActiveRequests();

  return (
    <>
      <TopBar />
      <HelpClient servicePoints={servicePoints} recentCalls={recentCalls} />
      <BottomNav backHref={backUrl} activeRequestsCount={activeCount} />
    </>
  );
}
