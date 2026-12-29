// pinch-zoom.test.mjs — looking closely at a page in the viewer (app/scanner/pinch-zoom.js): where the page goes under two
// fingers, and what the slider under it (zoom-slider.js) makes of a size. The touches themselves are tried in the apps (tools/phone-test.mjs, ios/App/AppTests/ScannerTest.swift).  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withinReach, movedTo, spreading, leaping } from '../../app/scanner/pinch-zoom.js';
import { shareOf, scaleAt, inWords } from '../../app/scanner/zoom-slider.js';

const page = { width: 360, height: 480 }, holder = { width: 360, height: 620 };
// Which spot of the paper (pixels of the whole page, from its middle) lies at a place of the holder.
const paperAt = (view, place) => ({ x: (place.x - view.x) / view.scale, y: (place.y - view.y) / view.scale });

test('what lies between the fingers stays there, however far they spread and wherever they go', () => {
  const view = { scale: 1.5, x: 40, y: -25 }, from = { x: 70, y: -110 }, to = { x: 20, y: 35 };
  const after = movedTo(view, from, to, 4);
  assert.equal(after.scale, 4);
  const before = paperAt(view, from), now = paperAt(after, to);
  assert.ok(Math.abs(before.x - now.x) < 1e-9 && Math.abs(before.y - now.y) < 1e-9);
});

test('a page larger than its holder never leaves bare ground beside it', () => {
  assert.deepEqual(withinReach({ scale: 3, x: 900, y: -900 }, page, holder), { scale: 3, x: 360, y: -410 });
  assert.deepEqual(withinReach({ scale: 3, x: -12, y: 34 }, page, holder), { scale: 3, x: -12, y: 34 });
});

test('a page smaller than its holder lies in the middle', () => {
  // (a little larger than the whole page: wider than the holder, but not yet as tall)
  assert.deepEqual(withinReach({ scale: 1.2, x: 100, y: 100 }, page, holder), { scale: 1.2, x: 36, y: 0 });
  assert.deepEqual(withinReach({ scale: 0.8, x: 50, y: 50 }, page, holder), { scale: 0.8, x: 0, y: 0 });
});

test('the slider goes as far from 1 to 2 as from 2 to 4, and ends at the whole page and the largest', () => {
  assert.ok(Math.abs((shareOf(4, 5) - shareOf(2, 5)) - shareOf(2, 5)) < 1e-9);
  assert.equal(shareOf(1, 5), 0);
  assert.equal(shareOf(5, 5), 1);
  // (pinched a little smaller than the whole page, it stays at its end)
  assert.equal(shareOf(0.8, 5), 0);
  for (const scale of [1, 1.7, 2.5, 5]) assert.ok(Math.abs(scaleAt(shareOf(scale, 5), 5) - scale) < 1e-9);
});

test('its number has one place after the point, or none', () => {
  assert.deepEqual([1, 1.04, 2.5, 3.333, 5].map(inWords), ['1', '1', '2.5', '3.3', '5']);
});

// Two fingers that only moved the page, read frame by frame from Sean's recordings of the Pixel 6 (Dec 28 and 29, 2026): when
// (milliseconds), how much farther apart than they began (thousandths, as a logarithm), and the way of the middle between them (pixels).
const MOVEMENTS = {
  'one way, trembling': '0,0,0,0 19,6,2,-1 30,7,7,-2 43,17,12,-4 52,23,16,-6 63,33,23,-9 74,37,30,-11 86,44,35,-14 96,66,43,-18 108,66,49,-21 119,67,56,-24 130,62,62,-26 141,68,70,-28 152,61,75,-29 163,64,80,-31 176,64,86,-32 185,69,91,-34 197,59,98,-35 207,75,103,-37 219,64,109,-38 230,53,114,-39 241,61,119,-40 252,64,123,-42 262,56,127,-43 274,51,131,-45 286,40,134,-46 299,40,137,-47 310,45,141,-48 319,45,144,-49 330,40,147,-50 341,29,151,-52 354,35,153,-53 363,35,156,-55 375,33,158,-56 385,33,161,-57 397,36,164,-58 408,44,167,-58 418,54,169,-60 431,55,172,-61 440,50,175,-62 452,56,176,-63 463,34,180,-64 474,23,183,-65 485,26,185,-65 496,19,188,-66 507,21,189,-67 519,18,190,-67 530,14,190,-67 586,13,190,-68 610,14,190,-67 618,14,190,-67 630,17,190,-67 641,17,190,-67 652,7,191,-67',
  'to and fro': '0,0,0,0 23,0,6,-2 45,0,20,-7 67,0,40,-15 89,0,61,-25 113,0,79,-32 133,0,91,-36 155,0,103,-40 178,0,110,-42 200,0,121,-45 222,0,124,-46 244,0,125,-47 366,0,124,-47 390,0,124,-46 411,0,121,-46 433,0,113,-44 458,0,102,-42 477,0,89,-41 500,0,74,-38 522,0,57,-34 544,0,43,-31 568,0,33,-27 590,0,23,-25 613,0,18,-23 644,0,18,-23 678,0,18,-23 699,0,20,-24 722,0,27,-27 744,0,42,-33 767,0,61,-40 789,0,81,-46 810,0,99,-52 833,1,116,-57 855,0,134,-61 879,1,147,-65 899,1,154,-65 923,0,155,-65 955,0,154,-64 977,0,152,-62 999,0,142,-59 1021,0,125,-54 1044,0,97,-47 1066,0,63,-36 1088,1,34,-26 1110,2,10,-17 1132,17,-6,-10 1155,26,-14,-7 1176,31,-12,-8 1199,39,-11,-9 1222,69,-3,-12 1243,103,11,-17 1266,133,33,-25 1287,144,62,-34 1310,146,89,-42 1332,141,112,-49 1355,136,132,-54 1376,133,148,-58 1399,127,161,-61 1421,118,168,-63 1454,109,169,-62 1478,106,166,-61 1498,107,164,-60 1521,92,156,-58 1543,67,139,-54 1566,51,112,-48 1588,33,86,-40 1610,27,66,-33 1631,28,51,-28 1654,34,45,-25 1677,43,45,-25 1698,44,46,-25 1721,64,50,-27 1742,87,63,-32 1765,99,83,-39 1788,100,110,-47 1809,103,130,-53 1832,101,144,-58 1855,97,149,-59 1910,92,148,-58 1932,91,148,-56 1953,91,145,-53 1976,86,134,-47 1999,76,119,-39 2020,61,101,-32 2042,53,85,-27 2068,52,69,-24 2087,48,56,-22 2109,48,49,-23 2131,47,48,-25 2153,49,49,-27 2176,64,53,-30 2197,97,60,-39 2220,121,72,-50 2243,137,90,-64 2264,140,108,-77 2286,141,126,-87 2309,139,140,-95 2331,137,154,-101 2353,129,162,-103 2376,114,174,-105 2397,104,177,-105 2419,95,178,-104 2442,90,179,-104 2465,86,179,-103 2486,89,176,-100 2509,80,166,-95 2531,47,154,-89 2553,9,132,-80 2575,-30,101,-69 2598,-24,72,-57 2620,-19,54,-50 2641,2,45,-47 2663,16,41,-47 2687,24,42,-48 2708,58,51,-53 2730,88,61,-59 2753,134,78,-69 2775,144,96,-78 2797,142,114,-87 2819,137,129,-93 2842,133,142,-98 2863,127,154,-101 2886,117,160,-103 2907,107,162,-103 2931,97,162,-102 2963,93,161,-99 2986,89,156,-96 3008,80,143,-91 3032,55,124,-84 3052,26,106,-75 3075,22,91,-69 3097,22,80,-64 3119,25,76,-63 3142,26,77,-64 3166,41,84,-67 3186,74,92,-71 3207,116,105,-76 3230,144,123,-83 3252,144,140,-87 3275,142,155,-90 3296,127,172,-93 3318,124,179,-94 3341,114,183,-95 3363,109,184,-95 3385,107,184,-94 3408,106,184,-94 3430,104,182,-93 3452,100,178,-91 3474,87,175,-89 3497,75,164,-87 3519,64,152,-83 3541,51,138,-78 3563,44,129,-74 3585,39,124,-72 3630,41,123,-73 3651,42,123,-76 3674,58,127,-78 3697,81,135,-82 3718,94,144,-85 3741,102,156,-89 3763,101,169,-92 3786,98,178,-95 3807,96,181,-96 3862,91,180,-95 3885,85,179,-94',
  'off at once, as they come down': '0,0,4,-1 23,1,6,-1 47,38,14,-3 69,95,22,-3 91,127,40,-4 111,151,66,-5 134,160,94,-8 158,164,118,-12 177,165,139,-15 200,163,159,-18 222,158,176,-20 244,155,191,-21 266,146,206,-21 289,139,215,-21 310,130,220,-20 344,118,221,-19 366,114,221,-19 388,113,221,-18 411,117,219,-17 433,107,216,-15 455,82,208,-12 478,73,195,-8 499,64,174,-4 521,40,151,5 544,34,132,12 566,34,112,20 588,34,95,26 610,33,85,30 632,36,84,31 654,36,85,30 677,40,86,28 699,60,90,26 721,97,104,19 743,109,121,12 766,111,137,5 788,110,147,1 810,110,157,-3 832,111,162,-5 854,105,165,-6 878,99,166,-6 921,90,165,-5 943,89,165,-5 966,91,163,-4 988,93,157,-3 1010,89,146,0 1032,77,133,4 1054,66,118,9 1076,61,104,16 1098,56,93,23 1120,60,90,26 1143,69,90,26 1165,75,91,25 1188,86,96,23 1210,109,106,20 1232,121,120,16 1254,128,137,11 1277,129,153,6 1298,128,166,2 1321,126,174,-1 1343,112,183,-1 1367,99,184,0 1388,94,185,0 1432,88,185,1 1469,88,185,1',
};
const movement = (words) => words.split(' ').map((one) => one.split(',').map(Number)).map(([time, more, x, y]) => ({ time, more: Math.exp(more / 1000), x, y }));
const AT = { x: 0, y: 0 };

for (const [name, words] of Object.entries(MOVEMENTS)) test(`fingers that only move the page leave its size alone: ${name}`, () => {
  for (const began of [90, 150, 260]) {
    const larger = spreading({ at: AT, apart: began }, 0), sizes = movement(words).slice(1).map(({ time, more, x, y }) => larger({ at: { x, y }, apart: began * more }, time));
    assert.ok(sizes.every((size) => size === 1), `${began} pixels apart: ${Math.min(...sizes)} to ${Math.max(...sizes)}`);
  }
});

// Fingers that go from one distance to another in so many seconds, 90 frames each, trembling. anchored: one of them stays where it is, so that
// the middle between them moves too; along: pixels that both go meanwhile.
function pinched(from, to, seconds, { anchored = false, along = 0, larger = spreading({ at: AT, apart: from }, 0), start = 0 } = {}) {
  const sizes = [], frames = Math.round(90 * seconds);
  for (let k = 1; k <= frames; k++) {
    const apart = from * (to / from) ** (k / frames) + (k % 2 ? 0.6 : -0.6), at = { x: along * k / frames + (k % 3 ? 0.3 : -0.3), y: anchored ? (apart - from) / 2 : 0 };
    sizes.push(larger({ at, apart }, start + k * 1000 / 90));
  }
  return { sizes, larger, end: start + frames * 1000 / 90 };
}

test('fingers that spread or close change the size, without a jump: quickly, slowly, with the thumb held still, and moving the page as well', () => {
  const ways = [[0.4, {}], [0.8, {}], [3, {}], [6, {}], [0.8, { anchored: true }], [3, { anchored: true }], [0.8, { along: 80 }]];
  for (const [seconds, how] of ways) for (const [from, to] of [[120, 360], [360, 120]]) {
    const { sizes } = pinched(from, to, seconds, how), last = sizes.at(-1), wanted = to / from, words = `${from} to ${to} in ${seconds} s ${JSON.stringify(how)}`;
    assert.ok(to > from ? last > 0.78 * wanted && last <= wanted : last < wanted / 0.78 && last >= wanted, `${words}: ${last}`);
    for (let k = 1; k < sizes.length; k++) assert.ok(Math.abs(Math.log(sizes[k] / sizes[k - 1])) < 1.7 * Math.log(3) / (90 * seconds) + 0.004, `${words}, frame ${k}: ${sizes[k - 1]} to ${sizes[k]}`);
  }
});

test('spread first and then moved on, the page keeps the size it was given', () => {
  const { larger, sizes, end } = pinched(120, 300, 0.6), moved = movement(MOVEMENTS['to and fro']).slice(1).map(({ time, more, x, y }) => larger({ at: { x, y }, apart: 300 * more }, end + time));
  const rests = moved.slice(20);
  assert.ok(sizes.at(-1) > 2 && rests.every((size) => size === rests[0]), `${Math.min(...rests)} to ${Math.max(...rests)}`);
});

test('fingers close together must move some pixels before the size follows', () => {
  const larger = spreading({ at: AT, apart: 40 }, 0);
  assert.equal(larger({ at: AT, apart: 50 }, 10), 1);
  assert.ok(larger({ at: AT, apart: 90 }, 60) > 1.1);
});

test('one report of the fingers that can’t be is passed over, and a leap that stays is not', () => {
  const leaps = leaping(200);
  assert.deepEqual([204, 90, 207, 215].map(leaps), [false, true, false, false], 'there and back');
  assert.deepEqual([120, 122, 125].map(leaps), [true, false, false], 'it stays');
  assert.deepEqual([60, 240, 238].map(leaps), [true, false, false], 'two in a row');
});
