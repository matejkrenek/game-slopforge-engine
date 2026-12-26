// What a weapon can say. Hands, particles, sound and the journal of steps listen to these and to nothing else.
// Every event has: name, t (s of the weapon's own time), speed (mm/s, 0 = no movement), force (0 to 1, how strong it was compared with a shot or a full stroke).
// Steps of the player also have precision (0 to 1). Values that change all the time, such as friction of the slide, are read from weapon.feel()
export const EVENTS = {
  // trigger
  'trigger-touch': 'Finger on the trigger, its safety goes in',
  'trigger-wall': 'The slack is taken up, the pull gets heavy',
  'sear-break': 'The striker is let go',
  'sear-catch': 'The sear caught the open bolt and holds it back until the next pull. byHand',
  'trigger-dead': 'Pulled all the way and nothing was let go: the slide is open or the striker is down already. on = open, uncocked',
  'trigger-reset': 'Click on the way back, the next shot is possible',
  'trigger-free': 'Finger off the trigger',
  // shot
  'fire': 'The primer was hit and the round went off. shot = number of the shot, last = the magazine is empty now',
  'dry-fire': 'The striker fell and nothing went off. on = empty, case',
  'bullet-exit': 'The bullet left the barrel. speed = its speed',
  // around the weapon, sent by 3d/firearm.js. at = [x, y, z] in m, distance from the eyes in m, pan = side from -1 to 1
  'case-hit': 'An ejected case or round hit something. surface, n = which hit of the same case it is',
  'case-rest': 'It rolled to a stop and lies. surface',
  'bullet-hit': 'The bullet hit something, paper lets it go on. surface',
  // slide
  'slide-grab': 'A hand took the slide. x',
  'slide-let': 'The hand let the slide go. x',
  'barrel-unlock': 'The barrel dropped, the slide goes on alone',
  'round-extract': 'The extractor pulls out what was in the chamber. round',
  'eject': 'A case or a live round flies out to the right. round, live',
  'slide-rear': 'The slide hit the end of its way',
  'slide-catch': 'The slide stop holds the slide open. byHand',
  'slide-drop': 'The slide stop let the slide go',
  'round-strip': 'The slide took the top round from the magazine. left = rounds that stay in it',
  'round-chamber': 'The round is in the chamber. fresh = it came from the magazine',
  'barrel-lock': 'The barrel rose and locked',
  'slide-front': 'The slide hit the front. fed = it brought a round, byHand',
  'slide-stuck': 'The slide stayed partly open, not enough speed to push the round in. x',
  'striker-set': 'The striker was caught, half cocked',
  // revolver
  'cylinder-start': 'The trigger or the hammer begins to turn the cylinder',
  'cylinder-lock': 'The next chamber is behind the barrel and the cylinder is locked',
  'hammer-cock': 'A thumb cocked the hammer, the next pull is short and light',
  'hammer-down': 'A thumb let the hammer down without a shot',
  'cylinder-latch': 'The thumb pushed the latch, the cylinder is free to swing out',
  'cylinder-out': 'The cylinder left the frame',
  'cylinder-open': 'The cylinder is out all the way',
  'cylinder-tick': 'It turns by itself and one more chamber went by',
  'cylinder-shut': 'The cylinder locked in the frame. rounds, full',
  'rod-end': 'The ejector rod is pushed in all the way',
  'rounds-out': 'Everything that was in the chambers falls out. out = [{ round, i = number of the chamber }], count, live = some were not fired',
  'rod-back': 'The spring brought the ejector rod back',
  'loader-start': 'The bullets of a speedloader found the chambers',
  'loader-seat': 'The rounds are in as deep as the loader lets them',
  'rounds-in': 'The loader let its rounds go into the chambers. count, full',
  // magazine in the weapon
  'magazine-start': 'The magazine is at the mouth of the grip. rounds',
  'magazine-seat': 'The magazine clicked in. rounds, full',
  'magazine-loose': 'Let go before the click, it holds only by friction',
  'magazine-release': 'The catch let the magazine go. rounds',
  'magazine-slip': 'A magazine that never clicked in fell out',
  'magazine-out': 'The magazine left the grip. magazine, byHand. part = something else than the magazine fell, such as an empty speedloader',
  // belt
  'lid-open': 'The feed cover is up',
  'lid-shut': 'The feed cover was slammed shut. laid = 1 when a belt lies under it',
  'belt-laid': 'The end of the belt lies in the weapon. rounds',
  // rounds in a magazine out of the weapon
  'round-offer': 'A round lies on the follower. count = rounds already in',
  'round-press': 'The round is pressed deep enough to go under the lips. count',
  'round-in': 'The round is under the lips. count, full',
  'round-slip': 'Let go too early, the round jumped out. count',
  'round-out': 'The top round was pushed out. round, count',
  // taking apart
  'takedown-open': 'The slide lock is down, the slide can go forward, or the lever is turned and frees its unit. x',
  'takedown-close': 'The slide lock jumped back up, or the lever is turned back',
  'slide-off': 'The slide left the rails',
  'slide-start': 'The slide is at the front of the rails, on its way back',
  'slide-on': 'The slide is on the frame',
  'part-off': 'A part was taken out. part',
  'part-on': 'A part was put in. part',
  'function-check': 'After putting it together the slide was cycled and the trigger works',
  'refused': 'It does not go now. what, why'
};

export function createBus() {
  const all = new Set();
  return {
    on(fn) { all.add(fn); return () => all.delete(fn); },
    emit(name, data) { const e = { name, speed: 0, force: 0, ...data }; for (const fn of all) fn(e); return e; }
  };
}
