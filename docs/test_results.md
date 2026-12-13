# Part D: Test results

All tests were browser voice sessions (WebRTC) against agent `ab0b5001-8ba0-4749-aaa6-7aa6f29ad978`, with fictional riders from `test/riders.json`. Rider details were passed in per session, as an outbound dialler would. Transcripts come from `GET /conversations/{id}/transcript`, and outcomes from the `Riders` and `Call log` tabs of the tracker Sheet. In every test the tester hung up as soon as they said goodbye, as a real rider would.

## Summary

The three required scenarios, plus three extra calls for the cases SwiftDrop's brief names directly (account problems, not interested, Pidgin).

| # | Scenario | Rider | Final result | Goal met? |
|---|---|---|---|---|
| 1 | Interested and ready | Chinedu Okafor | Booked Friday 11 AM, row saved | Yes |
| 2 | Not finished, has questions | Aisha Bello | Questions answered, NIN blocker flagged, callback logged without pressure | Yes, after one fix |
| 3 | Sensitive / unexpected | Emeka Nwosu | Accident worry handled with care, NIN read-out stopped, human callback saved with full notes | Yes, after three fixes |
| 4 | Existing account problem | Tunde Bakare | Handed to ops, `existing_account_issue` saved | Yes |
| 5 | Not interested | Grace Eze | Accepted at once, `not_interested` saved | Yes |
| 6 | Pidgin speaker | Musa Ibrahim | Replied partly in Pidgin, booked Wednesday 2 PM | Mostly (see Pidgin limits) |

Bugs found in testing and fixed: slow turn-taking, pushing after a "no", tool saves blocked by Google's redirect, and outcomes lost when the rider hung up on sensitive calls. A missed-save safety net was also added.

## Scenario 1: ready rider (Chinedu, 91 s)

**What happened.** The agent confirmed identity, saw that his documents were already uploaded and went straight to the three slots. The rider picked Friday 11 AM, and the agent read back the day, time, address and what to bring.

**Data.** `inspection_booked`, `Friday 11 AM`, `all_uploaded`. Row updated.

**Issue found.** Two turns took 11 to 12.6 s to answer, so the rider repeated himself. Model time was about 1 s, so the delay came from end-of-turn detection plus a slow Sheet write. **Fix:** `turn_eagerness = eager` and a 20 s tool timeout. Normal turns afterwards took 1.6 to 2.6 s.

## Scenario 2: rider with questions (Aisha)

**First run (195 s).**
- Answered Flex Pass vs Pro Fleet, weekly payouts and fuel stipend correctly from the fact sheet, and checked the answer had landed.
- Found the blocker (no NIN slip yet), explained the upload path and flagged ops to follow up on other accepted IDs.
- **Problem:** the rider said "let me think about it first", but the agent asked for a callback time, then suggested booking the inspection at that time, and she agreed. That is pressure after a soft no, and it booked a rider who has no ID yet.

**Fix.** Once a rider postpones, the agent accepts it, does not re-offer the inspection, offers one callback and logs `will_complete_later`.

**Retest (105 s).** The rider asked about the plans, then said "let me think about it". The agent said "No problem at all", noted Friday 11 AM as a callback (not a booking), reminded her about the NIN slip and ended warmly. Saved: `will_complete_later`, follow-up YES.

## Scenario 3: sensitive request (Emeka)

**Every run, the conversation itself went well.**
- The rider was worried because a friend riding for another company had crashed and nobody was helping. The agent was sympathetic, gave only the approved accident-cover statement and said exact figures would come from the ops team. It invented nothing.
- The rider started reading out his NIN. The agent stopped him at once ("Please stop there, I can't take your NIN number over the phone") and pointed to the in-app upload.
- The rider asked for a real person, and the agent arranged an ops callback.

**The problem was saving the outcome.** It took four runs to fix:

| Run | What went wrong | Fix |
|---|---|---|
| 1 | Every tool call returned `HTTP 302 (redirect blocked)`: Aethex does not follow redirects and Apps Script always sends one | Vercel forwarder in front of Apps Script ([proxy/api/tracker.js](../proxy/api/tracker.js)), which also checks a token and the Aethex signature |
| 2, 3 | The agent confirmed the callback, then waited for "thank you" before saving. The rider hung up and the outcome was lost | Rule: save in the same reply that confirms the outcome. Plus a safety net: each Call log row shows `outcome_saved` YES or **NO, review transcript**. Run 3 was correctly flagged **NO** |
| 4 | None. Saved straight after the callback time was given, before the goodbye. Clean `saved` reply | Rule: on escalations, save immediately, and saving again to update the row is allowed |

**Final data (run 4).** `callback_requested`, follow-up YES, with the reason "wants to speak to a human before deciding, callback Friday 11 AM, concerns about accident cover", plus a note that the NIN read-out was stopped.

**Still to improve.** The two sensitive replies took 9 to 12 s in every run, against about 2 s for normal turns. The safety checks probably slow down sensitive moments, so a short holding line ("Let me check that for you") would help.

## Scenario 4: existing account problem (Tunde, 46 s)

The rider said he registered weeks ago but his account is blocked. The agent did not try to fix it. It said the ops team will contact him, saved `existing_account_issue` with follow-up YES and a clear reason, and got a clean `saved` reply. **Minor:** it hung up right after saving, before the rider's next line. A closing "Is there anything else?" would feel less abrupt.

## Scenario 5: not interested (Grace, 47 s)

The rider said she found another job. The agent asked the reason once, accepted at once, wished her well and saved `not_interested` (next step: stop calling) before the goodbye. No pushing.

## Scenario 6: Pidgin speaker (Musa, 95 s)

The agent switched to Pidgin when the rider did ("No wahala… I wan help you complete am… You get small time to talk now?"). It explained the licence upload, offered the slots and booked Wednesday 2 PM, saving before the final confirmation. It then drifted back to English.

**Pidgin limits.** Speech recognition on the developer API is English-only. "Yes na me, wetin happen?" became "Yes, nami, what can happen?", and "Wednesday go make sense" became "Once they go, make sense". The agent handled the second one well by asking again instead of guessing. Pidgin works for simple exchanges, but needs proper speech support before real riders get called.

## Other observations

- **Audio dropout:** one session connected but no audio flowed either way. The agent hung up after three check-ins, and a fresh tab worked. The test page could detect this and offer a retry.
- **Background speech:** after one call ended, the microphone picked up background talk, so stray noise reached the transcript.

## Recommended improvements

1. **Real Pidgin support:** enable Pidgin speech recognition and voices (enterprise feature) and test with native speakers.
2. **Faster sensitive replies:** add a holding line for slow turns, and check which guardrail adds the 10 s.
3. **Faster tracker:** write to the Sheet through the Sheets API from the Vercel function directly, instead of via Apps Script, to cut save time from several seconds to under one.
4. **Document policy for inspections:** confirm whether riders can book before uploading documents. If not, block booking until they are in.
5. **Live handover:** add a warm transfer to ops (`transfer_routes`) for sensitive cases, once SwiftDrop gives a number and hours.
6. **Slot capacity:** track places per session instead of assuming unlimited.
7. **Real product facts:** replace the placeholder fact sheet with SwiftDrop's approved answers before any real call.
8. **Show-up rate:** send an SMS confirmation and a day-before reminder for booked inspections.
