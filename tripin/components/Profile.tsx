'use client';

import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import Link from 'next/link';
import {useTripin} from './TripinShell';
import {RADII} from './GpsReminder';
import {WelcomeSettings} from './Welcome';

const maxBackupBytes=10*1024*1024;

export function Profile(){
  const {user,data,exportBackup,importBackup,savePreferences,signOut,notify}=useTripin();
  const input=useRef<HTMLInputElement>(null);
  const active=useRef(false);
  const [busy,setBusy]=useState(false);
  const radius=RADII.includes(data.shoppingReminderRadius)?data.shoppingReminderRadius:300;
  const permission=typeof window!=='undefined'&&'Notification' in window?Notification.permission:'unsupported';

  useEffect(()=>{
    active.current=true;
    return ()=>{active.current=false;};
  },[]);

  function downloadBackup(){
    const url=URL.createObjectURL(new Blob([exportBackup()],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;
    link.download=`tripin-backup-${new Date().toISOString().slice(0,10)}.json`;
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    notify('已開始下載備份（不含照片）。');
  }

  async function restoreBackup(event:ChangeEvent<HTMLInputElement>){
    const field=event.currentTarget;
    const file=field.files?.[0];
    field.value='';
    if(!file)return;
    if(file.size>maxBackupBytes){notify('備份檔超過 10 MB。',true);return;}
    setBusy(true);
    try{await importBackup(await file.text());}
    finally{if(active.current)setBusy(false);}
  }

  return <>
    <div className="top"><div><h1>個人中心</h1><div className="muted">帳號、提醒設定、資料備份與意見回饋</div></div></div>
    <div className="v4-profile">
      <section className="v3-panel">
        <div className="v4-avatar" aria-hidden="true">👤</div>
        <h2>{user.email||'旅點使用者'}</h2>
        <p className="muted">旅點 TRIPIN · Beta 雲端同步</p>
        <div className="actions">
          <Link className="btn" href="/reset-password">變更密碼</Link>
          <button className="btn" onClick={()=>void signOut()}>登出</button>
        </div>
      </section>
      <WelcomeSettings/>
      <section className="v3-panel">
        <h2>帳號與設定</h2>
        <div className="v4-setting">👤 帳號 <span>{user.email}</span></div>
        <div className="v4-setting">☁️ 雲端同步 <span>已開啟：換手機、平板或電腦登入，看到的是同一份資料</span></div>
        <div className="v4-setting">📍 GPS 提醒距離
          <select aria-label="GPS 提醒距離" value={radius} onChange={event=>void savePreferences({reminderEnabled:data.reminderEnabled,radius:Number(event.target.value)})}>
            {RADII.map(r=><option key={r} value={r}>{r} 公尺</option>)}
          </select>
        </div>
        <div className="v4-setting">🔔 系統通知 <span>{permission==='granted'?'已允許':permission==='denied'?'已封鎖（請到瀏覽器網站設定開啟）':permission==='unsupported'?'此瀏覽器不支援':'尚未允許'}</span>
          {permission==='default'&&<button className="btn" onClick={async()=>{const result=await Notification.requestPermission();notify(result==='granted'?'已允許系統通知':'未允許系統通知，仍會在網頁中顯示提醒。');}}>允許通知</button>}
        </div>
        <p className="muted">定位只在你啟用提醒且網頁開啟時使用，位置不會上傳或保存。店家與提醒開關請到「購物清單 → 提醒設定與店家」。</p>

        <h3>資料備份與還原</h3>
        <p className="muted">匯出目前帳號的資料為 JSON（不含照片）。匯入可讀取旅點 TRIPIN 本機版或本站匯出的備份，資料會全部「新增」到你的帳號，不會覆蓋或刪除現有資料。</p>
        <div className="actions">
          <button className="btn" disabled={busy} onClick={downloadBackup}>匯出備份 JSON</button>
          <button className="btn" disabled={busy} onClick={()=>input.current?.click()}>{busy?'匯入中…':'匯入備份 JSON'}</button>
          <input hidden ref={input} type="file" accept=".json,application/json" aria-label="選擇備份檔案" onChange={restoreBackup}/>
        </div>

        <h3>Beta 測試</h3>
        <div className="actions">
          <Link className="btn" href="/beta">Beta 體驗指南</Link>
          <Link className="btn primary" href="/feedback">意見回饋</Link>
        </div>
      </section>
    </div>
  </>;
}
