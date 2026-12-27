import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "badgebase",
    compatibilityDate: "2026-12-17",
    entrypoint: "src/worker.ts",
    cache: { enabled: true },
    observability: { enabled: true },
    // Publishes Sites that are not live, such as those made before a domain was added.
    triggers: [triggers.scheduled({ schedule: "* * * * *" })],
    env: {
      DB: bindings.d1({ name: "badgebase", id: "00000000-0000-4000-8000-000000000000" }),
      CREATE_LIMIT: bindings.rateLimit({ namespace: "1001", simple: { limit: 10, period: 60 } }),
      WRITE_LIMIT: bindings.rateLimit({ namespace: "1002", simple: { limit: 60, period: 60 } }),
    },
  },
});
