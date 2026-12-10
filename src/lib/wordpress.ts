// Direct connection to a WordPress site through its REST API and an application password.
// Nothing is published without a click: a new page goes in as a draft, and an update keeps
// the status the post has in WordPress unless a status is chosen.
export interface WpConnection {
  url?: string;
  user?: string;
  appPassword?: string;
  postType?: 'posts' | 'pages';
  status?: 'draft' | 'pending' | 'publish';
  seoPlugin?: '' | 'yoast' | 'rankmath';
}

export interface WpDoc {
  id?: number;
  title: string;
  content: string;
  slug?: string;
  excerpt?: string;
  status?: 'draft' | 'pending' | 'publish';
  type?: 'posts' | 'pages';
  categories?: number[];
  tags?: number[];
  seoTitle?: string;
  seoDescription?: string;
  focusKeyword?: string;
}

const base = (c: WpConnection) => (c.url || '').trim().replace(/\/+$/, '');
export const wpReady = (c?: WpConnection | null) => !!(c && base(c) && c.user?.trim() && c.appPassword?.trim());

function headers(c: WpConnection) {
  return {
    Authorization: 'Basic ' + btoa(`${c.user!.trim()}:${c.appPassword!.replace(/\s+/g, '')}`),
    'Content-Type': 'application/json'
  };
}

async function call(c: WpConnection, path: string, init?: RequestInit) {
  if (!wpReady(c)) throw new Error('Add the WordPress site address, username and application password first.');
  let r: Response;
  try {
    r = await fetch(base(c) + '/wp-json/wp/v2' + path, { ...init, headers: { ...headers(c), ...(init?.headers || {}) } });
  } catch {
    throw new Error('WordPress could not be reached from the browser. The host may block cross-site requests or strip the Authorization header.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) throw new Error(j.message || 'WordPress refused the login. Check the username and the application password.');
    if (r.status === 404 && j.code === 'rest_post_invalid_id') throw Object.assign(new Error('That post is no longer in WordPress.'), { gone: true });
    if (r.status === 404) throw new Error('The WordPress REST API was not found at this address.');
    throw new Error(j.message || 'WordPress error ' + r.status);
  }
  return { json: j, total: Number(r.headers.get('X-WP-Total')) || 0 };
}

/** Who am I logged in as, and can I edit posts? */
export async function wpTest(c: WpConnection) {
  const { json } = await call(c, '/users/me?context=edit');
  const caps = json.capabilities || {};
  return {
    name: String(json.name || json.slug || c.user),
    canPublish: !!caps.publish_posts,
    canEdit: !!caps.edit_posts,
    roles: (json.roles || []) as string[]
  };
}

/** The status a post has in WordPress right now, or 'gone' when it was deleted or binned. */
export async function wpStatus(c: WpConnection, type: 'posts' | 'pages', id: number): Promise<string> {
  try {
    const { json } = await call(c, `/${type}/${id}?context=edit&_fields=id,status`);
    return json.status === 'trash' ? 'gone' : String(json.status || '');
  } catch (err: any) {
    if (err?.gone) return 'gone';
    throw err;
  }
}

/** Create a post or page, or update it when an id is given. An update without a status keeps the post's own. */
export async function wpSave(c: WpConnection, doc: WpDoc) {
  const type = doc.type || c.postType || 'posts';
  const body: Record<string, unknown> = {
    title: doc.title,
    content: doc.content
  };
  const status = doc.status || (doc.id ? undefined : c.status || 'draft');
  if (status) body.status = status;
  if (doc.slug) body.slug = doc.slug;
  if (doc.excerpt) body.excerpt = doc.excerpt;
  if (type === 'posts') {
    if (doc.categories?.length) body.categories = doc.categories;
    if (doc.tags?.length) body.tags = doc.tags;
  }
  const meta: Record<string, string> = {};
  if (c.seoPlugin === 'yoast') {
    if (doc.seoTitle) meta._yoast_wpseo_title = doc.seoTitle;
    if (doc.seoDescription) meta._yoast_wpseo_metadesc = doc.seoDescription;
    if (doc.focusKeyword) meta._yoast_wpseo_focuskw = doc.focusKeyword;
  } else if (c.seoPlugin === 'rankmath') {
    if (doc.seoTitle) meta.rank_math_title = doc.seoTitle;
    if (doc.seoDescription) meta.rank_math_description = doc.seoDescription;
    if (doc.focusKeyword) meta.rank_math_focus_keyword = doc.focusKeyword;
  }
  if (Object.keys(meta).length) body.meta = meta;
  const { json } = await call(c, `/${type}${doc.id ? '/' + doc.id : ''}`, { method: 'POST', body: JSON.stringify(body) });
  return {
    id: Number(json.id),
    link: String(json.link || ''),
    status: String(json.status || ''),
    editLink: `${base(c)}/wp-admin/post.php?post=${json.id}&action=edit`,
    type
  };
}

export interface WpItem {
  id: number;
  type: 'posts' | 'pages';
  title: string;
  slug: string;
  link: string;
  status: string;
  modified: string;
  excerpt: string;
}

const strip = (html: string) =>
  String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#8217;/g, '’')
    .replace(/\s+/g, ' ')
    .trim();

/** Every post and page on the site (published and drafts), newest first. */
export async function wpList(c: WpConnection, type: 'posts' | 'pages', onProgress?: (done: number, total: number) => void): Promise<WpItem[]> {
  const out: WpItem[] = [];
  for (let page = 1; page <= 20; page++) {
    const { json, total } = await call(c, `/${type}?per_page=100&page=${page}&status=publish,draft,pending,future&context=edit&_fields=id,title,slug,link,status,modified,excerpt`);
    if (!Array.isArray(json)) break;
    for (const p of json)
      out.push({
        id: p.id,
        type,
        title: strip(p.title?.raw || p.title?.rendered || ''),
        slug: p.slug || '',
        link: p.link || '',
        status: p.status || '',
        modified: String(p.modified || '').slice(0, 10),
        excerpt: strip(p.excerpt?.raw || p.excerpt?.rendered || '')
      });
    onProgress?.(out.length, total);
    if (json.length < 100) break;
  }
  return out;
}

export interface WpTerm {
  id: number;
  name: string;
  slug: string;
  count: number;
  parent?: number;
}
export async function wpTerms(c: WpConnection, kind: 'categories' | 'tags'): Promise<WpTerm[]> {
  const out: WpTerm[] = [];
  for (let page = 1; page <= 10; page++) {
    const { json } = await call(c, `/${kind}?per_page=100&page=${page}&_fields=id,name,slug,count,parent`);
    if (!Array.isArray(json)) break;
    out.push(...json);
    if (json.length < 100) break;
  }
  return out;
}

/** Find a term by name, or create it. */
export async function wpEnsureTerm(c: WpConnection, kind: 'categories' | 'tags', name: string, known: WpTerm[]): Promise<number> {
  const hit = known.find(t => t.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (hit) return hit.id;
  const { json } = await call(c, `/${kind}`, { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
  known.push({ id: json.id, name: json.name, slug: json.slug, count: 0 });
  return json.id;
}
