// A stand-in for the Indigo server with made-up jobs, kept in memory. For trying the app only.
// Run `npm run sample-server`, then start the app with EXPO_PUBLIC_INDIGO_URL=http://localhost:4300
import http from 'node:http';

const PORT = Number(process.env.PORT ?? 4300);
const ORIGIN = `http://localhost:${PORT}`;
const WORKERS = {
  w1: { id: 'w1', firstName: 'Devon', lastName: 'Pike' },
  w2: { id: 'w2', firstName: 'Marisol', lastName: 'Vega' },
  w3: { id: 'w3', firstName: 'Andre', lastName: 'Lund' },
};
const users = [
  { id: 'u1', email: 'devon@example.com', password: 'sample-pass', role: 'worker', workerId: 'w1', mustResetPassword: false },
  { id: 'u3', email: null, password: null, code: 'MLN-TEST22', role: 'worker', workerId: 'w3', mustResetPassword: true },
];
const contact = { w1: { phone: '555-0163', email: 'devon@example.com', notes: null }, w3: { phone: '555-0118', email: null, notes: null } };
const changes = [];
const sessions = new Map();
let nextId = 1;
const id = () => `s${nextId++}`;

const day = (days, h, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const task = (description, by, at, requiredPhoto = false) => ({
  id: id(), description, requiredPhoto, completed: !!by, completedBy: by ?? null, completedAt: at ?? null, photos: [],
});
const job = (values, sections, crew, prep = []) => ({
  id: id(), latitude: null, longitude: null, status: 'pending', completedAt: null, notes: null, ...values,
  sections: sections.map(([name, tasks]) => ({ id: id(), name, tasks })),
  startWithTasks: prep.map((description) => ({ id: id(), description, completed: false, completedBy: null, completedAt: null })),
  assignments: crew.map((w) => ({ workerId: w, worker: WORKERS[w] })),
});
const jobs = [
  job({
    clientName: 'Harborview Dental', address: '410 Alder Street', latitude: 40, longitude: -75, status: 'in_progress',
    scheduledDate: day(0, 0, 30), notes: 'Use the side entrance. The alarm panel is behind the front desk.',
  }, [
    ['Exam rooms', [task('Disinfect chairs and counters', 'w2', day(0, 0, 40)), task('Mop floors', 'w1', day(0, 0, 50))]],
    ['Restrooms', [task('Clean sinks and mirrors', 'w1', day(0, 0, 55)), task('Sanitize fixtures', null, null, true)]],
    ['Waiting area', [task('Wipe down seating'), task('Clean front glass', null, null, true)]],
  ], ['w1', 'w2']),
  job({ clientName: 'Pinecrest Preschool', address: '140 School Lane', scheduledDate: day(1, 8, 30) },
    [['Classrooms', [task('Disinfect tables'), task('Mop floors')]]], ['w1', 'w2'], ['Pick up the key from the lockbox']),
  job({ clientName: 'Pinecrest Preschool', address: '140 School Lane', status: 'completed', scheduledDate: day(-2, 9), completedAt: day(-2, 11, 40) },
    [['Classrooms', [task('Disinfect tables', 'w1', day(-2, 10))]]], ['w1']),
  job({ clientName: 'Calloway Law Office', address: '88 Commerce Way', scheduledDate: day(0, 23) },
    [['Offices', [task('Vacuum carpet')]]], ['w3'], ['Pick up the badge']),
];

const fail = (status, error, code) => Object.assign(new Error(error), { status, code });
const check = (item, done, workerId) =>
  Object.assign(item, { completed: done, completedBy: done ? workerId : null, completedAt: done ? new Date().toISOString() : null });

function meters(a, b) {
  const rad = (x) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

async function handle(req, url, body) {
  const route = `${req.method} ${url.pathname}`;
  if (route === 'POST /api/auth/login') {
    const user = users.find((u) => (body.identifierToken ? u.code === body.identifierToken : u.email && u.email === body.email && u.password === body.password));
    if (!user) throw fail(401, body.identifierToken ? 'Invalid identifier token' : 'Invalid email or password');
    const key = crypto.randomUUID();
    sessions.set(key, user);
    return { data: { success: true }, cookie: `session=${key}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800` };
  }
  const key = /session=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
  const user = sessions.get(key);
  if (!user) throw fail(401, 'Unauthorized');
  const me = user.workerId;
  const mine = jobs.filter((j) => j.assignments.some((a) => a.workerId === me));
  const findTask = (taskId) => {
    for (const j of mine) for (const s of j.sections) for (const t of s.tasks) if (t.id === taskId) return { job: j, task: t };
    throw fail(404, 'Task not found');
  };

  switch (route) {
    case 'GET /api/auth/me':
      return { data: { id: user.id, role: user.role, workerId: me, mustResetPassword: user.mustResetPassword, worker: WORKERS[me] } };
    case 'POST /api/auth/logout':
      sessions.delete(key);
      return { data: { success: true }, cookie: 'session=; Path=/; Max-Age=0' };
    case 'POST /api/auth/setup':
      Object.assign(user, { email: body.email, password: body.password, code: null, mustResetPassword: false });
      return { data: { success: true } };
    case 'GET /api/worker/jobs':
      return { data: mine.map((j) => ({ ...j, sections: j.sections.map((s) => ({ ...s, tasks: s.tasks.map((t) => ({ ...t, photos: t.photos.map(({ url: _, ...p }) => p) })) })) })) };
    case 'PATCH /api/worker/tasks':
      return { data: check(findTask(body.taskId).task, body.completed, me) };
    case 'PATCH /api/worker/start-with': {
      const item = mine.flatMap((j) => j.startWithTasks).find((t) => t.id === body.taskId);
      if (!item) throw fail(404, 'Task not found');
      return { data: check(item, body.completed, me) };
    }
    case 'POST /api/push-devices':
      return { data: { success: true } };
    case 'GET /api/worker/me':
      return { data: { ...WORKERS[me], ...contact[me] } };
    case 'PATCH /api/worker/me':
      return { data: Object.assign(contact[me], { phone: body.phone, email: body.email, notes: body.notes }) };
    case 'GET /api/worker/profile-changes':
      return { data: changes.filter((c) => c.workerId === me) };
    case 'POST /api/worker/profile-changes':
      changes.unshift({ id: id(), workerId: me, field: body.field, newValue: body.newValue, status: 'pending' });
      return { data: changes[0] };
    case 'POST /api/upload': {
      const { job: j, task: t } = findTask(url.searchParams.get('taskId'));
      const here = [Number(body.get('latitude')), Number(body.get('longitude'))];
      if (j.latitude != null && meters(here, [j.latitude, j.longitude]) > 150) throw fail(403, 'You are too far from the job.', 'OUTSIDE_GEOFENCE');
      const file = body.get('file');
      if (!file?.size) throw fail(400, 'No file');
      const photo = {
        id: id(), takenByName: `${WORKERS[me].firstName} ${WORKERS[me].lastName}`, photoTakenAt: body.get('photoTakenAt'), comment: body.get('comment'),
        url: `data:${file.type || 'image/jpeg'};base64,${Buffer.from(await file.arrayBuffer()).toString('base64')}`,
      };
      t.photos.push(photo);
      return { data: { photo } };
    }
  }
  const one = /^\/api\/worker\/jobs\/(\w+)$/.exec(url.pathname);
  const found = one && mine.find((j) => j.id === one[1]);
  if (!found) throw fail(404, 'Not found');
  if (req.method === 'PATCH') Object.assign(found, { status: body.status, completedAt: body.status === 'completed' ? new Date().toISOString() : null });
  return { data: found };
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, ORIGIN);
  let status = 200, out;
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const type = req.headers['content-type'] ?? '';
    let body = {};
    if (type.startsWith('multipart/form-data')) {
      // The real server refuses form uploads that don't come from its own address.
      if (req.headers.origin !== ORIGIN) throw fail(403, 'Cross-site POST form submissions are forbidden');
      body = await new Response(raw, { headers: { 'content-type': type } }).formData();
    } else if (raw.length) body = JSON.parse(raw);
    out = await handle(req, url, body);
  } catch (e) {
    status = e.status ?? 500;
    out = { data: { error: e.message, code: e.code } };
  }
  console.log(req.method, url.pathname, status, status >= 400 ? out.data.error : '');
  res.writeHead(status, { 'Content-Type': 'application/json', ...(out.cookie ? { 'Set-Cookie': out.cookie } : {}) });
  res.end(JSON.stringify(out.data));
}).listen(PORT, 'localhost', () => console.log(`Sample Indigo server at ${ORIGIN}. Sign in as devon@example.com, password sample-pass, or with the code MLN-TEST22.`));
