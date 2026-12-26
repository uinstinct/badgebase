# Test site

Our own static website on Cloudflare, using the Edge Include on its homepage.
`/server` exercises the Server Include and `/script` the Script Include.

Set the `SERVICE_URL` and `SITE_ID` variables. [worker.js](worker.js) writes them into the pages.
With a domain, `SERVICE_URL` is the domain and `WORKER_URL` the service's own address.
`/plain` is the homepage without any Include (a link to `index.html`).

`test/e2e.test.ts` and `test/includes.test.ts` run it together with the service.
