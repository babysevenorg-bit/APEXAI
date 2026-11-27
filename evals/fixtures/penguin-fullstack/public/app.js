const API = '/app-api/api';
const CONSOLE_TABLE_URL = '/_apex/db?view=tables&table=penguin_users';
const PAGES = ['overview', 'register', 'records', 'storage', 'sql'];
const REGISTERED_COLUMNS = [
  { key: 'id', label: 'id' },
  { key: 'handle', label: 'handle' },
  { key: 'email', label: 'email' },
  { key: 'display_name', label: 'display name' },
  { key: 'owner', label: 'owner' },
];

const elements = {
  status: document.getElementById('status'),
  config: document.getElementById('config'),
  profiles: document.getElementById('profiles'),
  notes: document.getElementById('notes'),
  registeredUsers: document.getElementById('registeredUsers'),
  buckets: document.getElementById('buckets'),
  objects: document.getElementById('objects'),
  queryResult: document.getElementById('queryResult'),
  profileSelect: document.getElementById('profileSelect'),
  bucketSelect: document.getElementById('bucketSelect'),
  sql: document.getElementById('sql'),
  registrationForm: document.getElementById('registerForm'),
  registrationResult: document.getElementById('registrationResult'),
  registrationSummary: document.getElementById('registrationSummary'),
  registrationUserId: document.getElementById('registrationUserId'),
  registrationConsoleLink: document.getElementById('registrationConsoleLink'),
  verifiedPanel: document.getElementById('verifiedPanel'),
  verifiedRow: document.getElementById('verifiedRow'),
  reviewPanel: document.getElementById('reviewPanel'),
  reviewStatement: document.getElementById('reviewStatement'),
  reviewMeta: document.getElementById('reviewMeta'),
};

let pendingMutation = null;
let pendingTable = '';
let profiles = [];
let buckets = [];

function showError(error) {
  elements.status.hidden = false;
  elements.status.textContent = error instanceof Error ? error.message : String(error);
}

function clearError() {
  elements.status.hidden = true;
  elements.status.textContent = '';
}

async function api(path, options = {}) {
  clearError();
  const response = await fetch(API + path, {
    ...options,
    headers: options.body ? { 'content-type': 'application/json', ...(options.headers || {}) } : options.headers,
  });
  const text = await response.text();
  let body;

  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(text || `Request failed with ${response.status}.`);
  }

  if (!response.ok || body.error) {
    throw new Error(body.error || `Request failed with ${response.status}.`);
  }

  return body;
}

function renderTable(target, columns, rows, emptyMessage) {
  const tbody = target.querySelector('tbody');
  tbody.textContent = '';

  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = Math.max(columns.length, 1);
    td.textContent = emptyMessage;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  const head = document.createElement('tr');
  columns.forEach((column) => {
    const th = document.createElement('th');
    th.textContent = column.label;
    head.appendChild(th);
  });
  target.prepend(head);

  rows.forEach((row) => {
    const tr = document.createElement('tr');
    columns.forEach((column) => {
      const td = document.createElement('td');
      const value = row[column.key];
      if (column.link) {
        const link = document.createElement('a');
        link.textContent = String(value ?? column.link.label);
        link.href = column.link.href(row);
        td.appendChild(link);
      } else {
        td.textContent = value === null || value === undefined ? '—' : String(value);
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

function resetTable(target) {
  const head = target.querySelector('tr');
  if (head && head.querySelector('th')) {
    head.remove();
  }
}

function currentPage() {
  const page = (window.location.hash || '').replace(/^#\/?/, '').split(/[?/]/)[0];
  return PAGES.includes(page) ? page : 'overview';
}

function renderRoute() {
  const page = currentPage();
  document.querySelectorAll('section[data-page]').forEach((section) => {
    section.hidden = section.dataset.page !== page;
  });
  document.querySelectorAll('#pageNav a[data-page]').forEach((link) => {
    const active = link.dataset.page === page;
    link.classList.toggle('active', active);
    if (active) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
  document.title = `Penguin Demo — ${page[0].toUpperCase() + page.slice(1)} · Apex`;
}

async function loadConfig() {
  const config = await api('/penguin/config');
  const permissions = [
    config.permissions.rowOwnership ? 'owner fields on' : 'owner fields optional',
    config.permissions.privateBucketsByDefault ? 'private buckets by default' : 'shared buckets by default',
    config.permissions.allowAnonymousRead ? 'anonymous read allowed' : 'anonymous read denied',
  ].join(' · ');

  elements.config.textContent =
    `${config.name} · ${config.mode} mode · port ${config.port} · ${config.buckets.length} bucket(s) · ${permissions}. ` +
    (config.mode === 'serverless'
      ? 'The handler is serverless-ready; hosting is Connectable until configured.'
      : 'The local server is running.');
}

async function loadProfiles() {
  const body = await api('/rows?table=demo_profiles&limit=100');
  profiles = body.rows;
  resetTable(elements.profiles);
  renderTable(
    elements.profiles,
    [
      { key: 'id', label: 'id' },
      { key: 'handle', label: 'handle' },
      { key: 'display_name', label: 'display name' },
      { key: 'owner', label: 'owner' },
    ],
    profiles,
    'No profiles yet. Add one on the Records page.',
  );

  const select = elements.profileSelect;
  select.textContent = '';
  profiles.forEach((profile) => {
    const option = document.createElement('option');
    option.value = String(profile.id);
    option.textContent = `${profile.handle} (${profile.display_name})`;
    select.appendChild(option);
  });
}

async function loadNotes() {
  const body = await api('/rows?table=demo_notes&limit=100');
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));
  const rows = body.rows.map((note) => ({ ...note, profile: byId.get(note.profile_id)?.handle || `#${note.profile_id}` }));
  resetTable(elements.notes);
  renderTable(
    elements.notes,
    [
      { key: 'id', label: 'id' },
      { key: 'title', label: 'title' },
      { key: 'profile', label: 'profile (FK)' },
      { key: 'owner', label: 'owner' },
    ],
    rows,
    'No notes yet. Add one on the Records page.',
  );
}

async function loadRegisteredUsers() {
  try {
    const body = await api('/rows?table=penguin_users&limit=100');
    resetTable(elements.registeredUsers);
    renderTable(
      elements.registeredUsers,
      REGISTERED_COLUMNS,
      body.rows,
      'No registrations yet. Register a user and apply the reviewed insert.',
    );
  } catch {
    // Older local databases need a server restart to apply 0003_registration.sql.
    resetTable(elements.registeredUsers);
    renderTable(
      elements.registeredUsers,
      REGISTERED_COLUMNS,
      [],
      'The registration table is not ready. Restart the Penguin DB server to apply 0003_registration.sql.',
    );
  }
}

async function loadBuckets() {
  const body = await api('/penguin/buckets');
  buckets = body.buckets;
  resetTable(elements.buckets);
  renderTable(
    elements.buckets,
    [
      { key: 'name', label: 'bucket' },
      { key: 'is_private', label: 'private' },
      { key: 'created_at', label: 'created' },
    ],
    buckets,
    'No buckets yet.',
  );

  const selected = elements.bucketSelect.value;
  elements.bucketSelect.textContent = '';
  buckets.forEach((bucket) => {
    const option = document.createElement('option');
    option.value = bucket.name;
    option.textContent = `${bucket.name}${bucket.is_private ? ' (private)' : ''}`;
    elements.bucketSelect.appendChild(option);
  });

  if (buckets.some((bucket) => bucket.name === selected)) {
    elements.bucketSelect.value = selected;
  }
}

async function loadObjects() {
  const bucket = elements.bucketSelect.value;
  resetTable(elements.objects);

  if (!bucket) {
    renderTable(elements.objects, [{ key: 'object_name', label: 'object' }], [], 'Choose a bucket first.');
    return;
  }

  const body = await api('/penguin/objects?bucket=' + encodeURIComponent(bucket));
  renderTable(
    elements.objects,
    [
      { key: 'object_name', label: 'object' },
      { key: 'owner', label: 'owner' },
      { key: 'size_bytes', label: 'bytes' },
      {
        key: 'object_name',
        label: 'download',
        link: {
          label: 'Download',
          href: (row) =>
            API +
            '/penguin/objects/download?bucket=' +
            encodeURIComponent(row.bucket) +
            '&name=' +
            encodeURIComponent(row.object_name),
        },
      },
    ],
    body.objects,
    'No files in this bucket yet.',
  );
}

async function loadAll() {
  await loadConfig();
  await loadProfiles();
  await loadNotes();
  await loadRegisteredUsers();
  await loadBuckets();
  await loadObjects();
}

function showReview(envelope, apply) {
  pendingMutation = apply;
  pendingTable = envelope.table;
  elements.reviewPanel.hidden = false;
  elements.reviewStatement.textContent = envelope.statement;
  elements.reviewMeta.textContent =
    `${envelope.operation} on ${envelope.table} · fingerprint ${envelope.fingerprint} · ${envelope.confirmation}`;
  elements.reviewPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function hideReview() {
  pendingMutation = null;
  pendingTable = '';
  elements.reviewPanel.hidden = true;
  elements.reviewStatement.textContent = '';
  elements.reviewMeta.textContent = '';
}

async function requestMutation(payload, onApplied) {
  const envelope = await api('/mutate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (envelope.requiresConfirmation) {
    showReview(envelope, async () => {
      const result = await api('/mutate', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          fingerprint: envelope.fingerprint,
          confirmation: envelope.confirmation,
        }),
      });
      if (onApplied) {
        await onApplied(result);
      }
      return result;
    });
    return;
  }

  hideReview();
  await loadAll();
  if (onApplied) {
    await onApplied(envelope);
  }
}

function hideRegistrationResult() {
  elements.registrationResult.hidden = true;
  elements.registrationSummary.textContent = '';
  elements.registrationUserId.textContent = '';
  elements.registrationConsoleLink.hidden = true;
  elements.registrationConsoleLink.href = CONSOLE_TABLE_URL;
  elements.verifiedPanel.hidden = true;
  resetTable(elements.verifiedRow);
}

document.getElementById('profileForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);

  try {
    await requestMutation({
      operation: 'INSERT',
      table: 'demo_profiles',
      values: {
        handle: String(data.get('handle')),
        display_name: String(data.get('displayName')),
        owner: String(data.get('owner') || 'local'),
      },
    });
    event.currentTarget.reset();
  } catch (error) {
    showError(error);
  }
});

document.getElementById('noteForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);

  try {
    await requestMutation({
      operation: 'INSERT',
      table: 'demo_notes',
      values: {
        profile_id: Number(data.get('profileId')),
        title: String(data.get('title')),
        body: String(data.get('body') || ''),
        owner: String(data.get('owner') || 'local'),
      },
    });
    event.currentTarget.reset();
  } catch (error) {
    showError(error);
  }
});

elements.registrationForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  hideRegistrationResult();

  const values = {
    handle: String(data.get('handle')).trim().toLowerCase(),
    email: String(data.get('email')).trim(),
    display_name: String(data.get('displayName')).trim(),
    owner: String(data.get('owner') || 'local').trim() || 'local',
  };

  try {
    await requestMutation({ operation: 'INSERT', table: 'penguin_users', values }, async (result) => {
      const row = result && result.rows && result.rows[0];
      const id = row && row.id;
      elements.registrationResult.hidden = false;
      elements.registrationSummary.textContent = `Registered ${values.handle}. Apex applied the reviewed INSERT.`;
      elements.registrationUserId.textContent = id === undefined ? 'unknown' : String(id);

      if (id !== undefined) {
        elements.registrationConsoleLink.hidden = false;
        elements.registrationConsoleLink.href =
          '/_apex/db?view=tables&table=penguin_users&highlight=' + encodeURIComponent(String(id));

        const query = 'SELECT id, handle, email, display_name, owner FROM penguin_users WHERE id = ' + Number(id);
        const verified = await api('/query', {
          method: 'POST',
          body: JSON.stringify({ sql: query }),
        });
        resetTable(elements.verifiedRow);
        renderTable(
          elements.verifiedRow,
          verified.columns.map((key) => ({ key, label: key })),
          verified.rows,
          'The row was not found after apply.',
        );
        elements.verifiedPanel.hidden = false;
        elements.sql.value = query + ';';
      }

      form.reset();
    });
  } catch (error) {
    showError(error);
  }
});

document.getElementById('bucketForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);

  try {
    await api('/penguin/buckets', {
      method: 'POST',
      body: JSON.stringify({ name: String(data.get('bucket')) }),
    });
    event.currentTarget.reset();
    await loadBuckets();
    await loadObjects();
  } catch (error) {
    showError(error);
  }
});

document.getElementById('uploadForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const bytes = new TextEncoder().encode(String(data.get('content')));
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });

  try {
    await api('/penguin/objects', {
      method: 'POST',
      body: JSON.stringify({
        bucket: String(data.get('bucket')),
        name: String(data.get('name')),
        contentType: 'text/plain; charset=utf-8',
        owner: String(data.get('owner') || 'local'),
        contentBase64: btoa(binary),
      }),
    });
    await loadObjects();
  } catch (error) {
    showError(error);
  }
});

elements.bucketSelect.addEventListener('change', () => {
  loadObjects().catch(showError);
});

document.getElementById('confirmMutation').addEventListener('click', async () => {
  if (!pendingMutation) {
    return;
  }

  try {
    await pendingMutation();
    hideReview();
    await loadAll();
  } catch (error) {
    showError(error);
  }
});

document.getElementById('cancelMutation').addEventListener('click', () => {
  const wasRegistration = pendingTable === 'penguin_users';
  hideReview();
  if (wasRegistration) {
    hideRegistrationResult();
  }
});

document.getElementById('runSql').addEventListener('click', async () => {
  try {
    const body = await api('/query', {
      method: 'POST',
      body: JSON.stringify({ sql: elements.sql.value }),
    });
    resetTable(elements.queryResult);
    renderTable(elements.queryResult, body.columns.map((key) => ({ key, label: key })), body.rows, 'Query returned no rows.');
  } catch (error) {
    showError(error);
  }
});

window.addEventListener('hashchange', renderRoute);
renderRoute();
loadAll().catch(showError);
