/**
 * ReadRealm — Backend-Ready Data & Persistence Layer
 * --------------------------------------------------
 * Designed with clean repository-style methods on `window.ReadRealmAPI` so that
 * swapping from mock data + localStorage to a Node.js + Express + Cloud SQL API
 * requires changing only this module without rewriting UI components.
 */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'readrealm_state_v1';

  const CATEGORIES = [
    'All',
    'Books & Study Materials',
    'Light Novels',
    'Novels',
    'Comics & Manga'
  ];

  const CATEGORY_SUBCATEGORIES = {
    'All': [
      'All',
      'Action',
      'Fantasy',
      'Romance',
      'Drama',
      'Sci-Fi',
      'Computer Science',
      'Engineering',
      'Mathematics',
      'Mystery'
    ],
    'Books & Study Materials': [
      'All',
      'Computer Science',
      'Engineering',
      'Mathematics'
    ],
    'Light Novels': [
      'All',
      'Fantasy',
      'Action',
      'Romance',
      'Sci-Fi'
    ],
    'Novels': [
      'All',
      'Drama',
      'Mystery',
      'Sci-Fi',
      'Romance'
    ],
    'Comics & Manga': [
      'All',
      'Action',
      'Fantasy',
      'Drama',
      'Sci-Fi'
    ]
  };

  const SUBSCRIPTION_TIERS = [
    {
      id: 'starter',
      name: 'Starter',
      price: '$4.99',
      period: '/month',
      creditsGrant: 30,
      unlimited: false,
      tagline: 'Steady monthly credits for casual readers and exam prep.',
      badge: 'Starter',
      highlight: false,
      features: [
        '30 Bonus Credits added immediately',
        'Unlock locked chapters across all 4 categories',
        'Clean chapter PDF downloads',
        'Cross-session bookmark & history sync'
      ]
    },
    {
      id: 'pro',
      name: 'Pro',
      price: '$11.99',
      period: '/month',
      creditsGrant: 100,
      unlimited: false,
      tagline: 'Built for avid binge-readers, researchers, and engineers.',
      badge: 'Most Popular',
      highlight: true,
      features: [
        '100 Bonus Credits added immediately',
        'Priority high-speed PDF exports',
        'Ad-free reading badge & distraction-free mode',
        'Early access to weekly ReadRealm Originals'
      ]
    },
    {
      id: 'unlimited',
      name: 'Unlimited',
      price: '$19.99',
      period: '/month',
      creditsGrant: 0,
      unlimited: true,
      tagline: 'Zero credit limits plus direct access to our curation team.',
      badge: 'All-Access',
      highlight: false,
      features: [
        'Unlimited Credits — unlock every chapter free',
        'Exclusive "Request a Book" curation perk',
        'Priority PDF downloads & ad-free badge',
        'VIP early access to upcoming volumes & study guides'
      ]
    }
  ];

  /**
   * Generates authentic, readable multi-paragraph chapter content per series & genre
   * so every chapter in the On-Site Reader & PDF export feels genuine and cohesive.
   */
  function buildChapters(seriesMeta, chapterSpecs) {
    return chapterSpecs.map((spec, idx) => {
      const num = idx + 1;
      const isFree = num <= 3;
      const cost = isFree ? 0 : (num === 6 ? 8 : 5);
      const paragraphs = generateChapterParagraphs(seriesMeta, num, spec.title, spec.hook);
      return {
        number: num,
        title: spec.title,
        readTime: spec.readTime,
        publishedAt: spec.publishedAt,
        free: isFree,
        cost: cost,
        content: paragraphs
      };
    });
  }

  function generateChapterParagraphs(meta, num, title, hook) {
    if (meta.category === 'Books & Study Materials') {
      return [
        `${hook} In this chapter ("${title}"), we examine the foundational abstractions that turn fragile prototypes into dependable real-world systems. Before diving into formal notation, notice how every design trade-off reflects a constraint in latency, memory bandwidth, or human maintainability.`,
        `Consider a practical baseline model: when inputs scale by two orders of magnitude, intuitive heuristics begin to break down. By decomposing the problem into isolated invariants—clearly separating state transitions from observation—we gain both mathematical clarity and predictable runtime behavior.`,
        `Key Principle ${num}.1 — Structure Before Optimization: Always verify boundary conditions and worst-case guarantees on paper before tuning constants. Throughout "${meta.title}", ${meta.author} emphasizes visual mental models so you can reason about edge cases under interview, exam, or production pressure.`,
        `Worked Insight: Suppose a subsystem processes concurrent requests under partial failure. Rather than masking latency with unbounded retries, apply bounded backoff paired with idempotent state tokens. This keeps tail latency steady while preserving consistency across replicas.`,
        `Review Exercise & Summary: Revisit the core invariant introduced at the start of Chapter ${num}, sketch the dependency graph from memory, and test one counterexample where an unguarded assumption would fail. In the next chapter, we extend this framework to multi-stage pipelines.`
      ];
    }

    if (meta.category === 'Comics & Manga') {
      return [
        `[PANEL 1 — WIDE ESTABLISHING SHOT] ${hook} Fine ink lines cut across the page margins as rain streaks diagonally past neon signage and rooftop antennae.`,
        `[PANEL 2 — CLOSE-UP] A gloved hand tightens around a weathered brass latch. SFX: KRAK-CLICK. Beneath the quiet hum of the skyline, an unspoken truce finally fractures.`,
        `[PANEL 3 — DYNAMIC TWO-PAGE SPREAD] "${title}" — Motion lines burst outward from the center gutter as silhouettes leap between terraced balconies. The air vibrates with kinetic momentum, leaving chalk-white dust trailing in midair.`,
        `[PANEL 4 — DIALOGUE EXCHANGE] "You kept the fourth ledger hidden for three winters," she says without turning back. "And you still walked into the district knowing it wasn't safe." A dry smile answers from the shadows.`,
        `[PANEL 5 — CLIFFHANGER FRAME] At the edge of the lower border, a single stamped seal glows faintly against dark ink—marking the start of the next confrontation in Chapter ${num + 1}.`
      ];
    }

    if (meta.category === 'Light Novels') {
      return [
        `${hook} The lantern light trembled across the stone corridor, casting elongated shadows that seemed to remember footsteps from a century ago. Even for someone accustomed to strange contracts, "${title}" marked a turning point nobody had anticipated.`,
        `"If the registry is wrong, we lose half a day before sunrise," Ren murmured, flipping past the stamped parchment index. Dust drifted lazily through a high narrow window, catching silver threads of dawn.`,
        `Every guild in the upper district treated anomalies as clerical errors—until those errors began rewriting the map itself. Watching the compass needle spin a quiet quarter-turn to the east, the realization settled in: the city's old barrier wasn't weakening; it was waking up.`,
        `A soft chime echoed from the pocket astrolabe. Three coordinates flickered briefly in pale azure light before fading back into brushed brass. Whoever had left the trail wanted to be followed—but only by someone stubborn enough to read between the margins.`,
        `Taking a steady breath, they stepped past the chalk threshold into the outer courtyard. Behind them, the heavy doors clicked shut with unmistakable finality, and the real journey of Chapter ${num} began.`
      ];
    }

    // Novels
    return [
      `${hook} By late afternoon the harbor mist had thinned into a pale ribbon along the piers, leaving the brickwork cool to the touch. In "${title}", small ordinary gestures carry the weight of years left unspoken.`,
      `On the desk beside the window lay two envelopes: one postmarked nearly a decade earlier, its ink softened by sea air, and another sealed that very morning with hurried graphite notes along the corner.`,
      `Memory, she had come to learn, rarely arrives in neat chronological chapters. It returns in fragments—the clink of porcelain cups at six in the morning, the steady tick of a stairwell pendulum, a sentence half-finished before a train pulled clear of the platform.`,
      `"You never actually left the neighborhood," Arthur observed quietly, setting his coat over the back of the chair. "You just stopped answering the bell." The room held its breath for a beat before the kettle began its low, familiar whistle.`,
      `When night settled over the avenue, the lamp remained lit in the upper study. Whatever truth waited inside the second envelope would reshape the morning—and everything that followed.`
    ];
  }

  const SERIES_RAW = [
    {
      id: 'cs-distributed-systems',
      slug: 'distributed-systems-illustrated',
      title: 'Distributed Systems Illustrated',
      author: 'Dr. Hannah Lindqvist',
      category: 'Books & Study Materials',
      subCategory: 'Computer Science',
      isOriginal: true,
      trendingRank: 1,
      popularRank: 2,
      rankDelta: 24,
      rating: '4.9',
      views: '412K',
      status: 'Edition 2026',
      synopsis: 'A visual, first-principles guide to consensus protocols, replication, Raft, event logs, and resilient cloud architecture. Crafted for CS students and backend engineers who want crystal-clear diagrams instead of dense walls of text.',
      cover: {
        bgStart: '#0F172A',
        bgEnd: '#1E3A5F',
        accent: '#38BDF8',
        textColor: '#F8FAFC',
        motif: 'blueprint',
        badge: 'STUDY GUIDE'
      },
      chapterSpecs: [
        { title: 'Time, Clocks & Partial Order', readTime: '9 min', publishedAt: 'Jan 12', hook: 'Why physical wall clocks lie across distributed nodes.' },
        { title: 'Replication & Quorum Math', readTime: '11 min', publishedAt: 'Jan 19', hook: 'Balancing read-your-writes guarantees against network partitions.' },
        { title: 'Leader Election with Raft', readTime: '12 min', publishedAt: 'Jan 26', hook: 'Walking visually through terms, heartbeats, and split votes.' },
        { title: 'Log Compaction & Snapshots', readTime: '10 min', publishedAt: 'Feb 02', hook: 'Keeping write-ahead logs fast when clusters run for months.' },
        { title: 'Sharding & Consistent Hashing', readTime: '13 min', publishedAt: 'Feb 09', hook: 'Minimizing key movement during live cluster rebalancing.' },
        { title: 'Observability & Tail Latency', readTime: '11 min', publishedAt: 'Feb 16', hook: 'Why p99 latency dominates multi-hop microservice graphs.' }
      ]
    },
    {
      id: 'cm-valkyrie-zero',
      slug: 'valkyrie-zero-panel-break',
      title: 'Valkyrie Zero: Panel Break',
      author: 'Kenji Sato & Studio Kuro',
      category: 'Comics & Manga',
      subCategory: 'Action',
      isOriginal: true,
      trendingRank: 2,
      popularRank: 1,
      rankDelta: 19,
      rating: '4.9',
      views: '1.2M',
      status: 'Ongoing',
      synopsis: 'In a vertical megacity powered by acoustic resonance, an exiled courier discovers a prototype kinetic blade that shatters sound barriers—and catches the eye of every syndicate above the cloud line.',
      cover: {
        bgStart: '#18181B',
        bgEnd: '#3F1D38',
        accent: '#FB7185',
        textColor: '#FFFFFF',
        motif: 'manga',
        badge: 'ORIGINAL'
      },
      chapterSpecs: [
        { title: 'Echo Above Sector Four', readTime: '6 min', publishedAt: 'Jan 10', hook: 'Rooftop sirens wail across the rainy monorail bridge.' },
        { title: 'The Resonance Blade', readTime: '7 min', publishedAt: 'Jan 17', hook: 'A sealed courier case hums at an impossible frequency.' },
        { title: 'Three Seconds to Impact', readTime: '6 min', publishedAt: 'Jan 24', hook: 'Outrunning interceptors across suspended glass walkways.' },
        { title: 'Syndicate of Quiet Glass', readTime: '8 min', publishedAt: 'Jan 31', hook: 'An uneasy alliance forms beneath the subway floodgates.' },
        { title: 'Fracture Frequency', readTime: '7 min', publishedAt: 'Feb 07', hook: 'When two blades collide, the entire district loses power.' },
        { title: 'Zero Meridian', readTime: '9 min', publishedAt: 'Feb 14', hook: 'The truth behind Project Valkyrie surfaces on the upper spire.' }
      ]
    },
    {
      id: 'ln-glass-citadel',
      slug: 'chronicles-of-the-glass-citadel',
      title: 'Chronicles of the Glass Citadel',
      author: 'Aoi Takahashi',
      category: 'Light Novels',
      subCategory: 'Fantasy',
      isOriginal: true,
      trendingRank: 3,
      popularRank: 3,
      rankDelta: 15,
      rating: '4.8',
      views: '845K',
      status: 'Ongoing',
      synopsis: 'An apprentice archivist inherits a crystal key capable of opening rooms erased from royal history. Every forgotten door solves a mystery—and wakes a guardian who never agreed to be sealed.',
      cover: {
        bgStart: '#1E1B4B',
        bgEnd: '#4338CA',
        accent: '#A5B4FC',
        textColor: '#FFFFFF',
        motif: 'celestial',
        badge: 'LIGHT NOVEL'
      },
      chapterSpecs: [
        { title: 'The Thirteenth Reading Room', readTime: '8 min', publishedAt: 'Jan 08', hook: 'Between shelves twelve and fourteen stood a door made of frosted quartz.' },
        { title: 'Ink That Remembers Fire', readTime: '9 min', publishedAt: 'Jan 15', hook: 'Marginalia written three centuries ago begins answering back.' },
        { title: 'Oath of the Lantern Bearer', readTime: '8 min', publishedAt: 'Jan 22', hook: 'A pact sealed at midnight grants passage to the upper atrium.' },
        { title: 'The Silver Cartographer', readTime: '10 min', publishedAt: 'Jan 29', hook: 'Maps of the citadel shift whenever the moon enters eclipse.' },
        { title: 'Court of Unspoken Names', readTime: '9 min', publishedAt: 'Feb 05', hook: 'The archivist faces a tribunal of crystal automatons.' },
        { title: 'Crown of Prisms', readTime: '11 min', publishedAt: 'Feb 12', hook: 'Unlocking the central vault changes the sky over the capital.' }
      ]
    },
    {
      id: 'nv-north-observatory',
      slug: 'letters-from-the-north-observatory',
      title: 'Letters from the North Observatory',
      author: 'Claire Mercer',
      category: 'Novels',
      subCategory: 'Drama',
      isOriginal: false,
      trendingRank: 4,
      popularRank: 5,
      rankDelta: 32,
      rating: '4.9',
      views: '530K',
      status: 'Completed',
      synopsis: 'Across forty winters, two astronomers stationed on opposite hemispheres exchange hand-bound notebooks charting rare comets, quiet grief, and the improbable geometry of a lifelong friendship.',
      cover: {
        bgStart: '#1C1917',
        bgEnd: '#44403C',
        accent: '#F59E0B',
        textColor: '#FAF9F6',
        motif: 'editorial',
        badge: 'BESTSELLER'
      },
      chapterSpecs: [
        { title: 'First Transit of Winter', readTime: '10 min', publishedAt: 'Jan 05', hook: 'The brass dome creaked open to a sky sharp as cut flint.' },
        { title: 'Postmark: Valparaiso', readTime: '9 min', publishedAt: 'Jan 12', hook: 'A blue airmail envelope arrives six weeks after the storm.' },
        { title: 'Parallax & Distance', readTime: '10 min', publishedAt: 'Jan 19', hook: 'Measuring how far apart two people can stand and still share a horizon.' },
        { title: 'The Quiet Equinox', readTime: '11 min', publishedAt: 'Jan 26', hook: 'An unexpected visit interrupts the autumn star catalog.' },
        { title: 'Notebooks in Cedar', readTime: '10 min', publishedAt: 'Feb 02', hook: 'Sorting thirty years of correspondence before the observatory closes.' },
        { title: 'Return of the Long-Period Comet', readTime: '12 min', publishedAt: 'Feb 09', hook: 'A final entry written beneath the same northern constellations.' }
      ]
    },
    {
      id: 'cm-neon-ink-ronin',
      slug: 'neon-ink-ronin',
      title: 'Neon Ink Ronin',
      author: 'Daiki Mori',
      category: 'Comics & Manga',
      subCategory: 'Sci-Fi',
      isOriginal: true,
      trendingRank: 5,
      popularRank: 4,
      rankDelta: 11,
      rating: '4.8',
      views: '960K',
      status: 'Ongoing',
      synopsis: 'A wandering calligrapher in Neo-Kyoto paints circuit-reactive sumi ink that can hack autonomous drones—until a corporate bounty puts his quiet tea-shop neighborhood in the crosshairs.',
      cover: {
        bgStart: '#042F2E',
        bgEnd: '#0F766E',
        accent: '#2DD4BF',
        textColor: '#F0FDFA',
        motif: 'manga',
        badge: 'TRENDING'
      },
      chapterSpecs: [
        { title: 'Brushstroke Override', readTime: '6 min', publishedAt: 'Jan 11', hook: 'Carbon ink meets live optical fiber on a rain-slick alley wall.' },
        { title: 'Tea House at Midnight', readTime: '7 min', publishedAt: 'Jan 18', hook: 'An uninvited drone inspector asks too many polite questions.' },
        { title: 'The Vermilion Seal', readTime: '6 min', publishedAt: 'Jan 25', hook: 'A master seal from the old district triggers an alert cascade.' },
        { title: 'Ghost in the Paper Lantern', readTime: '8 min', publishedAt: 'Feb 01', hook: 'An autonomous AI seeks shelter inside a hand-drawn scroll.' },
        { title: 'Bridge of Nine Signals', readTime: '7 min', publishedAt: 'Feb 08', hook: 'A high-speed duel across suspended tram cables.' },
        { title: 'Last Stroke of Dawn', readTime: '8 min', publishedAt: 'Feb 15', hook: 'Rewriting the city grid with a single unbroken kanji.' }
      ]
    },
    {
      id: 'cs-algorithms-motion',
      slug: 'algorithms-in-motion',
      title: 'Algorithms in Motion',
      author: 'Prof. Arjun Nair',
      category: 'Books & Study Materials',
      subCategory: 'Computer Science',
      isOriginal: false,
      trendingRank: 6,
      popularRank: 6,
      rankDelta: 9,
      rating: '4.9',
      views: '389K',
      status: 'Edition 2026',
      synopsis: 'Master graph traversal, dynamic programming, greedy proofs, and amortized complexity through step-by-step visual traces and concise proof templates tailored for university courses and technical interviews.',
      cover: {
        bgStart: '#111827',
        bgEnd: '#374151',
        accent: '#34D399',
        textColor: '#F9FAFB',
        motif: 'blueprint',
        badge: 'CS CORE'
      },
      chapterSpecs: [
        { title: 'Asymptotics Without Guesswork', readTime: '8 min', publishedAt: 'Jan 06', hook: 'Reading recurrence trees like a visual map.' },
        { title: 'Divide, Conquer & Master Bounds', readTime: '10 min', publishedAt: 'Jan 13', hook: 'Why splitting work cleanly unlocks logarithmic speedups.' },
        { title: 'Shortest Paths & Relaxation', readTime: '11 min', publishedAt: 'Jan 20', hook: 'Understanding Dijkstra, Bellman-Ford, and A* heuristics intuitively.' },
        { title: 'Dynamic Programming States', readTime: '12 min', publishedAt: 'Jan 27', hook: 'Turning exponential recursion into clean tabular DAGs.' },
        { title: 'Network Flows & Min-Cuts', readTime: '11 min', publishedAt: 'Feb 03', hook: 'Modeling matching and routing problems as residual graphs.' },
        { title: 'NP-Completeness & Approximations', readTime: '10 min', publishedAt: 'Feb 10', hook: 'Recognizing intractable problems and crafting provably good heuristics.' }
      ]
    },
    {
      id: 'eng-structural-mechanics',
      slug: 'structural-mechanics-fieldbook',
      title: 'Structural Mechanics Fieldbook',
      author: 'Elena Morales, PE',
      category: 'Books & Study Materials',
      subCategory: 'Engineering',
      isOriginal: false,
      trendingRank: 7,
      popularRank: 9,
      rankDelta: 17,
      rating: '4.8',
      views: '214K',
      status: 'Edition 2026',
      synopsis: 'An applied handbook covering load paths, shear-moment diagrams, truss equilibrium, buckling stability, and seismic damping—built with clean worked examples for civil and mechanical engineers.',
      cover: {
        bgStart: '#1E293B',
        bgEnd: '#334155',
        accent: '#FBBF24',
        textColor: '#F8FAFC',
        motif: 'blueprint',
        badge: 'ENGINEERING'
      },
      chapterSpecs: [
        { title: 'Free-Body Equilibrium Basics', readTime: '9 min', publishedAt: 'Jan 04', hook: 'Tracing every external reaction before touching an equation.' },
        { title: 'Shear & Bending Diagrams', readTime: '10 min', publishedAt: 'Jan 11', hook: 'Visualizing internal stress concentrations along beams.' },
        { title: 'Truss Method of Sections', readTime: '9 min', publishedAt: 'Jan 18', hook: 'Isolating critical load members in bridge frameworks.' },
        { title: 'Torsion & Combined Loading', readTime: '11 min', publishedAt: 'Jan 25', hook: 'Using Mohr’s Circle to locate principal stress planes.' },
        { title: 'Column Buckling & Euler Limits', readTime: '10 min', publishedAt: 'Feb 01', hook: 'Why slender members fail by geometry long before yield strength.' },
        { title: 'Seismic Base Isolation', readTime: '12 min', publishedAt: 'Feb 08', hook: 'Decoupling high-rise frames from destructive ground frequencies.' }
      ]
    },
    {
      id: 'math-linear-algebra',
      slug: 'linear-algebra-visualized',
      title: 'Linear Algebra Visualized',
      author: 'Dr. Sofia Chen',
      category: 'Books & Study Materials',
      subCategory: 'Mathematics',
      isOriginal: true,
      trendingRank: 8,
      popularRank: 7,
      rankDelta: 13,
      rating: '4.9',
      views: '348K',
      status: 'Completed',
      synopsis: 'See vector spaces, determinants, eigenvalues, orthogonality, and singular value decomposition geometrically—bridging classroom proofs with machine learning and computer graphics.',
      cover: {
        bgStart: '#172554',
        bgEnd: '#1D4ED8',
        accent: '#93C5FD',
        textColor: '#FFFFFF',
        motif: 'blueprint',
        badge: 'MATHEMATICS'
      },
      chapterSpecs: [
        { title: 'Vectors as Geometric Actions', readTime: '8 min', publishedAt: 'Jan 03', hook: 'Thinking of matrices as transformations of space itself.' },
        { title: 'Span, Basis & Independence', readTime: '9 min', publishedAt: 'Jan 10', hook: 'Why minimal coordinate axes simplify high-dimensional data.' },
        { title: 'Determinants & Area Scaling', readTime: '9 min', publishedAt: 'Jan 17', hook: 'Measuring how transformations stretch or collapse volume.' },
        { title: 'Eigenvectors in the Wild', readTime: '11 min', publishedAt: 'Jan 24', hook: 'Finding axes that stay invariant under repeated linear maps.' },
        { title: 'Orthogonal Projections & Least Squares', readTime: '10 min', publishedAt: 'Jan 31', hook: 'Solving overdetermined systems cleanly via geometry.' },
        { title: 'Singular Value Decomposition', readTime: '12 min', publishedAt: 'Feb 07', hook: 'Compressing images and extracting latent structure with SVD.' }
      ]
    },
    {
      id: 'ln-starlight-courier',
      slug: 'starlight-courier-sector-9',
      title: 'Starlight Courier of Sector 9',
      author: 'Haruto Vance',
      category: 'Light Novels',
      subCategory: 'Sci-Fi',
      isOriginal: true,
      trendingRank: 9,
      popularRank: 8,
      rankDelta: 22,
      rating: '4.8',
      views: '612K',
      status: 'Ongoing',
      synopsis: 'Piloting a patched-up solar skiff between orbital relay stations, young courier Mina accepts an unlisted diplomatic parcel that every fleet in the outer ring claims never existed.',
      cover: {
        bgStart: '#0C0A1D',
        bgEnd: '#312E81',
        accent: '#38BDF8',
        textColor: '#F8FAFC',
        motif: 'celestial',
        badge: 'ORIGINAL'
      },
      chapterSpecs: [
        { title: 'Docking Bay Seventeen', readTime: '7 min', publishedAt: 'Jan 09', hook: 'Magnetic boots clanged softly along the frost-rimmed airlock.' },
        { title: 'Drift Through the Relay Belt', readTime: '8 min', publishedAt: 'Jan 16', hook: 'Solar sails catch an anomalous transmission from Beacon Nine.' },
        { title: 'The Unlisted Manifest', readTime: '9 min', publishedAt: 'Jan 23', hook: 'Inside the titanium case rests a star chart predating the colony.' },
        { title: 'Interceptor at Perigee', readTime: '8 min', publishedAt: 'Jan 30', hook: 'Using orbital slingshot math to slip past patrol radar.' },
        { title: 'Station of Quiet Mirrors', readTime: '10 min', publishedAt: 'Feb 06', hook: 'An abandoned observatory still keeps its beacon warmly lit.' },
        { title: 'Beyond the Outer Buoy', readTime: '9 min', publishedAt: 'Feb 13', hook: 'Choosing between a safe paycheck and rewriting human navigation.' }
      ]
    },
    {
      id: 'ln-alchemist-ledger',
      slug: 'alchemists-quiet-ledger',
      title: "The Alchemist's Quiet Ledger",
      author: 'Yuki Shirai',
      category: 'Light Novels',
      subCategory: 'Romance',
      isOriginal: false,
      trendingRank: 10,
      popularRank: 11,
      rankDelta: 8,
      rating: '4.7',
      views: '475K',
      status: 'Ongoing',
      synopsis: 'A meticulous apothecary who balances potions by accounting spreadsheets reluctantly teams up with a reckless royal knight to save a seaside town from an inexplicable frost.',
      cover: {
        bgStart: '#4C1D24',
        bgEnd: '#881337',
        accent: '#FDA4AF',
        textColor: '#FFF1F2',
        motif: 'celestial',
        badge: 'ROMANCE'
      },
      chapterSpecs: [
        { title: 'Inventory of Winter Herbs', readTime: '7 min', publishedAt: 'Jan 07', hook: 'Three vials of saffron distillate were missing from the ledger.' },
        { title: 'The Knight Who Couldn’t Budget', readTime: '8 min', publishedAt: 'Jan 14', hook: 'An armor repair bill arrives stamped with the royal crest.' },
        { title: 'Harbor Frost at Noon', readTime: '8 min', publishedAt: 'Jan 21', hook: 'Crystalline lace spreads across the boardwalk overnight.' },
        { title: 'Lantern Festival Bargain', readTime: '9 min', publishedAt: 'Jan 28', hook: 'Sharing warm spiced cider while decoding an ancient recipe.' },
        { title: 'The Copper Alembic', readTime: '8 min', publishedAt: 'Feb 04', hook: 'Distilling sunlight essence before the harbor freezes solid.' },
        { title: 'Spring on the Balance Sheet', readTime: '9 min', publishedAt: 'Feb 11', hook: 'Some partnerships turn out far richer than gold.' }
      ]
    },
    {
      id: 'ln-astral-blade',
      slug: 'blade-of-the-astral-library',
      title: 'Blade of the Astral Library',
      author: 'Renji Kurosawa',
      category: 'Light Novels',
      subCategory: 'Action',
      isOriginal: true,
      trendingRank: 11,
      popularRank: 10,
      rankDelta: 14,
      rating: '4.8',
      views: '590K',
      status: 'Ongoing',
      synopsis: 'Every forbidden grimoire in the sky-vault chooses a single protector. When rogue collectors raid the outer stacks, an untested trainee draws a bookmark that unfolds into a blade of starlight.',
      cover: {
        bgStart: '#0F172A',
        bgEnd: '#4C1D95',
        accent: '#C084FC',
        textColor: '#FAF5FF',
        motif: 'celestial',
        badge: 'ACTION'
      },
      chapterSpecs: [
        { title: 'Raid on the East Stacks', readTime: '7 min', publishedAt: 'Jan 06', hook: 'Glass skylights shattered over three centuries of bound lore.' },
        { title: 'The Bookmark of Starlight', readTime: '8 min', publishedAt: 'Jan 13', hook: 'A thin silver ribbon ignites with weightless momentum.' },
        { title: 'Duel in the Reading Gallery', readTime: '8 min', publishedAt: 'Jan 20', hook: 'Leaping across floating catwalks without damaging a single spine.' },
        { title: 'Index of Broken Oaths', readTime: '9 min', publishedAt: 'Jan 27', hook: 'Uncovering who leaked the vault’s rotation cipher.' },
        { title: 'The Seventh Folio', readTime: '9 min', publishedAt: 'Feb 03', hook: 'A dormant grimoire negotiates its own release terms.' },
        { title: 'Warden of the Horizon', readTime: '10 min', publishedAt: 'Feb 10', hook: 'Swearing the oath that binds steel to scholarship.' }
      ]
    },
    {
      id: 'nv-clockmakers-alibi',
      slug: 'the-clockmakers-alibi',
      title: "The Clockmaker's Alibi",
      author: 'Julian Vance',
      category: 'Novels',
      subCategory: 'Mystery',
      isOriginal: false,
      trendingRank: 12,
      popularRank: 12,
      rankDelta: 16,
      rating: '4.8',
      views: '418K',
      status: 'Completed',
      synopsis: 'When every public clock in Old Geneva stops at 11:42 PM during a museum heist, a retired horologist notices a microscopic gear scratch that points straight to the lead investigator.',
      cover: {
        bgStart: '#14211D',
        bgEnd: '#1E3A2F',
        accent: '#6EE7B7',
        textColor: '#ECFDF5',
        motif: 'editorial',
        badge: 'MYSTERY'
      },
      chapterSpecs: [
        { title: 'Eleven Forty-Two', readTime: '9 min', publishedAt: 'Jan 02', hook: 'Silence fell over the square a full eighteen minutes before midnight.' },
        { title: 'The Escapement Mark', readTime: '10 min', publishedAt: 'Jan 09', hook: 'Under a jeweler’s loupe, the brass wheel told a different story.' },
        { title: 'Alibi in Rainwater', readTime: '9 min', publishedAt: 'Jan 16', hook: 'Two train tickets stamped four minutes apart cannot both be true.' },
        { title: 'The Locked Gallery', readTime: '11 min', publishedAt: 'Jan 23', hook: 'Reconstructing the theft without a single broken pane.' },
        { title: 'Pendulum Shift', readTime: '10 min', publishedAt: 'Jan 30', hook: 'Confronting the inspector inside the bell tower.' },
        { title: 'Chime at Dawn', readTime: '11 min', publishedAt: 'Feb 06', hook: 'Restoring the tower timepiece—and the final missing piece.' }
      ]
    },
    {
      id: 'nv-harbor-street',
      slug: 'autumn-in-harbor-street',
      title: 'Autumn in Harbor Street',
      author: 'Nadia Al-Mansoor',
      category: 'Novels',
      subCategory: 'Romance',
      isOriginal: false,
      trendingRank: 13,
      popularRank: 14,
      rankDelta: 6,
      rating: '4.7',
      views: '310K',
      status: 'Completed',
      synopsis: 'An architectural restorer and a second-hand bookshop owner clash over the fate of a 1920s coastal arcade—only to uncover a century-old love story tucked behind its mahogany paneling.',
      cover: {
        bgStart: '#431407',
        bgEnd: '#7C2D12',
        accent: '#FDBA74',
        textColor: '#FFF7ED',
        motif: 'editorial',
        badge: 'ROMANCE'
      },
      chapterSpecs: [
        { title: 'The Mahogany Arcade', readTime: '8 min', publishedAt: 'Jan 05', hook: 'Cedar scent and salt air greeted every visitor at dawn.' },
        { title: 'Blueprints vs. Bookshelves', readTime: '9 min', publishedAt: 'Jan 12', hook: 'A spirited debate over preserving the original spiral staircase.' },
        { title: 'Notes Behind Panel Four', readTime: '9 min', publishedAt: 'Jan 19', hook: 'A folded architectural sketch dated October 1928.' },
        { title: 'Rain on the Awning', readTime: '8 min', publishedAt: 'Jan 26', hook: 'Sharing umbrellas and discovering unexpected common ground.' },
        { title: 'The Council Vote', readTime: '10 min', publishedAt: 'Feb 02', hook: 'Presenting a restoration plan that honors both past and future.' },
        { title: 'Lanterns Over Harbor Street', readTime: '9 min', publishedAt: 'Feb 09', hook: 'Reopening night brings the whole coastal quarter together.' }
      ]
    },
    {
      id: 'nv-meridian-echoes',
      slug: 'echoes-beneath-the-meridian',
      title: 'Echoes Beneath the Meridian',
      author: 'Tomasz Zielinski',
      category: 'Novels',
      subCategory: 'Sci-Fi',
      isOriginal: true,
      trendingRank: 14,
      popularRank: 13,
      rankDelta: 12,
      rating: '4.8',
      views: '362K',
      status: 'Ongoing',
      synopsis: 'Deep beneath the Antarctic ice shelf, an acoustic research crew records rhythmic harmonic signals that mirror Earth’s magnetic reversals—and begin replying to their own sonar pings.',
      cover: {
        bgStart: '#0B132B',
        bgEnd: '#1C2541',
        accent: '#60A5FA',
        textColor: '#F1F5F9',
        motif: 'editorial',
        badge: 'SCI-FI'
      },
      chapterSpecs: [
        { title: 'Station Borealis Four', readTime: '9 min', publishedAt: 'Jan 08', hook: 'Three kilometers below the ice, the hydrophones hummed in C minor.' },
        { title: 'The Second Ping', readTime: '10 min', publishedAt: 'Jan 15', hook: 'An echo returned two seconds too early to be bedrock.' },
        { title: 'Core Sample Indigo', readTime: '10 min', publishedAt: 'Jan 22', hook: 'Crystalline lattice formations that should not exist naturally.' },
        { title: 'Whiteout Protocol', readTime: '11 min', publishedAt: 'Jan 29', hook: 'Surface comms cut out just as the cavern opens.' },
        { title: 'Harmonic Translation', readTime: '11 min', publishedAt: 'Feb 05', hook: 'Mapping prime-number intervals into a shared alphabet.' },
        { title: 'Beneath the Meridian', readTime: '12 min', publishedAt: 'Feb 12', hook: 'Descending into the thermal lake where the signal began.' }
      ]
    },
    {
      id: 'cm-skyline-courier',
      slug: 'skyline-courier-club',
      title: 'Skyline Courier Club',
      author: 'Mina Park',
      category: 'Comics & Manga',
      subCategory: 'Drama',
      isOriginal: true,
      trendingRank: 15,
      popularRank: 15,
      rankDelta: 27,
      rating: '4.9',
      views: '710K',
      status: 'Ongoing',
      synopsis: 'Four bicycle messengers navigating Seoul’s steep hillside alleys form an unlikely found family while chasing an inter-district relay championship that could save their neighborhood workshop.',
      cover: {
        bgStart: '#1E293B',
        bgEnd: '#0F172A',
        accent: '#FACC15',
        textColor: '#FFFFFF',
        motif: 'manga',
        badge: 'SLICE OF LIFE'
      },
      chapterSpecs: [
        { title: 'Hillside Sprint at 7 AM', readTime: '6 min', publishedAt: 'Jan 09', hook: 'Chains click cleanly into high gear as morning fog clears.' },
        { title: 'Spoke & Wrench', readTime: '6 min', publishedAt: 'Jan 16', hook: 'A demolition notice taped to the old workshop shutter.' },
        { title: 'Qualifying Loop', readTime: '7 min', publishedAt: 'Jan 23', hook: 'Shaving twelve seconds off the downtown switchback.' },
        { title: 'Rain Delay', readTime: '7 min', publishedAt: 'Jan 30', hook: 'Quiet confessions over hot ramen under the overpass.' },
        { title: 'The Night Relay', readTime: '8 min', publishedAt: 'Feb 06', hook: 'Headlamps sweep across wet asphalt in the semifinal.' },
        { title: 'Finish Line Above the Clouds', readTime: '8 min', publishedAt: 'Feb 13', hook: 'One final handoff decides the future of the club.' }
      ]
    },
    {
      id: 'cm-paper-crown',
      slug: 'paper-crown-chronicles',
      title: 'Paper Crown Chronicles',
      author: 'Soraia Mendes',
      category: 'Comics & Manga',
      subCategory: 'Fantasy',
      isOriginal: false,
      trendingRank: 16,
      popularRank: 16,
      rankDelta: 10,
      rating: '4.8',
      views: '544K',
      status: 'Ongoing',
      synopsis: 'In a kingdom where origami folds command the wind, a street-theater puppeteer crafts a forbidden paper crane that carries her straight into the palace succession trials.',
      cover: {
        bgStart: '#31102F',
        bgEnd: '#581C87',
        accent: '#F472B6',
        textColor: '#FDF4FF',
        motif: 'manga',
        badge: 'FANTASY'
      },
      chapterSpecs: [
        { title: 'Fold of the West Wind', readTime: '6 min', publishedAt: 'Jan 07', hook: 'A single sheet of mulberry paper lifts off the stage unassisted.' },
        { title: 'Puppeteer of South Gate', readTime: '7 min', publishedAt: 'Jan 14', hook: 'Royal guards notice a forbidden crest folded into the wing.' },
        { title: 'Trial of Thousand Creases', readTime: '7 min', publishedAt: 'Jan 21', hook: 'Entering the courtyard arena with nothing but linen paper.' },
        { title: 'The Ink-Stained Heir', readTime: '8 min', publishedAt: 'Jan 28', hook: 'A rival contestant offers a surprise truce before dusk.' },
        { title: 'Gale Over the Terrace', readTime: '8 min', publishedAt: 'Feb 04', hook: 'Unfolding a paper fortress against a conjured storm.' },
        { title: 'The Paper Crown', readTime: '9 min', publishedAt: 'Feb 11', hook: 'True authority belongs to whoever knows when to unfold.' }
      ]
    }
  ];

  const SERIES_CATALOG = SERIES_RAW.map((s) => ({
    ...s,
    chapters: buildChapters(s, s.chapterSpecs)
  }));

  function createDefaultState() {
    return {
      user: {
        loggedIn: false,
        name: 'Guest Reader',
        email: '',
        tier: 'free'
      },
      credits: 15,
      bookmarks: ['cs-distributed-systems', 'cm-valkyrie-zero'],
      unlockedChapters: {},
      recentlyViewed: [],
      bookRequests: [],
      readerFontSize: 18
    };
  }

  function loadState() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const fresh = createDefaultState();
        saveState(fresh);
        return fresh;
      }
      const parsed = JSON.parse(raw);
      const defaults = createDefaultState();
      return {
        user: {
          ...defaults.user,
          ...(parsed.user || {})
        },
        credits: typeof parsed.credits === 'number' ? parsed.credits : defaults.credits,
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : defaults.bookmarks,
        unlockedChapters:
          parsed.unlockedChapters && typeof parsed.unlockedChapters === 'object'
            ? parsed.unlockedChapters
            : {},
        recentlyViewed: Array.isArray(parsed.recentlyViewed) ? parsed.recentlyViewed : [],
        bookRequests: Array.isArray(parsed.bookRequests) ? parsed.bookRequests : [],
        readerFontSize:
          typeof parsed.readerFontSize === 'number'
            ? Math.min(26, Math.max(14, parsed.readerFontSize))
            : defaults.readerFontSize
      };
    } catch (_err) {
      return createDefaultState();
    }
  }

  function saveState(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Gracefully continue in-memory if storage quota or privacy mode restricts writes
    }
  }

  let state = loadState();

  function getSeriesById(id) {
    return SERIES_CATALOG.find((item) => item.id === id) || null;
  }

  function getRankedSeries(mode, limit) {
    const key = mode === 'popular' ? 'popularRank' : 'trendingRank';
    const sorted = [...SERIES_CATALOG].sort((a, b) => a[key] - b[key]);
    return typeof limit === 'number' ? sorted.slice(0, limit) : sorted;
  }

  function getSubCategories(category) {
    return CATEGORY_SUBCATEGORIES[category] || CATEGORY_SUBCATEGORIES['All'];
  }

  function filterSeries(category, subCategory) {
    return SERIES_CATALOG.filter((item) => {
      const matchCat = !category || category === 'All' || item.category === category;
      const matchSub = !subCategory || subCategory === 'All' || item.subCategory === subCategory;
      return matchCat && matchSub;
    });
  }

  function searchSeries(query) {
    const q = (query || '').trim().toLowerCase();
    if (!q) return [];
    return SERIES_CATALOG.filter((item) => {
      return (
        item.title.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.subCategory.toLowerCase().includes(q)
      );
    });
  }

  function isBookmarked(seriesId) {
    return state.bookmarks.includes(seriesId);
  }

  function toggleBookmark(seriesId) {
    const idx = state.bookmarks.indexOf(seriesId);
    let bookmarked;
    if (idx >= 0) {
      state.bookmarks.splice(idx, 1);
      bookmarked = false;
    } else {
      state.bookmarks.unshift(seriesId);
      bookmarked = true;
    }
    saveState(state);
    return { bookmarked, bookmarks: [...state.bookmarks] };
  }

  function isChapterUnlocked(seriesId, chapterNumber) {
    if (chapterNumber <= 3) return true;
    if (state.user.tier === 'unlimited') return true;
    const list = state.unlockedChapters[seriesId] || [];
    return list.includes(chapterNumber);
  }

  function unlockChapter(seriesId, chapterNumber) {
    const series = getSeriesById(seriesId);
    if (!series) return { ok: false, reason: 'SERIES_NOT_FOUND' };
    const chapter = series.chapters.find((ch) => ch.number === chapterNumber);
    if (!chapter) return { ok: false, reason: 'CHAPTER_NOT_FOUND' };

    if (isChapterUnlocked(seriesId, chapterNumber)) {
      return {
        ok: true,
        alreadyUnlocked: true,
        credits: state.credits,
        freeViaTier: state.user.tier === 'unlimited'
      };
    }

    if (state.user.tier === 'unlimited') {
      if (!state.unlockedChapters[seriesId]) state.unlockedChapters[seriesId] = [];
      if (!state.unlockedChapters[seriesId].includes(chapterNumber)) {
        state.unlockedChapters[seriesId].push(chapterNumber);
      }
      saveState(state);
      return { ok: true, freeViaTier: true, credits: state.credits };
    }

    if (state.credits < chapter.cost) {
      return {
        ok: false,
        reason: 'INSUFFICIENT_CREDITS',
        required: chapter.cost,
        credits: state.credits
      };
    }

    state.credits -= chapter.cost;
    if (!state.unlockedChapters[seriesId]) state.unlockedChapters[seriesId] = [];
    state.unlockedChapters[seriesId].push(chapterNumber);
    saveState(state);
    return {
      ok: true,
      costPaid: chapter.cost,
      credits: state.credits,
      freeViaTier: false
    };
  }

  function recordRecentlyViewed(seriesId) {
    const filtered = state.recentlyViewed.filter((entry) => entry.seriesId !== seriesId);
    filtered.unshift({
      seriesId,
      viewedAt: new Date().toISOString()
    });
    state.recentlyViewed = filtered.slice(0, 10);
    saveState(state);
    return [...state.recentlyViewed];
  }

  function clearRecentlyViewed() {
    state.recentlyViewed = [];
    saveState(state);
    return [];
  }

  function subscribeTier(tierId) {
    const tier = SUBSCRIPTION_TIERS.find((t) => t.id === tierId);
    if (!tier) return { ok: false, reason: 'INVALID_TIER' };

    state.user.tier = tier.id;
    if (!tier.unlimited && tier.creditsGrant > 0) {
      state.credits += tier.creditsGrant;
    }
    saveState(state);
    return {
      ok: true,
      tier: tier,
      credits: state.credits,
      grantedCredits: tier.creditsGrant
    };
  }

  function submitBookRequest(payload) {
    if (state.user.tier !== 'unlimited') {
      return { ok: false, reason: 'UNLIMITED_REQUIRED' };
    }
    const title = (payload.title || '').trim();
    const category = (payload.category || '').trim();
    const authorNotes = (payload.authorNotes || '').trim();
    if (!title) {
      return { ok: false, reason: 'TITLE_REQUIRED' };
    }

    const request = {
      id: 'req_' + Date.now(),
      title,
      category: category || 'Books & Study Materials',
      authorNotes,
      status: 'Queued for Curation',
      createdAt: new Date().toISOString()
    };

    state.bookRequests.unshift(request);
    saveState(state);
    return { ok: true, request, requests: [...state.bookRequests] };
  }

  function loginDemo(name, email) {
    const cleanName = (name || '').trim() || 'Alex Rivera';
    const cleanEmail = (email || '').trim() || 'alex.rivera@readrealm.demo';
    state.user = {
      ...state.user,
      loggedIn: true,
      name: cleanName,
      email: cleanEmail
    };
    saveState(state);
    return { ...state.user };
  }

  function logout() {
    state.user = {
      ...state.user,
      loggedIn: false,
      name: 'Guest Reader',
      email: ''
    };
    saveState(state);
    return { ...state.user };
  }

  function setReaderFontSize(px) {
    const clamped = Math.min(26, Math.max(14, px));
    state.readerFontSize = clamped;
    saveState(state);
    return clamped;
  }

  function getTotalUnlockedCount() {
    return Object.values(state.unlockedChapters).reduce(
      (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
      0
    );
  }

  global.ReadRealmAPI = {
    CATEGORIES,
    SUBSCRIPTION_TIERS,
    getAllSeries: () => [...SERIES_CATALOG],
    getSeriesById,
    getRankedSeries,
    getSubCategories,
    filterSeries,
    searchSeries,
    getState: () => JSON.parse(JSON.stringify(state)),
    isBookmarked,
    toggleBookmark,
    isChapterUnlocked,
    unlockChapter,
    recordRecentlyViewed,
    clearRecentlyViewed,
    subscribeTier,
    submitBookRequest,
    loginDemo,
    logout,
    setReaderFontSize,
    getTotalUnlockedCount
  };
})(window);
