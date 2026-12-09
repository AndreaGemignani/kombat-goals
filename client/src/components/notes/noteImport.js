function extractPreview(contentJSON) {
  try {
    const texts = [];
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (typeof node.text === 'string') texts.push(node.text);
      if (Array.isArray(node.content)) node.content.forEach(walk);
    };
    walk(contentJSON);
    return texts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  } catch {
    return '';
  }
}

export function parseGeminoteBackupJson(rawText) {
  const parsed = JSON.parse(String(rawText || '').trim());
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.notes)
      ? parsed.notes
      : parsed && typeof parsed === 'object'
        ? [parsed]
        : [];

  return list
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const contentJSON = item.contentJSON ?? (item.type === 'doc' ? item : { type: 'doc', content: [{ type: 'paragraph' }] });
      return {
        title: String(item.title ?? ''),
        contentJSON,
        preview: String(item.preview ?? extractPreview(contentJSON)).slice(0, 120),
        pinned: Boolean(item.pinned),
        createdAt: Number(item.createdAt) || Date.now(),
        updatedAt: Number(item.updatedAt) || Date.now(),
        share: item.share && typeof item.share.token === 'string' && typeof item.share.ownerSecret === 'string'
          ? { token: item.share.token, ownerSecret: item.share.ownerSecret }
          : undefined,
      };
    });
}

export async function importNotesFromFile(file) {
  const text = await file.text();

  if (file.name.toLowerCase().endsWith('.json')) {
    return parseGeminoteBackupJson(text);
  }

  // HTML file with embedded GemiNote payload (#geminote-doc)
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'text/html');
  const payloadEl = doc.getElementById('geminote-doc');
  if (payloadEl?.textContent) {
    try {
      const parsed = JSON.parse(payloadEl.textContent);
      const contentJSON = parsed.contentJSON ?? { type: 'doc', content: [{ type: 'paragraph' }] };
      return [
        {
          title: parsed.title ?? '',
          contentJSON,
          preview: extractPreview(contentJSON),
          createdAt: parsed.createdAt,
          updatedAt: parsed.updatedAt,
        },
      ];
    } catch {
      // fall through to plain HTML
    }
  }

  const title =
    doc.querySelector('h1.title')?.textContent?.trim() ||
    doc.querySelector('title')?.textContent?.replace(/—.*$/, '').trim() ||
    file.name.replace(/\.(html|json)$/i, '');
  const bodyText = doc.querySelector('.content')?.textContent ?? doc.body?.textContent ?? '';
  const paragraphs = bodyText
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((line) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: line }],
    }));

  const contentJSON = {
    type: 'doc',
    content: paragraphs.length ? paragraphs : [{ type: 'paragraph' }],
  };
  return [
    {
      title,
      contentJSON,
      preview: extractPreview(contentJSON),
    },
  ];
}
