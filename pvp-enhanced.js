/* ===== PVP ENHANCED - Hỗ trợ tất cả loại câu hỏi ===== */
// Override pvpPickQ để xử lý tất cả loại câu hỏi
(function(){
  
// Store original if needed
const _originalPickQ = window.pvpPickQ;

window.pvpPickQ = function(subs){
  const pool=PQS.filter(q=>subs.includes(q[0]));
  const used=new Set();const qs=[];
  for(let i=0;i<PVP.ROUNDS;i++){
    const avail=pool.filter((_,idx)=>!used.has(idx));
    if(!avail.length)break;
    const ridx=Math.floor(Math.random()*avail.length);
    const q=avail[ridx];
    used.add(pool.indexOf(q));
    
    // Determine question type
    const qtype=q[3]===null?'fill':
      q[3]===TF||q[3].length===2?'tf':
      Array.isArray(q[3])&&q[3].length===4?'mc4':
      q[3].m?'match':
      q[3].o?'order':
      q[3].s?'select':'mc';
    
    let qdata={sub:q[0],diff:q[1],text:q[2],type:qtype,exp:q[5]};
    
    if(qtype==='mc4'||qtype==='mc'){
      const opts=q[3].map((t,i)=>({t,i})).sort(()=>Math.random()-.5);
      qdata.opts=opts.map(o=>o.t);
      qdata.ans=opts.findIndex(o=>o.i===q[4]);
    }else if(qtype==='tf'){
      qdata.opts=q[3];
      qdata.ans=q[4];
    }else if(qtype==='fill'){
      qdata.acceptedAnswers=(Array.isArray(q[4])?q[4]:[q[4]]).map(a=>nm(a));
    }else if(qtype==='match'){
      qdata.pairs=q[3].m;
      qdata.rightChoices=[...new Set(q[3].m.map(p=>p[1]))].sort(()=>Math.random()-.5);
    }else if(qtype==='order'){
      qdata.correctOrder=q[3].o;
      qdata.items=q[3].o.map((t,i)=>({t,i})).sort(()=>Math.random()-.5);
    }else if(qtype==='select'){
      qdata.allItems=q[3].s;
      qdata.correctIndices=q[3].a;
    }
    qs.push(qdata);
  }
  return qs;
};

// Helper functions for different answer types
window.pvpAnsFill = function(){
  const v=document.getElementById('pvp_fi')?.value?.trim();
  pvpAns(v||null);
};

window.pvpAnsMatch = function(){
  const q=PVP.state.questions[PVP.state.round];
  const ans=q.pairs.map(([l],i)=>PVP.matchAnswers[i]===q.pairs[i][1]);
  const score=ans.filter(Boolean).length/ans.length;
  pvpAns(score);
};

window.pvpAnsOrder = function(){
  const q=PVP.state.questions[PVP.state.round];
  const ans=PVP.orderSel.map((it,idx)=>it.i===idx).filter(Boolean).length/q.items.length;
  pvpAns(ans);
};

window.pvpAnsSelect = function(){
  const q=PVP.state.questions[PVP.state.round];
  const correct=PVP.selectAns.filter(i=>q.correctIndices.includes(i)).length;
  const wrong=PVP.selectAns.filter(i=>!q.correctIndices.includes(i)).length;
  const total=q.correctIndices.length;
  const score=Math.max(0,(correct-wrong)/total);
  pvpAns(score);
};

// Override pvpTryResolve để xử lý scoring
const _originalTryResolve = window.pvpTryResolve;
window.pvpTryResolve = function(){
  if(!PVP.state||PVP.state.status!=='playing')return;
  const r=PVP.state.round,st=PVP.state;
  if(st[`r${r}_done`])return;
  const p1=st.p1,p2=st.p2;
  if(p1.ans===null||p2.ans===null)return;
  const q=st.questions[r];
  
  // Handle scoring: some questions return 0-1 score, some return exact answer
  let p1ok, p2ok;
  if(q.type==='mc4'||q.type==='mc'||q.type==='tf'){
    p1ok = p1.ans===q.ans;
    p2ok = p2.ans===q.ans;
  }else if(q.type==='fill'){
    p1ok = q.acceptedAnswers.some(a=>nm(p1.ans)===a);
    p2ok = q.acceptedAnswers.some(a=>nm(p2.ans)===a);
  }else{
    // match, order, select return 0-1 score
    p1ok = typeof p1.ans==='number' && p1.ans>=0.5;
    p2ok = typeof p2.ans==='number' && p2.ans>=0.5;
  }
  
  let winner='draw';
  if(p1ok&&p2ok)winner=p1.ansTime<=p2.ansTime?'p1':'p2';
  else if(p1ok)winner='p1';
  else if(p2ok)winner='p2';
  
  let hp1=p1.hp,hp2=p2.hp;
  const logs=[...(st.log||[])];
  
  if(winner!=='draw'){
    const wp=st[winner];
    const fast=(wp.ansTime-(st.roundStart||0))/1000<PVP.TIME/2;
    const dmg=Math.round(PVP.DMG*([1,1.4,1.9][q.diff-1]||1)*(fast?1.3:1));
    if(winner==='p1')hp2=Math.max(0,hp2-dmg);else hp1=Math.max(0,hp1-dmg);
    logs.push({t:'ok',m:`⚔️ ${st[winner].name} đúng trước → gây ${dmg} ST${fast?' ⚡':''}`});
  }else{
    logs.push({t:'info',m:`Vòng ${r+1}: không ai ghi điểm.`});
  }
  
  const next=r+1,totalRounds=st.questions?.length||PVP.ROUNDS;
  const gameOver=hp1<=0||hp2<=0||next>=totalRounds;
  const ns={...st,
    p1:{...p1,hp:hp1},p2:{...p2,hp:hp2},
    [`r${r}_done`]:true,[`r${r}_winner`]:winner,
    log:logs
  };
  
  if(gameOver){
    ns.status='finished';
    ns.winner=hp1<=0?'p2':hp2<=0?'p1':hp1>hp2?'p1':hp2>hp1?'p2':'draw';
  }else{
    ns.round=next;
    ns.roundStart=Date.now();
    ns.p1.ans=null;ns.p1.ansTime=null;
    ns.p2.ans=null;ns.p2.ansTime=null;
  }
  
  PVP.state=ns;
  pvpBroadcast(ns);
};

// Override pvpDrawBattle
const _originalDrawBattle = window.pvpDrawBattle;
window.pvpDrawBattle = function(){
  clearInterval(PVP.timerIv);
  const st=PVP.state,r=st.round||0,q=st.questions?.[r];
  if(!q){app.innerHTML=H()+`<div class=c><p class=mu>Đang tải...</p></div>`;return}
  
  const me=PVP.role==='p1'?st.p1:st.p2;
  const op=PVP.role==='p1'?st.p2:st.p1;
  const myHp=Math.max(0,me?.hp??PVP.HP),opHp=Math.max(0,op?.hp??PVP.HP);
  const done=st[`r${r}_done`];
  const rw=st[`r${r}_winner`];
  const diff=['Dễ','Vừa','Khó'][q.diff-1]||'?';
  const sj=SJ[q.sub]||['?','?'];
  const logs=st.log||[];
  
  const qtype=q.type||'mc4';
  const typeIcons={mc4:'📝',tf:'✓✗',fill:'✍️',match:'🔗',order:'🔢',select:'☑️',mc:'📝'};
  const typeNames={mc4:'Trắc nghiệm',tf:'Đúng/Sai',fill:'Điền',match:'Ghép đôi',order:'Sắp xếp',select:'Chọn nhiều',mc:'Trắc nghiệm'};
  
  let opts='';
  if(done){
    const me2=rw===PVP.role,draw=rw==='draw';
    // Show answer
    if(qtype==='mc4'||qtype==='mc'||qtype==='tf'){
      opts=q.opts.map((o,i)=>`<button class=o style="${i===q.ans?'border-color:var(--ac);font-weight:700;background:var(--ac)11':''}" disabled>${qtype==='mc4'?'ABCD'[i]+'. ':''}${o}</button>`).join('');
    }else if(qtype==='fill'){
      opts=`<div style="padding:14px;background:var(--ac)11;border:2px solid var(--ac);border-radius:8px;margin:8px 0"><b style="color:var(--ac)">Đáp án:</b> ${q.acceptedAnswers[0]}</div>`;
    }else if(qtype==='match'){
      opts=q.pairs.map(([l,r])=>`<div class=row style="background:var(--ac)11;border-left:3px solid var(--ac)"><span>${l}</span><span><b>${r}</b></span></div>`).join('');
    }else if(qtype==='order'){
      opts=`<div style="padding:12px;background:var(--ac)11;border-radius:8px"><b style="color:var(--ac)">Thứ tự:</b> ${q.correctOrder.join(' → ')}</div>`;
    }else if(qtype==='select'){
      opts=q.allItems.map((it,i)=>`<div style="padding:8px;border-radius:6px;background:${q.correctIndices.includes(i)?'var(--ac)11':'var(--tb)'};border:2px solid ${q.correctIndices.includes(i)?'var(--ac)':'var(--ln)'};margin:4px 0">${q.correctIndices.includes(i)?'✅ ':'⬜ '}${it}</div>`).join('');
    }
    
    opts+=`<div class="fb ${draw?'':'g'}" style="margin-top:12px;border-width:2px;border-color:${draw?'var(--ln)':me2?'var(--ac)':'var(--rd)'}">
      <p style="font-weight:700;font-size:1.1rem;margin:4px 0">${draw?'🤝 Hòa!':me2?'⚔️ Bạn thắng vòng này!':'💥 Đối thủ thắng!'}</p>
      <p class=ex style="margin:4px 0;font-size:.95rem">${q.exp}</p>
    </div>`;
    
  }else if(PVP.answered){
    opts=`<div style="text-align:center;padding:24px;background:linear-gradient(135deg,var(--gd)22,var(--pn));border-radius:12px;border:2px solid var(--gd);box-shadow:0 4px 12px var(--gd)33">
      <div style="font-size:2.5rem;margin:0;animation:spin 1s linear infinite">⏳</div>
      <p style="color:var(--gd);font-weight:700;font-size:1.1rem;margin:8px 0">Đã trả lời!</p>
      <p class=mu style="margin:0">Chờ đối thủ...</p>
    </div>`;
    
  }else{
    // Interactive input
    if(qtype==='mc4'||qtype==='mc'){
      opts=q.opts.map((o,i)=>`<button class=o onclick="pvpAns(${i})" style="text-align:left">${qtype==='mc4'?'<b>'+['A','B','C','D'][i]+'.</b> ':''}${o}</button>`).join('');
    }else if(qtype==='tf'){
      opts=`<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">${q.opts.map((o,i)=>`<button class=o onclick="pvpAns(${i})" style="font-size:1.2rem;padding:16px;font-weight:700">${o}</button>`).join('')}</div>`;
    }else if(qtype==='fill'){
      opts=`<div style="display:flex;gap:8px"><input id=pvp_fi type=text autocomplete=off placeholder="Nhập đáp án..." style="flex:1;font-size:1.1rem;padding:14px" onkeydown="if(event.key==='Enter')pvpAnsFill()"><button class=b onclick=pvpAnsFill() style="padding:14px 24px;font-size:1.05rem">✅ Trả lời</button></div>`;
      setTimeout(()=>document.getElementById('pvp_fi')?.focus(),100);
    }else if(qtype==='match'){
      PVP.matchAnswers=PVP.matchAnswers||{};
      opts=q.pairs.map(([l],i)=>`<div class=row style="gap:12px"><span style="flex:1;font-weight:600">${l}</span><select id=pm${i} onchange="PVP.matchAnswers[${i}]=this.value" style="flex:1;padding:8px;font-size:1rem"><option value="">─ Chọn ─</option>${q.rightChoices.map(r=>`<option ${PVP.matchAnswers[i]===r?'selected':''}>${r}</option>`).join('')}</select></div>`).join('')+`<button class=b onclick=pvpAnsMatch() style="margin-top:12px;width:100%;padding:12px">✅ Trả lời</button>`;
    }else if(qtype==='order'){
      PVP.orderSel=PVP.orderSel||[];
      const remaining=q.items.filter(it=>!PVP.orderSel.some(s=>s.i===it.i));
      opts=`<div style="background:var(--ac)11;padding:12px;border-radius:8px;min-height:60px;border:2px dashed var(--ac);margin-bottom:12px"><b style="color:var(--ac)">Thứ tự:</b><br>${PVP.orderSel.length?'<div style="margin-top:6px">'+PVP.orderSel.map((it,idx)=>`<span style="display:inline-block;padding:6px 12px;background:var(--ac);color:var(--bg);border-radius:6px;margin:4px;font-weight:600">${idx+1}. ${it.t}</span>`).join('')+'</div>':'<span class=mu>(chưa chọn)</span>'}</div>`;
      opts+=remaining.map(it=>`<button class=o onclick="PVP.orderSel.push({t:\`${it.t.replace(/`/g,'\\`')}\`,i:${it.i}});pvpDrawBattle()" style="margin:4px">${it.t}</button>`).join('');
      if(PVP.orderSel.length)opts+=`<div style="margin-top:12px;display:flex;gap:8px"><button onclick="PVP.orderSel=[];pvpDrawBattle()" style="flex:1;padding:10px">🔄 Làm lại</button><button class=b onclick=pvpAnsOrder() ${PVP.orderSel.length===q.items.length?'':'disabled'} style="flex:2;padding:10px">✅ Trả lời</button></div>`;
    }else if(qtype==='select'){
      PVP.selectAns=PVP.selectAns||[];
      opts=q.allItems.map((it,i)=>`<button class="${PVP.selectAns.includes(i)?'b':'o'}" onclick="PVP.selectAns.includes(${i})?PVP.selectAns=PVP.selectAns.filter(x=>x!==${i}):PVP.selectAns.push(${i});pvpDrawBattle()" style="margin:4px;text-align:left;display:block;width:100%">${PVP.selectAns.includes(i)?'✅ ':'☐ '}${it}</button>`).join('');
      opts+=`<button class=b onclick=pvpAnsSelect() style="margin-top:12px;width:100%;padding:12px" ${PVP.selectAns.length?'':'disabled'}>✅ Trả lời (${PVP.selectAns.length})</button>`;
    }
  }
  
  const meShake=done&&rw!==PVP.role&&rw!=='draw'?'shake':'';
  const opShake=done&&rw===PVP.role?'shake':'';
  
  app.innerHTML=H()+`
  <div class=c style="padding:12px;background:linear-gradient(to bottom,${['#fdae6122','#fdd49e22','#f4a58222'][q.diff-1]||'#ddd2'},var(--pn));border:2px solid ${['var(--ac)','var(--gd)','var(--rd)'][q.diff-1]}">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
      <span style="font-weight:700;font-size:1.05rem">${typeIcons[qtype]} Câu ${r+1}/${st.questions?.length||PVP.ROUNDS} · ${typeNames[qtype]}</span>
      <span id=pvp_tc style="font-weight:700;font-size:1.2rem;color:var(--gd)">⏱ ${PVP.TIME}s</span>
    </div>
    <div style="height:10px;background:var(--tb);border-radius:6px;margin:8px 0;overflow:hidden;box-shadow:inset 0 2px 4px #0003">
      <div id=pvp_tb style="height:100%;width:100%;background:linear-gradient(90deg,var(--ac),var(--gd));transition:width .1s linear;border-radius:6px"></div>
    </div>
    <div style="display:flex;gap:10px;font-size:.85rem;color:var(--mu);flex-wrap:wrap">
      <span>${sj[1]} ${sj[0]}</span><span>·</span>
      <span style="color:${['var(--ac)','var(--gd)','var(--rd)'][q.diff-1]};font-weight:600">${diff} ${'★'.repeat(q.diff)}</span>
    </div>
  </div>
  
  <div class=ar style="margin:16px 0;padding:12px;background:linear-gradient(135deg,var(--pn),var(--bg));border-radius:12px">
    <div class="sp ${meShake}" style="transform-origin:center">
      <span class=e style="font-size:3.5rem">🧙</span>
      <small style="font-weight:700;color:var(--ac);font-size:.95rem">${me?.name||'Bạn'}</small>
      <small style="font-size:.85rem">❤️ ${myHp}/${PVP.HP}</small>
      ${pvpBar(myHp,'var(--ac)')}
    </div>
    <div style="font-size:2.5rem;animation:${done&&rw!=='draw'?'spin 0.6s':'none'};display:inline-block">⚔️</div>
    <div class="sp ${opShake}" style="transform-origin:center">
      <span class=e style="font-size:3.5rem">🧙</span>
      <small style="font-weight:700;color:var(--rd);font-size:.95rem">${op?.name||'Đối thủ'}</small>
      <small style="font-size:.85rem">❤️ ${opHp}/${PVP.HP}</small>
      ${pvpBar(opHp,'var(--rd)')}
    </div>
  </div>
  
  <div class=c>
    <div class=q style="font-size:1.2rem;margin-bottom:14px;padding:12px;background:var(--bg);border-left:4px solid var(--ac);border-radius:8px">${q.text}</div>
    ${opts}
  </div>
  
  ${logs.length?`<details style="margin:10px 0" open>
    <summary style="color:var(--ac);font-weight:700;cursor:pointer;padding:10px;background:var(--pn);border:1px solid var(--ln);border-radius:8px">
      📜 Nhật ký (${logs.length})
    </summary>
    <div style="max-height:160px;overflow-y:auto;padding:10px;background:var(--pn);border:1px solid var(--ln);border-top:none;border-radius:0 0 8px 8px;font-size:.9rem">
      ${[...logs].reverse().slice(0,10).map((l,i)=>`<p style="color:${l.t==='ok'?'var(--ac)':'var(--mu)'};padding:6px 0;border-bottom:${i<Math.min(9,logs.length-1)?'1px solid var(--ln)':'none'};margin:0;line-height:1.4">${l.m}</p>`).join('')}
    </div>
  </details>`:''}
  
  <button class=l onclick=pvpLeave()>← Thoát</button>`;
  
  if(!done){
    const start=st.roundStart||Date.now();
    PVP.timerIv=setInterval(()=>{
      const left=Math.max(0,PVP.TIME-(Date.now()-start)/1000);
      const tc=document.getElementById('pvp_tc'),tb=document.getElementById('pvp_tb');
      if(tc)tc.textContent=`⏱ ${Math.ceil(left)}s`;
      if(tb)tb.style.width=(left/PVP.TIME*100)+'%';
      if(left<=0){
        clearInterval(PVP.timerIv);
        if(!PVP.answered){
          if(qtype==='fill')pvpAnsFill();
          else if(qtype==='match')pvpAnsMatch();
          else if(qtype==='order')pvpAnsOrder();
          else if(qtype==='select')pvpAnsSelect();
          else pvpAns(null);
        }
      }
    },100);
  }
  
  if(done&&PVP.state.status==='playing'){
    setTimeout(()=>{
      PVP.answered=false;
      PVP.matchAnswers={};
      PVP.orderSel=[];
      PVP.selectAns=[];
      if(PVP.state?.status==='playing')pvpDrawBattle();
    },2500);
  }
};

console.log('✅ PvP Enhanced loaded - All question types supported!');
})();
