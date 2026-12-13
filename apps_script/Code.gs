/**
 * SwiftDrop onboarding tracker endpoint (Google Apps Script web app).
 *
 * One URL, two callers:
 *   ?type=outcome      Aethex tool `log_rider_outcome`, called by the agent during the call.
 *                      Updates (or adds) the rider's row in the "Riders" tab.
 *   ?type=call_ended   Aethex `call.ended` webhook, sent after every call.
 *                      Adds a row with the transcript to the "Call log" tab.
 */

const NEXT_STEPS = {
  inspection_booked: 'Expect rider at the Yaba inspection. Check documents are uploaded before then.',
  will_complete_later: 'Rider plans to finish later. Call again in 2 days if still incomplete.',
  callback_requested: 'Ops to call rider back.',
  already_registered: 'Ops to check record and remove from call list if already active.',
  not_interested: 'Stop calling. Remove from campaign.',
  existing_account_issue: 'Ops to fix the account issue and call rider.',
  escalated_sensitive: 'URGENT: ops lead to contact rider today.',
  wrong_number: 'Check phone number in app records.'
};

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const type = (e.parameter && e.parameter.type) || '';
    const body = JSON.parse((e.postData && e.postData.contents) || '{}');
    if (type === 'outcome') return reply(saveOutcome(body));
    if (type === 'call_ended') return reply(saveCall(body));
    return reply({ status: 'error', error: 'unknown type' });
  } catch (err) {
    return reply({ status: 'error', error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function saveOutcome(body) {
  const a = body.arguments || {};
  if (!a.rider_id) return { status: 'error', error: 'rider_id is required' };
  const slot = a.inspection_slot && a.inspection_slot !== 'none' ? a.inspection_slot : '';
  const followUp = a.follow_up_needed === true || a.follow_up_needed === 'true';
  let nextStep = NEXT_STEPS[a.outcome] || 'Review call.';
  if (slot) nextStep = nextStep.replace('the Yaba inspection', 'the Yaba inspection on ' + slot);

  upsertRow('Riders', 'rider_id', {
    rider_id: a.rider_id,
    rider_name: a.rider_name || '',
    outcome: a.outcome || '',
    inspection_slot: slot,
    documents_missing: a.documents_missing || '',
    documents_status: a.documents_status || '',
    plan_interest: a.plan_interest || '',
    preferred_language: a.preferred_language || '',
    follow_up_needed: followUp ? 'YES' : 'no',
    follow_up_reason: a.follow_up_reason || '',
    next_step: nextStep,
    questions_asked: a.questions_asked || '',
    notes: a.notes || '',
    last_call_at: new Date(),
    conversation_id: body.conversation_id || body.call_id || ''
  });
  return {
    status: 'saved',
    message: 'Outcome saved to the SwiftDrop tracker. Thank the rider and end the call.'
  };
}

function saveCall(b) {
  if (b.event_id && isDuplicate(b.event_id)) return { status: 'duplicate' };
  const text = b.transcript_text ||
    (b.transcript || []).map(function (t) { return t.role + ': ' + t.text; }).join('\n');
  appendRow('Call log', {
    ended_at: b.ended_at || new Date(),
    conversation_id: b.conversation_id || '',
    call_id: b.call_id || '',
    status: b.status || '',
    direction: b.direction || '',
    duration_seconds: b.duration_seconds === undefined ? '' : b.duration_seconds,
    outcome_saved: outcomeSaved(b.conversation_id) ? 'YES' : 'NO, review transcript',
    transcript: String(text).slice(0, 45000)
  });
  return { status: 'logged' };
}

/** Did the agent's log_rider_outcome tool save a Riders row for this call? */
function outcomeSaved(conversationId) {
  if (!conversationId) return false;
  const sheet = getTab('Riders');
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const col = headers.indexOf('conversation_id');
  if (col === -1 || sheet.getLastRow() < 2) return false;
  return sheet.getRange(2, col + 1, sheet.getLastRow() - 1, 1).getValues()
    .some(function (r) { return String(r[0]) === String(conversationId); });
}

/** Aethex retries webhooks, so skip events we have already logged. */
function isDuplicate(eventId) {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('evt_' + eventId)) return true;
  props.setProperty('evt_' + eventId, '1');
  return false;
}

function upsertRow(tabName, keyColumn, record) {
  const sheet = getTab(tabName);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const keyIndex = headers.indexOf(keyColumn);
  const keys = sheet.getLastRow() > 1
    ? sheet.getRange(2, keyIndex + 1, sheet.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); })
    : [];
  const found = keys.indexOf(String(record[keyColumn]));
  if (found === -1) return appendRow(tabName, record);

  const rowNumber = found + 2;
  const row = sheet.getRange(rowNumber, 1, 1, headers.length).getValues()[0];
  headers.forEach(function (h, i) { if (h in record) row[i] = record[h]; });
  sheet.getRange(rowNumber, 1, 1, headers.length).setValues([row]);
}

function appendRow(tabName, record) {
  const sheet = getTab(tabName);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  sheet.appendRow(headers.map(function (h) { return h in record ? record[h] : ''; }));
}

function getTab(name) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error('Missing tab: ' + name);
  return sheet;
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

/** Run once from the editor to grant permissions and check the Riders tab. */
function testOutcome() {
  Logger.log(JSON.stringify(saveOutcome({
    conversation_id: 'manual-test',
    arguments: {
      rider_id: 'SD-TEST-001', rider_name: 'Test Rider', outcome: 'inspection_booked',
      inspection_slot: 'Monday 10 AM', documents_status: 'all_uploaded',
      preferred_language: 'English', follow_up_needed: false, notes: 'Manual test from the editor.'
    }
  })));
}
