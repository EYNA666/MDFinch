import { filesystem } from '@neutralinojs/lib';
import { katex } from '@mdit/plugin-katex';
import MarkdownIt from 'markdown-it';
import 'katex/dist/katex.min.css';

const markdown = new MarkdownIt({ html: false }).use(katex, { trust: false });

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

markdown.renderer.rules.link_open = (tokens, index, options, _env, renderer) => {
  const token = tokens[index];
  const title = token.attrGet('title') ?? token.attrGet('href') ?? '';
  token.tag = 'span';
  token.attrs = title ? [['title', title]] : null;
  return renderer.renderToken(tokens, index, options);
};

markdown.renderer.rules.link_close = () => '</span>';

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

export function renderMarkdown(target: HTMLElement, text: string, path: string): () => void {
  let disposed = false;
  const urls = new Set<string>();
  target.innerHTML = markdown.render(text);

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
