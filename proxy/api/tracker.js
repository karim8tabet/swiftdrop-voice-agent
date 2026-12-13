// Vercel function between Aethex and the Google Apps Script tracker.
// Aethex does not follow redirects, and Apps Script always answers with one, so this
// function forwards the request, follows the redirect itself and returns clean JSON.
// It also rejects anything that does not come from Aethex:
//   ?type=outcome     needs the X-Tracker-Token header set on the Aethex tool
//   ?type=call_ended  needs a valid X-Aethex-Signature (HMAC-SHA256 with the webhook secret)
import { createHmac, timingSafeEqual } from "node:crypto";

const { APPS_SCRIPT_URL, TRACKER_TOKEN, AETHEX_WEBHOOK_SECRET } = process.env;

function same(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

function validSignature(header, rawBody) {
  const parts = Object.fromEntries(String(header || "").split(",").map((p) => p.trim().split("=")));
  const t = Number(parts.t);
  if (!t || !parts.v1 || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const expected = createHmac("sha256", AETHEX_WEBHOOK_SECRET).update(`${t}.${rawBody}`).digest("hex");
  return same(expected, parts.v1);
}

export async function POST(request) {
  const type = new URL(request.url).searchParams.get("type");
  const rawBody = await request.text();

  const allowed =
    (type === "outcome" && same(request.headers.get("x-tracker-token") || "", TRACKER_TOKEN)) ||
    (type === "call_ended" && validSignature(request.headers.get("x-aethex-signature"), rawBody));
  if (!allowed) return Response.json({ status: "error", error: "unauthorized" }, { status: 401 });

  // The webhook URL also receives other events (e.g. recording.ready). Only call.ended goes to the Call log.
  const event = request.headers.get("x-aethex-event");
  if (type === "call_ended" && event && event !== "call.ended") return Response.json({ status: "ignored", event });

  const upstream = await fetch(`${APPS_SCRIPT_URL}?type=${type}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: rawBody,
    redirect: "follow",
  });
  const text = await upstream.text();
  try {
    return Response.json(JSON.parse(text));
  } catch {
    return Response.json({ status: "error", error: `tracker returned ${upstream.status}` }, { status: 502 });
  }
}
