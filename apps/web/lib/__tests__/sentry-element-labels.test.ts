import { hideLabelsInBreadcrumb, hideLabelsInSpan } from "../sentry-element-labels";

function messageAfter(category: string, message: string) {
  return hideLabelsInBreadcrumb({ category, message }).message;
}

describe("hideLabelsInBreadcrumb", () => {
  it("cuts the label of a clicked element and keeps its path", () => {
    const path = 'main > li > button#remove[aria-label="Remove Marie Example"]';

    expect(messageAfter("ui.click", path)).toBe("main > li > button#remove");
  });

  it("cuts a label that looks like a path itself", () => {
    const chat = 'my "CV"] > see [alt="x';
    const path = `li > button[aria-label="Delete conversation: ${chat}"][type="button"]`;

    expect(messageAfter("ui.click", path)).toBe("li > button");
  });

  it.each(["aria-label", "title", "alt"])("cuts %s on every level of the path", (name) => {
    const path = `article[${name}="Baker at Example"] > div > img[${name}="Example logo"]`;

    expect(messageAfter("ui.input", path)).toBe("article");
  });

  it("leaves an element without a label as it is", () => {
    const path = 'form > button.primary[type="submit"]';

    expect(messageAfter("ui.click", path)).toBe(path);
  });

  it("leaves other breadcrumbs alone", () => {
    const message = 'Unknown option [title="x"]';

    expect(messageAfter("console", message)).toBe(message);
  });
});

describe("hideLabelsInSpan", () => {
  it("cuts the labels from the name and the attributes of a measurement", () => {
    const span = hideLabelsInSpan({
      span_id: "1",
      trace_id: "2",
      start_timestamp: 0,
      description: 'li > button[aria-label="Remove Marie Example"]',
      data: { "lcp.element": 'article > img[alt="Example logo"]', "lcp.size": 42 },
    });

    expect(span.description).toBe("li > button");
    expect(span.data).toEqual({ "lcp.element": "article > img", "lcp.size": 42 });
  });
});
