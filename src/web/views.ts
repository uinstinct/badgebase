import type { Badge, Preset, Rejection } from "../badges/badge.ts";
import { renderFragment } from "../badges/render.ts";
import type { SiteKey } from "../sites/authorize.ts";
import type { SiteState } from "../sites/state.ts";
import { Html, html } from "./html.ts";
import { setup } from "./setup.ts";

export const presets: Record<Preset, { name: string; about: string }> = {
  muted: { name: "Muted", about: "Grey, coloured on hover" },
  "full-colour": { name: "Full colour", about: "A row at one height" },
  grid: { name: "Grid", about: "Equal tiles" },
  marquee: { name: "Marquee", about: "A slow moving strip" },
  plain: { name: "Plain", about: "No styling, for your own CSS" },
};

/** A form that htmx sends in the background, and that still works without it. */
// While one change is being saved nothing else can be pressed, as the answer replaces the whole page and a
// second action would be dropped without a word.
const form = (action: string, siteId: string | undefined, content: Html, attributes = html``) => html`
<form method="post" action="${action}" enctype="multipart/form-data" hx-post="${action}"
  hx-encoding="multipart/form-data" hx-target="#app" hx-sync="#app:drop" hx-disabled-elt="#app :enabled" ${attributes}>
  ${siteId !== undefined && html`<input type="hidden" name="site" value="${siteId}">`}
  ${content}
</form>`;

const flag = (name: "autofocus" | "disabled" | "checked", on: boolean) => on && new Html(name);

const alert = (message: string | undefined) =>
  message !== undefined &&
  html`<p id="alert" class="alert" role="alert" tabindex="-1" autofocus>${message}</p>`;

export const signedOut = ({
  error,
  siteId = "",
  focus = "",
}: {
  error?: string | undefined;
  siteId?: string;
  focus?: string;
}) => html`
<header class="intro">
  <h1>Badgebase</h1>
  <p>Add launch platform badges to your website without rebuilding it. Paste the snippet, and the Badge is live in
    about 30 seconds.</p>
</header>
${alert(error)}
<div class="choices">
  <section class="card" aria-labelledby="new-title">
    <h2 id="new-title">New website</h2>
    <p>No sign-up and no email. You get a Write Key that lets you change your Badges.</p>
    ${form("/web/create", undefined, html`<button id="create" class="primary" ${flag("autofocus", focus === "create")}>Create a Site</button>`)}
  </section>
  <section class="card" aria-labelledby="open-title">
    <h2 id="open-title">Already have a Site</h2>
    ${form(
      "/web/open",
      undefined,
      html`<label for="open-id">Site ID</label>
      <input id="open-id" name="siteId" value="${siteId}" required autocomplete="username" spellcheck="false">
      <label for="open-key">Write Key</label>
      <input id="open-key" name="writeKey" type="password" required autocomplete="current-password">
      <button>Open Site</button>`,
    )}
  </section>
</div>
<p class="hint agents">Using an agent? Point it at <a href="/llms.txt">/llms.txt</a> and it can do all of this itself.</p>`;

/** The one time the Write Key is shown. */
export const writeKeyNotice = ({ id, writeKey }: SiteKey) => html`
<section class="card key" aria-labelledby="key-title">
  <h2 id="key-title">Save your Write Key now</h2>
  <p><strong>It is shown only this once and can't be recovered.</strong> Anyone who has it can change your Badges.
    This browser remembers it until you sign out; you need it anywhere else, and for your agent.</p>
  <label for="site-id">Site ID (public)</label>
  <div class="row"><input id="site-id" readonly value="${id}">
    <button type="button" data-copy="site-id">Copy</button></div>
  <label for="write-key">Write Key (secret)</label>
  <div class="row"><input id="write-key" readonly value="${writeKey}" autofocus>
    <button type="button" data-copy="write-key">Copy</button></div>
  <button type="button" data-dismiss>I've saved it</button>
</section>`;

export const describeBadge = ({ link, image, text }: Badge) =>
  text || image?.["alt"]?.trim() || link["title"]?.trim() || new URL(link["href"] ?? "").hostname;

const badgeRow = (siteId: string, badge: Badge, index: number, count: number, focus: string) => {
  const name = describeBadge(badge);
  const move = (direction: "up" | "down", disabled: boolean) => {
    const id = `${direction}-${badge.id}`;
    return form(
      `/web/badges/${badge.id}/move`,
      siteId,
      html`<button id="${id}" name="direction" value="${direction}" class="icon" title="Move ${direction}"
        aria-label="Move ${name} ${direction}" ${flag("disabled", disabled)} ${flag("autofocus", focus === id)}>
        ${direction === "up" ? "↑" : "↓"}</button>`,
    );
  };
  return html`<li class="badge">
    <span class="thumb">${badge.image ? html`<img src="${badge.image["src"] ?? ""}" alt="" loading="lazy">` : "Text"}</span>
    <span class="about"><strong>${name}</strong><a href="${badge.link["href"] ?? ""}" rel="noreferrer">${badge.link["href"] ?? ""}</a></span>
    <span class="actions">
      ${move("up", index === 0)}${move("down", index === count - 1)}
      ${form(
        `/web/badges/${badge.id}/remove`,
        siteId,
        html`<button id="remove-${badge.id}" class="danger" aria-label="Remove ${name}"
          ${flag("autofocus", focus === `remove-${badge.id}`)}>Remove</button>`,
      )}
    </span>
  </li>`;
};

/** The Badges as the website will show them: the Fragment itself, inside a Placeholder. */
export const preview = (site: Pick<SiteState, "id" | "badges" | "preset">, shown: Preset) => html`
<p class="hint">${
  shown === site.preset
    ? `${presets[shown].name}, as on your website.`
    : `Previewing ${presets[shown].name}. Your website still uses ${presets[site.preset].name}.`
}</p>
<div class="stage">
  ${site.badges.length === 0 && html`<p class="empty">Your Badges will appear here.</p>`}
  <div data-badgebase="${site.id}" hx-disable>${new Html(renderFragment({ ...site, preset: shown }))}</div>
</div>`;

const presetCard = (site: SiteState, focus: string) => html`
<section class="card" aria-labelledby="preset-title">
  <h2 id="preset-title">Preset</h2>
  ${form(
    "/web/preset",
    site.id,
    html`<fieldset>
      <legend class="visually-hidden">Preset</legend>
      ${Object.entries(presets).map(
        ([value, { name, about }]) => html`<label class="preset">
          <input type="radio" id="preset-${value}" name="preset" value="${value}" hx-get="/web/preview"
            hx-target="#preview" hx-trigger="change" hx-sync="#preview:replace" hx-disabled-elt="unset"
            ${flag("checked", value === site.preset)} ${flag("autofocus", focus === `preset-${value}`)}>
          <span><strong>${name}</strong><small>${about}</small></span>
        </label>`,
      )}
    </fieldset>
    <div id="preview" aria-live="polite">${preview(site, site.preset)}</div>
    <button class="primary">Use this Preset</button>`,
  )}
</section>`;

export interface View {
  readonly site: SiteState;
  /** The service's own address. */
  readonly apiUrl: string;
  /** Where Includes read Fragments from. */
  readonly fragmentsUrl: string;
  /** The id of the element to focus. */
  readonly focus?: string;
  readonly error?: string | undefined;
  readonly rejected?: ReadonlyArray<Rejection> | undefined;
  /** Text to leave in the paste box. */
  readonly paste?: string | undefined;
}

export const signedIn = ({
  site,
  apiUrl,
  fragmentsUrl,
  focus = "",
  error,
  rejected = [],
  paste = "",
}: View) => {
  const step = (name: "undo" | "redo", label: string, possible: boolean) =>
    form(
      `/web/${name}`,
      site.id,
      html`<button id="${name}" ${flag("disabled", !possible)} ${flag("autofocus", focus === name)}>${label}</button>`,
    );
  return html`
<header class="bar">
  <div>
    <h1>Badgebase</h1>
    <p class="site">Site <code>${site.id}</code></p>
  </div>
  <div class="tools">
    ${step("undo", "Undo", site.canUndo)}
    ${step("redo", "Redo", site.canRedo)}
    ${form("/web/signout", site.id, html`<button class="quiet">Sign out</button>`)}
  </div>
</header>
${alert(error)}
${
  !site.published &&
  html`<div class="alert unpublished" role="alert">
    <p><strong>Saved, but not live yet.</strong> Your website still shows the earlier version.</p>
    ${form("/web/publish", site.id, html`<button id="publish" class="primary" ${flag("autofocus", focus === "publish")}>Publish again</button>`)}
  </div>`
}

<section class="card" aria-labelledby="add-title">
  <h2 id="add-title">Add Badges</h2>
  ${form(
    "/web/add",
    site.id,
    html`<label for="snippets">Paste one or more snippets, exactly as the launch platforms gave them</label>
    <textarea id="snippets" name="snippets" rows="5" required spellcheck="false"
      placeholder="&lt;a href=&quot;https://…&quot;&gt;&lt;img src=&quot;https://…&quot;&gt;&lt;/a&gt;" ${flag("autofocus", focus === "snippets")}>${paste}</textarea>
    <button class="primary">Add Badges</button>`,
  )}
  ${
    rejected.length > 0 &&
    html`<div id="rejected" class="rejected" tabindex="-1" ${flag("autofocus", focus === "rejected")}>
      <h3>Not added</h3>
      <ul>${rejected.map(({ reason, snippet }) => html`<li><p>${reason}</p><code>${snippet}</code></li>`)}</ul>
    </div>`
  }
</section>

<section class="card" aria-labelledby="badges-title">
  <h2 id="badges-title">Your Badges <span class="count">${site.badges.length}</span></h2>
  ${
    site.badges.length === 0
      ? html`<p class="empty">No Badges yet. Paste a snippet above and it goes live, with no approval step.</p>`
      : html`<ol class="badges">${site.badges.map((badge, index) => badgeRow(site.id, badge, index, site.badges.length, focus))}</ol>`
  }
</section>

${presetCard(site, focus)}
${setup(apiUrl, fragmentsUrl, site.id)}`;
};

export const page = (main: Html, notice: Html | undefined, status: string) => html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Badgebase</title>
<meta name="htmx-config" content='{"allowEval":false,"allowScriptTags":false,"includeIndicatorStyles":false,"historyCacheSize":0}'>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="/page.css">
<script src="/htmx.min.js" defer></script>
<script src="/page.js" defer></script>
</head>
<body>
<div id="key">${notice}</div>
<main id="app">${main}</main>
<p id="status" class="toast" role="status">${status}</p>
</body>
</html>`;

/** What htmx gets back: the new content, and the two parts of the page outside it. */
export const swap = (main: Html, notice: Html | undefined, status: string) => html`${main}
<div id="status" hx-swap-oob="innerHTML">${status}</div>
${notice !== undefined && html`<div id="key" hx-swap-oob="innerHTML">${notice}</div>`}`;
