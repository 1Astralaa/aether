/**
 * Where to put a game so that it moves one place up or down, as the engine counts it: among the games there without it.
 * `shown` can be missing some of `all`, such as hidden games, and those are passed over. Null if it's already at that end.
 */
export function placeBeside(all: string[], shown: string[], id: string, by: 1 | -1): number | null {
  const at = shown.indexOf(id);
  const neighbour = shown[at + by];
  // Without the game itself, one after it moves up by one. So its own number is the right one both ways.
  return at < 0 || neighbour === undefined ? null : all.indexOf(neighbour);
}
