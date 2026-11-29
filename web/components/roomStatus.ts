export type RoomPhase='upcoming'|'ongoing'|'ended';
export type RoomSchedule={startsAt:string;endsAt?:string;durationSeconds?:number};

/** Prefer the server's end; use only an explicitly supplied duration otherwise. */
export function roomScheduleTimes(schedule:RoomSchedule) {
  const start=Date.parse(schedule.startsAt),end=Date.parse(schedule.endsAt||'');
  const duration=schedule.durationSeconds;
  const durationEnd=Number.isFinite(start)&&typeof duration==='number'&&Number.isFinite(duration)&&duration>0?start+duration*1000:NaN;
  return {start,end:Number.isFinite(end)?end:durationEnd};
}

export function roomPhase(schedule:RoomSchedule,now:number):RoomPhase {
  const {start,end}=roomScheduleTimes(schedule);
  if(!Number.isFinite(start)||now<start)return 'upcoming';
  return Number.isFinite(end)&&now>=end?'ended':'ongoing';
}

export function nextRoomTransition(schedules:readonly RoomSchedule[],now:number) {
  let next=Infinity;
  for(const schedule of schedules) {
    const {start,end}=roomScheduleTimes(schedule);
    if(!Number.isFinite(start))continue;
    if(start>now)next=Math.min(next,start);
    else if(end>now)next=Math.min(next,end);
  }
  return next;
}

export function roomPhaseLabel(phase:RoomPhase,english=false):string {
  return english?{upcoming:'Upcoming',ongoing:'In progress',ended:'Ended'}[phase]:{upcoming:'即将开始',ongoing:'进行中',ended:'已结束'}[phase];
}
