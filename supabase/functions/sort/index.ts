// Life Quest "smart add": sorts a free-text note into the right place.
// Deployed as the `sort` edge function (verify_jwt on). Only the app's owner may call it.
// Needs the ANTHROPIC_API_KEY secret (Supabase → Edge Functions → Secrets).
//
// POST { text, catalog: { trees:[{id,name}], branches:[{id,tree,name}], today:"YYYY-MM-DD" } }
// → { items: [...] }  The app shows these as suggestions; nothing is saved here.
import Anthropic from "npm:@anthropic-ai/sdk";
import { z } from "npm:zod";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk/helpers/zod";
import { createClient } from "npm:@supabase/supabase-js@2";

const OWNER = "4640f402-1441-4d7b-afe0-76961ef6cac8";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json" } });

const Item = z.object({
  kind: z.enum(["skill", "new_branch", "new_tree", "budget", "habit", "date", "inbox"]),
  text: z.string().describe("Short, clear title for the item, written as an action where it fits"),
  branch_id: z.string().nullable().describe("Existing branch id for kind=skill, else null"),
  tree_id: z.string().nullable().describe("Existing tree id for kind=new_branch, else null"),
  new_name: z.string().nullable().describe("Name for a new branch or tree, else null"),
  new_icon: z.string().nullable().describe("One emoji for a new branch or tree, else null"),
  skills: z.array(z.string()).describe("For new_branch/new_tree: 3-8 starter skills in learning order; else empty"),
  budget_section: z.enum(["income", "bills", "spend", "yearly", "debts"]).nullable(),
  amount: z.number().nullable().describe("Dollars per month for income/bills/spend; dollars per renewal for yearly; balance for debts"),
  date: z.string().nullable().describe("YYYY-MM-DD for kind=date or a yearly renewal, else null"),
  freq: z.enum(["day", "week", "month"]).nullable().describe("For kind=habit"),
  reason: z.string().describe("Under 12 words: why it goes there"),
});
const Out = z.object({ items: z.array(Item) });

const SYSTEM = `You sort notes for a personal life-game app. The user types quick notes (often several, one per line or run together). Split them into separate items and choose where each belongs:
- skill: a to-do that fits an existing branch. Use its exact branch_id.
- new_branch: a new learning topic or project that fits an existing tree but no branch. Give tree_id, new_name, new_icon, and starter skills.
- new_tree: a whole new life area that fits no tree. Give new_name, new_icon, starter skills.
- budget: money facts (a bill, subscription, income, spending category, debt). Monthly amounts for income/bills/spend.
- habit: something to repeat (daily/weekly/monthly).
- date: a one-off event or deadline with a date. Resolve relative dates from today.
- inbox: anything unclear.
Prefer existing branches over creating new ones. Never invent amounts or dates that weren't given; use null. Keep titles short.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: u } = await db.auth.getUser(jwt);
  if (!u?.user || u.user.id !== OWNER) return json({ error: "not allowed" }, 403);

  if (!Deno.env.get("ANTHROPIC_API_KEY")) return json({ error: "no_key" }, 503);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const text = String(body?.text ?? "").slice(0, 4000).trim();
  if (!text) return json({ items: [] });
  const cat = body?.catalog ?? {};

  const client = new Anthropic();
  try {
    const res = await client.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      output_config: { effort: "low", format: zodOutputFormat(Out) },
      system: SYSTEM,
      messages: [{
        role: "user",
        content: `Today: ${cat.today ?? ""}\nTrees: ${JSON.stringify(cat.trees ?? [])}\nBranches: ${JSON.stringify(cat.branches ?? [])}\n\nNote:\n${text}`,
      }],
    });
    if (res.stop_reason === "refusal" || !res.parsed_output) return json({ items: [], fallback: true });
    return json(res.parsed_output);
  } catch (e) {
    if (e instanceof Anthropic.APIError) return json({ error: "api", status: e.status }, 502);
    return json({ error: "failed" }, 500);
  }
});
