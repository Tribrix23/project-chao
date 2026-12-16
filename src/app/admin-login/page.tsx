import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/session";
import { TopBar } from "@/components/TopBar";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Administrator Sign In",
};

export default async function AdminLoginPage() {
  const user = await getAuthUser();
  if (user?.role === "Administrator") {
    redirect("/admin");
  }
  if (user?.role === "Staff") {
    redirect("/staff");
  }

  return (
    <>
      <TopBar isPortalPage portalHref="/admin-login" />
      <LoginForm
        role="Administrator"
        eyebrow="STORE ADMINISTRATION"
        title="Admin sign in"
        subtitle="Sign in to your dashboard to manage store activity, products, and your team."
        usernameLabel="Admin Username or Email"
        submitLabel="Sign in to dashboard"
      />
    </>
  );
}
