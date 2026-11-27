const API = '/app-api/api';

const elements = {
  status: document.getElementById('status'),
  config: document.getElementById('config'),
  profiles: document.getElementById('profiles'),
  notes: document.getElementById('notes'),
  buckets: document.getElementById('buckets'),
  objects: document.getElementById('objects'),
  queryResult: document.getElementById('queryResult'),
  profileSelect: document.getElementById('profileSelect'),
  bucketSelect: document.getElementById('bucketSelect'),
  reviewPanel: document.getElementById('reviewPanel'),
  reviewStatement: document.getElementById('reviewStatement'),
  reviewMeta: document.getElementById('reviewMeta'),
};

let pendingMutation = null;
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
    'No profiles yet. Add one below.',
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
    'No notes yet. Add one below.',
  );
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
  await loadBuckets();
  await loadObjects();
}

function showReview(envelope, apply) {
  pendingMutation = apply;
  elements.reviewPanel.hidden = false;
  elements.reviewStatement.textContent = envelope.statement;
  elements.reviewMeta.textContent =
    `${envelope.operation} on ${envelope.table} · fingerprint ${envelope.fingerprint} · ${envelope.confirmation}`;
}

function hideReview() {
  pendingMutation = null;
  elements.reviewPanel.hidden = true;
  elements.reviewStatement.textContent = '';
  elements.reviewMeta.textContent = '';
}

async function requestMutation(payload) {
  const envelope = await api('/mutate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (envelope.requiresConfirmation) {
    showReview(envelope, () =>
      api('/mutate', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          fingerprint: envelope.fingerprint,
          confirmation: envelope.confirmation,
        }),
      }),
    );
    return;
  }

  hideReview();
  await loadAll();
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

document.getElementById('cancelMutation').addEventListener('click', hideReview);

document.getElementById('runSql').addEventListener('click', async () => {
  try {
    const body = await api('/query', {
      method: 'POST',
      body: JSON.stringify({ sql: document.getElementById('sql').value }),
    });
    resetTable(elements.queryResult);
    renderTable(elements.queryResult, body.columns.map((key) => ({ key, label: key })), body.rows, 'Query returned no rows.');
  } catch (error) {
    showError(error);
  }
});

loadAll().catch(showError);
