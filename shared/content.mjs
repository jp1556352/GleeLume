// Wrenfield Hall — shared, provisional game content.
// Everything in this file is original work created for GleeLume.
// Names, rooms, characters and rules are deliberately kept in one place so the
// project owner can rename or re-theme them easily before launch.

export const GAME = {
  id: 'wrenfield',
  title: 'The Wrenfield Vanishing',
  subtitle: 'A GleeLume Mystery',
  provisionalName: true,
  tagline: 'Someone is missing at Wrenfield Hall. Work together, follow the clues and uncover the truth.',
  houseName: 'Wrenfield Hall',
};

export const RULES = {
  MIN_TEAMS: 6,
  MAX_TEAMS: 24,
  BASE_CAST: 10,
  START_LIVES: 2,
  MAX_DISAPPEARANCES: 4,
  MAX_QUESTIONS_PER_TURN: 1,
  MAX_RESCUES_PER_TURN: 1,
  TEAM_NAME_MAX: 28,
};

// ---------------------------------------------------------------------------
// Rooms (exactly 10) and the corridor graph used for movement.
// Costs: 1 = step straight across a corridor; 2 = along a gallery or around a corner.
// ---------------------------------------------------------------------------
export const WINGS = [
  { id: 'west', name: 'West Wing' },
  { id: 'heart', name: 'Heart of the House' },
  { id: 'east', name: 'East Wing' },
];
export const WING_BY_ID = Object.fromEntries(WINGS.map((w) => [w.id, w]));

export const ROOMS = [
  { id: 'library', name: 'The Library', shortName: 'Library', wing: 'west', blurb: 'Tall shelves, deep armchairs and the smell of old paper.' },
  { id: 'ballroom', name: 'The Ballroom', shortName: 'Ballroom', wing: 'heart', blurb: 'A polished floor beneath a sparkling chandelier.' },
  { id: 'conservatory', name: 'The Conservatory', shortName: 'Conservatory', wing: 'east', blurb: 'Glass panes, potted palms and afternoon light.' },
  { id: 'study', name: 'The Study', shortName: 'Study', wing: 'west', blurb: 'Leather, ledgers and a green baize desk.' },
  { id: 'entrance', name: 'The Entrance Hall', shortName: 'Entrance Hall', wing: 'heart', blurb: 'Checkered marble and the great staircase.' },
  { id: 'dining', name: 'The Dining Room', shortName: 'Dining Room', wing: 'east', blurb: 'A long table laid for supper.' },
  { id: 'drawing', name: 'The Drawing Room', shortName: 'Drawing Room', wing: 'west', blurb: 'A crackling fire and comfortable sofas.' },
  { id: 'music', name: 'The Music Room', shortName: 'Music Room', wing: 'heart', blurb: 'An upright piano and a waiting violin.' },
  { id: 'kitchen', name: 'The Kitchen', shortName: 'Kitchen', wing: 'heart', blurb: 'Copper pans, warm ovens and fresh bread.' },
  { id: 'games', name: 'The Games Room', shortName: 'Games Room', wing: 'east', blurb: 'Billards, cards and a well-worn armchair.' },
];
export const ROOM_BY_ID = Object.fromEntries(ROOMS.map((r) => [r.id, r]));

// Wing -> room ids (used by question answers). Derived, never hard-coded twice.
export const ROOMS_BY_WING = Object.fromEntries(
  WINGS.map((w) => [w.id, ROOMS.filter((r) => r.wing === w.id).map((r) => r.id)]),
);

// Undirected movement graph. Each edge lists a step cost.
const EDGES = [
  ['library', 'study', 1],
  ['library', 'ballroom', 2],
  ['library', 'entrance', 2],
  ['ballroom', 'conservatory', 2],
  ['ballroom', 'entrance', 1],
  ['conservatory', 'dining', 1],
  ['conservatory', 'entrance', 2],
  ['study', 'drawing', 1],
  ['study', 'music', 2],
  ['entrance', 'dining', 2],
  ['entrance', 'music', 1],
  ['entrance', 'kitchen', 1],
  ['dining', 'games', 1],
  ['drawing', 'music', 1],
  ['music', 'kitchen', 2],
  ['kitchen', 'games', 1],
];

export const ROOM_GRAPH = Object.fromEntries(ROOMS.map((r) => [r.id, []]));
for (const [a, b, cost] of EDGES) {
  ROOM_GRAPH[a].push({ to: b, cost });
  ROOM_GRAPH[b].push({ to: a, cost });
}

// ---------------------------------------------------------------------------
// Household cast (the people who may be Missing or Responsible).
// The first BASE_CAST are always used; larger games add more cast members up to 24.
// `look` drives the original vector portrait illustration in mystery/js/art.js.
// ---------------------------------------------------------------------------
export const CAST = [
  { id: 'edmund', name: 'Lord Edmund Ashby', role: 'Master of Wrenfield Hall', look: { skin: '#e8bfa0', hair: '#c9c4bd', hairStyle: 'sidepart', outfit: '#6e2433', collar: '#f3e7d3', accent: '#c9a227', accessory: 'moustache' } },
  { id: 'margaret', name: 'Lady Margaret Ashby', role: 'Mistress of Wrenfield Hall', look: { skin: '#f2d3bb', hair: '#d8d3cc', hairStyle: 'bun', outfit: '#28503f', collar: '#f3e7d3', accent: '#e9dcc0', accessory: 'pearls' } },
  { id: 'clara', name: 'Miss Clara Bellweather', role: "Companion to Lady Ashby", look: { skin: '#f6dcc8', hair: '#a8542e', hairStyle: 'updo', outfit: '#7b6aa8', collar: '#f6efe4', accent: '#e8c66a', accessory: 'flower' } },
  { id: 'julian', name: 'Dr. Julian Finch', role: 'Family physician', look: { skin: '#e6b894', hair: '#6b4a35', hairStyle: 'sidepart', outfit: '#6b5236', collar: '#f1e6d4', accent: '#3d5a4a', accessory: 'glasses' } },
  { id: 'peregrine', name: 'Colonel Peregrine Shaw', role: 'Retired cavalry officer', look: { skin: '#e0ac8a', hair: '#ece8e1', hairStyle: 'short', outfit: '#4f5a3c', collar: '#e9dfc8', accent: '#9c2f2f', accessory: 'moustache' } },
  { id: 'beatrice', name: 'Mrs. Beatrice Crumb', role: 'Head cook', look: { skin: '#f3d0b4', hair: '#8a6a52', hairStyle: 'bun', outfit: '#7a3b55', collar: '#fbf6ec', accent: '#d9b25f', accessory: 'none', rosy: true } },
  { id: 'ambrose', name: 'Mr. Ambrose Quill', role: 'Family solicitor', look: { skin: '#edd0b9', hair: '#3a3330', hairStyle: 'sidepart', outfit: '#383c45', collar: '#f3ede2', accent: '#7d2b2b', accessory: 'glasses' } },
  { id: 'rosalind', name: 'Miss Rosalind Vane', role: 'Aspiring novelist', look: { skin: '#f1d2bd', hair: '#2f2a2e', hairStyle: 'bob', outfit: '#24626b', collar: '#f2ead9', accent: '#d8a13f', accessory: 'scarf' } },
  { id: 'nathaniel', name: 'Captain Nathaniel Rook', role: "Lady Margaret's nephew", look: { skin: '#ecc3a1', hair: '#c08a4f', hairStyle: 'sidepart', outfit: '#27395c', collar: '#f4ecdd', accent: '#b23a3a', accessory: 'bowtie' } },
  { id: 'priscilla', name: 'Mrs. Priscilla Rook', role: "Captain Rook's mother", look: { skin: '#f2d4c0', hair: '#d9c9a8', hairStyle: 'waves', outfit: '#7a4b68', collar: '#f5eee2', accent: '#e6d6b8', accessory: 'pearls' } },
  { id: 'alistair', name: 'Professor Alistair Greaves', role: 'Retired archaeologist', look: { skin: '#e4b593', hair: '#b7b0a8', hairStyle: 'balding', outfit: '#7c6a48', collar: '#f0e6d2', accent: '#8f3c2e', accessory: 'beard' } },
  { id: 'ivy', name: 'Miss Ivy Meadowes', role: 'Florist', look: { skin: '#f5d8c3', hair: '#7c4526', hairStyle: 'curly', outfit: '#3f6f4a', collar: '#f6efe1', accent: '#e5b85c', accessory: 'flower' } },
  { id: 'tobias', name: 'Mr. Tobias Fenwick', role: 'Estate steward', look: { skin: '#e9c1a0', hair: '#5a4030', hairStyle: 'short', outfit: '#3e5a50', collar: '#f1e7d5', accent: '#b98a3e', accessory: 'moustache' } },
  { id: 'agatha', name: 'Lady Agatha Marchmont', role: "Lord Ashby's aunt", look: { skin: '#f0d2bd', hair: '#e7e2da', hairStyle: 'updo', outfit: '#57407a', collar: '#f4ecdf', accent: '#e3d3b4', accessory: 'pearls' } },
  { id: 'barnaby', name: 'Mr. Barnaby Quince', role: 'Antique dealer', look: { skin: '#e8b995', hair: '#8b7d70', hairStyle: 'balding', outfit: '#96713f', collar: '#f3ead9', accent: '#3f5560', accessory: 'glasses' } },
  { id: 'harriet', name: 'Miss Harriet Quince', role: 'Piano tutor', look: { skin: '#f4d6c1', hair: '#2b2527', hairStyle: 'ponytail', outfit: '#a84a63', collar: '#f6eee2', accent: '#e6c46f', accessory: 'none' } },
  { id: 'oswald', name: 'Rev. Oswald Tibbs', role: 'Village vicar', look: { skin: '#e7bb98', hair: '#9a948c', hairStyle: 'short', outfit: '#2f3238', collar: '#f6f1e6', accent: '#f6f1e6', accessory: 'none' } },
  { id: 'dorcas', name: 'Mrs. Dorcas Tibbs', role: "The vicar's wife", look: { skin: '#f1d0b6', hair: '#a08a78', hairStyle: 'updo', outfit: '#3a6470', collar: '#f4ecdf', accent: '#d7b05c', accessory: 'brooch' } },
  { id: 'wilfred', name: 'Mr. Wilfred Nettle', role: 'Retired head gardener', look: { skin: '#dfa987', hair: '#e4dfd7', hairStyle: 'cap', outfit: '#55603d', collar: '#e9dfc8', accent: '#7e4a2c', accessory: 'beard' } },
  { id: 'clementine', name: 'Miss Clementine Fox', role: 'Artist', look: { skin: '#f6dac6', hair: '#b4492f', hairStyle: 'bob', outfit: '#b5852b', collar: '#f5ecd9', accent: '#2f6b6b', accessory: 'scarf' } },
  { id: 'horace', name: 'Mr. Horace Grimsby', role: 'Investment banker', look: { skin: '#edc8ac', hair: '#2e2a29', hairStyle: 'sidepart', outfit: '#2c3442', collar: '#f3ede2', accent: '#8d99ae', accessory: 'monocle' } },
  { id: 'yvette', name: 'Madame Yvette Delacroix', role: 'Opera singer', look: { skin: '#e9c3a5', hair: '#241f22', hairStyle: 'waves', outfit: '#8e2438', collar: '#f3e3c3', accent: '#e2b858', accessory: 'flower' } },
  { id: 'josiah', name: 'Mr. Josiah Thorne', role: 'Local magistrate', look: { skin: '#e6b998', hair: '#bdb8b0', hairStyle: 'sidepart', outfit: '#2e2e31', collar: '#f4eee3', accent: '#e2e2e2', accessory: 'moustache' } },
  { id: 'verity', name: 'Miss Verity Lark', role: 'Governess', look: { skin: '#f0d1bb', hair: '#9b7a5c', hairStyle: 'bun', outfit: '#4d5d72', collar: '#f5efe4', accent: '#b78a45', accessory: 'glasses' } },
];
export const CAST_BY_ID = Object.fromEntries(CAST.map((c) => [c.id, c]));

// ---------------------------------------------------------------------------
// Witnesses — the three members of staff players may question.
// They are never part of the card deck, so questioning can never reveal a card
// simply by "asking the missing person".
// ---------------------------------------------------------------------------
const WITNESS_LOOKS = {
  pemberton: { skin: '#f1d2b9', hair: '#b9b3ac', hairStyle: 'bun', outfit: '#2f4a63', collar: '#f5efe3', accent: '#c9a227', accessory: 'pearls' },
  crane: { skin: '#e3b592', hair: '#d6d1c8', hairStyle: 'sidepart', outfit: '#23272e', collar: '#f5efe3', accent: '#7a1f2b', accessory: 'bowtie', moustache: true },
  tilly: { skin: '#f6d7c1', hair: '#b4512f', hairStyle: 'updo', outfit: '#a65a3a', collar: '#fbf5ea', accent: '#e9d8b8', accessory: 'cap', freckles: true },
};

export const WITNESSES = [
  {
    id: 'pemberton',
    name: 'Mrs. Hetty Pemberton',
    role: 'Housekeeper',
    intro: 'Knows every room in the house and keeps a close eye on the corridors.',
    look: WITNESS_LOOKS.pemberton,
    voice: {
      missingWing: [
        'I saw {name} walking toward the {wing} not long before they were missed.',
        'The last I saw of {name}, they were heading for the {wing}. I do hope they are all right.',
      ],
      missingRoom: [
        'If I were you, I would search the {room} — I am quite sure that is where {name} is.',
        'I have reason to believe {name} is hidden in the {room}. Do look there.',
      ],
      missingClear: [
        'I saw {name} at supper not long ago. They are certainly still with us.',
        'Oh, {name} is still about — I passed them in the corridor this very afternoon.',
      ],
      culpritWing: [
        "I can't vouch for {name}. I saw them slipping toward the {wing} that evening.",
        '{name}? No — I saw them creeping off toward the {wing} when they thought nobody was looking.',
      ],
      culpritClear: [
        'I can vouch for {name}. They would never hide anyone — they had nothing to do with it.',
        'Not {name}. I would stake my reputation on it — they are not the sort to hide a soul.',
      ],
      roomCulprit: [
        'Now that you mention it, {culprit} was seen hurrying out of the {room} not long ago.',
        'The {room}? Yes — {culprit} came out of there looking dreadfully flustered.',
      ],
      roomClear: [
        'Not a soul. The {room} has been quiet all evening.',
        'The {room}? Nothing has happened there — I looked in myself and all was still.',
      ],
      voucherRoom: [
        'I am quite certain the {room} was undisturbed all evening. You can rule it out.',
        'You may strike the {room} from your list — nobody has been hiding anyone in there.',
      ],
      voucherCharacter: [
        'I am quite certain {name} had nothing to do with any of the vanishings.',
        'You can rely on it: {name} is not involved in any of this trouble.',
      ],
      none: ['I have told you everything I noticed. Perhaps one of the others saw more.'],
      solvedMissing: ['{name} is safe and well now — that matter is settled.'],
      solvedCulpritConfirm: ['{name} has already been found out — that case is closed.'],
      solvedRoom: ['The {room} has already been searched — the mystery there is solved.'],
    },
  },
  {
    id: 'crane',
    name: 'Mr. Silas Crane',
    role: 'Butler',
    intro: 'Discreet and precise. He notices who goes where, and when.',
    look: WITNESS_LOOKS.crane,
    voice: {
      missingWing: [
        'The last I observed of {name}, they were making for the {wing}.',
        'I believe you will find {name} went toward the {wing}, shortly before the alarm was raised.',
      ],
      missingRoom: [
        'I have reason to believe {name} is in the {room}. I would begin your search there.',
        'If I may suggest it, the {room} is where {name} will be found.',
      ],
      missingClear: [
        '{name} dined with us this evening. They are plainly still in the house.',
        'I served {name} at supper, so you may set your mind at rest about them.',
      ],
      culpritWing: [
        'I cannot vouch for {name}. I observed them slipping toward the {wing} that evening.',
        'Regrettably, I saw {name} making their way toward the {wing} in a most furtive manner.',
      ],
      culpritClear: [
        'I can vouch for {name}. They are not the sort to conceal anyone. You may rule them out.',
        '{name} was otherwise engaged and had nothing to do with it, I am confident.',
      ],
      roomCulprit: [
        'As it happens, {culprit} was seen leaving the {room} in a considerable hurry.',
        'I did observe {culprit} emerging from the {room}, looking most uneasy. I thought it odd at the time.',
      ],
      roomClear: [
        'The {room} has been quiet all evening. Nothing of note occurred there.',
        'No one has been in the {room}. You may rely on my observation.',
      ],
      voucherRoom: [
        'You may take my word that the {room} was undisturbed throughout the evening.',
        'The {room} can be ruled out. I would have noticed anything unusual there.',
      ],
      voucherCharacter: [
        'I am satisfied that {name} had nothing whatsoever to do with the vanishings.',
        'You may depend upon it: {name} is not involved in any of these troubles.',
      ],
      none: ['I have nothing further to add at present. I suggest you enquire elsewhere.'],
      solvedMissing: ['{name} has been found safe. That affair is concluded.'],
      solvedCulpritConfirm: ['{name} has already been exposed. That case is closed.'],
      solvedRoom: ['The {room} has already been searched. That matter is settled.'],
    },
  },
  {
    id: 'tilly',
    name: 'Tilly Farrow',
    role: 'Scullery Maid',
    intro: 'Young, quick and always polishing something in the corridors. She sees a lot.',
    look: WITNESS_LOOKS.tilly,
    voice: {
      missingWing: [
        'Ooh, I saw {name} going toward the {wing} — I remember because it was ever so late!',
        '{name}? They were off toward the {wing}, I\'m sure of it. I nearly bumped into them!',
      ],
      missingRoom: [
        'Ooh, I bet they\'re in the {room}! I\'m sure I heard something in there.',
        'If I were you I\'d look in the {room} — that\'s where {name} is, I just know it!',
      ],
      missingClear: [
        'I saw {name} at supper, ever so hungry! They\'re definitely still here.',
        '{name}? They\'re about somewhere — I saw them only a little while ago.',
      ],
      culpritWing: [
        'I wouldn\'t trust {name}, not after I saw them sneaking toward the {wing}!',
        'It was {name}! I saw them tiptoeing off toward the {wing} that night, looking ever so shifty.',
      ],
      culpritClear: [
        '{name}? No, not them. They\'d never hide anybody — they\'re ever so kind.',
        'I can vouch for {name}! They were chatting to me as nice as anything. Nothing to do with it.',
      ],
      roomCulprit: [
        'The {room}? Ooh yes — I saw {culprit} hurrying out of there looking ever so guilty!',
        'I did see {culprit} coming out of the {room} — they went all red when they saw me!',
      ],
      roomClear: [
        'The {room}? Nothing\'s happened there — it\'s been quiet as a mouse all evening.',
        'No one\'s been in the {room}, I\'d have heard. It\'s been ever so dull there.',
      ],
      voucherRoom: [
        'I\'m sure nothing happened in the {room} — I\'d have noticed, I notice everything!',
        'You can cross off the {room}. Nobody\'s been hiding anyone in there, I promise.',
      ],
      voucherCharacter: [
        'I\'m sure {name} hasn\'t done anything wrong — they\'ve got nothing to do with the vanishings.',
        'Not {name}! They\'re not mixed up in any of it, I\'d know if they were.',
      ],
      none: ['That\'s all I know, honest! Have you tried asking Mrs. Pemberton or Mr. Crane?'],
      solvedMissing: ['Oh, {name} is ever so safe now — that\'s all sorted!'],
      solvedCulpritConfirm: ['{name}? They\'ve already been caught — that\'s old news!'],
      solvedRoom: ['The {room}? That\'s already been searched — it\'s all sorted.'],
    },
  },
];
export const WITNESS_BY_ID = Object.fromEntries(WITNESSES.map((w) => [w.id, w]));

// ---------------------------------------------------------------------------
// Investigators — each team is assigned a unique investigator character.
// Up to 24 teams are supported; the roster grows with the number of teams.
// ---------------------------------------------------------------------------
export const INVESTIGATORS = [
  { id: 'hartley', name: 'Eleanor Hartley', title: 'Inspector', initials: 'EH', role: 'Senior investigator', emblem: 'compass', color: '#C8553D' },
  { id: 'bell', name: 'Marcus Bell', title: 'Sergeant', initials: 'MB', role: 'Patient questioner', emblem: 'lantern', color: '#2E8B7A' },
  { id: 'nair', name: 'Priya Nair', title: 'Constable', initials: 'PN', role: 'Sharp-eyed note-taker', emblem: 'key', color: '#D19A2A' },
  { id: 'ellis', name: 'Rowan Ellis', title: 'Detective', initials: 'RE', role: 'Quiet observer', emblem: 'quill', color: '#6B7FD1' },
  { id: 'marchetti', name: 'Sofia Marchetti', title: 'Inspector', initials: 'SM', role: 'Warm-hearted lead', emblem: 'rose', color: '#C75B87' },
  { id: 'webb', name: 'Tobias Webb', title: 'Sergeant', initials: 'TW', role: 'Methodical thinker', emblem: 'owl', color: '#7E9B3A' },
  { id: 'okafor', name: 'Amara Okafor', title: 'Constable', initials: 'AO', role: 'Keen listener', emblem: 'stag', color: '#9061C2' },
  { id: 'kowalski', name: 'Lena Kowalski', title: 'Detective', initials: 'LK', role: 'Calm and careful', emblem: 'fox', color: '#2C93A8' },
  { id: 'price', name: 'Gideon Price', title: 'Inspector', initials: 'GP', role: 'Old-school sleuth', emblem: 'bell', color: '#A9703A' },
  { id: 'bloom', name: 'Hattie Bloom', title: 'Sergeant', initials: 'HB', role: 'Friendly face', emblem: 'leaf', color: '#DB7A9E' },
  { id: 'demir', name: 'Yusuf Demir', title: 'Constable', initials: 'YD', role: 'Steady and thorough', emblem: 'ship', color: '#4C7DA6' },
  { id: 'oconnell', name: 'Maeve O\'Connell', title: 'Detective', initials: 'MO', role: 'Determined investigator', emblem: 'crown', color: '#B84A4A' },
  { id: 'pendelton', name: 'Arthur Pendelton', title: 'Inspector', initials: 'AP', role: 'Keeper of records', emblem: 'book', color: '#5B8F5F' },
  { id: 'tan', name: 'Ruby Tan', title: 'Sergeant', initials: 'RT', role: 'Quick to spot clues', emblem: 'star', color: '#D95D45' },
  { id: 'moreau', name: 'Felix Moreau', title: 'Constable', initials: 'FM', role: 'Gentle and polite', emblem: 'moon', color: '#7D6BC4' },
  { id: 'solberg', name: 'Ingrid Solberg', title: 'Detective', initials: 'IS', role: 'Cool under pressure', emblem: 'snow', color: '#3B86B8' },
  { id: 'bateman', name: 'Cyril Bateman', title: 'Inspector', initials: 'CB', role: 'Patient and precise', emblem: 'key', color: '#9C7B5A' },
  { id: 'haddad', name: 'Nadia Haddad', title: 'Sergeant', initials: 'NH', role: 'Brings people together', emblem: 'lamp', color: '#2F9C8C' },
  { id: 'brent', name: 'Oliver Brent', title: 'Constable', initials: 'OB', role: 'Eager note-taker', emblem: 'quill', color: '#C07A3E' },
  { id: 'laurent', name: 'Camille Laurent', title: 'Detective', initials: 'CL', role: 'Elegant reasoner', emblem: 'rose', color: '#B44F86' },
  { id: 'draycott', name: 'Walter Draycott', title: 'Inspector', initials: 'WD', role: 'Unhurried veteran', emblem: 'bell', color: '#6D7A86' },
  { id: 'abernathy', name: 'June Abernathy', title: 'Sergeant', initials: 'JA', role: 'Kind and curious', emblem: 'leaf', color: '#5DA35A' },
  { id: 'kapoor', name: 'Ravi Kapoor', title: 'Constable', initials: 'RK', role: 'Bright and cheerful', emblem: 'star', color: '#D0722F' },
  { id: 'lindqvist', name: 'Thea Lindqvist', title: 'Detective', initials: 'TL', role: 'Sees the whole picture', emblem: 'owl', color: '#4A6CA8' },
];
export const INVESTIGATOR_BY_ID = Object.fromEntries(INVESTIGATORS.map((i) => [i.id, i]));

export function investigatorFullName(inv) {
  return `${inv.title} ${inv.name}`;
}
export function investigatorShortName(inv) {
  return `${inv.title} ${inv.name.split(' ').slice(-1)[0]}`;
}

// ---------------------------------------------------------------------------
// Predefined investigation questions. `target` is 'character', 'room' or 'none'.
// ---------------------------------------------------------------------------
export const QUESTIONS = [
  { id: 'last_seen', target: 'character', short: 'Last seen', label: 'When did you last see {character}?', icon: 'eye' },
  { id: 'where_might_be', target: 'character', short: 'Where might they be?', label: 'Do you know where {character} might be?', icon: 'map' },
  { id: 'recent_room', target: 'room', short: 'Recent visitor', label: 'Was anyone recently in the {room}?', icon: 'door' },
  { id: 'confirm', target: 'character', short: 'Confirm whereabouts', label: 'Can you confirm where {character} was that evening?', icon: 'check' },
  { id: 'unusual', target: 'none', short: 'Anything unusual?', label: 'Have you seen anything unusual tonight?', icon: 'spark' },
];
export const QUESTION_BY_ID = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));

// ---------------------------------------------------------------------------
// Card category metadata (label + icon are always shown, never colour alone).
// ---------------------------------------------------------------------------
export const CARD_TYPES = {
  missing: { id: 'missing', label: 'Missing', plural: 'Missing', prompt: 'Who has disappeared?', icon: 'search', code: 'M' },
  responsible: { id: 'responsible', label: 'Responsible', plural: 'Responsible', prompt: 'Who is responsible?', icon: 'mask', code: 'C' },
  room: { id: 'room', label: 'Room', plural: 'Rooms', prompt: 'Where are they hidden?', icon: 'door', code: 'R' },
};
export const CARD_TYPE_LIST = [CARD_TYPES.missing, CARD_TYPES.responsible, CARD_TYPES.room];

export function cardTypeOf(cardId) {
  const prefix = cardId.split(':')[0];
  if (prefix === 'missing') return 'missing';
  if (prefix === 'responsible') return 'responsible';
  if (prefix === 'room') return 'room';
  return null;
}
export function cardTargetOf(cardId) {
  return cardId.split(':').slice(1).join(':');
}
export function makeCardId(type, targetId) {
  return `${type}:${targetId}`;
}
export function describeCard(cardId) {
  const type = cardTypeOf(cardId);
  const targetId = cardTargetOf(cardId);
  if (type === 'room') {
    const room = ROOM_BY_ID[targetId];
    return { id: cardId, type, targetId, title: room ? room.name : targetId, subtitle: CARD_TYPES.room.prompt, icon: (room && room.shortName) || targetId };
  }
  const ch = CAST_BY_ID[targetId];
  return {
    id: cardId,
    type,
    targetId,
    title: ch ? ch.name : targetId,
    subtitle: ch ? ch.role : '',
    categoryLabel: CARD_TYPES[type].plural,
  };
}

// Dice pip layouts for 1-6.
export const DICE_PIPS = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
  6: [[0.27, 0.22], [0.73, 0.22], [0.27, 0.5], [0.73, 0.5], [0.27, 0.78], [0.73, 0.78]],
};
