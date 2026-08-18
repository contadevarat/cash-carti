# CLAUDE.md

## What this repo actually is

A minimal Angular app (`ng generate`d scaffold, cookie-based login) used as a **local sandbox**
to prototype a Playwright multi-user testing pattern before applying it to the real target
environment described below. `userA.json` / `userB.json` are Playwright `storageState` files
representing two independently authenticated sessions (different `token` cookie per user) —
the local stand-in for "admin" and "client" identities.

## Real-world goal this is prototyping toward

Testing whether an action performed by an **admin** user is correctly reflected for a **client**
user, where both users are SSO-authenticated (Kerberos) into the same internal web app ("the X
app"), but each runs inside a separate remote Windows session, not a local browser tab.

Actual target topology:

- Browser → **VMware Horizon** (HTML Access, Blast Extreme) → jumphost desktop
- From the jumphost → **vSphere** console → target VM
- Target VM: a real Windows logon as a specific domain user → browser → X app (SSO via Kerberos,
  tied to that Windows user)

## Key conclusion from design discussion

Driving this through Playwright at the outer Horizon tab **does not work well**: Horizon's
HTML Access renders the jumphost desktop into a single `<canvas>`, and the vSphere console
opened from inside it is *not* a separate browser tab — it's more pixels drawn into that same
canvas. So there is no DOM to select against past the outer browser chrome; only coordinate
clicks/keystrokes and screenshot/OCR verification are possible that way, which is fragile
(compression artifacts, propagation latency, layout drift).

**Preferred architecture instead** (assuming a third machine, "C", has real network access to
the two target VMs "A" = admin, "B" = client, alongside/instead of going through Horizon):

- On VM A and VM B, run Playwright's own **server mode** (`npx playwright run-server --port
  3000`), started inside the actual interactive logged-in Windows session (not a background
  service — Kerberos SSO and UI automation both need the real interactive desktop session).
  This spawns and owns a real local browser under that logged-in user, so SSO fires naturally
  exactly as it would for a human.
- No custom agent/REST layer needed — `run-server` exposes the full native Playwright protocol
  over WebSocket. From C: `chromium.connect('ws://A:3000/')` returns a real `Browser` object
  with normal locators, auto-waiting, and `expect()` — the test code on C *is* the automation,
  it just executes against a remote browser.
- VM "C" runs a normal `@playwright/test` suite that opens two remote connections (one to A, one
  to B) and drives/asserts against them directly, using `expect.poll(...)` / built-in
  auto-waiting to handle propagation delay between the admin's action and the client seeing it
  reflected.
- Alternative if a specific already-authenticated browser instance must be reused rather than
  letting Playwright spawn a fresh one: launch that browser with `--remote-debugging-port` and
  use `chromium.connectOverCDP()` instead of `run-server`/`connect()`.
- Security note: the `run-server`/CDP port grants full control of that browser session to
  anyone who can reach it — firewall it to only accept connections from C, don't expose it
  beyond the internal network.
- Alternative transport if opening ports between C/A/B is a problem at all: WinRM
  (`Invoke-Command -ComputerName A/B`) to run a local Playwright script per step instead.

Sketch (VM A and VM B just run the CLI, no custom code; VM C runs the spec below):

```bash
# On VM A and VM B, inside the interactive logged-in Windows session:
npx playwright run-server --port 3000
```

```ts
// On VM C, a normal @playwright/test spec — no browser launched locally,
// just two remote connections to A's and B's run-server instances.
import { test, expect, chromium } from '@playwright/test';

test('admin action reflects to client', async () => {
  const adminBrowser = await chromium.connect('ws://A:3000/');
  const clientBrowser = await chromium.connect('ws://B:3000/');

  const adminPage = await adminBrowser.newPage();
  const clientPage = await clientBrowser.newPage();

  await adminPage.goto('https://x-app.internal');
  await clientPage.goto('https://x-app.internal');

  // admin action
  await adminPage.getByRole('button', { name: 'Promote User' }).click();
  await adminPage.getByLabel('User').fill('42');
  await adminPage.getByRole('button', { name: 'Confirm' }).click();

  // client sees it reflected — built-in auto-waiting handles propagation delay
  await expect(clientPage.getByTestId('role-badge')).toHaveText('admin', { timeout: 15_000 });

  await adminBrowser.close();
  await clientBrowser.close();
});
```

## Open items / not yet decided

- Confirm exact step functions needed against the real X app (e.g. `promoteUser`,
  `getUserRole`) — not yet defined against the actual app.
- Whether to build the agent.js + orchestrator scaffold in this repo or a separate one once the
  local Angular sandbox pattern is validated.
