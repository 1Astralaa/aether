/** Tags such as Roguelike. The engine has the same ids in the same order, with what each store calls them, in src-tauri/core/src/shop/tags.rs. */
export interface Tag {
  id: string;
  name: string;
  /** Other ways people write it. Spaces, hyphens and capitals don't matter. */
  also?: string[];
}

export const TAG_GROUPS: { name: string; tags: Tag[] }[] = [
  {
    name: 'Players',
    tags: [
      { id: 'singleplayer', name: 'Singleplayer', also: ['single player', 'solo'] },
      { id: 'multiplayer', name: 'Multiplayer', also: ['multi player', 'online'] },
      { id: 'co-op', name: 'Co-op', also: ['coop', 'cooperative', 'online co-op', 'local co-op'] },
      { id: 'split-screen', name: 'Split screen', also: ['splitscreen', 'couch co-op'] },
      { id: 'pvp', name: 'PvP', also: ['player versus player'] },
      { id: 'mmo', name: 'MMO', also: ['mmorpg', 'massively multiplayer'] },
      { id: 'battle-royale', name: 'Battle royale' },
    ],
  },
  {
    name: 'Type of game',
    tags: [
      { id: 'action', name: 'Action' },
      { id: 'adventure', name: 'Adventure' },
      { id: 'rpg', name: 'RPG', also: ['role playing', 'role playing game'] },
      { id: 'shooter', name: 'Shooter', also: ['shooters', 'shooting'] },
      { id: 'strategy', name: 'Strategy' },
      { id: 'simulation', name: 'Simulation', also: ['simulator', 'sim'] },
      { id: 'racing', name: 'Racing' },
      { id: 'sports', name: 'Sports', also: ['sport'] },
      { id: 'puzzle', name: 'Puzzle', also: ['puzzles'] },
      { id: 'platformer', name: 'Platformer', also: ['platform', 'platformers'] },
      { id: 'fighting', name: 'Fighting' },
      { id: 'card-game', name: 'Card game', also: ['card', 'cards', 'card games', 'deckbuilder', 'deck builder', 'deckbuilding'] },
      { id: 'fps', name: 'FPS', also: ['first person shooter'] },
      { id: 'third-person-shooter', name: 'Third-person shooter', also: ['tps'] },
      { id: 'roguelike', name: 'Roguelike', also: ['rogue like', 'roguelite', 'rogue lite', 'roguelikes', 'roguelites'] },
      { id: 'souls-like', name: 'Soulslike', also: ['souls like'] },
      { id: 'metroidvania', name: 'Metroidvania' },
      { id: 'jrpg', name: 'JRPG', also: ['japanese rpg'] },
      { id: 'hack-and-slash', name: 'Hack and slash', also: ['hack n slash'] },
      { id: 'turn-based', name: 'Turn-based', also: ['turn based strategy'] },
      { id: 'rts', name: 'Real-time strategy', also: ['rts'] },
      { id: 'tower-defence', name: 'Tower defence', also: ['tower defense'] },
      { id: 'city-builder', name: 'City builder', also: ['city building'] },
      { id: 'farming', name: 'Farming' },
      { id: 'visual-novel', name: 'Visual novel', also: ['visual novels'] },
      { id: 'point-and-click', name: 'Point and click' },
      { id: 'rhythm', name: 'Rhythm' },
      { id: 'party', name: 'Party' },
    ],
  },
  {
    name: 'World and style',
    tags: [
      { id: 'open-world', name: 'Open world' },
      { id: 'survival', name: 'Survival' },
      { id: 'sandbox', name: 'Sandbox' },
      { id: 'crafting', name: 'Crafting' },
      { id: 'base-building', name: 'Base building' },
      { id: 'stealth', name: 'Stealth' },
      { id: 'story-rich', name: 'Story rich', also: ['story', 'story driven'] },
      { id: 'horror', name: 'Horror', also: ['scary'] },
      { id: 'cosy', name: 'Cosy', also: ['cozy'] },
      { id: 'sci-fi', name: 'Sci-fi', also: ['scifi', 'science fiction'] },
      { id: 'fantasy', name: 'Fantasy' },
      { id: 'cyberpunk', name: 'Cyberpunk' },
      { id: 'post-apocalyptic', name: 'Post-apocalyptic', also: ['postapocalyptic'] },
      { id: 'zombies', name: 'Zombies', also: ['zombie'] },
      { id: 'space', name: 'Space' },
      { id: 'historical', name: 'Historical', also: ['history'] },
      { id: 'anime', name: 'Anime' },
      { id: 'pixel-graphics', name: 'Pixel graphics', also: ['pixel art'] },
      { id: 'vr', name: 'VR', also: ['virtual reality'] },
      { id: 'indie', name: 'Indie' },
      { id: 'casual', name: 'Casual' },
    ],
  },
];

export const TAGS: Tag[] = TAG_GROUPS.flatMap(({ tags }) => tags);

/** The tags with these ids, in the usual order. */
export const tagsFor = (ids: string[]): Tag[] => TAGS.filter(({ id }) => ids.includes(id));

const wordsIn = (text: string) => text.toLowerCase().replace(/&/g, ' and ').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const WRITTEN = new Map(TAGS.flatMap(({ id, name, also = [] }) => [name, ...also].map((text) => [wordsIn(text).join(' '), id] as const)));
const LONGEST = Math.max(...[...WRITTEN.keys()].map((text) => text.split(' ').length));

export interface TypedTags {
  /** The ids of the tags in it. */
  tags: string[];
  /** Any other words, or empty. */
  rest: string;
}

/** Finds the tags in a search, so "co-op roguelike games" is two tags and nothing else. */
export function readTags(search: string): TypedTags {
  const words = wordsIn(search);
  const tags: string[] = [];
  const rest: string[] = [];
  for (let at = 0; at < words.length; ) {
    let length = Math.min(LONGEST, words.length - at);
    while (length && !WRITTEN.has(words.slice(at, at + length).join(' '))) length--;
    if (length) tags.push(WRITTEN.get(words.slice(at, at + length).join(' '))!);
    else rest.push(words[at]!);
    at += length || 1;
  }
  const others = tags.length ? rest.filter((word) => !['game', 'games', 'and'].includes(word)) : rest;
  return { tags: [...new Set(tags)], rest: others.join(' ') };
}
