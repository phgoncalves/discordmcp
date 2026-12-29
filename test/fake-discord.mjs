// Offline stand-in for the parts of discord.js that src/index.ts uses.
// Loaded only by test/hooks.mjs during tests; never talks to Discord.
import { EventEmitter } from 'node:events';
import { appendFileSync } from 'node:fs';

class Collection extends Map {
  filter(fn) {
    const out = new Collection();
    for (const [k, v] of this) if (fn(v, k, this)) out.set(k, v);
    return out;
  }
  map(fn) {
    return [...this.values()].map((v, i) => fn(v, i, this));
  }
  first() {
    return this.values().next().value;
  }
}

export const GatewayIntentBits = { Guilds: 1, GuildMessages: 512, MessageContent: 32768 };

export class TextChannel {
  constructor(id, name, guild) {
    this.id = id;
    this.name = name;
    this.guild = guild;
    this.messages = {
      fetch: async ({ limit }) => {
        const all = [...messageFixtures[id] ?? []];
        return new Collection(all.slice(0, limit).map((m) => [m.id, m]));
      },
    };
  }
  async send(content) {
    const id = `sent-${this.id}-${Date.now()}`;
    if (process.env.FAKE_DISCORD_LOG) {
      appendFileSync(
        process.env.FAKE_DISCORD_LOG,
        JSON.stringify({ channelId: this.id, guild: this.guild.name, content }) + '\n',
      );
    }
    return { id };
  }
}

const messageFixtures = {};

const onlyOneGuild = process.env.FAKE_GUILDS === 'one';

const alpha = { id: '1000000000000000001', name: 'Alpha' };
const beta = { id: '1000000000000000002', name: 'Beta' };

function makeGuild(spec) {
  const guild = { id: spec.id, name: spec.name, channels: { cache: new Collection() } };
  return guild;
}

const guildA = makeGuild(alpha);
const guildB = makeGuild(beta);

const channelSpecs = [
  ['1000000000000000011', 'general', guildA],
  ['1000000000000000021', 'general', guildB],
  ['1000000000000000022', 'random', guildB],
];

for (const [id, name, guild] of channelSpecs) {
  const ch = new TextChannel(id, name, guild);
  guild.channels.cache.set(id, ch);
  messageFixtures[id] = [
    { id: `${id}-m1`, author: { tag: `alice@${guild.name}` }, content: `hello from ${guild.name}/${name}`, createdAt: new Date('2025-01-01T00:00:00Z') },
    { id: `${id}-m2`, author: { tag: `bob@${guild.name}` }, content: 'second', createdAt: new Date('2025-01-01T00:01:00Z') },
  ];
}

const guildsOfBot = onlyOneGuild ? [guildA] : [guildA, guildB];

export class Client extends EventEmitter {
  constructor(options) {
    super();
    this.options = options;
    const guildCache = new Collection(guildsOfBot.map((g) => [g.id, g]));
    const channelCache = new Collection();
    for (const g of guildsOfBot) for (const [id, ch] of g.channels.cache) channelCache.set(id, ch);
    this.guilds = {
      cache: guildCache,
      fetch: async (id) => {
        const g = guildCache.get(id);
        if (!g) throw new Error('Unknown Guild');
        return g;
      },
    };
    this.channels = {
      fetch: async (id) => {
        const c = channelCache.get(id);
        if (!c) throw new Error('Unknown Channel');
        return c;
      },
    };
  }
  async login(token) {
    if (!token) throw new Error('missing token');
    queueMicrotask(() => this.emit('ready'));
    return token;
  }
}
