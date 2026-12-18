'use client';
import {useState} from 'react';
import type {Trip} from '../lib/types';
import {useTripin} from './TripinShell';

/** 旅行總覽上的「同行者」：建立者產生邀請連結、移除旅伴；旅伴可以離開 */
export function ShareButton({trip}:{trip:Trip}){
 const [open,setOpen]=useState(false);
 const count=trip.members?.length||1;
 return <>
  <button className="btn" onClick={()=>setOpen(true)} aria-label={`同行者，共 ${count} 人`}>👥 同行者{count>1?` ${count}`:''}</button>
  {open&&<SharePanel trip={trip} onClose={()=>setOpen(false)}/>}
 </>;
}

function SharePanel({trip,onClose}:{trip:Trip;onClose:()=>void}){
 const {inviteLink,removeMember,leaveTrip,notify}=useTripin();
 const [link,setLink]=useState(''),[busy,setBusy]=useState(false);
 const owner=trip.role!=='editor';
 const members=trip.members?.length?trip.members:[];
 const creator=members.find(m=>m.role==='owner');

 async function make(fresh=false){
  if(fresh&&!window.confirm('產生新連結後，舊連結會失效（已加入的旅伴不受影響）。確定？'))return;
  setBusy(true);const url=await inviteLink(trip.id,fresh);setBusy(false);if(url)setLink(url);
 }
 async function copy(){
  try{await navigator.clipboard.writeText(link);notify('已複製邀請連結');}
  catch{notify('無法自動複製，請長按連結手動複製',true);}
 }
 async function share(){
  try{await navigator.share({title:`一起規劃「${trip.name}」`,text:`邀請你一起編輯旅點 TRIPIN 的「${trip.name}」`,url:link});}
  catch{/* 使用者取消分享 */}
 }

 return <div className="modalwrap" onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
  <div className="modal share-panel" role="dialog" aria-modal="true" aria-labelledby="share-title">
   <header><h2 id="share-title">同行者</h2><button className="btn" onClick={onClose} aria-label="關閉">✕</button></header>
   <p className="muted">{owner?`和旅伴一起編輯「${trip.name}」：購物清單、行程、錢包和旅行資訊都會共用。你的收藏庫不會分享。`:`你和大家一起編輯「${trip.name}」${creator?`，由 ${creator.name} 建立`:''}。`}</p>

   <ul className="share-members">
    {(members.length?members:[{userId:'me',name:'你',role:'owner' as const,me:true}]).map(m=><li key={m.userId}>
     <span className="avatar" aria-hidden="true">{m.name.slice(0,1).toUpperCase()}</span>
     <span className="who"><b>{m.name}{m.me?'（你）':''}</b><small>{m.role==='owner'?'建立者':'旅伴'}</small></span>
     {owner&&m.role!=='owner'&&<button className="btn danger" onClick={()=>void removeMember(trip.id,m.userId,m.name)}>移除</button>}
    </li>)}
   </ul>

   {owner?<div className="share-invite">
    {!link?<button className="btn primary" disabled={busy} onClick={()=>void make()}>{busy?'產生中…':'🔗 產生邀請連結'}</button>
    :<>
     <label className="field">邀請連結<input readOnly value={link} onFocus={event=>event.currentTarget.select()}/></label>
     <div className="actions">
      <button className="btn primary" onClick={()=>void copy()}>複製連結</button>
      {typeof navigator!=='undefined'&&'share' in navigator&&<button className="btn" onClick={()=>void share()}>分享到 LINE…</button>}
      <button className="btn" disabled={busy} onClick={()=>void make(true)}>重設連結</button>
     </div>
    </>}
    <small className="muted">拿到連結並登入旅點的人，都能一起編輯這趟旅行。連結 30 天內有效；只有你能刪除旅行或移除旅伴。</small>
   </div>
   :<div className="actions"><button className="btn danger" onClick={()=>void leaveTrip(trip.id)}>離開旅行</button></div>}
  </div>
 </div>;
}
