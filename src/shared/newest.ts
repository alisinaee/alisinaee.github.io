import { downloadsOf, exact } from './pub.js';

const asked = new Map<string, Promise<number | null>>();

/** Shows the downloads of this moment. pub.dev is asked one time for each package, and what the page knows stays when there is no answer. */
export function newest(box: ParentNode, write: (el: HTMLElement, text: string) => void = (el, text) => void (el.textContent = text)) {
  for (const el of box.querySelectorAll<HTMLElement>('[data-pub]')) {
    const name = el.dataset.pub!;
    if (!asked.has(name)) asked.set(name, downloadsOf(name));
    asked.get(name)!.then((n) => {
      if (!n) return;
      write(el, exact(n));
      el.closest('.stores')?.classList.add('is-live');
    });
  }
}
