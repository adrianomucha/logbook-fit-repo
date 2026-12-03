import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface UseDialogBehaviorOptions {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * The behaviour every modal surface owes a keyboard or screen-reader user:
 * body scroll lock, Escape to dismiss, a Tab trap that cycles inside the
 * panel, and focus handed back to whatever opened it.
 *
 * Lives apart from any one layout so dialogs can look however they need to:
 * the generic `Modal` shell and the bespoke confirmation dialog share
 * this, rather than a second copy of the trap drifting out of sync.
 *
 * Attach the returned ref to the panel, which must be focusable
 * (`tabIndex={-1}`) so focus starts inside the dialog rather than on the
 * close button with its ring lit up.
 */
export function useDialogBehavior({
  isOpen,
  onClose,
}: UseDialogBehaviorOptions): RefObject<HTMLDivElement> {
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  // Keep onClose current without re-running the effect (and so re-arming the
  // scroll lock) on every parent render
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }

      if (e.key !== 'Tab' || !panelRef.current) return;

      const focusableEls = panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusableEls.length === 0) return;

      const firstEl = focusableEls[0];
      const lastEl = focusableEls[focusableEls.length - 1];
      // -1 when focus sits on the panel itself (initial state)
      const activeIndex = Array.prototype.indexOf.call(focusableEls, document.activeElement);

      if (e.shiftKey) {
        if (activeIndex <= 0) {
          e.preventDefault();
          lastEl.focus();
        }
      } else {
        if (activeIndex === focusableEls.length - 1) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };

    // A dropdown that opened this dialog (the profile's "More actions" menu)
    // hands focus back to its trigger as it closes, a beat after the dialog
    // took focus. That left keyboard users behind the modal, where the Tab
    // trap never engages. Pull focus back in whenever it lands outside, and
    // return to that trigger on close: the menu item that was focused when
    // the dialog opened has unmounted by then. Another open modal (a dialog
    // stacked on this one) keeps its focus.
    const handleFocusIn = (e: FocusEvent) => {
      const panel = panelRef.current;
      const target = e.target as HTMLElement | null;
      if (!panel || !target || panel.contains(target)) return;
      if (target.closest('[aria-modal="true"]')) return;
      if (!previouslyFocusedRef.current?.isConnected) previouslyFocusedRef.current = target;
      panel.focus();
    };

    previouslyFocusedRef.current = document.activeElement as HTMLElement;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocusIn);

    // The generic Modal mounts its panel a render after isOpen flips (it
    // waits on its exit-animation state), so a single frame found no panel
    // and focus stayed on the button behind the dialog. Try for a few
    // frames, and leave focus alone if something inside already took it.
    let frame = 0;
    let tries = 0;
    const focusPanel = () => {
      const panel = panelRef.current;
      if (panel) {
        if (!panel.contains(document.activeElement)) panel.focus();
      } else if (tries++ < 10) {
        frame = requestAnimationFrame(focusPanel);
      }
    };
    frame = requestAnimationFrame(focusPanel);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocusedRef.current?.isConnected) {
        previouslyFocusedRef.current.focus();
      } else {
        // The dialog removed what opened it (a deleted plan's menu, the
        // sample strip's "Remove sample"): land on the page's heading rather
        // than back at the top of the document
        const heading = document.querySelector<HTMLElement>('main h1');
        if (heading) {
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
        }
      }
    };
  }, [isOpen]);

  return panelRef;
}
