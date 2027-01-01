import { filesystem } from '@neutralinojs/lib';
import { katex } from '@mdit/plugin-katex';
import MarkdownIt, { type Token } from 'markdown-it';
import { isMarkdownPath, parentPath, resolvePath } from './document';
import 'katex/dist/katex.min.css';

const markdown = new MarkdownIt({ html: false, linkify: true }).use(katex, { trust: false });

// Parse only these literal formatting tags. Attributes and arbitrary HTML stay escaped.
const formatTag = /^<(\/?)(mark|kbd|u|sub|sup|b|i|s|del|ins|em|strong)>/i;

markdown.inline.ruler.before('html_inline', 'inline_formats', (state, silent) => {
  const start = state.pos;
  const char = state.src[start];
  if (char !== '<' && char !== '=') return false;
  const source = state.src.slice(start, state.posMax);
  const lineBreak = /^<br\s*\/?>/i.exec(source);
  if (lineBreak) {
    if (!silent) state.push('hardbreak', 'br', 0);
    state.pos += lineBreak[0].length;
    return true;
  }

  const tag = formatTag.exec(source);
  if (!tag && (!source.startsWith('==') || state.src[start - 1] === '=' || source[2] === '=')) return false;
  const marker = tag?.[0] ?? '==';
  if (!silent) {
    const token = state.push('format_marker', tag?.[2].toLowerCase() ?? 'mark', 0);
    token.content = marker;
    token.markup = tag ? token.tag : marker;
    token.meta = tag ? { can_open: !tag[1], can_close: !!tag[1] } : { ...state.scanDelims(start, true) };
  }
  state.pos += marker.length;
  return true;
});

// Pair markers within the same Markdown span, leaving unmatched ones as plain text.
markdown.inline.ruler2.before('fragments_join', 'pair_formats', (state) => {
  const scopes: Token[][] = [[]];
  for (const token of state.tokens) {
    if (token.nesting === 1) scopes.push([]);
    if (token.nesting === -1) scopes.pop();
    if (token.type !== 'format_marker') continue;
    token.type = 'text';
    const markers = scopes.at(-1)!;
    const open = markers.at(-1);
    if (token.meta?.can_close && open?.markup === token.markup) {
      markers.pop();
      open.type = token.tag + '_open';
      open.nesting = 1;
      token.type = token.tag + '_close';
      token.nesting = -1;
      open.content = token.content = '';
    } else if (token.meta?.can_open) {
      markers.push(token);
    }
  }
});

markdown.core.ruler.after('inline', 'task_lists', (state) => {
  state.tokens.forEach((token, index, tokens) => {
    const item = tokens[index - 2];
    if (token.type !== 'inline' || item?.type !== 'list_item_open' || !token.children) return;
    const first = token.children[0];
    const match = first?.type === 'text' && /^\[([ xX])\][ \t]+/.exec(first.content);
    if (!match) return;
    first.content = first.content.slice(match[0].length);
    const box = new state.Token('checkbox', 'input', 0);
    box.attrs = [['type', 'checkbox'], ['disabled', '']];
    if (match[1] !== ' ') box.attrSet('checked', '');
    token.children.unshift(box);
    item.attrSet('class', 'task');
  });
});

const imageTypes: Record<string, string> = {
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  webp: 'image/webp',
};

markdown.renderer.rules.image = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  const source = token.attrGet('src') ?? '';
  token.attrs = (token.attrs ?? []).filter(([name]) => name !== 'src');
  token.attrSet('data-source', source);
  token.attrSet('alt', renderer.renderInlineAsText(token.children ?? [], options, env));
  token.attrSet('decoding', 'async');
  return renderer.renderToken(tokens, index, options);
};

export type MarkdownLink = { url: string } | { path: string; fragment: string };

function resolveLink(href: string, documentPath: string): MarkdownLink | null {
  try {
    if (/^https?:\/\//i.test(href)) {
      return { url: new URL(href).href };
    }
    if (/^mailto:[\w.+-]+@[\w.-]+$/i.test(href)) return { url: href };

    const hash = href.indexOf('#');
    const fragment = hash < 0 ? '' : decodeURIComponent(href.slice(hash + 1));
    if (hash === 0) return { path: documentPath, fragment };
    const file = hash < 0 ? href : href.slice(0, hash);
    const path = decodeURIComponent(file).replaceAll('\\', '/');
    if (!isMarkdownPath(path) || path.startsWith('//') || /[:?\x00-\x1f]/.test(path.replace(/^[a-z]:\//i, ''))) {
      return null;
    }
    return { path: resolvePath(path, parentPath(documentPath)), fragment };
  } catch {
    return null;
  }
}

function resolveImage(source: string, documentPath: string): { path: string; type: string } | null {
  let relativePath: string;
  try {
    relativePath = decodeURIComponent(source.split(/[?#]/, 1)[0]).replaceAll('\\', '/');
  } catch {
    return null;
  }
  if (relativePath.startsWith('/') || /[:\x00-\x1f]/.test(relativePath)) {
    return null;
  }
  const extension = /\.([a-z0-9]+)$/i.exec(relativePath)?.[1].toLowerCase() ?? '';
  if (!Object.hasOwn(imageTypes, extension)) {
    return null;
  }
  const directory = documentPath.slice(0, documentPath.lastIndexOf('/') + 1);
  return { path: directory + relativePath, type: imageTypes[extension] };
}

function showImageFallback(image: HTMLImageElement): void {
  const fallback = document.createElement('span');
  fallback.className = 'image-unavailable';
  fallback.textContent = image.alt ? '［图片 · ' + image.alt + '］' : '［图片无法显示］';
  image.replaceWith(fallback);
}

export function renderMarkdown(
  target: HTMLElement, text: string, path: string, followLink: (link: MarkdownLink) => void,
): () => void {
  let disposed = false;
  const urls = new Set<string>();
  target.innerHTML = markdown.render(text);

  for (const anchor of target.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const href = anchor.getAttribute('href')!;
    const link = resolveLink(href, path);
    if (!link) {
      anchor.removeAttribute('href');
      continue;
    }
    const destination = 'url' in link ? link.url : decodeURIComponent(href);
    anchor.title = anchor.title ? anchor.title + '\n' + destination : destination;
    const follow = (event: MouseEvent) => {
      event.preventDefault();
      if (event.button === 0 || event.button === 1) followLink(link);
    };
    anchor.addEventListener('click', follow);
    anchor.addEventListener('auxclick', follow);
  }

  for (const image of target.querySelectorAll<HTMLImageElement>('img[data-source]')) {
    const asset = resolveImage(image.dataset.source ?? '', path);
    if (!asset) {
      showImageFallback(image);
      continue;
    }
    void filesystem.readBinaryFile(asset.path).then((bytes) => {
      if (disposed) return;
      const url = URL.createObjectURL(new Blob([bytes], { type: asset.type }));
      urls.add(url);
      image.addEventListener('error', () => {
        URL.revokeObjectURL(url);
        urls.delete(url);
        showImageFallback(image);
      }, { once: true });
      image.src = url;
    }).catch(() => {
      if (!disposed) showImageFallback(image);
    });
  }

  return () => {
    disposed = true;
    for (const url of urls) URL.revokeObjectURL(url);
    urls.clear();
  };
}
