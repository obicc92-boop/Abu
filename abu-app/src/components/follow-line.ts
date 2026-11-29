import { useCallback, useMemo, useRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance, ViewInstance } from 'react-native';

/**
 * Keeps the line of the score being played in sight on a screen that scrolls: the ScrollView takes `scroll` (its
 * ref, and its scroll events to know how far down it is), and the Score `follow` as its `onActiveLine`. When the
 * music moves on to a line that isn't in sight, the screen scrolls it to near the top.
 *
 * The line is measured where it is on the screen at that moment. Where each line was laid out used to be kept
 * instead, but lines move without changing size (the score lays itself out again once it knows its width, a bar's
 * toolbar opens above them), and on the web a line is measured again only when its own size changes: so the page
 * could scroll up to where a line had been, leaving the line being played out of sight below (owner's report,
 * 29 November 2026).
 */
export function useFollowLine() {
  const ref = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
  }, []);
  const follow = useCallback((line: ViewInstance) => {
    const view = ref.current;
    if (!view) return;
    view.measureInWindow((_x, viewTop, _width, viewHeight) => {
      line.measureInWindow((_lx, lineTop, _lineWidth, lineHeight) => {
        const y = followTo(lineTop - viewTop, lineHeight, viewHeight, offset.current);
        if (y !== null) view.scrollTo({ y, animated: true });
      });
    });
  }, []);
  const scroll = useMemo(() => ({ ref, onScroll, scrollEventThrottle: 32 }), [onScroll]);
  return { scroll, follow };
}

/**
 * Where to scroll to show a line that's `at` from the top of a scrolling view `viewHeight` high, scrolled `offset`
 * down: to put it near the top, or null if it's in sight already (a line too tall for the view only needs its
 * top near the top).
 */
export function followTo(at: number, lineHeight: number, viewHeight: number, offset: number): number | null {
  if (!viewHeight || !lineHeight) return null;
  if (at >= 8 && at + Math.min(lineHeight, viewHeight - 76) <= viewHeight - 16) return null;
  return Math.max(0, Math.round(offset + at - 60));
}
