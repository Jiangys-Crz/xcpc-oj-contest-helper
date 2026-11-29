'use client';
import {useEffect,useState} from 'react';

const MAX_TIMEOUT_MS=2_147_483_647;

export function useServerClock(serverNow:string|undefined,nextUpdate:(now:number)=>number) {
  const serverTime=serverNow?Date.parse(serverNow):NaN;
  const [clock,setClock]=useState(()=>({serverTime,now:Number.isFinite(serverTime)?serverTime:Date.now()}));

  useEffect(()=>{
    const offset=Number.isFinite(serverTime)?serverTime-Date.now():0;
    let timer:ReturnType<typeof setTimeout>|undefined;

    function update() {
      clearTimeout(timer);
      const time=Date.now()+offset;
      setClock(previous=>previous.now===time&&Object.is(previous.serverTime,serverTime)?previous:{serverTime,now:time});
      const next=nextUpdate(time);
      if(document.visibilityState==='visible'&&Number.isFinite(next)) {
        timer=setTimeout(update,Math.max(1,Math.min(next-time,MAX_TIMEOUT_MS)));
      }
    }

    function visibilityChanged() {
      if(document.visibilityState==='visible')update();
      else clearTimeout(timer);
    }

    update();
    document.addEventListener('visibilitychange',visibilityChanged);
    return ()=>{
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',visibilityChanged);
    };
  },[serverTime,nextUpdate]);

  return Number.isFinite(serverTime)&&clock.serverTime!==serverTime?serverTime:clock.now;
}
