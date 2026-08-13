# TCM Ville plugin for 0xCMS

This Worker turns the original `tcm-chill` prototype into an authenticated
0xCMS game. The CMS owns sign-in and durable player records; this plugin owns
the server-authoritative simulation and the 3D client.

## Data and request flow

1. A signed-in user opens `/admin/plugins/tcm-ville/` on the CMS origin.
2. The CMS verifies the session and forwards only its trusted `x-cms-user`
   summary to the plugin. CMS cookies and plugin secrets never reach browser
   JavaScript.
3. The plugin finds a `tcm_player` page by the `_pointers.player` value, using
   the CMS user id. It creates the page on the player's first visit.
4. The complete farm is stored as JSON text in `lect.state`; `lect.version`
   records the save generation.
5. Every action reads, advances, applies, and compare-and-swaps that lect. A
   concurrent tab that loses the race reloads and retries instead of silently
   overwriting a newer farm.

The browser still predicts actions with the same shared engine for instant UI,
then reconciles with the authoritative response. Actions are collected in an
ordered client queue and sent as one batch immediately, then no more often than
once every 30 seconds. The Worker validates and applies each batch in order,
and returns one result per action. The copied game source and models live under
`public/`; `npm run build` bundles all executable game code into the single
admin-approved `/assets/game.js` asset.

## Local development

```bash
npm install
npm run build
npm run typecheck
npm test
```

Configure the local CMS connection for development and put the matching
pairwise secret in the Worker secret store:

```bash
npx wrangler secret put PLUGIN_SECRET
npm run kv:setup
npm run kv:setup:preview
npm run dev
```

`CMS_URL` plus `PLUGIN_SECRET` is the single-tenant fallback. Normal deployed
use is automatic multi-tenant enrollment through the `TENANTS` KV binding.

## CMS installation

1. Deploy the plugin and register its Worker URL in 0xCMS.
2. Connect/enroll the CMS tenant and enable the plugin.
3. In Plugins → TCM Ville → Assets, approve both `game.css` and `game.js`.
   Re-approve an asset after any deploy that changes its bytes.
4. In Roles, grant `TCM Ville: play the game` (`tcm-ville:play`) to the Viewer
   role or to a dedicated player role.

Viewers can then enter the admin landing page and the game, but they cannot
list, read, or edit CMS pages unless an administrator separately grants
`content:read` (and `content:write` for mutations). The plugin's own
secret-authenticated API remains scoped to its `tcm_player` page type.

## Generated assets

- `public/assets/game.js` is an esbuild bundle of the game, three.js, and
  anime.js. Keeping it as one pinned asset prevents unapproved imported code.
- `public/assets/game.css` is a utilities-only Tailwind build; it deliberately
  omits Tailwind preflight so the CMS shell is not reset.
- GLB models remain non-executable files loaded from the authenticated plugin
  route.
