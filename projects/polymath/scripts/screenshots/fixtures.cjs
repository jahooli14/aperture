/**
 * Made-up data so every page renders with no login and no database.
 * Keyed by the API path (`projects`, `memories`) or `utilities?resource=today`.
 * Anything not listed answers `{}`; add a fixture when a page looks empty
 * for the wrong reason.
 */
function yearFixture() {
  const iso = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
  const days = []
  for (let i = 0; i < 365; i++) {
    const r = Math.sin(i * 12.9898) * 43758.5453; const f = r - Math.floor(r)
    const busy = i > 120 && i < 200 ? 0.55 : i > 300 ? 0.4 : 0.12
    if (f < busy) days.push(new Date(Date.now() - (364 - i) * 86400000).toISOString().slice(0, 10))
  }
  return {
    from: iso(364), to: iso(0), days,
    projects: [
      { project_id: 'p-book', title: 'Going Analogue', days: 58, first: iso(200), last: iso(3) },
      { project_id: 'p-mixes', title: 'DJ mixes', days: 21, first: iso(240), last: iso(5) },
      { project_id: 'p-toy', title: "Oscar's wooden duck", days: 6, first: iso(60), last: iso(10) },
    ],
    comebacks: [{ project_id: 'p-book', title: 'Going Analogue', day: iso(70), gap: 52 }],
    busiest_month: { month: '2026-05', days: 17 },
    concurrent_weeks: 9,
    recent_projects: [
      { project_id: 'p-book', title: 'Going Analogue', last: iso(3) },
      { project_id: 'p-mixes', title: 'DJ mixes', last: iso(5) },
    ],
    tracks: [
      {
        project_id: 'p-book', title: 'Going Analogue', days: 58,
        spans: [
          { from: iso(200), to: iso(150), days: 22 },
          { from: iso(70), to: iso(3), days: 36 },
        ],
      },
      {
        project_id: 'p-mixes', title: 'DJ mixes', days: 21,
        spans: [
          { from: iso(240), to: iso(180), days: 10 },
          { from: iso(45), to: iso(5), days: 11 },
        ],
      },
      {
        project_id: 'p-toy', title: "Oscar's wooden duck", days: 6,
        spans: [{ from: iso(60), to: iso(10), days: 6 }],
      },
    ],
    timeline: [
      {
        project_id: 'p-book', title: 'Going Analogue', from: iso(14), to: iso(3), days: 7,
        glimpse: 'Finished chapter 1, 19 pages done out of 123. Chapter 2 next.',
        overlapped_with: [{ project_id: 'p-mixes', title: 'DJ mixes' }],
      },
      {
        project_id: 'p-mixes', title: 'DJ mixes', from: iso(35), to: iso(5), days: 5,
        outputs: [{ id: 'o7', title: 'Mix 4, Nov 26', note: 'Slowed the transitions down between vinyl cuts.', kind: 'image' }],
        overlapped_with: [{ project_id: 'p-book', title: 'Going Analogue' }],
      },
      {
        project_id: 'p-toy', title: "Oscar's wooden duck", from: iso(60), to: iso(10), days: 6,
        outputs: [{ id: 'o3', title: 'First cut', note: 'Blocked out the body from offcut ash.', kind: 'image' }],
      },
    ],
  }
}

const now = new Date().toISOString()
const daysAgo = n => new Date(Date.now() - n * 86400000).toISOString()

const swatch = (a, b) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="200" height="200" fill="url(#g)"/><rect x="60" y="70" width="80" height="90" fill="none" stroke="#fff" stroke-opacity="0.5" stroke-width="4"/></svg>`)

const projects = [
  {
    id: 'p-book', user_id: 'u1', title: 'Going Analogue', type: 'creative', status: 'active', state: 'live',
    description: 'A novel about an insomniac who drops off the internet to finally sleep.',
    created_at: daysAgo(200), updated_at: now, last_active: daysAgo(3),
    metadata: {
      stage: 'active', shape: 'big', tags: ['writing'],
      themes: [{ text: 'Every chapter in the new voice', at: daysAgo(3) }, { text: 'Keep the town small', at: daysAgo(3) }],
      parts: [{ id: 'c1', label: 'Chapter 1', done: true }, { id: 'c2', label: 'Chapter 2', done: false }, { id: 'c3', label: 'Chapter 3', done: false }],
      summary: {
        text: 'He leaves the city for a town with no signal, and the twist is that he is the unnamed man the locals already whisper about.',
        by: 'notes',
        planks: [
          { at: '2026-10-12', shift: 'Shrank the setting to one coastal street with three shops.', from: 'from a walk note' },
          { at: '2026-11-28', shift: 'Made the narrator the unnamed man instead of a newcomer.', from: 'from chapter 1 rewrite' },
        ],
      },
      update_insight: { text: '8 more pages this time, and the book got 12 pages shorter.', at: daysAgo(3), for: 'Finished chapter 1, 19 pages done out of 123. Chapter 2 next.' },
    },
    last_closeout_text: 'Finished chapter 1, 19 pages done out of 123. Chapter 2 next.',
  },
  {
    id: 'p-toy', user_id: 'u1', title: "Oscar's wooden duck", type: 'creative', status: 'active', state: 'mull',
    description: "A wooden duck for Oscar's first birthday.", created_at: daysAgo(60), updated_at: now, last_active: daysAgo(10),
    metadata: { stage: 'build', waiting: 'the wood to arrive', shape: 'quick', tags: ['woodwork'], photos: [swatch('#6a8a4a', '#d9c27a')], next_move: { text: 'Cut the base to 30cm.\nDone when the base is cut.', kind: 'move', at: daysAgo(10) } },
  },
  {
    id: 'p-mike', user_id: 'u1', title: 'Painting for Mike', type: 'creative', status: 'active', state: 'mull',
    description: 'Deep red, orange, blue. Prompt: headspace / escapism / relaxation.', created_at: daysAgo(7), updated_at: daysAgo(7), last_active: daysAgo(7),
    metadata: { stage: 'build', shape: 'quick', tags: ['painting'], next_move: { text: 'Block in the deep red background on the small canvas. Done when the whole canvas is covered.', kind: 'move', at: daysAgo(7) } },
  },
  {
    id: 'p-shirts', user_id: 'u1', title: 'Custom t-shirts', type: 'creative', status: 'active', state: 'mull',
    description: 'Logo t-shirts made for friends.', created_at: daysAgo(300), updated_at: daysAgo(80), last_active: daysAgo(80),
    metadata: { stage: 'build', shape: 'big', tags: ['print'], parts: [{ id: 's1', label: 'Plane trails t-shirt for Ollie', done: true }, { id: 's2', label: 'Boat logo t-shirt for Paddy', done: false }, { id: 's3', label: 'Surfer t-shirt for Callum', done: false }] },
  },
  {
    id: 'p-mixes', user_id: 'u1', title: 'DJ mixes', type: 'creative', status: 'active', state: 'mull',
    description: 'One mix a month.', created_at: daysAgo(400), updated_at: now, last_active: daysAgo(25),
    metadata: { stage: 'active', shape: 'keep', tags: ['music'], themes: [{ text: 'Start from one record I love', at: daysAgo(30) }, { text: 'Keep the transitions slow', at: daysAgo(30) }], cycle: { unit: 'mix', done: 4, history: [] }, next_move: { text: 'Record mix 5 in one take. Done when the file is saved.', kind: 'move', written_at: daysAgo(2) } },
  },
  {
    id: 'p-sleeves', user_id: 'u1', title: 'Record sleeves from receipts', type: 'creative', status: 'dormant', state: 'mull',
    description: 'Fold old receipts into sleeves for a mix.', created_at: daysAgo(150), updated_at: daysAgo(150), last_active: daysAgo(150),
    metadata: { stage: 'idea' },
  },
  {
    id: 'p-zine', user_id: 'u1', title: 'Lewes walk map', type: 'creative', status: 'completed', state: 'harvested',
    description: 'A hand-drawn map.', created_at: daysAgo(500), updated_at: daysAgo(40), last_active: daysAgo(40),
    metadata: { stage: 'done', shape: 'quick', tags: ['art'] },
  },
  {
    id: 'p-house', user_id: 'u1', title: 'Memory house', type: 'creative', status: 'dormant', state: 'mull',
    description: 'A short story told room by room through what one family left behind.',
    created_at: daysAgo(120), updated_at: now, last_active: daysAgo(6),
    metadata: { stage: 'idea', shape: 'big', tags: ['writing'] },
  },
]

// Two small inline pictures, so the photo grid shows without a network.
const houseMaterial = {
  notes: [
    { id: 'h1', text: 'The stairs creak on the third step. Every room should have one sound like that.', at: daysAgo(6), images: [swatch('#3a4a6b', '#c9a46a')], links: [], voice: true },
    { id: 'h2', text: '', at: daysAgo(9), images: [swatch('#22343c', '#7fb8b0')], links: [], voice: false },
    { id: 'h3', text: 'Like how this one is told through objects.', at: daysAgo(14), images: [], voice: false,
      links: [{ url: 'https://www.example.com/stories/the-house-that-remembers', domain: 'example.com', title: 'The house that remembers' }] },
    { id: 'h4', text: 'Start in the kitchen. The fridge door has the whole family on it.', at: daysAgo(30), images: [], links: [], voice: false },
  ],
  made: [],
  made_available: true,
}

const madeAt = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10)
const zineMaterial = {
  notes: [
    { id: 'z1', text: 'Printed forty copies and left ten at the bookshop.', at: daysAgo(40), images: [], links: [], voice: true },
  ],
  made: [
    { id: 'mo1', project_id: 'p-zine', kind: 'image', title: 'The finished map', note: 'Hand-drawn, folded into eight.', link: null, link_meta: null, made_on: madeAt(41), created_at: daysAgo(41), number: 1, url: swatch('#7a9a6b', '#e3c97a') },
    { id: 'mo2', project_id: 'p-zine', kind: 'image', title: 'The cover', note: null, link: null, link_meta: null, made_on: madeAt(50), created_at: daysAgo(50), number: 2, url: swatch('#3a4a6b', '#c9a46a') },
  ],
  made_available: true,
}

const memories = [
  { id: 'm1', user_id: 'u1', title: 'Dazzle ships and zebras', body: 'Zebra stripes are like dazzle camouflage on ships. They might confuse where it is heading.', tags: [], memory_type: 'insight', created_at: daysAgo(2), audiopen_created_at: daysAgo(2), processed: true, audio_path: 'u1/notes/a.webm' },
  { id: 'm3', user_id: 'u1', title: 'The kitchen as a kettle', body: 'The kitchen is a kettle. Every room should do one thing loudly.', orig_transcript: 'the kitchen is a kettle', tags: [], memory_type: 'insight', created_at: daysAgo(0), audiopen_created_at: daysAgo(0), processed: true, audio_path: 'u1/notes/b.webm', triage: { project_id: 'p-house' } },
  { id: 'm2', user_id: 'u1', title: 'The unnamed man', body: 'What if the narrator never gets a name until the last page.', tags: [], memory_type: 'quick-note', created_at: daysAgo(5), audiopen_created_at: daysAgo(5), processed: true },
]

memories.push(
  { id: 'm4', user_id: 'u1', title: 'Allotment doors', body: 'Walked past the allotments and every shed had a different door.', orig_transcript: 'walked past the allotments', tags: [], memory_type: 'insight', created_at: daysAgo(40), audiopen_created_at: daysAgo(40), processed: true },
  { id: 'm9', user_id: 'u1', title: 'The door in the dream', body: 'There was a door at the end of the garden that I had never seen.', orig_transcript: 'a door at the end', tags: [], memory_type: 'insight', created_at: daysAgo(366), audiopen_created_at: daysAgo(366), processed: true, audio_path: 'u1/notes/c.webm' },
)

const yearAgo = {
  label: 'a year ago this week',
  note: { id: 'm9', title: 'The door in the dream', body: 'There was a door at the end of the garden that I had never seen. It opened onto the house I grew up in, but smaller.', created_at: daysAgo(366), has_audio: true },
}

const spark = {
  id: 's1', type: 'mull', project_id: null, projects: null,
  text: 'Dazzle paint never hid a ship. It made it hard to tell which way the ship was heading.',
  form: 'thought_experiment', score: 84, sources: [{ kind: 'memory', title: 'Dazzle ships and zebras' }, { kind: 'list_item', title: 'The Rings of Saturn' }],
}

// A thread pulled four times, for the trail on the take card (ov-thread).
const threadSpark = {
  id: 's5', type: 'mull', project_id: 'p-mixes', projects: { title: 'DJ mixes' },
  text: "Peter Saville put a dazzle pattern on the sleeve of OMD's 1983 album Dazzle Ships.",
  sources: [{ kind: 'memory', title: 'Zebra stripe evolutionary camouflage' }],
  earlier: [
    'Norman Wilkinson designed naval dazzle camouflage in 1917 not to hide ships, but to throw off enemy calculations of their speed and heading.',
    'In 2019, Tomoki Kojima painted white zebra stripes on black cattle in Japan, halving biting fly attacks.',
    'Horseflies struggle to land on striped hides; the stripes break up the polarised light they steer by. Your mix could do that to a beat: stripes that make it hard to land.',
  ],
}

const lists = [
  { id: 'l1', user_id: 'u1', title: 'Films', type: 'film', created_at: daysAgo(100), updated_at: now, item_count: 2 },
  { id: 'l2', user_id: 'u1', title: 'Books', type: 'book', created_at: daysAgo(90), updated_at: now, item_count: 1 },
]

const art = (i, title, url, mins, extra = {}) => ({
  id: 'a' + i, url, title, excerpt: 'A short teaser for the piece.', source: null,
  favicon_url: null, thumbnail_url: null, published_date: null, read_time_minutes: mins, status: 'unread',
  tags: [], resonance: null, processed: true, created_at: daysAgo(i), pinned_at: null, ...extra,
})
const savedArticles = [
  art(2, 'The sound of rural silence', 'https://longreads.com/rural-silence', 6),
  art(3, 'Why zebras have stripes', 'https://example.com/zebras', null),
]
const goodArticles = [art(20, 'How a dazzle ship disappears', 'https://99percentinvisible.org/dazzle', 8, { resonance: 'good', status: 'archived' })]
const readFind = {
  find: {
    id: 'f1', title: 'The ship that hid by being seen', host: 'theatlantic.com', url: 'https://www.theatlantic.com/dazzle',
    why: 'Artists painted warships in clashing stripes in 1917, so U-boats could not tell which way they were going.',
    lead: 'Because you said: “Zebra stripes are like dazzle camouflage on ships”',
  },
}
const activeItems = [{ id: 'i1', list_id: 'l2', content: 'Flowers for Algernon', list: { title: 'Books', type: 'book' } }]

const made = [
  { id: 'o1', project_id: 'p-book', kind: 'image', title: 'Chapter 1 draft', note: null, link: null, link_meta: null, made_on: '2026-11-20', created_at: now, number: 1, url: swatch('#3a4a6b', '#c9a46a') },
  { id: 'o2', project_id: 'p-book', kind: 'image', title: 'Chapter 2 draft', note: 'Same route as chapter 1, new street at the end.', link: null, link_meta: null, made_on: '2026-11-25', created_at: now, number: 2, url: swatch('#22343c', '#7fb8b0') },
  { id: 'o3', project_id: 'p-toy', kind: 'image', title: 'First cut', note: null, link: null, link_meta: null, made_on: '2026-11-10', created_at: now, number: 1, url: swatch('#5b3a3a', '#d9b38c') },
  // A shelf of names and dates with a long gap: how it grew, years, "Add a few words".
  { id: 'o7', project_id: 'p-mixes', kind: 'image', title: 'Mix 4, Nov 26', note: null, link: null, link_meta: null, made_on: '2026-11-02', created_at: now, number: 4, url: swatch('#4b3a6b', '#c9b3e3') },
  { id: 'o6', project_id: 'p-mixes', kind: 'image', title: 'Mix 3, Feb 25', note: null, link: null, link_meta: null, made_on: '2025-02-01', created_at: now, number: 3, url: swatch('#2b3a5b', '#a9c3e3') },
  { id: 'o5', project_id: 'p-mixes', kind: 'image', title: 'Mix 2, July 24', note: null, link: null, link_meta: null, made_on: '2024-07-20', created_at: now, number: 2, url: swatch('#3b2a4b', '#d3b3c3') },
  { id: 'o4', project_id: 'p-mixes', kind: 'image', title: 'Mix 1, June 24', note: null, link: null, link_meta: null, made_on: '2024-06-14', created_at: now, number: 1, url: swatch('#1b2a3b', '#b3c3d3') },
]

// Two seconds of silence, so the newest episode has a real player in shots.
const silentWav = (() => {
  const rate = 8000, n = rate * 2, b = Buffer.alloc(44 + n)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12)
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40)
  b.fill(128, 44)
  return 'data:audio/wav;base64,' + b.toString('base64')
})()
const episode = (id, extra) => ({
  id, mode: 'venn', length: 'quick', status: 'ready', stage: null, prompt: null, seconds: 160, url: null, audio_expired: true, error: null,
  created_at: new Date(Date.now() - 3600_000).toISOString(), updated_at: new Date(Date.now() - 3600_000).toISOString(), ...extra,
})
const episodes = [
  episode('e1', {
    url: silentWav, audio_expired: false,
    title: 'Why every smooth mix needs an abrupt cut', project_id: 'p-mixes', threads: ['DJ mixes', 'The novel'],
    summary: 'Why the DJ mixes might sound better with the seams showing.',
    outside_lens: 'In Breathless (1960), Godard cut frames out of continuous takes, leaving jumps.',
    carry: 'Practise the first transition of mix 8 by cutting the next track in on beat one, no blend.',
  }),
  episode('e2', {
    title: 'Why petrol stations dislike white canvases', project_id: null, threads: ['Petrol stations'],
    summary: 'Documenting petrol stations while trying to stop painting on white.', outside_lens: 'Imprimatura: a warm ground laid on the canvas first.',
    carry: 'Wash one canvas in grey before you think about what to paint.', created_at: new Date(Date.now() - 86400_000 * 2).toISOString(),
  }),
]

const listItem = (id, list_id, content, metadata) => ({
  id, list_id, user_id: 'u1', content, status: 'pending', enrichment_status: 'completed', user_rating: null,
  sort_order: 0, created_at: daysAgo(3), metadata: { enrich_v: 2, ...metadata },
})
const filmItems = [
  listItem('f1', 'l1', 'La haine', {
    image: swatch('#2b2b2b', '#bdbdbd'), thumbnail: swatch('#2b2b2b', '#bdbdbd'),
    subtitle: '1995 film by Mathieu Kassovitz', director: 'Mathieu Kassovitz', specs: { Year: '1995', Runtime: '96 min' },
    description: 'La Haine is a 1995 French social thriller film written, co-edited, and directed by Mathieu Kassovitz.',
    about: 'La Haine is a 1995 French social thriller film written, co-edited, and directed by Mathieu Kassovitz. Starring Vincent Cassel, Hubert Koundé and Saïd Taghmaoui, the film chronicles a day and night in the lives of three friends from a poor immigrant neighbourhood in the suburbs of Paris.',
    tags: ['Drama', 'Crime'], source: 'wikipedia',
    links: [{ label: 'Letterboxd', href: 'https://letterboxd.com/film/la-haine/' }, { label: 'IMDb', href: 'https://www.imdb.com/title/tt0113247/' }, { label: 'Wikipedia', href: 'https://en.wikipedia.org/wiki/La_Haine' }],
  }),
  listItem('f2', 'l1', 'The Pitt', {
    image: swatch('#1f3a4a', '#8fc1d6'), subtitle: 'American medical television drama series', creator: 'R. Scott Gemmill', specs: { Year: '2025–' },
    about: 'In the first season, attending physician Dr. Michael "Robby" Robinavitch starts a shift at the Pittsburgh Trauma Medical Center\'s emergency room, nicknamed "the Pitt". Four trainee doctors join the team.',
    tags: ['Medical drama'], links: [{ label: 'IMDb', href: 'https://www.imdb.com/title/tt31938062/' }, { label: 'Wikipedia', href: 'https://en.wikipedia.org/wiki/The_Pitt' }],
  }),
]
const bookItems = [
  listItem('b1', 'l2', 'The last house on needless street', {
    image: swatch('#16302b', '#c7d98b'), subtitle: 'by Catriona Ward', author: 'Catriona Ward', specs: { Year: '2021', pages: 352 },
    about: 'In a boarded-up house on a dead-end street at the edge of the wild Washington woods lives a family of three.\n\nA teenage girl who isn’t allowed outside, not after last time.\nA man who drinks alone in front of his TV, trying to ignore the gaps in his memory.\nAnd a house cat who loves napping and reading the Bible.',
    tags: ['Horror', 'Thriller', 'Gothic'], links: [{ label: 'Goodreads', href: 'https://www.goodreads.com/book/isbn/9781788166171' }],
  }),
]

const routes = {
  'lists?scope=items&listId=l1': filmItems,
  'lists?scope=items&listId=l2': bookItems,
  'utilities?resource=venn-podcast': { available: true, episodes },
  // The book's last Update, with what was said a minute before it in the same sitting.
  'utilities?resource=project-updates&project_id=p-book': { updates: [
    { kind: 'note', text: 'Finished chapter 1, 19 pages done out of 123. Chapter 2 next.', at: daysAgo(3) },
    { kind: 'note', text: 'Rewrote the opening so the town is smaller. 11 pages done out of 135.', at: new Date(Date.parse(daysAgo(3)) - 90_000).toISOString() },
  ] },
  'utilities?resource=outputs': { items: made },
  'utilities?resource=take-act': { act: 'Write the first paragraph of chapter 2 without saying where the postman is going.', minutes: 15 },
  'utilities?resource=stuck': { fix: 'Long scenes usually drag because they make the same point twice. Cut to the moment something changes, and start the scene there.', step: 'Mark the line where the landlord first says no, and cut everything before it.', source: { title: 'Scene structure', url: 'https://example.com' } },
  'utilities?resource=first-make': { makes: [
    { title: 'A wall of bus tickets', first: 'Lay ten tickets on the table in the order you got them.', quote: 'kept every bus ticket' },
    { title: 'Six drawings of tickets', first: 'Draw one ticket from memory, badly, in pen.', quote: 'every bus ticket she ever had' },
  ] },
  'utilities?resource=ledger&project_id=p-zine': { ledgers: { 'p-zine': { can: [{ text: 'Folds one map into eight readable panels', pieces: [1] }, { text: 'Draws a cover that names the town without words', pieces: [2] }], still: '', size_up: 'The map and its cover: a second zine for the next town along.', size_up_title: 'The next town' } } },
  'utilities?resource=ledger': { ledgers: { 'p-book': { can: [{ text: 'Holds one route steady across two drafts', pieces: [1, 2] }], still: 'the town still feels too big', size_up: 'Chapters 1 and 2 share the postman’s route: a short story of just that walk.', size_up_title: 'The route, as a story' } } },
  'push?resource=weekend': { available: true, enabled: true, day: 2 },
  'utilities?resource=spark-further&finds=1': { landed: ['m1'] },
  'utilities?resource=spark-further&memory_id=m1': { steps: [
    { id: 'nt1', text: 'Dazzle paint never hid a ship. It made the enemy misjudge its speed and heading, so torpedoes missed.', sources: [{ kind: 'note', title: 'Dazzle ships and zebras' }, { kind: 'link', title: 'Dazzle camouflage', url: 'https://en.wikipedia.org/wiki/Dazzle_camouflage' }] },
    { id: 'nt2', text: 'Horseflies land far less on striped coats: in a 2019 study, flies flew at zebra-striped horse blankets and failed to touch down.', sources: [{ kind: 'link', title: 'Zebra stripes and horseflies', url: 'https://example.org' }] },
  ] },
  'lists?scope=items&resource=active-items&limit=3': activeItems,
  reading: { articles: [...savedArticles, ...goodArticles] },
  'reading?resonance=good&limit=200': { articles: goodArticles },
  'reading?resource=read-find': readFind,
  lists,
  projects,
  memories: { memories },
  'utilities?resource=today': { spark },
  'utilities?resource=spark-further': { spark: threadSpark },
  'utilities?resource=mirror&span=year&tz=0': { year: yearFixture() },
  'memories?q=petrol&semantic=true&no_answer=true': {
    query: 'petrol', semantic: true, answer: null, total: 2,
    results: [
      { type: 'project', id: 'p-book', title: 'Petrol stations book', description: 'A coffee table book of scenic petrol stations.', score: 71, created_at: daysAgo(40) },
      { type: 'memory', id: 'm1', title: 'Graham in Bosnia', body: 'The petrol station under the bell tower.', score: 64, created_at: daysAgo(2) },
    ],
    breakdown: { memories: 1, projects: 1, articles: 0, suggestions: 0 },
  },
  'projects?resource=material&id=p-house': houseMaterial,
  'projects?resource=material&id=p-zine': zineMaterial,
  // A project page asks for its one project by id.
  ...Object.fromEntries(projects.map(p => [`projects?id=${p.id}`, { project: p }])),
  'memories?action=year-ago': yearAgo,
  'utilities?resource=walk-episode&spark_id=s1': { available: true, status: 'none' },
  'utilities?resource=walk-episode_ready': { available: true, status: 'ready', url: '/walk.wav', seconds: 190, carry: 'Ask where it is going, not where it is.' },
  'utilities?resource=spotlight': { spotlight: { id: 'p-memory', title: 'A memory house for the unnamed man', description: 'Walk through a house where every room is one thing he forgot.', image: null } },
  'utilities?resource=season': {
    season: { main: { id: 'p-book', title: 'Going Analogue' }, also: [{ id: 'p-toy', title: "Oscar's wooden duck", size: 'weekend' }], until: '2026-12-25', label: 'Christmas', active: true },
    projects: projects.map(p => ({ id: p.id, title: p.title })),
  },
}

// Supabase REST tables the app reads directly (by table name).
const tables = { memories }

module.exports = { routes, projects, memories, tables }
