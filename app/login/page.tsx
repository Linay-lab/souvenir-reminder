"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

export default function LoginPage() {
  const supabase = createClient();
  const router = useRouter();

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit() {
    setMessage("");

    if (!email.trim() || !password) {
      setMessage("請輸入 Email 和密碼");
      return;
    }

    setLoading(true);

    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/dashboard-preview`,
          },
        });

        if (error) throw error;

        setMessage("註冊成功！請到信箱完成 Email 驗證 ✉️");
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) throw error;

        // 只接受站內相對路徑，避免被導到外部網站
        const next = new URLSearchParams(window.location.search).get("next") || "/";
        router.push(next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/");
        router.refresh();
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "發生錯誤，請稍後再試"
      );
    } finally {
      setLoading(false);
    }
  }
    async function handleForgotPassword() {
    setMessage("");

    if (!email.trim()) {
      setMessage("請先輸入 Email");
      return;
    }

    const { error } = await supabase.auth.resetPasswordForEmail(
      email.trim(),
      {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      }
    );

    if (error) {
      setMessage(`寄送失敗：${error.message}`);
      return;
    }

    setMessage("重設密碼信已寄出，請到信箱查看 📩");
  }
  return (
    <main className="min-h-screen bg-[#FAF9F6] px-4 py-10 text-[#34423D]">
      <div className="mx-auto max-w-md">
        <div className="mb-8 text-center">
          <div className="text-4xl">🧳</div>
          <h1 className="mt-3 text-3xl font-bold text-slate-800">旅點</h1>
          <p className="mt-2 text-sm text-slate-500">
            想買的，旅途中別再錯過。
          </p>
        </div>

        <div className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setMessage("");
              }}
              className={`rounded-lg py-2 text-sm font-medium ${
                mode === "login"
                  ? "bg-white text-slate-800 shadow-sm"
                  : "text-slate-500"
              }`}
            >
              登入
            </button>

            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setMessage("");
              }}
              className={`rounded-lg py-2 text-sm font-medium ${
                mode === "signup"
                  ? "bg-white text-slate-800 shadow-sm"
                  : "text-slate-500"
              }`}
            >
              註冊
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="email"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-sky-400"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                密碼
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="請輸入密碼"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSubmit();
                }}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-sky-400"
              />
            </div>
            {mode === "login" && (
  <div className="text-right">
    <button
      type="button"
      onClick={handleForgotPassword}
      className="text-sm text-slate-500 hover:text-slate-900"
    >
      忘記密碼？
    </button>
  </div>
)}
            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              className="w-full rounded-xl bg-[#34423D] py-3 font-medium text-white disabled:opacity-50"
            >
              {loading
                ? "處理中..."
                : mode === "login"
                  ? "登入旅點"
                  : "建立旅點帳號"}
            </button>

            {message && (
              <p className="text-center text-sm text-slate-600">{message}</p>
            )}
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-slate-400">
          登入後，未來即可跨裝置同步旅行清單與商品照片。
        </p>
      </div>
    </main>
  );
}