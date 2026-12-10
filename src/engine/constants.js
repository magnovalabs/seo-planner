export const KEY = 'seo-topic-map-v1';

export const UI_KEY = 'seo-topic-map-ui';

export const STATUSES = ['Idea', 'Researching', 'Brief ready', 'Writing', 'In review', 'Published', 'Needs update'];

export const PRIORITIES = ['High', 'Medium', 'Low'];

export const INTENTS = ['Informational', 'Navigational', 'Commercial', 'Transactional', 'Mixed'];

export const SCHEMAS = [
  'Article',
  'BlogPosting',
  'HowTo',
  'FAQPage',
  'Product',
  'Service',
  'LocalBusiness',
  'WebPage',
  'CollectionPage'
];

export const STOP = new Set('a an the and or of to in on for with your is are at by from'.split(' '));

export const PLAN_FIELDS = [
  {
    key: 'keywords',
    title: 'Keywords',
    add: 'keyword',
    columns: ['Keyword', 'Monthly volume', 'Intent', 'Source'],
    hint: 'Primary, secondary and long-tail variations with volume from your keyword tool. ★ sets the primary keyword.'
  },
  {
    key: 'questions',
    title: 'Questions (FAQ / People Also Ask)',
    add: 'question',
    columns: ['Question', 'Short answer', 'Source'],
    hint: 'Real questions searchers ask. Short answers feed the FAQ section and schema.'
  },
  {
    key: 'suggestions',
    title: 'Google Autocomplete ideas',
    add: 'suggestion',
    columns: ['Google suggestion', 'Source']
  },
  {
    key: 'links',
    title: 'Internal links',
    add: 'internal link',
    columns: ['Target page or URL', 'Anchor text'],
    hint: 'Descriptive anchors to the pillar, parent cluster and sibling articles.'
  },
  {
    key: 'externalLinks',
    title: 'External links',
    add: 'external link',
    columns: ['External URL', 'Anchor text'],
    hint: 'Authoritative sources: studies, official docs, original data.'
  },
  {
    key: 'aiCoverage',
    title: 'AI coverage (ChatGPT, Gemini, AI Overviews…)',
    add: 'AI query',
    columns: ['Query', 'AI model', 'Intent', 'Cited?', 'Competitors cited', 'Checked on'],
    hint: 'Prompts people ask AI assistants about this topic, and whether your brand or page is cited in the answer.'
  },
  { key: 'customColumns', title: 'Custom fields', add: 'custom field', columns: ['Column name', 'Value'] }
];

export const KEYWORD_TYPES = ['Secondary keyword', 'Long-tail keyword', 'Other keyword'];

export const AI_MODELS = ['ChatGPT', 'Gemini', 'Google AI Overviews', 'Perplexity', 'Copilot', 'Claude', 'Other'];

export const SELECT_COLS = {
  Intent: INTENTS,
  'AI model': AI_MODELS,
  'Keyword type': KEYWORD_TYPES,
  'Cited?': ['Cited with link', 'Mentioned, no link', 'Not cited', 'No AI Overview']
};

export const NODE_FIELDS = PLAN_FIELDS.filter(f => f.key !== 'customColumns').map(f =>
  f.key === 'keywords'
    ? {
        ...f,
        columns: ['Keyword', 'Monthly volume', 'Intent', 'Keyword type', 'Source'],
        hint: 'Keywords this section should cover.'
      }
    : { ...f, hint: '' }
);

export function ensurePlan(obj, fields) {
  if (!obj.plan || typeof obj.plan !== 'object') obj.plan = {};
  for (const f of fields) {
    const rows = (obj.plan[f.key] = Array.isArray(obj.plan[f.key]) ? obj.plan[f.key].filter(Array.isArray) : []);
    for (const r of rows) for (let i = 0; i < f.columns.length; i++) r[i] = r[i] == null ? '' : String(r[i]);
  }
  return obj.plan;
}

export const BRIEF = {
  writing: [
    ['Content angle', 'text', 'What makes this page better or different than what ranks today?'],
    ['Introduction and quick answer', 'textarea', 'Answer the search query in the first 2–3 sentences.'],
    ['Examples and evidence', 'textarea', 'Data, case studies, screenshots, expert quotes (E-E-A-T).'],
    ['Blog draft', 'textarea', 'Write or paste the draft here.'],
    ['Conclusion and next step', 'textarea', 'Summarize and lead into the call to action.'],
    ['Editorial review notes', 'textarea', 'Fact-check, tone, compliance…']
  ],
  publishing: [
    [
      'Image and alt text notes',
      'textarea',
      'e.g. Hero: audit dashboard — alt “technical SEO audit checklist in a spreadsheet”'
    ],
    ['Sources and external links', 'textarea'],
    ['Indexing and other SEO notes', 'textarea', 'e.g. Add to XML sitemap, request indexing, update pillar links']
  ]
};

export const BRIEF_LABELS = [
  'Content',
  'Primary keyword',
  'Page intent',
  'Audience',
  'Tone of voice',
  'Content goal',
  'Call to action',
  'Site origin',
  'Parent path',
  'URL slug',
  'Canonical URL',
  'SEO title',
  'Meta description',
  'Schema type',
  ...BRIEF.writing.map(f => f[0]),
  ...BRIEF.publishing.map(f => f[0])
];

export const LEGACY = ['H1', 'H2 and H3 outline', 'Entities and related terms'];
