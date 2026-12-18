'use client';
import {useEffect,useRef,useState,type ChangeEvent,type PointerEvent} from 'react';
import {useTripin} from './TripinShell';

// 打開旅點時的開場畫面：可愛的行李箱「小旅」或自己的照片，點一下會跳、會說話。
// 每次打開 App（每個瀏覽階段）出現一次；可在「我的」關掉或換照片。

/** 開場的大字：每次打開隨機一句；也可以在開場畫面或「我的」改成自己的話 */
export const TRAVEL_LINES=['出門玩啦！','走，去看看世界','行李收好，準備出發','今天也好想去旅行','下一站，去哪裡好呢？','把好吃的都吃一遍','說走就走吧','慢慢走，好好玩','記得多拍幾張照片','旅行是最好的充電','帶著好心情出發','世界很大，一起去逛逛'];
const LINES=['下一站去哪裡？','伴手禮清單記得帶！','今天也要好好吃飯喔','行李箱還有空位嗎？','拍很多照片回來給我看','靠近想買的店，我會提醒你'];
const BURST=['♥','✈','★','📍','🎁'];
const seenKey='tripin-welcome-seen',offKey=(uid:string)=>`tripin-welcome-off:${uid}`;
const store={get:(s:Storage,k:string)=>{try{return s.getItem(k);}catch{return null;}},set:(s:Storage,k:string,v:string|null)=>{try{if(v===null)s.removeItem(k);else s.setItem(k,v);}catch{/* 私密瀏覽等情況存不了就算了 */}}};

export function welcomeEnabled(uid:string){return typeof window==='undefined'||store.get(localStorage,offKey(uid))!=='off';}
export function setWelcomeEnabled(uid:string,on:boolean){store.set(localStorage,offKey(uid),on?null:'off');}

function greeting(){const h=new Date().getHours();return h<5?'夜深了':h<11?'早安':h<14?'午安':h<18?'午後好':'晚安';}

/** 每次打開 App 出現一次 */
export function WelcomeSplash(){
 const {user}=useTripin();
 const [open,setOpen]=useState(false);
 useEffect(()=>{
  if(!welcomeEnabled(user.id)||store.get(sessionStorage,seenKey))return;
  store.set(sessionStorage,seenKey,'1');
  const t=window.setTimeout(()=>setOpen(true),0);return()=>window.clearTimeout(t);
 },[user.id]);
 return open?<Welcome onClose={()=>setOpen(false)}/>:null;
}

export function Welcome({onClose}:{onClose:()=>void}){
 const {data,welcome,changeWelcomePhoto,resetWelcomePhoto,welcomeText,changeWelcomeText}=useTripin();
 const [phrase]=useState(()=>TRAVEL_LINES[Math.floor(Math.random()*TRAVEL_LINES.length)]);
 const [writing,setWriting]=useState(false),[draft,setDraft]=useState('');
 const [line,setLine]=useState(''),[hop,setHop]=useState(0),[bits,setBits]=useState<{id:number;x:number;c:string}[]>([]);
 const [look,setLook]=useState({x:0,y:0}),[busy,setBusy]=useState(false);
 const taps=useRef(0),box=useRef<HTMLDivElement>(null),file=useRef<HTMLInputElement>(null),enter=useRef<HTMLButtonElement>(null);

 const today=new Date().toISOString().slice(0,10);
 const next=data.trips.filter(t=>t.start&&t.start>=today).sort((a,b)=>String(a.start).localeCompare(String(b.start)))[0];
 const days=next?.start?Math.round((new Date(`${next.start}T00:00:00`).getTime()-new Date(`${today}T00:00:00`).getTime())/86400000):null;
 const countdown=next?(days===0?`今天出發去「${next.name}」！`:`距離「${next.name}」還有 ${days} 天`):'還沒有下一趟旅行，想去哪裡？';

 useEffect(()=>{enter.current?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[onClose]);

 function poke(){
  taps.current+=1;
  const pool=next&&days!==null?[...LINES,`還有 ${days} 天就出發了！`]:LINES;
  setLine(taps.current>=6?'好啦好啦，我們出發吧！':pool[Math.floor(Math.random()*pool.length)]);
  setHop(h=>h+1);
  const id=Date.now();
  setBits(b=>[...b.slice(-12),...Array.from({length:4},(_,i)=>({id:id+i,x:Math.round(Math.random()*160-80),c:BURST[Math.floor(Math.random()*BURST.length)]}))]);
  window.setTimeout(()=>setBits(b=>b.filter(x=>x.id<id)),1300);
 }
 // 眼睛跟著手指／滑鼠
 function follow(e:PointerEvent<HTMLDivElement>){
  const r=box.current?.getBoundingClientRect();if(!r)return;
  const dx=(e.clientX-(r.left+r.width/2))/r.width,dy=(e.clientY-(r.top+r.height*.45))/r.height;
  setLook({x:Math.max(-1,Math.min(1,dx*2)),y:Math.max(-1,Math.min(1,dy*2))});
 }
 async function pick(event:ChangeEvent<HTMLInputElement>){
  const f=event.currentTarget.files?.[0];event.currentTarget.value='';if(!f)return;
  setBusy(true);await changeWelcomePhoto(f);setBusy(false);
 }

 return <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title" onPointerMove={follow}>
  <div className="welcome-card">
   <p className="welcome-hello">{greeting()}，歡迎回到旅點</p>
   {writing?<form className="welcome-write" onSubmit={async event=>{event.preventDefault();if(await changeWelcomeText(draft))setWriting(false);}}>
     <label className="sr-only" htmlFor="welcome-words">開場的話</label>
     <input id="welcome-words" value={draft} maxLength={40} autoFocus placeholder="寫一句給自己的話，例如：出門玩啦！" onChange={event=>setDraft(event.target.value)}/>
     <div className="welcome-write-actions">
      <button type="submit" className="btn primary">儲存</button>
      {welcomeText&&<button type="button" className="btn" onClick={async()=>{if(await changeWelcomeText(''))setWriting(false);}}>用隨機旅遊話語</button>}
      <button type="button" className="btn" onClick={()=>setWriting(false)}>取消</button>
     </div>
    </form>
   :<h2 className="welcome-words" id="welcome-title">{welcomeText||phrase}</h2>}
   <div className="welcome-stage" ref={box}>
    {line&&<div className="welcome-bubble" key={hop} role="status">{line}</div>}
    <button type="button" className={`welcome-hero${hop?' hop':''}`} key={`hero${hop}`} onClick={poke} aria-label={welcome?'點一下你的照片':'點一下小旅行箱'}>
     {welcome?<span className="welcome-photo" style={{backgroundImage:`url('${welcome}')`}}/>:<Mascot look={look}/>}
    </button>
    {bits.map(b=><span key={b.id} className="welcome-bit" aria-hidden="true" style={{['--x' as string]:`${b.x}px`}}>{b.c}</span>)}
   </div>
   <p className="welcome-count">{countdown}</p>
   <p className="welcome-tip muted">{welcome?'點照片和它打招呼':'點點看小旅行箱'}</p>
   <button ref={enter} type="button" className="btn primary welcome-enter" onClick={onClose}>進入旅點</button>
   <div className="welcome-tools">
    <button type="button" className="j-link" onClick={()=>{setDraft(welcomeText);setWriting(true);}}>✏️ 改成我的話</button>
    <button type="button" className="j-link" disabled={busy} onClick={()=>file.current?.click()}>{busy?'上傳中…':welcome?'📷 換照片':'📷 換成我的照片'}</button>
    {welcome&&<button type="button" className="j-link" disabled={busy} onClick={async()=>{setBusy(true);await resetWelcomePhoto();setBusy(false);}}>用回小旅行箱</button>}
    <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick}/>
   </div>
  </div>
 </div>;
}

/** 小旅：圓圓的行李箱，眼睛會跟著看 */
export function Mascot({look}:{look:{x:number;y:number}}){
 const px=look.x*3.2,py=look.y*2.6;
 return <svg viewBox="0 0 200 220" width="190" height="209" aria-hidden="true">
  <ellipse cx="100" cy="206" rx="58" ry="8" fill="#E6DCCB"/>
  <path d="M74 42v-14a10 10 0 0 1 10-10h32a10 10 0 0 1 10 10v14" fill="none" stroke="#3F6A5D" strokeWidth="9" strokeLinecap="round"/>
  <rect x="30" y="40" width="140" height="150" rx="34" fill="#8DB2A2"/>
  <rect x="30" y="40" width="140" height="150" rx="34" fill="none" stroke="#3F6A5D" strokeWidth="5"/>
  <path d="M30 120h140" stroke="#7AA392" strokeWidth="4"/>
  <rect x="44" y="134" width="34" height="24" rx="6" fill="#F4B183" transform="rotate(-8 61 146)"/>
  <text x="61" y="151" fontSize="11" textAnchor="middle" fill="#4A2E1A" transform="rotate(-8 61 146)">TPE</text>
  <circle cx="140" cy="150" r="13" fill="#FBF7EF"/><path d="M134 150h12M140 144v12" stroke="#C9785B" strokeWidth="3" strokeLinecap="round"/>
  <g className="mascot-eyes">
   <ellipse cx="78" cy="86" rx="13" ry="15" fill="#fff"/><ellipse cx="122" cy="86" rx="13" ry="15" fill="#fff"/>
   <circle cx={78+px} cy={88+py} r="7" fill="#2F3A35"/><circle cx={122+px} cy={88+py} r="7" fill="#2F3A35"/>
   <circle cx={80+px} cy={85+py} r="2.2" fill="#fff"/><circle cx={124+px} cy={85+py} r="2.2" fill="#fff"/>
  </g>
  <ellipse cx="60" cy="106" rx="9" ry="5" fill="#F4B183" opacity=".7"/><ellipse cx="140" cy="106" rx="9" ry="5" fill="#F4B183" opacity=".7"/>
  <path d="M90 104q10 9 20 0" fill="none" stroke="#2F3A35" strokeWidth="4" strokeLinecap="round"/>
  <circle cx="58" cy="194" r="9" fill="#3F6A5D"/><circle cx="142" cy="194" r="9" fill="#3F6A5D"/>
 </svg>;
}

/** 「我的」頁面裡的設定 */
export function WelcomeSettings(){
 const {user,welcome,changeWelcomePhoto,resetWelcomePhoto,welcomeText,changeWelcomeText}=useTripin();
 const [words,setWords]=useState(welcomeText);
 const [on,setOn]=useState(()=>welcomeEnabled(user.id)),[preview,setPreview]=useState(false),[busy,setBusy]=useState(false);
 const file=useRef<HTMLInputElement>(null);
 return <section className="card welcome-settings">
  <h2>開場畫面</h2>
  <p className="muted">打開旅點時先看到{welcome?'你的照片':'小旅行箱'}和一句{welcomeText?`「${welcomeText}」`:'隨機的旅遊話語'}，點圖案會跟你打招呼。</p>
  <div className="welcome-settings-row">
   <span className="welcome-thumb">{welcome?<span className="welcome-photo" style={{backgroundImage:`url('${welcome}')`}}/>:<Mascot look={{x:0,y:0}}/>}</span>
   <div className="actions" style={{margin:0}}>
    <button type="button" className="btn" disabled={busy} onClick={()=>file.current?.click()}>{busy?'上傳中…':'📷 換成我的照片'}</button>
    {welcome&&<button type="button" className="btn" disabled={busy} onClick={async()=>{setBusy(true);await resetWelcomePhoto();setBusy(false);}}>用回小旅行箱</button>}
    <button type="button" className="btn" onClick={()=>setPreview(true)}>預覽</button>
   </div>
   <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async event=>{const f=event.currentTarget.files?.[0];event.currentTarget.value='';if(!f)return;setBusy(true);await changeWelcomePhoto(f);setBusy(false);}}/>
  </div>
  <form className="welcome-words-setting" onSubmit={event=>{event.preventDefault();void changeWelcomeText(words);}}>
   <label className="field">開場的話<input value={words} maxLength={40} placeholder="留空＝每次隨機一句旅遊話語（例如：出門玩啦！）" onChange={event=>setWords(event.target.value)}/></label>
   <div className="actions" style={{margin:0}}>
    <button type="submit" className="btn">儲存文字</button>
    {welcomeText&&<button type="button" className="btn" onClick={()=>{setWords('');void changeWelcomeText('');}}>用隨機旅遊話語</button>}
   </div>
  </form>
  <label className="welcome-toggle"><input type="checkbox" checked={on} onChange={event=>{setOn(event.target.checked);setWelcomeEnabled(user.id,event.target.checked);}}/> 每次打開旅點時顯示</label>
  {preview&&<Welcome onClose={()=>setPreview(false)}/>}
 </section>;
}
