export const destinations = Object.freeze([
  { id: 'mansion', name: 'The Mansion', direction: 'northwest', steps: 40, icon: '⌕', game: 'Clue & Seek', href: '../clue-and-seek/', description: 'Explore Wrenfield Hall and solve a mystery together.' },
  { id: 'shop', name: 'The Shop', direction: 'northeast', steps: 35, icon: '▣', game: 'Market Basket', href: '../market-basket/', description: 'Visit the shop and fill a basket together.' },
  { id: 'puzzle', name: 'The Puzzle Room', direction: 'southwest', steps: 30, icon: '◫', game: 'Slide & Solve', href: '../slide-and-solve/', description: 'Explore pictures and solve a sliding puzzle.' },
  { id: 'games', name: 'The Games Room', direction: 'southeast', steps: 45, icon: '⚄', game: 'Rise & Roll', href: '../Rise_and_Roll/', description: 'Gather around the board for a gentle game.' },
]);

export const destinationForDirection = direction => destinations.find(place => place.direction === direction);
