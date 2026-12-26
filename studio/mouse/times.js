// Times of the intro of RATOS Games, both the picture and the sound follow them. Nothing else is here, so that sounds do not need three.js
// When things happen, in s
export const T = { stop: 0.8, whistle: 1.45, up: 1.75, crash: 2.35, knock: [3.0, 3.22], lift: 3.45, aha: 4.35, hop: 4.7, down: 5.1, jump: 5.5, bite: 5.75, pop: 6.7, sit: 6.95, gulp: 7.95, full: 8.3, burp: 8.75, away: 9, top: 10, oops: 10.3 };
export const LONG = 12.3, FIRE = Array.from({ length: 10 }, (_, i) => T.burp + 0.06 + i * 0.07), FLIGHT = 0.5;   // letters leave the mouth, how long they fly
const ORDER = [9, 4, 8, 3, 7, 2, 6, 1, 5, 0];   // from the far end, so that the mouse is gone when the near ones come
export const LANDS = ORDER.reduce((all, letter, i) => { all[letter] = FIRE[i] + FLIGHT; return all; }, []);
