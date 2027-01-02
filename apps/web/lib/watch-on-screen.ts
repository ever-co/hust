/** The share of an element that has to be visible for it to count as seen. */
const SEEN_RATIO = 0.5;

/**
 * Calls `onSeen` once, when at least half of the element is on the screen.
 * Returns the function that stops watching.
 *
 * The browser reports nothing for a tab in the background, so something
 * nobody could see does not count.
 */
export function watchOnScreen(
  element: Element,
  onSeen: () => void,
): () => void {
  const observer = new IntersectionObserver(
    (entries) => {
      const isSeen = entries.some(
        (entry) => entry.intersectionRatio >= SEEN_RATIO,
      );
      if (!isSeen) return;
      observer.disconnect();
      onSeen();
    },
    { threshold: SEEN_RATIO },
  );
  observer.observe(element);
  return () => observer.disconnect();
}
