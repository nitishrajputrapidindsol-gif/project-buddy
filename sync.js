// Project Buddy sync: keeps the local data in step with one row per user in Supabase.
// Local storage stays the source the app reads from; this module merges remote changes in
// and pushes local changes out. Works offline and catches up when back online.

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const PUSH_DELAY_MS = 800;

export const isConfigured = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

// Merge two copies of the synced data. Each project carries updatedAt; the newer copy wins.
// Deleted projects are remembered in `deleted` (id → time) so they don't come back.
export function merge(a = {}, b = {}) {
  const deleted = { ...(a.deleted || {}) };
  for (const [id, t] of Object.entries(b.deleted || {})) deleted[id] = Math.max(deleted[id] || 0, t);

  const byId = new Map();
  for (const p of [...(a.projects || []), ...(b.projects || [])]) {
    const cur = byId.get(p.id);
    if (!cur || (p.updatedAt || 0) > (cur.updatedAt || 0)) byId.set(p.id, p);
  }
  const projects = [...byId.values()]
    .filter((p) => !(deleted[p.id] >= (p.updatedAt || 0)))
    .sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0));
  return { projects, deleted };
}

const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

/**
 * @param {object} opts
 * @param {() => {projects: any[], deleted: object}} opts.getData  current local data
 * @param {(data: {projects: any[], deleted: object}) => void} opts.applyData  replace local data
 * @param {(s: {status: string, email?: string, message?: string}) => void} opts.onStatus
 */
export function createSync({ getData, applyData, onStatus }) {
  let client = null;
  let user = null;
  let channel = null;
  let lastRemote = null; // the data as we last saw it on the server
  let pushTimer = null;
  let pushing = false;
  let pushAgain = false;

  const status = (s, extra = {}) => onStatus({ status: s, email: user?.email, ...extra });

  async function init() {
    if (!isConfigured()) { onStatus({ status: 'off' }); return; }
    try {
      const { createClient } = await import(SUPABASE_JS);
      client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      });
    } catch (e) {
      console.warn('Sync unavailable', e);
      onStatus({ status: 'offline', message: 'Sync unavailable (offline?). Changes are saved on this device.' });
      return;
    }

    client.auth.onAuthStateChange((_event, session) => {
      const next = session?.user || null;
      if (next?.id === user?.id) { user = next; return; }
      stop();
      user = next;
      if (user) start(); else status('signed-out');
    });

    const { data } = await client.auth.getSession();
    if (!data.session) status('signed-out');

    window.addEventListener('online', () => user && pull());
    window.addEventListener('offline', () => user && status('offline'));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && user) pull();
    });
  }

  function start() {
    // Clean up the sign-in link's tokens from the address bar.
    if (location.hash.includes('access_token')) history.replaceState(null, '', location.pathname + location.search);
    pull();
    channel = client
      .channel(`user_data:${user.id}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'user_data', filter: `user_id=eq.${user.id}` },
        (payload) => { if (payload.new?.data) receive(payload.new.data); })
      .subscribe();
  }

  function stop() {
    if (channel) { client.removeChannel(channel); channel = null; }
    clearTimeout(pushTimer);
    lastRemote = null;
  }

  // Bring remote data in, merge it with ours, and push back anything the server is missing.
  function receive(remote) {
    lastRemote = remote;
    const merged = merge(getData(), remote);
    if (!same(merged, getData())) applyData(merged);
    if (!same(merged, merge({}, remote))) schedulePush(0);
    else status('synced');
  }

  async function pull() {
    if (!client || !user) return;
    if (!navigator.onLine) { status('offline'); return; }
    status('syncing');
    const { data, error } = await client.from('user_data').select('data').eq('user_id', user.id).maybeSingle();
    if (error) { status('error', { message: error.message }); return; }
    receive(data?.data || {});
  }

  function schedulePush(delay = PUSH_DELAY_MS) {
    if (!client || !user) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, delay);
  }

  async function push() {
    if (!client || !user) return;
    const local = getData();
    if (lastRemote && same(merge({}, local), merge({}, lastRemote))) { status('synced'); return; }
    if (!navigator.onLine) { status('offline'); return; }
    if (pushing) { pushAgain = true; return; }
    pushing = true;
    status('syncing');
    const { error } = await client.from('user_data').upsert({
      user_id: user.id,
      data: local,
      updated_at: new Date().toISOString(),
    });
    pushing = false;
    if (error) { status('error', { message: error.message }); return; }
    lastRemote = local;
    status('synced');
    if (pushAgain) { pushAgain = false; push(); }
  }

  async function signIn(email) {
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: location.origin + location.pathname },
    });
    if (error) throw error;
  }

  async function signOut() {
    await client.auth.signOut();
  }

  // Called by the app whenever local data changes.
  const changed = () => { if (user) schedulePush(); };

  return { init, changed, signIn, signOut, syncNow: pull };
}
