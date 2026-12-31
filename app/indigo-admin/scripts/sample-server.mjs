// A stand-in for the Indigo server with made-up jobs, kept in memory. For trying the app only.
// Run `npm run sample-server`, then start the app with EXPO_PUBLIC_INDIGO_URL=http://localhost:4400
import http from 'node:http';
import { crc32, deflateSync } from 'node:zlib';

const PORT = Number(process.env.PORT ?? 4400);
const ORIGIN = `http://localhost:${PORT}`;
const HOUR = 3_600_000;
let nextId = 1;
const id = () => `s${nextId++}`;

const day = (days, h, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const localDay = (iso) => {
  const d = new Date(iso);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};
const minutes = (iso) => new Date(iso).getHours() * 60 + new Date(iso).getMinutes();

/** A plain two-color picture, so the photo viewer has something to show. */
function picture(w = 300, h = 400) {
  const rows = Buffer.concat(Array.from({ length: h }, (_, y) =>
    Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, Buffer.from(y < h * 0.7 ? [197, 202, 233] : [57, 73, 171]))])));
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const size = Buffer.alloc(4), sum = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2], 8);
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

const worker = (key, firstName, lastName, startTime, endTime, phone, w9Reviewed = true) => ({
  id: key, firstName, lastName, phone, status: 'active', w9Reviewed,
  availability: Array.from({ length: 7 }, (_, dayOfWeek) => ({ dayOfWeek, startTime, endTime })),
});
const workers = [
  worker('w1', 'Devon', 'Pike', '08:00', '16:00', '555-0163'),
  worker('w2', 'Marisol', 'Vega', '08:00', '12:00', '555-0142'),
  worker('w3', 'Andre', 'Lund', '10:00', '18:00', '555-0118', false),
  worker('w4', 'Tess', 'Holloway', '09:00', '17:00', null),
];
const named = (key) => {
  const { firstName, lastName } = workers.find((w) => w.id === key);
  return { id: key, firstName, lastName };
};
const task = (description, by, at, more = {}) => ({
  id: id(), description, requiredPhoto: false, photos: [], completed: !!by, completedBy: by ?? null, completedAt: at ?? null, ...more,
});
const job = (values, sections = [], crew = [], prep = []) => ({
  id: id(), status: 'pending', scheduledDate: null, completedAt: null, notes: null, clientPhone: null, client: null, ...values,
  sections: sections.map(([name, tasks]) => ({ id: id(), name, tasks })),
  startWithTasks: prep.map((description) => ({ id: id(), description, completed: false, completedBy: null, completedAt: null })),
  assignments: crew.map((w) => ({ id: id(), workerId: w, worker: named(w) })),
});
const photo = { id: id(), url: picture(), takenByName: 'Devon Pike', comment: 'Loose tile by the second chair.' };
const quoted = job({ clientName: 'Raman residence', address: '9 Orchard Drive', scheduledDate: day(1, 12) }, [['Kitchen', [task('Deep clean oven')]]], ['w3']);
const jobs = [
  job({
    clientName: 'Harborview Dental', address: '410 Alder Street', clientPhone: '555-0199', status: 'in_progress', scheduledDate: day(0, 8, 30),
    notes: 'Use the side entrance. The alarm panel is behind the front desk.',
  }, [
    ['Exam rooms', [task('Disinfect chairs and counters', 'w2', day(0, 8, 52)), task('Mop floors', 'w1', day(0, 9, 31), { requiredPhoto: true, photos: [photo] })]],
    ['Restrooms', [task('Clean sinks and mirrors', 'w1', day(0, 9, 48)), task('Sanitize fixtures', null, null, { requiredPhoto: true })]],
    ['Waiting area', [task('Wipe down seating')]],
  ], ['w2', 'w1'], ['Pick up the key']),
  job({ clientName: 'Okafor residence', address: '22 Linden Court', status: 'completed', scheduledDate: day(0, 9), completedAt: day(0, 10, 26) },
    [['Kitchen', [task('Mop floor', 'w4', day(0, 9, 50))]]], ['w4']),
  job({ clientName: 'Calloway Law Office', address: '88 Commerce Way', scheduledDate: day(0, 13) }, [['Offices', [task('Dust desks'), task('Vacuum carpet')]]]),
  job({ clientName: 'Brightwater Yoga', address: '5 Mill Road', scheduledDate: day(0, 14, 30) }, [['Studio', [task('Damp mop studio floor')]]], ['w4']),
  job({ clientName: 'Pinecrest Preschool', address: '140 School Lane', scheduledDate: day(-2, 9) }, [['Classrooms', [task('Disinfect tables')]]], ['w1']),
  quoted,
];
const quote = (clientName, squareFootage, total, status, items = [], made = null) => ({
  id: id(), clientName, squareFootage, total, status, quoteLineItems: items.map((name) => ({ name })), job: made && { id: made.id },
});
const quotes = [
  quote('Delgado residence', 1650, 385.5, 'sent'),
  quote('Northside Vet Clinic', 2400, 410, 'sent', ['Exam room', 'Lobby']),
  quote('Fern & Oak Salon', 1100, 190, 'draft'),
  quote('Raman residence', 1900, 320, 'accepted', [], quoted),
];
const changes = [
  { id: id(), workerId: 'w4', field: 'lastName', oldValue: 'Holloway', newValue: 'Holloway-Reyes', status: 'pending' },
  { id: id(), workerId: 'w1', field: 'w9ParsedAddress', oldValue: null, newValue: null, status: 'pending' },
];
const users = [
  { id: 'u1', email: 'office@example.com', password: 'sample-pass', role: 'admin', displayName: 'Office', mustResetPassword: false },
  { id: 'u2', email: 'new@example.com', password: 'sample-pass', role: 'admin', displayName: null, mustResetPassword: true },
  { id: 'u3', email: 'devon@example.com', password: 'sample-pass', role: 'worker', displayName: null, mustResetPassword: false },
];
const sessions = new Map();

const fail = (status, error, code) => Object.assign(new Error(error), { status, code });
const find = (list, key) => list.find((x) => x.id === key) ?? (() => { throw fail(404, 'Not found'); })();
const check = (item, body) =>
  Object.assign(item, { completed: body.completed, completedBy: body.completedBy ?? null, completedAt: body.completed ? new Date().toISOString() : null });
const byDate = (list) => list.filter((j) => j.scheduledDate).sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));

/** The server's rules: 2 hours between jobs, and only within a worker's hours. Midnight means no time yet. */
function problem(target, workerId) {
  const at = target.scheduledDate;
  if (!at) return null;
  for (const j of jobs) {
    if (j === target || j.status === 'cancelled' || !j.scheduledDate || localDay(j.scheduledDate) !== localDay(at)) continue;
    if (!j.assignments.some((a) => a.workerId === workerId)) continue;
    const timed = minutes(at) > 0 && minutes(j.scheduledDate) > 0;
    if (!timed) return 'Worker already assigned to another job on this date';
    if (Math.abs(new Date(at) - new Date(j.scheduledDate)) < 2 * HOUR) return 'Worker has another job within 2 hours of this time';
  }
  const hours = find(workers, workerId).availability.filter((a) => a.dayOfWeek === new Date(at).getDay());
  const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const free = !hours.length || !minutes(at) || hours.some((a) => minutes(at) >= mins(a.startTime) && minutes(at) <= mins(a.endTime));
  return free ? null : 'Worker is not available at this time on this day';
}

function dispatch(url) {
  const week = url.searchParams.get('weekStart');
  const start = week ?? url.searchParams.get('date');
  const dates = Array.from({ length: week ? 7 : 1 }, (_, i) => {
    const [y, m, d] = start.split('-').map(Number);
    return localDay(new Date(y, m - 1, d + i));
  });
  const shown = byDate(jobs).filter((j) => dates.includes(localDay(j.scheduledDate)));
  return {
    date: start, jobs: shown,
    workers: workers.map((w) => ({
      ...named(w.id),
      availability: w.availability.filter((a) => week || a.dayOfWeek === new Date(`${start}T12:00`).getDay()),
      assignments: shown.flatMap((j) => j.assignments.filter((a) => a.workerId === w.id)
        .map((a) => ({ id: a.id, jobId: j.id, clientName: j.clientName, address: j.address, status: j.status, scheduledDate: j.scheduledDate }))),
    })),
    days: week ? dates.map((date) => ({ date, jobs: shown.filter((j) => localDay(j.scheduledDate) === date) })) : undefined,
  };
}

function handle(req, url, body) {
  const route = `${req.method} ${url.pathname}`;
  if (route === 'POST /api/auth/login') {
    const user = users.find((u) => u.email === body.email && u.password === body.password);
    if (!user) throw fail(401, 'Invalid email or password');
    const key = crypto.randomUUID();
    sessions.set(key, user);
    return { data: { success: true }, cookie: `session=${key}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800` };
  }
  const key = /session=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
  const user = sessions.get(key);
  if (!user) throw fail(401, 'Unauthorized');
  if (route === 'POST /api/auth/logout') {
    sessions.delete(key);
    return { data: { success: true }, cookie: 'session=; Path=/; Max-Age=0' };
  }
  if (route === 'GET /api/auth/me') {
    const { password: _, ...me } = user;
    return { data: { workerId: null, ...me } };
  }
  if (route === 'POST /api/auth/setup') {
    Object.assign(user, { email: body.email, password: body.password, mustResetPassword: false });
    return { data: { success: true } };
  }
  if (user.role !== 'admin') throw fail(403, 'Forbidden');

  const [, , kind, key1, action] = url.pathname.split('/');
  switch (`${req.method} ${kind}${key1 ? '/:id' : ''}${action ? `/${action}` : ''}`) {
    case 'POST push-devices': return { data: { success: true } };
    case 'GET dashboard/:id': {
      const today = localDay(new Date());
      return { data: {
        todayJobs: byDate(jobs).filter((j) => localDay(j.scheduledDate) === today),
        upcomingJobs: byDate(jobs).filter((j) => j.status === 'pending' || j.status === 'in_progress').slice(0, 10),
      } };
    }
    case 'GET dispatch': return { data: dispatch(url) };
    case 'GET jobs': {
      const status = url.searchParams.get('status');
      const undated = url.searchParams.get('scheduled') === 'none';
      return { data: { jobs: jobs.filter((j) => (!undated || !j.scheduledDate) && (!status || j.status === status)) } };
    }
    case 'GET jobs/:id': return { data: find(jobs, key1) };
    case 'PATCH jobs/:id': {
      const j = find(jobs, key1);
      if (body.status) {
        const open = j.sections.some((s) => s.tasks.some((t) => !t.completed));
        if (body.status === 'completed' && open) throw fail(400, 'All tasks must be completed first');
        Object.assign(j, { status: body.status, completedAt: body.status === 'completed' ? new Date().toISOString() : null });
      }
      if (body.scheduledDate === undefined) return { data: { ...j, warnings: [] } };
      j.scheduledDate = body.scheduledDate;
      const warnings = j.assignments.map((a) => [a.worker.firstName, problem(j, a.workerId)]).filter(([, p]) => p).map(([n, p]) => `${n}: ${p}`);
      return { data: { ...j, warnings } };
    }
    case 'POST jobs/:id/assign': {
      const j = find(jobs, key1);
      const why = problem(j, body.workerId);
      if (why) throw fail(409, why);
      const made = { id: id(), workerId: body.workerId, worker: named(body.workerId) };
      j.assignments.push(made);
      return { data: made };
    }
    case 'DELETE jobs/:id/assign': {
      const j = find(jobs, key1);
      j.assignments = j.assignments.filter((a) => a.id !== body.assignmentId);
      return { data: { success: true } };
    }
    case 'PATCH jobs/:id/start-with': return { data: check(find(find(jobs, key1).startWithTasks, body.taskId), body) };
    case 'PATCH sections/:id/tasks': return { data: check(find(find(jobs.flatMap((j) => j.sections), key1).tasks, body.taskId), body) };
    case 'GET quotes': return { data: quotes };
    case 'PATCH quotes/:id': return { data: Object.assign(find(quotes, key1), { status: body.status }) };
    case 'POST quotes/:id/convert': {
      const q = find(quotes, key1);
      const made = job({ clientName: q.clientName, address: '' }, q.quoteLineItems.map((i) => [i.name, [task(`Clean ${i.name.toLowerCase()}`)]]));
      jobs.push(made);
      Object.assign(q, { status: 'accepted', job: { id: made.id } });
      return { data: made };
    }
    case 'GET workers': return { data: workers };
    case 'GET profile-changes':
      return { data: changes.filter((c) => c.status === (url.searchParams.get('status') ?? c.status)).map((c) => ({ ...c, worker: named(c.workerId) })) };
    case 'PATCH profile-changes/:id': {
      const change = Object.assign(find(changes, key1), { status: body.status });
      if (body.status === 'approved' && /^(first|last)Name$/.test(change.field)) {
        find(workers, change.workerId)[change.field] = change.newValue;
        for (const a of jobs.flatMap((j) => j.assignments)) a.worker = named(a.workerId);
      }
      return { data: change };
    }
  }
  throw fail(404, 'Not found');
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, ORIGIN);
  let status = 200, out;
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString();
    out = handle(req, url, raw ? JSON.parse(raw) : {});
  } catch (e) {
    status = e.status ?? 500;
    out = { data: { error: e.message, code: e.code } };
  }
  console.log(req.method, url.pathname, status, status >= 400 ? out.data.error : '');
  res.writeHead(status, { 'Content-Type': 'application/json', ...(out.cookie ? { 'Set-Cookie': out.cookie } : {}) });
  res.end(JSON.stringify(out.data));
}).listen(PORT, 'localhost', () => console.log(`Sample Indigo server at ${ORIGIN}. Sign in as office@example.com, password sample-pass.`));
