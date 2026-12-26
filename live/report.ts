import { appendFileSync } from "node:fs";

/** Says what the live check found out, in the log and in the workflow run's summary. */
export const report = (question: string, answer: string) => {
  console.log(`\nLIVE CHECK: ${question}\n  ${answer}\n`);
  const { GITHUB_STEP_SUMMARY: summary } = process.env;
  if (summary) {
    appendFileSync(summary, `**${question}**\n\n${answer}\n\n`);
  }
};
