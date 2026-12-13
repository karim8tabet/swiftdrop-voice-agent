# SwiftDrop rider onboarding voice agent

A first version of a voice AI agent on the Aethex Developer API. It calls Lagos riders who started registering with SwiftDrop but did not finish. It helps them clear what is blocking them, answers their questions and books a bike inspection at the Yaba office. Every outcome is written to a Google Sheet so the three-person ops team knows who to follow up with.

## Submission

| # | Item | Where |
|---|---|---|
| 01 | Agent ID | `ab0b5001-8ba0-4749-aaa6-7aa6f29ad978` (test with `python scripts/aethex.py serve`, see below) |
| 02 | Agent configuration | [agent/system_prompt.md](agent/system_prompt.md), [agent/agent_config.json](agent/agent_config.json), [agent/tool_log_rider_outcome.json](agent/tool_log_rider_outcome.json) |
| 02 | Integration code | [apps_script/Code.gs](apps_script/Code.gs), [proxy/api/tracker.js](proxy/api/tracker.js) |
| 03 | Google Sheets evidence | [docs/evidence/](docs/evidence/) |
| 04 | Goals and success criteria | [docs/requirements.md](docs/requirements.md), sections 2 and 3 |
| 05 | Clarification questions and assumptions | [docs/requirements.md](docs/requirements.md), sections 4 and 5 |
| 06 | Test results and improvements | [docs/test_results.md](docs/test_results.md) |

## How it works

```
Browser test page ──WebRTC──▶ Aethex agent "Tolu" (Nigerian English voice, claude-sonnet-4-6)
                                 │  during the call: log_rider_outcome tool (token header)
                                 │  after the call:  call.ended webhook (HMAC-signed)
                                 ▼
                     Vercel function /api/tracker   checks token or signature, follows Google's redirect
                                 ▼
                     Google Apps Script web app
                                 ▼
              Google Sheet: "Riders" (one row per rider, updated)  +  "Call log" (one row per call, with transcript)
```

- **During the call:** the agent fills in a structured form: outcome, inspection slot, missing documents, plan interest, language, questions, and whether a human must follow up and why. The script updates that rider's row and writes a plain next step for ops, for example "URGENT: ops lead to contact rider today".
- **After every call:** Aethex sends the transcript, duration and status, which go into `Call log`. The script also checks whether the agent saved an outcome for that call, and marks the row `outcome_saved = NO, review transcript` if not. A missed save is flagged for ops instead of disappearing.
- **Why a tool and not transcript parsing:** the API has no post-call extraction, and the tool gives clean fields the moment the outcome is known.
- **Why the Vercel function:** Aethex does not follow redirects, and Apps Script always answers with one. The function also keeps strangers from writing to the Sheet.

## Agent design in brief

- **Flow:** confirm identity → say why calling → find the blocker (documents) → answer questions from an approved fact sheet → offer Mon 10 AM / Wed 2 PM / Fri 11 AM → read back → log → goodbye.
- **Branches:** wrong number, bad time or riding right now, already registered, not interested, existing account problem, accident (emergency → 112 / LASEMA 767), upset rider, asks for a human.
- **Guardrails:** Aethex focus, content and crisis guardrails, plus custom rules. Never take NIN, licence, BVN or bank details by voice. Never invent amounts or promises. Only the three real slots. 7-minute cap. Discloses it is an AI.
- **Language:** English by default, switching to Pidgin wording when the rider uses it. Pidgin speech is not available on the developer API (see assumptions).

## Run it

Needs Python 3.10+ (standard library only) and an Aethex API key with credits.

1. Copy `.env.example` to `.env` and fill it in.
2. Create the Sheet with tabs `Riders` (headers from [sheet/riders_tab_seed.csv](sheet/riders_tab_seed.csv)) and `Call log` (headers from [sheet/call_log_tab_headers.csv](sheet/call_log_tab_headers.csv)). Paste `apps_script/Code.gs` into Extensions → Apps Script and deploy it as a web app (execute as me, anyone can access).
3. Deploy `proxy/` to Vercel with env vars `APPS_SCRIPT_URL`, `TRACKER_TOKEN`, `AETHEX_WEBHOOK_SECRET`.
4. `python scripts/aethex.py deploy` creates or updates the agent and attaches the tool.
5. `python scripts/aethex.py serve` opens a test page on http://localhost:5000. Pick a test rider and start a call.

Other commands: `models`, `voices`, `show`, `calls`, `transcript <id>`.
