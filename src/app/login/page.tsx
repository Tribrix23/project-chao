import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Staff Sign In",
};

export default async function StaffLoginPage() {
  const user = await getAuthUser();
  if (user?.role === "Staff") {
    redirect("/staff");
  }

  if (user?.role === "Administrator") redirect("/admin");

  return (
    <>
      <TopBar isPortalPage portalHref="/login" />
      <LoginForm
        role="Staff"
        eyebrow="STORE STAFF PORTAL"
        title="Staff Sign In"
        subtitle="Sign in with your store staff account to manage retrieval queues, batches, and customer handovers."
        usernameLabel="Staff Username or Email"
        submitLabel="Sign in to Staff Queue"
      />
    </>
  );
}
