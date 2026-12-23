import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath = process.env.CHROME_PATH || (existsSync(macChrome) ? macChrome : undefined);
// Menu and room layouts, before any racing: the start button must be reachable without scrolling.
async function checkLayouts(page) {
  const layouts = [['menu-night', 1280, 650], ['menu-mobile', 390, 844], ['menu-small', 360, 640], ['menu-landscape', 844, 390]];
  await page.click('[data-theme="night"]');
  for (const [name, width, height] of layouts) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    const box = await page.locator('#start').boundingBox();
    assert(box.y >= 0 && box.y + box.height <= height, `${name}: start button should be on screen`);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways overflow`);
    await page.screenshot({ path: `screenshots/${name}.png` });
  }
  await page.click('[data-theme="day"]');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.click('#online');
  await page.click('#room-create');
  await page.waitForSelector('#room-lobby:not([hidden])');
  assert.equal(await page.locator('#room-members li').count(), 5, 'the lobby should list all five seats');
  await page.screenshot({ path: 'screenshots/room.png' });
  await page.click('#room-close');
}
const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), headless: true, args: ['--use-angle=metal', '--enable-webgl', '--no-sandbox'] });
try{
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE ERROR',e.message);});page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.text().startsWith('AUTODRIVE'))console.log(m.text());});
 const snapshot=()=>page.evaluate(()=>window.__chairGame.snapshot());
 await page.goto('http://127.0.0.1:5173',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__chairGame?.snapshot().modelLoaded,null,{timeout:30000});await page.waitForTimeout(1000);assert.equal((await snapshot()).state,'menu');await page.screenshot({path:'screenshots/menu.png'});
 await checkLayouts(page);
 // Keep headless rendering small while checking input. The saved menu uses full resolution.
 await page.evaluate(()=>{window.__chairGame.renderer.setSize(960,600,false);window.__chairGame.renderer.shadowMap.enabled=false;});await page.click('#start');await page.waitForFunction(()=>window.__chairGame.snapshot().state==='racing',null,{timeout:90000});await page.keyboard.down('KeyW');await page.waitForTimeout(2000);let s=await snapshot();assert(s.speed>3,'W should accelerate');assert(s.progress>.01,'chair should move down the street');await page.screenshot({path:'screenshots/race.png'});
 await page.keyboard.down('KeyJ');await page.keyboard.down('KeyA');await page.waitForTimeout(600);await page.keyboard.up('KeyA');await page.keyboard.up('KeyJ');await page.keyboard.up('KeyW');s=await snapshot();assert(s.boost>0,'drifting should charge boost');assert(s.score>0,'drifting should score');
 await page.click('#pause');const paused=await snapshot();assert.equal(paused.state,'paused');await page.waitForTimeout(300);assert.equal((await snapshot()).elapsed,paused.elapsed,'pause should stop the race timer');await page.click('#resume');await page.keyboard.press('KeyR');await page.waitForTimeout(50);assert((await snapshot()).speed<1,'recovery should stop the chair');await page.keyboard.press('Escape');await page.click('#restart');s=await snapshot();assert.equal(s.state,'countdown');assert.equal(s.lap,0);assert.equal(s.score,0);assert.equal(s.elapsed,0);
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(350);await page.screenshot({path:'screenshots/mobile.png'});assert(await page.locator('.touch-controls').isVisible(),'mobile controls should be visible');await page.locator('[data-key="KeyJ"]').dispatchEvent('pointerdown',{pointerId:1});await page.locator('[data-key="KeyJ"]').dispatchEvent('pointerup',{pointerId:1});
 await page.setViewportSize({width:1000,height:700});await page.evaluate(()=>{window.__chairGame.renderer.setSize(500,350,false);window.__chairGame.renderer.shadowMap.enabled=false;});await page.waitForFunction(()=>window.__chairGame.snapshot().state==='racing',null,{timeout:90000});
 // Drive three complete laps via the same keyboard events as a player, using only
 // the read-only route and telemetry. Never change internal position or lap state.
 await page.evaluate(()=>new Promise((resolve,reject)=>{let lastLap=-1;const held=new Set();const set=(code,on)=>{if(held.has(code)===on)return;on?held.add(code):held.delete(code);window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,bubbles:true}));};const timeout=setTimeout(()=>{clearInterval(loop);reject(new Error('Autodrive timed out'));},160000);const loop=setInterval(()=>{const g=window.__chairGame,s=g.snapshot();if(s.state==='finished'){for(const k of held)set(k,false);clearInterval(loop);clearTimeout(timeout);resolve(s);return;}if(s.state!=='racing')return;if(s.lap!==lastLap){console.log('AUTODRIVE lap '+s.lap+' / time '+s.elapsed.toFixed(1));lastLap=s.lap;}if(s.elapsed>140){clearInterval(loop);clearTimeout(timeout);reject(new Error('Autodrive did not complete the circuit'));return;}const target=g.route[(Math.round(s.progress*400)+10)%400];const desired=Math.atan2(target[0]-s.position[0],target[2]-s.position[2]);const diff=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw));set('KeyW',true);set('KeyA',diff>.055);set('KeyD',diff<-.055);},30);}));
 s=await snapshot();assert.equal(s.lap,3);assert(await page.locator('#finish').isVisible());assert(s.elapsed>20);await page.evaluate(()=>window.__chairGame.renderer.setSize(1000,700,false));await page.screenshot({path:'screenshots/finish.png'});await page.click('#again');assert.equal((await snapshot()).state,'countdown');assert.equal((await snapshot()).lap,0);await page.click('#pause');await page.click('#quit');assert.equal((await snapshot()).state,'menu','quit should return to the home screen');assert(await page.locator('#start').isVisible());assert(await page.locator('#hud').isHidden());assert.deepEqual(errors,[]);console.log('PASS: model, acceleration, drift, pause, recovery, restart, mobile controls, three full laps, finish, replay.');console.log('Finish telemetry:',s);
 // A real touch phone held sideways is wider than 800px and still needs its controls.
 const phone=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true});const touch=await phone.newPage();await touch.goto('http://127.0.0.1:5173',{waitUntil:'domcontentloaded'});await touch.waitForFunction(()=>window.__chairGame?.snapshot().modelLoaded,null,{timeout:30000});await touch.click('#start');await touch.waitForTimeout(400);assert(await touch.locator('.touch-controls').isVisible(),'landscape phones should get touch controls');await touch.screenshot({path:'screenshots/mobile-landscape.png'});await phone.close();
}finally{await browser.close();}
