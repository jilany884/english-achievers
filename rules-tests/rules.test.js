// Security tests for firestore.rules (run in the Firestore emulator by GitHub Actions).
// Each test says what must be ALLOWED (assertSucceeds) or BLOCKED (assertFails).
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, increment, deleteField, collection, query, where, getDocs } from 'firebase/firestore';

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'ea-rules-test',
    firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(async () => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const put = (p, d) => setDoc(doc(db, p), d);
    await put('users/a1', { role: 'admin', status: 'active', name: 'Admin' });
    await put('admins/a1', { note: 'owner' });
    await put('users/a2', { role: 'admin', status: 'active', name: 'Not in admins list' });
    await put('users/t1', { role: 'teacher', status: 'active', name: 'Teacher', assignedBatches: ['b1'] });
    await put('users/s1', { role: 'student', status: 'active', name: 'Student One', batchId: 'b1', batchName: 'B1' });
    await put('users/s2', { role: 'student', status: 'active', name: 'Student Two', batchId: 'b2', batchName: 'B2' });
    await put('users/p1', { role: 'student', status: 'pending', name: 'Pending', batchId: null, batchName: null });
    await put('users/w1', { role: 'student', status: 'active', name: 'Walk In', batchId: 'bw', batchName: 'Walk-in', mockCredits: 1 });
    await put('batches/b1', { name: 'B1', ieltsModule: 'academic' });
    await put('batches/b2', { name: 'B2', ieltsModule: 'academic', quota: { listening: 1 } });
    await put('batches/bw', { name: 'Walk-in', ieltsModule: 'academic', mockOnly: true });
    for (const id of ['L1', 'L2', 'L3', 'L4']) {
      await put('practiceItems/' + id, { skill: 'listening', title: id, batchIds: ['ALL'] });
    }
    await put('practiceItems/C1', { skill: 'listening', title: 'Cambridge 18 Test 1', batchIds: ['ALL'], cambridgeBook: 18, cambridgeTest: 1 });
    await put('classNotes/n1', { batchId: 'b1', text: 'note' });
    await put('classNotes/n2', { batchId: 'b2', text: 'other batch' });
    await put('classChanges/c2', { batchId: 'b2', type: 'cancel' });
  });
});

const verified = (uid) => env.authenticatedContext(uid, { email_verified: true }).firestore();
const as = (uid) => env.authenticatedContext(uid).firestore();

function attempt(uid, pid, batchId = 'b1') {
  return {
    practiceId: pid, practiceTitle: pid, skill: 'listening', task: 'listening',
    batchId, batchName: 'B', studentId: uid, studentName: 'S', studentEmail: 's@x.com',
    answerText: '{}', wordCount: 1, timeSpentSeconds: 60, status: 'submitted', submittedAt: serverTimestamp(),
  };
}
function submit(db, uid, pid, { batchId = 'b1', id = pid + '_' + uid, bump = 1 } = {}) {
  const b = writeBatch(db);
  b.set(doc(db, 'practiceAttempts', id), attempt(uid, pid, batchId));
  if (bump) b.set(doc(db, 'testUsage', uid), { listening: increment(bump) }, { merge: true });
  return b.commit();
}
function registration(uid, sessionId) {
  return {
    sessionId, sessionTitle: 'Mock', examDate: '2026-12-20', startTime: '10:00', speakingDate: '2026-12-20',
    studentId: uid, studentName: 'W', studentEmail: 'w@x.com', batchId: 'bw', batchName: 'Walk-in',
    course: 'academic', slotId: 'x', slotTime: '2:00 PM', speakingExaminerId: '', speakingExaminerName: '',
    stage: 'registered', createdAt: serverTimestamp(),
  };
}
function register(db, uid, sessionId) {
  const b = writeBatch(db);
  b.set(doc(db, 'mockResults', sessionId + '_' + uid), registration(uid, sessionId));
  b.set(doc(db, 'testUsage', uid), { mock: increment(1) }, { merge: true });
  return b.commit();
}

// ---------------- sign up ----------------
const newStudent = { name: 'New', email: 'n@x.com', role: 'student', status: 'pending', batchId: null, batchName: null, ieltsModule: 'academic', emailVerified: true };

test('sign up: a verified user can create a pending student profile', async () => {
  await assertSucceeds(setDoc(doc(verified('n1'), 'users/n1'), newStudent));
});
test('sign up: cannot make yourself admin / teacher / active, or add extra powers', async () => {
  await assertFails(setDoc(doc(verified('n1'), 'users/n1'), { ...newStudent, role: 'admin' }));
  await assertFails(setDoc(doc(verified('n1'), 'users/n1'), { ...newStudent, role: 'teacher' }));
  await assertFails(setDoc(doc(verified('n1'), 'users/n1'), { ...newStudent, status: 'active' }));
  await assertFails(setDoc(doc(verified('n1'), 'users/n1'), { ...newStudent, mockCredits: 99 }));
  await assertFails(setDoc(doc(verified('n1'), 'users/n1'), { ...newStudent, assignedBatches: ['b1'] }));
});
test('sign up: email must be verified; no script in the name', async () => {
  await assertFails(setDoc(doc(as('n1'), 'users/n1'), newStudent));
  await assertFails(setDoc(doc(verified('n1'), 'users/n1'), { ...newStudent, name: '<img src=x onerror=alert(1)>' }));
});

// ---------------- admin ----------------
test('admin: role "admin" alone is not enough – must also be in the admins list', async () => {
  await assertSucceeds(updateDoc(doc(as('a1'), 'batches/b1'), { name: 'B1 new' }));
  await assertFails(updateDoc(doc(as('a2'), 'batches/b1'), { name: 'hacked' }));
});
test('admin list: nobody can write it from the app; only your own entry can be read', async () => {
  await assertFails(setDoc(doc(as('a1'), 'admins/a2'), { note: 'x' }));
  await assertFails(setDoc(doc(as('s1'), 'admins/s1'), { note: 'x' }));
  await assertSucceeds(getDoc(doc(as('a1'), 'admins/a1')));
  await assertFails(getDoc(doc(as('s1'), 'admins/a1')));
});

// ---------------- profiles ----------------
test('student: can read own profile, not another student', async () => {
  await assertSucceeds(getDoc(doc(as('s1'), 'users/s1')));
  await assertFails(getDoc(doc(as('s1'), 'users/s2')));
});
test('student: cannot change own role, status, batch or test credits', async () => {
  await assertFails(updateDoc(doc(as('s1'), 'users/s1'), { role: 'admin' }));
  await assertFails(updateDoc(doc(as('s1'), 'users/s1'), { status: 'active', batchId: 'b2' }));
  await assertFails(updateDoc(doc(as('s1'), 'users/s1'), { mockCredits: 50 }));
});
test('student: can edit own name, but not with < >', async () => {
  await assertSucceeds(updateDoc(doc(as('s1'), 'users/s1'), { name: 'Student Uno' }));
  await assertFails(updateDoc(doc(as('s1'), 'users/s1'), { name: '<script>x</script>' }));
});
test('teacher: sees students of own batch only', async () => {
  await assertSucceeds(getDoc(doc(as('t1'), 'users/s1')));
  await assertFails(getDoc(doc(as('t1'), 'users/s2')));
});
test('pending account cannot read class notes; active student can', async () => {
  await assertFails(getDoc(doc(as('p1'), 'classNotes/n1')));
  await assertSucceeds(getDoc(doc(as('s1'), 'classNotes/n1')));
});

test('teacher: can edit own batch class notes, not another batch (cannot move them over)', async () => {
  await assertSucceeds(updateDoc(doc(as('t1'), 'classNotes/n1'), { text: 'edited' }));
  await assertFails(updateDoc(doc(as('t1'), 'classNotes/n2'), { batchId: 'b1', text: 'taken' }));
  await assertFails(updateDoc(doc(as('t1'), 'classChanges/c2'), { batchId: 'b1' }));
  await assertFails(updateDoc(doc(as('t1'), 'classNotes/n1'), { batchId: 'b2' }));
});

// ---------------- practice tests ----------------
test('practice: first attempt is allowed', async () => {
  await assertSucceeds(submit(as('s1'), 's1', 'L1'));
});
test('practice: the same test cannot be submitted twice', async () => {
  await assertSucceeds(submit(as('s1'), 's1', 'L1'));
  await assertFails(submit(as('s1'), 's1', 'L1'));
});
test('practice: must use the fixed name and add 1 to the counter', async () => {
  await assertFails(submit(as('s1'), 's1', 'L1', { id: 'random123' }));
  await assertFails(submit(as('s1'), 's1', 'L1', { bump: 0 }));
  await assertFails(submit(as('s1'), 's1', 'L1', { bump: 2 }));
});
test('practice: default limit 3 Listening tests per student', async () => {
  await assertSucceeds(submit(as('s1'), 's1', 'L1'));
  await assertSucceeds(submit(as('s1'), 's1', 'L2'));
  await assertSucceeds(submit(as('s1'), 's1', 'L3'));
  await assertFails(submit(as('s1'), 's1', 'L4'));
});
test('practice: batch limit set by admin (B2 = 1 Listening)', async () => {
  await assertSucceeds(submit(as('s2'), 's2', 'L1', { batchId: 'b2' }));
  await assertFails(submit(as('s2'), 's2', 'L2', { batchId: 'b2' }));
});
test('practice: cannot submit for another student', async () => {
  await assertFails(submit(as('s1'), 's2', 'L1', { batchId: 'b2' }));
});

// ---------------- counters ----------------
test('counter: a student cannot lower or jump the counter; admin can reset it', async () => {
  await assertSucceeds(submit(as('s1'), 's1', 'L1'));
  await assertFails(setDoc(doc(as('s1'), 'testUsage/s1'), { listening: 0 }));
  await assertFails(updateDoc(doc(as('s1'), 'testUsage/s1'), { listening: 5 }));
  await assertFails(getDoc(doc(as('s2'), 'testUsage/s1')));
  await assertSucceeds(setDoc(doc(as('a1'), 'testUsage/s1'), { listening: 0, reading: 0, writing: 0, speaking: 0, mock: 0 }));
});

// ---------------- mock tests ----------------
test('mock: walk-in with 1 bought mock can register once, not twice', async () => {
  await assertSucceeds(register(as('w1'), 'w1', 'm1'));
  await assertFails(register(as('w1'), 'w1', 'm2'));
});
test('mock: cancelling gives the mock back, so the student can register again', async () => {
  await assertSucceeds(register(as('w1'), 'w1', 'm1'));
  const db = as('w1');
  const b = writeBatch(db);
  b.delete(doc(db, 'mockResults', 'm1_w1'));
  b.set(doc(db, 'testUsage', 'w1'), { mock: increment(-1), lastCancel: 'm1_w1' }, { merge: true });
  await assertSucceeds(b.commit());
  await assertSucceeds(register(as('w1'), 'w1', 'm2'));
});
test('mock: cannot take a mock back without really cancelling', async () => {
  await assertSucceeds(register(as('w1'), 'w1', 'm1'));
  await assertFails(setDoc(doc(as('w1'), 'testUsage/w1'), { mock: increment(-1), lastCancel: 'm1_w1' }, { merge: true }));
});
test('mock: registration without the counter is blocked', async () => {
  await assertFails(setDoc(doc(as('w1'), 'mockResults/m1_w1'), registration('w1', 'm1')));
});

// ---------------- Cambridge IELTS: any number of tries, no test limit ----------------
test('cambridge: a student can take a Cambridge test many times without using the limit', async () => {
  const db = as('s2');                                   // batch b2 has a limit of 1 listening test
  await assertSucceeds(submit(db, 's2', 'C1', { batchId: 'b2', bump: 0 }));
  await assertSucceeds(submit(db, 's2', 'C1', { batchId: 'b2', bump: 0, id: 'C1_s2_1766100000000' }));
  await assertSucceeds(submit(db, 's2', 'C1', { batchId: 'b2', bump: 0, id: 'C1_s2_1766100000001' }));
  await assertSucceeds(submit(db, 's2', 'L1', { batchId: 'b2' }));   // the normal limit still works
  await assertFails(submit(db, 's2', 'L2', { batchId: 'b2' }));
});
test('cambridge: retakes only for Cambridge tests, own name only', async () => {
  const db = as('s1');
  await assertFails(submit(db, 's1', 'L1', { bump: 0 }));                          // normal test needs the counter
  await assertFails(submit(db, 's1', 'L1', { id: 'L1_s1_1766100000000' }));        // normal test: one try only
  await assertFails(submit(db, 's1', 'C1', { bump: 0, id: 'C1_s2_1766100000000' })); // someone else's name
  await assertFails(submit(db, 's1', 'C1', { bump: 0, id: 'C1_s1_abc' }));
});

// ---------------- Bug reports: the screenshot must be a real picture ----------------
test('bug report: only a real picture can be sent as the screenshot', async () => {
  const db = as('s1');
  const rep = (id, screenshot) => setDoc(doc(db, 'betaReports/' + id), { reporterId: 's1', status: 'open', message: 'Button broken', screenshot });
  await assertSucceeds(rep('r1', ''));
  await assertSucceeds(rep('r2', 'data:image/jpeg;base64,' + 'A'.repeat(600000)));   // a big real photo
  await assertFails(rep('r3', 'x" onerror="alert(1)'));
  await assertFails(rep('r4', 'data:image/jpeg;base64,AAAA"><script>'));
  await assertFails(rep('r5', 'javascript:alert(1)'));
});

// ---------------- Complain & Feedback ----------------
test('complaints: sender and Admin read, teachers never; only real fields', async () => {
  const c = (extra = {}) => ({ uid: 's1', name: 'Student One', role: 'student', batch: 'B1', hideName: false, kind: 'complain',
    topic: 'class', message: 'Class started late', stars: 0, status: 'new', reply: '', createdAt: serverTimestamp(), ...extra });
  const s1 = as('s1');
  await assertSucceeds(setDoc(doc(s1, 'complaints/c1'), c()));
  await assertSucceeds(setDoc(doc(s1, 'complaints/c2'), c({ name: '', batch: '', hideName: true })));
  await assertSucceeds(setDoc(doc(s1, 'complaints/c3'), c({ kind: 'feedback', stars: 5, message: '' })));
  await assertSucceeds(setDoc(doc(as('t1'), 'complaints/c4'), c({ uid: 't1', role: 'teacher', name: 'Teacher', batch: '' })));
  await assertFails(setDoc(doc(s1, 'complaints/x1'), c({ uid: 's2' })));                 // someone else
  await assertFails(setDoc(doc(s1, 'complaints/x2'), c({ hideName: true })));           // hidden but name sent
  await assertFails(setDoc(doc(s1, 'complaints/x3'), c({ status: 'solved' })));
  await assertFails(setDoc(doc(s1, 'complaints/x4'), c({ reply: 'ok' })));
  await assertFails(setDoc(doc(s1, 'complaints/x5'), c({ kind: 'feedback', stars: 0 })));
  await assertFails(setDoc(doc(s1, 'complaints/x6'), c({ role: 'teacher' })));
  await assertFails(setDoc(doc(s1, 'complaints/x7'), c({ extra: 1 })));
  await assertFails(setDoc(doc(as('p1'), 'complaints/x8'), c({ uid: 'p1' })));          // not approved
  await assertSucceeds(getDoc(doc(s1, 'complaints/c1')));
  await assertFails(getDoc(doc(as('s2'), 'complaints/c1')));
  await assertFails(getDoc(doc(as('t1'), 'complaints/c1')));
  await assertFails(updateDoc(doc(s1, 'complaints/c1'), { status: 'solved' }));
  await assertSucceeds(getDoc(doc(as('a1'), 'complaints/c1')));
  await assertSucceeds(updateDoc(doc(as('a1'), 'complaints/c1'), { status: 'solved', reply: 'Fixed' }));
  await assertFails(deleteDoc(doc(as('t1'), 'complaints/c4')));
  await assertSucceeds(deleteDoc(doc(as('a1'), 'complaints/c4')));
});

// ---------------- Pop-ups & offers ----------------
async function seedPromo(extra = {}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'promos/m1'), { service: 'mock', title: 'Mock', active: true,
      cap: { s0: 2, s1: 0 }, taken: {}, ...extra });
  });
}
const promoReq = (uid, extra = {}) => ({ promoId: 'm1', uid, name: 'S', phone: '017', userStatus: 'active', batchName: 'B1',
  service: 'mock', title: 'Mock', seat: 's0', slot: '9 AM', choice: 'full', module: '', state: 'new', createdAt: serverTimestamp(), ...extra });
function bookPromo(db, uid, extra = {}, bump = 1, seat) {
  const r = promoReq(uid, extra);
  const b = writeBatch(db);
  b.set(doc(db, 'promoRequests', 'm1_' + uid), r);
  if (bump) b.update(doc(db, 'promos', 'm1'), { ['taken.' + (seat || r.seat)]: increment(bump) });
  return b.commit();
}
test('promos: Admin makes them, everyone signed in reads, students cannot change', async () => {
  const p = { service: 'batch', title: 'Jan batch', active: true, cap: { all: 20 }, taken: {} };
  await assertSucceeds(setDoc(doc(as('a1'), 'promos/p1'), p));
  await assertFails(setDoc(doc(as('a1'), 'promos/p2'), { ...p, taken: { all: 5 } }));
  await assertFails(setDoc(doc(as('s1'), 'promos/p3'), p));
  await assertFails(setDoc(doc(as('t1'), 'promos/p3'), p));
  await assertSucceeds(getDoc(doc(as('s1'), 'promos/p1')));
  await assertSucceeds(getDoc(doc(as('p1'), 'promos/p1')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'promos/p1')));
  await assertFails(updateDoc(doc(as('s1'), 'promos/p1'), { title: 'x' }));
  await assertFails(updateDoc(doc(as('s1'), 'promos/p1'), { 'taken.all': increment(1) }));   // no request with it
  await assertSucceeds(updateDoc(doc(as('a1'), 'promos/p1'), { active: false, 'taken.all': 3 }));
  await assertFails(deleteDoc(doc(as('s1'), 'promos/p1')));
  await assertSucceeds(deleteDoc(doc(as('a1'), 'promos/p1')));
});

test('promo requests: one per student, takes one seat, never over the seats', async () => {
  await seedPromo();
  await assertFails(bookPromo(as('s1'), 's1', {}, 0));                 // request without taking the seat
  await assertFails(bookPromo(as('s1'), 's1', {}, 2));                 // two seats
  await assertFails(bookPromo(as('s1'), 's1', { seat: 's0' }, 1, 's1')); // seat of another slot
  await assertFails(bookPromo(as('s1'), 's1', { uid: 's2' }));          // someone else
  await assertFails(bookPromo(as('s1'), 's1', { state: 'done' }));
  await assertFails(bookPromo(as('s1'), 's1', { service: 'batch' }));
  await assertFails(bookPromo(as('s1'), 's1', { userStatus: 'pending' }));
  await assertFails(bookPromo(as('s1'), 's1', { extra: 1 }));
  await assertSucceeds(bookPromo(as('s1'), 's1'));
  await assertFails(bookPromo(as('s1'), 's1'));                         // second time
  await assertSucceeds(bookPromo(as('p1'), 'p1', { userStatus: 'pending' }));   // new sign-up
  await assertFails(bookPromo(as('s2'), 's2'));                         // 2 of 2 seats taken
  await assertSucceeds(bookPromo(as('s2'), 's2', { seat: 's1' }));      // s1 has no limit
  await assertFails(bookPromo(as('t1'), 't1'));                         // teachers never
  await assertSucceeds(getDoc(doc(as('s1'), 'promoRequests/m1_s1')));
  await assertFails(getDoc(doc(as('s2'), 'promoRequests/m1_s1')));
  await assertFails(updateDoc(doc(as('s1'), 'promoRequests/m1_s1'), { state: 'done' }));
  await assertFails(deleteDoc(doc(as('s1'), 'promoRequests/m1_s1')));
  await assertSucceeds(updateDoc(doc(as('a1'), 'promoRequests/m1_s1'), { state: 'called' }));
  await assertSucceeds(deleteDoc(doc(as('a1'), 'promoRequests/m1_s1')));
});

test('promo requests: a paused pop-up takes no requests', async () => {
  await seedPromo({ active: false });
  await assertFails(bookPromo(as('s1'), 's1'));
});

test('promo views and posters', async () => {
  await seedPromo();
  const v = (uid, tapped) => ({ promoId: 'm1', uid, tapped, at: serverTimestamp() });
  const s1 = as('s1');
  await assertSucceeds(setDoc(doc(s1, 'promoViews/m1_s1'), v('s1', false)));
  await assertSucceeds(setDoc(doc(s1, 'promoViews/m1_s1'), v('s1', true)));
  await assertFails(setDoc(doc(s1, 'promoViews/m1_s1'), v('s1', false)));   // tapped stays
  await assertFails(setDoc(doc(s1, 'promoViews/m1_s2'), v('s2', false)));
  await assertFails(getDoc(doc(as('s2'), 'promoViews/m1_s1')));
  await assertSucceeds(getDoc(doc(as('a1'), 'promoViews/m1_s1')));
  const img = { data: 'data:image/jpeg;base64,AAAA', updatedAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(as('a1'), 'promoImages/m1'), img));
  await assertFails(setDoc(doc(as('a1'), 'promoImages/m2'), { ...img, data: 'javascript:alert(1)' }));
  await assertFails(setDoc(doc(s1, 'promoImages/m1'), img));
  await assertSucceeds(getDoc(doc(as('p1'), 'promoImages/m1')));
});

// ---------------- walk-in (Mock test only) ----------------
async function seedWalkIn() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/o1'), { role: 'staff', status: 'active', name: 'Office', permissions: ['students'] });
    await setDoc(doc(db, 'users/w2'), { role: 'student', status: 'active', name: 'Own flag', batchId: null, mockOnly: true });
    await setDoc(doc(db, 'mockSessions/mp'), { title: 'L+R', parts: ['listening', 'reading'] });
    await setDoc(doc(db, 'studyFiles/f1'), { title: 'File', batchId: 'all', url: 'https://x.com/a.pdf', kind: 'pdf' });
    await setDoc(doc(db, 'videoLessons/v1'), { title: 'Video' });
  });
}
const walkInStudent = (batchId, extra = {}) => ({
  name: 'Rafi', email: 'r@x.com', phone: '017', role: 'student', status: 'active', ieltsModule: 'academic',
  batchId, batchName: 'X', emailVerified: false, createdAt: serverTimestamp(), createdBy: 'o1', addedByOffice: true, ...extra,
});

test('walk-in: cannot read practice tests, notes, videos or study files; normal student can', async () => {
  await seedWalkIn();
  await assertFails(getDoc(doc(as('w1'), 'practiceItems/L1')));
  await assertFails(getDoc(doc(as('w1'), 'classNotes/n1')));
  await assertFails(getDoc(doc(as('w1'), 'videoLessons/v1')));
  await assertFails(getDoc(doc(as('w1'), 'studyFiles/f1')));
  await assertFails(getDoc(doc(as('w2'), 'practiceItems/L1')));
  await assertSucceeds(getDoc(doc(as('s1'), 'practiceItems/L1')));
  await assertSucceeds(getDoc(doc(as('s1'), 'classNotes/n1')));
  await assertSucceeds(getDoc(doc(as('s1'), 'studyFiles/f1')));
});
test('walk-in: can still read mock days and its own profile', async () => {
  await seedWalkIn();
  await assertSucceeds(getDoc(doc(as('w1'), 'mockSessions/mp')));
  await assertSucceeds(getDoc(doc(as('w1'), 'users/w1')));
});
test('office staff: may add a student to a Mock-only batch with a mock count, not to a normal batch', async () => {
  await seedWalkIn();
  await assertSucceeds(setDoc(doc(as('o1'), 'users/nw1'), walkInStudent('bw', { mockCredits: 2 })));
  await assertSucceeds(setDoc(doc(as('o1'), 'users/nw2'), walkInStudent(null)));
  await assertFails(setDoc(doc(as('o1'), 'users/nw3'), walkInStudent('b1')));
  await assertFails(setDoc(doc(as('o1'), 'users/nw4'), walkInStudent('bw', { mockCredits: 99 })));
  await assertFails(setDoc(doc(as('o1'), 'users/nw5'), walkInStudent('bw', { mockCredits: '2' })));
});
test('partial mock: registration parts must match the mock day', async () => {
  await seedWalkIn();
  const reg = (parts) => {
    const db = as('w1');
    const b = writeBatch(db);
    b.set(doc(db, 'mockResults', 'mp_w1'), { ...registration('w1', 'mp'), slotId: '', slotTime: '', parts });
    b.set(doc(db, 'testUsage', 'w1'), { mock: increment(1) }, { merge: true });
    return b.commit();
  };
  await assertFails(reg(['listening']));
  await assertSucceeds(reg(['listening', 'reading']));
});

// ---------------- walk-in package ----------------
async function seedPack() {
  await seedWalkIn();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/w3'), { role: 'student', status: 'active', name: 'Pack', batchId: 'bw', batchName: 'Walk-in',
      mockCredits: 0, walkPack: { listening: 2, reading: 0, writing: 0, speaking: 1 } });
    await setDoc(doc(db, 'practiceItems/R1'), { skill: 'reading', title: 'R1', batchIds: ['ALL'] });
    await setDoc(doc(db, 'mockSessions/ms'), { title: 'Speaking only', parts: ['speaking'] });
  });
}
function regKind(uid, sid, kind, parts) {
  const db = as(uid);
  const b = writeBatch(db);
  b.set(doc(db, 'mockResults', sid + '_' + uid), { ...registration(uid, sid), ...(parts ? { parts } : {}) });
  b.set(doc(db, 'testUsage', uid), { [kind]: increment(1) }, { merge: true });
  return b.commit();
}

test('package: walk-in reads only the skills bought', async () => {
  await seedPack();
  await assertSucceeds(getDoc(doc(as('w3'), 'practiceItems/L1')));
  await assertFails(getDoc(doc(as('w3'), 'practiceItems/R1')));
});
test('package: Listening tests only up to the number bought', async () => {
  await seedPack();
  await assertSucceeds(submit(as('w3'), 'w3', 'L1', { batchId: 'bw' }));
  await assertSucceeds(submit(as('w3'), 'w3', 'L2', { batchId: 'bw' }));
  await assertFails(submit(as('w3'), 'w3', 'L3', { batchId: 'bw' }));
});
test('package: a walk-in cannot take Cambridge tests for free', async () => {
  await seedPack();
  await assertFails(submit(as('w3'), 'w3', 'C1', { batchId: 'bw', id: 'C1_w3_1700000000000', bump: 0 }));
});
test('package: Speaking-only day uses a Speaking test, not a mock', async () => {
  await seedPack();
  await assertFails(regKind('w3', 'ms', 'mock', ['speaking']));
  await assertSucceeds(regKind('w3', 'ms', 'speaking', ['speaking']));
});
test('package: a full mock day needs a bought mock', async () => {
  await seedPack();
  await assertFails(regKind('w3', 'm1', 'mock'));
  await assertFails(regKind('w3', 'm1', 'speaking'));
});
test('package: cancelling a Speaking-only day gives back a Speaking test, not a mock', async () => {
  await seedPack();
  await assertSucceeds(regKind('w3', 'ms', 'speaking', ['speaking']));
  const db = as('w3');
  const bad = writeBatch(db);
  bad.delete(doc(db, 'mockResults', 'ms_w3'));
  bad.set(doc(db, 'testUsage', 'w3'), { mock: increment(-1), lastCancel: 'ms_w3' }, { merge: true });
  await assertFails(bad.commit());
  const ok = writeBatch(db);
  ok.delete(doc(db, 'mockResults', 'ms_w3'));
  ok.set(doc(db, 'testUsage', 'w3'), { speaking: increment(-1), lastCancel: 'ms_w3' }, { merge: true });
  await assertSucceeds(ok.commit());
});
test('office staff: may give a walk-in package, numbers only', async () => {
  await seedWalkIn();
  await assertSucceeds(setDoc(doc(as('o1'), 'users/nw6'),
    walkInStudent('bw', { mockCredits: 1, walkPack: { listening: 5, reading: 0, writing: 0, speaking: 2 } })));
  await assertFails(setDoc(doc(as('o1'), 'users/nw7'),
    walkInStudent('bw', { walkPack: { listening: 500 } })));
  await assertFails(setDoc(doc(as('o1'), 'users/nw8'),
    walkInStudent('bw', { walkPack: { grammar: 1 } })));
});

test('package: Cambridge for a walk-in is free only when the Admin chose it', async () => {
  await seedPack();
  // hidden (default): neither free nor counted
  await assertFails(submit(as('w3'), 'w3', 'C1', { batchId: 'bw', id: 'C1_w3_1700000000000', bump: 0 }));
  await assertFails(submit(as('w3'), 'w3', 'C1', { batchId: 'bw' }));
  await env.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'users/w3'), { 'walkPack.cambridge': 'free' });
  });
  await assertSucceeds(submit(as('w3'), 'w3', 'C1', { batchId: 'bw', bump: 0 }));
  await assertSucceeds(submit(as('w3'), 'w3', 'C1', { batchId: 'bw', id: 'C1_w3_1700000000000', bump: 0 }));
});

// ---------------- short courses (crash / intensive) ----------------
async function seedShort() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'shortCourses/sc1'), { name: 'IELTS Crash Course', active: true, plan: [], taken: 0 });
    await setDoc(doc(db, 'shortCourses/sc2'), { name: 'Hidden course', active: false, plan: [] });
  });
}
const joinReq = (uid, courseId = 'sc1') => ({ courseId, courseName: 'IELTS Crash Course', uid, name: 'Student One', phone: '', batchName: 'B1', status: 'pending', createdAt: serverTimestamp() });

test('short course: students read, only Admin writes', async () => {
  await seedShort();
  await assertSucceeds(getDoc(doc(as('s1'), 'shortCourses/sc1')));
  await assertFails(getDoc(doc(as('w1'), 'shortCourses/sc1')));
  await assertFails(setDoc(doc(as('s1'), 'shortCourses/sc1'), { name: 'x' }));
  await assertSucceeds(setDoc(doc(as('a1'), 'shortCourses/sc3'), { name: 'New', active: true }));
});
test('short course: a student may ask to join only for self, pending, open course', async () => {
  await seedShort();
  await assertSucceeds(setDoc(doc(as('s1'), 'shortCourseRequests/sc1_s1'), joinReq('s1')));
  await assertFails(setDoc(doc(as('s1'), 'shortCourseRequests/sc1_s2'), joinReq('s2')));
  await assertFails(setDoc(doc(as('s2'), 'shortCourseRequests/sc1_s2'), { ...joinReq('s2'), status: 'approved' }));
  await assertFails(setDoc(doc(as('s2'), 'shortCourseRequests/sc2_s2'), joinReq('s2', 'sc2')));
  await assertFails(setDoc(doc(as('w1'), 'shortCourseRequests/sc1_w1'), joinReq('w1')));
  await assertFails(updateDoc(doc(as('s1'), 'shortCourseRequests/sc1_s1'), { status: 'approved' }));
  await assertFails(getDoc(doc(as('s2'), 'shortCourseRequests/sc1_s1')));
  await assertSucceeds(getDoc(doc(as('s2'), 'shortCourseRequests/sc1_s2')));
  await assertSucceeds(updateDoc(doc(as('a1'), 'shortCourseRequests/sc1_s1'), { status: 'approved' }));
});
test('short course: progress only after approval, own doc only', async () => {
  await seedShort();
  const prog = (uid) => ({ courseId: 'sc1', uid, done: { 1: [0, 1] }, examDate: '2027-01-08', updatedAt: serverTimestamp() });
  await setDoc(doc(as('s1'), 'shortCourseRequests/sc1_s1'), joinReq('s1'));
  await assertFails(setDoc(doc(as('s1'), 'shortCourseProgress/sc1_s1'), prog('s1')));
  await updateDoc(doc(as('a1'), 'shortCourseRequests/sc1_s1'), { status: 'approved' });
  await assertSucceeds(setDoc(doc(as('s1'), 'shortCourseProgress/sc1_s1'), prog('s1')));
  await assertFails(setDoc(doc(as('s2'), 'shortCourseProgress/sc1_s1'), prog('s1')));
  await assertFails(getDoc(doc(as('s2'), 'shortCourseProgress/sc1_s1')));
  await assertSucceeds(getDoc(doc(as('t1'), 'shortCourseProgress/sc1_s1')));
});

// ---------- online payment (manual TrxID)
async function seedOnline() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'appSettings/onlinePay'), { methods: {
      bkash: { on: true, number: '01700000000', type: 'personal' },
      nagad: { on: false, number: '', type: 'personal' },
      bank: { on: true, number: '1234567890', bankName: 'Bank', accountName: 'EA' } } });
    await setDoc(doc(db, 'users/o2'), { role: 'staff', status: 'active', name: 'Cashier', permissions: ['payments'] });
    await setDoc(doc(db, 'users/o3'), { role: 'staff', status: 'active', name: 'Office', permissions: ['students'] });
  });
}
const sent = (uid, trx = 'BHK7Q2M9XA', method = 'bkash') => ({
  uid, name: 'Student', batchName: 'B1', method, trxId: trx, amount: 3000, sender: '01711111111',
  hasShot: false, state: 'pending', createdAt: serverTimestamp(),
});
test('online payment: a student sends a TrxID once, only for self, only for a method that is on', async () => {
  await seedOnline();
  await assertSucceeds(setDoc(doc(as('s1'), 'onlinePayments/bkash_BHK7Q2M9XA'), sent('s1')));
  // same TrxID again (another student or the same) = blocked
  await assertFails(setDoc(doc(as('s2'), 'onlinePayments/bkash_BHK7Q2M9XA'), sent('s2')));
  await assertFails(setDoc(doc(as('s1'), 'onlinePayments/bkash_BHK7Q2M9XA'), sent('s1')));
  await assertFails(setDoc(doc(as('s2'), 'onlinePayments/bkash_OTHER12345'), sent('s1', 'OTHER12345')));
  await assertFails(setDoc(doc(as('s2'), 'onlinePayments/bkash_WRONGID123'), sent('s2', 'ANOTHER123')));
  await assertFails(setDoc(doc(as('s2'), 'onlinePayments/nagad_NAGAD12345'), sent('s2', 'NAGAD12345', 'nagad')));
  await assertFails(setDoc(doc(as('s2'), 'onlinePayments/bkash_APPROVED12'), { ...sent('s2', 'APPROVED12'), state: 'approved' }));
  await assertFails(setDoc(doc(as('p1'), 'onlinePayments/bkash_PENDING123'), sent('p1', 'PENDING123')));
  await assertFails(setDoc(doc(as('t1'), 'onlinePayments/bkash_TEACHER123'), sent('t1', 'TEACHER123')));
  // bank: account digits as sender, longer reference id
  await assertSucceeds(setDoc(doc(as('s2'), 'onlinePayments/bank_FT2612210012'),
    { ...sent('s2', 'FT2612210012', 'bank'), sender: '1234' }));
  await assertFails(setDoc(doc(as('s2'), 'onlinePayments/bank_FT2612210099'),
    { ...sent('s2', 'FT2612210099', 'bank'), sender: 'abc' }));
  // reading: own or unused id yes; someone else's no; office yes
  await assertSucceeds(getDoc(doc(as('s1'), 'onlinePayments/bkash_BHK7Q2M9XA')));
  await assertSucceeds(getDoc(doc(as('s2'), 'onlinePayments/bkash_NOTUSED123')));
  await assertFails(getDoc(doc(as('s2'), 'onlinePayments/bkash_BHK7Q2M9XA')));
  await assertSucceeds(getDoc(doc(as('o2'), 'onlinePayments/bkash_BHK7Q2M9XA')));
  await assertFails(getDoc(doc(as('o3'), 'onlinePayments/bkash_BHK7Q2M9XA')));
  // the student cannot approve
  await assertFails(updateDoc(doc(as('s1'), 'onlinePayments/bkash_BHK7Q2M9XA'), { state: 'approved' }));
});
test('online payment: office approves only together with the payment; rejects with a reason; student sends again', async () => {
  await seedOnline();
  const id = 'bkash_BHK7Q2M9XA';
  await setDoc(doc(as('s1'), 'onlinePayments/' + id), sent('s1'));
  const decide = (uid, extra) => ({ decidedBy: uid, decidedByName: 'Cashier', decidedAt: serverTimestamp(), ...extra });
  // approve without a payment = blocked
  await assertFails(updateDoc(doc(as('o2'), 'onlinePayments/' + id), decide('o2', { state: 'approved', paymentId: 'nope', approvedAmount: 3000 })));
  // staff without the payments job = blocked
  const o3 = as('o3');
  const b0 = writeBatch(o3);
  b0.update(doc(o3, 'onlinePayments/' + id), decide('o3', { state: 'rejected', reason: 'x' }));
  await assertFails(b0.commit());
  // reject
  await assertSucceeds(updateDoc(doc(as('o2'), 'onlinePayments/' + id), decide('o2', { state: 'rejected', reason: 'TrxID not found' })));
  // the student sends again
  await assertSucceeds(updateDoc(doc(as('s1'), 'onlinePayments/' + id),
    { amount: 3000, sender: '01711111111', hasShot: false, state: 'pending', createdAt: serverTimestamp(), reason: '', resent: true }));
  // another student cannot
  await assertFails(updateDoc(doc(as('s2'), 'onlinePayments/' + id), { state: 'pending' }));
  // approve together with the payment
  const o2 = as('o2');
  const b = writeBatch(o2);
  b.set(doc(o2, 'payments/pay1'), { studentId: 's1', studentName: 'Student', amount: 3000, method: 'bKash (online)', note: '',
    by: 'o2', onlineId: id, trxId: 'BHK7Q2M9XA' });
  b.update(doc(o2, 'onlinePayments/' + id), decide('o2', { state: 'approved', paymentId: 'pay1', approvedAmount: 3000 }));
  await assertSucceeds(b.commit());
  // payment for another student = blocked
  await setDoc(doc(as('s2'), 'onlinePayments/bkash_SECOND1234'), sent('s2', 'SECOND1234'));
  const b2 = writeBatch(o2);
  b2.set(doc(o2, 'payments/pay2'), { studentId: 's1', studentName: 'Student', amount: 3000, method: 'bKash (online)', note: '',
    by: 'o2', onlineId: 'bkash_SECOND1234' });
  b2.update(doc(o2, 'onlinePayments/bkash_SECOND1234'), decide('o2', { state: 'approved', paymentId: 'pay2', approvedAmount: 3000 }));
  await assertFails(b2.commit());
  // already decided = cannot change again
  await assertFails(updateDoc(doc(as('o2'), 'onlinePayments/' + id), decide('o2', { state: 'rejected', reason: 'x' })));
});
test('online payment: screenshot only by the owner, only while waiting', async () => {
  await seedOnline();
  const pic = 'data:image/jpeg;base64,' + 'A'.repeat(200);
  const s1 = as('s1');
  const b = writeBatch(s1);
  b.set(doc(s1, 'onlinePayments/bkash_SHOT123456'), { ...sent('s1', 'SHOT123456'), hasShot: true });
  b.set(doc(s1, 'onlinePayShots/bkash_SHOT123456'), { uid: 's1', data: pic });
  await assertSucceeds(b.commit());
  await assertFails(setDoc(doc(as('s2'), 'onlinePayShots/bkash_SHOT123456'), { uid: 's2', data: pic }));
  await assertFails(setDoc(doc(as('s1'), 'onlinePayShots/bkash_SHOT123456'), { uid: 's1', data: 'javascript:alert(1)' }));
  await assertSucceeds(getDoc(doc(as('o2'), 'onlinePayShots/bkash_SHOT123456')));
  await assertFails(getDoc(doc(as('s2'), 'onlinePayShots/bkash_SHOT123456')));
});

// ---------------- fee reminders, enquiries, need help, marks, model answers, questions, study plan ----------------
const seed = fn => env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));
const now = serverTimestamp;
test('enquiries: Admin only', async () => {
  const e = { name: 'Tamim', phone: '01700000000', course: 'academic', source: 'friend', callOn: '2026-12-25', note: '', state: 'open', by: 'a1', createdAt: now(), updatedAt: now() };
  await assertSucceeds(setDoc(doc(as('a1'), 'enquiries/e1'), e));
  await assertSucceeds(updateDoc(doc(as('a1'), 'enquiries/e1'), { state: 'admitted', updatedAt: now() }));
  await assertFails(updateDoc(doc(as('a1'), 'enquiries/e1'), { state: 'x' }));
  for (const u of ['t1', 's1', 'a2']) {
    await assertFails(getDoc(doc(as(u), 'enquiries/e1')));
    await assertFails(setDoc(doc(as(u), 'enquiries/e2'), { ...e, by: u }));
  }
});
test('fee reminders: Admin asks, a student cannot; the sender fields cannot be typed', async () => {
  const d = u => ({ uid: 's1', askedAt: now(), askedBy: u });
  await assertSucceeds(setDoc(doc(as('a1'), 'feeReminders/s1'), d('a1'), { merge: true }));
  await seed(db => setDoc(doc(db, 'feeReminders/s1'), { lastAt: 5, lastKind: 'late' }, { merge: true }));
  await assertSucceeds(setDoc(doc(as('a1'), 'feeReminders/s1'), d('a1'), { merge: true }));
  await assertFails(setDoc(doc(as('a1'), 'feeReminders/s1'), { ...d('a1'), lastAt: 1 }, { merge: true }));
  await assertFails(setDoc(doc(as('s1'), 'feeReminders/s1'), d('s1')));
  await assertFails(getDoc(doc(as('t1'), 'feeReminders/s1')));
});
test('need help: teacher of the batch and Admin; the student cannot read it', async () => {
  const d = (by, uid = 's1', batchId = 'b1') => ({ uid, batchId, note: 'he was sick', by, byName: 'T', at: now() });
  await assertSucceeds(setDoc(doc(as('t1'), 'studentCare/s1'), d('t1')));
  await assertSucceeds(setDoc(doc(as('a1'), 'studentCare/s2'), d('a1', 's2', 'b2')));
  await assertFails(setDoc(doc(as('t1'), 'studentCare/s2'), d('t1', 's2', 'b2')));
  await assertFails(setDoc(doc(as('t1'), 'studentCare/s2'), d('t1', 's2', 'b1')));
  await assertFails(getDoc(doc(as('s1'), 'studentCare/s1')));
  await assertFails(setDoc(doc(as('t1'), 'studentCare/s1'), { ...d('t1'), note: '<b>x' }));
});
test('writing marks: only the teacher of the batch writes, only the owner reads', async () => {
  await seed(db => setDoc(doc(db, 'practiceAttempts/W1_s1'), { studentId: 's1', batchId: 'b1', skill: 'writing', status: 'submitted' }));
  const d = { studentId: 's1', batchId: 'b1', marks: [{ s: 1, e: 4, kind: 'spelling' }], by: 't1', byName: 'T', at: now() };
  await assertSucceeds(getDoc(doc(as('t1'), 'writingMarks/W1_s1')));          // none yet
  await assertSucceeds(setDoc(doc(as('t1'), 'writingMarks/W1_s1'), d));
  await assertSucceeds(getDoc(doc(as('s1'), 'writingMarks/W1_s1')));
  await assertFails(getDoc(doc(as('s2'), 'writingMarks/W1_s1')));
  await assertFails(setDoc(doc(as('s1'), 'writingMarks/W1_s1'), { ...d, by: 's1' }));
  await assertFails(setDoc(doc(as('t1'), 'writingMarks/W1_s1'), { ...d, studentId: 's2' }));
});
test('model answer: never before the student has sent the answer', async () => {
  const m = { text: 'A good long model answer for this question.', band: 8, why: '', showWhen: 'sent', by: 't1', byName: 'T', at: now() };
  await assertSucceeds(setDoc(doc(as('t1'), 'modelAnswers/W1'), m));
  await assertSucceeds(setDoc(doc(as('t1'), 'modelAnswers/W2'), { ...m, showWhen: 'marked' }));
  await assertFails(getDoc(doc(as('s1'), 'modelAnswers/W1')));
  await seed(async db => { for (const w of ['W1', 'W2']) await setDoc(doc(db, 'practiceAttempts/' + w + '_s1'), { studentId: 's1', batchId: 'b1', skill: 'writing', status: 'submitted' }); });
  await assertSucceeds(getDoc(doc(as('s1'), 'modelAnswers/W1')));
  await assertFails(getDoc(doc(as('s1'), 'modelAnswers/W2')));
  await seed(db => setDoc(doc(db, 'practiceAttempts/W2_s1'), { status: 'reviewed' }, { merge: true }));
  await assertSucceeds(getDoc(doc(as('s1'), 'modelAnswers/W2')));
  await assertFails(getDoc(doc(as('s2'), 'modelAnswers/W1')));
  await assertFails(setDoc(doc(as('s1'), 'modelAnswers/W1'), { ...m, by: 's1' }));
});
test('questions: own name, today, 5 a day; only the teacher answers', async () => {
  const t = new Date(Date.now() + 6 * 36e5), day = t.toISOString().slice(0, 10).replace(/-/g, '');
  const q = { uid: 's1', name: 'Student One', batchId: 'b1', about: '', text: 'Why is it Not Given?', at: now(), state: 'open' };
  await assertSucceeds(setDoc(doc(as('s1'), 'questions/s1_' + day + '_1'), q));
  await assertSucceeds(setDoc(doc(as('s1'), 'questions/s1_' + day + '_5'), q));
  await assertFails(setDoc(doc(as('s1'), 'questions/s1_' + day + '_6'), q));
  await assertFails(setDoc(doc(as('s1'), 'questions/s1_20200101_1'), q));
  await assertFails(setDoc(doc(as('s1'), 'questions/s1_' + day + '_2'), { ...q, name: 'Teacher' }));
  await assertFails(setDoc(doc(as('s1'), 'questions/s1_' + day + '_1'), q));       // no change after sending
  const a = by => ({ answer: 'Because the text says nothing.', answeredBy: by, answeredByName: 'T', answeredAt: now(), state: 'answered' });
  await assertFails(updateDoc(doc(as('s1'), 'questions/s1_' + day + '_1'), a('s1')));
  await assertSucceeds(updateDoc(doc(as('t1'), 'questions/s1_' + day + '_1'), a('t1')));
  await assertFails(updateDoc(doc(as('t1'), 'questions/s1_' + day + '_1'), { ...a('t1'), text: 'changed' }));
  await assertSucceeds(getDoc(doc(as('s1'), 'questions/s1_' + day + '_1')));
  await assertFails(getDoc(doc(as('s2'), 'questions/s1_' + day + '_1')));
  await assertFails(deleteDoc(doc(as('a1'), 'questions/s1_' + day + '_1')));
  const b = { batchId: 'b1', about: '', text: q.text, answer: 'x', by: 't1', byName: 'T', at: now() };
  await assertSucceeds(setDoc(doc(as('t1'), 'batchAnswers/x1'), b));
  await assertSucceeds(getDoc(doc(as('s1'), 'batchAnswers/x1')));
  await assertFails(getDoc(doc(as('s2'), 'batchAnswers/x1')));
  await assertFails(setDoc(doc(as('t1'), 'batchAnswers/x2'), { ...b, batchId: 'b2' }));
});
test('study plan: the student sets only their own', async () => {
  const p = { examDate: '2027-01-16', hours: 2, updatedAt: now() };
  await assertSucceeds(setDoc(doc(as('s1'), 'studyPlans/s1'), p));
  await assertSucceeds(getDoc(doc(as('t1'), 'studyPlans/s1')));
  await assertFails(setDoc(doc(as('s1'), 'studyPlans/s2'), p));
  await assertFails(getDoc(doc(as('s2'), 'studyPlans/s1')));
  await assertFails(setDoc(doc(as('s1'), 'studyPlans/s1'), { ...p, hours: 20 }));
  await assertFails(setDoc(doc(as('s1'), 'studyPlans/s1'), { ...p, examDate: 'soon' }));
});

test('new pages: the lists each role opens are allowed, other lists are not', async () => {
  await seed(async db => {
    const put = (p, d) => setDoc(doc(db, p), d);
    await put('questions/s1_20261223_1', { uid: 's1', batchId: 'b1', state: 'open', text: 'x' });
    await put('questions/s2_20261223_1', { uid: 's2', batchId: 'b2', state: 'open', text: 'x' });
    await put('batchAnswers/x', { batchId: 'b1', text: 'x', answer: 'y' });
    await put('writingMarks/W1_s1', { studentId: 's1', batchId: 'b1', marks: [] });
    await put('studentCare/s1', { uid: 's1', batchId: 'b1' });
    await put('modelAnswers/W1', { text: 'x', showWhen: 'sent' });
    await put('enquiries/e1', { state: 'open' });
    await put('feeReminders/s1', { uid: 's1' });
  });
  const l = (u, c, ...w) => { const db = as(u); return getDocs(w.length ? query(collection(db, c), ...w) : collection(db, c)); };
  await assertSucceeds(l('s1', 'questions', where('uid', '==', 's1')));
  await assertSucceeds(l('s1', 'batchAnswers', where('batchId', '==', 'b1')));
  await assertSucceeds(l('s1', 'writingMarks', where('studentId', '==', 's1')));
  await assertSucceeds(l('t1', 'questions', where('batchId', '==', 'b1')));
  await assertSucceeds(l('t1', 'questions', where('batchId', '==', 'b1'), where('state', '==', 'open')));
  await assertSucceeds(l('t1', 'studentCare', where('batchId', '==', 'b1')));
  await assertSucceeds(l('t1', 'modelAnswers'));
  for (const c of ['questions', 'studentCare', 'enquiries', 'feeReminders', 'modelAnswers', 'batchAnswers']) await assertSucceeds(l('a1', c));
  await assertFails(l('s1', 'questions'));
  await assertFails(l('s1', 'questions', where('batchId', '==', 'b1')));
  await assertFails(l('s1', 'modelAnswers'));
  await assertFails(l('s1', 'batchAnswers', where('batchId', '==', 'b2')));
  await assertFails(l('t1', 'questions', where('batchId', '==', 'b2')));
  await assertFails(l('t1', 'enquiries'));
});

// ---------------- holidays, leave, expenses ----------------
test('holidays: only the Admin sets them, everybody active reads', async () => {
  const h = (x = {}) => ({ name: 'Eid', from: '2027-03-08', to: '2027-03-12', batchIds: ['ALL'], by: 'a1', createdAt: serverTimestamp(), ...x });
  await assertSucceeds(setDoc(doc(as('a1'), 'holidays/h1'), h()));
  await assertFails(setDoc(doc(as('t1'), 'holidays/h2'), h()));
  await assertFails(setDoc(doc(as('s1'), 'holidays/h2'), h()));
  await assertFails(setDoc(doc(as('a1'), 'holidays/h3'), h({ to: '2027-03-01' })));
  await assertFails(setDoc(doc(as('a1'), 'holidays/h4'), h({ batchIds: [] })));
  await assertSucceeds(getDocs(collection(as('s1'), 'holidays')));
  await assertSucceeds(getDocs(collection(as('t1'), 'holidays')));
  await assertFails(getDocs(collection(as('p1'), 'holidays')));
  await assertFails(deleteDoc(doc(as('t1'), 'holidays/h1')));
  await assertSucceeds(deleteDoc(doc(as('a1'), 'holidays/h1')));
});
test('leave: own name and batch; only the own teacher or the Admin answers', async () => {
  const l = (x = {}) => ({ uid: 's1', name: 'Student One', batchId: 'b1', from: '2027-01-10', to: '2027-01-12', reason: 'sick', note: 'Fever', at: serverTimestamp(), state: 'open', ...x });
  const id = 'leaveRequests/s1_2027-01-10_1', yes = (by) => ({ state: 'approved', by, byName: 'T', decidedAt: serverTimestamp() });
  await assertSucceeds(getDoc(doc(as('s1'), id)));
  await assertSucceeds(setDoc(doc(as('s1'), id), l()));
  await assertFails(setDoc(doc(as('s1'), 'leaveRequests/s1_2027-01-10_4'), l()));
  await assertFails(setDoc(doc(as('s1'), 'leaveRequests/s1_2027-01-11_1'), l()));
  await assertFails(setDoc(doc(as('s1'), 'leaveRequests/s1_2027-01-10_2'), l({ state: 'approved' })));
  await assertFails(setDoc(doc(as('s1'), 'leaveRequests/s1_2027-01-10_2'), l({ batchId: 'b2' })));
  await assertFails(setDoc(doc(as('s1'), 'leaveRequests/s1_2027-01-10_2'), l({ to: '2027-01-09' })));
  await assertFails(setDoc(doc(as('s2'), 'leaveRequests/s1_2027-01-10_2'), l()));
  await assertFails(setDoc(doc(as('w1'), 'leaveRequests/w1_2027-01-10_1'), l({ uid: 'w1', name: 'Walk In', batchId: 'bw' })));
  await assertFails(getDoc(doc(as('s2'), id)));
  await assertFails(updateDoc(doc(as('s1'), id), yes('s1')));
  await assertFails(updateDoc(doc(as('t1'), id), { ...yes('t1'), from: '2027-01-01' }));
  await assertSucceeds(getDocs(query(collection(as('s1'), 'leaveRequests'), where('uid', '==', 's1'))));
  await assertSucceeds(getDocs(query(collection(as('t1'), 'leaveRequests'), where('batchId', '==', 'b1'), where('state', '==', 'open'))));
  await assertFails(getDocs(query(collection(as('t1'), 'leaveRequests'), where('batchId', '==', 'b2'))));
  await assertFails(getDocs(collection(as('t1'), 'leaveRequests')));
  await assertSucceeds(getDocs(collection(as('a1'), 'leaveRequests')));
  await assertSucceeds(updateDoc(doc(as('t1'), id), yes('t1')));
  await assertFails(deleteDoc(doc(as('s1'), id)));                       // already answered
  await assertSucceeds(setDoc(doc(as('s2'), 'leaveRequests/s2_2027-01-10_1'), l({ uid: 's2', name: 'Student Two', batchId: 'b2' })));
  await assertFails(updateDoc(doc(as('t1'), 'leaveRequests/s2_2027-01-10_1'), yes('t1')));
  await assertSucceeds(deleteDoc(doc(as('s2'), 'leaveRequests/s2_2027-01-10_1')));
});
test('expenses: Admin sees all; office adds and sees only its own', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users/o2'), { role: 'staff', status: 'active', name: 'Cashier', permissions: ['payments'] });
    await setDoc(doc(ctx.firestore(), 'users/o3'), { role: 'staff', status: 'active', name: 'Office', permissions: ['students'] });
  });
  const x = (by, more = {}) => ({ amount: 3200, kind: 'bills', date: '2026-12-23', note: 'Electricity', by, byName: 'Office', createdAt: serverTimestamp(), ...more });
  await assertSucceeds(setDoc(doc(as('a1'), 'expenses/e1'), x('a1')));
  await assertSucceeds(setDoc(doc(as('o2'), 'expenses/e2'), x('o2')));
  await assertFails(setDoc(doc(as('o3'), 'expenses/e3'), x('o3')));
  await assertFails(setDoc(doc(as('t1'), 'expenses/e3'), x('t1')));
  await assertFails(setDoc(doc(as('s1'), 'expenses/e3'), x('s1')));
  await assertFails(setDoc(doc(as('o2'), 'expenses/e3'), x('a1')));
  await assertFails(setDoc(doc(as('o2'), 'expenses/e3'), x('o2', { amount: -5 })));
  await assertFails(setDoc(doc(as('o2'), 'expenses/e3'), x('o2', { kind: 'gift' })));
  await assertSucceeds(getDocs(collection(as('a1'), 'expenses')));
  await assertSucceeds(getDocs(query(collection(as('o2'), 'expenses'), where('by', '==', 'o2'))));
  await assertFails(getDocs(collection(as('o2'), 'expenses')));
  await assertFails(getDoc(doc(as('o2'), 'expenses/e1')));
  await assertFails(updateDoc(doc(as('a1'), 'expenses/e1'), { amount: 1 }));
  await assertFails(deleteDoc(doc(as('o2'), 'expenses/e2')));
  await assertSucceeds(deleteDoc(doc(as('a1'), 'expenses/e2')));
});

// ---------------- Listening recordings (audioJobs) ----------------
const audioJob = (uid) => ({ text: 'PART 1\nAnnouncer: Part one. You will hear a conversation about a holiday.', title: 'Test C',
  by: uid, byName: 'Admin', status: 'queued', createdAt: serverTimestamp() });
test('audio jobs: only Admin can ask for recordings, and only as "queued"', async () => {
  await assertSucceeds(setDoc(doc(as('a1'), 'audioJobs/j1'), audioJob('a1')));
  await assertFails(setDoc(doc(as('t1'), 'audioJobs/j2'), audioJob('t1')));
  await assertFails(setDoc(doc(as('s1'), 'audioJobs/j3'), audioJob('s1')));
  await assertFails(setDoc(doc(as('a1'), 'audioJobs/j4'), { ...audioJob('a1'), status: 'done', url: 'https://x' }));
  await assertFails(setDoc(doc(as('a1'), 'audioJobs/j5'), { ...audioJob('a1'), by: 'someone' }));
});
test('audio jobs: the app cannot change a job; only Admin can read or delete', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'audioJobs/j1'), { ...audioJob('a1'), createdAt: new Date() }));
  await assertSucceeds(getDoc(doc(as('a1'), 'audioJobs/j1')));
  await assertFails(getDoc(doc(as('t1'), 'audioJobs/j1')));
  await assertFails(updateDoc(doc(as('a1'), 'audioJobs/j1'), { status: 'done' }));
  await assertSucceeds(deleteDoc(doc(as('a1'), 'audioJobs/j1')));
});

// ---------------- Mock test: Listening / Reading are locked after handing in ----------------
async function mockAt(data) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const { createdAt, ...r } = registration('s1', 'mk');
    await setDoc(doc(ctx.firestore(), 'mockResults/mk_s1'), { ...r, batchId: 'b1', ...data });
    await setDoc(doc(ctx.firestore(), 'mockKeys/mk_L'), { sessionId: 'mk', part: 'listening', keys: ['A', 'B'], types: ['MCQ', 'MCQ'] });
  });
}
const mockSave = (data) => updateDoc(doc(as('s1'), 'mockResults/mk_s1'), { updatedAt: serverTimestamp(), ...data });
const handed = { answers: { 0: 'A', 1: 'C' }, correct: null, total: 2, band: null };

test('mock: the normal way works (hand in, open the key, add the score, go on)', async () => {
  await mockAt({ stage: 'registered' });
  await assertFails(getDoc(doc(as('s1'), 'mockKeys/mk_L')));
  await assertSucceeds(mockSave({ stage: 'listening' }));
  await assertSucceeds(mockSave({ stage: 'reading', listening: handed }));
  await assertSucceeds(getDoc(doc(as('s1'), 'mockKeys/mk_L')));
  await assertSucceeds(mockSave({ listening: { ...handed, correct: 1, band: 5 } }));
  await assertSucceeds(mockSave({ stage: 'readingStarted' }));
  await assertSucceeds(mockSave({ stage: 'writing', reading: { ...handed, field: 'readingAcademic' } }));
  await assertSucceeds(mockSave({ reading: { ...handed, field: 'readingAcademic', correct: 2, band: 9 } }));
  await assertSucceeds(mockSave({ stage: 'done', writing: { task1: 'x', task2: 'y' } }));
});
test('mock: answers cannot change after handing in', async () => {
  await mockAt({ stage: 'reading', listening: handed });
  await assertFails(mockSave({ listening: { ...handed, answers: { 0: 'A', 1: 'B' } } }));
  await assertFails(mockSave({ listening: { ...handed, answers: { 0: 'A', 1: 'B' }, correct: 2, band: 9 } }));
  await assertFails(mockSave({ 'listening.answers.1': 'B' }));
  await assertFails(mockSave({ listening: null }));
  await assertFails(updateDoc(doc(as('s1'), 'mockResults/mk_s1'), { listening: deleteField() }));
});
test('mock: a score can be added only once, and with the real time', async () => {
  await mockAt({ stage: 'reading', listening: { ...handed, correct: 1, band: 5 } });
  await assertFails(mockSave({ listening: { ...handed, correct: 2, band: 9 } }));
  await mockAt({ stage: 'listening' });
  await assertFails(updateDoc(doc(as('s1'), 'mockResults/mk_s1'), { stage: 'reading', listening: handed }));
  await assertFails(mockSave({ stage: 'reading', listening: handed, updatedAt: new Date('2026-01-01') }));
});
test('mock: a score that was lost can still be added after the end', async () => {
  await mockAt({ stage: 'done', listening: handed });
  await assertSucceeds(mockSave({ listening: { ...handed, correct: 1, band: 5 } }));
  await assertFails(mockSave({ listening: { ...handed, correct: 2, band: 9 } }));
  await assertFails(mockSave({ reading: handed }));
});
test('mock: a student cannot go back, delete the result and take the test again', async () => {
  await mockAt({ stage: 'reading', listening: handed });
  await mockSave({ stage: 'registered' }).catch(() => {});
  await assertFails(deleteDoc(doc(as('s1'), 'mockResults/mk_s1')));
  await mockAt({ stage: 'registered' });
  await assertSucceeds(deleteDoc(doc(as('s1'), 'mockResults/mk_s1')));
});
