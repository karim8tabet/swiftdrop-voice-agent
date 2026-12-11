# Part A: Customer requirements and agent design

## 1. The business problem

SwiftDrop needs about 1,500 new riders on the road in Lagos this month. Many riders download the SwiftDrop Driver app, start registering and stop. Three ops staff cannot phone all of them, answer the same questions again and again, and book them into inspections.

So the real problem is **drop-off between sign-up and an active rider**, not "make calls". Every rider who stalls is a rider SwiftDrop already paid to acquire and who is not delivering. The known blockers are:

- missing documents (NIN slip, driving licence)
- confusion between the Flex Pass and Pro Fleet plans
- open questions on weekly payouts, fuel stipends and accident cover
- no booked bike inspection, which is the last step before activation

A second problem is **visibility**. Ops track onboarding in Google Sheets, and today they cannot see who is stuck, why, and who needs a human.

## 2. Agent goals

**Primary goal:** get each stalled rider one step closer to active, ideally a confirmed inspection slot (Mon 10 AM, Wed 2 PM or Fri 11 AM at the Yaba office near Herbert Macaulay Way).

**Secondary goals**

1. Find what is blocking registration and tell the rider exactly how to fix it (for example: upload the NIN slip in the app).
2. Answer common questions correctly from approved facts, in English or Pidgin, and never make anything up.
3. Spot riders who need a human (already registered, not interested, existing account problem, accident or other sensitive issue) and flag them.
4. Write a clean record of every call to the tracker so ops know the next step for each rider.

## 3. How we know it worked

Per call (checked from the Sheet row and the transcript):

| Check | Pass if |
|---|---|
| Outcome logged | A `Riders` row exists with a valid outcome for every connected call |
| Booking correct | Booked slot is one of the three real slots and was read back to the rider |
| Blocker found | `documents_missing` filled in when the rider has not uploaded documents |
| Facts accurate | No answer outside the approved fact sheet; unknowns are passed to ops |
| Right escalation | Sensitive, account and "talk to a person" cases get `follow_up_needed = yes` with a reason |
| Rider experience | Call under ~5 minutes, language matched, rider not pushed after saying no |

Across the campaign (what SwiftDrop actually cares about):

- **Contact rate:** connected calls / riders called
- **Booking rate:** inspections booked / connected calls (target to agree with SwiftDrop, I would start by measuring the current human baseline)
- **Show-up rate:** riders who attend the booked inspection (needs SwiftDrop to mark attendance in the Sheet)
- **Activation rate:** riders active within 14 days of the call, the real end metric
- **Data quality:** share of calls with a complete row, and share of follow-ups ops agree were right
- **Ops time saved:** follow-ups needing a human vs. total riders

## 4. Questions for SwiftDrop

**Product facts (needed before go-live)**

1. What exactly are Flex Pass and Pro Fleet: cost, bike ownership, hours, commission, who they suit? Can riders switch later?
2. Weekly payouts: which day, minimum amount, how they are paid, any fees?
3. Fuel stipend: who gets it, how much, how is it claimed?
4. Accident cover: is there insurance or HMO cover, what does it pay, and what should a rider do right after an accident? Who in ops owns these cases?

**Registration and inspection**

5. Which documents are required, and which IDs are accepted if a rider has no NIN slip yet (NIN number printout, voter's card)? Can the agent send the upload link by SMS or WhatsApp?
6. How many riders fit in each inspection session? Is there a booking system we should check, or is the Sheet the source of truth?
7. What must riders bring to the inspection (bike papers, ID, helmet)? Exact address and landmark?
8. Are the three slots every week, and what happens on public holidays?

**Calling rules**

9. Which riders do we call (what counts as "stalled"), and what data do we get per rider (name, phone, step reached, missing documents, preferred language)?
10. Calling hours, retry rules for no-answer, and how many attempts before we stop?
11. Has every rider agreed to be contacted by phone (NDPA 2023 consent)? Can calls be recorded?
12. Should the agent warm-transfer to a human, and to which number and hours?

**Language and tracking**

13. How many riders prefer Pidgin, and do any prefer Yoruba, Hausa or Igbo?
14. Who owns the Sheet, which columns already exist, and how do ops want follow-ups shown?

## 5. Assumptions in this first version

- **Product facts are placeholders.** I invented a short fact sheet for Flex Pass, Pro Fleet, payouts, fuel and accident cover so the agent can be tested. It is marked in the prompt and must be replaced with SwiftDrop's real answers (questions 1 to 4).
- **No slot limits.** Any of the three slots can be booked. Ops confirm attendance.
- **Documents are uploaded in the app.** The agent explains how. It never takes NIN numbers, licence numbers or bank details over the phone.
- **Pidgin:** the Aethex developer API supports English only for speech (Pidgin is an enterprise feature). The agent uses a Nigerian English voice and switches to simple Pidgin wording when the rider speaks Pidgin. Real Pidgin speech support is a go-live item.
- **Outbound calls are simulated** with browser voice sessions. Rider details are passed into each session as variables, the same way an outbound dialler would pass them per call.
- **One row per rider** in the `Riders` tab, matched on `rider_id`, updated on each call. A separate `Call log` tab keeps every call with its transcript.
- **Ops escalation = a flag in the Sheet**, not a live transfer, because no ops phone line was given.
- All rider data in tests is fictional.
