// Security tests for firestore.rules (run in the Firestore emulator by GitHub Actions).
// Each test says what must be ALLOWED (assertSucceeds) or BLOCKED (assertFails).
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, increment } from 'firebase/firestore';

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
