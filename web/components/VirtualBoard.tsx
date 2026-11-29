'use client';

import {memo,useCallback,useId,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type UIEvent} from 'react';
import {ExternalLink,EyeOff,Filter,Info,ListOrdered,LockKeyhole,Pin,RefreshCw,Search,Users,X} from 'lucide-react';
import {useResource} from './api';
import {dateTime,Empty,ErrorBox,Loading} from './shared';
import {roomPhase,roomPhaseLabel,roomScheduleTimes} from './roomStatus';
import {useServerClock} from './serverClock';
import type {Room} from './types';
import type {VirtualBoard as Board,VirtualRow} from '../lib/virtual-board';
import styles from './VirtualBoard.module.css';

const categories={official:'Official',starred:'Unofficial',vp:'Room VP'};
const medals={gold:'金牌',silver:'银牌',bronze:'铜牌'};
const summaries=[['submitted','提交','Submitted'],['attempted','尝试','Attempted'],['accepted','通过','Accepted'],['first','首答','First solve'],['last','末答','Last solve']] as const;
const text=(value:number|null|undefined)=>value??'—';
const formatElapsed=(seconds:number)=>[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
  .map(value=>String(value).padStart(2,'0')).join(':');

function BoardRow({row,board,pin}:{row:VirtualRow;board:Board;pin?:'mine'|'search'}) {
  const points=['OI','IOI'].includes(board.scoringSystem);
  const rank=row.kind==='starred'?'*':text(row.rank);
  const category=row.female&&row.kind==='official'?'Female Team':categories[row.kind];
  const slots=row.problemSlots??board.problems.map(({label})=>({label,cell:label?row.cells[label]:undefined,first:false}));
  const medalTitle=row.medal?`${row.kind==='vp'?'VP 参考 · ':''}${board.medalState==='provisional'?'暂列':''}${medals[row.medal]}`:undefined;
  return <article className={styles.row} data-pinned={pin??'false'} aria-label={`${pin==='mine'?'My rank · ':''}${row.name} · ${rank}`}>
    <div className={styles.people}>
      {!!row.members?.length&&<div className={styles.members} title={row.members.join('、')}>
        <Users size={14} aria-hidden="true"/><span>{row.members.join('、')}</span>
      </div>}
    </div>
    <div className={styles.identity}>
      <span className={styles.teamMarker} data-kind={row.kind} data-female={row.female} role="img" aria-label={category} title={category}/>
      {row.organization&&<strong className={styles.organization} title={row.organization}>{row.organization}</strong>}
      <span className={styles.team} title={row.name}>{row.name}</span>
      {pin==='mine'&&<span className={styles.pinLabel} title="My rank"><Pin size={12}/>我的排名</span>}
      {row.waiting&&<span className={styles.waiting}>Awaiting sync</span>}
    </div>
    <div className={styles.metrics}>
      <strong className={styles.rank} data-medal={row.medal} data-starred={row.kind==='starred'} title={medalTitle}>{rank}</strong>
      {points?<strong>{text(row.points)}</strong>:<><strong>{row.solved}</strong><strong className={styles.penalty}>{row.penalty}</strong></>}
    </div>
    <div className={styles.problems}>{slots.map(({label,cell,first:anonymousFirst},index)=>{
      const first=anonymousFirst||(label&&row.first?.includes(label));
      const score=points?cell?.points:undefined;
      const kind=cell?.solved?(first?'first':'accepted'):cell?.pending?'pending':(score??0)>0?'scored':cell?.tries?'wrong':'empty';
      const attempts=(cell?.tries??0)+(cell?.pending??0);
      const result={first:'First solve',accepted:'Accepted',pending:'Pending',scored:'Graded',wrong:'Incorrect',empty:label?'Untried':'Hidden'}[kind];
      const detail=score!=null?`${score} points`:cell?.solveTime!=null?`${cell.solveTime} min`:'';
      const description=[label||'Hidden problem',result,attempts?`${attempts} submissions`:'',detail].filter(Boolean).join(' · ');
      return <span key={index} className={styles.cell} data-result={kind} data-anonymous={!label}
        data-zone-start={!label&&!!board.problems[index-1]?.label||undefined} title={description} aria-label={description}>
        {(kind!=='empty'||score!=null)&&<>
          {attempts>0&&<span className={styles.attempts}>{attempts}</span>}
          <strong>{score??(cell?.solveTime!=null?`${cell.solveTime}′`:cell?.solved?'✓':kind==='pending'?'?':'−')}</strong>
          {first&&<span className={styles.star} aria-hidden="true">★</span>}
        </>}
      </span>;
    })}</div>
  </article>;
}

function ParticipantSearch({rows,selected,onChange}:{rows:VirtualRow[];selected:VirtualRow[];onChange:(ids:string[])=>void}) {
  const id=useId(),input=useRef<HTMLInputElement>(null);
  const [query,setQuery]=useState(''),[open,setOpen]=useState(false),[active,setActive]=useState(0);
  const ids=selected.map(row=>row.id);
  const normalize=(value:string)=>value.normalize('NFKC').toLocaleLowerCase();
  const terms=normalize(query).trim().split(/\s+/).filter(Boolean);
  const matches=terms.length?rows.filter(row=>{
    if (ids.includes(row.id)) return false;
    const fields=[row.name,row.organization??'',...row.members??[]].map(normalize);
    return terms.every(term=>fields.some(field=>field.includes(term)));
  }):[];
  const options=matches.slice(0,8);
  const expanded=open&&terms.length>0;
  const index=Math.min(active,options.length-1);
  function choose(row:VirtualRow) {
    onChange([...ids,row.id]);
    setQuery('');
    setActive(0);
    input.current?.focus();
  }
  return <div className={styles.search}>
    <div className={styles.searchField}>
      <Search size={16} aria-hidden="true"/>
      {selected.map(row=><button key={row.id} type="button" className={styles.tag} aria-label={`Unpin ${row.name}`} onClick={()=>onChange(ids.filter(id=>id!==row.id))}>
        <span>{row.name}</span><X size={12} aria-hidden="true"/>
      </button>)}
      <input ref={input} role="combobox" aria-label="Search team, school or member to pin" aria-autocomplete="list"
        aria-expanded={expanded} aria-controls={expanded?id:undefined} aria-activedescendant={expanded&&index>=0?`${id}-${index}`:undefined}
        placeholder={selected.length?'Search and pin more…':'Search team or institution to pin…'} value={query}
        onFocus={()=>setOpen(true)} onBlur={()=>setOpen(false)}
        onChange={event=>{setQuery(event.target.value);setActive(0);setOpen(true);}}
        onKeyDown={event=>{
          if (event.nativeEvent.isComposing) return;
          if (event.key==='Escape') {setOpen(false);return;}
          if (event.key==='ArrowDown'||event.key==='ArrowUp') {
            event.preventDefault();
            setOpen(true);
            setActive(Math.max(0,Math.min(options.length-1,index+(event.key==='ArrowDown'?1:-1))));
          }
          if (event.key==='Enter'&&expanded&&options[index]) {event.preventDefault();choose(options[index]);}
        }}/>
      {!!selected.length&&<button type="button" className={styles.clearPins} aria-label="Clear pinned participants" onClick={()=>onChange([])}><X size={14}/></button>}
    </div>
    {expanded&&<div className={styles.options}>
      <div id={id} role="listbox" aria-label="Matching participants">
        {options.map((row,i)=><button type="button" tabIndex={-1} key={row.id} id={`${id}-${i}`} role="option"
          aria-selected={i===index} onPointerDown={event=>event.preventDefault()} onClick={()=>choose(row)}>
          <strong>{row.name}</strong><small>{[row.organization,`Rk ${row.kind==='starred'?'*':text(row.rank)}`].filter(Boolean).join(' · ')}</small>
        </button>)}
      </div>
      {!options.length&&<p role="status">No matching participants</p>}
      {matches.length>options.length&&<p role="status">{matches.length} matches · refine your search</p>}
    </div>}
  </div>;
}

const Standings=memo(function Standings({board,rows,pins,filtered}:{board:Board;rows:VirtualRow[];pins:VirtualRow[];filtered:boolean}) {
  const frame=useRef<HTMLDivElement>(null),columns=useRef<HTMLDivElement>(null),scroll=useRef<HTMLDivElement>(null),heading=useId();
  const points=['OI','IOI'].includes(board.scoringSystem);
  useLayoutEffect(()=>{
    const container=frame.current;
    const navigation=container?.closest('.room-view')?.querySelector('.room-tabs');
    if (!container||!navigation) return;
    const measure=()=>container.style.setProperty('--board-sticky-top',`${navigation.getBoundingClientRect().height}px`);
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(navigation);
    return ()=>observer.disconnect();
  },[]);
  function syncScroll(event:UIEvent<HTMLDivElement>,other:HTMLDivElement|null) {
    if (other&&other.scrollLeft!==event.currentTarget.scrollLeft) other.scrollLeft=event.currentTarget.scrollLeft;
  }
  return <div ref={frame} className={styles.standings} data-points={points} style={{
    '--problem-count':Math.max(board.problems.length,1),
  } as CSSProperties}>
    <div ref={columns} className={styles.sticky} role="region" aria-label="Standings columns" onScroll={event=>syncScroll(event,scroll.current)}>
      <div className={styles.header}>
        <div className={styles.metrics}><span>排名<small>Rank</small></span>{points?<span>总分<small>Score</small></span>:<><span>题数<small>Solved</small></span><span>罚时<small>Penalty</small></span></>}</div>
        <div className={styles.problems}>{board.problems.map((problem,index)=><span key={index}
          data-zone-start={!problem.label&&!!board.problems[index-1]?.label||undefined}>
          {problem.label?<><strong>{problem.label}</strong>
            <small>{problem.accepted==null&&problem.submitted==null?'—':`${text(problem.accepted)}/${text(problem.submitted)}`}</small></>
            :<EyeOff size={13} role="img" aria-label="Hidden problem" />}
        </span>)}</div>
      </div>
    </div>
    <div ref={scroll} className={styles.boardScroll} role="region" aria-label="Standings rows" tabIndex={0}
      onScroll={event=>syncScroll(event,columns.current)}><div className={styles.board}>
      {board.mine&&<BoardRow row={board.mine} board={board} pin="mine"/>}
      {!!pins.length&&<>
        <div className={styles.divider}><Pin size={14}/><strong>筛选置顶结果</strong><small>Pinned Filtered Rows</small><span/></div>
        {pins.map(row=><BoardRow key={row.id} row={row} board={board} pin="search"/>)}
      </>}
      <section aria-labelledby={heading}>
        <h3 className={styles.divider} id={heading}><ListOrdered size={14}/><strong>{filtered?'分类榜单':'完整榜单'}</strong>
          <small>{filtered?'Filtered Standings':'Full Standings'}</small><span/></h3>
        {rows.map(row=><BoardRow key={row.id} row={row} board={board}/>)}
        {!rows.length&&<Empty title="No matching participants"/>}
      </section>
      {board.originalAvailable&&<footer className={styles.summary} aria-label="Original problem statistics">
        {summaries.map(([key,label,en])=><div key={key} className={styles.summaryRow}>
          <span>{label}<small>{en}</small></span><div className={styles.problems}>{board.problems.map((problem,index)=><span key={index}
            data-zone-start={!problem.label&&!!board.problems[index-1]?.label||undefined}>
            {problem[key]===null?'—':key==='first'||key==='last'?`${problem[key]}′`:problem[key]}
          </span>)}</div>
        </div>)}
      </footer>}
    </div></div>
  </div>;
});

function BoardClock({room}:{room:Room}) {
  const {start,end}=roomScheduleTimes(room);
  const duration=Math.floor((end-start)/1000);
  const nextUpdate=useCallback((now:number)=>{
    if(!(duration>0&&now<end))return Infinity;
    return Math.min(end,start+Math.max(1,Math.floor((now-start)/1000)+1)*1000);
  },[start,end,duration]);
  const now=useServerClock(room.serverNow,nextUpdate);
  if (!Number.isFinite(start)||!Number.isFinite(duration)||duration<=0) return null;
  const elapsed=Math.min(duration,Math.max(0,Math.floor((now-start)/1000)));
  return <div className={styles.clock}>
    <span><strong>{formatElapsed(elapsed)}</strong><small> / {formatElapsed(duration)}</small></span>
    <progress value={elapsed} max={duration} aria-label="Elapsed contest time"/>
  </div>;
}

export function VirtualBoard({room,now}:{room:Room;now:number}) {
  const result=useResource<Board>(`/api/rooms/${encodeURIComponent(room.id)}/virtual-board`,5000);
  const [selected,setSelected]=useState<string[]>([]),[category,setCategory]=useState('all');
  const board=result.data;
  const {all,rows,chosen,pins,hasFemaleTeams}=useMemo(()=>{
    const all=board?.rows??[];
    const rows=all.filter(row=>category==='all'||row.kind===category||category==='female'&&row.kind==='official'&&row.female);
    const ids=new Set(selected);
    const chosen=all.filter(row=>ids.has(row.id));
    const pins=rows.filter(row=>ids.has(row.id)&&row.id!==board?.mine?.id);
    const hasFemaleTeams=all.some(row=>row.female&&row.kind==='official');
    return {all,rows,chosen,pins,hasFemaleTeams};
  },[board,category,selected]);
  const phase=roomPhase(room,now);
  return <section className={styles.panel} aria-label="Virtual Board">
    <header className={styles.contestHead}>
      <div>
        <h1>{room.name}</h1>
        <div className={styles.meta}>
          <span className={styles.format}>{board?.scoringSystem??room.scoringSystem}</span>
          <strong className={styles.phase} data-phase={phase}>{roomPhaseLabel(phase)}</strong>
          {board?.frozen&&<span className={styles.freeze}><LockKeyhole size={12}/>封榜</span>}
          <span>开始 <time dateTime={room.startsAt}>{dateTime(room.startsAt).slice(0,16)}</time></span>
          {room.endsAt&&<span>结束 <time dateTime={room.endsAt}>{dateTime(room.endsAt).slice(0,16)}</time></span>}
          <span className={styles.timezone}>UTC+8</span>
        </div>
      </div>
      <div className={styles.links}>
        <a className={styles.source} href={room.contestUrl} target="_blank" rel="noreferrer">原比赛 <ExternalLink size={13}/></a>
        {board?.sourceUrl&&<a className={styles.source} href={board.sourceUrl} target="_blank" rel="noreferrer">原赛榜单 <ExternalLink size={13}/></a>}
      </div>
    </header>
    <div className={styles.toolbar}>
      <h2 className={styles.title}>队伍排名<small>Team Rank</small></h2>
      <BoardClock room={room}/>
      <div className={styles.filters}>
        <div className={styles.filter}>
          <Filter size={14} aria-hidden="true"/>
          <select aria-label="Participation category" value={category} onChange={event=>setCategory(event.target.value)}>
            <option value="all">全部队伍</option>
            {Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}
            {hasFemaleTeams&&<option value="female">Female Team</option>}
          </select>
        </div>
        <ParticipantSearch rows={rows} selected={chosen} onChange={setSelected}/>
        {board&&<span className={styles.count}>{rows.length} / {all.length}</span>}
      </div>
      <div className={styles.actions}>
        <button className={styles.iconButton} type="button" aria-label="刷新榜单" title="刷新榜单" onClick={()=>void result.reload()}><RefreshCw size={15}/></button>
        {board&&<details className={styles.legendMenu}>
          <summary className={styles.iconButton} aria-label="榜单图例" title="榜单图例"><Info size={16}/></summary>
          <div className={styles.legend}>
            <span className={styles.legendKey} data-result="accepted">通过</span>
            <span className={styles.legendKey} data-result="first">★ 首答</span>
            <span className={styles.legendKey} data-result="wrong">未通过</span>
            <span className={styles.legendKey} data-result="pending">待评测 / 封榜</span>
            {board.medalState&&<>
              <span>{board.medalState==='provisional'?'暂列奖牌':'奖牌'}</span>
              {Object.entries(medals).map(([medal,label])=><span className={styles.medalKey} data-medal={medal} key={medal}>{label}</span>)}
            </>}
          </div>
        </details>}
      </div>
    </div>
    <ErrorBox message={result.error} englishMessage="Unable to load the Virtual Board." onRetry={result.reload}/>
    {result.loading&&!board&&<Loading/>}
    {board&&<>
      {!board.originalAvailable&&<p className={styles.notice}>{board.sourceUrl?'The original scoreboard is currently unavailable for this room.':'Waiting for the original scoreboard to sync from the terminal.'}</p>}
      <Standings board={board} rows={rows} pins={pins} filtered={category!=='all'}/>
    </>}
  </section>;
}
