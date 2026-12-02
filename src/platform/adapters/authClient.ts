import type { AuthClientPort } from "../api/types";

export const authClient: AuthClientPort = {
  async signInWithGoogle(): Promise<void> {
    const res = await fetch("/api/auth/sign-in/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: "google",
        callbackURL: "/",
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      url?: string;
      message?: string;
    };

    if (!res.ok) {
      throw new Error(data.message ?? "Google 로그인을 시작할 수 없습니다.");
    }

    if (data.url) {
      window.location.assign(data.url);
    }
  },

  async signInDev(): Promise<void> {
    const res = await fetch("/api/dev/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      throw new Error("테스트 로그인에 실패했습니다.");
    }
    window.location.reload();
  },

  async signOut(): Promise<void> {
    await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    window.location.reload();
  },
};
