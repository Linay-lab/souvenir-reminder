'use client';

import {useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import type {Info} from '../lib/types';
import {useTripin} from './TripinShell';
import {EMPTY_FLIGHT,airport,infoText,readFlight,writeFlight,type Flight} from '../lib/flight';

import {INFO_TYPES} from '../lib/cloud';
const types=INFO_TYPES;
type Editor={trip:string;entry?:Info};

export function TripInfo({requestedTrip}:{requestedTrip:string}){
  const {data,saveInfo,removeInfo}=useTripin();
  const router=useRouter();
  const [editor,setEditor]=useState<Editor|null>(null);
  const [error,setError]=useState('');
  const [kind,setKind]=useState(types[0]);
  const trip=data.trips.find(candidate=>candidate.id===requestedTrip);
  const groups=new Map<string,Info[]>();
  for(const entry of data.info){
    if(!entry.trip)continue;
    const group=groups.get(entry.trip);
    if(group)group.push(entry);
    else groups.set(entry.trip,[entry]);
  }
  const entries=trip?groups.get(trip.id)||[]:[];
  const options=types.includes(kind)?types:[kind,...types];

  function selectTrip(id:string){
    setEditor(null);
    router.push(id?'/info?trip='+encodeURIComponent(id):'/info');
  }

  function openEditor(tripId:string,entry?:Info){
    setError('');
    setKind(entry?.type||types[0]);
    setEditor({trip:tripId,entry});
  }

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!editor)return;
    const form=new FormData(event.currentTarget);
    const read=(key:string)=>String(form.get(key)||'');
    const isFlight=read('type')==='航班';
    const flight:Flight|null=isFlight?{no:read('no').replace(/\s+/g,'').toUpperCase(),date:read('date'),from:read('from'),to:read('to'),dep:read('dep'),arr:read('arr'),terminal:read('terminal'),booking:read('booking').toUpperCase(),seat:read('seat').toUpperCase()}:null;
    // 航班沒填標題時，用「CI110 TPE→FUK」當標題
    const name=read('name').trim()||(flight?[flight.no,[airport(flight.from).code||flight.from,airport(flight.to).code||flight.to].filter(Boolean).join('→')].filter(Boolean).join(' '):'');
    if(!name){setError(isFlight?'請至少填寫航班號碼或機場。':'請填寫標題。');return;}
    const entry:Info={
      id:editor.entry?.id||crypto.randomUUID(),trip:editor.trip,name,
      type:read('type'),value:flight?writeFlight(flight):read('value'),note:read('note'),
    };
    if(await saveInfo(entry,Boolean(editor.entry)))setEditor(null);
    else setError('旅行資訊未儲存。請確認旅行仍存在，或重新整理後再試。');
  }

  return <>
    <div className="top">
      <div><h1>旅行資訊</h1><div className="muted"/></div>
      {trip&&<button className="btn primary" onClick={()=>openEditor(trip.id)}>＋ 新增資訊</button>}
    </div>
    {!data.trips.length?<div className="empty">
      <p>建立旅行後就可以新增機票、住宿與交通資訊。</p>
      <button className="btn primary" onClick={()=>router.push('/trips')}>我的旅行</button>
    </div>:<>
      <div className="scopebar"><span>查看</span>
        <select aria-label="選擇旅行範圍" value={trip?.id||''} onChange={event=>selectTrip(event.target.value)}>
          <option value="">全部旅行</option>
          {data.trips.map(candidate=><option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
        </select>
      </div>
      {trip?entries.length?<div className="grid">
        {entries.map(entry=><article className="card" key={entry.id}>
          <span className="pill">{entry.type}</span><h3>{entry.name}</h3>
          {readFlight(entry)?<FlightCard flight={readFlight(entry)!}/>:<p style={{overflowWrap:'anywhere'}}>{entry.value}</p>}<p className="muted">{entry.note}</p>
          <div className="actions">
            <button className="btn" onClick={()=>openEditor(trip.id,entry)}>編輯</button>
            <button className="btn danger" onClick={()=>void removeInfo(entry.id)}>刪除</button>
          </div>
        </article>)}
      </div>:<div className="empty">還沒有旅行資訊。</div>:data.trips.some(candidate=>groups.has(candidate.id))?data.trips.map(candidate=>{
        const items=groups.get(candidate.id);
        if(!items)return null;
        return <section className="scope-group" key={candidate.id}>
          <div className="scope-group-head"><h2>{candidate.name}</h2>
            <button className="btn" onClick={()=>selectTrip(candidate.id)}>查看這趟</button>
          </div>
          {items.map(entry=><div className="scope-entry" key={entry.id}>
            <span className="pill">{entry.type}</span>
            <div style={{minWidth:0,overflowWrap:'anywhere'}}><strong>{entry.name}</strong><small>{infoText(entry)}</small></div>
            <button className="btn" onClick={()=>openEditor(candidate.id,entry)}>編輯</button>
          </div>)}
        </section>;
      }):<div className="empty">目前沒有旅行資訊。選擇一趟旅行後即可新增。</div>}
    </>}
    {editor&&<div className="modalwrap" onClick={event=>{if(event.target===event.currentTarget)setEditor(null);}}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="info-title"
        onKeyDown={event=>{if(event.key==='Escape')setEditor(null);}}>
        <header><h2 id="info-title">{editor.entry?'編輯資訊':'新增資訊'}</h2>
          <button className="btn" aria-label="關閉旅行資訊表單" onClick={()=>setEditor(null)}>✕</button>
        </header>
        <form id="editor" onSubmit={submit}>
          <label className="field">類型<select name="type" value={kind} onChange={event=>setKind(event.target.value)}>{options.map(value=><option key={value}>{value}</option>)}</select></label>
          {kind==='航班'?<FlightFields flight={readFlight(editor.entry)||{...EMPTY_FLIGHT,date:trip?.start||''}} title={editor.entry?.name||''}/>:<>
            <label className="field">標題 *<input name="name" maxLength={300} defaultValue={editor.entry?.name} autoFocus required/></label>
            <label className="field">內容／編號／連結<input name="value" maxLength={5000} defaultValue={readFlight(editor.entry)?'':editor.entry?.value}/></label>
          </>}
          <label className="field">備註<input name="note" maxLength={5000} defaultValue={editor.entry?.note}/></label>
          {error&&<p className="notice" role="alert">{error}</p>}
          <div className="actions">
            <button className="btn primary" type="submit">儲存</button>
            <button className="btn" type="button" onClick={()=>setEditor(null)}>取消</button>
          </div>
        </form>
      </div>
    </div>}
  </>;
}

/** 航班欄位：號碼、日期、起降機場與時間（當地時間）、航廈、訂位代號、座位 */
function FlightFields({flight,title}:{flight:Flight;title:string}){
  return <>
    <div className="two">
      <label className="field">航班號碼<input name="no" maxLength={12} defaultValue={flight.no} placeholder="例如 CI110" autoCapitalize="characters" autoFocus/></label>
      <label className="field">日期<input name="date" type="date" defaultValue={flight.date}/></label>
    </div>
    <div className="two">
      <label className="field">出發機場<input name="from" maxLength={60} defaultValue={flight.from} placeholder="TPE 桃園"/></label>
      <label className="field">起飛時間<input name="dep" type="time" defaultValue={flight.dep}/></label>
    </div>
    <div className="two">
      <label className="field">抵達機場<input name="to" maxLength={60} defaultValue={flight.to} placeholder="FUK 福岡"/></label>
      <label className="field">抵達時間<input name="arr" type="time" defaultValue={flight.arr}/></label>
    </div>
    <div className="two">
      <label className="field">航廈<input name="terminal" maxLength={20} defaultValue={flight.terminal} placeholder="T1"/></label>
      <label className="field">訂位代號<input name="booking" maxLength={20} defaultValue={flight.booking} autoCapitalize="characters"/></label>
    </div>
    <label className="field">座位<input name="seat" maxLength={20} defaultValue={flight.seat} placeholder="32A"/></label>
    <label className="field">標題（可留空，自動用航班與航線）<input name="name" maxLength={300} defaultValue={title}/></label>
    <small className="muted">時間請填當地時間。之後若接上航班資料服務，輸入航班號碼就能自動帶出。</small>
  </>;
}

/** 航班卡：TPE 08:30 ✈ 11:40 FUK */
function FlightCard({flight:f}:{flight:Flight}){
  const from=airport(f.from),to=airport(f.to);
  const date=f.date?f.date.replaceAll('-','/'):'';
  return <div className="flight-card">
    <div className="flight-route">
      <div><b>{from.code||from.name||'—'}</b><span>{f.dep||'--:--'}</span><small>{from.code?from.name:''}</small></div>
      <span className="flight-plane" aria-hidden="true">✈</span>
      <div style={{textAlign:'right'}}><b>{to.code||to.name||'—'}</b><span>{f.arr||'--:--'}</span><small>{to.code?to.name:''}</small></div>
    </div>
    <dl className="flight-meta">
      {f.no&&<div><dt>航班</dt><dd>{f.no}</dd></div>}
      {date&&<div><dt>日期</dt><dd>{date}</dd></div>}
      {f.terminal&&<div><dt>航廈</dt><dd>{f.terminal}</dd></div>}
      {f.booking&&<div><dt>訂位代號</dt><dd>{f.booking}</dd></div>}
      {f.seat&&<div><dt>座位</dt><dd>{f.seat}</dd></div>}
    </dl>
  </div>;
}
