// Only mounted during an active break. Require a fresh press so holding Space
// while typing or scrolling cannot skip a newly opened break.
export function spaceToEnd(onEnd: () => void) {
  let pressed = false;
  // The first space between words can arrive as focus moves to the dialog.
  // Only guard an interrupted editor. No key values or text are stored.
  const editing =
    document.activeElement instanceof HTMLElement &&
    (document.activeElement.isContentEditable ||
      document.activeElement.matches('textarea, input, [role="textbox"]'));
  let guardUntil = editing ? performance.now() + 350 : 0;
  const onSpace = (event: KeyboardEvent) => {
    if (event.code !== "Space" && event.key !== " ") {
      if (editing && event.type === "keydown") guardUntil = performance.now() + 350;
      return;
    }
    if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) {
      pressed = false;
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "keydown") {
      pressed = !event.repeat && performance.now() >= guardUntil;
    } else if (pressed) {
      pressed = false;
      onEnd();
    }
  };
  window.addEventListener("keydown", onSpace, true);
  window.addEventListener("keyup", onSpace, true);
  return () => {
    window.removeEventListener("keydown", onSpace, true);
    window.removeEventListener("keyup", onSpace, true);
  };
}
