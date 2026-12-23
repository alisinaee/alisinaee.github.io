type Child = Node | string | null | undefined | false;

/** Creates an element. Text is always set as text, never as markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    // Spelling is checked unless somebody says no, so here `false` means something.
    if (v === undefined || v === null || (v === false && k !== 'spellcheck')) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && !k.startsWith('aria') && k !== 'list' && k !== 'form') (el as any)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c): c is Node | string => Boolean(c)));
  return el;
}
