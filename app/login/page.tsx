"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { getSupabaseEnv } from "@/utils/supabase/env";
import "./login.css";

// 只接受站內相對路徑，避免被導到外部網站
function safeNext(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/";
}

const field =
  "mt-1 block w-full rounded-xl border border-[#E6DCCB] bg-[#FBF7EF] px-4 py-3 text-[15px] text-[#3A3530] outline-none focus:border-[#8DB2A2] focus:ring-2 focus:ring-[#8DB2A2]/30";

export default function LoginPage() {
  const supabase = createClient();
  const router = useRouter();

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  // null：還在確認；true／false：Supabase 是否已開啟 Google 登入
  const [googleReady, setGoogleReady] = useState<boolean | null>(null);

  useEffect(() => {
    // 先問 Supabase 是否已開啟 Google 登入，沒開就不讓按鈕把人帶到錯誤頁
    const { url, key } = getSupabaseEnv();
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => setGoogleReady(Boolean(s?.external?.google)))
      .catch(() => setGoogleReady(false))
      .finally(() => {
        if (new URLSearchParams(window.location.search).get("error")) setMessage("登入沒有完成，請再試一次。");
      });
  }, []);

  function nextPath() {
    return safeNext(new URLSearchParams(window.location.search).get("next"));
  }

  async function handleGoogle() {
    setMessage("");
    setLoading(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath())}`,
      },
    });
    if (error) {
      setMessage(`Google 登入失敗：${error.message}`);
      setLoading(false);
    }
  }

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
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/`,
          },
        });

        if (error) throw error;

        setMessage("註冊成功！請到信箱完成 Email 驗證。");
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) throw error;

        router.push(nextPath());
        router.refresh();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "發生錯誤，請稍後再試");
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

    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });

    if (error) {
      setMessage(`寄送失敗：${error.message}`);
      return;
    }

    setMessage("重設密碼信已寄出，請到信箱查看。");
  }

  return (
    <main
      className="min-h-screen bg-[#EEF4F0] px-5 pb-8 pt-12 text-[#3A3530]"
      style={{ fontFamily: "'Huninn', 'Noto Sans TC', sans-serif" }}
    >
      <div className="mx-auto max-w-md">
        <div className="text-center">
          <div className="text-[13px] tracking-[3px] text-[#3F6A5D]">BOARDING PASS</div>
          <h1 className="mt-1.5 text-[34px] font-bold text-[#3F6A5D]">旅點</h1>
          <p className="mt-1 text-sm text-[#5A6B63]">每一站，都不錯過。</p>
        </div>

        <div className="relative mt-5 overflow-hidden rounded-[20px] bg-white shadow-[0_8px_22px_rgba(60,80,70,0.12)]">
          <div className="flex items-center justify-between px-5 py-[18px]">
            <div>
              <div className="text-[11px] text-[#6F6656]">FROM</div>
              <b className="text-[26px] tracking-[1px]">HOME</b>
              <div className="text-xs text-[#6F6656]">這裡</div>
            </div>
            <svg width="64" height="24" viewBox="0 0 64 24" fill="none" stroke="#C9785B" strokeWidth="1.6" aria-hidden="true">
              <path d="M2 12h56M52 5l7 7-7 7" strokeDasharray="4 4" />
            </svg>
            <div className="text-right">
              <div className="text-[11px] text-[#6F6656]">TO</div>
              <b className="text-[26px] tracking-[1px]">NEXT</b>
              <div className="text-xs text-[#6F6656]">下一站</div>
            </div>
          </div>
          <div className="mx-5 border-t-2 border-dashed border-[#E6DCCB]" />
          <span aria-hidden="true" className="absolute -left-3 top-[92px] h-6 w-6 rounded-full bg-[#EEF4F0]" />
          <span aria-hidden="true" className="absolute -right-3 top-[92px] h-6 w-6 rounded-full bg-[#EEF4F0]" />

          <div className="flex flex-col gap-3 px-5 pb-5 pt-[18px]">
            {googleReady !== false && (
              <>
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={loading || googleReady !== true}
                  className="flex h-[50px] items-center justify-center gap-2.5 rounded-[14px] border border-[#D9CFBE] bg-white text-[15px] disabled:opacity-50"
                >
                  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
                    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
                  </svg>
                  使用 Google 帳號登入
                </button>
                <div className="flex items-center gap-2.5 text-xs text-[#8A8172]">
                  <span className="h-px flex-1 bg-[#E6DCCB]" />
                  或用 Email
                  <span className="h-px flex-1 bg-[#E6DCCB]" />
                </div>
              </>
            )}

            <label className="text-[13px] text-[#5A5246]">
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="email"
                className={field}
              />
            </label>
            <label className="text-[13px] text-[#5A5246]">
              密碼
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="請輸入密碼"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSubmit();
                }}
                className={field}
              />
            </label>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              className="h-[50px] rounded-[14px] bg-[#F4B183] text-base font-bold text-[#4A2E1A] disabled:opacity-50"
            >
              {loading ? "處理中…" : mode === "login" ? "登機（登入）" : "建立旅點帳號"}
            </button>

            {message && (
              <p role="status" className="text-center text-sm text-[#5A5246]">
                {message}
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 flex justify-between px-1.5 text-[13px]">
          {mode === "login" ? (
            <>
              <button type="button" onClick={handleForgotPassword} className="py-2 text-[#3F6A5D] hover:text-[#2F5247]">
                忘記密碼？
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setMessage("");
                }}
                className="py-2 text-[#3F6A5D] hover:text-[#2F5247]"
              >
                還沒有帳號？註冊
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setMessage("");
              }}
              className="ml-auto py-2 text-[#3F6A5D] hover:text-[#2F5247]"
            >
              已經有帳號？登入
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
