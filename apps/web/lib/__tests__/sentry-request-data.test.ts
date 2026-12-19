import { hideRequestHeaders } from "../sentry-request-data";

describe("hideRequestHeaders", () => {
  it("removes the copied headers from a trace and keeps its other attributes", () => {
    const event = hideRequestHeaders({
      type: "transaction",
      contexts: {
        trace: {
          trace_id: "1",
          span_id: "2",
          data: {
            "http.request.method": "GET",
            "http.request.header.next_router_state_tree": "%5B%22token%22%2C%22SECRET%22%5D",
            "http.request.header.user_agent": "Mozilla/5.0",
          },
        },
      },
    });

    expect(event.contexts?.trace?.data).toEqual({ "http.request.method": "GET" });
  });

  it("accepts a trace without attributes", () => {
    expect(hideRequestHeaders({ type: "transaction" })).toEqual({ type: "transaction" });
  });
});
