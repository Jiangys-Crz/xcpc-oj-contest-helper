import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pollWhileVisible} from '../components/polling';

class Tab extends EventTarget {
  visibilityState:DocumentVisibilityState='visible';

  change(state:DocumentVisibilityState) {
    this.visibilityState=state;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}

test('polling waits for slow responses before starting a new interval',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const tab=new Tab();
  let calls=0;
  let finish:()=>void=()=>{};
  const stop=pollWhileVisible(5000,()=>{
    calls++;
    return new Promise<void>(resolve=>{finish=resolve;});
  },tab);
  t.mock.timers.tick(5000);
  assert.equal(calls,1);
  t.mock.timers.tick(60000);
  assert.equal(calls,1);
  finish();
  await Promise.resolve();
  t.mock.timers.tick(4999);
  assert.equal(calls,1);
  t.mock.timers.tick(1);
  assert.equal(calls,2);
  stop();
  finish();
  await Promise.resolve();
  t.mock.timers.tick(60000);
  assert.equal(calls,2);
});

test('hidden pages stop polling and refresh immediately when shown',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const tab=new Tab();
  let calls=0;
  const stop=pollWhileVisible(5000,async()=>{calls++;},tab);
  tab.change('hidden');
  t.mock.timers.tick(60000);
  assert.equal(calls,0);
  tab.change('visible');
  assert.equal(calls,1);
  await Promise.resolve();
  t.mock.timers.tick(5000);
  assert.equal(calls,2);
  stop();
  tab.change('hidden');
  tab.change('visible');
  t.mock.timers.tick(60000);
  assert.equal(calls,2);
});
