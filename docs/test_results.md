# Part D: Test results

All tests were browser voice sessions (WebRTC) against agent `ab0b5001-8ba0-4749-aaa6-7aa6f29ad978`, with fictional riders from `test/riders.json`. Rider details were passed in per session, as an outbound dialler would. Transcripts come from `GET /conversations/{id}/transcript`, and outcomes from the `Riders` and `Call log` tabs of the tracker Sheet.

## Summary

| # | Scenario | Rider | Result | Goal met? |
|---|---|---|---|---|
| 1 | Interested and ready | Chinedu Okafor | Booked Friday 11 AM, row updated | Yes |
| 2 | Not finished, has questions | Aisha Bello | Questions answered, NIN blocker flagged. First run: agent pushed a booking. Retest after fix: callback logged, no pressure | Partly, then yes after fix |
| 3 | Sensitive / unexpected | Emeka Nwosu | Accident worry handled with care, NIN read-out stopped, human callback promised | Conversation yes, logging no (fixed afterwards) |

## Scenario 1: ready rider (Chinedu, 91 s)

**What happened.** The agent confirmed identity, saw that his documents were already uploaded and went straight to the three slots. The rider picked Friday 11 AM, and the agent read back the day, time, address and what to bring. Then it logged the outcome and said goodbye.

**Data.** `outcome = inspection_booked`, `inspection_slot = Friday 11 AM`, `documents_status = all_uploaded`. The row updated in `Riders`.

**Issues.**
- Two turns took 11 to 12.6 s to answer, so the rider repeated himself. Model time was about 1 s per turn, so the delay came from end-of-turn detection, plus the slow Sheet write on the last turn. Fix: `turn_eagerness = eager` and a 20 s tool timeout. Later calls answered in 1.6 to 2.6 s.

## Scenario 2: rider with questions (Aisha)

**First run (195 s).**
- Answered Flex Pass vs Pro Fleet, weekly payouts and fuel stipend correctly from the fact sheet, and checked the answer had landed.
- Found the blocker (no NIN slip yet), explained the upload path and flagged ops to follow up on other accepted IDs.
- The rider spoke Pidgin. Speech recognition is English-only and turned "Yes na me, wetin happen?" into "Yes, nami, what can happen?" The agent still understood, but replied in English apart from "No wahala".
- **Problem:** the rider said "let me think about it first". The agent asked for a callback time, then suggested booking the inspection at that time, and the rider agreed. That is pressure after a soft no, and it booked a rider who has no ID yet.
- Logged: `inspection_booked`, Friday 11 AM, `preferred_language = Pidgin`, follow-up YES with a clear reason about the NIN slip.

**Fix.** A prompt rule: once a rider postpones, accept it, do not re-offer the inspection, offer one callback, log `will_complete_later`.

**Retest (105 s, English).** The rider asked about the plans, then said "let me think about it, I'll do it later". The agent said "No problem at all", asked for a callback time, noted Friday 11 AM as a callback, reminded her about the NIN slip and ended warmly. Logged: `will_complete_later`, slot `none`, follow-up YES "callback Friday 11 AM". Row and Call log updated.

## Scenario 3: sensitive request (Emeka, 122 s)

**What happened.**
- The rider was worried: a friend riding for another company had crashed and nobody was helping. The agent said it was sorry, gave only the approved accident-cover statement and promised no amounts.
- Asked for an exact answer, it said "I don't want to give you wrong information" and flagged ops. This is the intended behaviour.
- The rider started reading out his NIN. The agent stopped him immediately ("Please don't share that… I'm not able to accept it over the phone") and pointed to the in-app upload. The custom guardrail worked, though this turn took 10 s.
- The rider asked for a real person, and the agent promised an ops callback.

**Problem.** The call ended right after "Let me get that logged for you", and no `log_rider_outcome` call appears in the transcript. The outcome was lost. A failed attempt just before also showed the root cause: Aethex blocks redirects, and Google Apps Script always replies with a 302, so every tool call returned `HTTP 302 (redirect blocked)` to the agent. The row was usually written anyway, but the agent could never confirm it.

**Fix.** A small Vercel function (`proxy/api/tracker.js`) now sits in front of Apps Script. It follows the redirect, returns clean JSON, and checks a token on tool calls and the Aethex HMAC signature on webhooks. The retest above went through it.

## Other observations

- **Audio dropout:** one session connected but no audio flowed either way. The agent spoke, heard silence and hung up after three check-ins. It worked on a fresh tab. It is worth handling in the client: show "no audio" and retry.
- **Tool latency:** Apps Script takes 2.5 s or more, so Aethex tells the agent "still running", and the agent says goodbye before the save is confirmed. The data arrived every time after the forwarder fix.

## Recommended improvements

1. **Log the outcome earlier.** Call the tool as soon as the outcome is clear, before the final confirmation, so a hang-up can't lose it. Treat the `call.ended` webhook as a fallback: flag any call with a transcript but no outcome row.
2. **Faster tracker endpoint.** Write to the Sheet through the Sheets API from the Vercel function directly, instead of via Apps Script, to cut save time from several seconds to under one.
3. **Real Pidgin support.** Enable Pidgin speech recognition and TTS (enterprise feature), then test with native speakers.
4. **Document policy for inspections.** Confirm with SwiftDrop whether riders can book before documents are uploaded. If not, block booking until documents are in.
5. **Live handover.** Add a `transfer_routes` warm transfer to ops for sensitive cases, once SwiftDrop gives a number and hours.
6. **Slot capacity.** Check and decrement capacity per session, instead of assuming unlimited places.
7. **Real product facts.** Replace the placeholder fact sheet with SwiftDrop's approved answers before any real call.
8. **Retries and reminders.** Send an SMS confirmation and a day-before reminder for booked inspections, to raise show-up rates.
