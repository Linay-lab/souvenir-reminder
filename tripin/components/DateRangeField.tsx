'use client';
import {useState} from 'react';

// 像訂住宿一樣選日期：先點出發日，再點回程日。日期一律用 YYYY-MM-DD 字串保存。
const pad=(n:number)=>String(n).padStart(2,'0');
const iso=(y:number,m:number,d:number)=>`${y}-${pad(m+1)}-${pad(d)}`;
const show=(value:string)=>value?value.replaceAll('-','/'):'';
const today=()=>{const t=new Date();return iso(t.getFullYear(),t.getMonth(),t.getDate());};
function nights(start:string,end:string){if(!start||!end)return 0;const a=new Date(`${start}T00:00:00`),b=new Date(`${end}T00:00:00`);return Math.round((b.getTime()-a.getTime())/86400000);}
function monthOf(value:string){const [y,m]=(value||today()).split('-').map(Number);return {y,m:m-1};}

export function DateRangeField({start,end,onChange}:{start:string;end:string;onChange:(start:string,end:string)=>void}){
 const [open,setOpen]=useState(false);
 const [picking,setPicking]=useState<'start'|'end'>('start');
 const [view,setView]=useState(()=>monthOf(start));
 const n=nights(start,end);

 function openAt(which:'start'|'end'){setPicking(which==='end'&&start?'end':'start');setView(monthOf(which==='end'?(end||start):start));setOpen(true);}
 function pick(day:string){
  if(picking==='start'||!start||day<start){onChange(day,'');setPicking('end');return;}
  onChange(start,day);setPicking('start');setOpen(false);
 }
 function shift(delta:number){setView(v=>{const d=new Date(v.y,v.m+delta,1);return {y:d.getFullYear(),m:d.getMonth()};});}

 const first=new Date(view.y,view.m,1).getDay(),days=new Date(view.y,view.m+1,0).getDate(),now=today();
 const cells:(string|null)[]=[...Array(first).fill(null),...Array.from({length:days},(_,i)=>iso(view.y,view.m,i+1))];

 return <div className="field drp">
  <label id="drp-label">旅行日期</label>
  <div className="drp-boxes" role="group" aria-labelledby="drp-label">
   <button type="button" className={`drp-box${open&&picking==='start'?' on':''}`} onClick={()=>openAt('start')} aria-label={`出發日期 ${show(start)||'未選擇'}`}>
    <small>出發</small><b>{show(start)||'選擇日期'}</b>
   </button>
   <span className="drp-arrow" aria-hidden="true">→</span>
   <button type="button" className={`drp-box${open&&picking==='end'?' on':''}`} onClick={()=>openAt('end')} aria-label={`回程日期 ${show(end)||'未選擇'}`}>
    <small>回程</small><b>{show(end)||'選擇日期'}</b>
   </button>
  </div>
  {n>0&&<div className="drp-nights">{n} 晚 {n+1} 天</div>}
  {open&&<div className="drp-cal">
   <div className="drp-hint">{picking==='start'?'請點出發日期':'請點回程日期'}</div>
   <div className="drp-head">
    <button type="button" className="btn" onClick={()=>shift(-1)} aria-label="上個月">‹</button>
    <b aria-live="polite">{view.y} 年 {view.m+1} 月</b>
    <button type="button" className="btn" onClick={()=>shift(1)} aria-label="下個月">›</button>
   </div>
   <div className="drp-grid drp-week" aria-hidden="true">{['日','一','二','三','四','五','六'].map(w=><span key={w}>{w}</span>)}</div>
   <div className="drp-grid">{cells.map((day,i)=>{
    if(!day)return <span key={`b${i}`}/>;
    const edge=day===start||day===end,inside=!!start&&!!end&&day>start&&day<end;
    return <button type="button" key={day} className={`drp-day${edge?' edge':''}${inside?' in':''}${day===now?' today':''}`} aria-pressed={edge} aria-label={`${view.y}年${view.m+1}月${Number(day.slice(8))}日`} onClick={()=>pick(day)}>{Number(day.slice(8))}</button>;
   })}</div>
   <div className="drp-foot">
    <button type="button" className="btn" onClick={()=>{onChange('','');setPicking('start');}}>清除日期</button>
    <button type="button" className="btn" onClick={()=>setOpen(false)}>完成</button>
   </div>
  </div>}
 </div>;
}
