import { watchOnScreen } from "./watch-on-screen";

describe("watchOnScreen", () => {
  const g = globalThis as { IntersectionObserver?: unknown };
  const observe = jest.fn();
  const disconnect = jest.fn();
  let report: (ratio: number) => void;

  beforeEach(() => {
    jest.clearAllMocks();
    g.IntersectionObserver = class {
      observe = observe;
      disconnect = disconnect;
      constructor(
        onChange: (entries: { intersectionRatio: number }[]) => void,
      ) {
        report = (intersectionRatio) => onChange([{ intersectionRatio }]);
      }
    };
  });

  afterEach(() => {
    delete g.IntersectionObserver;
  });

  it("calls back once half of the element is visible, not before", () => {
    const onSeen = jest.fn();
    const element = {} as Element;
    watchOnScreen(element, onSeen);
    expect(observe).toHaveBeenCalledWith(element);

    report(0);
    report(0.4);
    expect(onSeen).not.toHaveBeenCalled();
    expect(disconnect).not.toHaveBeenCalled();

    report(0.5);
    expect(onSeen).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("stops when asked to", () => {
    const stop = watchOnScreen({} as Element, jest.fn());
    stop();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
