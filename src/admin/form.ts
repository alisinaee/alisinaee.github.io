import { h } from '../shared/dom';
import { glyph } from '../shared/icons';
import { blank, type Field } from './types';

/**
 * A field for a key of another service. It is no password field: a browser that keeps passwords
 * would save the key as the password of this panel, and then fill it in where it does not belong.
 */
export const keyField = (id: string) =>
  h('input', { type: 'text', id, className: 'is-key', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, required: true, 'data-1p-ignore': true, 'data-lpignore': 'true', 'data-bwignore': true, 'data-form-type': 'other' });

/** Keys of GitHub start like this. */
export const isGithubKey = (text: string) => /^\s*(github_pat_|gh[a-z]_)/.test(text);

export interface FormContext {
  /** called after every edit, with the place on the site that shows it */
  changed: (open?: string) => void;
  upload: (file: File, kind: 'image' | 'file', key: string) => Promise<string>;
  /** Where a file can be seen now. A new one may not be online yet. */
  seen: (url: string) => string;
  notice: (text: string, undo?: () => void) => void;
}

/** A form in cards: fields that belong together share one, and every list stands on its own. */
export function cards(fields: Field[], target: any, path: string, ctx: FormContext, open?: () => string | undefined): HTMLElement[] {
  const parts: HTMLElement[] = [];
  let card: HTMLElement | null = null;
  for (const f of fields) {
    const el = control(f, target, path, ctx, open);
    if (f.type === 'list') {
      parts.push(el);
      card = null;
      continue;
    }
    if (!card || f.card) {
      card = h('div', { className: 'card fields' });
      parts.push(h('section', { className: 'part' }, f.card ? h('h3', {}, f.card) : null, card));
    }
    card.append(el);
  }
  return parts;
}

/** What tells an entry apart from the others, for the small line under its name. */
function about(x: any): string {
  const year = (month: unknown) => String(month ?? '').slice(0, 4);
  const count = (n: number, what: string) => `${n} ${n === 1 ? what : `${what}s`}`;
  const [from, to] = [year(x.start), x.end ? year(x.end) : 'now'];
  const all: unknown[] =
    'company' in x
      ? [x.company, from && (from === to ? from : `${from} to ${to}`)]
      : 'repo' in x
        ? [x.repo, x.stars ? count(x.stars, 'star') : '']
        : 'items' in x
          ? [x.note, count(x.items.length, 'note' in x ? 'skill' : 'point')]
          : [x.value ?? x.text ?? x.downloads ?? (x.note || String(x.url ?? '').replace(/^https?:\/\/(www\.)?/, ''))];
  return all.filter(Boolean).join(' · ');
}

let ids = 0;
/** "experience" and 3 make "experience.3", the way the server names a place. */
const join = (...parts: (string | number)[]) => parts.filter((p) => p !== '').join('.');

/** One labelled control. It writes straight into `target[field.key]`. */
export function control(field: Field, target: any, path: string, ctx: FormContext, open?: () => string | undefined): HTMLElement {
  const id = `f${++ids}`;
  const at = join(path, field.key);
  const hint = field.hint ? h('p', { className: 'hint', id: `${id}-hint` }, field.hint) : null;
  const common = { id, 'aria-describedby': hint ? `${id}-hint` : undefined };
  const set = (v: unknown) => {
    target[field.key] = v;
    ctx.changed(open?.());
  };
  const wrap = (body: Node, extra?: Node | null) =>
    h('div', { className: `field${field.half ? ' is-half' : ''}`, 'data-path': at }, h('label', { htmlFor: id }, field.label), body, extra, hint);

  switch (field.type) {
    case 'long':
    case 'lines':
    case 'tags': {
      const value = field.type === 'long' ? String(target[field.key] ?? '') : (target[field.key] ?? []).join(field.type === 'tags' ? ', ' : '\n');
      const split = (s: string) => s.split(field.type === 'tags' ? /[,\n]/ : /\n/).map((x) => x.trim()).filter(Boolean);
      const area = h('textarea', {
        ...common,
        value,
        rows: 1,
        maxLength: field.type === 'long' ? field.max : undefined,
        oninput: () => {
          grow(area);
          set(field.type === 'long' ? area.value : split(area.value));
        },
      });
      grow(area);
      return wrap(area);
    }
    case 'image':
    case 'file':
      return media(field, target, at, id, hint, ctx, set);
    case 'list':
      return list(field, target, path, ctx, open);
    default: {
      // A year without its month cannot be shown in the field for months.
      const year = field.type === 'month' && /^\d{4}$/.test(target[field.key]);
      const type = year ? 'text' : ({ email: 'email', url: 'url', month: 'month', count: 'number' }[field.type as string] ?? 'text');
      const input = h('input', {
        ...common,
        type,
        value: String(target[field.key] ?? ''),
        maxLength: field.max,
        placeholder: field.placeholder ?? (type === 'month' ? '2024-10' : ''),
        required: field.required,
        min: type === 'number' ? '0' : undefined,
        autocomplete: 'off',
        oninput: () => set(field.type === 'count' ? Number(input.value) || 0 : input.value),
        // Of a whole line that was pasted, only the part that is needed stays.
        onchange: () => {
          const found = field.take?.exec(input.value.trim());
          if (found && found[1] !== input.value) set((input.value = found[1]));
        },
      });
      return wrap(input);
    }
  }
}

/** Text areas are as tall as their text. */
export function grow(area: HTMLTextAreaElement) {
  const fit = () => {
    area.style.height = 'auto';
    area.style.height = `${area.scrollHeight + 2}px`;
  };
  if (area.isConnected) fit();
  else requestAnimationFrame(fit);
}

function media(field: Field, target: any, at: string, id: string, hint: Node | null, ctx: FormContext, set: (v: unknown) => void) {
  const image = field.type === 'image';
  const input = h('input', { type: 'file', id, className: 'sr', accept: image ? 'image/*' : 'application/pdf' });
  const status = h('p', { className: 'hint', role: 'status' });
  const show = h('div', { className: 'media-show' });
  const drop = h('button', { type: 'button', className: 'button', onclick: () => (set(''), paint()) }, 'Remove');
  const pick = h('button', { type: 'button', className: 'button', onclick: () => input.click() });

  const paint = () => {
    const url = String(target[field.key] ?? '');
    show.replaceChildren(
      image
        ? url
          ? h('img', { src: ctx.seen(url), alt: '' })
          : h('span', { className: 'media-empty' })
        : url
          ? h('a', { href: ctx.seen(url), target: '_blank', rel: 'noopener' }, decodeURIComponent(url.split('/').pop() ?? ''))
          : 'No file yet',
    );
    pick.textContent = url ? 'Replace' : 'Upload';
    drop.hidden = !url;
  };
  const take = async (file?: File | null) => {
    if (!file) return;
    status.textContent = 'Uploading…';
    try {
      set(await ctx.upload(file, image ? 'image' : 'file', field.key));
      status.textContent = '';
      paint();
    } catch (err) {
      status.textContent = (err as Error).message;
    }
  };
  input.addEventListener('change', () => take(input.files?.[0]).then(() => (input.value = '')));
  paint();
  const box = h('div', { className: 'field media', 'data-path': at }, h('label', { htmlFor: id }, field.label), h('div', { className: 'media-row' }, show, pick, drop, input), status, hint as HTMLElement);
  box.addEventListener('dragover', (e) => (e.preventDefault(), box.classList.add('is-over')));
  box.addEventListener('dragleave', () => box.classList.remove('is-over'));
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    box.classList.remove('is-over');
    take(e.dataTransfer?.files[0]);
  });
  return box;
}

/** A list of entries: open one to edit it, move it, remove it, or add another. */
export function list(field: Field, target: any, path: string, ctx: FormContext, open?: () => string | undefined, slugOf?: (x: any) => string): HTMLElement {
  const items: any[] = (target[field.key] ??= []);
  const root = h('div', { className: 'list', 'data-path': join(path, field.key) });
  const rows = h('ol', {});
  const pictures = (field.fields ?? []).some((f) => f.key === 'icon');
  let shown: any = null;
  const name = (x: any) => String(x[field.title ?? 'name'] || '').trim() || `New ${field.noun}`;

  const move = (i: number, by: number) => {
    const [x] = items.splice(i, 1);
    items.splice(i + by, 0, x);
    ctx.changed(open?.());
    render();
    // At either end that arrow is off, so the other one takes the focus.
    const arrows = [...(rows.children[i + by]?.querySelectorAll<HTMLButtonElement>(':scope > .entry-head > :is([data-up], [data-down])') ?? [])];
    if (by > 0) arrows.reverse();
    arrows.find((b) => !b.disabled)?.focus();
  };
  const remove = (i: number) => {
    const [gone] = items.splice(i, 1);
    ctx.changed(open?.());
    render();
    (rows.children[Math.min(i, items.length - 1)]?.querySelector<HTMLElement>('button') ?? add).focus();
    ctx.notice(`${name(gone)} removed.`, () => {
      items.splice(i, 0, gone);
      ctx.changed(open?.());
      render();
    });
  };

  const render = () => {
    rows.replaceChildren(
      ...items.map((x, i) => {
        const isOpen = shown === x;
        const title = h('span', { className: 'entry-title' }, name(x));
        const line = h('span', { className: 'entry-line' }, about(x));
        const bodyId = `e${++ids}`;
        const place = slugOf ? () => slugOf(x) : open;
        const body = isOpen
          ? h('div', { className: 'entry-body fields', id: bodyId }, ...(field.fields ?? []).map((f) => control(f, x, join(path, field.key, i), { ...ctx, changed: (p) => ((title.textContent = name(x)), (line.textContent = about(x)), ctx.changed(p)) }, place)))
          : null;
        return h(
          'li',
          { className: `entry${isOpen ? ' is-open' : ''}`, 'data-path': join(path, field.key, i) },
          h(
            'div',
            { className: 'entry-head' },
            h(
              'button',
              {
                type: 'button',
                className: 'entry-open',
                'aria-expanded': String(isOpen),
                'aria-controls': isOpen ? bodyId : undefined,
                onclick: () => {
                  shown = isOpen ? null : x;
                  render();
                  rows.children[i]?.querySelector<HTMLElement>('.entry-open')?.focus({ preventScroll: true });
                  // The preview follows: into the entry, and back out to the list.
                  ctx.changed((shown ? place : open)?.());
                },
              },
              x.icon ? h('img', { src: ctx.seen(x.icon), alt: '' }) : pictures ? h('span', { className: 'entry-letter', 'aria-hidden': 'true' }, name(x)[0]) : null,
              h('span', { className: 'entry-text' }, title, line),
            ),
            h('button', { type: 'button', className: 'tool', 'data-up': '', 'aria-label': `Move ${name(x)} up`, disabled: i === 0, title: 'Move up', onclick: () => move(i, -1) }, glyph('up')),
            h('button', { type: 'button', className: 'tool', 'data-down': '', 'aria-label': `Move ${name(x)} down`, disabled: i === items.length - 1, title: 'Move down', onclick: () => move(i, 1) }, glyph('down')),
            h('button', { type: 'button', className: 'tool', 'aria-label': `Remove ${name(x)}`, title: 'Remove', onclick: () => remove(i) }, glyph('remove')),
            h('span', { className: 'entry-sign' }, glyph('down')),
          ),
          body,
        );
      }),
    );
  };
  const add = h(
    'button',
    {
      type: 'button',
      className: 'button',
      onclick: () => {
        const x = Object.fromEntries((field.fields ?? []).map((f) => [f.key, blank(f)]));
        items.push(x);
        shown = x;
        render();
        ctx.changed(open?.());
        rows.lastElementChild?.querySelector<HTMLElement>('input:not([type=file]), textarea')?.focus();
      },
    },
    glyph('add'),
    `Add ${field.noun}`,
  );
  render();
  // Lets the page open the entry that holds a mistake.
  (root as any).reveal = (i: number) => {
    shown = items[i];
    render();
  };
  (root as any).refresh = render;
  root.append(h('h3', {}, field.label), rows, add);
  return root;
}
