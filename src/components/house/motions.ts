// house-ui/primitives/motions.ts
// Version: 1.1.1
//
// Vim motions for a whole app: j k gg G Ctrl-d Ctrl-u H M L move through the
// rows, h l between the parts, / finds, g + key goes to a screen, ? lists the
// keys. No framework. It reads the page through markers: data-house-pane (a
// part), data-house-main, data-house-row, data-house-current, data-house-search
// and data-house-keys="off". A row gets three events, and an app that handles
// one calls preventDefault(): house:row (move here), house:open, and house:edge
// (j on the last row, detail 1, or k on the first, detail -1: turn the page).
// Requires house.css class: house-keys.

export interface KeyList {
  title: string;
  keys: [key: string, text: string][];
}

export interface MotionOptions {
  /** Screens reached with g + key. */
  go?: Record<string, { text: string; to: () => void }>;
  /** Keys this screen uses itself; asked on every key ("j", "Ctrl-d"). */
  own?: (key: string) => boolean;
  /** The app's own keys for the list; asked when it opens. A list titled
   *  "Everywhere" joins the motions. */
  help?: () => KeyList[];
  /** Arrow up and down move the rows too. Default false. */
  arrows?: boolean;
  /** Other selectors than the data-house-* markers. */
  select?: Partial<Record<"pane" | "main" | "row" | "current" | "search", string>>;
  /** What / does on a page without a search field. */
  onSearch?: () => void;
}

const MARKS = {
  pane: "[data-house-pane]",
  main: "[data-house-main]",
  row: "[data-house-row]",
  current: "[data-house-current]",
  search: "[data-house-search]",
};

/** Where a key is text, or means something else. */
const KEEPS_KEYS = [
  '[data-house-keys="off"], textarea, select, [contenteditable]:not([contenteditable="false"])',
  "input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=reset]," +
    " [type=image], [type=file], [type=color])",
  "[role=textbox], [role=searchbox], [role=combobox], [role=listbox], [role=menu]",
  "[role=slider], [role=spinbutton], [role=tree], [role=grid]",
  ".xterm, .cm-editor, .monaco-editor",
].join(", ");

const GO_MS = 1500;
const LINE = 72;
const EVERYWHERE = "Everywhere";

interface State {
  options: MotionOptions;
  mark: typeof MARKS;
  chosen?: HTMLElement;
  count: string;
  goUntil: number;
  dialog?: HTMLDialogElement;
}

// The page is a part too: the root element stands for it.
const page = () => document.documentElement;

const all = (selector: string, root: ParentNode = document) => [
  ...root.querySelectorAll<HTMLElement>(selector),
];

const visible = (el: Element) =>
  el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";

function scrolls(el: Element): boolean {
  if (el.scrollHeight <= el.clientHeight) return false;
  const overflow = (e: Element) => getComputedStyle(e).overflowY;
  if (el === page()) return ![el, document.body].some((e) => /hidden|clip/.test(overflow(e)));
  return /auto|scroll/.test(overflow(el));
}

/** What a motion in this part scrolls: itself, a part around it, else the page. */
function scroller(part: Element): Element | undefined {
  let el: Element | null = part;
  while (el && !scrolls(el)) el = el.parentElement;
  return el ?? undefined;
}

/** The main part also counts when the page scrolls for it: a content column
 *  beside a menu (withdrawn-hardware-subject). Another part does not, or every one would. */
const usable = (s: State, part: Element) =>
  scrolls(part) || (part.matches(s.mark.main) && scroller(part) !== undefined);

const panes = (s: State) => all(s.mark.pane).filter(visible);

const rowsOf = (s: State, part: Element) =>
  all(s.mark.row, part).filter(
    (row) => visible(row) && (part === page() || row.closest(s.mark.pane) === part),
  );

const currentRow = (s: State, rows: HTMLElement[]) =>
  rows.find((row) => row.matches(s.mark.current)) ??
  rows.find((row) => row.contains(document.activeElement));

function mainPart(s: State): HTMLElement {
  const parts = panes(s);
  const hasRows = (p: HTMLElement) => rowsOf(s, p).length > 0;
  return (
    parts.find((p) => p.matches(s.mark.main) && (hasRows(p) || usable(s, p))) ??
    parts.find(hasRows) ??
    parts.find(scrolls) ??
    page()
  );
}

/** The part with the keys: with the focus, else chosen by h l, else the main one. */
function keyPart(s: State): HTMLElement {
  const focused = document.activeElement?.closest<HTMLElement>(s.mark.pane);
  if (focused && visible(focused)) return focused;
  if (s.chosen?.isConnected && visible(s.chosen)) return s.chosen;
  return mainPart(s);
}

const movable = (s: State) =>
  rowsOf(s, page()).length > 0 || scrolls(page()) || panes(s).some(scrolls);

const middle = (el: Element) => {
  const box = el.getBoundingClientRect();
  return (box.top + box.bottom) / 2;
};

const nearest = (rows: HTMLElement[], y: number) =>
  rows.reduce((a, b) => (Math.abs(middle(b) - y) < Math.abs(middle(a) - y) ? b : a));

function viewOf(part: Element): { top: number; bottom: number } {
  if (part === page()) return { top: 0, bottom: window.innerHeight };
  const box = part.getBoundingClientRect();
  return { top: Math.max(box.top, 0), bottom: Math.min(box.bottom, window.innerHeight) };
}

/** The rows wholly in view, else those partly in view, else all of them. */
function inView(part: Element, rows: HTMLElement[]): HTMLElement[] {
  const { top, bottom } = viewOf(part);
  const boxes = rows.map((row) => ({ row, box: row.getBoundingClientRect() }));
  let seen = boxes.filter(({ box }) => box.top >= top - 1 && box.bottom <= bottom + 1);
  if (seen.length === 0) seen = boxes.filter(({ box }) => box.bottom > top && box.top < bottom);
  return seen.length > 0 ? seen.map(({ row }) => row) : rows;
}

/** False when the app has taken the event. */
const offer = (row: HTMLElement, name: `house:${"row" | "open" | "edge"}`, detail?: 1 | -1) =>
  row.dispatchEvent(new CustomEvent(name, { bubbles: true, cancelable: true, detail }));

/** An app with a row of its own takes the event; else the row gets the focus.
 *  `top` also brings back what stands above the first row. */
function moveTo(s: State, part: HTMLElement, row: HTMLElement, top = false): void {
  s.chosen = part === page() ? undefined : part;
  const before = document.activeElement;
  if (!offer(row, "house:row")) {
    if (before instanceof HTMLElement && document.activeElement === before) before.blur();
    return;
  }
  row.focus({ preventScroll: true });
  if (top) scroller(part)?.scrollTo({ top: 0, behavior: "instant" });
  row.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
}

function scrollText(box: Element, key: string, count: number): void {
  const times = count || 1;
  const steps: Record<string, number> = {
    j: LINE * times,
    k: -LINE * times,
    "Ctrl-d": box.clientHeight / 2,
    "Ctrl-u": -box.clientHeight / 2,
    gg: -box.scrollHeight,
    G: box.scrollHeight,
  };
  box.scrollBy({ top: steps[key] ?? 0, behavior: "instant" });
}

/** Half a part down or up, the current row going along. */
function half(s: State, part: HTMLElement, rows: HTMLElement[], dir: 1 | -1): void {
  const { top, bottom } = viewOf(part);
  const step = (dir * (bottom - top)) / 2;
  const at = currentRow(s, rows);
  let to = at && nearest(rows, middle(at) + step);
  if (at && to === at) to = rows[rows.indexOf(at) + dir] ?? at;
  scroller(part)?.scrollBy({ top: step, behavior: "instant" });
  moveTo(s, part, to ?? inView(part, rows)[0]);
}

function rowFor(s: State, part: Element, rows: HTMLElement[], key: string, count: number) {
  const current = currentRow(s, rows);
  const seen = inView(part, rows);
  const to = (i: number) => rows[Math.max(0, Math.min(rows.length - 1, i))];
  if (key === "gg") return to((count || 1) - 1);
  if (key === "G") return to((count || rows.length) - 1);
  if (key === "H") return seen[0];
  if (key === "M") return seen[Math.floor((seen.length - 1) / 2)];
  if (key === "L") return seen[seen.length - 1];
  if (!current) return seen[0];
  return to(rows.indexOf(current) + (key === "j" ? 1 : -1) * (count || 1));
}

/** The motions up and down. False: no rows and nothing to scroll. */
function vertical(s: State, key: string, count: number): boolean {
  const part = keyPart(s);
  const rows = rowsOf(s, part);
  if (rows.length === 0) {
    const box = scroller(part);
    if (box) scrollText(box, key, count);
    return box !== undefined;
  }
  if (key === "Ctrl-d" || key === "Ctrl-u") half(s, part, rows, key === "Ctrl-d" ? 1 : -1);
  else {
    const row = rowFor(s, part, rows, key, count);
    const past = /^[jk]$/.test(key) && row === currentRow(s, rows);
    if (past && !offer(row, "house:edge", key === "j" ? 1 : -1)) return true;
    moveTo(s, part, row, row === rows[0]);
  }
  return true;
}

function enter(s: State, from: HTMLElement, to: HTMLElement): void {
  s.chosen = to;
  const rows = rowsOf(s, to);
  if (rows.length === 0) {
    if (!to.hasAttribute("tabindex")) to.setAttribute("tabindex", "-1");
    // An outline shows where a scrolling part is; round a column that the page
    // scrolls it is a box as long as the page.
    if (!scrolls(to)) to.style.outline = "none";
    to.focus({ preventScroll: true });
    return;
  }
  const left = currentRow(s, rowsOf(s, from));
  const row =
    currentRow(s, rows) ??
    rows.find((r) => r.matches('[aria-current]:not([aria-current="false"])')) ?? // a menu
    (left ? nearest(rows, middle(left)) : inView(to, rows)[0]);
  moveTo(s, to, row);
}

/** h l, by left edge and then top, without wrapping round. */
function across(s: State, steps: number): boolean {
  if (!movable(s)) return false;
  const from = keyPart(s);
  const edge = (p: Element) => p.getBoundingClientRect();
  const parts = panes(s)
    .filter((p) => p === from || rowsOf(s, p).length > 0 || usable(s, p))
    .sort((a, b) => edge(a).left - edge(b).left || edge(a).top - edge(b).top);
  const at = parts.indexOf(from);
  const to = parts[Math.max(0, Math.min(parts.length - 1, at + steps))];
  if (at >= 0 && to !== from) enter(s, from, to);
  return true;
}

/** PageDown and its kin, which the browser gives to a page that may not scroll. */
function paging(s: State, key: string, target: Element): boolean {
  for (let el: Element | null = target; el && el !== document.body; el = el.parentElement) {
    if (el !== page() && scrolls(el)) return false;
  }
  const part = keyPart(s);
  let box: Element | undefined = part;
  if (!scrolls(part) || part === page()) {
    if (scrolls(page())) return false;
    box = panes(s).find(scrolls);
  }
  if (!box) return false;
  const top = {
    PageDown: box.clientHeight * 0.9,
    PageUp: -box.clientHeight * 0.9,
    Home: -box.scrollHeight,
    End: box.scrollHeight,
  }[key];
  box.scrollBy({ top, behavior: "instant" });
  return true;
}

const searchField = (s: State) => all(s.mark.search).find(visible);

function search(s: State): boolean {
  const field = searchField(s);
  if (field) {
    field.focus();
    if (field instanceof HTMLInputElement) field.select();
  } else {
    s.options.onSearch?.();
  }
  return field !== undefined || s.options.onSearch !== undefined;
}

/** Esc leaves the search field, ArrowDown goes on to the first row. */
function leaveSearch(s: State, key: string, field: HTMLElement): boolean {
  if (!field.matches(s.mark.search)) return false;
  if (key === "Escape") {
    field.blur();
    return true;
  }
  if (key !== "ArrowDown") return false;
  const part = [mainPart(s), ...panes(s), page()].find((p) => rowsOf(s, p).length > 0);
  if (!part) return false;
  field.blur();
  moveTo(s, part, rowsOf(s, part)[0], true);
  return true;
}

function open(s: State): boolean {
  const rows = rowsOf(s, keyPart(s));
  const row = currentRow(s, rows);
  if (row && offer(row, "house:open")) row.click();
  return rows.length > 0;
}

/** One key that is no part of a g sequence or a number. */
function act(s: State, key: string, count: number, target: Element): boolean {
  if (/^(j|k|G|H|M|L|Ctrl-d|Ctrl-u)$/.test(key)) return vertical(s, key, count);
  if (key === "h" || key === "l") return across(s, (key === "h" ? -1 : 1) * (count || 1));
  if (key === "n" || key === "N") {
    const field = searchField(s) as HTMLInputElement | undefined;
    return !!field?.value && vertical(s, key === "n" ? "j" : "k", count);
  }
  if (s.options.arrows && (key === "ArrowDown" || key === "ArrowUp")) {
    const hasRows = rowsOf(s, keyPart(s)).length > 0;
    return hasRows && vertical(s, key === "ArrowDown" ? "j" : "k", count);
  }
  if (/^(PageDown|PageUp|Home|End)$/.test(key)) return paging(s, key, target);
  if (key === "/") return search(s);
  if (key === "o") return open(s);
  if (key === "?") openHelp(s);
  return key === "?";
}

function motion(s: State, key: string, target: Element): boolean {
  const pending = Date.now() < s.goUntil;
  const count = s.count;
  s.goUntil = 0;
  s.count = "";
  // The second key of a sequence never reaches the screen: g r goes to a
  // screen where r is a key of its own, and a slip like g x does nothing.
  if (pending) {
    if (key === "g") vertical(s, "gg", Number(count));
    else s.options.go?.[key]?.to();
    return true;
  }
  if (s.options.own?.(key)) return false;
  if (/^\d$/.test(key) && (count || key !== "0")) {
    if (!movable(s)) return false;
    s.count = count + key;
    return true;
  }
  if (key === "g") {
    if (!movable(s) && !s.options.go) return false;
    s.goUntil = Date.now() + GO_MS;
    s.count = count;
    return true;
  }
  return act(s, key, Number(count), target);
}

function leftAlone(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.isComposing || e.altKey || e.metaKey) return true;
  if (e.ctrlKey && e.key !== "d" && e.key !== "u") return true;
  if (e.shiftKey && e.key.length > 1) return true;
  return !!document.querySelector("dialog:modal") || all('[aria-modal="true"]').some(visible);
}

/** True when the key was used. */
function handle(s: State, e: KeyboardEvent): boolean {
  const target = e.composedPath()[0];
  const key = e.ctrlKey ? `Ctrl-${e.key}` : e.key;
  const away = leftAlone(e) || !(target instanceof Element);
  if (!away && !(target as Element).closest(KEEPS_KEYS)) return motion(s, key, target as Element);
  s.count = "";
  s.goUntil = 0;
  if (away || (target as Element).closest('[data-house-keys="off"]')) return false;
  return leaveSearch(s, key, target as HTMLElement);
}

function onKey(s: State, e: KeyboardEvent): void {
  // Shift on the way to G must not end a count.
  if (/^(Shift|Control|Alt|AltGraph|Meta|CapsLock)$/.test(e.key) || !handle(s, e)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}

/** Names as they stand on the keys, and short enough for one line. */
const NAMES: Record<string, string> = {
  ArrowDown: "\u2193",
  ArrowUp: "\u2191",
  PageDown: "PgDn",
  PageUp: "PgUp",
};

/** The motions as a key list, without what the page cannot use. */
function motionList(s: State): KeyList {
  const { go = {}, own, arrows, onSearch } = s.options;
  const field = searchField(s) !== undefined;
  const entries: [keys: string[], text: string, use?: boolean][] = [
    [["j", "k"], "next, previous row"],
    [["ArrowDown", "ArrowUp"], "next, previous row", !!arrows],
    [["gg", "G"], "first, last row"],
    [["Ctrl-d"], "half a part down"],
    [["Ctrl-u"], "half a part up"],
    [["H", "M", "L"], "top, middle, bottom row in view"],
    [["h", "l"], "part to the left, right", panes(s).length > 1],
    [["/"], "search", field || onSearch !== undefined],
    [["n", "N"], "next, previous match", field],
    [["o", "Enter"], "open the row"],
    [["PageDown", "PageUp"], "scroll the part"],
    [["Home", "End"], "its top, its bottom"],
    ...Object.entries(go).map(([k, v]): [string[], string] => [[`g ${k}`], v.text]),
    [["?"], "this list"],
  ];
  const free = (key: string) => !own?.(key === "gg" || key.startsWith("g ") ? "g" : key);
  const keys: KeyList["keys"] = [];
  for (const [names, text, use = true] of entries) {
    const shown = names.filter(free);
    if (use && shown.length > 0) keys.push([shown.map((k) => NAMES[k] ?? k).join(" "), text]);
  }
  return { title: EVERYWHERE, keys };
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
}

function section({ title, keys }: KeyList): HTMLElement {
  const list = node("dl");
  for (const [key, text] of keys) {
    const term = node("dt");
    term.append(node("kbd", key));
    const row = node("div");
    row.append(term, node("dd", text));
    list.append(row);
  }
  const el = node("section");
  el.append(node("h2", title, "house-label"), list);
  return el;
}

function openHelp(s: State): void {
  if (s.dialog?.open) return;
  const dialog = node("dialog", "", "house-keys");
  dialog.setAttribute("aria-label", "Keyboard shortcuts");
  const form = node("form");
  form.method = "dialog";
  form.append(node("button", "Close"));
  const lists = s.options.help?.() ?? [];
  const everywhere = motionList(s);
  everywhere.keys.unshift(...lists.filter((l) => l.title === EVERYWHERE).flatMap((l) => l.keys));
  const own = lists.filter((l) => l.title !== EVERYWHERE);
  dialog.append(...[...own, everywhere].map(section), form);
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  // The focus is on Close, at the far end; the list starts at its top.
  dialog.scrollTop = 0;
  s.dialog = dialog;
}

export function motions(options: MotionOptions = {}): { stop(): void; help(): void } {
  const s: State = { options, mark: { ...MARKS, ...options.select }, count: "", goUntil: 0 };
  const listen = (e: KeyboardEvent) => onKey(s, e);
  window.addEventListener("keydown", listen, true);
  return {
    stop() {
      window.removeEventListener("keydown", listen, true);
      s.dialog?.remove();
    },
    help: () => openHelp(s),
  };
}
