/**
 * StudyFlow live sheet.
 *
 * Paste this whole file into the Google Sheet (Extensions > Apps Script), then Deploy > New deployment >
 * Web app, "Execute as: Me", "Who has access: Anyone". StudyFlow sends updates to that web address and
 * this script writes them into the sheet:
 *   Summary   totals for the whole app, top students, students who have gone quiet
 *   Students  one row per student, kept up to date (never duplicated)
 *   Sessions  one row per visit: came, left, how long, what they did (newest at the top)
 *   Activity  every quiz, past paper, study timer, sign in and sign out (newest at the top)
 *   Scores    every quiz, past paper and practice paper score: subject, marks, %, date (newest at the top)
 *   Student View   pick one student from the list and see only their numbers and scores
 *   Hidden students   emails kept out of the sheet (test accounts). Everyone else, new students too, is shown
 *
 * SECRET must be the same as "secret" in google_sheet_settings.json next to StudyFlow.
 */
const SECRET = '__SECRET__';
const TZ = 'Asia/Kolkata';
const MAX_ACTIVITY_ROWS = 20000;   // older activity is removed so the sheet stays fast
const MAX_SESSION_ROWS = 20000;

const NAVY = '#1f3864', LIGHT = '#eef2fa', WHITE = '#ffffff';
const GREEN_BG = '#d9f2e3', GREEN = '#137333', AMBER_BG = '#fff2cc', AMBER = '#9c5700', RED_BG = '#fde2e1', RED = '#a50e0e';
const GREY = '#5f6368';
const DT = 'd mmm yyyy, h:mm am/pm';
const VERSION = 'v5';
// Filled into the "Hidden students" tab the first time it is made. Edit the tab afterwards, not this list.
// Put your own test-account emails here (or in MY_StudyFlow_Sheet.gs, which git ignores). Kept empty on purpose:
// real student emails must never be committed.
const START_HIDDEN = [];

const TABS = {
  Students: {
    color: '#1a73e8',
    cols: [
      ['No.', 'no', 50, '0'], ['Name', 'name', 160], ['Email', 'email', 210], ['Class', 'class', 70],
      ['Status', 'status', 100], ['Last seen', 'last_seen', 165, DT], ['Joined', 'joined', 150, DT],
      ['Visits', 'visits', 60, '0'], ['Hours in app', 'time_in_app', 90, '0.0'],
      ['Study min today', 'study_today', 100, '0'], ['Study min (7 days)', 'study_week', 115, '0'],
      ['Study hours (all)', 'study_total', 105, '0.0'], ['Days in a row', 'streak', 90, '0'],
      ['Quizzes', 'quizzes', 70, '0'], ['Avg quiz', 'quiz_avg', 80, '0%'], ['Last quiz', 'quiz_last', 80, '0%'],
      ['Past papers', 'papers', 85, '0'], ['Avg paper', 'paper_avg', 80, '0%'],
      ['Practice papers', 'practice', 95, '0'], ['Avg practice', 'practice_avg', 90, '0%'],
      ['Latest score', 'latest_score', 260],
      ['Plan tasks done', 'tasks_done', 100, '0'], ['Tasks missed', 'tasks_missed', 90, '0'],
      ['Tasks still planned', 'tasks_planned', 115, '0'], ['Plan kept', 'plan_rate', 80, '0%'],
      ['Flashcards reviewed', 'flashcards', 125, '0'], ['Mistakes to fix', 'mistakes_open', 100, '0'],
      ['Weakest subject', 'weakest', 160], ['Strongest subject', 'strongest', 160], ['Next exam', 'next_exam', 190],
      ['Row updated', 'updated', 160, DT], ['Student ID', 'student_id', 80, '0'],
    ],
    freezeCols: 0,
  },
  Sessions: {
    color: '#9334e6',
    cols: [
      ['Session ID', 'visit', 120], ['Student ID', 'student_id', 80, '0'], ['Name', 'name', 160], ['Email', 'email', 210],
      ['Class', 'class', 70], ['How they came', 'how', 120], ['Started', 'start', 165, DT],
      ['Last active', 'last_seen', 165, DT], ['Ended', 'end', 165, DT], ['Minutes', 'minutes', 75, '0'],
      ['Status', 'status', 120], ['Actions', 'actions', 70, '0'], ['Study min', 'study_minutes', 80, '0'],
      ['What they did', 'did', 420],
    ],
    freezeCols: 0,
  },
  Activity: {
    color: '#e8710a',
    cols: [
      ['Time', 'time', 165, DT], ['Student ID', 'student_id', 80, '0'], ['Name', 'name', 160], ['Email', 'email', 210],
      ['What', 'what', 180], ['Details', 'detail', 380], ['Session ID', 'visit', 120],
    ],
    freezeCols: 0,
  },
  Scores: {
    color: '#188038',
    cols: [
      ['Date', 'time', 165, DT], ['Name', 'name', 160], ['Email', 'email', 210], ['Class', 'class', 70],
      ['Type', 'type', 115], ['Subject', 'subject', 170], ['Paper / chapter', 'what', 260],
      ['Marks', 'marks', 70, '0.##'], ['Out of', 'max', 70, '0'], ['Score', 'pct', 80, '0%'],
      ['Minutes', 'minutes', 75, '0'], ['Note', 'note', 140], ['Student ID', 'student_id', 80, '0'], ['Score ID', 'key', 90],
    ],
    freezeCols: 0,
  },
};
const ORDER = ['Summary', 'Student View', 'Students', 'Scores', 'Sessions', 'Activity', 'Hidden students'];

// ------------------------------------------------------------------ web app
function doGet() {
  return ContentService.createTextOutput('StudyFlow sheet is connected, sheet code ' + VERSION + '. (StudyFlow sends updates here automatically.)');
}

function doPost(e) {
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: 'not JSON' });
  }
  if (!data || data.secret !== SECRET) return reply({ ok: false, error: 'wrong secret' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return reply({ ok: false, error: 'sheet busy, try again' });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss.getSheetByName('Students') || !ss.getSheetByName('Summary') || !ss.getSheetByName('Scores')) setup();
    (data.removed || []).forEach(id => removeStudent(ss, id));
    if (needsUpgrade(ss)) setup();
    const ok = shownFilter(ss);
    upsert(ss.getSheetByName('Students'), TABS.Students.cols, (data.students || []).filter(ok), 'email', false);
    tidyStudents(ss);
    upsert(ss.getSheetByName('Sessions'), TABS.Sessions.cols, (data.sessions || []).filter(ok), 'visit', true);
    prepend(ss.getSheetByName('Activity'), TABS.Activity.cols, (data.activity || []).filter(ok));
    upsert(ss.getSheetByName('Scores'), TABS.Scores.cols, (data.scores || []).filter(ok), 'key', true);
    ss.getSheetByName('Summary').getRange('B3').setValue(Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'd MMM yyyy, h:mm:ss a'));
    trim(ss.getSheetByName('Activity'), MAX_ACTIVITY_ROWS);
    trim(ss.getSheetByName('Sessions'), MAX_SESSION_ROWS);
    const props = PropertiesService.getScriptProperties();
    const resend = props.getProperty('resend') === '1';
    if (resend) props.deleteProperty('resend');
    return reply({ ok: true, scores: (data.scores || []).length, version: VERSION, resend: resend });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function toRow(cols, item) {
  return cols.map(c => (item[c[1]] === undefined || item[c[1]] === null) ? '' : item[c[1]]);
}

/** Updates rows whose key matches; new keys go at the top (newestFirst) or the bottom. */
function upsert(sh, cols, items, key, newestFirst) {
  if (!items.length) return;
  const keyCol = cols.findIndex(c => c[1] === key) + 1;
  const last = sh.getLastRow();
  const index = {};
  if (last >= 2) {
    sh.getRange(2, keyCol, last - 1, 1).getValues().forEach((v, i) => {
      const k = keyOf(v[0]);
      if (k && !index[k]) index[k] = i + 2;   // first row with this key wins
    });
  }
  const fresh = [];
  items.forEach(item => {
    const row = toRow(cols, item);
    const at = index[keyOf(item[key])];
    if (at) sh.getRange(at, 1, 1, cols.length).setValues([row]);
    else fresh.push(row);
  });
  if (!fresh.length) return;
  if (newestFirst) {
    fresh.reverse();
    sh.insertRowsBefore(2, fresh.length);
    plainRows(sh, cols, 2, fresh.length);
    sh.getRange(2, 1, fresh.length, cols.length).setValues(fresh);
  } else {
    if (sh.getLastRow() + fresh.length > sh.getMaxRows()) {
      sh.insertRowsAfter(sh.getMaxRows(), fresh.length + 100);
      plainRows(sh, cols, sh.getLastRow() + 1, sh.getMaxRows() - sh.getLastRow());
    }
    sh.getRange(sh.getLastRow() + 1, 1, fresh.length, cols.length).setValues(fresh);
  }
}

function keyOf(v) {
  return String(v === null || v === undefined ? '' : v).trim().toLowerCase();
}

/**
 * Students tab: one row per email, sorted by Student ID. If a student has more than one row
 * (for example from an older version of this script), the row seen most recently is kept.
 */
function tidyStudents(ss) {
  const sh = ss.getSheetByName('Students');
  const cols = TABS.Students.cols;
  const last = sh.getLastRow();
  if (last < 2) return;
  const n = cols.length;
  const emailAt = cols.findIndex(c => c[1] === 'email');
  const seenAt = cols.findIndex(c => c[1] === 'last_seen');
  const rows = sh.getRange(2, 1, last - 1, n).getValues();
  const best = {};
  rows.forEach(r => {
    const k = keyOf(r[emailAt]);
    if (!k) return;
    const t = r[seenAt] instanceof Date ? r[seenAt].getTime() : (Date.parse(r[seenAt]) || 0);
    if (!best[k] || t >= best[k].t) best[k] = { t: t, row: r };
  });
  const joinedAt = cols.findIndex(c => c[1] === 'joined');
  const idAt = cols.findIndex(c => c[1] === 'student_id');
  const when = r => r[joinedAt] instanceof Date ? r[joinedAt].getTime() : (Date.parse(String(r[joinedAt]).replace(' ', 'T')) || 0);
  const keep = Object.keys(best).map(k => best[k].row)
    .sort((a, b) => (when(a) - when(b)) || ((Number(a[idAt]) || 0) - (Number(b[idAt]) || 0)));
  const tidy = keep.length === rows.length && keep.every((r, i) => r === rows[i] && Number(r[0]) === i + 1);
  if (tidy) return;
  keep.forEach((r, i) => { r[0] = i + 1; });   // No. 1, 2, 3 ... in the order they joined
  sh.getRange(2, 1, last - 1, n).clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, n).setValues(keep);
}

/** New rows copy the header's look; give them the normal body look instead. */
function plainRows(sh, cols, start, count) {
  const r = sh.getRange(start, 1, count, cols.length);
  r.setBackground(null).setFontColor('#202124').setFontWeight('normal').setFontSize(10).setFontFamily('Arial')
    .setVerticalAlignment('middle').setWrap(false);
  cols.forEach((c, i) => {
    const cell = sh.getRange(start, i + 1, count, 1);
    cell.setNumberFormat(c[3] || '@').setHorizontalAlignment(c[3] ? 'center' : 'left');
    if (c[1] === 'name') cell.setFontWeight('bold');
    if (c[1] === 'did' || c[1] === 'detail') cell.setWrap(true);
  });
}

function prepend(sh, cols, items) {
  if (!items.length) return;
  const rows = items.map(it => toRow(cols, it)).reverse();   // newest first
  sh.insertRowsBefore(2, rows.length);
  plainRows(sh, cols, 2, rows.length);
  sh.getRange(2, 1, rows.length, cols.length).setValues(rows);
}

function trim(sh, max) {
  const extra = sh.getLastRow() - 1 - max;
  if (extra > 0) sh.deleteRows(max + 2, extra);
}

/** The emails in the "Hidden students" tab. Their rows are never written (test accounts). */
function hiddenEmails(ss) {
  const sh = ss.getSheetByName('Hidden students');
  if (!sh || sh.getLastRow() < 3) return [];
  return sh.getRange(3, 1, sh.getLastRow() - 2, 1).getValues()
    .map(r => keyOf(r[0])).filter(e => e.indexOf('@') > 0);
}

function shownFilter(ss) {
  const hidden = hiddenEmails(ss);
  return item => hidden.indexOf(keyOf(item.email)) < 0;
}

/** Removes the rows of hidden students from every tab (their StudyFlow accounts stay). */
function removeHidden() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hidden = hiddenEmails(ss);
  if (!hidden.length) return;
  ['Students', 'Scores', 'Sessions', 'Activity'].forEach(name => {
    const sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) return;
    const col = TABS[name].cols.findIndex(c => c[1] === 'email') + 1;
    const vals = sh.getRange(2, col, sh.getLastRow() - 1, 1).getValues();
    const gone = i => hidden.indexOf(keyOf(vals[i][0])) >= 0;
    // delete runs of rows from the bottom up, so row numbers stay right
    let i = vals.length - 1;
    while (i >= 0) {
      if (!gone(i)) { i--; continue; }
      let j = i;
      while (j - 1 >= 0 && gone(j - 1)) j--;
      sh.deleteRows(j + 2, i - j + 1);
      i = j - 1;
    }
  });
  tidyStudents(ss);
}

/** True when the sheet was made by an older version of this script. */
function needsUpgrade(ss) {
  const st = ss.getSheetByName('Students');
  return !ss.getSheetByName('Hidden students') || !st || st.getRange(1, 1).getValue() !== 'No.';
}

/** A student deleted their account: remove their rows everywhere. */
function removeStudent(ss, id) {
  [['Students', 'student_id'], ['Sessions', 'student_id'], ['Activity', 'student_id'], ['Scores', 'student_id']].forEach(([name, key]) => {
    const sh = ss.getSheetByName(name);
    const col = TABS[name].cols.findIndex(c => c[1] === key) + 1;
    const last = sh.getLastRow();
    if (last < 2) return;
    const vals = sh.getRange(2, col, last - 1, 1).getValues();
    for (let i = vals.length - 1; i >= 0; i--) {
      if (String(vals[i][0]) === String(id)) sh.deleteRow(i + 2);
    }
  });
}

// ------------------------------------------------------------------ look of the sheet
function onOpen() {
  SpreadsheetApp.getUi().createMenu('StudyFlow')
    .addItem('Set up / tidy the sheet', 'setup')
    .addItem('Remove hidden students now', 'removeHidden')
    .addToUi();
}

/** Creates the tabs and styles them. Safe to run again: data is kept. */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  // ask StudyFlow to send every student and score again on its next update, so nothing is missing
  PropertiesService.getScriptProperties().setProperty('resend', '1');
  ss.setSpreadsheetTimeZone(TZ);
  upgradeStudents(ss);
  buildHidden(ss);
  ['Students', 'Scores', 'Sessions', 'Activity'].forEach(name => styleTab(ss, name));
  buildSummary(ss);
  buildStudentView(ss);
  ORDER.forEach((name, i) => {
    const sh = ss.getSheetByName(name);
    if (sh) { ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); }
  });
  ss.setActiveSheet(ss.getSheetByName('Student View'));
  removeHidden();
  tidyStudents(ss);
  // remove the empty "Sheet1" Google makes for a new spreadsheet
  const blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
}

function styleTab(ss, name) {
  const t = TABS[name];
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  const n = t.cols.length;
  if (sh.getMaxColumns() > n) sh.deleteColumns(n + 1, sh.getMaxColumns() - n);
  if (sh.getMaxColumns() < n) sh.insertColumnsAfter(sh.getMaxColumns(), n - sh.getMaxColumns());
  sh.setTabColor(t.color);

  const head = sh.getRange(1, 1, 1, n);
  head.setValues([t.cols.map(c => c[0])])
    .setBackground(NAVY).setFontColor(WHITE).setFontWeight('bold').setFontSize(10)
    .setVerticalAlignment('middle').setHorizontalAlignment('center').setWrap(true);
  sh.setRowHeight(1, 40);
  sh.setFrozenRows(1);
  sh.setFrozenColumns(t.freezeCols);
  t.cols.forEach((c, i) => {
    sh.setColumnWidth(i + 1, c[2]);
    const body = sh.getRange(2, i + 1, sh.getMaxRows() - 1, 1);
    if (c[3]) body.setNumberFormat(c[3]);
    body.setHorizontalAlignment(c[3] ? 'center' : 'left');
  });
  const all = sh.getRange(1, 1, sh.getMaxRows(), n);
  all.setFontFamily('Arial').setVerticalAlignment('middle');
  sh.getRange(2, 1, sh.getMaxRows() - 1, n).setFontSize(10);

  sh.getBandings().forEach(b => b.remove());
  all.applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, true, false)
    .setHeaderRowColor(NAVY).setFirstRowColor(WHITE).setSecondRowColor(LIGHT);
  if (sh.getFilter()) sh.getFilter().remove();
  all.createFilter();

  const rules = [];
  const colOf = key => t.cols.findIndex(c => c[1] === key) + 1;
  const whole = key => sh.getRange(2, colOf(key), sh.getMaxRows() - 1, 1);
  const text = (key, value, bg, fg) => rules.push(SpreadsheetApp.newConditionalFormatRule()
    .whenTextEqualTo(value).setBackground(bg).setFontColor(fg).setBold(true).setRanges([whole(key)]).build());
  const pct = key => {
    const r = whole(key);
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThanOrEqualTo(0.75)
      .setBackground(GREEN_BG).setFontColor(GREEN).setRanges([r]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberBetween(0.5, 0.7499)
      .setBackground(AMBER_BG).setFontColor(AMBER).setRanges([r]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberLessThan(0.5)
      .setBackground(RED_BG).setFontColor(RED).setRanges([r]).build());
  };
  if (name === 'Students') {
    text('status', 'Online now', GREEN_BG, GREEN);
    text('status', 'Offline', WHITE, GREY);
    ['quiz_avg', 'quiz_last', 'paper_avg', 'plan_rate'].forEach(pct);
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThanOrEqualTo(3)
      .setBackground(GREEN_BG).setFontColor(GREEN).setBold(true).setRanges([whole('streak')]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThanOrEqualTo(1)
      .setFontColor(RED).setBold(true).setRanges([whole('tasks_missed'), whole('mistakes_open')]).build());
    sh.getRange(2, colOf('name'), sh.getMaxRows() - 1, 1).setFontWeight('bold');
  } else if (name === 'Sessions') {
    text('status', 'Online now', GREEN_BG, GREEN);
    text('status', 'Signed out', LIGHT, NAVY);
    text('status', 'Closed the app', WHITE, GREY);
    text('status', 'Signed in again', WHITE, GREY);
    sh.getRange(2, colOf('did'), sh.getMaxRows() - 1, 1).setWrap(true);
    sh.getRange(2, colOf('name'), sh.getMaxRows() - 1, 1).setFontWeight('bold');
  } else if (name === 'Scores') {
    pct('pct');
    text('type', 'Quiz', '#e8f0fe', '#174ea6');
    text('type', 'Past paper', '#f3e8fd', '#681da8');
    text('type', 'Practice paper', '#e6f4ea', '#137333');
    text('note', 'Ran out of time', RED_BG, RED);
    sh.getRange(2, colOf('name'), sh.getMaxRows() - 1, 1).setFontWeight('bold');
    sh.getRange(2, colOf('pct'), sh.getMaxRows() - 1, 1).setFontWeight('bold');
  } else if (name === 'Activity') {
    text('what', 'Signed in', GREEN_BG, GREEN);
    text('what', 'Opened the app', GREEN_BG, GREEN);
    text('what', 'Signed out', LIGHT, NAVY);
    text('what', 'Quiz', '#e8f0fe', '#174ea6');
    text('what', 'Past paper', '#f3e8fd', '#681da8');
    text('what', 'Practice paper marks', '#e6f4ea', '#137333');
    text('what', 'Study timer', AMBER_BG, AMBER);
    text('what', 'Logged study time', AMBER_BG, AMBER);
    text('what', 'Finished a plan task', GREEN_BG, GREEN);
    text('what', 'Skipped a plan task', RED_BG, RED);
    sh.getRange(2, colOf('detail'), sh.getMaxRows() - 1, 1).setWrap(true);
  }
  sh.setConditionalFormatRules(rules);
}

function buildSummary(ss) {
  let sh = ss.getSheetByName('Summary');
  if (!sh) sh = ss.insertSheet('Summary', 0);
  ss.setActiveSheet(sh);
  ss.moveActiveSheet(1);
  sh.clear();
  sh.getBandings().forEach(b => b.remove());
  sh.setTabColor(NAVY);
  sh.setHiddenGridlines(true);
  if (sh.getMaxColumns() < 8) sh.insertColumnsAfter(sh.getMaxColumns(), 8 - sh.getMaxColumns());
  [24, 190, 110, 125, 190, 110, 110, 170].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.getRange('A:H').setFontFamily('Arial').setVerticalAlignment('middle');

  sh.getRange('B1:H1').merge().setValue('StudyFlow  ·  Live student dashboard')
    .setFontSize(20).setFontWeight('bold').setFontColor(WHITE).setBackground(NAVY);
  sh.setRowHeight(1, 52);
  sh.getRange('A1').setBackground(NAVY);
  sh.getRange('B2:H2').merge().setValue('Updates by itself whenever a student signs in, studies or signs out. Times are India time.')
    .setFontColor(GREY).setFontStyle('italic');
  sh.getRange('B3').setValue('').setFontColor(GREEN).setFontWeight('bold');
  sh.getRange('C3').setValue('← last update from StudyFlow   ·   sheet code ' + VERSION).setFontColor(GREY).setFontSize(9);

  const cards = [
    ['Students', '=COUNTA(Students!A2:A)', '0'],
    ['Online now', '=COUNTIF(Students!E2:E,"Online now")', '0'],
    ['Active today', '=COUNTIF(Students!F2:F,">="&TODAY())', '0'],
    ['Active in last 7 days', '=COUNTIF(Students!F2:F,">="&(TODAY()-6))', '0'],
    ['Sessions today', '=COUNTIF(Sessions!G2:G,">="&TODAY())', '0'],
    ['Study hours (last 7 days)', '=SUM(Students!K2:K)/60', '0.0'],
    ['Average quiz score', '=IFERROR(AVERAGE(Students!O2:O),"–")', '0%'],
    ['Average past paper score', '=IFERROR(AVERAGE(Students!R2:R),"–")', '0%'],
    ['Quizzes taken (all time)', '=SUM(Students!N2:N)', '0'],
    ['Past papers done (all time)', '=SUM(Students!Q2:Q)', '0'],
    ['Practice papers done (all time)', '=SUM(Students!S2:S)', '0'],
    ['Average practice paper score', '=IFERROR(AVERAGE(Students!T2:T),"–")', '0%'],
  ];
  cards.forEach((c, i) => {
    const row = 5 + Math.floor(i / 2) * 2;
    const col = i % 2 === 0 ? 2 : 5;
    sh.getRange(row, col).setValue(c[0]).setFontColor(GREY).setFontSize(10).setBackground(LIGHT);
    sh.getRange(row, col + 1).setFormula(c[1]).setNumberFormat(c[2]).setFontSize(18).setFontWeight('bold')
      .setFontColor(NAVY).setBackground(LIGHT).setHorizontalAlignment('center');
    sh.getRange(row, col, 1, 2).setBorder(true, true, true, true, false, false, '#c5cfe6', SpreadsheetApp.BorderStyle.SOLID);
    sh.setRowHeight(row, 38);
  });
  sh.getRange('F5').setFontColor(GREEN);

  const tableHead = (row, title, heads) => {
    sh.getRange(row, 2, 1, 7).merge().setValue(title).setFontSize(13).setFontWeight('bold').setFontColor(NAVY);
    sh.getRange(row + 1, 2, 1, heads.length).setValues([heads])
      .setBackground(NAVY).setFontColor(WHITE).setFontWeight('bold').setHorizontalAlignment('center');
  };
  tableHead(16, 'Top 10 students this week (by study time)',
    ['Name', 'Class', 'Study min (7 days)', 'Days in a row', 'Avg quiz', 'Avg paper', 'Last seen']);
  sh.getRange('B18').setFormula(
    '=IFERROR(QUERY(Students!A2:AF,"select B, D, K, M, O, R, F where B is not null order by K desc limit 10",0),"No students yet")');
  sh.getRange('D18:E27').setNumberFormat('0').setHorizontalAlignment('center');
  sh.getRange('F18:G27').setNumberFormat('0%').setHorizontalAlignment('center');
  sh.getRange('H18:H27').setNumberFormat(DT);

  tableHead(30, 'Students who have gone quiet (not seen for 3+ days)',
    ['Name', 'Class', 'Last seen', 'Avg quiz', 'Email']);
  sh.getRange('B32').setFormula(
    '=IFERROR(QUERY(Students!A2:AF,"select B, D, F, O, C where B is not null and F < date \'"&TEXT(TODAY()-3,"yyyy-mm-dd")&"\' order by F",0),"Everyone has been active recently")');
  sh.getRange('D32:D200').setNumberFormat(DT);
  sh.getRange('E32:E200').setNumberFormat('0%').setHorizontalAlignment('center');

  const pr = sh.getRange('F18:G27');
  sh.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThanOrEqualTo(0.75).setFontColor(GREEN).setBold(true).setRanges([pr]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenNumberLessThan(0.5).setFontColor(RED).setBold(true).setRanges([pr]).build(),
  ]);
  sh.setFrozenRows(3);
}

/** Emails kept out of the sheet. Replaces the old "Show only" tab (which listed who to show). */
function buildHidden(ss) {
  const old = ss.getSheetByName('Show only');
  if (old) ss.deleteSheet(old);
  if (ss.getSheetByName('Hidden students')) return;
  const sh = ss.insertSheet('Hidden students');
  sh.setTabColor(GREY);
  sh.setColumnWidth(1, 320);
  sh.getRange('A1').setValue('Students listed here are kept out of the sheet (test accounts). Everyone else, including new ' +
    'students who sign up later, shows up by themselves. Add or remove emails below, one per cell, then use ' +
    'StudyFlow > Remove hidden students now. Their StudyFlow accounts are not affected.')
    .setWrap(true).setFontColor(GREY).setFontStyle('italic');
  sh.setRowHeight(1, 75);
  sh.getRange('A2').setValue('Hidden email').setBackground(NAVY).setFontColor(WHITE).setFontWeight('bold');
  if (START_HIDDEN.length) sh.getRange(3, 1, START_HIDDEN.length, 1).setValues(START_HIDDEN.map(e => [e]));
  sh.getRange('A:A').setFontFamily('Arial');
  sh.setFrozenRows(2);
}

/** Older sheets had other Students columns: empty it; StudyFlow then sends every student again. */
function upgradeStudents(ss) {
  const sh = ss.getSheetByName('Students');
  if (!sh || sh.getRange(1, 1).getValue() === 'No.') return;
  if (sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getMaxColumns()).clearContent();
}

/** One student at a time: pick an email in C3 and everything below shows only that student. */
function buildStudentView(ss) {
  let sh = ss.getSheetByName('Student View');
  const keep = sh ? sh.getRange('C3').getValue() : '';
  if (!sh) sh = ss.insertSheet('Student View');
  sh.clear();
  sh.getBandings().forEach(b => b.remove());
  sh.clearConditionalFormatRules();
  sh.getRange('A1:K1000').breakApart().clearDataValidations();
  sh.setTabColor('#d93025');
  sh.setHiddenGridlines(true);
  if (sh.getMaxColumns() < 11) sh.insertColumnsAfter(sh.getMaxColumns(), 11 - sh.getMaxColumns());
  [20, 165, 175, 150, 175, 110, 165, 90, 120, 260, 20].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.getRange('A:K').setFontFamily('Arial').setVerticalAlignment('middle');

  sh.getRange('A1:K1').setBackground(NAVY);
  sh.getRange('B1:J1').merge().setValue('Student View').setFontSize(20).setFontWeight('bold').setFontColor(WHITE);
  sh.setRowHeight(1, 50);
  sh.getRange('B2:J2').merge().setValue('Pick a student in the yellow box. Everything below shows only that student.')
    .setFontColor(GREY).setFontStyle('italic');
  sh.getRange('B3').setValue('Student (email) ▸').setFontWeight('bold').setHorizontalAlignment('right');
  const pick = sh.getRange('C3');
  pick.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(ss.getSheetByName('Students').getRange('C2:C'), true).setAllowInvalid(false).build());
  pick.setBackground('#fff2cc').setFontWeight('bold').setBorder(true, true, true, true, false, false, AMBER, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  const first = ss.getSheetByName('Students').getRange('C2').getValue();
  pick.setValue(keep || first || '');
  sh.getRange('D3:F3').merge().setFormula('=IFERROR(INDEX(Students!B:B, MATCH($C$3, Students!C:C, 0)), "")')
    .setFontSize(16).setFontWeight('bold').setFontColor(NAVY);
  sh.setRowHeight(3, 34);

  const val = header => `=IFERROR(INDEX(Students!$A:$AF, MATCH($C$3, Students!$C:$C, 0), MATCH("${header}", Students!$1:$1, 0)), "")`;
  const left = [['Class', ''], ['Status', ''], ['Last seen', DT], ['Joined', DT], ['Visits', '0'], ['Hours in app', '0.0'],
                ['Study min today', '0'], ['Study min (7 days)', '0'], ['Study hours (all)', '0.0'], ['Days in a row', '0'],
                ['Plan kept', '0%'], ['Tasks missed', '0']];
  const right = [['Quizzes', '0'], ['Avg quiz', '0%'], ['Past papers', '0'], ['Avg paper', '0%'], ['Practice papers', '0'],
                 ['Avg practice', '0%'], ['Latest score', ''], ['Weakest subject', ''], ['Strongest subject', ''],
                 ['Next exam', ''], ['Mistakes to fix', '0'], ['Flashcards reviewed', '0']];
  sh.getRange('B5:E5').setBackground(NAVY);
  sh.getRange('B5').setValue('Activity').setFontWeight('bold').setFontColor(WHITE);
  sh.getRange('D5').setValue('Scores').setFontWeight('bold').setFontColor(WHITE);
  [[left, 2], [right, 4]].forEach(([items, col]) => {
    items.forEach((it, i) => {
      const r = 6 + i;
      sh.getRange(r, col).setValue(it[0]).setFontColor(GREY).setBackground(i % 2 ? WHITE : LIGHT);
      const cell = sh.getRange(r, col + 1).setFormula(val(it[0])).setFontWeight('bold').setFontColor(NAVY)
        .setBackground(i % 2 ? WHITE : LIGHT).setHorizontalAlignment('left');
      if (it[1]) cell.setNumberFormat(it[1]);
    });
  });
  sh.getRange('E12:E12').setWrap(true);

  // average by subject (from the Scores tab)
  sh.getRange('B19:E19').merge().setValue('Average score by subject').setFontSize(13).setFontWeight('bold').setFontColor(NAVY);
  sh.getRange('B20').setFormula(
    '=IFERROR(QUERY(Scores!A2:L,"select F, count(J), avg(J), max(J) where lower(C) = \'"&LOWER($C$3)&"\' group by F order by avg(J) ' +
    'label F \'Subject\', count(J) \'Tests\', avg(J) \'Average\', max(J) \'Best\'",0),"No scores yet")');
  sh.getRange('B20:E20').setBackground(NAVY).setFontColor(WHITE).setFontWeight('bold');
  sh.getRange('D21:E34').setNumberFormat('0%').setHorizontalAlignment('center');
  sh.getRange('C21:C34').setHorizontalAlignment('center');

  // last 12 visits
  sh.getRange('G19:J19').merge().setValue('Recent sessions').setFontSize(13).setFontWeight('bold').setFontColor(NAVY);
  sh.getRange('G20:J20').setValues([['Started', 'Minutes', 'Status', 'What they did']])
    .setBackground(NAVY).setFontColor(WHITE).setFontWeight('bold');
  sh.getRange('G21').setFormula('=IFERROR(ARRAY_CONSTRAIN(FILTER({Sessions!G2:G, Sessions!J2:J, Sessions!K2:K, Sessions!N2:N}, ' +
    'LOWER(Sessions!D2:D) = LOWER($C$3)), 12, 4), "No sessions yet")');
  sh.getRange('G21:G33').setNumberFormat(DT);
  sh.getRange('H21:H33').setNumberFormat('0').setHorizontalAlignment('center');
  sh.getRange('J21:J33').setWrap(true);

  // every score, newest first
  sh.getRange('B36:J36').merge().setValue('All scores (newest first)').setFontSize(13).setFontWeight('bold').setFontColor(NAVY);
  sh.getRange('B37:J37').setValues([['Date', 'Type', 'Subject', 'Paper / chapter', 'Marks', 'Out of', 'Score', 'Minutes', 'Note']])
    .setBackground(NAVY).setFontColor(WHITE).setFontWeight('bold');
  sh.getRange('B38').setFormula('=IFERROR(FILTER({Scores!A2:A, Scores!E2:E, Scores!F2:F, Scores!G2:G, Scores!H2:H, ' +
    'Scores!I2:I, Scores!J2:J, Scores!K2:K, Scores!L2:L}, LOWER(Scores!C2:C) = LOWER($C$3)), "No scores yet")');
  sh.getRange('B38:B1000').setNumberFormat(DT);
  sh.getRange('F38:G1000').setNumberFormat('0.##').setHorizontalAlignment('center');
  sh.getRange('H38:H1000').setNumberFormat('0%').setHorizontalAlignment('center').setFontWeight('bold');
  sh.getRange('I38:I1000').setNumberFormat('0').setHorizontalAlignment('center');

  const rule = (r, lo, hi, bg, fg) => SpreadsheetApp.newConditionalFormatRule().whenNumberBetween(lo, hi)
    .setBackground(bg).setFontColor(fg).setRanges(r).build();
  const pctCells = [sh.getRange('H38:H1000'), sh.getRange('D21:E34'), sh.getRange('E7'), sh.getRange('E9'),
                    sh.getRange('E11'), sh.getRange('C16')];
  sh.setConditionalFormatRules([
    rule(pctCells, 0.75, 10, GREEN_BG, GREEN), rule(pctCells, 0.5, 0.7499, AMBER_BG, AMBER), rule(pctCells, 0, 0.4999, RED_BG, RED),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Online now').setBackground(GREEN_BG).setFontColor(GREEN)
      .setRanges([sh.getRange('C7')]).build(),
  ]);
  sh.setFrozenRows(3);
}

/** Run this once from the editor to see test rows appear (then delete them). */
function testWrite() {
  const now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
  doPost({ postData: { contents: JSON.stringify({
    secret: SECRET,
    students: [{ student_id: 999999, name: 'Test Student', email: 'test@example.com', class: '10', status: 'Online now',
                 last_seen: now, joined: now, visits: 1, quizzes: 1, quiz_avg: 0.8, updated: now }],
    sessions: [{ visit: 'TEST', student_id: 999999, name: 'Test Student', email: 'test@example.com', class: '10',
                 how: 'Signed in', start: now, last_seen: now, minutes: 0, status: 'Online now', actions: 1, did: 'Quiz' }],
    activity: [{ time: now, student_id: 999999, name: 'Test Student', email: 'test@example.com', what: 'Quiz',
                 detail: 'Physics - Force: 8/10 (80%)', visit: 'TEST' }],
  }) } });
}
