/**
 * ReadRealm — Idempotent Database Schema & Seed Script
 * ----------------------------------------------------
 * Run via: npm run seed
 * Safe to run multiple times without creating duplicate rows.
 */

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { pool } = require('./db');

const CATEGORY_SEED = [
  {
    name: 'Books & Study Materials',
    slug: 'books-study-materials',
    subcategories: [
      { name: 'Computer Science', slug: 'computer-science' },
      { name: 'Engineering', slug: 'engineering' },
      { name: 'Mathematics', slug: 'mathematics' }
    ]
  },
  {
    name: 'Light Novels',
    slug: 'light-novels',
    subcategories: [
      { name: 'Fantasy', slug: 'fantasy' },
      { name: 'Action', slug: 'action' },
      { name: 'Romance', slug: 'romance' },
      { name: 'Sci-Fi', slug: 'sci-fi' }
    ]
  },
  {
    name: 'Novels',
    slug: 'novels',
    subcategories: [
      { name: 'Drama', slug: 'drama' },
      { name: 'Mystery', slug: 'mystery' },
      { name: 'Sci-Fi', slug: 'sci-fi' },
      { name: 'Romance', slug: 'romance' }
    ]
  },
  {
    name: 'Comics & Manga',
    slug: 'comics-manga',
    subcategories: [
      { name: 'Action', slug: 'action' },
      { name: 'Fantasy', slug: 'fantasy' },
      { name: 'Drama', slug: 'drama' },
      { name: 'Sci-Fi', slug: 'sci-fi' }
    ]
  }
];

function generateChapterContent(series, chapterNum, chapterTitle, hook) {
  let paragraphs;
  if (series.category === 'Books & Study Materials') {
    paragraphs = [
      `${hook} In this chapter ("${chapterTitle}"), we examine the foundational abstractions that turn fragile prototypes into dependable real-world systems. Before diving into formal notation, notice how every design trade-off reflects a constraint in latency, memory bandwidth, or human maintainability.`,
      `Consider a practical baseline model: when inputs scale by two orders of magnitude, intuitive heuristics begin to break down. By decomposing the problem into isolated invariants—clearly separating state transitions from observation—we gain both mathematical clarity and predictable runtime behavior.`,
      `Key Principle ${chapterNum}.1 — Structure Before Optimization: Always verify boundary conditions and worst-case guarantees on paper before tuning constants. Throughout "${series.title}", ${series.author} emphasizes visual mental models so you can reason about edge cases under interview, exam, or production pressure.`,
      `Worked Insight: Suppose a subsystem processes concurrent requests under partial failure. Rather than masking latency with unbounded retries, apply bounded backoff paired with idempotent state tokens. This keeps tail latency steady while preserving consistency across replicas.`,
      `Review Exercise & Summary: Revisit the core invariant introduced at the start of Chapter ${chapterNum}, sketch the dependency graph from memory, and test one counterexample where an unguarded assumption would fail. In the next chapter, we extend this framework to multi-stage pipelines.`
    ];
  } else if (series.category === 'Comics & Manga') {
    paragraphs = [
      `[PANEL 1 — WIDE ESTABLISHING SHOT] ${hook} Fine ink lines cut across the page margins as rain streaks diagonally past neon signage and rooftop antennae.`,
      `[PANEL 2 — CLOSE-UP] A gloved hand tightens around a weathered brass latch. SFX: KRAK-CLICK. Beneath the quiet hum of the skyline, an unspoken truce finally fractures.`,
      `[PANEL 3 — DYNAMIC TWO-PAGE SPREAD] "${chapterTitle}" — Motion lines burst outward from the center gutter as silhouettes leap between terraced balconies. The air vibrates with kinetic momentum, leaving chalk-white dust trailing in midair.`,
      `[PANEL 4 — DIALOGUE EXCHANGE] "You kept the fourth ledger hidden for three winters," she says without turning back. "And you still walked into the district knowing it wasn't safe." A dry smile answers from the shadows.`,
      `[PANEL 5 — CLIFFHANGER FRAME] At the edge of the lower border, a single stamped seal glows faintly against dark ink—marking the start of the next confrontation in Chapter ${chapterNum + 1}.`
    ];
  } else if (series.category === 'Light Novels') {
    paragraphs = [
      `${hook} The lantern light trembled across the stone corridor, casting elongated shadows that seemed to remember footsteps from a century ago. Even for someone accustomed to strange contracts, "${chapterTitle}" marked a turning point nobody had anticipated.`,
      `"If the registry is wrong, we lose half a day before sunrise," Ren murmured, flipping past the stamped parchment index. Dust drifted lazily through a high narrow window, catching silver threads of dawn.`,
      `Every guild in the upper district treated anomalies as clerical errors—until those errors began rewriting the map itself. Watching the compass needle spin a quiet quarter-turn to the east, the realization settled in: the city's old barrier wasn't weakening; it was waking up.`,
      `A soft chime echoed from the pocket astrolabe. Three coordinates flickered briefly in pale azure light before fading back into brushed brass. Whoever had left the trail wanted to be followed—but only by someone stubborn enough to read between the margins.`,
      `Taking a steady breath, they stepped past the chalk threshold into the outer courtyard. Behind them, the heavy doors clicked shut with unmistakable finality, and the real journey of Chapter ${chapterNum} began.`
    ];
  } else {
    paragraphs = [
      `${hook} By late afternoon the harbor mist had thinned into a pale ribbon along the piers, leaving the brickwork cool to the touch. In "${chapterTitle}", small ordinary gestures carry the weight of years left unspoken.`,
      `On the desk beside the window lay two envelopes: one postmarked nearly a decade earlier, its ink softened by sea air, and another sealed that very morning with hurried graphite notes along the corner.`,
      `Memory, she had come to learn, rarely arrives in neat chronological chapters. It returns in fragments—the clink of porcelain cups at six in the morning, the steady tick of a stairwell pendulum, a sentence half-finished before a train pulled clear of the platform.`,
      `"You never actually left the neighborhood," Arthur observed quietly, setting his coat over the back of the chair. "You just stopped answering the bell." The room held its breath for a beat before the kettle began its low, familiar whistle.`,
      `When night settled over the avenue, the lamp remained lit in the upper study. Whatever truth waited inside the second envelope would reshape the morning—and everything that followed.`
    ];
  }

  return paragraphs.join('\n\n');
}

const SERIES_SEED = [
  {
    title: 'Distributed Systems Illustrated',
    author: 'Dr. Hannah Lindqvist',
    category: 'Books & Study Materials',
    subcategory: 'Computer Science',
    cover_gradient: 'linear-gradient(135deg, #0F172A 0%, #1E3A5F 100%)',
    rank_position: 1,
    rank_change: 24,
    is_trending: true,
    is_popular: true,
    synopsis: 'A visual, first-principles guide to consensus protocols, replication, Raft, event logs, and resilient cloud architecture. Crafted for CS students and backend engineers who want crystal-clear diagrams instead of dense walls of text.',
    chapters: [
      { title: 'Time, Clocks & Partial Order', hook: 'Why physical wall clocks lie across distributed nodes.' },
      { title: 'Replication & Quorum Math', hook: 'Balancing read-your-writes guarantees against network partitions.' },
      { title: 'Leader Election with Raft', hook: 'Walking visually through terms, heartbeats, and split votes.' },
      { title: 'Log Compaction & Snapshots', hook: 'Keeping write-ahead logs fast when clusters run for months.' },
      { title: 'Sharding & Consistent Hashing', hook: 'Minimizing key movement during live cluster rebalancing.' },
      { title: 'Observability & Tail Latency', hook: 'Why p99 latency dominates multi-hop microservice graphs.' }
    ]
  },
  {
    title: 'Valkyrie Zero: Panel Break',
    author: 'Kenji Sato & Studio Kuro',
    category: 'Comics & Manga',
    subcategory: 'Action',
    cover_gradient: 'linear-gradient(135deg, #18181B 0%, #3F1D38 100%)',
    rank_position: 2,
    rank_change: 19,
    is_trending: true,
    is_popular: true,
    synopsis: 'In a vertical megacity powered by acoustic resonance, an exiled courier discovers a prototype kinetic blade that shatters sound barriers—and catches the eye of every syndicate above the cloud line.',
    chapters: [
      { title: 'Echo Above Sector Four', hook: 'Rooftop sirens wail across the rainy monorail bridge.' },
      { title: 'The Resonance Blade', hook: 'A sealed courier case hums at an impossible frequency.' },
      { title: 'Three Seconds to Impact', hook: 'Outrunning interceptors across suspended glass walkways.' },
      { title: 'Syndicate of Quiet Glass', hook: 'An uneasy alliance forms beneath the subway floodgates.' },
      { title: 'Fracture Frequency', hook: 'When two blades collide, the entire district loses power.' },
      { title: 'Zero Meridian', hook: 'The truth behind Project Valkyrie surfaces on the upper spire.' }
    ]
  },
  {
    title: 'Chronicles of the Glass Citadel',
    author: 'Aoi Takahashi',
    category: 'Light Novels',
    subcategory: 'Fantasy',
    cover_gradient: 'linear-gradient(135deg, #1E1B4B 0%, #4338CA 100%)',
    rank_position: 3,
    rank_change: 15,
    is_trending: true,
    is_popular: true,
    synopsis: 'An apprentice archivist inherits a crystal key capable of opening rooms erased from royal history. Every forgotten door solves a mystery—and wakes a guardian who never agreed to be sealed.',
    chapters: [
      { title: 'The Thirteenth Reading Room', hook: 'Between shelves twelve and fourteen stood a door made of frosted quartz.' },
      { title: 'Ink That Remembers Fire', hook: 'Marginalia written three centuries ago begins answering back.' },
      { title: 'Oath of the Lantern Bearer', hook: 'A pact sealed at midnight grants passage to the upper atrium.' },
      { title: 'The Silver Cartographer', hook: 'Maps of the citadel shift whenever the moon enters eclipse.' },
      { title: 'Court of Unspoken Names', hook: 'The archivist faces a tribunal of crystal automatons.' },
      { title: 'Crown of Prisms', hook: 'Unlocking the central vault changes the sky over the capital.' }
    ]
  },
  {
    title: 'Letters from the North Observatory',
    author: 'Claire Mercer',
    category: 'Novels',
    subcategory: 'Drama',
    cover_gradient: 'linear-gradient(135deg, #1C1917 0%, #44403C 100%)',
    rank_position: 4,
    rank_change: 32,
    is_trending: true,
    is_popular: true,
    synopsis: 'Across forty winters, two astronomers stationed on opposite hemispheres exchange hand-bound notebooks charting rare comets, quiet grief, and the improbable geometry of a lifelong friendship.',
    chapters: [
      { title: 'First Transit of Winter', hook: 'The brass dome creaked open to a sky sharp as cut flint.' },
      { title: 'Postmark: Valparaiso', hook: 'A blue airmail envelope arrives six weeks after the storm.' },
      { title: 'Parallax & Distance', hook: 'Measuring how far apart two people can stand and still share a horizon.' },
      { title: 'The Quiet Equinox', hook: 'An unexpected visit interrupts the autumn star catalog.' },
      { title: 'Notebooks in Cedar', hook: 'Sorting thirty years of correspondence before the observatory closes.' },
      { title: 'Return of the Long-Period Comet', hook: 'A final entry written beneath the same northern constellations.' }
    ]
  },
  {
    title: 'Neon Ink Ronin',
    author: 'Daiki Mori',
    category: 'Comics & Manga',
    subcategory: 'Sci-Fi',
    cover_gradient: 'linear-gradient(135deg, #042F2E 0%, #0F766E 100%)',
    rank_position: 5,
    rank_change: 11,
    is_trending: true,
    is_popular: true,
    synopsis: 'A wandering calligrapher in Neo-Kyoto paints circuit-reactive sumi ink that can hack autonomous drones—until a corporate bounty puts his quiet tea-shop neighborhood in the crosshairs.',
    chapters: [
      { title: 'Brushstroke Override', hook: 'Carbon ink meets live optical fiber on a rain-slick alley wall.' },
      { title: 'Tea House at Midnight', hook: 'An uninvited drone inspector asks too many polite questions.' },
      { title: 'The Vermilion Seal', hook: 'A master seal from the old district triggers an alert cascade.' },
      { title: 'Ghost in the Paper Lantern', hook: 'An autonomous AI seeks shelter inside a hand-drawn scroll.' },
      { title: 'Bridge of Nine Signals', hook: 'A high-speed duel across suspended tram cables.' },
      { title: 'Last Stroke of Dawn', hook: 'Rewriting the city grid with a single unbroken kanji.' }
    ]
  },
  {
    title: 'Algorithms in Motion',
    author: 'Prof. Arjun Nair',
    category: 'Books & Study Materials',
    subcategory: 'Computer Science',
    cover_gradient: 'linear-gradient(135deg, #111827 0%, #374151 100%)',
    rank_position: 6,
    rank_change: 9,
    is_trending: true,
    is_popular: true,
    synopsis: 'Master graph traversal, dynamic programming, greedy proofs, and amortized complexity through step-by-step visual traces and concise proof templates tailored for university courses and technical interviews.',
    chapters: [
      { title: 'Asymptotics Without Guesswork', hook: 'Reading recurrence trees like a visual map.' },
      { title: 'Divide, Conquer & Master Bounds', hook: 'Why splitting work cleanly unlocks logarithmic speedups.' },
      { title: 'Shortest Paths & Relaxation', hook: 'Understanding Dijkstra, Bellman-Ford, and A* heuristics intuitively.' },
      { title: 'Dynamic Programming States', hook: 'Turning exponential recursion into clean tabular DAGs.' },
      { title: 'Network Flows & Min-Cuts', hook: 'Modeling matching and routing problems as residual graphs.' },
      { title: 'NP-Completeness & Approximations', hook: 'Recognizing intractable problems and crafting provably good heuristics.' }
    ]
  },
  {
    title: 'Structural Mechanics Fieldbook',
    author: 'Elena Morales, PE',
    category: 'Books & Study Materials',
    subcategory: 'Engineering',
    cover_gradient: 'linear-gradient(135deg, #1E293B 0%, #334155 100%)',
    rank_position: 7,
    rank_change: 17,
    is_trending: true,
    is_popular: false,
    synopsis: 'An applied handbook covering load paths, shear-moment diagrams, truss equilibrium, buckling stability, and seismic damping—built with clean worked examples for civil and mechanical engineers.',
    chapters: [
      { title: 'Free-Body Equilibrium Basics', hook: 'Tracing every external reaction before touching an equation.' },
      { title: 'Shear & Bending Diagrams', hook: 'Visualizing internal stress concentrations along beams.' },
      { title: 'Truss Method of Sections', hook: 'Isolating critical load members in bridge frameworks.' },
      { title: 'Torsion & Combined Loading', hook: "Using Mohr's Circle to locate principal stress planes." },
      { title: 'Column Buckling & Euler Limits', hook: 'Why slender members fail by geometry long before yield strength.' },
      { title: 'Seismic Base Isolation', hook: 'Decoupling high-rise frames from destructive ground frequencies.' }
    ]
  },
  {
    title: 'Linear Algebra Visualized',
    author: 'Dr. Sofia Chen',
    category: 'Books & Study Materials',
    subcategory: 'Mathematics',
    cover_gradient: 'linear-gradient(135deg, #172554 0%, #1D4ED8 100%)',
    rank_position: 8,
    rank_change: 13,
    is_trending: false,
    is_popular: true,
    synopsis: 'See vector spaces, determinants, eigenvalues, orthogonality, and singular value decomposition geometrically—bridging classroom proofs with machine learning and computer graphics.',
    chapters: [
      { title: 'Vectors as Geometric Actions', hook: 'Thinking of matrices as transformations of space itself.' },
      { title: 'Span, Basis & Independence', hook: 'Why minimal coordinate axes simplify high-dimensional data.' },
      { title: 'Determinants & Area Scaling', hook: 'Measuring how transformations stretch or collapse volume.' },
      { title: 'Eigenvectors in the Wild', hook: 'Finding axes that stay invariant under repeated linear maps.' },
      { title: 'Orthogonal Projections & Least Squares', hook: 'Solving overdetermined systems cleanly via geometry.' },
      { title: 'Singular Value Decomposition', hook: 'Compressing images and extracting latent structure with SVD.' }
    ]
  },
  {
    title: 'Starlight Courier of Sector 9',
    author: 'Haruto Vance',
    category: 'Light Novels',
    subcategory: 'Sci-Fi',
    cover_gradient: 'linear-gradient(135deg, #0C0A1D 0%, #312E81 100%)',
    rank_position: 9,
    rank_change: 22,
    is_trending: true,
    is_popular: true,
    synopsis: 'Piloting a patched-up solar skiff between orbital relay stations, young courier Mina accepts an unlisted diplomatic parcel that every fleet in the outer ring claims never existed.',
    chapters: [
      { title: 'Docking Bay Seventeen', hook: 'Magnetic boots clanged softly along the frost-rimmed airlock.' },
      { title: 'Drift Through the Relay Belt', hook: 'Solar sails catch an anomalous transmission from Beacon Nine.' },
      { title: 'The Unlisted Manifest', hook: 'Inside the titanium case rests a star chart predating the colony.' },
      { title: 'Interceptor at Perigee', hook: 'Using orbital slingshot math to slip past patrol radar.' },
      { title: 'Station of Quiet Mirrors', hook: 'An abandoned observatory still keeps its beacon warmly lit.' },
      { title: 'Beyond the Outer Buoy', hook: 'Choosing between a safe paycheck and rewriting human navigation.' }
    ]
  },
  {
    title: "The Alchemist's Quiet Ledger",
    author: 'Yuki Shirai',
    category: 'Light Novels',
    subcategory: 'Romance',
    cover_gradient: 'linear-gradient(135deg, #4C1D24 0%, #881337 100%)',
    rank_position: 10,
    rank_change: 8,
    is_trending: false,
    is_popular: true,
    synopsis: 'A meticulous apothecary who balances potions by accounting spreadsheets reluctantly teams up with a reckless royal knight to save a seaside town from an inexplicable frost.',
    chapters: [
      { title: 'Inventory of Winter Herbs', hook: 'Three vials of saffron distillate were missing from the ledger.' },
      { title: "The Knight Who Couldn't Budget", hook: 'An armor repair bill arrives stamped with the royal crest.' },
      { title: 'Harbor Frost at Noon', hook: 'Crystalline lace spreads across the boardwalk overnight.' },
      { title: 'Lantern Festival Bargain', hook: 'Sharing warm spiced cider while decoding an ancient recipe.' },
      { title: 'The Copper Alembic', hook: 'Distilling sunlight essence before the harbor freezes solid.' },
      { title: 'Spring on the Balance Sheet', hook: 'Some partnerships turn out far richer than gold.' }
    ]
  },
  {
    title: 'Blade of the Astral Library',
    author: 'Renji Kurosawa',
    category: 'Light Novels',
    subcategory: 'Action',
    cover_gradient: 'linear-gradient(135deg, #0F172A 0%, #4C1D95 100%)',
    rank_position: 11,
    rank_change: 14,
    is_trending: true,
    is_popular: false,
    synopsis: 'Every forbidden grimoire in the sky-vault chooses a single protector. When rogue collectors raid the outer stacks, an untested trainee draws a bookmark that unfolds into a blade of starlight.',
    chapters: [
      { title: 'Raid on the East Stacks', hook: 'Glass skylights shattered over three centuries of bound lore.' },
      { title: 'The Bookmark of Starlight', hook: 'A thin silver ribbon ignites with weightless momentum.' },
      { title: 'Duel in the Reading Gallery', hook: 'Leaping across floating catwalks without damaging a single spine.' },
      { title: 'Index of Broken Oaths', hook: "Uncovering who leaked the vault's rotation cipher." },
      { title: 'The Seventh Folio', hook: 'A dormant grimoire negotiates its own release terms.' },
      { title: 'Warden of the Horizon', hook: 'Swearing the oath that binds steel to scholarship.' }
    ]
  },
  {
    title: "The Clockmaker's Alibi",
    author: 'Julian Vance',
    category: 'Novels',
    subcategory: 'Mystery',
    cover_gradient: 'linear-gradient(135deg, #14211D 0%, #1E3A2F 100%)',
    rank_position: 12,
    rank_change: 16,
    is_trending: false,
    is_popular: true,
    synopsis: 'When every public clock in Old Geneva stops at 11:42 PM during a museum heist, a retired horologist notices a microscopic gear scratch that points straight to the lead investigator.',
    chapters: [
      { title: 'Eleven Forty-Two', hook: 'Silence fell over the square a full eighteen minutes before midnight.' },
      { title: 'The Escapement Mark', hook: "Under a jeweler's loupe, the brass wheel told a different story." },
      { title: 'Alibi in Rainwater', hook: 'Two train tickets stamped four minutes apart cannot both be true.' },
      { title: 'The Locked Gallery', hook: 'Reconstructing the theft without a single broken pane.' },
      { title: 'Pendulum Shift', hook: 'Confronting the inspector inside the bell tower.' },
      { title: 'Chime at Dawn', hook: 'Restoring the tower timepiece—and the final missing piece.' }
    ]
  },
  {
    title: 'Autumn in Harbor Street',
    author: 'Nadia Al-Mansoor',
    category: 'Novels',
    subcategory: 'Romance',
    cover_gradient: 'linear-gradient(135deg, #431407 0%, #7C2D12 100%)',
    rank_position: 13,
    rank_change: 6,
    is_trending: false,
    is_popular: false,
    synopsis: 'An architectural restorer and a second-hand bookshop owner clash over the fate of a 1920s coastal arcade—only to uncover a century-old love story tucked behind its mahogany paneling.',
    chapters: [
      { title: 'The Mahogany Arcade', hook: 'Cedar scent and salt air greeted every visitor at dawn.' },
      { title: 'Blueprints vs. Bookshelves', hook: 'A spirited debate over preserving the original spiral staircase.' },
      { title: 'Notes Behind Panel Four', hook: 'A folded architectural sketch dated October 1928.' },
      { title: 'Rain on the Awning', hook: 'Sharing umbrellas and discovering unexpected common ground.' },
      { title: 'The Council Vote', hook: 'Presenting a restoration plan that honors both past and future.' },
      { title: 'Lanterns Over Harbor Street', hook: 'Reopening night brings the whole coastal quarter together.' }
    ]
  },
  {
    title: 'Echoes Beneath the Meridian',
    author: 'Tomasz Zielinski',
    category: 'Novels',
    subcategory: 'Sci-Fi',
    cover_gradient: 'linear-gradient(135deg, #0B132B 0%, #1C2541 100%)',
    rank_position: 14,
    rank_change: 12,
    is_trending: false,
    is_popular: true,
    synopsis: "Deep beneath the Antarctic ice shelf, an acoustic research crew records rhythmic harmonic signals that mirror Earth's magnetic reversals—and begin replying to their own sonar pings.",
    chapters: [
      { title: 'Station Borealis Four', hook: 'Three kilometers below the ice, the hydrophones hummed in C minor.' },
      { title: 'The Second Ping', hook: 'An echo returned two seconds too early to be bedrock.' },
      { title: 'Core Sample Indigo', hook: 'Crystalline lattice formations that should not exist naturally.' },
      { title: 'Whiteout Protocol', hook: 'Surface comms cut out just as the cavern opens.' },
      { title: 'Harmonic Translation', hook: 'Mapping prime-number intervals into a shared alphabet.' },
      { title: 'Beneath the Meridian', hook: 'Descending into the thermal lake where the signal began.' }
    ]
  },
  {
    title: 'Skyline Courier Club',
    author: 'Mina Park',
    category: 'Comics & Manga',
    subcategory: 'Drama',
    cover_gradient: 'linear-gradient(135deg, #1E293B 0%, #0F172A 100%)',
    rank_position: 15,
    rank_change: 27,
    is_trending: true,
    is_popular: false,
    synopsis: "Four bicycle messengers navigating Seoul's steep hillside alleys form an unlikely found family while chasing an inter-district relay championship that could save their neighborhood workshop.",
    chapters: [
      { title: 'Hillside Sprint at 7 AM', hook: 'Chains click cleanly into high gear as morning fog clears.' },
      { title: 'Spoke & Wrench', hook: 'A demolition notice taped to the old workshop shutter.' },
      { title: 'Qualifying Loop', hook: 'Shaving twelve seconds off the downtown switchback.' },
      { title: 'Rain Delay', hook: 'Quiet confessions over hot ramen under the overpass.' },
      { title: 'The Night Relay', hook: 'Headlamps sweep across wet asphalt in the semifinal.' },
      { title: 'Finish Line Above the Clouds', hook: 'One final handoff decides the future of the club.' }
    ]
  },
  {
    title: 'Paper Crown Chronicles',
    author: 'Soraia Mendes',
    category: 'Comics & Manga',
    subcategory: 'Fantasy',
    cover_gradient: 'linear-gradient(135deg, #31102F 0%, #581C87 100%)',
    rank_position: 16,
    rank_change: 10,
    is_trending: false,
    is_popular: true,
    synopsis: 'In a kingdom where origami folds command the wind, a street-theater puppeteer crafts a forbidden paper crane that carries her straight into the palace succession trials.',
    chapters: [
      { title: 'Fold of the West Wind', hook: 'A single sheet of mulberry paper lifts off the stage unassisted.' },
      { title: 'Puppeteer of South Gate', hook: 'Royal guards notice a forbidden crest folded into the wing.' },
      { title: 'Trial of Thousand Creases', hook: 'Entering the courtyard arena with nothing but linen paper.' },
      { title: 'The Ink-Stained Heir', hook: 'A rival contestant offers a surprise truce before dusk.' },
      { title: 'Gale Over the Terrace', hook: 'Unfolding a paper fortress against a conjured storm.' },
      { title: 'The Paper Crown', hook: 'True authority belongs to whoever knows when to unfold.' }
    ]
  }
];

async function seed() {
  const client = await pool.connect();
  try {
    console.log('[ReadRealm Seed] Running schema.sql...');
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await client.query(schemaSql);

    await client.query('BEGIN');

    // 1. Seed default Admin & Demo Reader accounts idempotently
    const adminHash = await bcrypt.hash('admin123', 10);
    const readerHash = await bcrypt.hash('reader123', 10);

    await client.query(
      `INSERT INTO users (name, email, password_hash, role, subscription_tier, credits)
       VALUES ($1, $2, $3, 'admin', 'unlimited', 9999)
       ON CONFLICT (email) DO NOTHING`,
      ['ReadRealm Admin', 'admin@readrealm.com', adminHash]
    );

    await client.query(
      `INSERT INTO users (name, email, password_hash, role, subscription_tier, credits)
       VALUES ($1, $2, $3, 'user', 'free', 15)
       ON CONFLICT (email) DO NOTHING`,
      ['Demo Reader', 'reader@readrealm.com', readerHash]
    );

    // 2. Seed Categories & Subcategories idempotently
    const categoryIdByName = new Map();
    const subcategoryIdByKey = new Map();

    for (const cat of CATEGORY_SEED) {
      await client.query(
        `INSERT INTO categories (name, slug)
         VALUES ($1, $2)
         ON CONFLICT (slug) DO NOTHING`,
        [cat.name, cat.slug]
      );

      const catRes = await client.query('SELECT id FROM categories WHERE slug = $1', [cat.slug]);
      const categoryId = catRes.rows[0].id;
      categoryIdByName.set(cat.name, categoryId);

      for (const sub of cat.subcategories) {
        await client.query(
          `INSERT INTO subcategories (category_id, name, slug)
           VALUES ($1, $2, $3)
           ON CONFLICT (category_id, slug) DO NOTHING`,
          [categoryId, sub.name, sub.slug]
        );

        const subRes = await client.query(
          'SELECT id FROM subcategories WHERE category_id = $1 AND slug = $2',
          [categoryId, sub.slug]
        );
        subcategoryIdByKey.set(`${cat.name}::${sub.name}`, subRes.rows[0].id);
      }
    }

    // 3. Seed Series & Chapters (Chapters 1–3 free, Chapters 4+ = 5 credits)
    let seededSeriesCount = 0;
    let seededChaptersCount = 0;

    for (const item of SERIES_SEED) {
      const categoryId = categoryIdByName.get(item.category);
      const subcategoryId = subcategoryIdByKey.get(`${item.category}::${item.subcategory}`);

      if (!categoryId || !subcategoryId) {
        throw new Error(`Missing category/subcategory mapping for "${item.title}"`);
      }

      await client.query(
        `INSERT INTO series (
          title, author, synopsis, cover_gradient,
          category_id, subcategory_id,
          rank_position, rank_change, is_trending, is_popular
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (title) DO NOTHING`,
        [
          item.title,
          item.author,
          item.synopsis,
          item.cover_gradient,
          categoryId,
          subcategoryId,
          item.rank_position,
          item.rank_change,
          item.is_trending,
          item.is_popular
        ]
      );

      const seriesRes = await client.query('SELECT id FROM series WHERE title = $1', [item.title]);
      const seriesId = seriesRes.rows[0].id;
      seededSeriesCount += 1;

      for (let i = 0; i < item.chapters.length; i += 1) {
        const chapterNum = i + 1;
        const spec = item.chapters[i];
        const creditCost = chapterNum <= 3 ? 0 : 5;
        const content = generateChapterContent(item, chapterNum, spec.title, spec.hook);

        await client.query(
          `INSERT INTO chapters (series_id, chapter_number, title, content, credit_cost)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (series_id, chapter_number) DO NOTHING`,
          [seriesId, chapterNum, spec.title, content, creditCost]
        );
        seededChaptersCount += 1;
      }
    }

    await client.query('COMMIT');
    console.log(
      `[ReadRealm Seed] Complete! Verified 2 demo users, ${CATEGORY_SEED.length} categories, ${seededSeriesCount} series, and ${seededChaptersCount} chapters.`
    );
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[ReadRealm Seed] Error:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
