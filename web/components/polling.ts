export function pollWhileVisible(interval:number,load:()=>Promise<void>,visibility:Pick<Document,'visibilityState'|'addEventListener'|'removeEventListener'>=document) {
  let timer:ReturnType<typeof setTimeout>|undefined;
  let running=false;
  let stopped=false;

  function schedule() {
    if(stopped||running||timer!==undefined||visibility.visibilityState!=='visible')return;
    timer=setTimeout(()=>{
      timer=undefined;
      void refresh();
    },interval);
  }

  async function refresh() {
    if(stopped||running||visibility.visibilityState!=='visible')return;
    running=true;
    try {await load();}
    finally {
      running=false;
      schedule();
    }
  }

  function clearTimer() {
    if(timer===undefined)return;
    clearTimeout(timer);
    timer=undefined;
  }

  function visibilityChanged() {
    clearTimer();
    void refresh();
  }

  visibility.addEventListener('visibilitychange',visibilityChanged);
  schedule();
  return ()=>{
    stopped=true;
    clearTimer();
    visibility.removeEventListener('visibilitychange',visibilityChanged);
  };
}
