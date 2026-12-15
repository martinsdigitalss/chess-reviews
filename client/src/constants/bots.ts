/**
 * Bot roster. Each bot has a display name, an Elo rating and the Stockfish
 * settings used to approximate that strength in the browser.
 */
export interface BotProfile {
  id: string;
  name: string;
  /** Displayed Elo rating (the strongest bot is Stockfish at 3200). */
  elo: number;
  /** Short tagline shown in the roster. */
  title: string;
  /** Stockfish Skill Level (0-20). */
  skill: number;
  /** Search depth used for the bot's moves. */
  depth: number;
  /** Probability (0-1) of playing a random legal move instead of searching. */
  randomChance: number;
  /** Accent color for the bot's avatar chip. */
  color: string;
  /** Initials shown in the avatar chip. */
  initials: string;
}

export const BOTS: BotProfile[] = [
  {
    id: 'martin',
    name: 'Martin',
    elo: 250,
    title: 'Beginner classic',
    skill: 0,
    depth: 1,
    randomChance: 0.55,
    color: '#8a9a7b',
    initials: 'M',
  },
  {
    id: 'mrbeast',
    name: 'MrBeast',
    elo: 1300,
    title: 'Intermediate favorite',
    skill: 4,
    depth: 4,
    randomChance: 0.1,
    color: '#3f8cff',
    initials: 'MB',
  },
  {
    id: 'martins',
    name: 'Martins',
    elo: 1500,
    title: 'Advanced',
    skill: 8,
    depth: 6,
    randomChance: 0.03,
    color: '#81b64c',
    initials: 'Ms',
  },
  {
    id: 'thermilare',
    name: 'Thermilare',
    elo: 2200,
    title: 'Master-level bot',
    skill: 13,
    depth: 9,
    randomChance: 0,
    color: '#f0c15c',
    initials: 'T',
  },
  {
    id: 'magnusbot',
    name: 'MagnusBot',
    elo: 2800,
    title: 'Super-GM',
    skill: 17,
    depth: 11,
    randomChance: 0,
    color: '#c08cff',
    initials: 'Mg',
  },
  {
    id: 'mittens',
    name: 'Mittens',
    elo: 3000,
    title: 'Tactical monster',
    skill: 19,
    depth: 13,
    randomChance: 0,
    color: '#ff8fb1',
    initials: 'Mt',
  },
  {
    id: 'stockfish',
    name: 'Stockfish',
    elo: 3200,
    title: 'Strongest bot',
    skill: 20,
    depth: 15,
    randomChance: 0,
    color: '#1baca6',
    initials: 'SF',
  },
];

export const DEFAULT_BOT_ID = 'mrbeast';
export const STRONGEST_BOT_ID = 'stockfish';

export function getBot(id: string): BotProfile {
  return BOTS.find((bot) => bot.id === id) ?? BOTS[1];
}

/** e.g. "Stockfish — 3200 Elo" */
export function botLabel(bot: BotProfile): string {
  return `${bot.name} — ${bot.elo} Elo`;
}
