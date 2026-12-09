import { NextResponse, type NextRequest } from "next/server";

// 未登入的人打開旅點頁面時，在伺服器端直接轉到登入頁，
// 避免先閃一下站內畫面再跳到登入頁。
// 這裡只看有沒有 Supabase 的登入 cookie（不連線、不驗證）；
// 真正的身分驗證仍由頁面裡的 Supabase 與資料庫 RLS 負責。
export function proxy(request: NextRequest) {
  const hasSession = request.cookies
    .getAll()
    .some(({ name }) => /^sb-.+-auth-token(\.\d+)?$/.test(name));
  if (hasSession) return NextResponse.next();

  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/", "/trips/:path*", "/library", "/shopping", "/plans", "/wallet", "/info", "/profile", "/join/:path*"],
};
