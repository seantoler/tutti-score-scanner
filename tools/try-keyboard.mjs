// Tries the New piece form's keyboard on an Android emulator: node tools/try-keyboard.mjs app.apk
import { execSync } from 'node:child_process';
const apk = process.argv[2], ID = 'io.github.seantoler.tuttiscorescanner.test';
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return (e.stdout || '') + (e.stderr || ''); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
sh(`adb uninstall ${ID}`); console.log(apk, sh(`adb install -r ${apk}`).trim().split('\n').pop());
sh('adb shell settings put secure show_ime_with_hard_keyboard 1');
sh(`adb shell am start -W -n ${ID}/io.github.seantoler.tuttiscorescanner.MainActivity`); await wait(12000);
const pid = sh(`adb shell pidof ${ID}`).trim(); sh(`adb forward tcp:9333 localabstract:webview_devtools_remote_${pid}`);
console.log((await (await fetch('http://127.0.0.1:9333/json/version')).json()).Browser);
const page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((p) => p.type === 'page');
const socket = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { socket.onopen = r; });
let n = 0; const run = (expression) => new Promise((resolve) => { const id = ++n; const h = (m) => { const d = JSON.parse(m.data); if (d.id === id) { socket.removeEventListener('message', h); resolve(d.result.result?.value ?? JSON.stringify(d.result)); } }; socket.addEventListener('message', h); socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); });
await run(`location.hash = '#/new'`); await wait(2500);
console.log('page', await run(`location.href + ' ' + document.querySelectorAll('.scanner-piece-form input').length + ' boxes, coarse ' + matchMedia('(pointer: coarse)').matches`));
await run(`window.seen = []; const t0 = performance.now(); const say = (w) => seen.push(Math.round(performance.now() - t0) + ' ' + w + ' vv ' + Math.round(visualViewport.height) + ' win ' + innerHeight); say('start'); visualViewport.addEventListener('resize', () => say('resize')); document.addEventListener('focusin', () => say('focusin')); document.addEventListener('focusout', () => say('focusout')); 1`);
const density = Number(await run('devicePixelRatio'));
const shown = () => /mInputShown=true/.test(sh('adb shell dumpsys input_method'));
const state = async (what) => console.log(what, '| keyboard shown', shown(), '| box focused', await run(`document.activeElement.tagName === 'INPUT'`), '| buttons', await run(`getComputedStyle(document.querySelector('.scanner-bottom-bar')).display`), '| title', await run(`JSON.stringify(document.querySelector('.scanner-piece-form input').value)`));
const top = Number((/statusBars.*?frame=\[0,0\]\[\d+,(\d+)\]/.exec(sh('adb shell dumpsys window')) || [0, 0])[1]);
const box = JSON.parse(await run(`(() => { const r = document.querySelector('.scanner-piece-form input').getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2, innerHeight, screen.height]); })()`));
console.log('box', box, 'density', density, 'status bar', top);
const offset = box[2] * density > box[3] * density - 10 ? 0 : top;   // (the page starts below the status bar unless it fills the screen)
sh(`adb shell input tap ${Math.round(box[0] * density)} ${Math.round(box[1] * density + offset)}`);
await wait(800); await state('0.8 s after the tap'); await wait(3000); await state('4 s after the tap');
sh('adb shell input text Hello'); await wait(1000); await state('typed Hello');
if (shown()) { sh('adb shell input keyevent KEYCODE_BACK'); await wait(2000); await state('after Back'); }
console.log(JSON.parse(await run('JSON.stringify(seen)')).join('\n'));
sh(`adb exec-out screencap -p > ${apk.replace(/\W/g, '-')}.png`);
socket.close();
