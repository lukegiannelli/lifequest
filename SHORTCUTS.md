# 📱 Life Quest × iPhone

Two Shortcuts plus a one-time calendar setup. About 15 minutes total.

The phone talks to a private endpoint (`supabase/functions/lq`). The endpoint can only:
read today's 3 + open habits, check off a habit, or finish one of today's 3.
**🌸 Private zones are left out** unless you add `&p=1`, so the lock screen stays safe.

Endpoint: `https://lhhaobweukaaontwnhub.supabase.co/functions/v1/lq`

---

## 0 · Set your token (once)

1. Make a long random password (Passwords app → ＋ → copy the suggested one). Save it there as "Life Quest token".
2. Supabase dashboard → **Life Quest** project → **Edge Functions → Secrets** → add `LQ_TOKEN` = that password.
3. Until this is set, every request returns 🔒. To rotate the token, change the secret and update both Shortcuts.

## 1 · Calendars: Apple = life, Google = work

1. **Settings → Apps → Calendar → Calendar Accounts → Add Account → Google.** Turn on **Calendars** only.
2. **Settings → Apps → Calendar → Default Calendar → iCloud** (name it "Personal").
3. In the Calendar app, rename the Google one to **Work** and give it a different color.
4. ⚠️ Invites sent to your Gmail still land on the Google calendar. Give friends, doctors and ticket sites your iCloud email, or move those events by hand.

The phone shows both calendars together, and the morning nudge reads both **on the phone**.
Nothing personal leaves your device.

## 2 · Shortcut: "Log habit" (one tap / Siri / Action button)

New Shortcut → name it **Log habit**:

1. **Get Contents of URL** `…/lq?a=habits` · Header `x-lq-token` = your token  (returns the habits still open, one per line)
2. **Split Text** (Contents of URL) by **New Lines** → **Choose from List** (Split Text)
3. **URL Encode** (Chosen Item) → **Get Contents of URL**
   - URL: `https://lhhaobweukaaontwnhub.supabase.co/functions/v1/lq?a=habit&h=` + **URL Encoded Text**
   - Method: GET · Headers: `x-lq-token` = your token
4. **Show Notification**: Contents of URL

Add it to your Home Screen, or set it as the Action button. "Hey Siri, log habit" works too.
Any word from a habit's name works (`screenshots`, `payouts`, `money`…). `teeth` fills one of its 3 dots per run (teeth · hair · deodorant).

## 3 · Automation: Morning nudge

Shortcuts → **Automation → ＋ → Time of Day** → pick ~2 hrs after you usually wake → Daily → **Run Immediately**.

1. **Get Contents of URL**
   - URL: `https://lhhaobweukaaontwnhub.supabase.co/functions/v1/lq?a=today`
   - Header `x-lq-token` = your token
2. **Find Calendar Events** where **Start Date is today** · Sort by Start Date · Oldest First
3. **Repeat with Each** (Calendar Events):
   **Text** → `• ` + Repeat Item › Start Date (Format: Custom `h:mm a`) + ` ` + Repeat Item › Title
4. **Combine Text** (Repeat Results) with New Lines
5. **Show Notification**: title `🍯 Life Quest`, body = Contents of URL + two new lines + `📅 ` + Combined Text

It shows your 3 quests, the habits still open, and today's events from both calendars.

Tip: duplicate it for the **evening window** (2–3 hrs before bed) as a "what's left" check.

---

## 4 · Energy check-in (optional, one tap)

Life Quest asks "How are you running?" each morning. 🟢 = 3 quests, 🟡 running late or wired = 2, 🔴 anxious or fried = 1 plus a rest quest.
To answer from the lock screen, make a Shortcut **Energy**:

1. **Choose from Menu**: 🟢 Good · 🟡 Late/wired · 🔴 Fried
2. In each branch, **Get Contents of URL** `…/lq?a=check&v=g` (or `v=y`, `v=r`) · Header `x-lq-token` = your token
3. **Show Notification**: Contents of URL

Put it first in the morning nudge, so Today's list is already sized when it arrives.

---

## 4b · Shortcut: "Money in" (10 seconds on payday)

New Shortcut → **Money in**:

1. **Choose from Menu**: `pay` · `tips` · `side` · `rent` (any word from one of your income lines)
2. In each branch: **Ask for Input** (Number, "How much?") → **Get Contents of URL** `…/lq?a=money&src=pay&amt=` + Provided Input (use the matching word) · Header `x-lq-token`
3. **Show Notification**: Contents of URL

Run it when a paycheck lands, after a tip-out, or when a side gig pays. After a month the Money cell switches from estimates to your real averages.

---

## 5 · Automation: Alarm starts your morning window

Shortcuts → **Automation → ＋ → Alarm** → pick **Wake-Up** (or your usual alarm) → **Is Stopped** → **Run Immediately**.

1. **Get Contents of URL** `…/lq?a=wake` · Header `x-lq-token` = your token
2. Optional: then run the morning nudge above.

Your ☀️ morning window is the 2 hrs after this runs. If it doesn't fire (some iOS 26 users report alarm automations misfiring or waiting for unlock), your first 🟢🟡🔴 check-in of the day starts the window instead.

---

## Later: when the Apple Watch arrives

Add a second automation: **Sleep → Wake Up** →
**Find Health Samples** (Sleep Analysis · Asleep · last 1 day) → **Calculate Statistics** (Sum of Duration) →
**If** ≥ 7 hours → Get Contents of URL `…?a=habit&h=sleep`.
That makes 😴 log itself. Pushups stay a tap, since no wearable reliably counts them.

## Endpoint reference

| Call | Does |
|---|---|
| `?a=today` | Today's 3 + open habits (plain text) |
| `?a=habits` | Habits still open, one per line (menu for Log habit) |
| `?a=habit&h=push` | Check the habit whose name contains "push". Never un-checks. |
| `?a=done&n=1` | Finish quest #1 of today's 3 |
| `?a=money&amt=1000&src=pay` | Log money in (real income instead of estimates) |
| `?a=wake` | Start today's 2-hr morning window (alarm automation) |
| `?a=check&v=r` | Log today's energy (`g`/`y`/`r`). Shrinks Today's list to 3/2/1 |
| `&p=1` | Include private zones |

If the app is open and mid-save on another device at the same moment, that save can overwrite a Shortcut check.
Reopening the app pulls the latest first, so in practice this only happens on simultaneous edits.
