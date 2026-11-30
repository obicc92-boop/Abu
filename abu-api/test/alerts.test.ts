// The bell at the top of Home (src/alerts.ts): a leader's notice reaches its readers' alerts (the group, or one
// part), listed newest first, unread until the bell is opened.
import { describe, expect, it } from 'vitest';

import { send, signUp } from './helpers';

interface Alerts {
  alerts: { title: string; body: string; url: string; kind: string; read: boolean }[];
  unread: number;
}

describe('The bell', () => {
  it('lists a notice for the group, or only its part, unread until opened', async () => {
    const emeka = await signUp('Emeka Nwosu');
    const group = (await send<{ id: string; invite_code: string }>('/groups', 'POST', emeka.cookie, { name: "St. Mary's Choir", type: 'catholic', part: 'B' })).body;
    const adaeze = await signUp('Adaeze Obi');
    await send('/groups/join', 'POST', adaeze.cookie, { code: group.invite_code, part: 'A' });
    const tobi = await signUp('Tobi Adeyemi');
    await send('/groups/join', 'POST', tobi.cookie, { code: group.invite_code, part: 'T' });

    expect((await send(`/groups/${group.id}/notices`, 'POST', emeka.cookie, { body: 'Rehearsal moves to 4:30 PM this Thursday.' })).status).toBe(201);
    expect((await send(`/groups/${group.id}/notices`, 'POST', emeka.cookie, { body: 'Tenors, watch bar 6.', part: 'T' })).status).toBe(201);

    const hers = (await send<Alerts>('/alerts', 'GET', adaeze.cookie)).body;
    expect(hers.alerts.map((a) => [a.kind, a.title, a.body, a.url, a.read])).toEqual([['notice', "Emeka Nwosu · St. Mary's Choir", 'Rehearsal moves to 4:30 PM this Thursday.', '/group', false]]);
    expect(hers.unread).toBe(1);
    expect((await send<Alerts>('/alerts', 'GET', tobi.cookie)).body.alerts.map((a) => a.body)).toEqual(['Tenors, watch bar 6.', 'Rehearsal moves to 4:30 PM this Thursday.']);
    // Not the one who posted it.
    expect((await send<Alerts>('/alerts', 'GET', emeka.cookie)).body.alerts).toEqual([]);

    expect((await send('/alerts/read', 'POST', adaeze.cookie)).status).toBe(200);
    const after = (await send<Alerts>('/alerts', 'GET', adaeze.cookie)).body;
    expect(after.unread).toBe(0);
    expect(after.alerts[0].read).toBe(true);
    expect((await send('/alerts', 'GET', undefined)).status).toBe(401);
  });
});
