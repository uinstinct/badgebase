# Test site

Our own static website on Cloudflare, using the Edge Include on its homepage.
`/server` exercises the Server Include and `/script` the Script Include.

Set the `SERVICE_URL` and `SITE_ID` variables. [worker.js](worker.js) writes them into the pages.
`public/badgebase.js` is a link to the Script Include.

`test/includes.test.ts` runs it together with the service.
