/**
 * The zone rules of docs/domain-mode.md, on the test hostname only. Rules are added and removed one at a
 * time, so the zone's other rules are left alone.
 */
import { ApiError, api, need, serviceName, zone } from "./cloudflare.ts";

interface Ruleset {
  readonly id: string;
  readonly rules?: ReadonlyArray<{ readonly id: string; readonly description?: string }>;
}

export const phases = {
  cache: "http_request_cache_settings",
  request: "http_request_late_transform",
  response: "http_response_headers_transform",
} as const;

type Phase = (typeof phases)[keyof typeof phases];

const entrypoint = async (phase: Phase) => {
  try {
    return await api<Ruleset>("GET", `${zone()}/rulesets/phases/${phase}/entrypoint`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return undefined;
    }
    throw error;
  }
};

const host = () => `http.host eq "${need("LIVE_DOMAIN")}"`;

const addRule = async (phase: Phase, label: string, rule: Record<string, unknown>) => {
  const full = { description: `${serviceName}: ${label}`, expression: `(${host()})`, ...rule };
  const ruleset = await entrypoint(phase);
  // Writing the whole entrypoint replaces its rules, so only do that when there is none.
  await (ruleset
    ? api("POST", `${zone()}/rulesets/${ruleset.id}/rules`, full)
    : api("PUT", `${zone()}/rulesets/phases/${phase}/entrypoint`, { rules: [full] }));
};

/** Removes this check's rules, all of them or one. */
export const removeRules = async (phase: Phase, label = "") => {
  const ruleset = await entrypoint(phase);
  for (const rule of ruleset?.rules ?? []) {
    if (rule.description?.startsWith(`${serviceName}: ${label}`)) {
      await api("DELETE", `${zone()}/rulesets/${ruleset?.id}/rules/${rule.id}`);
    }
  }
};

export const addCacheRule = () =>
  addRule(phases.cache, "cache", {
    action: "set_cache_settings",
    action_parameters: {
      cache: true,
      edge_ttl: { mode: "respect_origin" },
      browser_ttl: { mode: "respect_origin" },
    },
  });

export const addResponseHeaderRule = () =>
  addRule(phases.response, "response headers", {
    action: "rewrite",
    action_parameters: {
      headers: {
        "Access-Control-Allow-Origin": { operation: "set", value: "*" },
        "X-Robots-Tag": { operation: "set", value: "noindex" },
      },
    },
  });

export const addRemoveOriginRule = () =>
  addRule(phases.request, "remove Origin", {
    action: "rewrite",
    action_parameters: { headers: { Origin: { operation: "remove" } } },
  });

/** The fallback: requests with an Origin are not cached. */
export const addBypassRule = () =>
  addRule(phases.cache, "bypass Origin", {
    expression: `(${host()} and any(http.request.headers.names[*] == "origin"))`,
    action: "set_cache_settings",
    action_parameters: { cache: false },
  });
