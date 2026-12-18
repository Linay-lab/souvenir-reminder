"""In-memory stand-in for the Supabase HTTP API (auth, PostgREST subset, storage),
used only by the local browser tests. Ownership rules mirror the Beta RLS policies
(each table is scoped to its owner column), so cross-account access can be tested
without touching any real Supabase project."""
import base64, json, re, time, uuid
from urllib.parse import urlparse, parse_qs, unquote

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")

OWNER = {
    "trips": "owner_id", "trip_budgets": "owner_id", "trip_covers": "owner_id",
    "shopping_items": "created_by", "shopping_item_photos": "owner_id", "shopping_item_places": "user_id",
    "shopping_places": "user_id", "saved_collections": "user_id", "itinerary_stops": "user_id",
    "trip_expenses": "user_id", "trip_info": "user_id", "user_preferences": "user_id", "beta_feedback": "user_id",
    "trip_members": "user_id", "trip_invites": "created_by",
}
# Shared trips (20261209_trip_sharing_beta.sql): these are visible and editable by the
# trip owner and its members; the creator column is fixed once written.
TRIP_SCOPED = {"trips", "trip_budgets", "trip_covers", "shopping_items", "shopping_item_photos",
               "itinerary_stops", "trip_expenses", "trip_info", "trip_members"}
KEEP_CREATOR = {"trips": "owner_id", "shopping_items": "created_by", "itinerary_stops": "user_id",
                "trip_expenses": "user_id", "trip_info": "user_id"}
PK = {"trip_budgets": ["trip_id", "currency"], "trip_covers": ["trip_id"], "user_preferences": ["user_id"],
      "shopping_item_places": ["item_id", "place_id"], "trip_members": ["trip_id", "user_id"], "trip_invites": ["token"]}
TRIP_CHILDREN = ["trip_budgets", "trip_covers", "shopping_items", "shopping_item_photos", "itinerary_stops", "trip_expenses", "trip_info",
                 "trip_members", "trip_invites"]


class MockSupabase:
    def __init__(self):
        self.users = {}     # email -> {id, password}
        self.tokens = {}    # token -> user id
        self.db = {t: [] for t in OWNER}
        self.files = {}     # (bucket, path) -> owner
        self.log = []
        self.google_enabled = False  # mirrors Supabase Auth → Providers → Google

    def add_user(self, email, password):
        self.users[email] = {"id": str(uuid.uuid4()), "password": password, "meta": {}}
        return self.users[email]["id"]

    # ---------- helpers ----------
    def _uid(self, request):
        auth = request.headers.get("authorization", "")
        return self.tokens.get(auth.replace("Bearer ", ""))

    @staticmethod
    def _json(route, status, body, headers=None):
        route.fulfill(status=status, content_type="application/json", body=json.dumps(body), headers=headers or {})

    def _session(self, email):
        user = self.users[email]
        token = "tok-" + uuid.uuid4().hex
        self.tokens[token] = user["id"]
        u = {"id": user["id"], "aud": "authenticated", "role": "authenticated", "email": email,
             "app_metadata": {}, "user_metadata": dict(user.get("meta", {})), "created_at": "2026-01-01T00:00:00Z"}
        return {"access_token": token, "token_type": "bearer", "expires_in": 3600,
                "expires_at": int(time.time()) + 3600, "refresh_token": "r-" + token, "user": u}

    # ---------- router ----------
    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = url.path
        try:
            if path.startswith("/auth/v1/"):
                return self._auth(route, req, path, url)
            if path.startswith("/rest/v1/"):
                return self._rest(route, req, path[len("/rest/v1/"):], parse_qs(url.query, keep_blank_values=True))
            if path.startswith("/storage/v1/"):
                return self._storage(route, req, path[len("/storage/v1/"):])
        except Exception as error:  # surface mock bugs as 500s
            self.log.append(("ERROR", req.method, req.url, repr(error)))
            return self._json(route, 500, {"message": repr(error)})
        return self._json(route, 404, {"message": "not mocked"})

    def _auth(self, route, req, path, url):
        if path == "/auth/v1/settings":
            return self._json(route, 200, {"external": {"email": True, "google": self.google_enabled}})
        if path == "/auth/v1/token":
            body = json.loads(req.post_data or "{}")
            grant = parse_qs(url.query).get("grant_type", [""])[0]
            if grant == "password":
                user = self.users.get(body.get("email"))
                if not user or user["password"] != body.get("password"):
                    return self._json(route, 400, {"error": "invalid_grant", "error_description": "Invalid login credentials", "msg": "Invalid login credentials"})
                return self._json(route, 200, self._session(body["email"]))
            if grant == "refresh_token":
                token = body.get("refresh_token", "")[2:]
                uid = self.tokens.get(token)
                email = next((e for e, u in self.users.items() if u["id"] == uid), None)
                return self._json(route, 200, self._session(email)) if email else self._json(route, 400, {"msg": "invalid"})
        if path == "/auth/v1/user":
            uid = self._uid(req)
            email = next((e for e, u in self.users.items() if u["id"] == uid), None)
            if not email:
                return self._json(route, 401, {"msg": "invalid JWT"})
            if req.method == "PUT":  # supabase.auth.updateUser({ data }) merges into user_metadata
                self.users[email].setdefault("meta", {}).update(json.loads(req.post_data or "{}").get("data") or {})
            return self._json(route, 200, {"id": uid, "aud": "authenticated", "role": "authenticated", "email": email,
                                           "app_metadata": {}, "user_metadata": dict(self.users[email].get("meta", {}))})
        if path == "/auth/v1/logout":
            self.tokens.pop(req.headers.get("authorization", "").replace("Bearer ", ""), None)
            return route.fulfill(status=204, body="")
        return self._json(route, 404, {"msg": "auth path not mocked"})

    # ---------- PostgREST subset ----------
    @staticmethod
    def _filters(query):
        out = []
        for key, values in query.items():
            if key in ("select", "order", "on_conflict", "limit", "columns"):
                continue
            for v in values:
                op, _, val = v.partition(".")
                out.append((key, op, val))
        return out

    @staticmethod
    def _match(row, filters):
        for col, op, val in filters:
            cell = row.get(col)
            if op == "eq" and str(cell).lower() != val.lower() and not (cell is True and val == "true") and not (cell is False and val == "false"):
                return False
            if op == "is" and val == "null" and cell is not None:
                return False
            if op == "in":
                options = [x.strip('"') for x in val.strip("()").split(",")]
                if str(cell) not in options:
                    return False
        return True

    def can_edit(self, uid, trip_id):
        return any(t["id"] == trip_id and t["owner_id"] == uid for t in self.db["trips"]) or \
            any(m["trip_id"] == trip_id and m["user_id"] == uid for m in self.db["trip_members"])

    def _is_owner(self, uid, trip_id):
        return any(t["id"] == trip_id and t["owner_id"] == uid for t in self.db["trips"])

    def _visible(self, table, uid):
        if table == "trips":
            return [r for r in self.db[table] if self.can_edit(uid, r["id"])]
        if table in TRIP_SCOPED:
            return [r for r in self.db[table] if self.can_edit(uid, r.get("trip_id"))]
        if table == "trip_invites":
            return [r for r in self.db[table] if self._is_owner(uid, r["trip_id"])]
        col = OWNER[table]
        return [r for r in self.db[table] if r.get(col) == uid]

    def _name(self, uid):
        return next((e.split("@")[0] for e, u in self.users.items() if u["id"] == uid), "旅伴")

    def _rpc(self, route, req, fn):
        uid = self._uid(req)
        args = json.loads(req.post_data or "{}")
        deny = lambda msg: self._json(route, 403, {"code": "42501", "message": msg})
        if not uid:
            return deny("sign in first")
        def active(tok):
            return next((i for i in self.db["trip_invites"] if i["token"] == tok and not i.get("revoked")), None)
        def ensure_member(trip_id, who, role):
            if not any(m["trip_id"] == trip_id and m["user_id"] == who for m in self.db["trip_members"]):
                self.db["trip_members"].append({"trip_id": trip_id, "user_id": who, "role": role, "display_name": self._name(who),
                                                "joined_at": time.strftime("%Y-%m-%dT%H:%M:%S") + f".{len(self.db['trip_members']):06d}Z"})
        if fn == "create_trip_invite":
            trip = args["p_trip"]
            if not self._is_owner(uid, trip):
                return deny("only the trip owner can invite")
            ensure_member(trip, uid, "owner")
            if args.get("p_fresh"):
                for i in self.db["trip_invites"]:
                    if i["trip_id"] == trip:
                        i["revoked"] = True
            inv = next((i for i in self.db["trip_invites"] if i["trip_id"] == trip and not i.get("revoked")), None)
            if not inv:
                inv = {"token": uuid.uuid4().hex + uuid.uuid4().hex, "trip_id": trip, "created_by": uid}
                self.db["trip_invites"].append(inv)
            return self._json(route, 200, inv["token"])
        if fn == "trip_invite_preview":
            inv = active(args["p_token"])
            if not inv:
                return self._json(route, 200, [])
            t = next(t for t in self.db["trips"] if t["id"] == inv["trip_id"])
            return self._json(route, 200, [{"trip_id": t["id"], "trip_name": t["name"], "start_date": t.get("start_date"), "end_date": t.get("end_date"),
                                            "owner_name": self._name(t["owner_id"]), "already_member": self.can_edit(uid, t["id"])}])
        if fn == "accept_trip_invite":
            inv = active(args["p_token"])
            if not inv:
                return self._json(route, 404, {"code": "P0002", "message": "邀請連結無效或已過期"})
            t = next(t for t in self.db["trips"] if t["id"] == inv["trip_id"])
            ensure_member(t["id"], t["owner_id"], "owner")
            if uid != t["owner_id"]:
                ensure_member(t["id"], uid, "editor")
            return self._json(route, 200, t["id"])
        return self._json(route, 404, {"code": "PGRST202", "message": f"function {fn} not found"})

    def _rest(self, route, req, table, query):
        if table.startswith("rpc/"):
            return self._rpc(route, req, table[4:])
        if table not in OWNER:
            return self._json(route, 404, {"message": f"table {table} not mocked"})
        uid = self._uid(req)
        if not uid:
            return self._json(route, 200, []) if req.method == "GET" else self._json(route, 401, {"message": "not signed in"})
        owner = OWNER[table]
        filters = self._filters(query)
        wants_object = "vnd.pgrst.object" in req.headers.get("accept", "")
        prefer = req.headers.get("prefer", "")
        method = req.method

        if method == "GET":
            rows = [r for r in self._visible(table, uid) if self._match(r, filters)]
            for spec in reversed(",".join(query.get("order", [])).split(",") if query.get("order") else []):
                if not spec:
                    continue
                parts = spec.split(".")
                col, desc = parts[0], "desc" in parts
                rows.sort(key=lambda r: (r.get(col) is None, str(r.get(col) or "")), reverse=desc)
            return self._respond(route, rows, wants_object)

        if method == "POST":
            body = json.loads(req.post_data or "[]")
            rows = body if isinstance(body, list) else [body]
            upsert = "resolution=merge-duplicates" in prefer
            conflict = (query.get("on_conflict", [""])[0].split(",") if query.get("on_conflict") else None) or PK.get(table, ["id"])
            out = []
            if table in ("trip_members", "trip_invites"):
                return self._json(route, 403, {"code": "42501", "message": "permission denied"})
            for row in rows:
                if row.get(owner) != uid:
                    return self._json(route, 403, {"code": "42501", "message": f'new row violates row-level security policy for table "{table}"'})
                err = self._check_refs(table, row, uid)
                if err:
                    return self._json(route, 403, {"code": "42501", "message": err})
                existing = next((r for r in self.db[table] if all(str(r.get(k)) == str(row.get(k)) for k in conflict)), None)
                if existing and not upsert:
                    return self._json(route, 409, {"code": "23505", "message": "duplicate key"})
                if existing:
                    if existing.get(owner) != uid and not (table in TRIP_SCOPED and self.can_edit(uid, existing.get("trip_id"))):
                        return self._json(route, 403, {"code": "42501", "message": "row-level security"})
                    existing.update(row)
                    out.append(existing)
                else:
                    new = {"created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ"), **row}
                    if "id" in PK.get(table, ["id"]) and "id" not in new:
                        new["id"] = str(uuid.uuid4())
                    self.db[table].append(new)
                    out.append(new)
            return self._respond(route, out, wants_object, status=201)

        if method == "PATCH":
            patch = json.loads(req.post_data or "{}")
            rows = [r for r in self._visible(table, uid) if self._match(r, filters)]
            keep = KEEP_CREATOR.get(table)
            for r in rows:
                if keep and keep in patch and patch[keep] != r.get(keep):
                    return self._json(route, 403, {"code": "42501", "message": f"cannot change {keep}"})
                candidate = {**r, **patch}
                err = self._check_refs(table, candidate, uid)
                if err:
                    return self._json(route, 403, {"code": "42501", "message": err})
            for r in rows:
                r.update(patch)
            return self._respond(route, rows, wants_object)

        if method == "DELETE":
            rows = [r for r in self._visible(table, uid) if self._match(r, filters)]
            if table == "trips":
                rows = [r for r in rows if r["owner_id"] == uid]
            if table == "trip_members":
                rows = [r for r in rows if r["role"] != "owner" and (r["user_id"] == uid or self._is_owner(uid, r["trip_id"]))]
            for r in rows:
                self._delete(table, r)
            return self._respond(route, rows, wants_object)
        return self._json(route, 405, {"message": "method"})

    def _check_refs(self, table, row, uid):
        """Mirror the integration migration's cross-ownership checks."""
        def own_trip(tid):
            return self.can_edit(uid, tid)
        if "trip_id" in row and table != "trips" and not own_trip(row["trip_id"]):
            return "trip not owned"
        if table == "trip_expenses" and row.get("shopping_item_id"):
            if not any(i["id"] == row["shopping_item_id"] and i["trip_id"] == row["trip_id"] for i in self.db["shopping_items"]):
                return "item not in this trip"
        if table == "shopping_item_places":
            if not any(i["id"] == row["item_id"] and own_trip(i["trip_id"]) for i in self.db["shopping_items"]):
                return "item not owned"
            if not any(p["id"] == row["place_id"] and p["user_id"] == uid for p in self.db["shopping_places"]):
                return "place not owned"
        return None

    def _delete(self, table, row):
        if row in self.db[table]:
            self.db[table].remove(row)
        if table == "trips":
            for child in TRIP_CHILDREN:
                for r in [r for r in self.db[child] if r.get("trip_id") == row["id"]]:
                    self._delete(child, r)
        if table == "shopping_items":
            for child in ("shopping_item_photos", "shopping_item_places"):
                for r in [r for r in self.db[child] if r.get("item_id") == row["id"]]:
                    self._delete(child, r)
            for e in self.db["trip_expenses"]:
                if e.get("shopping_item_id") == row["id"]:
                    e["shopping_item_id"] = None
        if table == "shopping_places":
            for r in [r for r in self.db["shopping_item_places"] if r.get("place_id") == row["id"]]:
                self._delete("shopping_item_places", r)

    def _respond(self, route, rows, wants_object, status=200):
        if wants_object:
            if len(rows) == 1:
                return self._json(route, status, rows[0])
            return self._json(route, 406, {"code": "PGRST116", "message": "JSON object requested, multiple (or no) rows returned",
                                           "details": f"The result contains {len(rows)} rows", "hint": None})
        return self._json(route, status, rows)

    def _shared_file(self, uid, bucket, path):
        if bucket == "trip-covers":
            return any(c["storage_path"] == path and self.can_edit(uid, c["trip_id"]) for c in self.db["trip_covers"])
        if bucket == "shopping-item-photos":
            parts = path.split("/")
            return len(parts) > 2 and self.can_edit(uid, parts[1])
        return False

    # ---------- storage ----------
    def _storage(self, route, req, path):
        uid = self._uid(req)
        if path.startswith("object/sign/") and req.method == "POST":
            bucket = path[len("object/sign/"):]
            body = json.loads(req.post_data or "{}")
            out = []
            for p in body.get("paths", []):
                ok = (bucket, p) in self.files and (self.files[(bucket, p)] == uid or self._shared_file(uid, bucket, p))
                out.append({"path": p, "signedURL": f"/object/sign/{bucket}/{p}?token=t" if ok else None, "error": None if ok else "not found"})
            return self._json(route, 200, out)
        if path.startswith("object/sign/") and req.method == "GET":
            return route.fulfill(status=200, content_type="image/png", body=PNG)
        if path.startswith("object/") and req.method == "POST":
            rest = unquote(path[len("object/"):])
            bucket, _, key = rest.partition("/")
            if not uid or not key.startswith(uid + "/"):
                return self._json(route, 403, {"statusCode": "403", "error": "Unauthorized", "message": "new row violates row-level security policy"})
            self.files[(bucket, key)] = uid
            return self._json(route, 200, {"Key": f"{bucket}/{key}", "Id": str(uuid.uuid4())})
        if path.startswith("object/") and req.method == "DELETE":
            bucket = path[len("object/"):]
            body = json.loads(req.post_data or "{}")
            removed = []
            for p in body.get("prefixes", []):
                if (bucket, p) in self.files and (self.files[(bucket, p)] == uid or self._shared_file(uid, bucket, p)):
                    del self.files[(bucket, p)]
                    removed.append({"name": p})
            return self._json(route, 200, removed)
        return self._json(route, 404, {"message": "storage path not mocked"})
