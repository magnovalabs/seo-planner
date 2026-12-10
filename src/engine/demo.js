import { S } from './state.js';
import { extractPage } from './competitor.js';
import { KEYWORD_TYPES } from './constants.js';
import { EXPECTED_CTR } from './datasets.js';
import { makeZip } from './files.js';
import { migrate, newCluster, newPillar, newProject, newTopic, pagesOf } from './model.js';
import { makeNode } from './outline.js';
import { pageUrl, suggestLinks, suggestMeta, suggestTitle } from './seo.js';
import { SCHEMA_BY_TYPE, categoriesFromClusters, ensureTag, newSitePage, taxo } from './site.js';
import { addDays, hostOf, pathKey, round2, titleCase, today, uid } from './utils.js';

export function demoRng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEMO_ORIGIN = 'https://brightsmile.example';

// Runs fn with the engine pointed at a demo map. Saving waits meanwhile: a save would write that map
// into the project that is open, which is someone's own work.
function onMap(m, fn) {
  const map = S.map,
    hold = S.holdSave;
  S.map = m;
  S.holdSave = true;
  try {
    return fn();
  } finally {
    S.map = map;
    S.holdSave = hold;
  }
}

export const DEMO_SITE = {
  pillar: [
    'Dental Implants: The Complete Guide',
    'dental implants',
    49500,
    'Informational',
    'dental-implants',
    'Published',
    [11.8, 14.6],
    [
      ['what are dental implants', 8100, 'Informational'],
      ['dental implants near me', 33100, 'Transactional'],
      ['tooth implant', 14800, 'Informational'],
      ['dental implant pros and cons', 1900, 'Informational']
    ],
    [
      'What are dental implants made of?',
      'How long do dental implants last?',
      'Who is a good candidate for dental implants?'
    ]
  ],
  clusters: [
    [
      'Implant Costs',
      'dental implant cost',
      22200,
      'Commercial',
      'cost',
      'Published',
      [7.9, 9.3],
      [
        ['implant cost per tooth', 4400, 'Commercial'],
        ['cheap dental implants', 6600, 'Commercial']
      ],
      ['Why are dental implants so expensive?'],
      [
        [
          'How much do dental implants cost in 2026?',
          'how much do dental implants cost',
          12100,
          'Commercial',
          'how-much-do-dental-implants-cost',
          'Published',
          [6.4, 8.8],
          [
            ['dental implant price', 5400, 'Commercial'],
            ['full mouth dental implants cost', 9900, 'Commercial'],
            ['single tooth implant cost', 3600, 'Commercial']
          ],
          ['Is a dental implant worth the money?', 'What is the cheapest way to get dental implants?']
        ],
        [
          'Are dental implants covered by insurance?',
          'dental implants insurance',
          2900,
          'Informational',
          'dental-implants-insurance',
          'In review',
          [15.2, 18.9],
          [['does insurance cover dental implants', 2400, 'Informational']],
          ['Does Medicare cover dental implants?']
        ],
        [
          'Dental implant financing options',
          'dental implant financing',
          1600,
          'Commercial',
          'dental-implant-financing',
          'Writing',
          null,
          [['dental implants payment plan', 880, 'Commercial']],
          []
        ]
      ]
    ],
    [
      'Implant Procedure',
      'dental implant procedure',
      9900,
      'Informational',
      'procedure',
      'Published',
      [9.6, 9.2],
      [['implant surgery steps', 1300, 'Informational']],
      ['How long does the implant procedure take?'],
      [
        [
          'Dental implant procedure step by step',
          'dental implant procedure steps',
          2400,
          'Informational',
          'dental-implant-procedure-steps',
          'Published',
          [12.7, 10.1],
          [['bone graft for implants', 3600, 'Informational']],
          ['Is a bone graft needed for implants?']
        ],
        [
          'Dental implant recovery timeline',
          'dental implant recovery',
          4400,
          'Informational',
          'dental-implant-recovery',
          'Published',
          [4.9, 6.2],
          [
            ['dental implant healing stages', 1000, 'Informational'],
            ['what to eat after dental implant', 2900, 'Informational']
          ],
          ['How long does it take to recover from a dental implant?', 'Can I eat after a dental implant?']
        ],
        [
          'Does getting a dental implant hurt?',
          'does dental implant hurt',
          3600,
          'Informational',
          'does-dental-implant-hurt',
          'Brief ready',
          null,
          [['implant pain after surgery', 1300, 'Informational']],
          ['How painful is a dental implant?']
        ]
      ]
    ],
    [
      'Implant Types',
      'types of dental implants',
      6600,
      'Informational',
      'types',
      'Published',
      [2.8, 3.1],
      [['dental implant options', 1900, 'Informational']],
      [],
      [
        [
          'All-on-4 dental implants explained',
          'all on 4 dental implants',
          27100,
          'Commercial',
          'all-on-4-dental-implants',
          'Published',
          [17.4, 19.8],
          [['all on 4 cost', 8100, 'Commercial']],
          ['How long do All-on-4 implants last?']
        ],
        [
          'Mini dental implants vs traditional implants',
          'mini dental implants',
          5400,
          'Commercial',
          'mini-dental-implants',
          'Researching',
          null,
          [],
          []
        ],
        [
          'Same-day dental implants',
          'same day dental implants',
          4400,
          'Commercial',
          'same-day-dental-implants',
          'Idea',
          null,
          [],
          []
        ]
      ]
    ],
    [
      'Implant Aftercare',
      'dental implant aftercare',
      1900,
      'Informational',
      'aftercare',
      'Writing',
      null,
      [],
      [],
      [
        [
          'How to clean dental implants',
          'how to clean dental implants',
          1600,
          'Informational',
          'how-to-clean-dental-implants',
          'Published',
          [8.8, 7.6],
          [['water flosser for implants', 720, 'Commercial']],
          ['Can you use a water flosser on implants?']
        ],
        [
          'Dental implant failure signs',
          'dental implant failure',
          3600,
          'Informational',
          'dental-implant-failure',
          'Published',
          null,
          [],
          ['What does a failing implant feel like?']
        ]
      ]
    ],
    [
      'Implants vs Alternatives',
      'dental implants vs dentures',
      6600,
      'Commercial',
      'alternatives',
      'Published',
      [9.9, 8.7],
      [['implants or bridge', 1900, 'Commercial']],
      [],
      [
        [
          'Dental implants vs bridges',
          'dental implants vs bridges',
          2900,
          'Commercial',
          'implants-vs-bridges',
          'Published',
          [6.1, 7.3],
          [],
          ['Which lasts longer, a bridge or an implant?']
        ],
        [
          'Implants or dentures: which is better?',
          'dental implants vs dentures',
          6600,
          'Commercial',
          'implants-or-dentures',
          'Published',
          [13.5, 11.2],
          [],
          ['Are implants better than dentures?']
        ]
      ]
    ]
  ]
};

// A second pillar for a local practice: money pages and location pages, with sub-pages under some of them.
// Same order as DEMO_SITE; a cluster or topic can carry its pages at [9] and its kind of page at [10].
export const DEMO_SITE2 = {
  pillar: [
    'Dental Clinic in Pune',
    'dental clinic in pune',
    6600,
    'Transactional',
    'dental-clinic-pune',
    'Writing',
    null,
    [
      ['best dental clinic in pune', 1900, 'Transactional'],
      ['dentist in pune', 4400, 'Transactional']
    ],
    ['How much does a dental check-up cost in Pune?']
  ],
  clusters: [
    [
      'Treatments in Pune',
      'dental treatment in pune',
      1300,
      'Transactional',
      'treatments',
      'Brief ready',
      null,
      [['dental clinic treatments', 590, 'Commercial']],
      [],
      [
        [
          'Teeth whitening in Pune',
          'teeth whitening in pune',
          1600,
          'Transactional',
          'teeth-whitening',
          'Published',
          [8.4, 11.2],
          [['teeth whitening cost in pune', 880, 'Commercial']],
          ['How long does teeth whitening last?'],
          [],
          'Money page (service)'
        ],
        [
          'Root canal treatment in Pune',
          'root canal treatment in pune',
          2400,
          'Transactional',
          'root-canal',
          'Brief ready',
          null,
          [['painless root canal pune', 320, 'Transactional']],
          ['Is a root canal painful?'],
          [
            [
              'Root canal cost in Pune',
              'root canal cost in pune',
              1000,
              'Commercial',
              'cost',
              'Idea',
              null,
              [],
              ['Is a root canal cheaper than an extraction?'],
              [],
              'Money page (service)'
            ]
          ],
          'Money page (service)'
        ],
        [
          'Dental veneers in Pune',
          'veneers in pune',
          880,
          'Transactional',
          'veneers',
          'Writing',
          null,
          [['veneers cost in pune', 480, 'Commercial']],
          [],
          [
            [
              'Composite vs porcelain veneers',
              'composite vs porcelain veneers',
              1300,
              'Informational',
              'composite-vs-porcelain',
              'Researching',
              null,
              [],
              ['Which veneers last longer?'],
              [],
              ''
            ]
          ],
          'Money page (service)'
        ]
      ],
      'Money page (service)'
    ],
    [
      'Areas we serve',
      'dentist near me pune',
      2900,
      'Transactional',
      'areas',
      'Idea',
      null,
      [],
      [],
      [
        [
          'Dentist in Kothrud',
          'dentist in kothrud',
          1000,
          'Transactional',
          'dentist-kothrud',
          'Published',
          [5.2, 6.9],
          [['dental clinic kothrud', 590, 'Transactional']],
          [],
          [],
          'Location page'
        ],
        ['Dentist in Baner', 'dentist in baner', 720, 'Transactional', 'dentist-baner', 'Writing', null, [], [], [], 'Location page'],
        [
          'Dentist in Viman Nagar',
          'dentist in viman nagar',
          590,
          'Transactional',
          'dentist-viman-nagar',
          'Idea',
          null,
          [],
          [],
          [],
          'Location page'
        ]
      ],
      'Location page'
    ]
  ]
};

/** Each page of the second pillar with its address, in map order. */
function demoSite2Paths() {
  const out = [],
    root = '/' + DEMO_SITE2.pillar[4];
  out.push({ spec: DEMO_SITE2.pillar, path: root });
  for (const c of DEMO_SITE2.clusters) {
    out.push({ spec: c, path: root + '/' + c[4] });
    const sub = (list, path) =>
      list.forEach(t => {
        out.push({ spec: t, path: path + '/' + t[4] });
        sub(t[9] || [], path + '/' + t[4]);
      });
    sub(c[9], '/pune');
  }
  return out;
}

export const DEMO_PARAS = [
  'Dental implants replace missing teeth with a titanium or zirconia post that fuses with the jawbone, topped with a custom crown. Because the post acts like a natural root, an implant protects the bone and lets you chew normally.',
  'The total price depends on how many teeth you replace, the materials you choose, and whether you need extra work such as a bone graft or sinus lift. A single implant with crown usually costs far more than a bridge at first, but it can last decades with good care.',
  'Most patients start with a consultation and a 3D scan. The dentist checks bone density, gum health and your medical history, then plans where each implant should sit. A clear plan prevents surprises later and keeps the cost estimate honest.',
  'Insurance rarely pays for the whole treatment. Many plans cover part of the crown or the extraction, and some cover the implant itself after a waiting period. Ask your clinic for a written estimate and send it to your insurer before you book.',
  'Healing takes time. The implant needs three to six months to bond with the bone before the final crown is attached. During that time you can wear a temporary tooth, eat soft food, and keep the area clean with a soft brush.',
  'Good aftercare keeps implants healthy. Brush twice a day, clean between teeth with floss or a water flosser, and see your dentist for checkups. Smoking and uncontrolled diabetes raise the risk that an implant fails.',
  'Compared with dentures, implants feel more natural and do not slip. Compared with bridges, they do not require grinding down healthy neighbouring teeth. The right choice depends on your budget, your bone, and how long you want the result to last.'
];

export function demoProject(rng) {
  const tag = (s, daysAgo = 14) => `${s} · ${addDays(today(), -daysAgo)}`;
  // r: the random sequence to draw from; the second pillar has its own, so the first pillar's demo data stays put
  const mk = (spec, type, r = rng) => {
    const [name, kw, vol, intent, slug, status, , extra, qs] = spec;
    const p =
      type === 'pillar'
        ? migrate({ pillar: name, clusters: [] })
        : type === 'pillar2'
          ? newPillar(name)
          : type === 'cluster'
            ? newCluster(name)
            : newTopic(name);
    p.meta.status = status;
    p.meta.priority = ['High', 'Medium', 'Low'][Math.floor(r() * 3)];
    p.meta.owner = ['Priya (writer)', 'Arjun (SEO)', 'Neha (writer)'][Math.floor(r() * 3)];
    p.meta.wordTarget = String(type === 'pillar' || type === 'pillar2' ? 3500 : type === 'cluster' ? 2200 : 1500);
    p.meta.due = addDays(today(), Math.floor(r() * 40) - 10);
    p.meta.source = type === 'topic' && r() < 0.5 ? 'Claude' : '';
    Object.assign(p.brief, {
      'Primary keyword': kw,
      'Page intent': intent,
      'URL slug': slug,
      Audience: 'Adults aged 35–70 considering tooth replacement',
      'Tone of voice': 'Reassuring, expert, plain English',
      'Call to action': 'Book a free implant consultation'
    });
    p.plan.keywords.push(
      [kw, String(vol), intent, tag('Semrush')],
      ...extra.map(([k, v, i]) => [k, String(v), i, tag(rng() < 0.5 ? 'Semrush' : 'Google Keyword Planner')])
    );
    for (const q of qs) p.plan.questions.push([q, '', tag('People Also Ask', 9)]);
    p.plan.suggestions.push(
      [kw + ' near me', tag('Google Autocomplete', 5)],
      [kw + ' reviews', tag('Google Autocomplete', 5)]
    );
    p.plan.externalLinks.push([
      'https://www.ada.org/resources/ada-library/oral-health-topics/dental-implants',
      'American Dental Association'
    ]);
    return p;
  };
  const m = mk(DEMO_SITE.pillar, 'pillar');
  m.brief['Site origin'] = DEMO_ORIGIN;
  m.brief['Parent path'] = '';
  for (const cs of DEMO_SITE.clusters) {
    const c = mk(cs, 'cluster');
    c.brief['Parent path'] = '/dental-implants';
    for (const ts of cs[9]) {
      const t = mk(ts, 'topic');
      t.brief['Parent path'] = '/blog';
      c.topics.push(t);
    }
    m.clusters.push(c);
  }
  const rng2 = demoRng(7041);
  // a question big enough for a page of its own, as a sub-page of the insurance topic
  const insurance = m.clusters[0].topics[1];
  const medicare = mk(
    [
      'Does Medicare cover dental implants?',
      'does medicare cover dental implants',
      1300,
      'Informational',
      'does-medicare-cover-dental-implants',
      'Idea',
      null,
      [['medicare dental implants', 590, 'Informational']],
      ['What does Medicare Advantage pay for implants?']
    ],
    'topic',
    rng2
  );
  medicare.parentId = insurance.id;
  medicare.brief['Parent path'] = '/blog';
  m.clusters[0].topics.push(medicare);
  // the second pillar: a local clinic page with its treatments (money pages) and the areas it serves (location pages)
  const local = p => {
    p.brief.Audience = 'Adults in Pune looking for a dentist they can trust';
    p.brief['Call to action'] = 'Book a visit at the Pune clinic';
    return p;
  };
  const P2 = local(mk(DEMO_SITE2.pillar, 'pillar2', rng2));
  P2.brief['Parent path'] = '';
  for (const cs of DEMO_SITE2.clusters) {
    const c = local(mk(cs, 'cluster', rng2));
    c.brief['Parent path'] = '/' + DEMO_SITE2.pillar[4];
    if (cs[10]) c.meta.pageType = cs[10];
    const put = (list, parentId, path) => {
      for (const ts of list) {
        const t = local(mk(ts, 'topic', rng2));
        t.parentId = parentId;
        t.brief['Parent path'] = path;
        if (ts[10]) t.meta.pageType = ts[10];
        c.topics.push(t);
        put(ts[9] || [], t.id, path + '/' + ts[4]);
      }
    };
    put(cs[9], '', '/pune');
    P2.clusters.push(c);
  }
  m.pillars = [P2];
  // a fully written brief, a half-done brief and a pillar brief, so the checklist shows all three states
  const full = m.clusters[0].topics[0],
    half = m.clusters[1].topics[1];
  for (const e of pagesOf(m)) suggestLinksFor(m, e);
  Object.assign(full.brief, {
    'SEO title': 'How Much Do Dental Implants Cost in 2026? Prices Explained',
    'Meta description':
      'How much do dental implants cost? See 2026 prices per tooth and full mouth, what affects the cost, insurance and financing options. Book a free consultation.',
    'Canonical URL': DEMO_ORIGIN + '/blog/how-much-do-dental-implants-cost',
    'Schema type': 'BlogPosting',
    'Content angle': 'Real price ranges from 40 clinics, with a cost calculator table.',
    'Introduction and quick answer':
      'How much do dental implants cost? In 2026 a single dental implant with crown usually costs between $3,000 and $5,500, and full-mouth implants range from $20,000 to $50,000 per arch. ' +
      DEMO_PARAS[1],
    'Blog draft': Array.from({ length: 4 }, () => DEMO_PARAS.join('\n\n')).join('\n\n'),
    'Examples and evidence':
      'Price survey of 40 US clinics (Oct 2026); ADA patient guide; case study: single molar implant, $4,200 total.',
    'Conclusion and next step':
      'Implants cost more up front but often less over a lifetime. Get a written plan and compare at least two clinics. Book a free consultation to get your exact price.',
    'Image and alt text notes': 'Hero: implant cost infographic — alt “dental implant cost per tooth infographic”.'
  });
  full.brief['Content'] = `# How Much Do Dental Implants Cost in 2026?

How much do dental implants cost? In 2026 a single dental implant with crown usually costs between $3,000 and $5,500, and full mouth dental implants cost $20,000 to $50,000 per arch. This guide explains what affects the dental implant price, what insurance pays and how to pay less.

![dental implant cost per tooth infographic](https://brightsmile.example/img/implant-cost.png)

## Average dental implant cost per tooth

The single tooth implant cost depends on the post, the abutment and the crown. Titanium posts are the most common; zirconia costs more. Most clinics quote one dental implant price that includes all three parts, but always ask for a written breakdown.

| Option | Low | Average | High |
| --- | --- | --- | --- |
| Single implant + crown | $3,000 | $4,200 | $5,500 |
| Implant-supported bridge | $6,000 | $9,000 | $15,000 |

### What is included in the price?

A complete quote covers the consultation, the 3D scan, the implant post, the abutment and the crown. Extractions and bone grafts are usually extra.

## Full mouth dental implants cost

Replacing a whole arch with All-on-4 implants is often cheaper than placing an implant for every tooth. See our [All-on-4 guide](${DEMO_ORIGIN}/blog/all-on-4-dental-implants) for details.

## What affects the cost of dental implants?

Location, the dentist's experience and lab fees all change the final number. If you need a bone graft or a sinus lift, expect to pay more and to wait longer before the crown is fitted.

### Location and clinic experience

Clinics in big cities usually charge more. An experienced implant dentist may cost more up front but can lower the risk of failure.

## Does insurance cover dental implants?

Many plans cover part of the crown or the extraction. Read our guide on [dental implants insurance](${DEMO_ORIGIN}/blog/dental-implants-insurance) before you book, and compare it with the [American Dental Association advice](https://www.ada.org/resources/ada-library/oral-health-topics/dental-implants).

![](https://brightsmile.example/img/clinic.jpg)

## Frequently asked questions

### Is a dental implant worth the money?

For most people yes: an implant can last decades, protects the jawbone and does not damage neighbouring teeth.

### What is the cheapest way to get dental implants?

Compare written quotes, ask about payment plans and check dental schools. Read more in our [complete guide to dental implants](${DEMO_ORIGIN}/dental-implants).

Ready to get your exact price? Book a free implant consultation with BrightSmile today.
`;
  full.plan.aiCoverage.push(
    ['how much does a dental implant cost', 'ChatGPT', 'Commercial', 'Mentioned, no link'],
    ['dental implant price per tooth 2026', 'Google AI Overviews', 'Commercial', 'Not cited'],
    ['are implants worth it', 'Perplexity', 'Informational', 'Cited with link']
  );
  full.plan.questions.forEach(r => {
    r[1] = 'Short answer: it depends on materials, bone grafts and the number of teeth; get a written estimate.';
  });
  const node = (heading, kws = [], ents = [], notes = '', kids = [], level) => {
    const n = makeNode(heading);
    n.plan.keywords = kws.map(k => (Array.isArray(k) ? k : [k, '', '', KEYWORD_TYPES[0], tag('Claude', 3)]));
    n.entities = ents;
    n.suggestions = notes;
    n.children = kids;
    if (level) n.level = level;
    n.hideDetails = true;
    return n;
  };
  full.brief.outline = node(
    'How Much Do Dental Implants Cost in 2026?',
    [['how much do dental implants cost', '12100', 'Commercial', KEYWORD_TYPES[0], tag('Semrush')]],
    ['dental implant', 'crown', 'abutment'],
    'Answer with a price range in the first two sentences.',
    [
      node(
        'Average dental implant cost per tooth',
        [
          ['single tooth implant cost', '3600', 'Commercial', KEYWORD_TYPES[0], tag('Semrush')],
          ['dental implant price', '5400', 'Commercial', KEYWORD_TYPES[0], tag('Semrush')]
        ],
        ['titanium', 'zirconia'],
        'Table of low / average / high prices.',
        [
          node(
            'What is included in the price?',
            ['implant post, abutment, crown'],
            [],
            'List each part with its share of the cost.'
          )
        ]
      ),
      node(
        'Full mouth dental implants cost',
        [['full mouth dental implants cost', '9900', 'Commercial', KEYWORD_TYPES[0], tag('Semrush')]],
        ['All-on-4'],
        'Link to the All-on-4 guide.'
      ),
      node(
        'What affects the cost of dental implants?',
        ['bone graft cost', 'sinus lift'],
        ['bone graft', 'CBCT scan'],
        '',
        [node('Location and clinic experience', [], [], ''), node('Materials and lab fees', [], [], '', [], 4)]
      ),
      node(
        'Does insurance cover dental implants?',
        [],
        ['Medicare', 'PPO'],
        'Short answer, then link to the insurance guide.'
      ),
      node(
        'Frequently asked questions',
        [],
        [],
        'Answer each in 40–60 words.',
        full.plan.questions.map(r => node(r[0]))
      )
    ]
  );
  full.brief.outline.hideDetails = false;
  Object.assign(half.brief, {
    'SEO title': 'Dental Implant Recovery',
    'Introduction and quick answer': DEMO_PARAS[4],
    'Schema type': 'HowTo'
  });
  half.brief.outline = node('Dental implant recovery timeline', [], [], '', [
    node('Day 1–3: first days after surgery'),
    node('Week 1–2: soft food and swelling')
  ]);
  Object.assign(m.brief, {
    'SEO title': 'Dental Implants: The Complete Guide (Costs, Procedure, Recovery)',
    'Meta description':
      'Everything about dental implants: how they work, costs, the procedure, recovery and aftercare, plus how implants compare with bridges and dentures.',
    'Schema type': 'Article',
    'Canonical URL': DEMO_ORIGIN + '/dental-implants',
    'Introduction and quick answer': DEMO_PARAS[0],
    'Blog draft': DEMO_PARAS.join('\n\n')
  });
  m.plan.aiCoverage.push(
    ['best dental implant clinic', 'ChatGPT', 'Transactional', 'Not cited'],
    ['what are dental implants', 'Gemini', 'Informational', 'Mentioned, no link']
  );
  const proj0 = newProject('Dental implants hub', m);
  proj0.datasets = demoDatasets(proj0.map, rng);
  proj0.tracking.tracked = [
    'dental implants',
    'dental implant cost',
    'how much do dental implants cost',
    'dental implant recovery',
    'all on 4 dental implants',
    'dental implants vs dentures',
    'types of dental implants',
    'dental implant procedure steps'
  ].map(q => ({ q, addedAt: addDays(today(), -60) }));
  demoExtras(proj0, rng);
  demoWebsite(proj0);
  return proj0;
}

export function suggestLinksFor(m, e) {
  onMap(m, () => suggestLinks(e));
}

export function demoDatasets(m, rng) {
  const end = addDays(today(), -3),
    A = { start: addDays(end, -27), end },
    B = { start: addDays(end, -55), end: addDays(end, -28) };
  const specs = [];
  const walk = (spec, type, parentPath) => {
    const path =
      type === 'pillar' ? '/dental-implants' : type === 'cluster' ? '/dental-implants/' + spec[4] : '/blog/' + spec[4];
    specs.push({ spec, path });
    if (type === 'pillar') DEMO_SITE.clusters.forEach(c => walk(c, 'cluster'));
    if (type === 'cluster') spec[9].forEach(t => walk(t, 'topic'));
  };
  walk(DEMO_SITE.pillar, 'pillar');
  const jitter = (v, f = 0.25) => v * (1 - f + rng() * 2 * f);
  // the second pillar's pages draw from their own sequence, so every number of the first pillar stays as it was
  const specs2 = demoSite2Paths(),
    paths2 = new Set(specs2.map(s => s.path)),
    rng2 = demoRng(9157),
    jitter2 = (v, f = 0.25) => v * (1 - f + rng2() * 2 * f);
  const rowsFor = which => {
    const qp = [];
    for (const { spec, path } of [...specs, ...specs2]) {
      const pos = spec[6];
      if (!pos) continue;
      const base = pos[which],
        r = paths2.has(path) ? rng2 : rng,
        jit = paths2.has(path) ? jitter2 : jitter;
      const queries = [[spec[1], spec[2], 0], ...spec[7].map(([k, v], i) => [k, v, 2 + i * 1.7])];
      for (const [q, vol, off] of queries) {
        const p = Math.max(1, base + off + (r() - 0.5) * 1.2);
        const impr = Math.round(jit(vol * (p <= 10 ? 0.85 : p <= 20 ? 0.35 : 0.08) * 0.93));
        let ctr = EXPECTED_CTR(p) * jit(1, 0.3);
        if (spec[4] === 'types' && q === spec[1]) ctr = 0.9; // demo: ranks #3 but almost nobody clicks → "Low CTR" opportunity
        qp.push(['', q, DEMO_ORIGIN + path, Math.round((impr * ctr) / 100), impr, round2(ctr), round2(p)]);
      }
    }
    // demo: two pages compete for the same query → "Keyword cannibalization"
    qp.push([
      '',
      'dental implants vs dentures',
      DEMO_ORIGIN + '/dental-implants/alternatives',
      which ? 40 : 55,
      which ? 2400 : 2100,
      which ? 1.67 : 2.62,
      which ? 8.7 : 9.9
    ]);
    // demo: a page that lost most of its clicks → "Declining pages"
    qp.push([
      '',
      'dental implant tooth',
      DEMO_ORIGIN + '/blog/old-implant-faq',
      which ? 160 : 35,
      which ? 3100 : 1800,
      which ? 5.16 : 1.94,
      which ? 5.8 : 13.9
    ]);
    const tot = qp.reduce((s, r) => ({ c: s.c + r[3], i: s.i + r[4] }), { c: 0, i: 0 });
    const per = which ? B : A,
      days = [];
    for (let d = 0; d < 28; d++) {
      const date = addDays(per.start, d),
        wk = [0.8, 1.1, 1.1, 1.05, 1, 0.85, 0.7][new Date(date + 'T00:00:00Z').getUTCDay()],
        trend = which ? 1 : 0.9 + d / 140;
      days.push([date, wk * trend * jitter(1, 0.12)]);
    }
    const wsum = days.reduce((s, x) => s + x[1], 0);
    const daily = days.map(([date, w]) => {
      const c = Math.round((tot.c * w) / wsum),
        i = Math.round((tot.i * w) / wsum);
      return [date, '', '', c, i, round2(i ? (c / i) * 100 : 0), round2(jitter(which ? 11.4 : 10.2, 0.06))];
    });
    return [...daily, ...qp];
  };
  const cols = ['date', 'query', 'page', 'clicks', 'impressions', 'ctr', 'position'];
  const ds = (name, source, kind, c, rows, per, extra = {}) => ({
    id: uid(),
    name,
    source,
    kind,
    fileName: extra.file || '',
    importedAt: new Date(Date.now() - (extra.ago || 0) * 864e5).toISOString(),
    start: per?.start || '',
    end: per?.end || '',
    role: extra.role || '',
    cols: c,
    rows
  });
  const out = [
    ds('Demo · Search performance (current 28 days)', 'Google Search Console', 'performance', cols, rowsFor(0), A, {
      file: 'demo-gsc-current.zip'
    }),
    ds('Demo · Search performance (previous 28 days)', 'Google Search Console', 'performance', cols, rowsFor(1), B, {
      file: 'demo-gsc-previous.zip',
      ago: 28
    })
  ];
  // 90 days of daily positions for tracked keywords
  const hist = [],
    hs = addDays(end, -89);
  const tracked = {
    'dental implants': [16.2, 11.8],
    'dental implant cost': [10.4, 7.9],
    'how much do dental implants cost': [11.5, 6.4],
    'dental implant recovery': [7.1, 4.9],
    'all on 4 dental implants': [22.4, 17.4],
    'dental implants vs dentures': [8.2, 10.6],
    'types of dental implants': [3.6, 2.8],
    'dental implant procedure steps': [9.4, 12.7]
  };
  for (let d = 0; d < 90; d++) {
    const date = addDays(hs, d);
    for (const [q, [from, to]] of Object.entries(tracked)) {
      const pos = round2(from + (to - from) * (d / 89) + (rng() - 0.5) * 1.6);
      const impr = Math.round(jitter(60));
      const ctr = EXPECTED_CTR(pos);
      hist.push([date, q, Math.round((impr * ctr) / 100), impr, round2(ctr), pos]);
    }
  }
  out.push(
    ds(
      'Demo · Tracked keywords daily (90 days)',
      'Google Search Console',
      'performance',
      ['date', 'query', 'clicks', 'impressions', 'ctr', 'position'],
      hist,
      { start: hs, end },
      { role: 'history' }
    )
  );
  // GA4 page metrics for both periods
  const ga = which =>
    out[which].rows
      .filter(r => r[2])
      .reduce((m2, r) => {
        const k = r[2].replace(DEMO_ORIGIN, '');
        m2[k] = (m2[k] || 0) + r[3];
        return m2;
      }, {});
  for (const which of [0, 1])
    out.push(
      ds(
        `Demo · GA4 pages (${which ? 'previous' : 'current'} 28 days)`,
        'Google Analytics 4',
        'analytics',
        ['page', 'sessions', 'users', 'engagement', 'conversions'],
        Object.entries(ga(which)).map(([path, clicks]) => {
          const jit = paths2.has(path) ? jitter2 : jitter;
          const s = Math.round(clicks * jit(1.7) + 20);
          return [path, s, Math.round(s * 0.82), round2(jit(58, 0.2)), Math.round(s * jit(0.035))];
        }),
        which ? B : A,
        { file: 'ga4-pages.csv' }
      )
    );
  // keyword research datasets
  const kwRows = list =>
    list.flatMap(({ spec, path }) => [
      [spec[1], spec[2], spec[3], spec[6]?.[0], path],
      ...spec[7].map(([k, v, i]) => [k, v, i, spec[6] ? spec[6][0] + 3 : '', path])
    ]);
  const allKw = kwRows(specs);
  const ideas = [
    ['dental implant specialist', 2400, 'Transactional'],
    ['zirconia implants', 1900, 'Commercial'],
    ['implant dentist cost', 1300, 'Commercial'],
    ['snap on dentures', 9900, 'Commercial'],
    ['dental implant before and after', 2900, 'Informational'],
    ['implant crown', 3600, 'Informational'],
    ['how long do dental implants last', 8100, 'Informational'],
    ['dental implants for seniors', 1600, 'Commercial'],
    ['implant supported bridge', 1300, 'Informational'],
    ['teeth in a day', 2400, 'Commercial']
  ];
  out.push(
    ds(
      'Demo · Semrush organic positions',
      'Semrush',
      'keywords',
      ['query', 'position', 'volume', 'difficulty', 'cpc', 'page', 'intent'],
      [
        ...allKw.map(([k, v, i, p, path]) => [
          k,
          p ? round2(p) : '',
          v,
          Math.round(jitter(55, 0.4)),
          round2(jitter(6.5, 0.5)),
          p ? DEMO_ORIGIN + path : '',
          i.toLowerCase()
        ]),
        ...ideas.map(([k, v, i]) => [
          k,
          '',
          v,
          Math.round(jitter(50, 0.4)),
          round2(jitter(5, 0.5)),
          '',
          i.toLowerCase()
        ]),
        ...kwRows(specs2).map(([k, v, i, p, path]) => [
          k,
          p ? round2(p) : '',
          v,
          Math.round(jitter2(40, 0.4)),
          round2(jitter2(3.5, 0.5)),
          p ? DEMO_ORIGIN + path : '',
          i.toLowerCase()
        ])
      ],
      null,
      { file: 'semrush-positions.csv', ago: 6 }
    )
  );
  out.push(
    ds(
      'Demo · Keyword Planner ideas',
      'Google Keyword Planner',
      'keywords',
      ['query', 'volume', 'competition', 'cpc'],
      [
        ...ideas,
        ['dental implants cost near me', 4400, ''],
        ['affordable dental implants', 3600, ''],
        ['permanent dentures', 12100, ''],
        ['implant tooth replacement', 1900, '']
      ].map(([k, v]) => [k, v, ['High', 'Medium', 'Low'][Math.floor(rng() * 3)], round2(jitter(8, 0.5))]),
      null,
      { file: 'Keyword Stats.csv', ago: 5 }
    )
  );
  out.push(
    ds(
      'Demo · People Also Ask',
      'People Also Ask',
      'questions',
      ['question', 'answer'],
      [
        [
          'How long do dental implants last?',
          'With good care, the implant post can last a lifetime; crowns often last 10–15 years.'
        ],
        [
          'Are dental implants painful?',
          'Most people feel pressure, not pain, during surgery thanks to local anaesthetic.'
        ],
        ['Can you get implants if you have bone loss?', 'Often yes, after a bone graft or with zygomatic implants.'],
        ['What is the downside of dental implants?', 'Higher upfront cost, surgery and healing time.'],
        ['How many teeth can be on one implant?', 'An implant bridge can hold three or four teeth on two implants.'],
        ['Can dental implants get cavities?', 'No, but the gums around them can get infected.'],
        ['Is it worth getting dental implants at 70?', 'Age alone is not a barrier; overall health matters more.'],
        [
          'What is the cheapest alternative to dental implants?',
          'Removable partial dentures are usually the lowest-cost option.'
        ],
        ['Do dental implants look natural?', 'Yes, crowns are colour-matched to your teeth.'],
        ['How soon can I eat after an implant?', 'Soft foods the same day; normal chewing after healing.']
      ],
      null,
      { file: 'alsoasked-dental-implants.json', ago: 4 }
    )
  );
  demoLiveSite(out, rng, specs, specs2, rng2);
  return out;
}

export function smallDemoProject(name, pillar, kw, clusters, site) {
  const m = migrate({ pillar, clusters: [] });
  m.brief['Primary keyword'] = kw;
  m.brief['Page intent'] = 'Commercial';
  m.brief['Site origin'] = site;
  m.meta.status = 'Brief ready';
  for (const [cn, topics] of clusters) {
    const c = newCluster(cn);
    c.brief['Primary keyword'] = cn.toLowerCase();
    for (const t of topics) {
      const tp = newTopic(t);
      tp.brief['Primary keyword'] = t.toLowerCase().replace(/[?:]/g, '');
      tp.meta.status = ['Idea', 'Researching', 'Writing'][t.length % 3];
      c.topics.push(tp);
    }
    m.clusters.push(c);
  }
  return newProject(name, m);
}

export const SAMPLE_FILES = {
  'cluster-plan-from-claude.md': {
    label: 'Cluster plan (Claude, Markdown)',
    use: 'Topic map → Import clusters',
    text: `Here is a topic cluster plan for a teeth whitening clinic:

# Teeth Whitening: The Complete Guide (keyword: teeth whitening)

## Cluster 1: Whitening Treatments (keyword: teeth whitening treatment)
- Professional teeth whitening vs at-home kits (keyword: professional teeth whitening)
- Laser teeth whitening: how it works (keyword: laser teeth whitening)
- Whitening strips: do they work?

## Cluster 2: Whitening Costs
- How much does teeth whitening cost? (keyword: teeth whitening cost)
- Is professional whitening worth the money?

## Cluster 3: Safety & Aftercare
- Is teeth whitening safe for enamel?
- Tooth sensitivity after whitening
- What not to eat after teeth whitening
`
  },
  'content-structure-from-claude.md': {
    label: 'Content structure (Claude, Markdown)',
    use: 'Brief → SEO content structure → Import structure',
    text: `# Teeth Whitening Cost: 2026 Price Guide
Keywords: teeth whitening cost, how much is teeth whitening
Entities: hydrogen peroxide, carbamide peroxide

## How much does teeth whitening cost?
Keywords: professional teeth whitening cost, whitening price
Notes: Give a price table first: in-office, take-home trays, strips.

### In-office whitening prices
### Take-home tray prices
Long-tail keywords: custom whitening trays cost

## What affects the price?
Entities: dentist experience, number of sessions

## Is teeth whitening covered by insurance?
Questions: Does insurance pay for whitening? Can I use an HSA for whitening?

## Cheaper alternatives
#### Whitening toothpaste
#### Whitening strips
`
  },
  'semrush-keywords.csv': {
    label: 'Semrush keyword export (CSV)',
    use: 'Data → Import (Semrush)',
    text: `Keyword,Position,Previous position,Search Volume,Keyword Difficulty,CPC,URL,Traffic,Keyword Intents
teeth whitening,18,21,"201,000",86,3.10,https://brightsmile.example/teeth-whitening,410,"informational, commercial"
teeth whitening cost,9,12,"27,100",54,4.20,https://brightsmile.example/teeth-whitening/cost,880,commercial
laser teeth whitening,14,14,"9,900",48,5.60,,0,commercial
is teeth whitening safe,6,9,"8,100",39,1.20,https://brightsmile.example/blog/whitening-safe,620,informational
whitening strips,32,40,"90,500",72,1.90,,0,commercial
`
  },
  'people-also-ask.json': {
    label: 'People Also Ask (JSON)',
    use: 'Data → Import (People Also Ask)',
    text: JSON.stringify(
      [
        {
          question: 'How long does teeth whitening last?',
          answer: 'Usually 6 months to 3 years, depending on diet and habits.'
        },
        {
          question: 'Does teeth whitening damage enamel?',
          answer: 'Not when used as directed; overuse can cause sensitivity.'
        },
        { question: 'What is the safest way to whiten teeth?' },
        { question: 'Can yellow teeth become white?' }
      ],
      null,
      2
    )
  },
  'keyword-planner.csv': {
    label: 'Google Keyword Planner (with title lines)',
    use: 'Data → Import (Keyword Planner)',
    text: 'Keyword Stats 2026-11-18 at 10_00_00\nAll locations\nKeyword\tCurrency\tAvg. monthly searches\tThree month change\tCompetition\tTop of page bid (low range)\tTop of page bid (high range)\nteeth whitening near me\tUSD\t10K – 100K\t0%\tHigh\t2.10\t8.50\nprofessional teeth whitening\tUSD\t1K – 10K\t+20%\tHigh\t3.00\t11.20\nteeth whitening kit\tUSD\t10K – 100K\t0%\tHigh\t0.80\t2.40\n'
  },
  'ga4-pages.csv': {
    label: 'GA4 Pages and screens (CSV)',
    use: 'Tracking → Upload GA4 CSV',
    text: `# ----------------------------------------
# Pages and screens: Page path and screen class
# ----------------------------------------
Page path and screen class,Views,Users,Sessions,Engagement rate,Key events
/teeth-whitening,4200,2900,3300,0.61,48
/teeth-whitening/cost,1800,1300,1500,0.66,31
/blog/whitening-safe,900,700,780,0.58,6
`
  }
};

export function sampleGscZip() {
  const end = addDays(today(), -3),
    start = addDays(end, -27);
  const dates = Array.from({ length: 28 }, (_, i) => {
    const d = addDays(start, i);
    return `${d},${20 + (i % 7) * 3},${900 + i * 12},${(2.2 + (i % 5) / 10).toFixed(2)}%,${(9.5 - i / 20).toFixed(1)}`;
  }).join('\n');
  return makeZip([
    {
      name: 'Queries.csv',
      text: 'Top queries,Clicks,Impressions,CTR,Position\nteeth whitening cost,310,9800,3.16%,8.7\nis teeth whitening safe,140,4100,3.41%,6.2\nteeth whitening,95,21000,0.45%,17.9\nlaser teeth whitening,22,2600,0.85%,13.4\n'
    },
    {
      name: 'Pages.csv',
      text: 'Top pages,Clicks,Impressions,CTR,Position\nhttps://brightsmile.example/teeth-whitening/cost,330,10500,3.14%,8.5\nhttps://brightsmile.example/blog/whitening-safe,150,4300,3.49%,6.1\nhttps://brightsmile.example/teeth-whitening,120,24000,0.5%,16.8\n'
    },
    { name: 'Dates.csv', text: 'Date,Clicks,Impressions,CTR,Position\n' + dates + '\n' },
    {
      name: 'Countries.csv',
      text: 'Country,Clicks,Impressions,CTR,Position\nUnited States,420,30000,1.4%,11.2\nIndia,60,6000,1%,14\n'
    },
    {
      name: 'Devices.csv',
      text: 'Device,Clicks,Impressions,CTR,Position\nMobile,380,27000,1.41%,11.8\nDesktop,100,9000,1.11%,10.3\n'
    },
    { name: 'Filters.csv', text: `Filter,Value\nSearch type,Web\nDate,Last 28 days (${start} to ${end})\n` }
  ]);
}

export function sampleCompareCsv() {
  return 'Top queries,Last 28 days Clicks,Previous 28 days Clicks,Last 28 days Impressions,Previous 28 days Impressions,Last 28 days CTR,Previous 28 days CTR,Last 28 days Position,Previous 28 days Position\nteeth whitening cost,310,240,9800,9100,3.16%,2.64%,8.7,10.2\nis teeth whitening safe,140,160,4100,4300,3.41%,3.72%,6.2,5.4\n';
}

export const DEMO_LIVE_EXTRA = [
  [
    '/',
    'BrightSmile Dental Clinic | Implants, Whitening & Veneers',
    'Your smile, our speciality',
    'Family and cosmetic dentistry: implants, whitening and veneers with free consultations.',
    200,
    'Indexable',
    820,
    'brightsmile dental',
    1300,
    [1.4, 1.5]
  ],
  [
    '/about',
    'About Us | BrightSmile Dental',
    'About BrightSmile',
    'Meet our dentists and learn about our clinic.',
    200,
    'Indexable',
    450,
    'brightsmile dentists',
    90,
    [2.1, 2.4]
  ],
  [
    '/contact',
    'Contact | BrightSmile Dental',
    'Contact us',
    '',
    200,
    'Indexable',
    160,
    'brightsmile contact',
    140,
    [1.2, 1.1]
  ],
  [
    '/services',
    'Dental Services | BrightSmile Dental',
    'Our services',
    'Implants, whitening, veneers and general dentistry.',
    200,
    'Indexable',
    380,
    'dental services',
    2900,
    [24.5, 26.1]
  ],
  [
    '/services/teeth-whitening',
    'Teeth Whitening Clinic | BrightSmile Dental',
    'Professional teeth whitening',
    'In-office and take-home teeth whitening from $299.',
    200,
    'Indexable',
    940,
    'teeth whitening clinic',
    6600,
    [7.4, 8.9]
  ],
  [
    '/services/dental-veneers',
    'Dental Veneers | BrightSmile Dental',
    'Porcelain dental veneers',
    'Natural-looking porcelain and composite veneers.',
    200,
    'Indexable',
    870,
    'dental veneers',
    40500,
    [15.3, 14.1]
  ],
  [
    '/blog/teeth-whitening-at-home',
    'How to Whiten Teeth at Home Safely',
    'How to whiten teeth at home',
    'Safe ways to whiten your teeth at home, what works and what to avoid.',
    200,
    'Indexable',
    1650,
    'teeth whitening at home',
    14800,
    [12.1, 13.0]
  ],
  [
    '/blog/teeth-whitening-cost',
    'Teeth Whitening Cost in 2026',
    'How much does teeth whitening cost?',
    'Teeth whitening prices for in-office, trays and strips.',
    200,
    'Indexable',
    1420,
    'teeth whitening cost',
    27100,
    [8.4, 11.6]
  ],
  [
    '/blog/is-teeth-whitening-safe',
    'Is Teeth Whitening Safe? A Dentist Explains',
    'Is teeth whitening safe?',
    'What whitening does to enamel and how to avoid sensitivity.',
    200,
    'Indexable',
    1280,
    'is teeth whitening safe',
    8100,
    [4.1, 4.6]
  ],
  [
    '/blog/dental-veneers-cost',
    'Dental Veneers Cost & Guide | BrightSmile',
    'How much do veneers cost?',
    'Porcelain vs composite veneer prices.',
    200,
    'Indexable',
    1100,
    'veneers cost',
    22200,
    [18.2, 21.4]
  ],
  [
    '/blog/veneers-guide',
    'Dental Veneers Cost & Guide | BrightSmile',
    'The complete guide to veneers',
    '',
    200,
    'Indexable',
    900,
    'veneers guide',
    1300,
    [22.8, 19.5]
  ],
  [
    '/blog/veneers-vs-crowns',
    'Veneers vs Crowns: Which Do You Need?',
    'Veneers vs crowns',
    'The difference between veneers and crowns, costs and lifespan.',
    200,
    'Indexable',
    1350,
    'veneers vs crowns',
    6600,
    [6.6, 7.2]
  ],
  [
    '/blog/old-implant-faq',
    'Dental Implant FAQ (2021)',
    'Dental implant FAQ',
    'Answers to common questions about implants.',
    200,
    'Indexable',
    650,
    null,
    0,
    null
  ],
  ['/blog/implant-tips', '5 Quick Implant Tips', 'Implant tips', '', 200, 'Indexable', 180, null, 0, null],
  ['/blog/old-promo', 'Summer Whitening Offer', '', '', 404, 'Non-Indexable', 0, null, 0, null],
  [
    '/blog/tag/implants',
    'Implants Archives | BrightSmile Dental',
    'Implants',
    '',
    200,
    'Non-Indexable (noindex)',
    120,
    null,
    0,
    null
  ]
];

export function demoLiveSite(out, rng, specs, specs2 = [], rng2 = rng) {
  const jit = (v, f = 0.2) => v * (1 - f + rng() * 2 * f),
    jit2 = (v, f = 0.2) => v * (1 - f + rng2() * 2 * f);
  // Search Console rows for live pages that are not in the topic map
  for (const which of [0, 1])
    for (const [path, , , , , , , q, vol, pos] of DEMO_LIVE_EXTRA) {
      if (!q || !pos) continue;
      const p = pos[which],
        impr = Math.round(jit(vol * (p <= 10 ? 0.85 : p <= 20 ? 0.35 : 0.08) * 0.93)),
        ctr = EXPECTED_CTR(p) * jit(1, 0.25);
      out[which].rows.push(['', q, DEMO_ORIGIN + path, Math.round((impr * ctr) / 100), impr, round2(ctr), round2(p)]);
    }
  const lm = d => addDays(today(), -Math.floor(d));
  const mapped = specs
    .filter(({ spec }) => spec[5] === 'Published' || spec[6])
    .map(({ spec, path }, i) => [
      path,
      spec[0] + ' | BrightSmile Dental',
      spec[0],
      i === 3 ? '' : `Learn about ${spec[1]}: costs, process and expert advice from BrightSmile.`,
      200,
      'Indexable',
      Math.round(jit(1500, 0.45)),
      lm(rng() * 400)
    ]);
  const extra = DEMO_LIVE_EXTRA.map(([path, title, h1, meta, status, idx, words]) => [
    path,
    title,
    h1,
    meta,
    status,
    idx,
    words,
    lm(200 + rng() * 900)
  ]);
  const mapped2 = specs2
    .filter(({ spec }) => spec[5] === 'Published' || spec[6])
    .map(({ spec, path }) => [
      path,
      spec[0] + ' | BrightSmile Dental',
      spec[0],
      `${spec[0]} at BrightSmile: prices, what to expect and how to book a visit.`,
      200,
      'Indexable',
      Math.round(jit2(900, 0.4)),
      lm(rng2() * 120)
    ]);
  const all = [...mapped, ...extra, ...mapped2],
    first = mapped.length + extra.length;
  out.push({
    id: uid(),
    name: 'brightsmile.example sitemap',
    source: 'Sitemap',
    kind: 'inventory',
    fileName: 'sitemap_index.xml',
    importedAt: new Date(Date.now() - 2 * 864e5).toISOString(),
    start: '',
    end: '',
    role: '',
    cols: ['page', 'lastmod'],
    rows: all.map(r => [DEMO_ORIGIN + r[0], r[7]])
  });
  out.push({
    id: uid(),
    name: 'Screaming Frog crawl (Internal HTML)',
    source: 'Screaming Frog',
    kind: 'inventory',
    fileName: 'internal_html.csv',
    importedAt: new Date(Date.now() - 864e5).toISOString(),
    start: '',
    end: '',
    role: '',
    cols: ['page', 'title', 'h1', 'meta', 'status', 'indexability', 'words', 'inlinks'],
    rows: all.map((r, i) => [DEMO_ORIGIN + r[0], r[1], r[2], r[3], r[4], r[5], r[6], Math.round((i < first ? jit : jit2)(14, 0.8))])
  });
}

export const DEMO_COMP_DOMAINS = [
  'healthline.com',
  'webmd.com',
  'colgate.com',
  'aspendental.com',
  'clearchoice.com',
  'nerdwallet.com',
  'forbes.com',
  'medicalnewstoday.com',
  'my.clevelandclinic.org',
  'dentaly.org',
  'bupa.co.uk',
  'humana.com'
];

export function demoSerpDataset(rng) {
  const rows = [],
    pick = (arr, n) =>
      arr
        .slice()
        .sort(() => rng() - 0.5)
        .slice(0, n);
  const topicSpecs = [{ spec: DEMO_SITE.pillar, path: '/dental-implants', group: -1 }];
  DEMO_SITE.clusters.forEach((c, ci) => {
    topicSpecs.push({ spec: c, path: '/dental-implants/' + c[4], group: ci });
    c[9].forEach(t => topicSpecs.push({ spec: t, path: '/blog/' + t[4], group: ci }));
  });
  for (const { spec, path, group } of topicSpecs) {
    const slug = spec[4];
    const topicUrls = pick(DEMO_COMP_DOMAINS, 10).map(
      d => `https://${d}/${slug.replace(/^dental-implants$/, 'dental-implants-guide')}`
    );
    const clusterUrls =
      group >= 0
        ? DEMO_COMP_DOMAINS.slice(group, group + 3).map(
            d => `https://${d}/dental-implants/${DEMO_SITE.clusters[group][4]}`
          )
        : [];
    const kws = [[spec[1], spec[2]], ...spec[7].map(([k, v]) => [k, v])];
    kws.forEach(([kw], ki) => {
      let urls = [...pick(topicUrls, 7), ...pick(clusterUrls, ki ? 2 : 1)];
      const pos = spec[6]?.[0];
      if (pos && pos <= 10) urls.splice(Math.max(0, Math.round(pos + ki * 1.5) - 1), 0, DEMO_ORIGIN + path);
      urls = [...new Set(urls)].slice(0, 10);
      urls.forEach((u, i) => rows.push([kw, i + 1, u, titleCase(kw) + ' | ' + hostOf(u)]));
    });
  }
  // cannibalization demo: two own pages in one SERP
  rows.push(['dental implants vs dentures', 4, DEMO_ORIGIN + '/blog/implants-or-dentures', 'Implants or dentures']);
  return {
    id: uid(),
    name: 'Demo · SERP top 10 (DataForSEO export)',
    source: 'SERP export',
    kind: 'serp',
    fileName: 'serp-top10.csv',
    importedAt: new Date(Date.now() - 3 * 864e5).toISOString(),
    start: '',
    end: '',
    role: '',
    cols: ['query', 'position', 'page', 'title'],
    rows
  };
}

export const DEMO_SECTION_POOL = [
  [
    'How much do dental implants cost?',
    'The average cost of a single dental implant ranges from $3,000 to $5,000 including the abutment and crown. Prices vary by city, dentist experience and materials such as titanium or zirconia.'
  ],
  [
    'Dental implant cost per tooth',
    'A single tooth implant usually includes the titanium post, the abutment and a porcelain crown. Expect $3,500 to $5,500 per tooth in most clinics, plus the initial consultation and CBCT scan.'
  ],
  [
    'Full mouth dental implants cost',
    'Full mouth dental implants cost between $20,000 and $50,000 per arch. All-on-4 implants replace a full arch with four implants and are often cheaper than individual implants for every tooth.'
  ],
  [
    'What affects the cost of dental implants?',
    'Bone grafts, sinus lifts, extractions and the number of implants change the price. A periodontist or oral surgeon may charge more than a general dentist, and lab fees for the crown add to the total.'
  ],
  [
    'Does insurance cover dental implants?',
    'Most dental insurance plans cover part of the crown or extraction but not the implant itself. Some plans pay after a waiting period. Medicare usually does not cover dental implants.'
  ],
  [
    'Payment plans and financing',
    'Many clinics offer payment plans, CareCredit financing or in-house membership plans. A health savings account (HSA) can also be used for dental implants in many cases.'
  ],
  [
    'Hidden costs: bone grafts and sinus lifts',
    'If your jawbone is too thin, a bone graft costs $300 to $3,000 and adds months to treatment. A sinus lift can add $1,500 to $5,000 for upper back teeth.'
  ],
  [
    'Dental implants vs dentures cost',
    'Dentures cost less up front, but implants last longer and protect the jawbone. Over 10 to 15 years the lifetime cost of implants can be similar to replacing dentures several times.'
  ],
  [
    'How to save money on dental implants',
    'Compare written quotes, ask about dental schools, check membership plans and consider dental tourism carefully. Cheap dental implants can cost more if they fail.'
  ],
  [
    'Are dental implants worth the cost?',
    'Dental implants have a success rate of about 95 percent over ten years. They feel natural, prevent bone loss and do not damage neighbouring teeth, which is why many patients consider them worth it.'
  ],
  [
    'Dental implant cost by country',
    'Dental tourism to Mexico, Turkey or Hungary can lower the price by 50 to 70 percent, but follow-up care and travel add cost and risk.'
  ],
  [
    'The dental implant procedure and timeline',
    'The process includes a consultation, implant surgery, three to six months of osseointegration and then the abutment and crown. Same-day dental implants are possible for some patients.'
  ]
];

export function demoCompetitorHtml(rng, i) {
  const d = DEMO_COMP_DOMAINS[i],
    picks = DEMO_SECTION_POOL.slice()
      .sort(() => rng() - 0.5)
      .slice(0, 6 + Math.floor(rng() * 4));
  const filler = [
    'Our dentists explain each step so you can plan your budget with confidence.',
    'Always ask for a written treatment plan that lists every fee.',
    'Prices in this guide are typical ranges reported by clinics and patient surveys.',
    'Your dentist will review your medical history, gum health and bone density first.',
    'Good oral hygiene and regular checkups help your implant last for decades.'
  ];
  const year = rng() < 0.6 ? ' (2026)' : '';
  const titles = [
    `How Much Do Dental Implants Cost in 2026? Full Price Guide`,
    `Dental Implant Cost: Prices Per Tooth & Full Mouth${year}`,
    `Dental Implants Cost Guide | ${d.split('.')[0]}`,
    `How Much Are Dental Implants? 7 Things That Affect the Price`,
    `Average Cost of Dental Implants${year} and How to Pay Less`
  ];
  const metas = [
    'Find out how much dental implants cost per tooth and for a full mouth, what insurance covers and how to finance treatment. Updated for 2026.',
    'Dental implants cost $3,000–$5,000 per tooth on average. Learn what affects the price, insurance coverage and payment options.',
    'See average dental implant prices, hidden costs like bone grafts, and tips to save money on your treatment.',
    'Our dentists explain the real cost of dental implants and the factors that change the price.',
    ''
  ];
  const sections = picks
    .map(
      ([hd, p]) =>
        `<h2>${hd}</h2><p>${p} ${filler[Math.floor(rng() * filler.length)]}</p><p>${p.split('. ').reverse().join('. ')}</p>${rng() < 0.4 ? `<ul><li>Consultation and 3D scan</li><li>Implant post and abutment</li><li>Crown and follow-up visits</li></ul>` : ''}${rng() < 0.5 ? `<h3>${hd.replace(/\?$/, '')}: what to ask your dentist</h3><p>${filler[Math.floor(rng() * filler.length)]} ${filler[Math.floor(rng() * filler.length)]}</p>` : ''}`
    )
    .join('\n');
  const faq = [
    'Is a dental implant worth the money?',
    'What is the cheapest way to get dental implants?',
    'How long do dental implants last?',
    'Does dental insurance cover implants?'
  ].slice(0, 2 + Math.floor(rng() * 3));
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': i % 2 ? 'MedicalWebPage' : 'Article',
        headline: titles[i],
        datePublished: '2025-0' + (1 + i) + '-12',
        dateModified: i === 3 ? '2024-06-01' : '2026-0' + (3 + i) + '-20',
        author: {
          '@type': 'Person',
          name: ['Dr. Sarah Lee, DDS', 'WebMD Editorial', 'Dr. Raj Patel', '', 'Dr. Anna Kim'][i]
        }
      },
      ...(i !== 2
        ? [
            {
              '@type': 'FAQPage',
              mainEntity: faq.map(q => ({
                '@type': 'Question',
                name: q,
                acceptedAnswer: { '@type': 'Answer', text: 'It depends on your situation.' }
              }))
            }
          ]
        : [])
    ]
  };
  return `<!doctype html><html><head><title>${titles[i]}</title><meta name="description" content="${metas[i]}"><link rel="canonical" href="https://${d}/dental-implant-cost"><meta property="og:title" content="${titles[i]}"><script type="application/ld+json">${JSON.stringify(schema)}<\/script></head><body><header><nav><a href="/">Home</a><a href="/services">Services</a></nav></header><main><article><h1>${titles[i].split(':')[0].replace(/\|.*/, '').trim()}</h1>${i !== 3 ? `<p class="byline">By ${schema['@graph'][0].author.name || 'Editorial team'}</p>` : ''}<p>Dental implants are the most natural way to replace missing teeth. ${DEMO_SECTION_POOL[0][1]}</p>${i % 2 ? '<nav class="toc"><a href="#cost">Cost</a><a href="#insurance">Insurance</a><a href="#faq">FAQ</a></nav>' : ''}<img src="/img/implant.jpg" alt="${i === 4 ? '' : 'dental implant cost chart'}">${sections}${i < 3 ? `<table><tr><th>Treatment</th><th>Average cost</th></tr><tr><td>Single implant</td><td>$4,200</td></tr><tr><td>All-on-4 (per arch)</td><td>$24,000</td></tr></table>` : ''}<h2>Frequently asked questions</h2>${faq.map(q => `<h3>${q}</h3><p>${filler[Math.floor(rng() * filler.length)]} ${DEMO_SECTION_POOL[Math.floor(rng() * 12)][1]}</p>`).join('')}<p>Read our <a href="https://${d}/dental-implants">dental implants guide</a>, compare <a href="https://${d}/dentures-vs-implants">dentures vs implants</a> and see <a href="https://${d}/dental-insurance">dental insurance options</a>.</p><p>Sources: <a href="https://www.ada.org/resources/ada-library/oral-health-topics/dental-implants">American Dental Association</a>${i % 2 ? ', <a href="https://www.ncbi.nlm.nih.gov/pmc/articles/PMC0000000/">NIH study on implant success rates</a>' : ''}${i === 1 ? ', <a href="https://www.aaid.com/about/press-room/dental-implants-faq">AAID</a>' : ''}.</p></article></main><footer>© ${d}</footer></body></html>`;
}

export function demoLinksDataset(m, rng) {
  const rows = [],
    url = p => DEMO_ORIGIN + pathKey(pageUrl(p) || '/');
  const link = (a, b, anchor, follow = 'true') => rows.push(['Hyperlink', a, b, anchor, 200, follow]);
  const extra = [
    '/',
    '/about',
    '/contact',
    '/services',
    '/services/teeth-whitening',
    '/services/dental-veneers',
    '/blog/teeth-whitening-at-home',
    '/blog/teeth-whitening-cost',
    '/blog/is-teeth-whitening-safe',
    '/blog/dental-veneers-cost',
    '/blog/veneers-guide',
    '/blog/veneers-vs-crowns',
    '/blog/old-implant-faq'
  ];
  // site-wide navigation
  for (const from of [
    ...extra,
    ...pagesOf(m)
      .filter(e => e.page.meta.status === 'Published')
      .map(e => pathKey(pageUrl(e.page)))
  ]) {
    link(DEMO_ORIGIN + from, DEMO_ORIGIN + '/', 'Home');
    link(DEMO_ORIGIN + from, DEMO_ORIGIN + '/services', 'Services');
    link(DEMO_ORIGIN + from, DEMO_ORIGIN + '/contact', 'Book a consultation');
  }
  link(DEMO_ORIGIN + '/', url(m), 'dental implants');
  link(DEMO_ORIGIN + '/services', url(m), 'Dental implants');
  link(DEMO_ORIGIN + '/services', DEMO_ORIGIN + '/services/teeth-whitening', 'Teeth whitening');
  link(DEMO_ORIGIN + '/services', DEMO_ORIGIN + '/services/dental-veneers', 'Veneers');
  m.clusters.forEach((c, ci) => {
    if (ci !== 3) link(url(m), url(c), c.brief['Primary keyword']);
    if (ci !== 1) link(url(c), url(m), 'dental implants guide');
    c.topics.forEach((t, ti) => {
      if (t.meta.status !== 'Published') return;
      if (!(ci === 2 && ti === 0)) link(url(c), url(t), t.brief['Primary keyword']);
      if (ti !== 1) link(url(t), url(c), ti % 2 ? 'click here' : c.brief['Primary keyword']);
      if (rng() < 0.6) link(url(t), url(m), 'complete guide to dental implants');
      const sib = c.topics.find(x => x !== t && x.meta.status === 'Published');
      if (sib && rng() < 0.5) link(url(t), url(sib), sib.brief['Primary keyword']);
    });
  });
  // the Pune pages that are live: the home page and the services page link to them
  for (const P of m.pillars || [])
    for (const c of P.clusters)
      for (const t of c.topics)
        if (t.meta.status === 'Published') {
          link(DEMO_ORIGIN + '/', url(t), t.name);
          link(DEMO_ORIGIN + '/services', url(t), t.brief['Primary keyword']);
        }
  link(DEMO_ORIGIN + '/blog/teeth-whitening-cost', DEMO_ORIGIN + '/services/teeth-whitening', 'teeth whitening');
  link(DEMO_ORIGIN + '/blog/veneers-guide', DEMO_ORIGIN + '/blog/dental-veneers-cost', 'veneers');
  link(DEMO_ORIGIN + '/blog/dental-veneers-cost', DEMO_ORIGIN + '/blog/old-promo', 'summer offer');
  rows.push([
    'Hyperlink',
    DEMO_ORIGIN + '/blog/veneers-vs-crowns',
    DEMO_ORIGIN + '/blog/veneers-guide',
    'veneers',
    200,
    'false'
  ]);
  rows.forEach(r => {
    if (r[2].endsWith('/blog/old-promo')) r[4] = 404;
  });
  return {
    id: uid(),
    name: 'Screaming Frog · All Inlinks',
    source: 'Screaming Frog',
    kind: 'links',
    fileName: 'all_inlinks.csv',
    importedAt: new Date(Date.now() - 864e5).toISOString(),
    start: '',
    end: '',
    role: '',
    cols: ['linkType', 'linkFrom', 'linkTo', 'anchor', 'status', 'follow'],
    rows
  };
}

export function demoWebsite(proj0) {
  const m = proj0.map,
    sp = (name, type, parentId, slug, path, extra = {}) => {
      const p = newSitePage(name, type, parentId);
      p.brief['URL slug'] = slug;
      p.brief['Parent path'] = path || '';
      p.brief['Schema type'] = SCHEMA_BY_TYPE[type] || '';
      Object.assign(p.brief, extra.brief || {});
      Object.assign(p.meta, extra.meta || {});
      (m.sitePages ??= []).push(p);
      return p;
    };
  sp('Home', 'Home', '', '', '', {
    meta: { status: 'Published' },
    brief: {
      'Primary keyword': 'dental clinic',
      'SEO title': 'BrightSmile Dental Clinic | Implants, Whitening & Veneers'
    }
  });
  sp('About us', 'Main page', '', 'about', '', { meta: { status: 'Published' } });
  sp('Contact', 'Main page', '', 'contact', '', { meta: { status: 'Published' } });
  const services = sp('Services', 'Money page (service)', '', 'services', '', {
    meta: { status: 'Published' },
    brief: { 'Primary keyword': 'dental services', 'Call to action': 'Book a consultation' }
  });
  sp('Dental implant treatment', 'Money page (service)', services.id, 'dental-implant-treatment', '/services', {
    meta: { status: 'Writing' },
    brief: {
      'Primary keyword': 'dental implant treatment',
      'Call to action': 'Book a free implant consultation',
      'Page intent': 'Transactional'
    }
  });
  sp('Teeth whitening', 'Money page (service)', services.id, 'teeth-whitening', '/services', {
    meta: { status: 'Published' },
    brief: { 'Primary keyword': 'teeth whitening clinic', 'Page intent': 'Transactional' }
  });
  sp('Dental veneers', 'Money page (service)', services.id, 'dental-veneers', '/services', {
    meta: { status: 'Published' },
    brief: { 'Primary keyword': 'dental veneers', 'Call to action': 'Get a veneers quote' }
  });
  const locs = sp('Locations', 'Main page', '', 'locations', '', { meta: { status: 'Published' } });
  for (const c of ['Pune', 'Mumbai', 'Nashik'])
    sp(`Dental implants in ${c}`, 'Location page', locs.id, 'dental-implants-' + c.toLowerCase(), '/locations', {
      meta: { status: c === 'Pune' ? 'Published' : 'Brief ready', location: c },
      brief: {
        'Primary keyword': 'dental implants in ' + c.toLowerCase(),
        'SEO title': `Dental Implants in ${c} | BrightSmile Dental`,
        'Meta description': `Affordable dental implants in ${c}. Experienced implant dentists, free consultation and flexible payment plans.`,
        'Call to action': 'Book in ' + c
      }
    });
  const res = sp('Resources', 'Resource / guide', '', 'resources', '', { meta: { status: 'Published' } });
  sp('Dental implant cost calculator', 'Tool / calculator', res.id, 'implant-cost-calculator', '/resources', {
    meta: { status: 'Idea' },
    brief: { 'Primary keyword': 'dental implant cost calculator' }
  });
  sp('Patient guide to implants (PDF)', 'Resource / guide', res.id, 'implant-patient-guide', '/resources', {
    meta: { status: 'Researching' }
  });
  sp('Case study: full-arch restoration', 'Case study', res.id, 'full-arch-case-study', '/resources', {
    meta: { status: 'Idea' }
  });
  sp('Privacy policy', 'Legal / policy', '', 'privacy-policy', '', { meta: { status: 'Published' } });
  onMap(m, () => {
    categoriesFromClusters();
    // the implant tags belong to the implant guide's posts, not to the Pune clinic's pages
    const T = taxo(),
      posts = pagesOf(m).filter(e => e.type === 'Supporting topic' && e.chain[0] === m);
    const tag = n => ensureTag(n),
      add = (pg, ...names) => {
        pg.meta.tags ??= [];
        names.forEach(n => {
          const t = tag(n);
          if (!pg.meta.tags.includes(t.id)) pg.meta.tags.push(t.id);
        });
      };
    posts.forEach(e => add(e.page, 'dental implants'));
    posts
      .filter(e => /cost|financ|insurance/i.test(e.page.name))
      .forEach(e => add(e.page, 'implant cost', 'payment options'));
    posts.filter(e => /recovery|hurt|procedure/i.test(e.page.name)).forEach(e => add(e.page, 'implant surgery'));
    add(posts[0].page, 'implant costs');
    add(posts[2].page, 'medicare');
    T.tags.push({ id: uid(), name: 'Implant Aftercare', slug: 'implant-aftercare' });
    posts[posts.length - 1].page.meta.cats = [];
    // demo titles & meta: most pages filled, a few deliberate problems to find in Titles & meta
    const ents = pagesOf(m);
    ents.forEach((e, i) => {
      if (i % 6 === 5) return;
      e.page.brief['SEO title'] ||= suggestTitle(e);
      e.page.brief['Meta description'] ||= suggestMeta(e);
    });
    const svc = ents.filter(e => e.page.meta.pageType === 'Money page (service)');
    if (svc[1] && svc[2]) {
      svc[2].page.brief['Meta description'] = svc[1].page.brief['Meta description'];
    }
    if (svc[0])
      svc[0].page.brief['SEO title'] =
        'Dental Implant Treatment, Full Mouth Implants, All-on-4 Implants and Same-Day Teeth at BrightSmile Dental Clinic';
    const about = ents.find(e => /about/i.test(e.page.name || ''));
    if (about) about.page.brief['SEO title'] = 'About';
  });
}

export function demoExtras(proj0, rng) {
  const m = proj0.map,
    full = m.clusters[0].topics[0],
    half = m.clusters[1].topics[1];
  proj0.datasets.push(demoSerpDataset(rng), demoLinksDataset(m, rng));
  // the page's entity map: what the page must name, how central each thing is, and its reference page
  const ent = (name, type, salience, section, why, sameAs = '') => ({ name, type, salience, section, why, sameAs, source: 'Demo' });
  full.semantic = {
    entities: [
      ent('dental implant', 'Concept', 90, 'Opening answer', 'The subject of the page.', 'https://en.wikipedia.org/wiki/Dental_implant'),
      ent('crown', 'Product', 90, 'Average dental implant cost per tooth', 'One of the three parts every quote includes.'),
      ent('abutment', 'Product', 60, 'What is included in the price?', 'The connector between post and crown.'),
      ent('titanium', 'Concept', 60, 'Materials and lab fees', 'The usual post material.', 'https://en.wikipedia.org/wiki/Titanium'),
      ent('zirconia', 'Concept', 60, 'Materials and lab fees', 'The costlier metal-free option.'),
      ent('bone graft', 'Concept', 60, 'What affects the cost of dental implants?', 'The most common extra cost.', 'https://en.wikipedia.org/wiki/Bone_grafting'),
      ent('All-on-4', 'Product', 60, 'Full mouth dental implants cost', 'The full-arch treatment readers compare against.'),
      ent('CBCT scan', 'Concept', 30, 'What is included in the price?', 'The 3D scan billed before surgery.', 'https://en.wikipedia.org/wiki/Cone_beam_computed_tomography'),
      ent('Medicare', 'Organization', 30, 'Does insurance cover dental implants?', 'Readers ask whether it pays.', 'https://en.wikipedia.org/wiki/Medicare_(United_States)'),
      ent('PPO', 'Concept', 30, 'Does insurance cover dental implants?', 'The plan type that most often pays part of the cost.')
    ]
  };
  // a few open jobs, so the Tasks screen shows what it is for
  const task = (title, o = {}) => ({ id: uid(), title, note: '', pageId: '', done: false, priority: 'Medium', owner: '', due: '', created: addDays(today(), -6), source: 'Demo', ...o });
  proj0.extras = {
    ...(proj0.extras || {}),
    tasks: [
      task('Merge “Implants or dentures” into “Implants vs Alternatives” and redirect the old address', { priority: 'High', owner: 'Arjun (SEO)', due: addDays(today(), -2), note: 'Both pages show up for “dental implants vs dentures”. Keep the stronger one.' }),
      task('Add the missing title and description to “Implant Procedure”', { priority: 'High', owner: 'Priya (writer)', due: addDays(today(), 3), pageId: m.clusters[1].id }),
      task('Link to the implant cost guide from the home page and the services page', { owner: 'Arjun (SEO)', due: addDays(today(), 6), pageId: full.id }),
      task('Ask the clinic for three patient photos for the recovery timeline', { priority: 'Low', owner: 'Neha (writer)' }),
      task('Refresh “Dental Implant FAQ (2021)” or fold it into the complete guide', { due: addDays(today(), 12) }),
      task('Send the November report to the clinic', { done: true, doneAt: addDays(today(), -4), owner: 'Arjun (SEO)', due: addDays(today(), -5) })
    ]
  };
  full.competitors = {
    keyword: full.brief['Primary keyword'],
    serp: {
      fetchedAt: addDays(today(), -2),
      results: [],
      paa: [
        'How much is a full set of dental implants?',
        'Why are dental implants so expensive?',
        'Does Medicare cover dental implants?'
      ],
      features: ['people also ask', 'AI overview', 'videos'],
      ai: {
        refs: [
          'https://www.healthline.com/health/dental-implants-cost',
          'https://www.nerdwallet.com/article/health/dental-implants-cost'
        ]
      }
    },
    items: [0, 1, 2, 3, 4].map(i => {
      const u = `https://${DEMO_COMP_DOMAINS[i]}/dental-implant-cost`,
        html = demoCompetitorHtml(rng, i),
        ex = extractPage(html, u);
      return {
        id: uid(),
        url: u,
        title: ex.title,
        source: 'SERP #' + (i + 1),
        addedAt: addDays(today(), -2),
        include: true,
        ex
      };
    })
  };
  full.plan.aiCoverage.forEach((r, i) => {
    r[4] = ['healthline.com, nerdwallet.com', 'webmd.com', ''][i] || '';
    r[5] = addDays(today(), -5);
  });
  m.clusters[1].plan.aiCoverage.push(
    [
      'how long does dental implant surgery take',
      'Google AI Overviews',
      'Informational',
      'Not cited',
      'clevelandclinic.org, healthline.com',
      addDays(today(), -5)
    ],
    [
      'dental implant procedure steps',
      'ChatGPT',
      'Informational',
      'Mentioned, no link',
      'webmd.com',
      addDays(today(), -5)
    ]
  );
  full.meta.updated = addDays(today(), -20);
  half.meta.updated = addDays(today(), -420);
  m.clusters[0].meta.updated = addDays(today(), -500);
  proj0.tracking.notes = [
    { date: addDays(today(), -40), text: 'Published implant cost cluster' },
    { date: addDays(today(), -24), text: 'Google core update' },
    { date: addDays(today(), -12), text: 'Added internal links to pillar' }
  ];
  proj0.tracking.goals = { clicks: '3000', impressions: '150000', published: '18' };
}
