import { isolateRemoteData } from './network.js';

export async function server(context, options) {
  await isolateRemoteData(context, options);
  const rows = new Map();
  const writes = [];
  const authRequests = [];
  let readGate = null;
  let authGate = null;
  await context.route('**/auth/v1/**', async route => {
    authRequests.push(route.request().url());
    if (route.request().url().includes('/logout')) return route.fulfill({ status: 204 });
    const { email } = route.request().postDataJSON();
    const id = email.split('@')[0];
    if (authGate) {
      const gate = authGate;
      authGate = null;
      gate.started();
      await gate.wait;
    }
    return route.fulfill({ json: {
      access_token: `token-${id}`, refresh_token: `refresh-${id}`, expires_in: 86400,
      user: { id, email, user_metadata: { username: id, display_name: `${id} Demo` } },
    } });
  });
  await context.route('**/rest/v1/user_profiles**', async route => {
    const idParam = new URL(route.request().url()).searchParams.get('id') || '';
    const id = idParam.replace(/^eq\./, '') || 'student';
    return route.fulfill({ json: [{ id, username: id, display_name: `${id} Demo`, account_role: 'student' }] });
  });
  await context.route('**/rest/v1/user_progress**', async route => {
    if (route.request().method() === 'POST') {
      const row = route.request().postDataJSON();
      writes.push(row);
      rows.set(row.user_id, row);
      return route.fulfill({ status: 201, body: '' });
    }
    const id = new URL(route.request().url()).searchParams.get('user_id').slice(3);
    const snapshot = rows.get(id);
    if (readGate) {
      const gate = readGate;
      readGate = null;
      gate.started();
      await gate.wait;
    }
    await route.fulfill({ json: snapshot ? [snapshot] : [] }).catch(() => {});
  });
  context.on('request', request => {
    if (request.method() !== 'GET' && request.url().includes('/rest/v1/rpc/')
      && !request.url().endsWith('/get_institution_question_stats')
      && !request.url().endsWith('/find_email_by_identifier')) {
      writes.push({ rpc: request.url(), body: request.postDataJSON() });
    }
  });
  return {
    rows, writes, authRequests,
    holdAuth() {
      let release;
      let started;
      const requested = new Promise(resolve => { started = resolve; });
      authGate = { started, wait: new Promise(resolve => { release = resolve; }) };
      return { requested, release: () => release() };
    },
    holdRead() {
      let release;
      let started;
      const requested = new Promise(resolve => { started = resolve; });
      readGate = { started, wait: new Promise(resolve => { release = resolve; }) };
      return { requested, release: () => release() };
    },
  };
}
