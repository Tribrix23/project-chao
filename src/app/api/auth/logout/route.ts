import { NextResponse } from "next/server";
import { addAuditLog } from "@/lib/db";
import { clearAuthUser, getAuthUser } from "@/lib/session";

async function handleLogout(req: Request) {
  const user = await getAuthUser();
  if (user) {
    addAuditLog({
      user_id: user.user_id,
      action: "Logout",
      entity_type: "User",
      entity_id: user.user_id,
      details: `${user.role} ${user.username} signed out.`,
    });
  }
  await clearAuthUser();
  const target = user?.role === "Administrator" ? "/admin-login" : "/login";
  const response = NextResponse.redirect(new URL(target, req.url));
  response.cookies.set("sa_auth_user", "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

export async function GET(req: Request) {
  return handleLogout(req);
}

export async function POST(req: Request) {
  return handleLogout(req);
}
