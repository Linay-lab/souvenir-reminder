"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import "../../login/login.css";

type Preview = { tripId: string; name: string; start: string; end: string; owner: string; joined: boolean };
type State = { kind: "loading" } | { kind: "ready"; preview: Preview } | { kind: "invalid" } | { kind: "off" } | { kind: "error"; text: string };

const show = (d: string) => (d ? d.replaceAll("-", "/") : "");

// 旅伴打開邀請連結：先看是哪趟旅行、誰邀請，按「加入旅行」才加入。
// 未登入的人會先被 proxy 帶去登入，登入後回到這裡。
export default function JoinPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    createClient()
      .rpc("trip_invite_preview", { p_token: token })
      .then(({ data, error }) => {
        if (error) {
          setState(error.code === "PGRST202" || error.code === "42883" ? { kind: "off" } : { kind: "error", text: error.message });
          return;
        }
        const r = (data || [])[0];
        if (!r) return setState({ kind: "invalid" });
        setState({
          kind: "ready",
          preview: { tripId: r.trip_id, name: r.trip_name, start: r.start_date || "", end: r.end_date || "", owner: r.owner_name, joined: r.already_member },
        });
      });
  }, [token]);

  async function join(p: Preview) {
    if (p.joined) return router.replace(`/trips/${p.tripId}`);
    setBusy(true);
    const { data, error } = await createClient().rpc("accept_trip_invite", { p_token: token });
    if (error) {
      setBusy(false);
      return setState({ kind: "error", text: "加入沒有成功，連結可能已失效，請向邀請你的人要新連結。" });
    }
    router.replace(`/trips/${data}`);
  }

  return (
    <main className="min-h-screen bg-[#EEF4F0] px-5 pb-8 pt-14 text-[#3A3530]" style={{ fontFamily: "'Huninn', 'Noto Sans TC', sans-serif" }}>
      <div className="mx-auto max-w-md">
        <div className="text-center">
          <div className="text-[13px] tracking-[3px] text-[#3F6A5D]">INVITATION</div>
          <h1 className="mt-1.5 text-[30px] font-bold text-[#3F6A5D]">旅點</h1>
        </div>
        <div className="mt-5 rounded-[20px] bg-white p-6 shadow-[0_8px_22px_rgba(60,80,70,0.12)]">
          {state.kind === "loading" && <p role="status" className="text-center text-[#5A5246]">正在讀取邀請…</p>}
          {state.kind === "ready" && (
            <div className="flex flex-col gap-4 text-center">
              <p className="text-sm text-[#6F6656]">{state.preview.owner} 邀請你一起編輯</p>
              <h2 className="text-[26px] font-bold text-[#3A3530]">{state.preview.name}</h2>
              {(state.preview.start || state.preview.end) && (
                <p className="text-[15px] text-[#3F6A5D]">
                  {show(state.preview.start)}
                  {state.preview.end ? ` → ${show(state.preview.end)}` : ""}
                </p>
              )}
              <p className="text-[13px] leading-relaxed text-[#6F6656]">加入後，你們可以一起編輯購物清單、行程、錢包和旅行資訊。你的收藏庫不會被分享。</p>
              <button
                type="button"
                onClick={() => void join(state.preview)}
                disabled={busy}
                className="h-[50px] rounded-[14px] bg-[#F4B183] text-base font-bold text-[#4A2E1A] disabled:opacity-50"
              >
                {busy ? "加入中…" : state.preview.joined ? "開啟這趟旅行" : "加入旅行"}
              </button>
            </div>
          )}
          {state.kind === "invalid" && <Message text="這個邀請連結無效或已過期。請向邀請你的人要一個新連結。" />}
          {state.kind === "off" && <Message text="共享旅行功能還沒有啟用，請稍後再試。" />}
          {state.kind === "error" && <Message text={state.text} />}
        </div>
      </div>
    </main>
  );
}

function Message({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-4 text-center">
      <p role="alert" className="text-[15px] text-[#5A5246]">{text}</p>
      <Link href="/" className="text-sm text-[#3F6A5D] underline">回到旅點首頁</Link>
    </div>
  );
}
