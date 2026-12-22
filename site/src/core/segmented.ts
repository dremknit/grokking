/** A fixed-size segmented control (ARIA radiogroup with roving tabindex), placed inside a caption. */
export interface SegOption { value: string; label: string }
export function createSegmented(host: HTMLElement, o: { label: string; value: string; options: SegOption[]; onChange: (v: string) => void }) {
  const group = document.createElement("span");
  group.className = "seg"; group.setAttribute("role", "radiogroup"); group.setAttribute("aria-label", o.label);
  let value = o.value;
  const radios = o.options.map((opt, idx) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "seg-opt"; b.setAttribute("role", "radio");
    b.textContent = opt.label; b.dataset.value = opt.value;
    b.addEventListener("click", () => select(opt.value, false));
    b.addEventListener("keydown", (e) => {
      const i = idx, n = o.options.length;   // move from the focused radio (ARIA radiogroup pattern)
      const k = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!k) return;
      e.preventDefault(); select(o.options[(i + k + n) % n].value, true);
    });
    group.append(b);
    return b;
  });
  function render() {
    radios.forEach(r => { const on = r.dataset.value === value; r.setAttribute("aria-checked", String(on)); r.tabIndex = on ? 0 : -1; });
  }
  function select(v: string, focus: boolean) {
    const changed = v !== value;
    value = v; render();
    if (focus) radios.find(r => r.dataset.value === v)?.focus();
    if (changed) o.onChange(v);
  }
  render();
  host.append(group);
  return { el: group, get: () => value, set: (v: string) => { value = v; render(); } };
}
