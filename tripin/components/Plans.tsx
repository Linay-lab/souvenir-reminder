'use client';

import {useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {planDate,planTime} from '../lib/plan-calendar';
import type {Plan} from '../lib/types';
import {useTripin} from './TripinShell';

type Editor={trip:string;plan?:Plan;source?:string;draft?:Plan};
const transports=['','步行','電車／地鐵','公車','計程車','自駕','飛機','其他'];
// 同一天：有時間的依時間排序；時間相同或未填，再依手動順序
const byTime=(a:Plan,b:Plan)=>(a.date||'').localeCompare(b.date||'')||((a.time||'99:99').localeCompare(b.time||'99:99'))||((a.sort||0)-(b.sort||0));

export function Plans({requestedTrip}:{requestedTrip:string}){
  const {data,savePlan,removePlan,reorderPlans}=useTripin();
  const [picking,setPicking]=useState(false);
  const [busy,setBusy]=useState(false);
  const router=useRouter();
  const [editor,setEditor]=useState<Editor|null>(null);
  const [error,setError]=useState('');
  const trip=data.trips.find(item=>item.id===requestedTrip);
  const groups=new Map<string,Plan[]>();
  const plans=data.plans.map(plan=>({
    ...plan,
    date:planDate(plan.date)||plan.date||'',
    time:planTime(plan.time)||plan.time||'',
  })).sort(byTime);
  for(const plan of plans){
    if(!plan.trip)continue;
    const group=groups.get(plan.trip);
    if(group)group.push(plan);
    else groups.set(plan.trip,[plan]);
  }
  const days=new Map<string,Plan[]>();
  if(trip){
    for(const plan of groups.get(trip.id)||[]){
      const date=plan.date||'';
      const day=days.get(date);
      if(day)day.push(plan);
      else days.set(date,[plan]);
    }
  }

  function selectTrip(id:string){
    setEditor(null);
    router.push(id?'/plans?trip='+encodeURIComponent(id):'/plans');
  }

  function openEditor(tripId:string,plan?:Plan,source?:string,draft?:Plan){
    setError('');
    setEditor({trip:tripId,plan,source,draft});
  }

  async function move(day:Plan[],index:number,delta:number){
    const other=index+delta;
    if(other<0||other>=day.length)return;
    const ids=day.map(plan=>plan.id);
    [ids[index],ids[other]]=[ids[other],ids[index]];
    await reorderPlans(ids);
  }
  const canSwap=(a?:Plan,b?:Plan)=>Boolean(a&&b&&(a.time||'')===(b.time||''));

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!editor||busy)return;
    const form=new FormData(event.currentTarget);
    const read=(key:string)=>String(form.get(key)||'');
    const name=read('name').trim();
    if(!name){setError('請填寫行程名稱');return;}
    if(!planDate(read('date'))){setError('請選擇日期');return;}
    const plan:Plan={
      ...editor.plan,id:editor.plan?.id||crypto.randomUUID(),trip:editor.trip,name,
      date:read('date'),time:read('time'),place:read('place'),address:read('address'),transport:read('transport'),note:read('note'),
    };
    setBusy(true);
    const ok=await savePlan(plan,Boolean(editor.plan),editor.source);
    setBusy(false);
    if(ok)setEditor(null);
    else setError('行程未儲存，請確認內容後再試。');
  }

  return <>
    <div className="top">
      <div><h1>行程規劃</h1><div className="muted"/></div>
      {trip&&<div className="actions"><button className="btn" onClick={()=>setPicking(true)}>♡ 從收藏加入</button><button className="btn primary" onClick={()=>openEditor(trip.id)}>＋ 新增行程</button></div>}
    </div>
    {!data.trips.length?<div className="empty">
      <p>建立旅行後就可以新增每日行程。</p>
      <button className="btn primary" onClick={()=>router.push('/trips')}>我的旅行</button>
    </div>:<>
      <div className="scopebar"><span>查看</span>
        <select aria-label="選擇旅行範圍" value={trip?.id||''} onChange={event=>selectTrip(event.target.value)}>
          <option value="">全部旅行</option>
          {data.trips.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </div>
      {trip?<div className="v3-panel">
        <div className="row"><h2>每日行程</h2><span className="pill">{days.size} 天 · {groups.get(trip.id)?.length||0} 個安排</span></div>
        {days.size?[...days].map(([date,events],index)=><section key={date}>
          <div className="v3-day">Day {index+1}　{date||'日期未定'}</div>
          {events.map((plan,i)=><div className="v3-event" key={plan.id}>
            <strong>{plan.time||'未定'}</strong><span className="v3-dot">📍</span>
            <div><strong>{plan.name}</strong><small>{plan.place||'未填地點'}{plan.transport?' · '+plan.transport:''}{plan.note?' · '+plan.note:''}</small>
              {(plan.address||plan.place)&&<a className="plan-map-link" target="_blank" rel="noopener noreferrer" href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(plan.address||plan.place||'')}>🗺 地圖／導航</a>}</div>
            <div className="actions">
              {canSwap(events[i-1],plan)&&<button className="btn" aria-label="往前移" onClick={()=>void move(events,i,-1)}>↑</button>}
              {canSwap(plan,events[i+1])&&<button className="btn" aria-label="往後移" onClick={()=>void move(events,i,1)}>↓</button>}
              <button className="btn" onClick={()=>openEditor(trip.id,plan)}>編輯</button>
              <button className="btn danger" onClick={()=>void removePlan(plan.id)}>刪除</button>
            </div>
          </div>)}
        </section>):<div className="empty">還沒有行程，點選「新增行程」開始規劃。</div>}
      </div>:data.trips.some(item=>groups.has(item.id))?data.trips.map(item=>{
        const entries=groups.get(item.id);
        if(!entries)return null;
        return <section className="scope-group" key={item.id}>
          <div className="scope-group-head"><h2>{item.name}</h2><button className="btn" onClick={()=>selectTrip(item.id)}>查看這趟</button></div>
          {entries.map(plan=><div className="scope-entry" key={plan.id}>
            <span className="scope-date">{plan.date||'未定'} {plan.time||''}</span>
            <div><strong>{plan.name}</strong><small>{plan.place||''}</small></div>
            <button className="btn" onClick={()=>openEditor(item.id,plan)}>編輯</button>
          </div>)}
        </section>;
      }):<div className="empty">目前沒有行程。選擇一趟旅行後即可新增。</div>}
    </>}
    {picking&&trip&&<div className="modalwrap" onClick={event=>{if(event.target===event.currentTarget)setPicking(false);}}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="pick-title" onKeyDown={event=>{if(event.key==='Escape')setPicking(false);}}>
        <header><h2 id="pick-title">從收藏加入行程</h2><button className="btn" aria-label="關閉" onClick={()=>setPicking(false)}>✕</button></header>
        {(()=>{const options=data.items.filter(item=>item.origin==='collection'&&item.type!=='商品');
          return options.length?<div className="library-list">{options.map(item=><article className="library-list-item" key={item.id}>
            <div className="library-list-main"><strong>{item.name}</strong><small>{item.type} · {item.place||item.city||item.country||'未分類'}</small></div>
            <div className="library-list-actions"><button className="btn primary" onClick={()=>{setPicking(false);openEditor(trip.id,undefined,item.id,{id:'',trip:trip.id,name:item.name,place:item.place,note:item.note});}}>加入</button></div>
          </article>)}</div>:<div className="empty">收藏庫還沒有景點、餐廳或店家。</div>;})()}
      </div>
    </div>}
    {editor&&<div className="modalwrap" onClick={event=>{if(event.target===event.currentTarget)setEditor(null);}}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="plan-title"
        onKeyDown={event=>{if(event.key==='Escape')setEditor(null);}}>
        <header><h2 id="plan-title">{editor.plan?'編輯行程':'新增行程'}</h2>
          <button className="btn" aria-label="關閉行程表單" onClick={()=>setEditor(null)}>✕</button>
        </header>
        <form id="editor" onSubmit={submit}>
          <label className="field">行程名稱 *<input name="name" maxLength={300} defaultValue={(editor.plan||editor.draft)?.name} autoFocus required/></label>
          <div className="two">
            <label className="field">日期 *<input name="date" type="date" required defaultValue={planDate((editor.plan||editor.draft)?.date)||trip?.start||''} min={trip?.start||undefined} max={trip?.end||undefined}/></label>
            <label className="field">時間<input name="time" type="time" defaultValue={(editor.plan||editor.draft)?.time}/></label>
          </div>
          <label className="field">地點<input name="place" maxLength={5000} defaultValue={(editor.plan||editor.draft)?.place}/></label>
          <div className="two">
            <label className="field">地址<input name="address" maxLength={5000} defaultValue={(editor.plan||editor.draft)?.address}/></label>
            <label className="field">交通方式<select name="transport" defaultValue={(editor.plan||editor.draft)?.transport||''}>{transports.map(value=><option key={value} value={value}>{value||'未指定'}</option>)}</select></label>
          </div>
          <label className="field">備註<input name="note" maxLength={5000} defaultValue={(editor.plan||editor.draft)?.note}/></label>
          {error&&<p className="notice" role="alert">{error}</p>}
          <div className="actions">
            <button className="btn primary" type="submit" disabled={busy}>{busy?'儲存中…':'儲存'}</button>
            <button className="btn" type="button" onClick={()=>setEditor(null)}>取消</button>
          </div>
        </form>
      </div>
    </div>}
  </>;
}
