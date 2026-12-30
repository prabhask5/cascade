export const NOT_COPIED = "This browser does not let it be copied.";

/**
 * Puts it where one pastes from. A browser has no clipboard for a page without https, and may refuse
 * it on any other: then it is tried the old way. Says whether it is there.
 */
export async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const from = document.activeElement as HTMLElement | null;
    const field = document.createElement("textarea");
    field.value = text;
    field.readOnly = true;
    field.style.cssText = "position:fixed;top:0;opacity:0";
    // (Beside where one is: a page over the app does not let go of the keyboard.)
    (from?.parentElement ?? document.body).append(field);
    field.select();
    const done = document.execCommand("copy");
    field.remove();
    from?.focus({ preventScroll: true });
    return done;
  }
}
