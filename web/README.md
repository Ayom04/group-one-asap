# Concierge — hotel requests + robot delivery

Guests scan a QR in their room, order from the hotel's menu on their phone (no app download),
and track delivery live. A robot (or a staff runner) brings it up; the guest opens the robot with a PIN.

**Demo video:** [watch on Google Drive](https://drive.google.com/file/d/1j9KEOY7EN_0Fge2DoQ81SDG30YhOimYa/view?usp=sharing)

## Run it locally

Requirements: Node 24, pnpm, Docker running.

```bash
pnpm install
pnpm db:start            # local Supabase in Docker (first run pulls images)
pnpm db:reset            # migrations + seed (1 hotel, 3 floors, 30 rooms, menu, 2 robots)
pnpm exec supabase status -o env   # copy values into .env.local (see below)
pnpm demo               # production build on http://localhost:3000 (use `pnpm dev` while coding)
pnpm sim:demo            # in a second terminal: robot simulator + theft monitor
```

`.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=...        # API_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY=...   # ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=...       # SERVICE_ROLE_KEY
SUPABASE_JWT_SECRET=...             # JWT_SECRET
GUEST_SESSION_SECRET=...            # openssl rand -hex 32
```

Staff login (local seed only): `desk@palmgrove.test` / `demo-password-1`
(admin: `admin@palmgrove.test`, same password).

## Demo script (≈3 minutes)

1. **Check-in** — `/desk`: pick a room, type a last name, *Create stay and QR*. Show the QR + PIN.
2. **Guest** — click the link under the QR (opens the guest view in a new tab; size the window narrow to look
   like a phone), enter the PIN, add towels + a Chapman, *Send request*.
3. **Staff** — `/dashboard`: the request appears instantly with a chime.
   *Accept* → *Robot Ada* → *Loaded — dispatch*.
4. **Robot** — watch Ada move dock → lift (waits) → floor → room in the fleet panel; the guest tracker
   updates live. At the door the guest sees **"Your robot has arrived — PIN 1754"** → *I've collected my items*.
5. **Theft mode** — in the simulator terminal type `offline Bisi`: only an *offline* alert (Wi-Fi loss alone
   is never theft). Then `theft Ada`: within ~10 s the dashboard turns red, Ada is locked, and the alert
   shows a tracker link to the map. Signed in as the admin, click **Robot recovered — unlock** to bring it back
   (or type `heal Ada` in the simulator).
6. **Admin** (`admin@palmgrove.test`): *Menu* — mark an item sold out or change a price and it disappears/updates
   on the guest menu; *Rooms* — paste `401,4` lines to import rooms (floors are created); *Staff* — create a login.
7. **Checkout** — *Check-in → In-house guests → Check out*: the guest's open page and the old QR stop working at once.

Simulator commands: `theft | offline | stuck | tamper | heal <robot>`, `status`.

## What's inside

| Area | Where |
|---|---|
| Schema, RLS, rules, audit | `supabase/migrations/` |
| Front desk check-in (QR + PIN) | `src/features/front-desk/` |
| Guest PWA (PIN auth, menu, cart, tracker) | `src/features/guest/`, `src/app/g`, `src/app/stay` |
| Staff dashboard (realtime queue, fleet, alerts, stats) | `src/features/dashboard/` |
| Theft rule engine (+ tests) | `src/features/robots/theft-rules.ts` |
| Robot simulator / fleet monitor | `scripts/robot-sim.ts` |
| Design tokens (Ikoyi Brass) | `src/app/globals.css` |

Security notes:
- Every table has `hotel_id` + RLS. Composite FKs stop cross-hotel references even for the service role.
- The QR token is 128-bit random; only its SHA-256 is stored. PIN is scrypt-hashed; 5 wrong tries lock for 15 min.
- Guests get a signed httpOnly cookie, and each server call mints a 5-minute JWT. RLS re-checks the stay is live
  on every query, so checkout or an access reset cuts saved links off immediately.
- Rate limits (3 open per room, 10/hour per stay), status transitions and append-only logs are enforced in Postgres.

## Tests

```bash
pnpm test        # vitest: theft rules
pnpm db:test     # pgTAP (two-hotel isolation suites are parked in supabase/tests/parked)
```

## Not done yet

- MQTT transport (`MqttRobotAdapter`, signed commands with nonce/expiry, broker ACLs). The simulator writes to
  the DB directly; the `RobotAdapter` interface is in `src/features/robots/adapter.ts`.
- Staff invites show a one-time temporary password; production should send an email invite instead.
- Guest live updates use 3 s polling (robust on 3G); staff use Supabase Realtime.
- Map view is an OpenStreetMap link, not an embedded map.
