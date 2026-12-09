// Project Buddy — projects and tasks, saved in the browser (localStorage)
// and synced across devices through Supabase when signed in (see sync.js).

import { createSync } from './sync.js';

const STORAGE_KEY = 'project-buddy:v1';
const COLORS = ['#4f46e5', '#0891b2', '#16a34a', '#d97706', '#dc2626', '#db2777', '#7c3aed', '#475569'];
const STATUS_LABEL = { todo: 'To do', doing: 'In progress', done: 'Done' };
const NEXT_STATUS = { todo: 'doing', doing: 'done', done: 'todo' };
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

const $ = (id) => document.getElementById(id);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

// ---------- State ----------
let state = load();
let filter = 'all';
let query = '';
let editingProjectId = null;
let editingTaskId = null;
let selectedColor = COLORS[0];

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (data && Array.isArray(data.projects)) return { deleted: {}, ...data };
  } catch { /* fall through to a fresh state */ }
  return { projects: [], deleted: {}, activeId: null };
}

function saveLocal() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (e) { console.warn('Could not save', e); }
}

function save() {
  saveLocal();
  sync.changed();
}

// Mark a project as changed so the newest copy wins when devices sync.
function touch(project) {
  project.updatedAt = Date.now();
}

const sync = createSync({
  getData: () => ({ projects: state.projects, deleted: state.deleted }),
  applyData: (data) => {
    state.projects = data.projects;
    state.deleted = data.deleted;
    if (!activeProject()) state.activeId = state.projects[0]?.id || null;
    saveLocal();
    render();
  },
  onStatus: renderAccount,
});

const activeProject = () => state.projects.find((p) => p.id === state.activeId) || null;

// ---------- Dates ----------
function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: y === new Date().getFullYear() ? undefined : 'numeric' });
}
function daysUntil(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(y, m - 1, d) - today) / 86400000);
}
function dueLabel(iso) {
  const n = daysUntil(iso);
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  if (n < 0) return `Overdue · ${formatDate(iso)}`;
  return `Due ${formatDate(iso)}`;
}

// ---------- Rendering ----------
function render() {
  renderSidebar();
  const project = activeProject();
  $('emptyState').hidden = state.projects.length > 0;
  $('projectView').hidden = !project;
  $('projectActions').hidden = !project;

  if (!project) {
    $('projectTitle').textContent = 'Project Buddy';
    $('projectMeta').textContent = state.projects.length ? 'Pick a project from the list.' : '';
    document.title = 'Project Buddy';
    return;
  }

  document.title = `${project.name} · Project Buddy`;
  $('projectTitle').textContent = project.name;
  const meta = [];
  if (project.description) meta.push(project.description);
  if (project.deadline) meta.push(`Deadline: ${formatDate(project.deadline)}`);
  $('projectMeta').textContent = meta.join(' · ');

  const total = project.tasks.length;
  const done = project.tasks.filter((t) => t.status === 'done').length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  $('progressPct').textContent = `${pct}%`;
  $('progressCount').textContent = `${done} of ${total} tasks done`;
  $('progressBar').style.width = `${pct}%`;

  renderTasks(project);
}

function renderSidebar() {
  const list = $('projectList');
  list.replaceChildren(...state.projects.map((p) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.className = p.id === state.activeId ? 'active' : '';
    btn.dataset.id = p.id;
    const open = p.tasks.filter((t) => t.status !== 'done').length;
    btn.innerHTML = `<span class="dot"></span><span class="name"></span><span class="count"></span>`;
    btn.querySelector('.dot').style.background = p.color;
    btn.querySelector('.name').textContent = p.name;
    btn.querySelector('.count').textContent = open || '';
    li.append(btn);
    return li;
  }));
}

function visibleTasks(project) {
  const q = query.trim().toLowerCase();
  return project.tasks
    .filter((t) => filter === 'all' || t.status === filter)
    .filter((t) => !q || t.title.toLowerCase().includes(q) || (t.notes || '').toLowerCase().includes(q))
    .sort((a, b) => {
      if ((a.status === 'done') !== (b.status === 'done')) return a.status === 'done' ? 1 : -1;
      if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
      if (!!a.due !== !!b.due) return a.due ? -1 : 1;
      if (a.priority !== b.priority) return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      return a.createdAt - b.createdAt;
    });
}

function renderTasks(project) {
  const tasks = visibleTasks(project);
  $('noTasks').hidden = tasks.length > 0;
  $('noTasks').textContent = project.tasks.length ? 'No tasks match.' : 'No tasks yet — add one above.';

  $('taskList').replaceChildren(...tasks.map((t) => {
    const li = document.createElement('li');
    li.className = `task ${t.status}`;
    li.dataset.id = t.id;

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = t.status === 'done';
    cb.setAttribute('aria-label', `Mark "${t.title}" as done`);
    cb.dataset.action = 'toggle';

    const body = document.createElement('div');
    body.className = 'task-body';
    body.dataset.action = 'edit';
    const title = document.createElement('div');
    title.className = 'task-title';
    title.textContent = t.title;
    const meta = document.createElement('div');
    meta.className = 'task-meta';
    const pr = document.createElement('span');
    pr.className = `badge ${t.priority}`;
    pr.textContent = t.priority[0].toUpperCase() + t.priority.slice(1);
    meta.append(pr);
    if (t.status === 'doing') {
      const s = document.createElement('span');
      s.className = 'badge doing';
      s.textContent = 'In progress';
      meta.append(s);
    }
    if (t.due) {
      const d = document.createElement('span');
      d.textContent = dueLabel(t.due);
      if (t.status !== 'done' && daysUntil(t.due) < 0) d.className = 'overdue';
      meta.append(d);
    }
    if (t.notes) {
      const n = document.createElement('span');
      n.textContent = '📝 Notes';
      meta.append(n);
    }
    body.append(title, meta);

    const statusBtn = document.createElement('button');
    statusBtn.className = 'btn status-btn';
    statusBtn.dataset.action = 'cycle';
    statusBtn.textContent = t.status === 'todo' ? 'Start' : t.status === 'doing' ? 'Finish' : 'Reopen';

    li.append(cb, body, statusBtn);
    return li;
  }));
}

// ---------- Projects ----------
function renderSwatches() {
  $('swatches').replaceChildren(...COLORS.map((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `swatch${c === selectedColor ? ' selected' : ''}`;
    b.style.background = c;
    b.setAttribute('aria-label', `Colour ${c}`);
    b.addEventListener('click', () => { selectedColor = c; renderSwatches(); });
    return b;
  }));
}

function openProjectDialog(project = null) {
  editingProjectId = project ? project.id : null;
  $('projectDialogTitle').textContent = project ? 'Edit project' : 'New project';
  $('projectName').value = project ? project.name : '';
  $('projectDesc').value = project ? project.description || '' : '';
  $('projectDeadline').value = project ? project.deadline || '' : '';
  selectedColor = project ? project.color : COLORS[state.projects.length % COLORS.length];
  renderSwatches();
  closeSidebar();
  $('projectDialog').showModal();
  $('projectName').focus();
}

$('projectDialog').addEventListener('close', () => {
  if ($('projectDialog').returnValue !== 'save') return;
  const name = $('projectName').value.trim();
  if (!name) return;
  const fields = {
    name,
    description: $('projectDesc').value.trim(),
    deadline: $('projectDeadline').value || null,
    color: selectedColor,
  };
  if (editingProjectId) {
    const project = state.projects.find((p) => p.id === editingProjectId);
    if (!project) return;
    Object.assign(project, fields);
    touch(project);
  } else {
    const now = Date.now();
    const project = { id: uid(), tasks: [], createdAt: now, updatedAt: now, ...fields };
    state.projects.push(project);
    state.activeId = project.id;
    filter = 'all';
    query = '';
    syncFilterUI();
  }
  save();
  render();
});

function deleteProject() {
  const project = activeProject();
  if (!project) return;
  const n = project.tasks.length;
  if (!confirm(`Delete "${project.name}"${n ? ` and its ${n} task${n === 1 ? '' : 's'}` : ''}? This can't be undone.`)) return;
  state.projects = state.projects.filter((p) => p.id !== project.id);
  state.deleted[project.id] = Date.now();
  state.activeId = state.projects[0]?.id || null;
  save();
  render();
}

// ---------- Tasks ----------
function addTask(e) {
  e.preventDefault();
  const project = activeProject();
  const title = $('taskTitle').value.trim();
  if (!project || !title) return;
  project.tasks.push({
    id: uid(),
    title,
    notes: '',
    status: 'todo',
    priority: $('taskPriority').value,
    due: $('taskDue').value || null,
    createdAt: Date.now(),
  });
  touch(project);
  $('taskTitle').value = '';
  $('taskDue').value = '';
  $('taskPriority').value = 'medium';
  if (filter === 'done') { filter = 'all'; syncFilterUI(); }
  save();
  render();
  $('taskTitle').focus();
}

function findTask(id) {
  return activeProject()?.tasks.find((t) => t.id === id);
}

function openTaskDialog(task) {
  editingTaskId = task.id;
  $('editTaskTitle').value = task.title;
  $('editTaskNotes').value = task.notes || '';
  $('editTaskStatus').value = task.status;
  $('editTaskPriority').value = task.priority;
  $('editTaskDue').value = task.due || '';
  $('taskDialog').showModal();
}

$('taskDialog').addEventListener('close', () => {
  const action = $('taskDialog').returnValue;
  const project = activeProject();
  const task = findTask(editingTaskId);
  if (!project || !task) return;
  if (action === 'delete') {
    if (!confirm(`Delete task "${task.title}"?`)) return;
    project.tasks = project.tasks.filter((t) => t.id !== task.id);
  } else if (action === 'save') {
    const title = $('editTaskTitle').value.trim();
    if (!title) return;
    Object.assign(task, {
      title,
      notes: $('editTaskNotes').value.trim(),
      status: $('editTaskStatus').value,
      priority: $('editTaskPriority').value,
      due: $('editTaskDue').value || null,
    });
  } else {
    return;
  }
  touch(project);
  save();
  render();
});

$('taskList').addEventListener('click', (e) => {
  const li = e.target.closest('.task');
  if (!li) return;
  const task = findTask(li.dataset.id);
  if (!task) return;
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'toggle') {
    task.status = e.target.checked ? 'done' : 'todo';
  } else if (action === 'cycle') {
    task.status = NEXT_STATUS[task.status];
  } else if (action === 'edit') {
    openTaskDialog(task);
    return;
  } else {
    return;
  }
  touch(activeProject());
  save();
  render();
});

// ---------- Filters, search, navigation ----------
function syncFilterUI() {
  document.querySelectorAll('#filters .chip').forEach((c) => c.classList.toggle('active', c.dataset.filter === filter));
  $('search').value = query;
}

$('filters').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  filter = chip.dataset.filter;
  syncFilterUI();
  render();
});

$('search').addEventListener('input', (e) => {
  query = e.target.value;
  render();
});

$('projectList').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id]');
  if (!btn) return;
  state.activeId = btn.dataset.id;
  filter = 'all';
  query = '';
  syncFilterUI();
  save();
  closeSidebar();
  render();
});

function openSidebar() { $('sidebar').classList.add('open'); $('scrim').hidden = false; }
function closeSidebar() { $('sidebar').classList.remove('open'); $('scrim').hidden = true; }

$('menuBtn').addEventListener('click', openSidebar);
$('scrim').addEventListener('click', closeSidebar);
$('newProjectBtn').addEventListener('click', () => openProjectDialog());
$('emptyNewProjectBtn').addEventListener('click', () => openProjectDialog());
$('editProjectBtn').addEventListener('click', () => openProjectDialog(activeProject()));
$('deleteProjectBtn').addEventListener('click', deleteProject);
$('addTaskForm').addEventListener('submit', addTask);

// ---------- Account / sync ----------
const SYNC_LABEL = {
  synced: 'All changes synced',
  syncing: 'Syncing…',
  offline: 'Offline — will sync when back online',
  error: 'Sync problem',
};

function showAccountMsg(text, isError = false) {
  const el = $('accountMsg');
  el.textContent = text || '';
  el.hidden = !text;
  el.classList.toggle('error', isError);
}

function renderAccount({ status, email, message }) {
  $('syncOff').hidden = status !== 'off';
  $('signInForm').hidden = status !== 'signed-out';
  $('signedIn').hidden = status === 'off' || status === 'signed-out';
  if (status === 'off') {
    showAccountMsg('');
    return;
  }
  if (email) $('userEmail').textContent = email;
  if (SYNC_LABEL[status]) {
    $('syncLabel').textContent = SYNC_LABEL[status];
    $('syncDot').className = `sync-dot ${status}`;
  }
  if (status === 'error') showAccountMsg(message || 'Could not sync. Your changes are kept on this device.', true);
  else if (message) showAccountMsg(message);
  else if (status !== 'signed-out') showAccountMsg('');
}

$('signInForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('signInEmail').value.trim();
  if (!email) return;
  $('signInBtn').disabled = true;
  showAccountMsg('Sending…');
  try {
    await sync.signIn(email);
    showAccountMsg(`Check ${email} and open the sign-in link on this device.`);
  } catch (err) {
    showAccountMsg(err.message || 'Could not send the link.', true);
  } finally {
    $('signInBtn').disabled = false;
  }
});

$('signOutBtn').addEventListener('click', async () => {
  await sync.signOut();
  showAccountMsg('Signed out. Your data stays on this device.');
});

$('syncNowBtn').addEventListener('click', () => sync.syncNow());

if (!activeProject() && state.projects.length) state.activeId = state.projects[0].id;
render();
sync.init();
