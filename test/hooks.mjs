// Resolve the 'discord.js' specifier to the offline stub used in tests.
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'discord.js') {
    return { url: new URL('./fake-discord.mjs', import.meta.url).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
