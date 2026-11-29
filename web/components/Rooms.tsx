'use client';
import {FormEvent,useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {ArrowRight,ArrowUpRight,CalendarDays,ChevronRight,ExternalLink,FileCode2,Maximize2,Pencil,Plus,Printer,Search,Terminal,Trophy,ClipboardList,LockKeyhole,LogOut,UserMinus,UserPlus,Users,X} from 'lucide-react';
import {api,errorMessage,useResource} from './api';
import {BackLink,CopyButton,Countdown,Empty,ErrorBox,Legend,Loading,Modal,PageHeader,ProblemCell,SuccessBox,UserSearch,dateTime,displayUser} from './shared';
import type {MySubmissions,Participant,PrintJob,Room,Team,User} from './types';
import styles from './Rooms.module.css';
import {ContestDetailView,SubmissionsTable} from './ContestDetail';
import {VirtualBoard} from './VirtualBoard';
import {TableFit} from './TableFit';
import {nextRoomTransition,roomPhase,roomPhaseLabel} from './roomStatus';
import {useServerClock} from './serverClock';
function platform(url:string){return url.includes('qoj.ac')?'QOJ':url.includes('/gym/')?'Codeforces Gym':'Codeforces'}
function formatsForUrl(value:string){try{return ['qoj.ac','contest.ucup.ac'].includes(new URL(value).hostname.replace(/^www\./,''))?['ICPC','CCPC','OI','IOI']:['ICPC','CCPC']}catch{return ['ICPC','CCPC']}}
function roomStarted(room:Room,at?:number){return new Date(room.startsAt).getTime()<=(at??new Date(room.serverNow||Date.now()).getTime())}
type RegistrationAction={room:Room;participant:Participant;remove?:boolean;fromManager?:boolean};
function RegistrationDialog({action,clock,english=false,onClose,onDone}:{action:RegistrationAction;clock?:number;english?:boolean;onClose:()=>void;onDone:()=>Promise<void>|void}){
  const {room,participant,remove}=action,closed=roomStarted(room,clock);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function confirm(){
    if(busy||roomStarted(room,clock))return;
    setBusy(true);setError('');
    try{await api('/api/rooms/'+encodeURIComponent(room.id)+(remove?'/participants/'+encodeURIComponent(participant.id):'/participation'),'DELETE',{participantId:participant.id});await onDone();}
    catch(e){setError(errorMessage(e));setBusy(false);}
  }
  return <Modal title={english?(remove?'Remove participant':'Cancel registration'):'取消报名'} onClose={()=>{if(!busy)onClose();}}>
    <div className={styles.confirmation}>
      <p>{english?(remove?'Remove this participant from the VP room?':'Cancel your registration for this VP room?'):'确定取消这场 VP 的报名吗？'}</p>
      <div className={styles.confirmParticipant}><strong>{participant.label}</strong><span>{room.name}</span></div>
      <p className="muted small">{english?(participant.type==='team'?'The whole team will leave this room. ':'')+'History, local files and the original-site VP are preserved. Rejoining requires a new invitation before the start.':(participant.type==='team'?'整个队伍将退出本房间。':'')+'历史记录、本地文件和原站 VP 均保留；开始前可由房主重新邀请报名。'}</p>
      {closed&&<div className="information-banner">{english?'Registration is closed. Participants cannot leave or be removed after the start.':'VP 已开始，不能取消报名或移除参赛者。'}</div>}
      <ErrorBox message={error} englishMessage={english?'Registration could not be changed. It may be closed or already updated. Refresh and try again.':undefined}/>
      <div className="form-actions"><button className="button button-secondary" disabled={busy} onClick={onClose}>{english?'Back':'返回'}</button><button className="button button-danger" disabled={busy||closed} onClick={()=>void confirm()}>{busy?(english?'Updating…':'处理中…'):english?(remove?'Remove participant':'Cancel registration'):'确认取消报名'}</button></div>
    </div>
  </Modal>;
}
export function RoomList({user}:{user:User}){
  const router=useRouter();
  const result=useResource<Room[]>('/api/rooms',15000),[create,setCreate]=useState(false),[search,setSearch]=useState(''),[action,setAction]=useState<RegistrationAction>();
  const allRooms=result.data;
  const nextUpdate=useCallback((now:number)=>nextRoomTransition(allRooms??[],now),[allRooms]);
  const clock=useServerClock(allRooms?.[0]?.serverNow,nextUpdate);
  const query=search.toLocaleLowerCase(),rooms=(allRooms??[]).filter(room=>room.name.toLocaleLowerCase().includes(query));
  return <><PageHeader eyebrow="VIRTUAL PARTICIPATION" title="VP 列表" actions={<button className="button button-primary" onClick={()=>setCreate(true)}><Plus size={17}/>创建 VP 房间</button>}/><section className="card"><div className="table-toolbar"><div className="input-with-icon"><Search size={17}/><input aria-label="搜索VP名称" placeholder="搜索 VP 名称" value={search} onChange={e=>setSearch(e.target.value)}/></div><span className="muted small">{rooms.length} 场可见比赛</span></div><ErrorBox message={result.error} onRetry={result.reload}/>{result.loading?<Loading/>:!rooms.length?<Empty title={search?'没有找到这场比赛':'还没有可见的 VP 房间'} description={search?'换个名称试试。':'创建房间组织训练，或到消息中接受参赛邀请。创建房间不会自动报名。'} action={<button className="button button-secondary" onClick={()=>setCreate(true)}><Plus size={16}/>创建 VP 房间</button>}/>:<div className="table-scroll"><table className="data-table room-table"><thead><tr><th className="text-left">比赛名称</th><th>原站平台</th><th>开始时间 · 北京时间</th><th>参赛单位</th><th>我的身份</th><th/></tr></thead><tbody>{rooms.map(room=><tr key={room.id}><td className="text-left"><Link className="contest-link" href={'/vp/'+room.id}>{room.name}</Link><small className="row-subtitle"><i className={'status-dot status-'+roomPhase(room,clock??Date.parse(room.serverNow))}/>{roomPhaseLabel(roomPhase(room,clock??Date.parse(room.serverNow)))}</small></td><td><span className="platform-label">{platform(room.contestUrl)}</span></td><td className="time-value">{dateTime(room.startsAt)}</td><td><span className="participant-count"><Users size={14}/>{room.participants?.length||0}</span></td><td><span className="badge badge-neutral">{room.participation?(room.participation.type==='team'?'队伍参赛':'个人参赛'):room.createdBy===user.id?'创建者 · 未参赛':'未参赛'}</span></td><td><div className={styles.rowActions}><Link className="table-action" href={'/vp/'+room.id}>进入<ChevronRight size={15}/></Link>{room.participation&&<button className={styles.withdrawLink} disabled={roomStarted(room,clock)||room.participation.captainId!==user.id} title={roomStarted(room,clock)?'VP 已开始，不能取消报名':room.participation.captainId!==user.id?'请由队长取消队伍报名':'取消本房间报名'} onClick={()=>setAction({room,participant:room.participation!})}>取消报名</button>}</div></td></tr>)}</tbody></table></div>}</section>{create&&<RoomForm onClose={()=>setCreate(false)} onSaved={room=>{setCreate(false);router.push('/vp/'+room.id);}}/>}{action&&<RegistrationDialog action={action} clock={clock} onClose={()=>setAction(undefined)} onDone={async()=>{await result.reload();setAction(undefined);}}/>}</>;
}
export function RoomView({id,tab='home',printId,user}:{id:string;tab?:'home'|'rank'|'print'|'mysubmit';printId?:string;user:User}){
  const router=useRouter();
  const result=useResource<Room>('/api/rooms/'+encodeURIComponent(id),10000),[edit,setEdit]=useState(false),[invite,setInvite]=useState(false),[action,setAction]=useState<RegistrationAction>();
  const {startsAt,endsAt,durationSeconds,serverNow}=result.data??{};
  const nextUpdate=useCallback((now:number)=>startsAt?nextRoomTransition([{startsAt,endsAt,durationSeconds}],now):Infinity,[startsAt,endsAt,durationSeconds]);
  const clock=useServerClock(serverNow,nextUpdate);
  if(result.loading)return <Loading/>;
  if(result.error)return <><BackLink href="/vp" label="VP list"/><ErrorBox englishMessage="This room is unavailable or your registration has changed. Return to VP rooms or refresh." message={result.error} onRetry={result.reload}/></>;
  const room=result.data;if(!room)return null;if(printId)return <PrintDetail id={printId} roomId={id}/>;
  const participation=room.participation||room.participants.find(p=>p.members.some(member=>member.id===user.id)),canManage=room.canManage||room.createdBy===user.id,started=roomStarted(room,clock);
  function remove(participant:Participant,fromManager=false){setInvite(false);setAction({room:room!,participant,remove:true,fromManager});}
  function closeAction(){const reopen=action?.fromManager;setAction(undefined);if(reopen)setInvite(true);}
  async function registrationChanged(){
    if(!canManage){router.push('/vp');return;}
    const reopen=action?.fromManager;await result.reload();setAction(undefined);if(reopen)setInvite(true);
  }
  return <div className="room-view"><nav className="room-tabs" aria-label="Contest navigation"><BackLink href="/vp" label="VP list"/>{[['home','Overview',''],['rank','Virtual Board','/rank'],['mysubmit','My submissions','/mysubmit'],['print','Virtual printing','/print']].map(([key,label,suffix])=><Link href={'/vp/'+id+suffix} className={tab===key?'active':''} key={key}>{key==='home'?<CalendarDays size={17}/>:key==='rank'?<Trophy size={17}/>:key==='mysubmit'?<ClipboardList size={17}/>:<Printer size={17}/>} {label}</Link>)}</nav>
    {(tab==='home'||tab==='print')&&<PageHeader title={room.name} actions={tab==='home'?<>{participation&&<button className="button button-secondary" disabled={started||participation.captainId!==user.id} title={started?'Registration is closed after the start':participation.captainId!==user.id?'Only the captain can cancel team registration':'Cancel this room registration'} onClick={()=>setAction({room,participant:participation})}><LogOut size={16}/>Cancel registration</button>}{canManage&&<><button className="button button-secondary" onClick={()=>setEdit(true)} disabled={started} title={started?'Contest settings are locked after the start':'Edit contest settings'}><Pencil size={16}/>Edit settings</button><button className="button button-primary" onClick={()=>setInvite(true)}><UserPlus size={16}/>Participants</button></>}</>:undefined}/>}
    {(tab==='home'||tab==='print')&&<div className="room-summary"><a href={room.contestUrl} target="_blank" rel="noreferrer" className="original-contest-link"><ExternalLink size={15}/>{room.contestUrl}</a><Countdown startsAt={room.startsAt} endsAt={room.endsAt} durationSeconds={room.durationSeconds} serverNow={room.serverNow} english/></div>}{tab==='home'?<><div className="room-home-grid"><section className="card room-information"><div className="section-heading"><h2>Contest information</h2><span className="badge badge-vp">VP</span></div><dl className="detail-grid"><div><dt>Contest name</dt><dd>{room.name}</dd></div><div><dt>Start · Asia/Shanghai</dt><dd>{dateTime(room.startsAt)}</dd></div>{room.endsAt&&<div><dt>End</dt><dd>{dateTime(room.endsAt)}</dd></div>}<div><dt>VP format</dt><dd>{room.scoringSystem}</dd></div><div><dt>Scoreboard freeze</dt><dd>{room.freezeMinutes?`${room.freezeMinutes} minutes before the end (${dateTime(room.freezeAt)})`:'No freeze'}</dd></div><div><dt>Participants</dt><dd>{room.participants.length} individuals / teams</dd></div><div><dt>My participation</dt><dd>{participation?.label||'Not registered'}</dd></div></dl>{!participation&&<div className="information-banner">{started?'Registration is closed.':canManage?'Invite yourself or your team, then accept the invitation in Notifications.':'Accept your invitation to participate.'}</div>}{participation?.type==='team'&&participation.captainId!==user.id&&<div className="information-banner">Your captain starts the local VP and submits. Team members can view the scoreboard and team prints.</div>}</section><section className="card terminal-card"><div className="section-heading"><h2><Terminal size={18}/>Join from terminal</h2></div><div className="terminal-snippet"><code><span>1</span> xcpc login<br/><span>2</span> vp https://vp.cwnupaa.com/vp/{id}</code></div><CopyButton value={'vp https://vp.cwnupaa.com/vp/'+id} label="Copy command"/></section></div><section className="card"><div className="section-heading"><h2>Accepted participants <span className="count-label">{room.participants.length}</span></h2>{canManage&&<button className="text-button" onClick={()=>setInvite(true)}>Manage participants<ArrowRight size={14}/></button>}</div>{!room.participants.length?<Empty title="No participants yet" description="Accepted invitations appear here."/>:<div className="table-scroll"><table className="data-table roster-table"><thead><tr><th className="text-left">Participant</th><th>Type</th><th>Members</th><th>Captain / operator</th>{canManage&&<th>Action</th>}</tr></thead><tbody>{room.participants.map(participant=><tr key={participant.id}><td className="text-left"><strong>{participant.label}</strong></td><td><span className="badge badge-neutral">{participant.type==='team'?'Team':'Individual'}</span></td><td>{participant.members.map(member=>member.realname||member.username).join('、')}</td><td>{participant.members.find(member=>member.id===participant.captainId)?.realname||participant.members.find(member=>member.id===participant.captainId)?.username||'—'}</td>{canManage&&<td><button className={styles.withdrawLink} disabled={started} title={started?'Participants are locked after the start':'Remove this participant'} onClick={()=>remove(participant)}><UserMinus size={14}/>Remove</button></td>}</tr>)}</tbody></table></div>}</section></>:tab==='rank'?<VirtualBoard key={id} room={room} now={clock??Date.parse(room.serverNow)}/>:tab==='mysubmit'?<RoomSubmissions roomId={id} roomName={room.name} participation={!!participation}/>:<PrintList roomId={id} participation={!!participation}/>}{edit&&<RoomForm room={room} onClose={()=>setEdit(false)} onSaved={()=>{setEdit(false);void result.reload();}}/>}{invite&&<RoomInvite room={room} user={user} started={started} onRemove={p=>remove(p,true)} onClose={()=>{setInvite(false);void result.reload();}}/>}{action&&<RegistrationDialog action={{...action,room}} clock={clock} english onClose={closeAction} onDone={registrationChanged}/>}</div>;
}
export function RoomForm({room,onClose,onSaved}:{room?:Room;onClose:()=>void;onSaved:(room:Room)=>void}) {
  const [name,setName]=useState(room?.name||'');
  const [url,setUrl]=useState(room?.contestUrl||'');
  const [time,setTime]=useState(toInput(room?.startsAt||new Date(Date.now()+3600000).toISOString()));
  const [freeze,setFreeze]=useState(String(room?.freezeMinutes??0));
  const [system,setSystem]=useState(room?.scoringSystem||'ICPC');
  const [rankUrl,setRankUrl]=useState(room?.externalRankUrl||'');
  const formats=formatsForUrl(url),supportsRank=['ICPC','CCPC'].includes(system);
  useEffect(()=>{if(!formatsForUrl(url).includes(system))setSystem('ICPC');},[url,system]);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(e:FormEvent) {
    e.preventDefault();setBusy(true);setError('');
    try {
      const value=await api<Room>('/api/rooms'+(room?'/'+room.id:''),room?'PATCH':'POST',{
        name:name.trim(),contestUrl:url.trim(),startsAt:new Date(time+':00+08:00').toISOString(),
        freezeMinutes:Number(freeze),scoringSystem:system,externalRankUrl:supportsRank?(rankUrl.trim()||null):null
      });
      onSaved(value);
    } catch(e) {setError(errorMessage(e));} finally {setBusy(false);}
  }
  return <Modal title={room?'Edit VP':'Create VP room'} onClose={onClose}><form onSubmit={submit} className="form-stack">
    <label>VP name<input required maxLength={160} autoFocus placeholder="e.g. Regional training · Week 1" value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>Original contest URL<input type="url" required value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://qoj.ac/contest/…"/></label>
    <p className="field-note">Supports Codeforces, Gym and QOJ.</p>
    <label>VP Start · Asia/Shanghai<input type="datetime-local" required value={time} onChange={e=>setTime(e.target.value)}/></label>
    <label>VP format<select required value={system} onChange={e=>setSystem(e.target.value as Room['scoringSystem'])}>{formats.map(format=><option key={format} value={format}>{format}</option>)}</select></label>
    {supportsRank&&<><label>External scoreboard URL · optional<input type="url" maxLength={500} value={rankUrl} onChange={e=>setRankUrl(e.target.value)} placeholder="https://board.xcpcio.com/icpc/51st/wuhan" aria-describedby="external-rank-note"/></label>
      <p id="external-rank-note" className="field-note">Use an ICPC or CCPC page from board.xcpcio.com, or a rank.iccpc.cn/r/… page. The terminal imports it when joining the VP. Leave blank to use automatic lookup.</p></>}
    <label>Freeze · minutes before the end<input type="number" required min={0} max={10080} step={1} value={freeze} onChange={e=>setFreeze(e.target.value)}/></label>
    <p className="field-note">0 disables the freeze.</p><p className="form-hint">Invite participants after creating the room, including yourself.</p>
    <ErrorBox englishMessage="Unable to complete this request. Check your input and try again." message={error}/>
    <div className="form-actions"><button className="button button-secondary" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy?'Saving…':room?'Save changes':'Create room'}</button></div>
  </form></Modal>;
}
function toInput(value:string){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value)).replace(' ','T')}
function RoomInvite({room,user,started,onRemove,onClose}:{room:Room;user:User;started:boolean;onRemove:(participant:Participant)=>void;onClose:()=>void}){
  const [type,setType]=useState('individual'),[teamId,setTeamId]=useState(''),teams=useResource<Team[]>('/api/teams');
  const [busy,setBusy]=useState(false),[success,setSuccess]=useState(''),[error,setError]=useState('');
  async function send(body:{userId?:string;teamId?:string}){if(busy||started)return;setBusy(true);setError('');setSuccess('');try{await api('/api/rooms/'+room.id+'/invitations','POST',body);setSuccess('Invitation sent. Accept it in Notifications; team invitations are handled by the captain.');}catch(e){setError(errorMessage(e));}finally{setBusy(false);}}
  return <Modal title="Manage participants" onClose={onClose}>
    <section className={styles.manageRoster}><h3>Registered participants <span className="count-label">{room.participants.length}</span></h3>{!room.participants.length?<p className="muted small">No participants yet.</p>:<ul>{room.participants.map(participant=><li key={participant.id}><div><strong>{participant.label}</strong><span>{participant.type==='team'?'Team':'Individual'}</span></div><button className={'button button-secondary button-small '+styles.removeButton} disabled={started||busy} title={started?'Participants are locked after the start':'Remove this participant'} onClick={()=>onRemove(participant)}><UserMinus size={14}/>Remove</button></li>)}</ul>}</section>
    {started?<p className="form-hint">Registration is closed. Participants cannot leave or be removed after the start.</p>:<>
      <div className="segmented"><button className={type==='individual'?'active':''} onClick={()=>setType('individual')}>Invite individual</button><button className={type==='team'?'active':''} onClick={()=>setType('team')}>Invite team</button></div><SuccessBox message={success}/><ErrorBox englishMessage="Unable to complete this request. Check your input and try again." message={error}/>{type==='individual'?<><div className="invite-self"><div><strong>Join as an individual</strong><span>{displayUser(user)}</span></div><button className="button button-secondary button-small" disabled={busy||room.participants.some(p=>p.members.some(m=>m.id===user.id))} onClick={()=>void send({userId:user.id})}>Invite myself</button></div><UserSearch english exclude={room.participants.flatMap(p=>p.members.map(m=>m.id))} onSelect={member=>void send({userId:member.id})}/></>:<form className="form-stack" onSubmit={e=>{e.preventDefault();void send({teamId:teamId.trim()});}}><label>Team ID<input required value={teamId} onChange={e=>setTeamId(e.target.value)} placeholder="Paste a team ID"/></label>{!!teams.data?.length&&<label>Choose one of my teams<select value={teamId} onChange={e=>setTeamId(e.target.value)}><option value="">Select a team or enter its ID</option>{teams.data.map(team=><option key={team.id} value={team.id}>{team.nameZh} · {team.nameEn}</option>)}</select></label>}<p className="form-hint">The captain accepts on behalf of the team. The accepted roster is saved for this contest.</p><button className="button button-primary" disabled={busy||!teamId.trim()}><UserPlus size={16}/>{busy?'Sending…':'Send team invitation'}</button></form>}
      <div className="modal-footer-note"><Link href="/notifications">Open Notifications to accept your invitation →</Link></div>
    </>}
  </Modal>;
}
function RoomSubmissions({roomId,roomName,participation}:{roomId:string;roomName:string;participation:boolean}){
  const result=useResource<MySubmissions>(participation?'/api/rooms/'+encodeURIComponent(roomId)+'/mysubmit':null,3000);
  const data=result.data;
  if(participation&&!result.loading&&data?.history){
    return <ContestDetailView history={data.history} error={result.error} onRetry={result.reload}/>;
  }

  let body:React.ReactNode;
  if(!participation)body=<section className="card"><Empty title="Accept an invitation to view your submissions"/></section>;
  else if(result.loading)body=<Loading/>;
  else if(result.error&&!data)body=<ErrorBox englishMessage="Unable to load this page. Refresh or check your access." message={result.error} onRetry={result.reload}/>;
  else if(data)body=<section className="card"><Empty title="Waiting for the terminal to connect"/><SubmissionsTable submissions={data.submissions}/></section>;

  return <><PageHeader title={roomName}/>{body}</>;
}
function PrintList({roomId,participation}:{roomId:string;participation:boolean}){const result=useResource<PrintJob[]>(participation?'/api/rooms/'+roomId+'/prints':null,10000);return <section className="card"><div className="section-heading"><h2>Virtual printing</h2><span className="privacy-label">Visible only to you / your team</span></div><div className="print-help"><Printer size={20}/><div><strong>Virtual printing</strong><p>Run in the contest directory <code>printfile a.cpp</code>。</p></div></div><ErrorBox englishMessage="Unable to load this page. Refresh or check your access." message={result.error} onRetry={result.reload}/>{!participation?<Empty title="Registration required" description="Accept an individual or team invitation to use virtual printing."/>:result.loading?<Loading/>:!result.data?.length?<Empty title="No prints yet" description="Run printfile from the terminal to upload code."/>:<TableFit><table className="data-table prints-table fit-table"><thead><tr><th>Print ID</th><th className="text-left">Team / participant</th><th className="text-left">Filename</th><th>Printed at</th><th>Action</th></tr></thead><tbody>{result.data.map(job=><tr key={job.id}><td><code className="short-id" title={job.id}>{job.id}</code></td><td className="text-left">{job.participantLabel}</td><td className="text-left"><span className="filename"><FileCode2 size={16}/>{job.filename}</span></td><td className="time-value">{dateTime(job.createdAt)}</td><td><Link className="table-action" href={'/vp/'+roomId+'/print/'+job.id}>View code<Maximize2 size={13}/></Link></td></tr>)}</tbody></table></TableFit>}</section>}
export function PrintDetail({id,roomId}:{id:string;roomId?:string}){const result=useResource<PrintJob>('/api/prints/'+encodeURIComponent(id));if(result.loading)return <Loading/>;if(result.error)return <ErrorBox englishMessage="Unable to load this page. Refresh or check your access." message={result.error} onRetry={result.reload}/>;const job=result.data;if(!job)return null;return <div className="print-code-page"><div className="print-code-heading"><div><Link className="back-link" href={'/vp/'+(roomId||job.roomId)+'/print'}>← Back to virtual printing</Link><h1><FileCode2 size={23}/>{job.filename}</h1><p>{job.participantLabel} · {dateTime(job.createdAt)}</p></div><div className="heading-actions"><CopyButton value={job.code||''} label="Copy code"/><Link className="button button-secondary" href={'/vp/'+(roomId||job.roomId)+'/print'}><X size={16}/>Close</Link></div></div><div className="code-metadata"><span>{job.language||job.filename.split('.').pop()?.toUpperCase()||'TEXT'}</span><span>Print #{job.id}</span><span>Visible only to you / your team</span></div><pre className="print-code" tabIndex={0}><code>{job.code||''}</code></pre></div>}
