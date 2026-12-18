"""Local browser test of the TRIPIN cloud integration against the in-memory Supabase mock.
Usage: python3 -I tests/e2e/run_e2e.py http://localhost:3123 [screenshot_dir]
The app must be built with NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co."""
import os, sys, json, re, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright, expect
from mock_supabase import MockSupabase

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3123"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else "/tmp/tripin-shots"
os.makedirs(SHOTS, exist_ok=True)
results = []
SEEN = "try{sessionStorage.setItem('tripin-welcome-seen','1')}catch(e){}"


def check(name, fn):
    try:
        fn()
        results.append((name, True, ""))
        print("PASS", name)
    except Exception as error:
        detail = (str(error).splitlines() or [repr(error)])[0][:300] or repr(error)
        results.append((name, False, detail))
        print("FAIL", name, "-", detail)
        traceback.print_exc(limit=3)


def main():
    mock = MockSupabase()
    mock.add_user("a@test.tripin", "pass-a-123")
    mock.add_user("b@test.tripin", "pass-b-123")
    mock.add_user("c@test.tripin", "pass-c-123")
    with sync_playwright() as p:
        browser = p.chromium.launch(**({"executable_path": "/usr/bin/google-chrome"} if os.path.exists("/usr/bin/google-chrome") else {}), args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, locale="zh-TW",
                                  geolocation={"latitude": 26.2149, "longitude": 127.6792}, permissions=["geolocation"])
        ctx.route(re.compile(r"https://example\.supabase\.co/.*"), mock.handle)
        ctx.add_init_script(SEEN)  # the welcome screen has its own test below
        ctx.route(re.compile(r"https://(images\.unsplash\.com|cdn\.jsdelivr\.net)/.*"), lambda r: r.fulfill(status=204, body=""))
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"{e} @ {page.url} :: {getattr(e, 'stack', '')}"[:400]))
        page.on("dialog", lambda d: d.accept())
        ed = lambda: page.locator("form#editor")

        def login(email, password):
            page.goto(BASE + "/login")
            page.fill("input[type=email]", email)
            page.fill("input[type=password]", password)
            page.get_by_role("button", name="登機（登入）").click()
            page.wait_for_url(re.compile(r"/$|/\?"), timeout=15000)
            expect(page.locator("main#app h1").first).to_be_visible(timeout=15000)

        def toast(text):
            expect(page.locator(".tripin-toast")).to_contain_text(text, timeout=10000)

        check("未登入開啟首頁會導向登入頁並保留 next", lambda: (page.goto(BASE + "/shopping"), page.wait_for_url(re.compile(r"/login\?next=%2Fshopping"), timeout=15000)))
        def google_button():
            google = page.get_by_role("button", name="使用 Google 帳號登入")
            page.goto(BASE + "/login?next=%2Fshopping")
            expect(page.get_by_role("button", name="登機（登入）")).to_be_visible(timeout=15000)
            page.wait_for_timeout(500)
            assert google.count() == 0, "Google 未開啟時不應顯示按鈕"
            mock.google_enabled = True
            page.reload()
            expect(google).to_be_enabled(timeout=15000)
            with page.expect_request(re.compile(r"example\.supabase\.co/auth/v1/authorize\?provider=google"), timeout=15000) as req:
                google.click()
            assert "next%3D%252Fshopping" in req.value.url or "next%3D%2Fshopping" in req.value.url, req.value.url
            mock.google_enabled = False
        check("登入頁：Google 登入開啟後才顯示，並帶回原本要去的頁面", google_button)
        check("帳號 A 登入後進入首頁", lambda: login("a@test.tripin", "pass-a-123"))

        def quick_collect():
            page.get_by_role("button", name="♡ 快速收藏").click()
            ed().locator("input[name=name]").fill("護唇膏")
            ed().locator("select[name=type]").select_option("商品")
            ed().locator("input[name=price]").fill("580")
            ed().locator("select[name=currency]").select_option("JPY")
            ed().locator("input[name=qty]").fill("3")
            ed().locator("input[name=recipient]").fill("媽媽")
            ed().locator("select[name=category]").select_option("託買")
            ed().locator("input[type=file]").set_input_files({"name": "a.png", "mimeType": "image/png",
                "buffer": bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000" "1f15c4890000000d4944415478da63f8cfc0f01f0005fe02fea7d6a5b70000000049454e44ae426082")})
            ed().get_by_role("button", name="儲存").click()
            toast("已新增收藏")
            assert len(mock.db["saved_collections"]) == 1 and mock.db["saved_collections"][0]["price"] == 580
        check("首頁快速收藏商品（含照片、價格、託買對象），不需先建旅行", quick_collect)

        def pick_range(y, m, d1, d2):
            """Hotel-style calendar: open it, go to the month, tap departure then return."""
            ed().get_by_role("button", name=re.compile("^出發日期")).click()
            head = ed().locator(".drp-head b")
            for _ in range(48):
                if head.inner_text().replace(" ", "") == f"{y}年{m}月":
                    break
                ed().get_by_role("button", name="下個月").click()
            ed().get_by_role("button", name=f"{y}年{m}月{d1}日", exact=True).click()
            ed().get_by_role("button", name=f"{y}年{m}月{d2}日", exact=True).click()

        def add_trip():
            page.goto(BASE + "/trips")
            page.get_by_role("button", name="＋ 新增旅行").first.click()
            for name, value in [("name", "沖繩五日遊"), ("country", "日本"), ("city", "沖繩"), ("budget", "30000")]:
                ed().locator(f"input[name={name}]").fill(value)
            pick_range(2027, 3, 1, 5)
            expect(ed().get_by_text("4 晚 5 天")).to_be_visible()
            bg = lambda sel: page.locator(sel).first.evaluate("e=>e.style.backgroundImage")
            preview = bg("#coverCropImage")
            assert "unsplash" in preview, preview
            ed().get_by_role("button", name="儲存").click()
            toast("已儲存旅行")
            expect(page.locator(".v4-tripcard h3")).to_have_text("沖繩五日遊")
            # 編輯預覽、旅行卡片、首頁票根、旅行總覽都用同一張封面
            assert bg(".v4-tripimage") == preview, (bg(".v4-tripimage"), preview)
            assert mock.db["trip_budgets"][0]["amount"] == 30000
            page.goto(BASE + "/")
            expect(page.locator(".ticket")).to_contain_text("沖繩五日遊")
            assert bg(".ticket-photo") == preview
            # 首頁不再重複「新增旅行」；建立旅行在「旅行」頁
            assert page.get_by_role("button", name="＋ 新增旅行").count() == 0
            page.locator(".ticket").first.click()
            page.wait_for_url(re.compile(r"/trips/"))
            expect(page.locator(".pass")).to_contain_text("沖繩五日遊")
            assert bg(".pass-cover") == preview
        check("新增旅行（日曆選日期）；預覽、卡片、票根、總覽封面一致；首頁不重複新增旅行", add_trip)
        trip_id = lambda: mock.db["trips"][0]["id"]

        def collect_to_trip():
            page.goto(BASE + "/library")
            page.locator(".v6-item").first.get_by_role("button", name="編輯").click()
            ed().locator("select[name=trip]").select_option(trip_id())
            ed().get_by_role("button", name="儲存").click()
            toast("加入這趟旅行的購物清單")
            assert len(mock.db["shopping_items"]) == 1 and len(mock.db["saved_collections"]) == 1
            assert mock.db["shopping_items"][0]["price"] == 580 and mock.db["shopping_items"][0]["quantity"] == 3
            expect(page.locator(".v6-item")).to_have_count(1)
            assert len(mock.db["shopping_item_photos"]) == 1, "photo not copied"
        check("收藏加入旅行：複製到購物清單（含照片），收藏仍保留", collect_to_trip)

        def shopping_crud():
            page.goto(BASE + "/shopping?trip=" + trip_id())
            expect(page.locator(".shop-list")).to_contain_text("護唇膏")
            page.get_by_role("button", name="＋ 新增商品").click()
            ed().locator("input[name=name]").fill("維他命")
            ed().locator("input[name=qty]").fill("2")
            ed().locator("input[name=recipient]").fill("爸爸")
            ed().get_by_role("button", name="儲存").click()
            toast("已新增到購物清單")
            expect(page.locator(".shop-row")).to_have_count(2)
            page.locator(".shop-row", has_text="維他命").locator("input[type=checkbox]").check()
            expect(page.locator(".shop-summary")).to_contain_text("已買 1 / 2", timeout=10000)
            page.get_by_role("button", name="👤 依對象").click()
            expect(page.locator(".scope-group h2", has_text="媽媽")).to_be_visible()
            page.get_by_role("button", name="☷ 清單").click()
            page.locator(".shop-row", has_text="維他命").get_by_role("button", name="編輯").click()
            ed().locator("input[name=name]").fill("維他命 C")
            ed().get_by_role("button", name="儲存").click()
            toast("已更新商品")
            expect(page.locator(".shop-list")).to_contain_text("維他命 C")
        check("購物清單：新增、編輯、勾選已購、依對象分組", shopping_crud)

        def gps():
            page.get_by_role("button", name="提醒設定與店家").click()
            form = page.locator("#gpsStoreForm")
            form.locator("input[name=name]").fill("藥妝店 國際通店")
            form.get_by_role("button", name="使用目前位置").click()
            expect(page.locator("#gpsStoreForm .notice")).to_contain_text("已填入目前位置", timeout=10000)
            form.get_by_role("button", name="新增店家").click()
            toast("已新增店家")
            page.get_by_role("button", name="關閉").first.click()
            page.locator(".shop-row", has_text="護唇膏").get_by_role("button", name="編輯").click()
            ed().locator(".gps-place-option input").first.check()
            ed().get_by_role("button", name="儲存").click()
            toast("已更新商品")
            assert len(mock.db["shopping_item_places"]) == 1
            page.get_by_role("button", name="啟用", exact=True).click()
            expect(page.locator(".gps-global-alerts .gps-alert")).to_contain_text("護唇膏 × 3", timeout=15000)
            expect(page.locator(".gps-global-alerts .gps-alert")).to_contain_text("你附近有 1 項尚未購買的商品")
            page.screenshot(path=f"{SHOTS}/desktop-shopping-gps.png", full_page=True)
            page.get_by_role("button", name="停止", exact=True).click()
        check("GPS：新增分店、商品連結分店、靠近時合併提醒", gps)

        def plans():
            page.goto(BASE + "/plans?trip=" + trip_id())
            for name, date, time_ in [("首里城", "2027-03-02", "10:00"), ("國際通", "2027-03-02", "09:00"), ("美麗海水族館", "2027-03-03", "")]:
                page.get_by_role("button", name="＋ 新增行程").click()
                ed().locator("input[name=name]").fill(name)
                ed().locator("input[name=date]").fill(date)
                if time_:
                    ed().locator("input[name=time]").fill(time_)
                ed().locator("select[name=transport]").select_option("公車")
                ed().get_by_role("button", name="儲存").click()
                toast("已新增行程")
            days = page.locator(".v3-day")
            expect(days).to_have_count(2)
            first_day = page.locator(".v3-event").nth(0)
            expect(first_day).to_contain_text("國際通")
            expect(page.locator(".v3-event").nth(1)).to_contain_text("首里城")
        check("行程：依日期分天、同一天依時間排序（與新增順序無關）", plans)

        def plan_from_collection():
            page.goto(BASE + "/library")
            page.get_by_role("button", name="＋ 新增收藏").click()
            ed().locator("select[name=type]").select_option("景點")
            ed().locator("input[name=name]").fill("古宇利島")
            ed().get_by_role("button", name="儲存").click()
            toast("已新增收藏")
            page.goto(BASE + "/plans?trip=" + trip_id())
            page.get_by_role("button", name="♡ 從收藏加入").click()
            page.locator(".library-list-item", has_text="古宇利島").get_by_role("button", name="加入").click()
            ed().locator("input[name=date]").fill("2027-03-04")
            ed().get_by_role("button", name="儲存").click()
            toast("已新增行程")
            stop = next(s for s in mock.db["itinerary_stops"] if s["title"] == "古宇利島")
            assert stop["source_collection_id"] == next(c["id"] for c in mock.db["saved_collections"] if c["title"] == "古宇利島")
        check("行程：從收藏庫加入景點（保留來源連結）", plan_from_collection)

        def wallet():
            page.goto(BASE + "/wallet?trip=" + trip_id())
            for name, amount, currency, category in [("機場巴士", "1500", "JPY", "交通"), ("網卡", "399", "TWD", "其他")]:
                page.get_by_role("button", name="＋ 新增支出").click()
                ed().locator("input[name=name]").fill(name)
                ed().locator("input[name=amount]").fill(amount)
                ed().locator("select[name=currency]").select_option(currency)
                ed().locator("select[name=category]").select_option(category)
                ed().get_by_role("button", name="儲存").click()
                toast("已新增支出")
            budget = page.locator(".v3-budget")
            expect(budget).to_contain_text("TWD 399")      # 只加總 TWD
            expect(budget).to_contain_text("TWD 29,601")
            expect(page.locator(".wallet-categories")).to_contain_text("交通：JPY 1,500")
        check("錢包：新增支出、分類，不同幣別不互相加總", wallet)

        def info():
            page.goto(BASE + "/info?trip=" + trip_id())
            page.get_by_role("button", name=re.compile("新增")).first.click()
            ed().locator("select[name=type]").select_option("航班")
            ed().locator("input[name=no]").fill("br 112")
            ed().locator("input[name=from]").fill("TPE 桃園")
            ed().locator("input[name=to]").fill("OKA 那霸")
            ed().locator("input[name=dep]").fill("08:30")
            ed().locator("input[name=arr]").fill("11:05")
            ed().locator("input[name=terminal]").fill("T2")
            ed().locator("input[name=booking]").fill("abc123")
            ed().get_by_role("button", name="儲存").click()
            toast("已新增")
            row = mock.db["trip_info"][0]
            assert row["info_type"] == "航班" and row["title"] == "BR112 TPE→OKA", row
            card = page.locator(".flight-card")
            expect(card).to_contain_text("TPE"); expect(card).to_contain_text("08:30")
            expect(card).to_contain_text("OKA"); expect(card).to_contain_text("11:05")
            expect(card).to_contain_text("BR112"); expect(card).to_contain_text("2027/03/01")   # 預設帶入出發日
            expect(card).to_contain_text("ABC123")
            page.screenshot(path=f"{SHOTS}/flight-card.png")
            # 總覽不會出現原始資料，而是一行摘要
            page.goto(BASE + "/trips/" + trip_id())
            expect(page.locator(".info-row")).to_contain_text("BR112 TPE→OKA · 3/1 08:30 → 11:05")
        check("旅行資訊：航班欄位（號碼、機場、時間、航廈、訂位）顯示成航班卡", info)

        def overview():
            page.goto(BASE + "/trips/" + trip_id())
            expect(page.locator("h1")).to_contain_text("沖繩五日遊")
            expect(page.locator(".j-cards")).to_contain_text("1 / 2 已買")
            expect(page.locator(".j-cards")).to_contain_text("29,601")
            page.screenshot(path=f"{SHOTS}/desktop-overview.png", full_page=True)
            page.goto(BASE + "/")
            expect(page.locator(".ticket")).to_have_count(1)
            page.screenshot(path=f"{SHOTS}/desktop-home.png", full_page=True)
        check("旅行總覽：購物進度、預算支出、各功能入口", overview)

        def old_links():
            page.goto(BASE + "/dashboard-preview?tripId=" + trip_id())
            page.wait_for_url(re.compile(r"/trips/" + trip_id()))
            page.goto(BASE + "/?tripId=" + trip_id())
            page.wait_for_url(re.compile(r"/shopping\?.*trip=" + trip_id()))
        check("舊網址（dashboard-preview、/?tripId=）導向新頁面", old_links)

        def profile_export():
            page.goto(BASE + "/profile")
            expect(page.locator("main")).to_contain_text("a@test.tripin")
            with page.expect_download() as download:
                page.get_by_role("button", name="匯出備份 JSON").click()
            data = json.loads(open(download.value.path()).read())
            assert len(data["trips"]) == 1 and len(data["items"]) == 4, (len(data["trips"]), len(data["items"]))
        check("個人中心：顯示帳號、匯出備份", profile_export)

        def isolation():
            uid_a = mock.users["a@test.tripin"]["id"]
            keys = lambda: page.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('tripin-cache:'))")
            assert keys() == ["tripin-cache:" + uid_a], keys()   # 上次的資料只存自己的帳號
            page.get_by_role("button", name="登出").first.click()
            page.wait_for_url(re.compile(r"/login"), timeout=15000)
            assert keys() == [], keys()                           # 登出就清掉
            login("b@test.tripin", "pass-b-123")
            expect(page.locator(".stamp").first).to_contain_text("0")
            expect(page.locator(".ticket")).to_have_count(0)
            page.goto(BASE + "/library")
            expect(page.locator(".v6-item")).to_have_count(0)
            page.goto(BASE + "/trips/" + trip_id())
            expect(page.locator("main")).to_contain_text("找不到這趟旅行")
            page.goto(BASE + "/shopping?trip=" + trip_id())
            expect(page.locator("main")).not_to_contain_text("護唇膏")
        check("資料隔離：裝置上只存自己帳號的資料、登出清除；換 B 帳號看不到 A 的任何資料", isolation)

        def import_backup():
            local = {"trips": [{"id": "t1", "name": "京都三日", "country": "日本", "city": "京都", "start": "2027-05-01", "end": "2027-05-03", "budget": 20000}],
                     "items": [{"id": "i1", "name": "抹茶", "type": "商品", "trip": "t1", "price": 1200, "qty": 2, "bought": False, "currency": "JPY"},
                               {"id": "i2", "name": "伏見稻荷", "type": "景點", "price": 0, "qty": 1, "bought": False}],
                     "plans": [{"id": "p1", "trip": "t1", "name": "清水寺", "date": "2027-05-01", "time": "09:00"}, {"id": "p2", "trip": "t1", "name": "沒有日期"}],
                     "expenses": [{"id": "e1", "trip": "t1", "name": "車票", "amount": 500, "currency": "JPY", "date": "2027-05-01"}],
                     "info": [{"id": "f1", "trip": "t1", "type": "機票", "name": "去程"}]}
            path = "/tmp/tripin-local-backup.json"
            open(path, "w").write(json.dumps(local, ensure_ascii=False))
            page.goto(BASE + "/profile")
            page.locator("input[type=file][accept*=json]").set_input_files(path)
            toast("匯入完成")
            b = mock.users["b@test.tripin"]["id"]
            assert sum(1 for t in mock.db["trips"] if t["owner_id"] == b) == 1
            assert sum(1 for t in mock.db["trips"] if t["owner_id"] != b) == 1   # A 的資料沒被動到
            assert sum(1 for s in mock.db["itinerary_stops"] if s["user_id"] == b) == 1
        check("匯入本機版備份：全部新增，不覆蓋其他資料，略過沒有日期的行程", import_backup)

        def mobile():
            m = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="zh-TW")
            m.route(re.compile(r"https://example\.supabase\.co/.*"), mock.handle)
            m.add_init_script(SEEN)
            m.route(re.compile(r"https://(images\.unsplash\.com|cdn\.jsdelivr\.net)/.*"), lambda r: r.fulfill(status=204, body=""))
            mp = m.new_page()
            mp.goto(BASE + "/login")
            mp.fill("input[type=email]", "b@test.tripin"); mp.fill("input[type=password]", "pass-b-123")
            mp.get_by_role("button", name="登機（登入）").click()
            mp.wait_for_url(re.compile(r"/$"), timeout=15000)
            expect(mp.locator("#bottom")).to_be_visible()
            expect(mp.locator("aside")).to_be_hidden()
            mp.screenshot(path=f"{SHOTS}/mobile-home.png", full_page=True)
            mp.locator("#bottom button").nth(3).click()
            mp.wait_for_url(re.compile(r"/shopping"))
            mp.screenshot(path=f"{SHOTS}/mobile-shopping.png", full_page=True)
            mp.goto(BASE + "/trips/" + next(t["id"] for t in mock.db["trips"] if t["name"] == "京都三日"))
            expect(mp.locator(".pass")).to_be_visible()
            mp.screenshot(path=f"{SHOTS}/mobile-overview.png", full_page=True)
            # 手機新增旅行：儲存鈕不能被底部選單蓋住，要真的點得到（用 tap，不強制）
            mp.goto(BASE + "/trips")
            mp.get_by_role("button", name="＋ 新增旅行").first.click()
            me = mp.locator("form#editor")
            me.locator("input[name=name]").fill("福岡")
            me.get_by_role("button", name=re.compile("^出發日期")).tap()
            me.get_by_role("button", name="下個月").tap()
            days = me.locator(".drp-day")
            days.nth(15).tap(); days.nth(20).tap()
            expect(me.get_by_text("5 晚 6 天")).to_be_visible()
            mp.screenshot(path=f"{SHOTS}/mobile-trip-editor.png")
            save = me.get_by_role("button", name="儲存")
            save.scroll_into_view_if_needed()
            box = save.bounding_box(); nav = mp.locator("#bottom").bounding_box()
            hit = mp.evaluate("([x,y])=>document.elementFromPoint(x,y)?.textContent", [box["x"] + box["width"] / 2, box["y"] + box["height"] / 2])
            assert hit == "儲存", f"儲存鈕被蓋住了：{hit} / nav {nav}"
            save.tap()
            expect(mp.get_by_text("已儲存旅行")).to_be_visible(timeout=15000)
            t = next(t for t in mock.db["trips"] if t["name"] == "福岡")
            assert t["end_date"] > t["start_date"], t
            m.close()
        check("手機版：底部導覽、側欄隱藏；新增旅行用日曆選日期並能按儲存", mobile)

        def delete_trip():
            page.goto(BASE + "/login")
            page.get_by_role("button", name=re.compile("登出")).count()
            ctx.clear_cookies()
            page.evaluate("localStorage.clear()")
            login("a@test.tripin", "pass-a-123")
            page.goto(BASE + "/trips")
            page.locator(".v4-tripcard").get_by_role("button", name="刪除").click()
            toast("已刪除旅行")
            a = mock.users["a@test.tripin"]["id"]
            assert not any(s["created_by"] == a for s in mock.db["shopping_items"])
            assert sum(1 for c in mock.db["saved_collections"] if c["user_id"] == a) == 2
        check("刪除旅行：購物清單一併刪除，收藏庫保留", delete_trip)

        def shared_trip():
            """A invites C by link; C joins, edits; A sees it; A removes C."""
            def session(email, password, mobile=False):
                c = browser.new_context(viewport={"width": 390, "height": 844} if mobile else {"width": 1280, "height": 900},
                                        is_mobile=mobile, has_touch=mobile, locale="zh-TW")
                c.route(re.compile(r"https://example\.supabase\.co/.*"), mock.handle)
                c.add_init_script(SEEN)
                c.route(re.compile(r"https://(images\.unsplash\.com|cdn\.jsdelivr\.net)/.*"), lambda r: r.fulfill(status=204, body=""))
                pg = c.new_page(); pg.on("dialog", lambda d: d.accept()); pg.on("pageerror", lambda e: errors.append(f"{e} @ {pg.url}"[:400]))
                return c, pg
            ca, pa = session("a@test.tripin", "pass-a-123")
            pa.goto(BASE + "/login"); pa.fill("input[type=email]", "a@test.tripin"); pa.fill("input[type=password]", "pass-a-123")
            pa.get_by_role("button", name="登機（登入）").click(); pa.wait_for_url(re.compile(r"/$"))
            pa.goto(BASE + "/trips"); pa.get_by_role("button", name="＋ 新增旅行").first.click()
            pa.locator("form#editor input[name=name]").fill("大阪")
            pa.locator("form#editor").get_by_role("button", name="儲存").click()
            expect(pa.get_by_text("已儲存旅行")).to_be_visible()
            trip = next(t for t in mock.db["trips"] if t["name"] == "大阪")
            pa.goto(BASE + "/trips/" + trip["id"])
            pa.get_by_role("button", name=re.compile("同行者")).click()
            pa.get_by_role("button", name="🔗 產生邀請連結").click()
            link = pa.get_by_label("邀請連結").input_value()
            assert re.search(r"/join/[0-9a-f]{64}$", link), link

            # C 還沒加入時看不到
            cc, pc = session("c@test.tripin", "pass-c-123", mobile=True)
            pc.goto(link)                      # 未登入 → 先去登入，登入後回到邀請頁
            pc.wait_for_url(re.compile(r"/login\?next=%2Fjoin%2F"))
            pc.fill("input[type=email]", "c@test.tripin"); pc.fill("input[type=password]", "pass-c-123")
            pc.get_by_role("button", name="登機（登入）").click()
            pc.wait_for_url(re.compile(r"/join/"))
            expect(pc.get_by_text("a 邀請你一起編輯")).to_be_visible(timeout=15000)
            expect(pc.get_by_role("heading", name="大阪")).to_be_visible()
            pc.screenshot(path=f"{SHOTS}/join-invite.png")
            pc.get_by_role("button", name="加入旅行").tap()
            pc.wait_for_url(re.compile(r"/trips/" + trip["id"]))
            expect(pc.locator(".pass")).to_contain_text("大阪")

            # C 一起編輯購物清單
            pc.goto(BASE + "/shopping?trip=" + trip["id"])
            pc.get_by_role("button", name=re.compile("新增")).first.tap()
            pc.locator("form#editor input[name=name]").fill("C 想買的章魚燒粉")
            pc.locator("form#editor").get_by_role("button", name="儲存").tap()
            expect(pc.get_by_text("C 想買的章魚燒粉")).to_be_visible(timeout=15000)
            pc.goto(BASE + "/trips")
            expect(pc.locator(".v4-tripcard")).to_contain_text("a 的旅行")
            expect(pc.locator(".v4-tripcard").get_by_role("button", name="刪除")).to_have_count(0)

            # A 回到畫面就看到 C 加的；名單有兩人；移除 C
            pa.goto(BASE + "/shopping?trip=" + trip["id"])
            expect(pa.get_by_text("C 想買的章魚燒粉")).to_be_visible(timeout=15000)
            pa.goto(BASE + "/trips/" + trip["id"])
            pa.get_by_role("button", name=re.compile("同行者")).click()
            expect(pa.locator(".share-members li")).to_have_count(2)
            pa.screenshot(path=f"{SHOTS}/share-panel.png")
            pa.locator(".share-members li", has_text="c").get_by_role("button", name="移除").click()
            expect(pa.get_by_text("已移除旅伴")).to_be_visible()
            pc.goto(BASE + "/trips")
            expect(pc.locator(".v4-tripcard")).to_have_count(0)
            ca.close(); cc.close()
        check("共享旅行：邀請連結→旅伴登入加入→一起編輯→建立者看到→移除旅伴", shared_trip)

        def welcome():
            """Opening the app shows 小旅 once per session; tap reacts; own photo can replace it; can be turned off."""
            c = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="zh-TW", reduced_motion="reduce")
            c.route(re.compile(r"https://example\.supabase\.co/.*"), mock.handle)
            c.route(re.compile(r"https://(images\.unsplash\.com|cdn\.jsdelivr\.net)/.*"), lambda r: r.fulfill(status=204, body=""))
            w = c.new_page(); w.on("pageerror", lambda e: errors.append(f"{e} @ {w.url}"[:400]))
            w.goto(BASE + "/login"); w.fill("input[type=email]", "b@test.tripin"); w.fill("input[type=password]", "pass-b-123")
            w.get_by_role("button", name="登機（登入）").click()
            dialog = w.locator(".welcome[role=dialog]")
            expect(dialog).to_be_visible(timeout=15000)
            expect(dialog).to_contain_text("歡迎回到旅點")
            phrases = ["出門玩啦！", "走，去看看世界", "行李收好，準備出發", "今天也好想去旅行", "下一站，去哪裡好呢？", "把好吃的都吃一遍",
                       "說走就走吧", "慢慢走，好好玩", "記得多拍幾張照片", "旅行是最好的充電", "帶著好心情出發", "世界很大，一起去逛逛"]
            assert dialog.locator(".welcome-words").inner_text() in phrases
            # 改成自己的話，存在帳號資料（換裝置也一樣）
            dialog.get_by_role("button", name="✏️ 改成我的話").tap()
            dialog.get_by_label("開場的話").fill("福岡等我！")
            dialog.get_by_role("button", name="儲存").tap()
            expect(dialog.locator(".welcome-words")).to_have_text("福岡等我！")
            assert mock.users["b@test.tripin"]["meta"].get("welcome_text") == "福岡等我！"
            expect(dialog.get_by_role("button", name="進入旅點")).to_be_focused()
            hero = dialog.get_by_role("button", name="點一下小旅行箱")
            hero.tap()
            expect(dialog.locator(".welcome-bubble")).to_be_visible()
            expect(dialog.locator(".welcome-bit").first).to_be_attached()
            w.screenshot(path=f"{SHOTS}/welcome-mascot.png")
            # 換成自己的照片
            png = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                                "1f15c4890000000d49444154789c6360f8cfc0f01f0005fe02fea7d6"
                                "a4bc0000000049454e44ae426082")
            dialog.locator("input[type=file]").set_input_files({"name": "me.png", "mimeType": "image/png", "buffer": png})
            expect(w.get_by_text("已換成你的照片")).to_be_visible(timeout=15000)
            expect(dialog.get_by_role("button", name="點一下你的照片")).to_be_visible()
            uid = mock.users["b@test.tripin"]["id"]
            assert ("trip-covers", f"{uid}/welcome.jpg") in mock.files
            w.screenshot(path=f"{SHOTS}/welcome-photo.png")
            dialog.get_by_role("button", name="進入旅點").tap()
            expect(dialog).to_have_count(0)
            # 同一次打開只出現一次
            w.goto(BASE + "/trips"); w.wait_for_timeout(800)
            expect(w.locator(".welcome")).to_have_count(0)
            # 在「我的」用回小旅行箱、關掉開場畫面
            w.goto(BASE + "/profile")
            box = w.locator(".welcome-settings")
            box.get_by_role("button", name="用回小旅行箱").tap()
            expect(w.get_by_text("已用回小旅行箱")).to_be_visible()
            assert ("trip-covers", f"{uid}/welcome.jpg") not in mock.files
            expect(box.get_by_label("開場的話")).to_have_value("福岡等我！")
            box.get_by_role("button", name="用隨機旅遊話語").tap()
            expect(w.get_by_text("已改回隨機旅遊話語")).to_be_visible()
            assert mock.users["b@test.tripin"]["meta"].get("welcome_text") == ""
            box.get_by_label("每次打開旅點時顯示").uncheck()
            w2 = c.new_page(); w2.goto(BASE + "/"); w2.wait_for_timeout(1500)
            expect(w2.locator(".welcome")).to_have_count(0)
            c.close()
        check("開場畫面：隨機旅遊話語／自己的話、小旅會說話、換成自己的照片、每次打開一次、可在我的關掉", welcome)

        check("沒有未處理的前端錯誤", lambda: (_ for _ in ()).throw(AssertionError("; ".join(errors[:3]))) if errors else None)
        browser.close()
    failed = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(failed)}/{len(results)} passed")
    if mock.log:
        print("mock errors:", mock.log[:5])
    json.dump([{"name": n, "ok": ok, "detail": d} for n, ok, d in results], open(f"{SHOTS}/results.json", "w"), ensure_ascii=False, indent=1)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
