import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { addAuditLog, ensureSupabaseHydrated, getStore, type StoreUser } from "@/lib/db";
import { setAuthUser } from "@/lib/session";
import { isSupabaseConfigured, supabaseFetch } from "@/lib/supabase";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      username?: string;
      password?: string;
      role?: "Staff" | "Administrator";
    };

    const username = String(body.username ?? "").trim();
    const password = String(body.password ?? "");
    const role = body.role === "Administrator" ? "Administrator" : "Staff";

    if (!username || !password) {
      return NextResponse.json(
        { ok: false, message: "Please enter both username and password." },
        { status: 400 }
      );
    }

    let user: StoreUser | undefined;
    const lower = username.toLowerCase();
    if (!process.env.SMARTASSIST_DATA_FILE && isSupabaseConfigured()) {
      const res = await supabaseFetch<StoreUser[]>(
        `users?role=eq.${encodeURIComponent(role)}&is_active=eq.1&select=*`,
      );
      if (res.ok && Array.isArray(res.data)) {
        user = res.data.find(
          (u) =>
            u.username.toLowerCase() === lower ||
            (u.email && u.email.toLowerCase() === lower),
        );
        if (user) {
          const store = getStore();
          const idx = store.users.findIndex((u) => u.user_id === user!.user_id);
          if (idx >= 0) store.users[idx] = { ...store.users[idx], ...user };
          else store.users.push(user);
        }
      }
    } else {
      await ensureSupabaseHydrated();
      user = getStore().users.find(
        (u) =>
          (u.username.toLowerCase() === lower || (u.email && u.email.toLowerCase() === lower)) &&
          u.role === role &&
          u.is_active === 1
      );
    }

    const hash = user?.password_hash ?? "";
    const valid = user && hash ? await bcrypt.compare(password, hash) : false;

    if (!user || !valid) {
      addAuditLog({
        user_id: null,
        action: role === "Administrator" ? "Failed Admin Login" : "Failed Staff Login",
        entity_type: "User",
        entity_id: null,
        details: `Failed ${role.toLowerCase()} sign-in attempt for '${username}'.`,
      });
      return NextResponse.json(
        {
          ok: false,
          message:
            role === "Administrator"
              ? "Invalid administrator credentials."
              : "Invalid staff username or password.",
        },
        { status: 401 }
      );
    }

    const authUser = {
      user_id: user.user_id,
      username: user.username,
      full_name: user.full_name,
      role: user.role as "Staff" | "Administrator",
    };

    await setAuthUser(authUser);

    addAuditLog({
      user_id: authUser.user_id,
      action: role === "Administrator" ? "Admin Login" : "Login",
      entity_type: "User",
      entity_id: authUser.user_id,
      details: `${role} ${authUser.username} signed in.`,
    });

    return NextResponse.json(
      {
        ok: true,
        redirect: role === "Administrator" ? "/admin" : "/staff",
        user: authUser,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, private",
        },
      },
    );
  } catch {
    return NextResponse.json(
      { ok: false, message: "Unable to sign in right now." },
      { status: 500 }
    );
  }
}
