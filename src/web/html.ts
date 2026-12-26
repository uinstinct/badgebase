/** Markup that is safe to write into a page as it is. Everything else is escaped. */
export class Html {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

type Value = Html | string | number | false | undefined | ReadonlyArray<Value>;

const escapes: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const render = (value: Value): string => {
  if (value instanceof Html) {
    return value.text;
  }
  if (value === false || value === undefined) {
    return "";
  }
  if (typeof value === "string" || typeof value === "number") {
    return String(value).replace(/[&<>"']/g, (character) => escapes[character] ?? character);
  }
  return value.map(render).join("");
};

export const html = (strings: TemplateStringsArray, ...values: ReadonlyArray<Value>) =>
  new Html(strings.reduce((out, part, index) => out + render(values[index - 1]) + part));
