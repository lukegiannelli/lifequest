// Life Quest phone endpoint, used by iOS Shortcuts.
// Deployed as the `lq` edge function (verify_jwt off; it checks its own token).
//
// Every request needs the LQ_TOKEN secret, sent as the `x-lq-token` header
// (or `?t=` in the URL). Plain-text replies, so Shortcuts can show them as-is.
//
//   ?a=today          energy, dates in the next 3 days, today's quests + habits still open (morning nudge)
//   ?a=habit&h=push   check off the habit whose name contains "push" (never un-checks)
//   ?a=done&n=1       finish quest #1 of today's 3
//   ?a=check&v=r      log today's energy: g (3 quests), y (2), r (1 + rest)
//   ?a=habits         one line per habit still open (the Log habit Shortcut builds its menu from this)
//   ?a=money&amt=1000&src=pay   log money in (src = any word from an income line's name)
//   ?a=wake           start today's 2-hr morning window now (run it when the alarm is stopped)
//   &p=1              include private zones (left out by default: lock-screen safe)
//
// It can't read or return anything else in the app.
import { createClient } from "npm:@supabase/supabase-js@2";

const OWNER = "4640f402-1441-4d7b-afe0-76961ef6cac8";
const TZ = "America/Los_Angeles";
const TOKEN = Deno.env.get("LQ_TOKEN") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const pad = (n: number) => String(n).padStart(2, "0");
// Today's date in Pacific time, as a plain UTC date for arithmetic.
function laToday(): Date {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric" })
      .formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day));
}
const dkey = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const mkey = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
const wkey = (d: Date) => "W" + dkey(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5));
const pkey = (h: any, d: Date) => (h.freq === "month" ? mkey(d) : h.freq === "week" ? wkey(d) : dkey(d));

function safeEq(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const reply = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

const ENERGY: Record<string, [string, string, number]> = { g: ["🟢", "Good to go", 3], y: ["🟡", "Running late or wired", 2], r: ["🔴", "Anxious or fried", 1] };
const cap = (S: any, today: string) => ENERGY[(S.checkin || {})[today]]?.[2] ?? 3;
// A path only offers its first unfinished step, and only while it's in focus (awake).
const avail = (r: any, q: any) => !r.path || (!!r.focus && (r.quests || []).findIndex((x: any) => !x.done) === (r.quests || []).indexOf(q));
// Habits can have several steps (e.g. teeth · hair · deodorant = 3 taps); archived ones are skipped.
const hdone = (h: any, k: string) => ((h.log || {})[k] || 0) >= (h.steps || 1);
function laMinutes(): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "numeric", hourCycle: "h23" })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return (+p.hour % 24) * 60 + +p.minute;
}

// Dates: one-off {d} or recurring nth weekday of the month {nth, dow}.
function nextOf(x: any, d: Date): string {
  if (!x.nth) return x.d;
  for (let m = 0; m < 3; m++) {
    const c = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 1));
    while (c.getUTCDay() !== +x.dow) c.setUTCDate(c.getUTCDate() + 1);
    c.setUTCDate(c.getUTCDate() + 7 * (+x.nth - 1));
    if (c >= d) return dkey(c);
  }
  return x.d || dkey(d);
}
const daysUntil = (iso: string, d: Date) => Math.round((Date.parse(iso + "T00:00:00Z") - d.getTime()) / 864e5);

// Same rule as the app: keep today's list if it was set today, else the first starred, unfinished, unlocked quests (up to the energy cap).
function todayList(S: any, today: string): [string, string][] {
  if (S.today && S.today.d === today) return S.today.q;
  const out: [string, string][] = [];
  const k = cap(S, today);
  for (const r of S.realms || []) for (const q of r.quests || []) if (q.star && !q.done && avail(r, q) && out.length < k) out.push([r.id, q.id]);
  S.today = { d: today, q: out };
  return out;
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  let body: Record<string, string> = {};
  if (req.method === "POST") { try { body = await req.json(); } catch { /* query params only */ } }
  const get = (k: string) => String(body[k] ?? u.searchParams.get(k) ?? "");
  if (!TOKEN || !safeEq(req.headers.get("x-lq-token") ?? get("t"), TOKEN)) return reply("🔒 Wrong or missing token", 401);

  const { data: row, error } = await db.from("lifequest_state").select("data").eq("user_id", OWNER).maybeSingle();
  if (error || !row?.data) return reply("⚠️ Couldn't load Life Quest", 500);
  const S = row.data, d = laToday(), today = dkey(d), a = get("a") || "today", showPriv = get("p") === "1";
  const priv = new Set((S.zones || []).filter((z: any) => z.private).map((z: any) => z.id));
  const shown = (o: any) => showPriv || !priv.has(o?.z);
  const save = async () => {
    S.updated = Date.now();
    const { error: e } = await db.from("lifequest_state")
      .update({ data: S, updated_at: new Date().toISOString() }).eq("user_id", OWNER);
    return !e;
  };

  if (a === "today") {
    const had = S.today?.d === today;
    const list = todayList(S, today);
    if (!had) await save(); // pin today's 3 so the app shows the same ones
    const lines = list.map(([rid, qid], i) => {
      const r = (S.realms || []).find((x: any) => x.id === rid), q = r?.quests?.find((x: any) => x.id === qid);
      if (!q || !shown(r)) return null;
      return `${q.done ? "✅" : `${i + 1}.`} ${q.t}`;
    }).filter(Boolean);
    const open = (S.habits || []).filter((h: any) => !h.off && shown(h) && !hdone(h, pkey(h, d))).map((h: any) => h.t);
    const e = ENERGY[(S.checkin || {})[today]];
    const soon = (S.dates || []).filter((x: any) => !x.done).map((x: any) => [x, daysUntil(nextOf(x, d), d)] as [any, number])
      .concat((S.realms || []).flatMap((r: any) => (r.quests || []).filter((q: any) => q.due && !q.done).map((q: any) => [q, daysUntil(q.due, d)] as [any, number])))
      .filter(([, k]) => k <= 3).sort((x, y) => x[1] - y[1]).slice(0, 5)
      .map(([x, k]) => `📅 ${k < 0 ? `${-k}d overdue` : k === 0 ? "Today" : k === 1 ? "Tomorrow" : `In ${k} days`}: ${x.t}`);
    return reply([
      e ? `${e[0]} ${e[1]}` : "❔ No energy check-in yet",
      ...soon,
      lines.length ? `🍯 Today's ${cap(S, today)}\n` + lines.join("\n") : "🍯 No quests picked — star some in Life Quest",
      open.length ? "\n⏳ Habits: " + open.join(" · ") : "\n🔥 All habits done",
    ].join("\n"));
  }

  if (a === "habits") {
    const open = (S.habits || []).filter((h: any) => !h.off && shown(h) && !hdone(h, pkey(h, d)))
      .sort((x: any, y: any) => (x.freq ? 1 : 0) - (y.freq ? 1 : 0)).map((h: any) => h.t);
    return reply(open.length ? open.join("\n") : "🔥 All habits done");
  }

  if (a === "habit") {
    const want = plain(get("h"));
    if (!want) return reply("Say which habit, e.g. h=pushups", 400);
    const h = (S.habits || []).find((x: any) => !x.off && plain(x.t).includes(want));
    if (!h) return reply(`No habit matching “${get("h")}”`, 404);
    const k = pkey(h, d), n = h.steps || 1;
    h.log = h.log || {};
    const c = h.log[k] || 0;
    if (c >= n) return reply(`Already done: ${h.t} ✅`);
    h.log[k] = c + 1;
    const msg = c + 1 >= n ? `+5 XP 🍯 ${h.t}` : `${h.t} ${c + 1}/${n}`;
    return (await save()) ? reply(msg) : reply("⚠️ Couldn't save", 500);
  }

  if (a === "done") {
    const list = todayList(S, today), n = parseInt(get("n"), 10);
    const pick = list[n - 1];
    if (!pick) return reply(`No quest #${get("n")} today`, 404);
    const r = (S.realms || []).find((x: any) => x.id === pick[0]), q = r?.quests?.find((x: any) => x.id === pick[1]);
    if (!q) return reply("That quest was deleted", 404);
    if (q.done) return reply(`Already done: ${q.t} ✅`);
    q.done = true;
    return (await save()) ? reply(`+${(q.xp || 20) * (r.boost || 1)} XP 🍯 ${q.t}`) : reply("⚠️ Couldn't save", 500);
  }

  if (a === "check") {
    const v = get("v").toLowerCase().slice(0, 1);
    if (!ENERGY[v]) return reply("Use v=g, v=y or v=r", 400);
    (S.checkin = S.checkin || {})[today] = v;
    const find = ([rid, qid]: [string, string]) => (S.realms || []).find((x: any) => x.id === rid)?.quests?.find((x: any) => x.id === qid);
    const list = todayList(S, today), undone = list.filter((p) => !find(p)?.done), done = list.filter((p) => find(p)?.done);
    S.today = { d: today, q: [...undone, ...done].slice(0, ENERGY[v][2]) };
    const msg = v === "r" ? "Go easy. One thing today, and rest counts 💛" : `${ENERGY[v][2]} quests today`;
    return (await save()) ? reply(`+5 XP ${ENERGY[v][0]} ${msg}`) : reply("⚠️ Couldn't save", 500);
  }

  if (a === "money") {
    const amt = parseFloat(get("amt").replace(/[$,]/g, "")), want = plain(get("src"));
    const inc = (S.budget?.income || []) as any[];
    if (!(amt > 0)) return reply("Say how much, e.g. amt=1000", 400);
    const it = want ? inc.find((x: any) => plain(x.t).includes(want)) : inc[0];
    if (!it) return reply(`No income line matching “${get("src")}”. Try: ${inc.map((x: any) => x.t).join(", ")}`, 404);
    (S.budget.log = S.budget.log || []).push({ id: crypto.randomUUID().slice(0, 7), d: today, src: it.id, amt });
    const h = (S.habits || []).find((x: any) => !x.off && !x.freq && /cash|money in/i.test(x.t));
    if (h && !hdone(h, today)) (h.log = h.log || {})[today] = 1;
    const month = S.budget.log.filter((x: any) => x.d.slice(0, 7) === today.slice(0, 7)).reduce((a: number, x: any) => a + (+x.amt || 0), 0);
    return (await save()) ? reply(`💵 Logged $${amt.toLocaleString()} from ${it.t}. $${Math.round(month).toLocaleString()} in this month.`) : reply("⚠️ Couldn't save", 500);
  }

  if (a === "wake") {
    const m = laMinutes();
    if (S.wake?.d === today) return reply("☀️ Morning window already started today");
    S.wake = { d: today, m, src: "alarm" };
    const end = m + 120, h = Math.floor(end / 60) % 24, mm = end % 60;
    const t = `${h % 12 || 12}${mm ? ":" + pad(mm) : ""}${h < 12 ? "am" : "pm"}`;
    return (await save()) ? reply(`☀️ Morning window open until ${t}. Hard stuff first.`) : reply("⚠️ Couldn't save", 500);
  }

  return reply("Unknown action. Use a=today, a=habits, a=habit, a=done, a=check, a=money or a=wake", 400);
});
