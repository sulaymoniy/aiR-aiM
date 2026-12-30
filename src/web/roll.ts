// Button words roll up letter by letter under the mouse, and back down when it leaves.
// The movement itself is in style.css. A finger rolls them once on every tap.

/** One letter (or icon) with a copy waiting below it. */
function letter(content: Node, index: number): HTMLElement {
  const cell = document.createElement("i");
  cell.className = "cell";
  cell.style.setProperty("--n", String(index));
  for (const node of [content, content.cloneNode(true)]) {
    const side = document.createElement("i");
    side.append(node);
    cell.append(side);
  }
  return cell;
}

function rolling(cells: HTMLElement[]): HTMLElement {
  const box = document.createElement("i");
  box.className = "roll";
  box.setAttribute("aria-hidden", "true"); // screen readers use the aria-label of the button instead
  box.append(...cells);
  return box;
}

/** Replaces the words in this element. */
export function setRollingText(host: Element, text: string) {
  host.replaceChildren(rolling([...text].map((c, i) => letter(document.createTextNode(c), i))));
}

/** Prepares every word on the buttons, and the microphone on the start button. */
export function setUpRolling(root: ParentNode) {
  root.querySelectorAll("button:not(.mic, .begin), fieldset label > span").forEach((el) => {
    const text = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
    if (text) {
      const word = text.textContent!.trim();
      const holder = document.createElement("i");
      setRollingText(holder, word);
      (el.closest("label")?.querySelector("input") ?? el).setAttribute("aria-label", word);
      text.replaceWith(holder);
    }
    const icon = el.querySelector(":scope > svg");
    if (icon) {
      const place = document.createComment("");
      icon.replaceWith(place);
      place.replaceWith(rolling([letter(icon, 0)]));
    }
  });
  root.addEventListener("pointerdown", (e) => {
    if ((e as PointerEvent).pointerType === "mouse") return; // the mouse rolls them by hovering
    const target = (e.target as Element).closest("button, label");
    if (!target) return;
    target.classList.add("tapped");
    setTimeout(() => target.classList.remove("tapped"), 420);
  });
}
