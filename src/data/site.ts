// What both looks say about me. Pieces are in the same order as the moves in the 3D scenes.

export const title = 'Shivansh Bansal, full-stack and AI engineer';
export const description =
  'Full-stack and AI engineer in Ambala, India. Founder of InternCell and data science student at IIT Madras. Each piece on this chessboard is something I built.';
export const resume = '/Shivansh-Bansal-Resume.pdf';
export const email = 'shivanshbansal@myself.com';

// For search engines. No email here: it is on the page for people.
export const person = {
  '@context': 'https://schema.org',
  '@type': 'Person',
  name: 'Shivansh Bansal',
  url: 'https://shivanshbansal.is-a.dev',
  jobTitle: 'Full-stack and AI engineer',
  worksFor: { '@type': 'Organization', name: 'InternCell', url: 'https://interncell.com' },
  sameAs: ['https://github.com/TattvaAI', 'https://linkedin.com/in/whyshivanshbansal'],
};

export const pieces = [
  { id: 'interncell', piece: 'king', name: 'InternCell', kind: 'Company' },
  { id: 'shorts-factory', piece: 'queen', name: 'Shorts Factory', kind: 'AI and automation' },
  { id: 'websites', piece: 'rook', name: 'Client websites', kind: 'Web development' },
  { id: 'tempmaker', piece: 'bishop', name: 'TempMaker', kind: 'Computer vision' },
  { id: 'price-prediction', piece: 'knight', name: 'Price prediction', kind: 'Machine learning' },
  { id: 'automation', piece: 'pawn', name: 'Automation', kind: 'Bots and daily jobs' },
] as const;

// A pawn walks from b2 to b8 as these pass: one square each.
export const story = [
  ['2023', 'Won the district chess championship'],
  ['2024', 'Started the BS in Data Science at IIT Madras'],
  ['Jun 2025', 'First client site went live, for VK Industries'],
  ['Sep 2025', 'Finished the foundation level at IIT Madras'],
  ['Jun 2026', 'Registered InternCell as a company'],
  ['Jul 2026', 'Launched Snorvet, then GlassMax and an Instagram system that answers customers'],
  ['Dec 2026', 'Shorts Factory passed 167,000 views in 13 days'],
];
