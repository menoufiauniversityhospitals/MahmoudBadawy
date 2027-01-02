const CFG={apiKey:"AIzaSyCEua64JroOpW_1zgdTte8HA_aYPRRtk9w",authDomain:"interns-program.firebaseapp.com",projectId:"interns-program",storageBucket:"interns-program.firebasestorage.app",messagingSenderId:"751304195248",appId:"1:751304195248:web:f89729f91dbfc3df688f75"};
const ADMINS=['mD6luyDxEaSn6baoBYNdHqa6gB12'];
const ADMIN=ADMINS[0];   // main admin (kept for old references)
const isAdminUid=u=>ADMINS.includes(u);
firebase.initializeApp(CFG);
// App Check: paste the reCAPTCHA Enterprise SITE key here (public key). Empty = off.
// Needs firebase-app-check-compat.js in the HTML page.
const APPCHECK_KEY='';
function appCheckOn(app){
  if(!APPCHECK_KEY)return;
  if(!app.appCheck)return console.error('App Check: firebase-app-check-compat.js is not loaded');
  try{app.appCheck().activate(new firebase.appCheck.ReCaptchaEnterpriseProvider(APPCHECK_KEY),true)}catch(x){console.error('App Check',x)}
}
appCheckOn(firebase.app());
const auth=firebase.auth(),db=firebase.firestore();
// some networks stall the default streaming connection; let the SDK fall back
db.settings({experimentalAutoDetectLongPolling:true,merge:true});
// second app: creating a student account must not sign the admin out
const app2=firebase.initializeApp(CFG,'second');
appCheckOn(app2);
const auth2=app2.auth();

const $=id=>document.getElementById(id);
document.body.insertAdjacentHTML('afterbegin','<div style="background:#fff3cd;color:#14262b;text-align:center;padding:7px 10px;font-weight:bold;border-bottom:1px solid #e0c36a">مسئول أطباء الامتياز: أ/ محمود بدوى <a href="tel:01094472049" dir="ltr">01094472049</a> <span style="display:inline-block;margin-right:14px">مدير الإدارة: د/ سماح قدري</span></div>');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const isMail=v=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v||'').trim());
const digits=s=>String(s??'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
// receipt numbers compared without spaces, case, or leading zeros
const norm=v=>digits(v).replace(/\s+/g,'').toLowerCase().replace(/^0+(?=.)/,'');
const isOrder=v=>/[أا]مر دفع/.test(String(v||''));
// the month after the latest one that already has a receipt (or request); this month if none
const nextPayMonth=(st,reqs=[])=>{
  // the first month of training that has no receipt and no waiting request (covers every month of a multi-month request)
  const taken=new Set([...Object.keys(st.pays||{}),...reqs.flatMap(r=>Array.from({length:r.n||1},(_,i)=>addMonth(r.month,i)))]);
  let m=st.start?st.start.slice(0,7):[...taken].sort()[0]||thisMonth();
  while(taken.has(m))m=addMonth(m,1);
  return m};
// a request/receipt may cover several months (n): label and list of months
const monthLabel=r=>(r.n||1)>1?r.month+' ← '+addMonth(r.month,r.n-1):r.month;
const money=n=>Number(n||0).toLocaleString('en-US');
const pad=n=>String(n).padStart(2,'0');
// ---- server clock: the device clock is never trusted; dates are Cairo time ----
let skew=0,synced=false;
const nowMs=()=>Date.now()+skew;
const cairo=()=>{const p={};new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(nowMs())).forEach(x=>p[x.type]=x.value);return p};
const today=()=>{const p=cairo();return p.year+'-'+p.month+'-'+p.day};
async function syncTime(uid){try{const ref=db.collection('serverTime').doc(uid),t0=Date.now();await ref.set({t:firebase.firestore.FieldValue.serverTimestamp()});const d=await ref.get({source:'server'}),t1=Date.now();skew=d.data().t.toMillis()-(t0+t1)/2;synced=true}catch(x){console.error('time sync failed',x);synced=false}return synced}
const thisMonth=()=>today().slice(0,7);
const addMonth=(m,k)=>{const[y,x]=m.split('-').map(Number),d=new Date(y,x-1+k,1);return d.getFullYear()+'-'+pad(d.getMonth()+1)};
const nextMonth=()=>addMonth(thisMonth(),1);
const monthsSoFar=s=>monthsOf(s).filter(m=>m<=thisMonth());
// every month from the student's start to end (or to this month if no end date)
const monthsOf=s=>{if(!s.start)return[];const a=s.start.slice(0,7),b=s.end?s.end.slice(0,7):thisMonth(),r=[];for(let m=a;m<=b&&r.length<60;m=addMonth(m,1))r.push(m);return r};
// student edit window: day 25 to 28 by SERVER time (Cairo); closed if the server time could not be read
const windowOpen=()=>{if(!synced)return false;const d=+cairo().day;return d>=25&&d<=28};
const dmy=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)?v.split('-').reverse().join('/'):'';   // anything that is not a plain date is dropped (it goes into innerHTML)
const rand=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x%10).join('');
const all=async q=>(await q.get()).docs.map(d=>({id:d.id,...d.data()}));
const one=async(c,id)=>{const d=await db.collection(c).doc(id).get();return d.exists?{id,...d.data()}:null};
// ---- push notification to interns: goes through the Apps Script relay, which checks that the caller is an admin ----
const NOTIFY_URL='https://script.google.com/macros/s/AKfycbzjQ6nHy-Vux1Lv3k4HNQbgW9tS33OyovvHK-aN-oVQVLwGiLBOr2dRj58g1imqUKAd-A/exec';
// to = one student id, a list of ids, or 'all'. Returns 'sent' | 'nodevice' | 'fail'. Never throws.
async function notify(to,title,body){
  try{
    if(!auth.currentUser||!isAdminUid(auth.currentUser.uid))return'fail';
    const token=await auth.currentUser.getIdToken();
    const r=await fetch(NOTIFY_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token,to,title,body})});
    const j=await r.json();
    if(!j.ok){console.error('notify',j);return'fail'}
    return/"errors"/.test(j.res||'')?'nodevice':'sent';
  }catch(x){console.error('notify',x);return'fail'}
}
const notifyMsg=r=>r==='sent'?'\nوصل إشعار للطبيب ✓':r==='nodevice'?'\n(الطبيب لسه مفعلش الإشعارات على موبايله)':'\n(الإشعار متبعتش)';
// an intern just sent a message: ask the relay to push a fixed alert to the admins' devices (never throws, never blocks)
async function pingAdmin(){try{const token=await auth.currentUser.getIdToken();await fetch(NOTIFY_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token,action:'toAdmin'})})}catch(x){console.error('pingAdmin',x)}}
async function relayCall(payload){
  const token=await auth.currentUser.getIdToken();
  const r=await fetch(NOTIFY_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token,...payload})});
  return r.json();
}
// do the students have push notifications on? returns {studentId:{on,total}} or null if the relay could not answer
let lastRelayErr='';
async function notifyStatus(ids){
  try{
    if(!auth.currentUser||!isAdminUid(auth.currentUser.uid)){lastRelayErr='مش مسجل دخول كأدمن';return null}
    // the relay answers for at most 300 ids per call
    const map={};
    for(let i=0;i<ids.length;i+=300){
      const j=await relayCall({action:'status',ids:ids.slice(i,i+300)});
      if(!(j&&j.ok&&j.map)){lastRelayErr=(j&&j.error)||'رد غير متوقع من الوسيط';return null}
      Object.assign(map,j.map)}
    return map;
  }catch(x){console.error('status',x);lastRelayErr=String((x&&x.message)||x);return null}
}
const NST_NEEDS='لازم تحدّث الوسيط (Apps Script) بالكود الجديد الأول.';
const nstText=x=>x?(x.on>0?'<b style="color:#2b8a3e">✔ مفعلة'+(x.on>1?' ('+x.on+' أجهزة)':'')+'</b>':'<span class="warn">✖ '+(x.total>0?'موقوفة':'غير مفعلة')+'</span>'):'—';
const opts=(list,sel)=>list.map(x=>{const[v,l]=Array.isArray(x)?x:[x,x];return`<option value="${esc(v)}" ${v===sel?'selected':''}>${esc(l)}</option>`}).join('');
// every table gets a serial-number column (م) as its FIRST column; tableNS = same table without it (key/value, editable and totals tables)
const table=(head,rows,o)=>{const sn=!(o&&o.noSerial);return rows.length?`<div class="tw"><table><thead><tr>${sn?'<th>م</th>':''}${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r,i)=>`<tr>${sn?`<td class="sn" style="width:1%;white-space:nowrap;text-align:center">${i+1}</td>`:''}${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<p>لا توجد بيانات.</p>'};
const tableNS=(h,r)=>table(h,r,{noSerial:true});
// buttons are wired by name so no user data ever goes into an onclick string
let ROLE='admin',PERMS={};   // admin | staff; PERMS[section] = 'v' view | 'e' edit
// extra full admins are created from the users screen (staff doc with full:true)
const ensureAdmin=async uid=>{if(!ADMINS.includes(uid)){const st=await one('staff',uid).catch(()=>null);if(st?.full)ADMINS.push(uid)}};
const SECTIONS=[['st','أطباء الامتياز'],['req','الإيصالات'],['abs','الغياب'],['rep','التقارير'],['reg','التسجيل'],['fel','الزمالة']];
const canEdit=k=>ROLE==='admin'||PERMS[k]==='e';
const internStaff=()=>['st','req','abs','rep','reg'].some(k=>PERMS[k]);
const DENIED='حسابك للمشاهدة فقط، مش مسموح بالتعديل.';
window.addEventListener('unhandledrejection',e=>{if(ROLE!=='admin'&&e.reason?.code==='permission-denied')alert(DENIED)});
let CURTAB='',liveOff=[],acts={},REGN=0,RG={key:'',pick:[],first:''};   // REGN = pending self-registrations (shown on the admin tab)
let ACTN=0;   // keys are never reused, so buttons built before the page is drawn stay wired
const btn=(label,fn,cls='')=>{const k='a'+(++ACTN);acts[k]=fn;return`<button class="${cls}" data-a="${k}">${label}</button>`};
document.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b||b.disabled)return;b.disabled=true;const label=b.textContent;b.textContent='جاري التنفيذ…';try{await acts[b.dataset.a]()}catch(x){console.error(x);alert(ROLE!=='admin'&&x.code==='permission-denied'?DENIED:'حصل خطأ: '+(x.code||x.message))}b.disabled=false;b.textContent=label});

/* ---------- login ---------- */
function loginView(msg=''){
  NAV=[];STV=null;
  acts={};
  document.body.className='';
  $('app').innerHTML=`<header><b>برنامج أطباء الامتياز</b></header><div style="max-width:360px;margin:30px auto;padding:10px"><div class="c">
  <label>رقم البصمة (الأدمن يكتب الإيميل)<input id="u" autocomplete="username"></label>
  <label>كلمة السر<input id="pw" type="password" autocomplete="current-password"></label>
  ${btn('دخول',login,'p')}<div class="warn">${esc(msg)}</div></div>
  <div class="c" style="margin-top:12px"><p>طبيب جديد ومعندكش حساب؟</p>${btn('تسجيل طبيب جديد',()=>regView())}</div></div>`;
}
/* ---------- new doctor self-registration (public form) ---------- */
// rotation length in months: old system 2; new system year 1 = 3, year 2 = 2 (الخاصات 4) — same rule the admin form uses
const rotLen=(sys,yr,n)=>sys==='old'?2:yr===2?(n==='الخاصات'?4:2):3;
function regView(cat){
  acts={};document.body.className='';RG={key:'',pick:[],first:''};
  if(!cat||cat==='fellow'){
    $('app').innerHTML=`<header><b>تسجيل طبيب جديد</b></header><div style="max-width:440px;margin:20px auto;padding:10px"><div class="c">`
      +(cat?'<p>تسجيل متدربي الزمالة بيتم عن طريق الإدارة. من فضلك تواصل معاهم.</p>'+btn('رجوع',()=>regView())
      :'<p>اختار فئتك الأول:</p><div class="row">'+[...FCATS.filter(([k])=>k!=='other'),['fellow','الزمالة']].map(([k,l])=>btn(l,()=>regView(k),'p')).join('')+'</div>'+btn('رجوع',()=>loginView()))+'</div></div>';
    return}
  $('app').innerHTML=`<header><b>تسجيل طبيب جديد</b></header><div style="max-width:440px;margin:20px auto;padding:10px"><div class="c">
  <p>سجّل بياناتك الأول، والإدارة هتراجعها وتتواصل معاك. كل الخانات إجبارية.</p>
  <label>الاسم رباعي<input id="r_name" autocomplete="name" maxlength="100"></label>
  <label>رقم الموبايل<input id="r_phone" type="tel" inputmode="tel" maxlength="15"></label>
  <label>الإيميل<input id="r_mail" type="email" inputmode="email" dir="ltr" maxlength="100" autocomplete="email"></label>
  <label>العنوان<input id="r_address" maxlength="300"></label>
  <label>اسم الجامعة<select id="r_uni">${opts([['','— اختار —'],...catUnis(cat,UNIS),['__other','أخرى (اكتب اسمها)']],cat==='menoufia'?'جامعة المنوفية':'')}</select></label>
  <label id="r_unoW" style="display:none">اكتب اسم الجامعة<input id="r_uniO" maxlength="100"></label>
  <label>النظام<select id="r_sys">${opts([['old','قديم'],['new','جديد']],'old')}</select></label>
  <label id="r_yrW" style="display:none">السنة<select id="r_year">${opts([['1','الأولى'],['2','الثانية']],'1')}</select></label>
  <label>مدة التدريب (بالشهور)<select id="r_months">${opts(Array.from({length:12},(_,i)=>[String(12-i),(12-i)+' شهر']),'12')}</select></label>
  <label>بداية تدريب الامتياز<input id="r_start" type="date"></label>
  <p id="r_end" class="warn"></p>
  <div id="r_dyn"></div>
  ${btn('إرسال',regSubmit,'p')}${btn('رجوع',()=>regView())}<div class="warn" id="r_msg"></div></div></div>`;
  ['r_uni','r_sys','r_year','r_months','r_start'].forEach(id=>$(id).onchange=regDyn);regDyn();
}
// re-draws the parts that depend on system / year / duration / start date
function regDyn(){
  const sys=$('r_sys').value,yr=sys==='new'?+$('r_year').value:1,mo=+$('r_months').value,st=$('r_start').value,list=sys==='old'?OLD:yr===2?Y2:Y1;
  $('r_yrW').style.display=sys==='new'?'':'none';$('r_unoW').style.display=$('r_uni').value==='__other'?'':'none';
  $('r_end').textContent=st?'نهاية التدريب (بتتحسب لوحدها): '+dmy(endOf(st,mo)):'';
  if(RG.key!==sys+yr){RG.key=sys+yr;RG.pick=[];RG.first=''}
  const lens=[...new Set(list.map(n=>rotLen(sys,yr,n)))].join(' / ');
  if(mo>=12){
    $('r_dyn').innerHTML=`<label>أول روتيشن<select id="r_first">${opts(list,RG.first||list[0])}</select></label><p>باقي الروتيشنات بتتوزع لوحدها بعد كده (مدة كل روتيشن ${lens} شهر حسب النظام).</p>`;
    RG.first=$('r_first').value;$('r_first').onchange=()=>{RG.first=$('r_first').value};
  }else{
    $('r_dyn').innerHTML=`<p>اختار الدورات اللي هتتدربها (مدة كل دورة ${lens} شهر حسب النظام)، وهتتحسب مدتها لوحدها:</p>`
      +list.map(n=>`<label style="flex-direction:row;display:flex;align-items:center;gap:8px"><input type="checkbox" style="width:auto" data-n="${esc(n)}" ${RG.pick.includes(n)?'checked':''}> ${esc(n)} (${rotLen(sys,yr,n)} شهر)</label>`).join('')+'<p id="r_sum"></p>';
    const sum=()=>{const t=RG.pick.reduce((a,n)=>a+rotLen(sys,yr,n),0);$('r_sum').innerHTML=(RG.pick.length?'الترتيب: '+RG.pick.map(esc).join(' ← ')+'<br>':'')+'المختار: '+t+' شهر من '+mo+(t>=mo?' ✓':' <span class="warn">اختار دورات كمان</span>')};
    $('r_dyn').querySelectorAll('input[type=checkbox]').forEach(c=>c.onchange=()=>{const n=c.dataset.n;RG.pick=c.checked?[...RG.pick,n]:RG.pick.filter(x=>x!==n);sum()});sum();
  }
}
async function regSubmit(){
  const v=id=>$(id).value.trim(),m=t=>{$('r_msg').textContent=t};
  const sys=$('r_sys').value,yr=sys==='new'?+$('r_year').value:1,mo=+$('r_months').value,list=sys==='old'?OLD:yr===2?Y2:Y1;
  const uni=$('r_uni').value==='__other'?v('r_uniO'):$('r_uni').value;
  const d={name:v('r_name').replace(/\s+/g,' '),phone:digits(v('r_phone')),mail:v('r_mail').toLowerCase(),address:v('r_address'),uni,system:sys,year:yr,months:mo,start:$('r_start').value,first:mo>=12?(RG.first||list[0]):'',rots:mo>=12?[]:RG.pick.slice()};
  if(d.name.split(' ').length<3)return m('اكتب الاسم رباعي.');
  if(!/^[0-9]{10,15}$/.test(d.phone))return m('رقم الموبايل غير صحيح (أرقام فقط).');
  if(!isMail(d.mail))return m('اكتب الإيميل بشكل صحيح (إجباري).');
  if(!d.address)return m('اكتب العنوان.');
  if(!d.uni)return m('اختار الجامعة (أو اكتب اسمها).');
  if(!d.start)return m('حدد بداية تدريب الامتياز.');
  if(mo<12&&RG.pick.reduce((a,n)=>a+rotLen(sys,yr,n),0)<mo)return m('الدورات اللي اخترتها مش كفاية لمدة التدريب. اختار دورات كمان.');
  try{await db.collection('registrations').doc('p'+d.phone).set({...d,created:firebase.firestore.FieldValue.serverTimestamp()})}
  catch(x){return m(x.code==='permission-denied'?'رقم الموبايل ده مسجل قبل كده، أو التسجيل مقفول حاليًا. كلم الإدارة.':'حصلت مشكلة في الاتصال، جرب تاني.')}
  $('app').innerHTML=`<header><b>تسجيل طبيب جديد</b></header><div style="max-width:440px;margin:20px auto;padding:10px"><div class="c"><h2>تم التسجيل ✓</h2><p>اتسجلت بياناتك. الإدارة هتراجعها وتتواصل معاك على رقم ${esc(d.phone)}.</p>${btn('رجوع',()=>loginView())}</div></div>`;
}
async function login(){
  let u=digits($('u').value),pw=$('pw').value;
  try{
    if(!u.includes('@')){const m=await one('fpmap',u.replace(/\//g,''));if(!m)throw 0;u=m.email}
    await auth.signInWithEmailAndPassword(u,pw);
  }catch(x){loginView('البيانات غير صحيحة أو مفيش اتصال.')}
}
auth.onAuthStateChanged(async user=>{
  ROLE='admin';PERMS={};
  if(!user)return loginView();
  try{
    await syncTime(user.uid);
    await ensureAdmin(user.uid);
    if(isAdminUid(user.uid))return await adminStart();
    const st=await one('staff',user.uid).catch(()=>null);
    if(st){if(st.rots){if(st.must!==false)return passwordView(user,'staff');ROLE='coord';return await coordStart(st)}ROLE='staff';PERMS={...(st.perms||{}),fp:!!st.fp};return await(internStaff()?adminStart():PERMS.fel?fellowStaffStart():loginView('الحساب ملوش أي صلاحية. كلم الأدمن.'))}
    const l=await one('logins',user.uid);
    if(!l){await auth.signOut();return loginView('الحساب غير مفعل. كلم الأدمن.')}
    if(l.suspended){await auth.signOut();return loginView('الحساب موقوف. كلم الأدمن.')}
    if(l.must)return passwordView(user);
    if(isFellow(l.sid))await fellowStart(l.sid);else await studentStart(l.sid);
  }catch(x){console.error(x);loginView('تعذر تحميل البيانات: '+(x.code||x.message))}
});
function passwordView(user,where='logins'){
  acts={};
  $('app').innerHTML=`<header><b>غير كلمة السر</b></header><div class="c" style="max-width:360px;margin:30px auto">
  <label>كلمة سر جديدة (6 على الأقل)<input id="n1" type="password"></label><label>اكتبها تاني<input id="n2" type="password"></label>
  ${btn('حفظ',async()=>{if($('n1').value.length<6||$('n1').value!==$('n2').value)return alert('راجع كلمة السر.');await user.updatePassword($('n1').value);await db.collection(where).doc(user.uid).update({must:false});location.reload()},'p')}</div>`;
}

/* ---------- shared ---------- */
// ---- back button: a small history of the pages opened; redrawing the same page does not add to it ----
let NAV=[],DIRTY=false,STV=null;   // STV = students list filters, restored when coming back
const curKey=()=>NAV.length?NAV[NAV.length-1].key:'';
function track(key,redo){
  if(curKey()===key){NAV[NAV.length-1].redo=redo;return}
  DIRTY=false;NAV.push({key,redo});if(NAV.length>30)NAV.shift()}
async function goBack(){
  if(NAV.length<2)return;
  if(DIRTY&&/^(edit|co)/.test(curKey())&&!confirm('فيه تعديلات ممكن تكون متحفظتش. ترجع من غير حفظ؟'))return;
  NAV.pop();DIRTY=false;await NAV[NAV.length-1].redo()}
document.addEventListener('input',e=>{if(e.target.closest?.('#m'))DIRTY=true});
// one colour per admin tab: light when closed, solid when open
document.head.insertAdjacentHTML('beforeend','<style>'+Object.entries({home:['#e6f1fb','#0c447c','#185fa5'],st:['#e1f5ee','#085041','#0f6e56'],rep:['#faeeda','#633806','#854f0b'],fel:['#eeedfe','#3c3489','#534ab7'],users:['#faece7','#712b13','#993c1d']})
  .map(([k,[bg,fg,on]])=>`.adm nav button[data-k="${k}"]{background:${bg}!important;color:${fg}!important;border:0!important;border-bottom:3px solid ${on}!important}.adm nav button.p[data-k="${k}"]{background:${on}!important;color:#fff!important}`).join('')+'</style>');
// light blue-grey background for the admin pages
document.head.insertAdjacentHTML('beforeend','<style>body.adm{background:#f3f7f8!important}@media print{body.adm{background:#fff!important}}</style>');
function shell(title,tabs,cur){
  
  document.body.className=title==='لوحة الأدمن'?'adm':'stu';
  $('app').innerHTML=`<header><b>${esc(title)}</b>${btn('خروج',()=>auth.signOut())}</header><div class="wrap"><nav>${tabs.map(([k,l,fn])=>btn(l,fn,k===cur?'p':'').replace('<button ','<button data-k="'+k+'" ')).join('')}</nav><main id="m"></main></div>`+(NAV.length>1?'<div class="noprint" id="backBtn" style="position:fixed;bottom:14px;left:14px;z-index:50">'+btn('→ رجوع',goBack)+'</div>':'');
  const bb=document.querySelector('#backBtn button');if(bb)bb.style.cssText='padding:12px 22px;border-radius:28px;border:0;background:#14262b;color:#fff;font-weight:bold;box-shadow:0 3px 10px #0005;cursor:pointer';
}
const card=(title,html)=>`<div class="c"><h2>${title}</h2>${html}</div>`;
// same rules as the old program
// changed = date of the one duty being moved (swap): only that duty is judged, the rest were already accepted
function checkDuties(group,d,month,changed){
  if(d.some(x=>!x.date))return'أدخل تواريخ النبطشيات الأربعة.';
  if(d.some(x=>x.date.slice(0,7)!==month))return'كل التواريخ لازم تكون داخل الشهر.';
  if(new Set(d.map(x=>x.date)).size!==d.length)return'لا يمكن تكرار التاريخ.';
  if(!changed&&d.filter(x=>x.type==='mid').length!==2)return'لازم 2 ميد و2 مبيت.';
  const am=group==='sat'?[6,0,1]:[2,3,4],last=group==='sat'?1:4,prev=group==='sat'?5:1,day=s=>new Date(s+'T12:00:00').getDay();
  for(const x of d){if(changed&&x.date!==changed)continue;const w=day(x.date);
    if(x.type==='mid'&&am.includes(w))return'الميد لا يكون في يوم صباحي: '+dmy(x.date);
    if(x.type==='overnight'&&am.includes(w)&&w!==last)return'المبيت لا يكون في يوم صباحي إلا آخر يوم في المجموعة: '+dmy(x.date);
    if(x.type==='overnight'&&w===prev)return'المبيت لا يكون في اليوم السابق للصباحي: '+dmy(x.date);}
  // one duty per week only (week = Saturday to Friday)
  const wk=s=>{const[y,m,dd]=s.split('-').map(Number);return Math.floor((Date.UTC(y,m-1,dd)/864e5-2)/7)},seen=new Set();
  if(changed){if(d.some(x=>x.date!==changed&&wk(x.date)===wk(changed)))return'لازم نبطشية واحدة بس في الأسبوع (من السبت للجمعة): '+dmy(changed);return''}
  for(const x of d){const k=wk(x.date);if(seen.has(k))return'لازم نبطشية واحدة بس في الأسبوع (من السبت للجمعة): '+dmy(x.date);seen.add(k)}
  return'';
}
const rotAt=(rots,date)=>(rots||[]).find(r=>r.start&&r.end&&r.start<=date&&date<=r.end)?.name||'—';
document.addEventListener('change',e=>{const i=e.target.dataset?.duty;if(i!==undefined)$('rot'+i).textContent='الروتيشن: '+(e.target.value?rotAt(dutyRots,e.target.value):'—')});
let dutyRots=[];
// student form: number of months chosen -> fill the amount and show which months the receipt covers
document.addEventListener('change',e=>{const id=e.target.id;if(id!=='pn'&&id!=='pm')return;const n=+$('pn')?.value||1,pa=$('pa'),f=+pa?.dataset.fee||0,m=$('pm')?.value,h=$('hint');
  if(id==='pn'&&f)pa.value=f*n;if(h)h.textContent=n>1&&m?'الوصل هيغطي من '+m+' إلى '+addMonth(m,n-1):''});
// live hint: shows how many months the typed receipt amount covers, starting from the month in the form
document.addEventListener('input',e=>{const t=e.target;if(t.id!=='aa')return;const h=$('hint');if(!h)return;
  const f=+t.dataset.fee||0,a=+t.value,m=$(t.id==='aa'?'am':'pm')?.value;
  h.textContent=!f||!a||!m?'':a%f?'المبلغ مش مضاعف لمبلغ الشهر ('+money(f)+')':a>f?'المبلغ يغطي '+(a/f)+' شهور: من '+m+' إلى '+addMonth(m,a/f-1):''});
function dutyForm(sid,month,cur,editable,rots,admin){
  dutyRots=rots||[];
  const c=cur||{group:'sat',duties:[]},dis=editable?'':'disabled';
  return`<label>مجموعة الصباحي<select id="grp" ${dis}>${opts([['sat','السبت والأحد والاثنين'],['tue','الثلاثاء والأربعاء والخميس']],c.group)}</select></label>
  ${[0,1,2,3].map(i=>`<div class="row"><input type="date" id="dd${i}" data-duty="${i}" ${dis} value="${esc(c.duties[i]?.date||'')}" min="${month}-01" max="${month}-31"><select id="dt${i}" ${dis}>${opts([['mid','ميد 1م–7م'],['overnight','مبيت 7م–8ص']],c.duties[i]?.type||(i<2?'mid':'overnight'))}</select><b id="rot${i}">الروتيشن: ${esc(c.duties[i]?.date?rotAt(dutyRots,c.duties[i].date):'—')}</b></div>`).join('')}
  ${editable?btn('حفظ النبطشيات',async()=>{if(!admin){await syncTime(auth.currentUser.uid);if(!windowOpen())return alert('التعديل مقفول دلوقتي. متاح من يوم 25 لـ28 بتوقيت السيرفر.')}const group=$('grp').value,duties=[0,1,2,3].map(i=>({date:$('dd'+i).value,type:$('dt'+i).value}));const e=checkDuties(group,duties,month);
    if(e){if(!admin)return alert(e);
      const basic=duties.some(x=>!x.date)?'أدخل تواريخ النبطشيات الأربعة.':duties.some(x=>x.date.slice(0,7)!==month)?'كل التواريخ لازم تكون داخل الشهر.':new Set(duties.map(x=>x.date)).size!==4?'لا يمكن تكرار التاريخ.':'';
      if(basic)return alert(basic);if(!confirm(e+'\nده مخالف للقواعد. تحفظيها برضه؟'))return}
    try{await db.collection('duties').doc(sid+'_'+month).set({sid,month,group,duties})}catch(x){if(x.code==='permission-denied')return alert('السيرفر رفض الحفظ: التعديل مقفول دلوقتي (متاح من 25 لـ28).');throw x}alert('تم الحفظ ✓')},'p'):''}`;
}


// admin duty editor: any month, any number of duties, any date/type (rule violations only ask for confirmation)
function adminDutyForm(sid,month,cur,rots){
  dutyRots=rots||[];
  let group=cur?.group||'sat',rows=(cur?.duties||[]).map(x=>({date:x.date,type:x.type}));
  const read=()=>{if($('grp'))group=$('grp').value;rows=rows.map((r,i)=>({date:$('dd'+i).value,type:$('dt'+i).value}))};
  const draw=()=>{const b=$('dutybox');if(!b)return;acts={...acts};
    b.innerHTML=`<label>مجموعة الصباحي<select id="grp">${opts([['sat','السبت والأحد والاثنين'],['tue','الثلاثاء والأربعاء والخميس']],group)}</select></label>
    <p>عدد النبطشيات في ${esc(month)}: ${rows.length}</p>
    ${rows.map((r,i)=>`<div class="row"><input type="date" id="dd${i}" data-duty="${i}" value="${esc(r.date||'')}" min="${month}-01" max="${month}-31"><select id="dt${i}">${opts([['mid','ميد 1م–7م'],['overnight','مبيت 7م–8ص']],r.type||'mid')}</select><b id="rot${i}">الروتيشن: ${esc(r.date?rotAt(dutyRots,r.date):'—')}</b>${btn('✕',()=>{read();rows.splice(i,1);draw()},'d')}</div>`).join('')}
    <div class="row">${btn('＋ إضافة نبطشية',()=>{read();rows.push({date:'',type:'mid'});draw()})}${btn('حفظ النبطشيات',async()=>{
      read();
      if(!rows.length){if(!confirm('مفيش نبطشيات. تمسحي نبطشيات الشهر ده؟'))return;await db.collection('duties').doc(sid+'_'+month).delete();alert('تم الحذف ✓');return}
      if(rows.some(x=>!x.date))return alert('أدخل تاريخ كل نبطشية أو احذف الصف الفاضي.');
      if(rows.some(x=>x.date.slice(0,7)!==month))return alert('كل التواريخ لازم تكون داخل شهر '+month+'. (للشهر التاني اختاره من فوق.)');
      if(new Set(rows.map(x=>x.date)).size!==rows.length)return alert('لا يمكن تكرار التاريخ.');
      if(rows.length===4){const e=checkDuties(group,rows,month);if(e&&!confirm(e+'\nده مخالف للقواعد. تحفظيها برضه؟'))return}
      const duties=rows.slice().sort((a,b)=>a.date.localeCompare(b.date));
      await db.collection('duties').doc(sid+'_'+month).set({sid,month,group,duties});rows=duties;alert('تم الحفظ ✓'+notifyMsg(await notify(sid,'تحديث في نبطشياتك','قام المسئول بتعديل نبطشياتك لشهر '+month+'. افتح البرنامج للتفاصيل.')));draw()},'p')}</div>`};
  draw();
}
/* ---------- rotation coordinators: admin writes them in meta/coordinators, every student can read that one doc ---------- */
let CO={};   // rotation key (spelling-insensitive) -> text, one coordinator per line
async function loadCoords(){
  try{const d=await one('meta','coordinators');CO=Object.fromEntries((d?.list||[]).map(x=>[rkey(x.rot),x.text]))}catch(x){console.error('coordinators',x);CO={}}
}
// escaped text with phone numbers turned into call links
// every name gets "د/" unless it already starts with a title; a line may hold several names separated by commas
const drName=p=>{p=p.trim();return !/[A-Za-z\u0621-\u064A]/.test(p)||/^((أ|ا)\s*\.?\s*د|د|أ|م)\s*[\/\\.]|^(دكتور|الدكتور)/.test(p)?p:'د/ '+p};
const coHtml=rot=>{const v=CO[rkey(rot)];return v?v.split(/\n|[،,]/).map(x=>x.trim()).filter(Boolean).map(l=>esc(drName(l)).replace(/\+?\d{10,14}/g,n=>'<a href="tel:'+n+'" dir="ltr">'+n+'</a>')).join('<br>'):''};
async function coordinatorsPage(){
  track('co',coordinatorsPage);
  await loadCoords();
  const names=[...new Map([...ROTS,...L.rots].map(n=>[rkey(n),n])).values()];
  page('home',()=>card('منسقي الروتيشنات','<p>اكتب تحت كل روتيشن اسم المنسق ورقمه، كل منسق في سطر. سيب الخانة فاضية لو مفيش.</p>'
    +names.map((n,i)=>`<label>${esc(n)}<textarea class="coi" data-i="${i}" rows="2" maxlength="300" placeholder="د/ الاسم - 01000000000">${esc(CO[rkey(n)]||'')}</textarea></label>`).join('')
    +`<div class="row">${btn('حفظ المنسقين',async()=>{
      const list=[...document.querySelectorAll('.coi')].map(e=>({rot:names[+e.dataset.i],text:e.value.split('\n').map(digits).filter(Boolean).join('\n')})).filter(x=>x.text);
      await db.collection('meta').doc('coordinators').set({list});DIRTY=false;await loadCoords();alert('تم الحفظ ✓')},'p')}${btn('رجوع للرئيسية',home)}</div>`));
}
/* ---------- student ---------- */
// whoever has basic data missing fills it in before using the app; only the empty fields are asked
const idOk=v=>/^\d{14}$/.test(v)||/^[A-Z]\d{6,10}$/i.test(v);   // Egyptian national ID, or a passport for foreigners
const phoneOk=v=>/^\+?\d{10,14}$/.test(v);
function dataGate(need,save,skip){
  acts={};
  const ALL={phone:['رقم الموبايل','<input id="g_phone" type="tel" inputmode="tel" maxlength="15">'],
    mail:['الإيميل','<input id="g_mail" type="email" inputmode="email" dir="ltr" maxlength="100" autocomplete="email">'],
    nid:['الرقم القومي (14 رقم) أو رقم الباسبور للأجانب','<input id="g_nid" dir="ltr" maxlength="14">'],
    fno:['رقم الزمالة','<input id="g_fno" maxlength="30">'],
    address:['العنوان','<textarea id="g_address" maxlength="300"></textarea>'],
    uni:['الجامعة',()=>'<select id="g_uni">'+opts([['','— اختار —'],...new Set(L?.unis?.length?L.unis:UNIS)],'')+'</select>'],
    uniName:['اسم جامعة البكالوريوس','<input id="g_uniName" maxlength="100">']};
  $('app').innerHTML=`<header><b>كمّل بياناتك</b></header><div class="c" style="max-width:420px;margin:30px auto"><p>لازم تسجّل البيانات الناقصة دي عشان تكمل. راجعها كويس قبل الحفظ.</p>`
    +need.map(k=>`<label>${ALL[k][0]}${typeof ALL[k][1]==='function'?ALL[k][1]():ALL[k][1]}</label>`).join('')
    +`${btn('حفظ',async()=>{const d={};
      for(const k of need){d[k]=k==='uniName'||k==='address'?$('g_'+k).value.trim():digits($('g_'+k).value).trim();if(!d[k])return alert('املا خانة: '+ALL[k][0])}
      if(d.phone){d.phone=d.phone.replace(/[\s-]/g,'');if(!phoneOk(d.phone))return alert('راجع رقم الموبايل.')}
      if(d.mail){d.mail=d.mail.toLowerCase();if(!isMail(d.mail))return alert('اكتب إيميل صحيح.')}
      if(d.nid&&!idOk(d.nid))return alert('الرقم القومي لازم يكون 14 رقم.');
      try{await save(d)}catch(x){console.error(x);alert('البيانات متحفظتش، بلّغ مسئول أطباء الامتياز.');await skip()}},'p')}${btn('خروج',()=>auth.signOut())}</div>`;
}
const internMissing=s=>[!s.phone&&'phone',!isMail(s.mail)&&'mail',!s.nid&&'nid',!String(s.address||'').trim()&&'address',!s.uni&&'uni',s.uni&&catOf(s.uni)==='out'&&!s.uniName&&'uniName'].filter(Boolean);
/* ---------- push notifications (OneSignal) ---------- */
const OS_APP='e58e8e6f-6161-4373-89d0-4de7251c42a7';
let osP=null;
// init OneSignal once per page; every login (also a second login in the same page) re-links the device to that student and rebuilds the bell button
function pushInit(sid){
  window.OneSignalDeferred=window.OneSignalDeferred||[];
  if(!osP){
    osP=new Promise(res=>OneSignalDeferred.push(async O=>{
      try{await O.init({appId:OS_APP,serviceWorkerPath:'MahmoudBadawy/OneSignalSDKWorker.js',serviceWorkerParam:{scope:'/MahmoudBadawy/'}});res(O)}
      catch(x){console.error('push init',x);res(null)}}));
    const s=document.createElement('script');s.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';s.defer=true;document.head.appendChild(s);
    auth.onAuthStateChanged(async u=>{if(u)return;document.getElementById('pushBtn')?.remove();const O=await osP;try{O&&await O.logout()}catch(x){console.error('push logout',x)}});
  }
  osP.then(async O=>{
    if(!O)return;
    try{
      await O.login(sid);
      document.getElementById('pushBtn')?.remove();
      const b=document.createElement('button');b.id='pushBtn';
      b.style.cssText='order:3;padding:9px 14px;border-radius:24px;border:0;background:#0b7285;color:#fff;font-weight:bold;box-shadow:0 2px 8px #0004';
      const show=()=>{const on=O.User.PushSubscription.optedIn&&O.Notifications.permission;b.textContent=on?'🔔 الإشعارات شغالة':'🔔 تفعيل الإشعارات';b.style.background=on?'#2b8a3e':'#0b7285'};
      b.onclick=async()=>{
        if(!O.Notifications.isPushSupported())return alert('المتصفح ده مش بيدعم الإشعارات. افتح من كروم. لو آيفون: أضف البرنامج للشاشة الرئيسية الأول.');
        await O.User.PushSubscription.optIn();show();
        if(!O.Notifications.permission)alert('الإشعارات مقفولة من المتصفح. افتحها من إعدادات الموقع.');
      };
      O.User.PushSubscription.addEventListener('change',show);
      show();topBar().appendChild(b);
    }catch(x){console.error('push',x)}
  });
}
async function studentStart(sid,skip){
  pushInit(sid);
  const s=await one('students',sid);
  if(!s)return loginView('لا توجد بيانات لهذا الحساب.');
  if(!skip){
    L=await one('meta','lists').catch(()=>null)||L;UMAP=(await one('meta','unicats').catch(()=>null))?.list||UMAP;
    const need=internMissing(s);
    if(need.length)return dataGate(need,async d=>{
      await db.collection('students').doc(sid).update({phone:s.phone||'',extraPhones:s.extraPhones||[],address:s.address||'',mail:s.mail||'',...d});
      await studentStart(sid);
    },()=>studentStart(sid,true));
  }
  let warned=false;
  const go=async tab=>{
    track('tab:'+tab,()=>go(tab));
    shell(s.name,[['home','الرئيسية'],['duty','النبطشيات'],['pay','الإيصالات'],['rot','الروتيشن'],['abs','الغياب'],['me','بياناتي']].map(([k,l])=>[k,l,()=>go(k)]),tab);
    const m=$('m');
    if(tab==='home'||tab==='rot')await loadCoords();
    if(tab==='home'){
      await syncTime(auth.currentUser.uid);
      const t=today(),tm=thisMonth(),nm=nextMonth(),WD=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
      const[d1,reqs,ab]=await Promise.all([one('duties',sid+'_'+tm),all(db.collection('requests').where('sid','==',sid)),all(db.collection('absences').where('sid','==',sid))]);
      const nxt=[...(d1?.duties||[])].filter(x=>x.date>=t).sort((a,b)=>a.date.localeCompare(b.date))[0];
      const badge=(txt,bg,fg)=>`<span style="background:${bg};color:${fg};padding:2px 10px;border-radius:12px;font-size:12px;font-weight:600">${txt}</span>`;
      const bar=(pct,color)=>`<div style="height:8px;background:var(--tint);border-radius:4px;margin-top:8px"><div style="width:${pct}%;height:8px;background:${color};border-radius:4px"></div></div>`;
      const row=(a,b)=>`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span>${a}</span><span>${b}</span></div>`;
      const dd=(a,b)=>Math.round((new Date(b+'T12:00:00')-new Date(a+'T12:00:00'))/864e5)+1;
      const hero=nxt?`<div style="background:var(--pri);color:#fff;border-radius:18px;padding:16px;margin-bottom:12px"><div style="font-size:13px;opacity:.85">${nxt.date===t?'نبطشيتك النهاردة':'نبطشيتك الجاية'}</div><div style="font-size:24px;font-weight:700;margin:4px 0">${WD[new Date(nxt.date+'T12:00:00').getDay()]} ${dmy(nxt.date)}</div><div style="font-size:14px">${nxt.type==='mid'?'ميد 1م – 7م':'مبيت 7م – 8ص'} · الروتيشن: ${esc(rotAt(s.rotations,nxt.date))}</div></div>`
        :`<div style="background:var(--pri);color:#fff;border-radius:18px;padding:16px;margin-bottom:12px"><div style="font-size:13px;opacity:.85">نبطشيتك الجاية</div><div style="font-size:16px;font-weight:700;margin:4px 0">مفيش نبطشيات جاية مسجلة</div>${btn('النبطشيات',()=>go('duty'))}</div>`;
      let html=hero;
      if(inTraining(s,tm)){
        const hit=r=>Array.from({length:r.n||1},(_,i)=>addMonth(r.month,i)).includes(tm);
        const st=s.pays?.[tm]?badge('متأكد ✓','#dcfce7','#166534'):reqs.some(r=>r.status==='pending'&&hit(r))?badge('مستني التأكيد','#fef3c7','#92400e'):reqs.some(r=>r.status==='no'&&hit(r))?badge('مرفوض','#fee2e2','#991b1b'):badge('لم يسجل','#e5e7eb','#374151');
        html+=card('إيصال شهر '+tm,row(st,s.pays?.[tm]?'':btn('إضافة إيصال',()=>go('pay'),'p')));
      }
      const cr=(s.rotations||[]).find(r=>r.start&&r.end&&r.start<=t&&t<=r.end);
      try{const rr=absRot([s],tm,ab.filter(x=>x.monthly),ab.filter(x=>x.date)),o=rr.find(x=>x.rname===cr?.name)||rr[rr.length-1];
        if(o){const used=o.am+o.duty,pct=Math.min(100,Math.round(used/(o.limit||1)*100));
          html+=card('الغياب المسموح',row(esc(o.rname),'<b>'+used+' / '+o.limit+'</b>')+bar(pct,o.over?'#dc2626':pct>=75?'#f59e0b':'var(--pri)')+(o.over?'<p class="warn">متجاوز بـ '+o.excess+' يوم. كلم مسئول أطباء الامتياز.</p>':''))}
      }catch(x){console.error(x)}
      if(cr){const tot=dd(cr.start,cr.end),el=Math.min(tot,dd(cr.start,t)),N=Math.max(1,Math.round(tot/30.44)),X=Math.min(N,Math.floor((el-1)/30.44)+1);
        html+=card('الروتيشن الحالي',row(esc(cr.name),'شهر '+X+' من '+N)+bar(Math.round(el/tot*100),'var(--pri)')+'<p>من '+dmy(cr.start)+' إلى '+dmy(cr.end)+'</p>'+(coHtml(cr.name)?'<p><b>منسق الروتيشن:</b><br>'+coHtml(cr.name)+'</p>':''))}
      else html+=card('الروتيشن الحالي','<p>مفيش روتيشن حالي.</p>');
      m.innerHTML=html;
    }
    if(tab==='duty'){
      await syncTime(auth.currentUser.uid);
      const nm=nextMonth();
      const now=await one('duties',sid+'_'+thisMonth());
      const days=AM_DAYS[now?.group],names={sat:'السبت والأحد والاثنين',tue:'الثلاثاء والأربعاء والخميس'};
      const dates=days?Array.from({length:new Date(+thisMonth().slice(0,4),+thisMonth().slice(5),0).getDate()},(_,i)=>thisMonth()+'-'+pad(i+1)).filter(d=>days.includes(new Date(d+'T12:00:00').getDay())):[];
      m.innerHTML=card('الحضور الصباحي '+thisMonth(),days?'<p><b>'+names[now.group]+'</b></p><p>أيام: '+dates.map(d=>d.slice(8)).join(' ، ')+'</p>':'<p>مجموعة الصباحي لسه متسجلتش للشهر ده.</p>')+card('نبطشيات '+thisMonth(),table(['التاريخ','النوع','الروتيشن'],(now?.duties||[]).map(d=>[dmy(d.date),d.type==='mid'?'ميد':'مبيت',esc(rotAt(s.rotations,d.date))])))+card('الشهر الجديد '+nm,`<p>نبطشيات الشهر الجديد مخفية. اضغطي الزر لو عايزة تشوفيها أو تسجليها.</p>${btn('عرض نبطشيات الشهر الجديد',async()=>{await syncTime(auth.currentUser.uid);const open=windowOpen(),next=await one('duties',sid+'_'+nm);$('newbox').innerHTML=`<p>${!synced?'<b class="warn">تعذر قراءة وقت السيرفر، التعديل متوقف. تأكد من الاتصال وحدث الصفحة.</b>':open?'التعديل مفتوح لحد آخر يوم 28.':'التعديل بيفتح من بداية يوم 25 لحد آخر يوم 28.'}</p>`+dutyForm(sid,nm,next,open,s.rotations)})}<div id="newbox"></div>`)
        +card('النبطشيات السابقة',(past=>past.length?`<p>اختاري الشهر واضغطي "عرض".</p><div class="row"><select id="pastm">${opts(past,'')}</select>${btn('عرض',async()=>{const mo=$('pastm').value,d=await one('duties',sid+'_'+mo);$('pastbox').innerHTML=d?.duties?.length?table(['التاريخ','النوع','الروتيشن'],d.duties.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(x=>[dmy(x.date),x.type==='mid'?'ميد':'مبيت',esc(rotAt(s.rotations,x.date))])):'<p>لا توجد نبطشيات مسجلة لهذا الشهر.</p>'})}</div><div id="pastbox"></div>`:'<p>لا توجد شهور سابقة.</p>')(monthsOf(s).filter(x=>x<thisMonth()).reverse().slice(0,24)));
    }
    if(tab==='pay'){
      const reqs=await all(db.collection('requests').where('sid','==',sid));
      m.innerHTML=card('إضافة إيصال',`<label>عن شهر<input type="month" id="pm" value="${nextPayMonth(s,reqs.filter(r=>r.status!=='no'))}" ${s.start?'readonly':''}></label><label>رقم الوصل<input id="pr"></label><label>تاريخ الوصل<input type="date" id="pd"></label><label>عدد الشهور<select id="pn">${opts([['1','شهر'],['2','شهرين']],'1')}</select></label><label>المبلغ<input type="number" id="pa" data-fee="${s.fee||0}" value="${s.fee||''}"></label><p id="hint"></p>
      ${btn('إرسال للتأكيد',async()=>{const month=$('pm').value,receipt=digits($('pr').value),date=$('pd').value,amount=+$('pa').value;if(!month||!receipt||!date||!(amount>0))return alert('املا كل الخانات.');const f=+s.fee||0,n=+$('pn').value||1;if(f&&amount!==f*n)return alert('المبلغ المطلوب '+money(f*n)+(n>1?' لـ'+n+' شهور.':'.'));const ms=Array.from({length:n},(_,i)=>addMonth(month,i)),pend=new Set(reqs.filter(r=>r.status==='pending').flatMap(r=>Array.from({length:r.n||1},(_,i)=>addMonth(r.month,i))));if(ms.some(x=>s.pays?.[x]||pend.has(x)))return alert('واحد من الشهور دي متسجل أو مستني التأكيد.');if(!isOrder(receipt)&&(Object.values(s.pays||{}).some(p=>norm(p.receipt)===norm(receipt))||reqs.some(r=>r.status!=='no'&&norm(r.receipt)===norm(receipt))))return alert('رقم الوصل ده متسجل قبل كده. راجعي الرقم.');await db.collection('requests').add({sid,name:s.name,month,receipt,date,amount,status:'pending',n});await go('pay')},'p')}`)
      +card('إيصالاتي',table(['الشهر','الوصل','المبلغ','الحالة'],[...reqs.map(r=>[monthLabel(r),esc(r.receipt),money(r.amount),r.status==='no'?'<span class="warn">مرفوض: '+esc(r.reason)+'</span>':'مستني التأكيد']),...Object.entries(s.pays||{}).sort().reverse().map(([k,p])=>[k,esc(p.receipt),money(p.amount),'متأكد ✓'])]));
    }
    if(tab==='rot')m.innerHTML=card('الروتيشنات',table(['الروتيشن','من','إلى','المنسق'],(s.rotations||[]).map(r=>[esc(r.name),dmy(r.start),dmy(r.end),coHtml(r.name)||'—'])));
    if(tab==='abs'){const all_=await all(db.collection('absences').where('sid','==',sid)),a=all_.filter(x=>x.date),mo={};all_.filter(x=>x.monthly).forEach(x=>mo[x.month]=x);
      const ms=[...new Set([...monthsSoFar(s),...a.map(x=>x.date.slice(0,7))])].sort();
      const num=(mm,k)=>mo[mm]?+mo[mm][k]||0:a.filter(x=>x.date.startsWith(mm)&&(x.kind==='duty')===(k==='duty')).length,sum=k=>ms.reduce((n,mm)=>n+num(mm,k),0);
      m.innerHTML=card('الغياب',tableNS(['الشهر','غياب صباحي','غياب نبطشيات'],[...ms.map(mm=>[mm,...['am','duty'].map(k=>num(mm,k)+daysLine(absOf(a,mm,k)))]),['<b>الإجمالي</b>','<b>'+sum('am')+'</b>','<b>'+sum('duty')+'</b>']]))}
    if(tab==='me')m.innerHTML=card('بياناتي',tableNS(['البيان','التفاصيل'],[['الاسم',s.name],['رقم البصمة',s.fp],['الإيميل',s.mail],['الجامعة',s.uni],['بداية التدريب',dmy(s.start)],['نهاية التدريب',dmy(s.end)],...(s.periods||[]).map((p,i)=>['فترة التدريب '+(i+1),'من '+dmy(p.start)+' إلى '+dmy(p.end)])].map(([a,b])=>[a,esc(b)])))+card('الموبايل والعنوان',
      `${[s.phone||'',...(s.extraPhones||[]),''].slice(0,5).map((v,i)=>`<label>${i?'موبايل إضافي':'الموبايل الأساسي'}<input class="ph" type="tel" value="${esc(v)}"></label>`).join('')}<label>الإيميل (إجباري)<input id="ml" type="email" dir="ltr" maxlength="100" value="${esc(s.mail||'')}"></label><label>العنوان<textarea id="adr" maxlength="300">${esc(s.address||'')}</textarea></label>
      ${btn('حفظ التعديل',async()=>{const list=[...document.querySelectorAll('.ph')].map(x=>digits(x.value).replace(/[\s-]/g,'')).filter(Boolean);if(!list.length)return alert('اكتب رقم موبايل واحد على الأقل.');if(list.some(x=>!/^\+?\d{10,14}$/.test(x)))return alert('راجع أرقام الموبايل.');
        const ml=$('ml').value.trim().toLowerCase();if(!isMail(ml))return alert('اكتب إيميل صحيح.');const d={phone:list[0],extraPhones:list.slice(1),address:$('adr').value.trim(),mail:ml};await db.collection('students').doc(sid).update(d);Object.assign(s,d);alert('تم الحفظ ✓');await go('me')},'p')}<p>تقدر تضيف رقم، احفظ، وهتظهر خانة جديدة.</p>`);
    // absence limit: status per rotation + warning when exceeded
    try{const ab=await all(db.collection('absences').where('sid','==',sid)),rr=absRot([s],thisMonth(),ab.filter(x=>x.monthly),ab.filter(x=>x.date)),over=rr.filter(o=>o.over);
      if(tab==='abs'&&rr.length)m.insertAdjacentHTML('afterbegin',card('الغياب المسموح في الروتيشن',table(['الروتيشن','صباحي','نبطشيات','الإجمالي','المسموح','الحالة'],rr.map(o=>[esc(o.label),o.am,o.duty,o.am+o.duty,o.limit,o.over?'<b class="warn">متجاوز بـ '+o.excess+' يوم</b>':'تمام'])))+'');
      if(over.length){const t=over.map(o=>'روتيشن '+o.rname+': غيابك '+(o.am+o.duty)+' يوم والحد المسموح '+o.limit+' (زيادة '+o.excess+')').join('\n');
        m.insertAdjacentHTML('afterbegin','<div class="c"><b class="warn">⚠ تنبيه: تجاوزت الحد المسموح للغياب.</b><p>'+esc(t).replace(/\n/g,'<br>')+'</p><p>برجاء التواصل مع مسئول أطباء الامتياز.</p></div>');
        if(!warned){warned=true;alert('تنبيه: تجاوزت الحد المسموح للغياب.\n'+t+'\nبرجاء التواصل مع المسئول.')}}
    }catch(x){console.error(x)}
  };
  NAV=[];await go('home');
}


/* ---------- admin: ONE default schedule (group + 4 duties) for ALL active students ---------- */
// docs are written with auto:true; a student's own save later replaces his doc and removes the flag, so re-publishing never overwrites a student's edit
async function loadTpl(){
  const box=$('tplbox');if(!box)return;const month=nextMonth(),t=await one('meta','dutyTemplate');if(!$('tplbox'))return;
  const c=t&&t.month===month?t:{group:'sat',duties:[]},sts=S.filter(s=>stOf(s)==='active'&&inTraining(s,month));
  const mids=c.duties.filter(x=>x.type==='mid'),ovs=c.duties.filter(x=>x.type==='overnight'),inp=(id,v)=>`<input type="date" id="${id}" value="${esc(v||'')}" min="${month}-01" max="${month}-31">`;
  box.innerHTML=`<p>شهر ${month}: اختار أيام الصباحي، ونبطشيتين ميد ونبطشيتين مبيت، وبعدين دوس نشر. بتتعمل لكل أطباء الامتياز النشطين (${sts.length} طبيب)، والطبيب يعدلها من يوم 25 لـ28، ومن ما يعدلش تفضل زي ما اخترت. ${t&&t.month===month?'<b>(محفوظ)</b>':'<b class="warn">(لسه ما اتنشرش)</b>'}</p>`
   +`<label>أيام الصباحي<select id="tg">${opts([['sat','السبت والأحد والاثنين'],['tue','الثلاثاء والأربعاء والخميس']],c.group)}</select></label>`
   +`<h3>ميد (1م–7م)</h3><div class="row">${inp('tm0',mids[0]?.date)}${inp('tm1',mids[1]?.date)}</div>`
   +`<h3>مبيت (7م–8ص)</h3><div class="row">${inp('to0',ovs[0]?.date)}${inp('to1',ovs[1]?.date)}</div>`
   +btn('نشر لكل أطباء الامتياز النشطين',async()=>{
     if(!await syncTime(auth.currentUser.uid))return alert('تعذر قراءة وقت السيرفر.');
     if(nextMonth()!==month)return alert('الشهر اتغير. حدث الصفحة.');
     const group=$('tg').value,duties=[['tm0','mid'],['tm1','mid'],['to0','overnight'],['to1','overnight']].map(([id,type])=>({date:$(id).value,type}));
     if(duties.some(x=>!x.date))return alert('أدخل تاريخ النبطشيتين الميد والمبيت.');
     if(duties.some(x=>x.date.slice(0,7)!==month))return alert('كل التواريخ لازم تكون داخل شهر '+month+'.');
     if(new Set(duties.map(x=>x.date)).size!==4)return alert('لا يمكن تكرار التاريخ.');
     const e=checkDuties(group,duties,month);if(e&&!confirm(e+'\nده مخالف للقواعد. تنشرها برضه؟'))return;
     duties.sort((a,b)=>a.date.localeCompare(b.date));
     const cur=new Map((await all(db.collection('duties').where('month','==',month))).map(d=>[d.sid,d]));
     const todo=sts.filter(s=>!cur.has(s.id)||cur.get(s.id).auto);
     await db.collection('meta').doc('dutyTemplate').set({month,group,duties});
     for(let i=0;i<todo.length;i+=400){const bt=db.batch();todo.slice(i,i+400).forEach(s=>bt.set(db.collection('duties').doc(s.id+'_'+month),{sid:s.id,month,group,duties,auto:true}));await bt.commit()}
     alert('تم النشر ✓ لـ '+todo.length+' طبيب من '+sts.length+(todo.length<sts.length?' (الباقي عدّل نبطشياته بنفسه).':'.'));loadTpl()},'p');
}

/* ---------- admin ---------- */
let S=[],L={unis:[],rots:[]},R=[];
// rotation names exactly as the admin listed them
const ROTS=['الاشعه','الاطفال','الباطنة العامة','الجراحة العامة','الخاصات','الرمد','الطوارئ','النساء والتوليد','النفسية والعصبية','العناية والتخدير','الصدر','طب الاسرة','القلب والصدر','المسالك البولية'];
const OLD=['الباطنة العامة','النساء والتوليد','الاطفال','الجراحة العامة','الطوارئ','الخاصات'];
const Y1=OLD.slice(0,4),Y2=['العناية والتخدير','النفسية والعصبية','الطوارئ','طب الاسرة','الخاصات'];
// spelling-insensitive key: alef/ta marbuta forms, "ال" and spaces are ignored
const rkey=t=>String(t||'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').split(/\s+/).map(w=>w.replace(/^(و?)ال/,'$1')).join('');
const ALIAS={'باطنة':'الباطنة العامة','تخدير':'العناية والتخدير','تخدير و عناية':'العناية والتخدير','مسالك':'المسالك البولية','اشعة':'الاشعه'};
const RMAP=Object.fromEntries([...ROTS.map(n=>[rkey(n),n]),...Object.entries(ALIAS).map(([k,v])=>[rkey(k),v])]);
const fixRot=n=>RMAP[rkey(n)]||String(n||'').trim();
async function adminStart(){
  NAV=[];STV=null;
  if(ROLE==='admin')pushInit(auth.currentUser.uid);   // the admin's own phone/browser can receive the intern-message alerts too
  [S,R]=await Promise.all([all(db.collection('students')),all(db.collection('requests').where('status','==','pending'))]);
  if(ROLE==='admin')setTimeout(()=>autoMessages().catch(e=>console.error('auto',e)),4000);
  L=await one('meta','lists')||{unis:[...UNIS],rots:[...ROTS]};
  UMAP=(await one('meta','unicats'))?.list||[];
  try{REGN=(await all(db.collection('registrations'))).length}catch(x){REGN=0}
  if(ROLE==='admin'||PERMS.st)home();else await TABS()[0][2]();
  // live counters: new registrations / pending receipts show up on the home page without reopening it
  liveOff.forEach(f=>{try{f()}catch(x){}});liveOff=[];
  liveOff.push(db.collection('registrations').onSnapshot(sn=>{if(sn.size===REGN)return;REGN=sn.size;if(curKey()==='home')home()},e=>console.error('live reg',e)));
  liveOff.push(db.collection('requests').where('status','==','pending').onSnapshot(sn=>{const n=sn.docs.map(d=>({id:d.id,...d.data()}));if(n.length===R.length&&n.every((x,i)=>R[i]&&R[i].id===x.id))return;R=n;if(curKey()==='home')home()},e=>console.error('live req',e)));
  if(ROLE==='admin')liveOff.push(db.collection('absEdits').where('seen','==',false).onSnapshot(sn=>{if(sn.size===ABSN)return;ABSN=sn.size;if(curKey()==='home')home()},e=>console.error('live absEdits',e)));
  // students added after publishing get the saved default (only missing ones, server time)
  if(synced&&ROLE==='admin')try{const nm=nextMonth(),t=await one('meta','dutyTemplate');if(t&&t.month===nm){const have=new Set((await all(db.collection('duties').where('month','==',nm))).map(d=>d.sid)),miss=S.filter(s=>stOf(s)==='active'&&inTraining(s,nm)&&!have.has(s.id));if(miss.length){const bt=db.batch();miss.slice(0,400).forEach(s=>bt.set(db.collection('duties').doc(s.id+'_'+nm),{sid:s.id,month:nm,group:t.group,duties:t.duties,auto:true}));await bt.commit()}}}catch(x){console.error('default duties',x)}
}
const ALLTABS=()=>[['home','الرئيسية',home],['st','أطباء الامتياز',()=>students()],...FCATS.filter(([k])=>k!=='other'||S.some(x=>catKey(x)==='other')).map(([k,l])=>['c_'+k,l,()=>students('c_'+k)]),['req','الإيصالات',requests],['abs','الغياب',absences],['rep','التقارير',()=>{RCAT='';RLOCK=false;return report()}],['reg','التسجيل'+(REGN?' ('+REGN+')':''),registrations],['fel','الزمالة',()=>fellowsPage()],['users','المستخدمين',()=>usersPage()]];
const TABS=()=>PERMS.fp&&ROLE==='staff'?[['abs','رفع البصمة',fpPage],['fel','تقارير الحضور',()=>fpReport()],['rep','تقارير الأطباء',()=>fpInterns()]]:ALLTABS().filter(([k])=>ROLE!=='admin'||!['c_menoufia','c_gov','c_private','c_out','req','abs','reg'].includes(k)).filter(([k])=>ROLE==='admin'||(k==='home'||k.startsWith('c_')?PERMS.st:PERMS[k]));
const page=(tab,html)=>{CURTAB=tab;queueRoster();shell('لوحة الأدمن',TABS(),tab);if(PERMS.fp&&ROLE==='staff')officerLook();$('m').innerHTML=(PERMS.fp&&ROLE==='staff'||canEdit(tab==='home'||tab.startsWith('c_')?'st':tab)?'':'<p class="warn noprint">👁 القسم ده للمشاهدة فقط</p>')+html();
  // every admin page with a table gets the print / Excel buttons (unless it already has them)
  const m=$('m');if(m.querySelector('table')&&![...m.querySelectorAll('button')].some(b=>b.textContent.trim()==='تصدير Excel'))m.insertAdjacentHTML('beforeend',exportBar())};
// pending self-registrations: "تسجيل الطبيب" opens the student form pre-filled (you add fingerprint, system and dates); saving it removes the request
// builds the student (with its rotations and end date) from the registration: 12 months = first rotation + automatic distribution; less = the chosen rotations, durations by system
function generateFrom(s,names){
  const dur=s.months||12;let used=0;s.rotations=[];
  for(const name of names){if(used>=dur)break;const l=Math.min(dur-used,rotLen(s.system,s.year,name)),e=addMon(s.start,used+l);e.setDate(e.getDate()-1);s.rotations.push({name,start:isoD(addMon(s.start,used)),end:isoD(e)});used+=l}
  s.end=endOf(s.start,dur);
}
const regPre=r=>{const s={name:r.name||'',phone:r.phone||'',mail:r.mail||'',extraPhones:[],address:r.address||'',uni:r.uni||'',system:r.system||'old',year:r.year||1,months:+r.months||12,start:r.start||'',end:'',rotations:[]};
  if(s.start){if(s.months>=12)generate(s,r.first||'');else if((r.rots||[]).length)generateFrom(s,r.rots);else s.end=endOf(s.start,s.months)}
  return s};
async function registrations(){
  track('reg',registrations);
  const rs=(await all(db.collection('registrations'))).sort((a,b)=>(a.created?.toMillis?.()||0)-(b.created?.toMillis?.()||0));REGN=rs.length;
  page('reg',()=>card('طلبات التسجيل ('+rs.length+')',table(['الاسم','الموبايل','الإيميل','العنوان','الجامعة','النظام','المدة','البداية','النهاية','الروتيشنات','تنبيه','القرار'],rs.map(r=>[esc(r.name),esc(r.phone),esc(r.mail||''),esc(r.address),esc(r.uni),r.system==='new'?'جديد - السنة '+(r.year===2?'الثانية':'الأولى'):'قديم',(+r.months||12)+' شهر',dmy(r.start),r.start?dmy(endOf(r.start,+r.months||12)):'',(+r.months||12)>=12?'أول روتيشن: '+esc(r.first||''):esc((r.rots||[]).join('، ')),
    S.some(x=>[x.phone,...(x.extraPhones||[])].includes(r.phone))?'<span class="warn">الرقم موجود عند طبيب مسجل</span>':'',
    btn('تسجيل الطبيب',()=>edit(null,regPre(r),r.id),'p')+' '+btn('حذف',async()=>{if(!confirm('حذف طلب '+r.name+'؟'))return;await db.collection('registrations').doc(r.id).delete();await registrations()})]))));
}
const saveStudent=async s=>{const{id,...d}=s;const old=await one('students',id).catch(()=>null);await db.collection('students').doc(id).set(d);
  const what=changes(old,s);if(what)audit(old?'تعديل':'إضافة',s,what)};
/* ---------- audit log ---------- */
const FIELDS={name:'الاسم',fp:'رقم البصمة',phone:'الموبايل',address:'العنوان',uni:'الجامعة',nid:'الرقم القومي',uniName:'جامعة البكالوريوس',start:'البداية',end:'النهاية',fee:'قيمة الإيصال',rotations:'الروتيشنات',periods:'فترات التدريب',status:'الحالة'};
function changes(old,s){
  if(!old)return'طبيب جديد';
  const j=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort()):x)||'';
  const out=Object.entries(FIELDS).filter(([k])=>j(old[k])!==j(s[k])).map(([k,l])=>k==='rotations'?l:l+': '+(old[k]??'—')+' ← '+(s[k]??'—'));
  const show=p=>p?'وصل '+p.receipt+' ('+money(p.amount)+')':'—';
  new Set([...Object.keys(old.pays||{}),...Object.keys(s.pays||{})]).forEach(m=>{const a=old.pays?.[m],b=s.pays?.[m];if(j(a)!==j(b))out.push('شهر '+m+': '+show(a)+' ← '+show(b))});
  return out.join(' | ');
}
// never blocks or breaks a save
// deletes the duty schedules (all months) of codes that have no intern record; checked again on the server first
async function deleteOrphans(ids,month){
  if(!confirm('هيتمسح كل جداول النبطشيات (كل الشهور) لـ '+ids.length+' كود ملوش طبيب. المسح نهائي. تكمل؟'))return;
  let n=0;
  for(const sid of ids){
    if(await one('students',sid))continue;
    for(const d of await all(db.collection('duties').where('sid','==',sid))){await db.collection('duties').doc(d.id).delete();n++}
    audit('مسح نبطشيات من غير طبيب',{id:sid},sid);
  }
  alert('اتمسح '+n+' جدول ✓');await report('dutyst',month);
}
// duty schedules whose intern is no longer in the list: look the name up in the audit log and receipt requests
async function whoAreOrphans(month){
  const list=(await all(db.collection('duties').where('month','==',month))).filter(d=>(d.duties||[]).length&&!S.some(s=>s.id===d.sid)),rows=[],unknown=[];
  for(const d of list){
    const a=await all(db.collection('audit').where('sid','==',d.sid)),r=await all(db.collection('requests').where('sid','==',d.sid));
    const name=a.find(x=>x.name)?.name||r.find(x=>x.name)?.name||'مش موجود في السجلات';
    const log=[...new Set(a.map(x=>x.action+(x.detail?' ('+x.detail.slice(0,60)+')':'')))].slice(0,5).join('، ');
    if(!a.some(x=>x.name)&&!r.some(x=>x.name))unknown.push(d.sid);
    rows.push([esc(name),esc(log||'—'),d.duties.map(x=>dmy(x.date)).sort().join('، '),esc(d.sid)]);
  }
  $('m').insertAdjacentHTML('beforeend',card('نبطشيات من غير طبيب ('+rows.length+')',(rows.length?table(['الاسم','اللي في السجل','تواريخ النبطشيات','الكود'],rows):'<p>مفيش ✓</p>')
    +(unknown.length?'<div class="row noprint">'+btn('🗑 مسح نبطشيات اللي مش موجودين في السجلات ('+unknown.length+')',()=>deleteOrphans(unknown,month),'d')+'</div>':'')));
  $('m').lastElementChild.scrollIntoView();
}
function audit(action,s,detail){
  const u=auth.currentUser;if(!u||!(isAdminUid(u.uid)||ROLE==='staff'))return;
  db.collection('audit').add({at:firebase.firestore.FieldValue.serverTimestamp(),by:u.uid,who:u.email||u.uid,action,sid:s.id||'',name:s.name||'',detail:String(detail||'').slice(0,1500)}).catch(e=>console.error('audit',e));
}
async function auditView(){
  track('audit',auditView);
  const l=(await db.collection('audit').orderBy('at','desc').limit(200).get()).docs.map(d=>d.data());
  page('home',()=>card('سجل التعديلات (آخر 200)',table(['الوقت','الأدمن','العملية','الطبيب','التفاصيل'],l.map(x=>[x.at?x.at.toDate().toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):'',esc(x.who),esc(x.action),esc(x.name),esc(x.detail)]))));
}
/* ---------- full backup ---------- */
async function backup(){
  const names=['students','meta','notes','requests','registrations','duties','absences','messages','announcements','fpmap','logins','audit','swaps','fellows','fellowDuties','fellowAbsences','fellowNotes','passed'],data={},failed=[];
  for(const n of names)try{data[n]=await all(db.collection(n))}catch(e){failed.push(n)}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download='backup-'+today()+'.json';
  document.body.appendChild(a);a.click();a.remove();
  alert('اتنزلت النسخة ✓\nعدد أطباء الامتياز: '+(data.students||[]).length+(failed.length?'\nمتقراش: '+failed.join('، '):'')+'\nاحفظها في مكان آمن لأن فيها بيانات أطباء الامتياز.');
}
/* ---------- training ending within 30 days ---------- */
const plusDays=n=>new Date(Date.parse(today())+n*864e5).toISOString().slice(0,10);
const endingSoon=()=>activeOnly().filter(s=>s.end&&s.end>=today()&&s.end<=plusDays(30)).sort((a,b)=>a.end.localeCompare(b.end));
function missingMonths(s){const out=[];if(!s.start||!s.end||exempt(s))return out;for(let m=s.start.slice(0,7);m<=s.end.slice(0,7)&&out.length<36;m=addMonth(m,1))if(!s.pays?.[m])out.push(m);return out}
async function homeExtra(){
  if(ROLE==='admin')try{ABSN=(await all(db.collection('absEdits').where('seen','==',false))).length}catch(e){console.error('absEdits',e)}
  if(curKey()!=='home'||document.getElementById('homeX'))return;
  if(ROLE==='admin'&&ABSN)$('m').insertAdjacentHTML('afterbegin','<div class="c"><b class="warn">⚠ مسئول البصمة عدّل الغياب ('+ABSN+' تعديل جديد)</b><div class="row">'+btn('شوف التعديلات',absEditsView,'p')+'</div></div>');
  $('m').insertAdjacentHTML('beforeend','<div id="homeX" class="hm-s noprint"><h2>أدوات النظام</h2><div class="row">'+btn('💾 نسخة احتياطية',backup)+btn('♻️ استرجاع نسخة',restoreBackup)+btn('📜 سجل التعديلات',auditView)+(ROLE==='admin'?btn('✏️ تعديلات مسئول البصمة',absEditsView):'')+'</div></div>');
}
const saveLists=()=>db.collection('meta').doc('lists').set({unis:L.unis,rots:L.rots});
const active=()=>S.filter(s=>!s.evacuated);
// the student COUNT everywhere is active students only (not seconded / dropped / evacuated)
const activeOnly=()=>S.filter(s=>stOf(s)==='active');
// where is this receipt number already used? returns a description, or '' if free ("أمر دفع" is not a number, so it can repeat)
const dupReceipt=(receipt,skip={})=>{
  if(!String(receipt||'').trim()||isOrder(receipt))return'';const k=norm(receipt);
  for(const s of S){const pays=s.id===skip.sid&&skip.pays?skip.pays:(s.pays||{});
    for(const[m,p] of Object.entries(pays))if(norm(p.receipt)===k&&!(s.id===skip.sid&&m===skip.month)&&!(skip.allowPart&&s.id===skip.sid&&p.part))return'الطبيب '+s.name+' (شهر '+m+')'}
  if(!skip.noPending){const q=R.find(x=>x.id!==skip.reqId&&norm(x.receipt)===k);if(q)return'طلب مستني التأكيد للطبيب '+(S.find(s=>s.id===q.sid)?.name||q.name)}
  return''};
// receipt numbers that are used more than once among saved payments
const dupList=()=>{const m=new Map();for(const s of S)for(const[mo,p] of Object.entries(s.pays||{})){if(!String(p.receipt||'').trim()||isOrder(p.receipt))continue;const k=norm(p.receipt);if(!m.has(k))m.set(k,[]);m.get(k).push({s,mo,p})}return[...m.values()].map(a=>a.filter((x,i)=>!x.p.part||!a.slice(0,i).some(y=>y.s.id===x.s.id&&y.p.part))).filter(a=>a.length>1)};
const exempt=s=>Object.values(s.pays||{}).some(p=>/[أا]مر دفع/.test(p.receipt||''));
const inTraining=(s,m)=>s.periods?.length?s.periods.some(p=>p.start.slice(0,7)<=m&&p.end.slice(0,7)>=m):s.start&&s.start.slice(0,7)<=m&&(!s.end||s.end.slice(0,7)>=m);
const inPeriod=(s,d)=>!s.periods?.length||s.periods.some(p=>p.start<=d&&d<=p.end);
const isGov=s=>{const c=s.uni?catOf(s.uni):'';return c==='gov'||((!c||c==='other')&&!!s.periods?.length)};
// start / end stay the first and last day of all periods, so every other screen keeps working
function applyPeriods(s){
  const l=(s.periods||[]).filter(p=>p.start&&p.end);if(!l.length)return;
  s.start=l.map(p=>p.start).sort()[0];s.end=l.map(p=>p.end).sort().pop();
  s.months=Math.max(1,Math.round(l.reduce((n,p)=>n+(new Date(p.end)-new Date(p.start))/864e5+1,0)/30.44));
}
const unpaid=m=>activeOnly().filter(s=>inTraining(s,m)&&!s.pays?.[m]&&!exempt(s));
const STATUS=[['active','نشط'],['seconded','منتدب'],['dropped','منقطع'],['evacuated','تم الإخلاء']];
// old records only have the evacuated flag, so derive the status from it
const stOf=s=>s.status||(s.evacuated?'evacuated':'active');
const stName=s=>(STATUS.find(x=>x[0]===stOf(s))||[,''])[1];
const ended=()=>activeOnly().filter(s=>s.end&&s.end<today());
const noFp=s=>!String(s.fp||'').trim();   // student with no fingerprint number
function home(){
  RCAT='';RLOCK=false;
  track('home',home);
  if(!document.getElementById('hmcss')){const st=document.createElement('style');st.id='hmcss';st.textContent=`
.hm-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:12px}
.hm-g button{width:100%;margin:0;padding:12px;border-radius:12px;border:1px solid #d5e0e3;border-right:5px solid #0b7285;background:#fff;color:#14262b;text-align:right;cursor:pointer}
.hm-g button.w{border-right-color:#d97706}.hm-g button.r{border-right-color:#dc2626}.hm-g b{display:block;font-size:26px;margin-top:4px}
.hm-g button:nth-child(1){background:#e1f5ee;color:#085041;border-color:#08504133;border-right-color:#085041}.hm-g button:nth-child(2){background:#faeeda;color:#633806;border-color:#63380633;border-right-color:#633806}.hm-g button:nth-child(3){background:#e6f1fb;color:#0c447c;border-color:#0c447c33;border-right-color:#0c447c}.hm-g button:nth-child(4){background:#eeedfe;color:#3c3489;border-color:#3c348933;border-right-color:#3c3489}.hm-g button:nth-child(5){background:#fcebeb;color:#791f1f;border-color:#791f1f33;border-right-color:#791f1f}.hm-g button:nth-child(6){background:#fbeaf0;color:#72243e;border-color:#72243e33;border-right-color:#72243e}.hm-g button:nth-child(7){background:#faece7;color:#712b13;border-color:#712b1333;border-right-color:#712b13}.hm-g button:nth-child(8){background:#eaf3de;color:#27500a;border-color:#27500a33;border-right-color:#27500a}
.hm-s{background:#fff;color:#14262b;border:1px solid #d5e0e3;border-radius:12px;padding:12px;margin-bottom:12px}.hm-s h2{margin:0 0 8px;font-size:16px}
.hm-s .row{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}`;document.head.appendChild(st)}
  const stat=([l,n,f,c])=>btn(l+'<b>'+n+'</b>',f,c);
  page('home',()=>`<div class="hm-g noprint">${[['أطباء الامتياز النشطين',activeOnly().length,()=>students(),''],['لم يسددوا هذا الشهر — الحكومي',unpaid(thisMonth()).filter(s=>catHas('gov',s)).length,()=>{RCAT='gov';return report('unpaid')},'w'],['لم يسددوا هذا الشهر — الباقي',unpaid(thisMonth()).filter(s=>catHas('rest',s)).length,()=>{RCAT='rest';return report('unpaid')},'w'],['إيصالات مستنية',R.length,requests,'w'],['طلبات تسجيل جديدة',REGN,registrations,'w'],['انتهى تدريبهم بدون إخلاء',ended().length,()=>students('ended'),'r'],['تدريبهم هيخلص خلال 30 يوم',endingSoon().length,()=>report('ending'),''],['أطباء بدون رقم بصمة',activeOnly().filter(noFp).length,()=>students(undefined,{mi:'nofp'}),'r'],['نبطشيات الشهر الجديد',nextMonth(),dutiesPage,'']].map(stat).join('')}</div>
<div class="hm-s noprint"><h2>شغل يومي</h2><div class="row">${btn('＋ تسجيل طبيب جديد',newDoctor,'p')}${ROLE==='admin'?btn('📥 استيراد الغياب',()=>absences()):''}${btn('📄 شهادات وإفادات',()=>papersPage(),'p')}${btn('👥 منسقي الروتيشنات',coordinatorsPage)}</div></div>`
  +(S.length?'':card('البداية','<p>مفيش أطباء لسه. دوس "＋ تسجيل طبيب جديد" أو استقبل طلبات التسجيل من الدكاترة.</p>')));
  homeExtra();
}
function dutiesPage(){
  track('duties',dutiesPage);
  page('home',()=>card('تسجيل النبطشيات الافتراضية للشهر الجديد','<div id="tplbox"><p>جاري التحميل…</p></div>')+`<div class="row noprint">${btn('رجوع للرئيسية',home)}</div>`);
  loadTpl();
}
// university category is worked out from the name, so no saved data changes
const UCATS=[['menoufia','جامعة المنوفية'],['gov','جامعات حكومية'],['ahlia','جامعات أهلية'],['private','جامعات خاصة'],['out','خارج الجمهورية'],['other','غير مصنف']];
let UMAP=[];   // the admin's own choices [{u,c}], they win over the automatic guess
const catOf=u=>UMAP.find(x=>x.u===u)?.c||autoCat(u);
const autoCat=u=>{const t=String(u||'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي');
  if(/اوكرانيا|روسيا|قيرغ|السودان|خارج/.test(t))return'out';
  if(/اهلي|الجلاله|الجلالة|العلمين/.test(t))return'ahlia';
  if(/منوفي/.test(t))return'menoufia';
  if(/6 ?اكتوبر|مصر للعلوم|الدلتا للعلوم|الحديث|حورس|خاص/.test(t))return'private';
  if(/القاهر|عين شمس|اسكندري|المنصور|طنطا|الزقازيق|بنها|اسيوط|سوهاج|قنا|جنوب الوادي|اسوان|المنيا|بني سويف|الفيوم|السويس|بورسعيد|دمياط|كفر الشيخ|حلوان|الازهر|الاقصر|دمنهور|مطروح|العريش/.test(t))return'gov';
  return'other'};
// the separate sections of the program (ahlia counts with private; gov follows the same rule as the gov form)
const FCATS=[['menoufia','جامعة المنوفية'],['gov','الجامعات الحكومية'],['private','الجامعات الخاصة'],['out','خارج الجمهورية'],['other','غير مصنف']];
const uniCat=u=>{const c=catOf(u);return c==='ahlia'?'private':c};
const catKey=s=>isGov(s)?'gov':uniCat(s.uni);
const catLabel=k=>k==='rest'?'غير الحكومية':(FCATS.find(x=>x[0]===k)||[,''])[1];
const catHas=(k,s)=>k==='rest'?catKey(s)!=='gov':catKey(s)===k;   // rest = everyone except government
const GOV_UNIS=['القاهرة','عين شمس','الاسكندرية','الازهر','بنها','طنطا','المنصورة','الزقازيق','السويس','الفيوم'].map(x=>'جامعة '+x);
const catUnis=(k,list)=>[...new Set([...(k==='gov'?GOV_UNIS:k==='menoufia'?['جامعة المنوفية']:[]),...list])].filter(u=>u&&uniCat(u)===k);
let RCAT='',RLOCK=false;   // category chosen in the reports page
const inCat=s=>!RCAT||(!!s&&catHas(RCAT,s));
// first question of any new registration: which section
function newDoctor(){
  track('newdoc',newDoctor);
  const mine=ROLE==='admin'||PERMS.st;
  page(mine?'st':'fel',()=>card('تسجيل طبيب جديد: اختار الفئة الأول','<div class="row">'
    +(mine?FCATS.filter(([k])=>k!=='other').map(([k,l])=>btn(l,()=>edit(null,{_cat:k}),'p')).join(''):'')
    +(ROLE==='admin'||PERMS.fel?btn('الزمالة',()=>fellowEdit(null),'p'):'')+'</div>'));
}
const uniOpts=(sel,cat)=>opts([['','كل الجامعات'],...[...new Set((cat?S.filter(x=>catHas(cat,x)):S).map(s=>s.uni).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'))],sel);
const curRot=s=>{const t=today(),r=(s.rotations||[]).find(r=>r.start&&r.end&&r.start<=t&&t<=r.end);return r?esc(r.name):'—'};
/* ---------- certificate: the official form (A4 portrait). Extra data lives in s.cert; every line is editable before printing ---------- */
const CERT_CSS=`#certov{position:fixed;top:0;left:0;right:0;bottom:0;z-index:100;background:#e5e7eb;overflow:auto;padding:10px;font-family:Cairo,Tahoma,Arial,sans-serif;direction:rtl}
#certov .bar{max-width:794px;margin:0 auto 10px;text-align:center;font-size:14px}
#certov .bar>button,#certov .pn button{margin:0 4px 6px;padding:9px 20px;border-radius:10px;border:0;font:inherit;font-weight:700;cursor:pointer;background:#6d28d9;color:#fff}
#certov .bar>button.x,#certov .pn button.x{background:#fff;color:#1f2a44;border:1px solid #cbd5e1}
#certov .tl{display:inline-block;margin:0 8px 6px;font-size:13px}
#certov .tl input[type=number]{width:60px;padding:4px;border:1px solid #cbd5e1;border-radius:8px}
#certov .pn{background:#fff;border-radius:10px;padding:8px 10px;margin:4px 0 8px;text-align:right}
#certov .pn summary{cursor:pointer;font-weight:700;margin-bottom:6px}
#certov .pn .g{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:6px}
#certov .pn label{display:flex;flex-direction:column;font-size:13px;flex:1 1 150px}
#certov .pn input,#certov .pn select{padding:6px;border:1px solid #cbd5e1;border-radius:8px;font:inherit}
#certwrap{margin:0 auto;position:relative}
#certsheet{width:794px;min-height:1122px;background:#fff;position:absolute;top:0;right:0;transform-origin:top right;box-sizing:border-box;padding:0 54px 28px;color:#000;font-family:'Times New Roman','Traditional Arabic',Cairo,serif;font-weight:700;font-size:20px;line-height:1.7}
#certsheet.fr{border:8px double #b8923b}
#certsheet .lg{display:none;height:100px;margin:6px auto 0}
#certsheet.fr .lg{display:block}
#certsheet .c{text-align:center}
#certsheet .nm{text-align:center;font-size:30px;line-height:1.5;margin:2px 0}
#certsheet .en{direction:ltr;text-align:center;font-family:'Times New Roman',serif}
#certsheet .par{text-align:justify}
#certsheet .n{display:inline-block;direction:ltr;unicode-bidi:isolate}
#certsheet table{width:100%;border-collapse:collapse}
#certsheet table.ct{margin:10px 0;font-size:18px}
#certsheet table.ct th,#certsheet table.ct td{border:1px solid #000;padding:2px 6px;text-align:center;line-height:1.6}
#certsheet table.ct td.d{direction:ltr}
#certsheet .sg td{text-align:center;vertical-align:top;font-size:17px;padding:0 4px}
@media screen{#certsheet [contenteditable]:hover{outline:1px dashed #9ca3af}}
@page{size:A4 portrait;margin:0}
@media print{body>*:not(#certov){display:none!important}html,body{margin:0!important;padding:0!important;background:#fff!important}#certov{position:static!important;background:#fff!important;padding:0!important;overflow:visible!important}#certov .bar{display:none!important}#certwrap{width:794px!important;height:auto!important;margin:0!important}#certsheet{transform:none!important;position:static!important;min-height:0!important}}`;
const ARD=v=>String(v==null?'':v).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
const cdate=v=>v?ARD(String(v).replace(/-/g,'/')):'';      // 2025-11-01 -> ٢٠٢٥/١١/٠١ (year/month/day, as on the form)
// this form is only for graduates of universities in Russia, Ukraine, Kyrgyzstan and Georgia (matched on the university name, spelling variants included)
const normAr=v=>String(v||'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ـ/g,'');
const CERT_RE=[[/روسي/,'روسيا'],[/اوكران/,'أوكرانيا'],[/قيرغ|قرغ|كيرغ|كرغ/,'قيرغيزستان'],[/جورجي/,'جورجيا']];
const certCountry=s=>{const u=normAr(s.uni);const m=CERT_RE.find(([re])=>re.test(u));return m?m[1]:''};
const certUni=s=>!!certCountry(s);
const nearEnd=s=>!!s.end&&s.end>=today()&&s.end<=plusDays(30);
// rotations already finished (the only ones printed while training is still running)
const doneRots=s=>(s.rotations||[]).filter(r=>r.name&&r.start&&r.end&&r.end<=today());
const nD=v=>v?`<span class="n">${cdate(v)}</span>`:'',nN=v=>v?`<span class="n">${ARD(esc(v))}</span>`:'';
const SIGN0=[{t:'شئون الأطباء',n:'أ/ محمود بدوي'},{t:'مدير الإدارة',n:'أ/ سماح قدري'},{t:'مدير عام الخدمات الطبية',n:'أ.د/ فؤاد زناتي'},{t:'المدير التنفيذي',n:'أ.د/ محمد صبري'}];
async function certificate(s){
  if(!certUni(s))return alert('نموذج الشهادة ده مخصص لأطباء جامعات روسيا وأوكرانيا وقيرغيزستان وجورجيا فقط.');
  const[sg,last]=await Promise.all([one('meta','certSign'),one('meta','certLast')]);
  const c={gender:'m',birth:'',place:'',country:certCountry(s),uniEn:'',eqDate:last?.eqDate||'',decNo:last?.decNo||'',decDate:last?.decDate||'',vNo:'',vDate:''};
  Object.entries(s.cert||{}).forEach(([k,v])=>{if(v)c[k]=v});
  const SG=sg?.list?.length?sg.list:SIGN0,t0=today(),done=!!s.end&&s.end<t0;
  const rots=(done?(s.rotations||[]).filter(r=>r.name):doneRots(s)).slice().sort((a,b)=>(a.start||'').localeCompare(b.start||''));
  const body=()=>{
    const m=c.gender!=='f',G=(a,b)=>m?a:b,E=(cls,h)=>`<div class="${cls}" contenteditable="true">${h}</div>`;
    const eq=c.eqDate?`وقد أوصت لجنة المعادلات بجلستها بتاريخ ${nD(c.eqDate)} بالموافقة على معادلة درجة البكالوريوس في الطب والجراحة. `:'';
    const dec=c.decNo?`وقد صدر قرار رئيس المجلس الأعلى للجامعات رقم (${nN(c.decNo)}) ${c.decDate?'بتاريخ '+nD(c.decDate)+' ':''}بمعادلة درجة البكالوريوس في الطب والجراحة. `:'';
    const tr=`${done?G('وقد قضى فترة تدريبه','وقد قضت فترة تدريبها'):G('ويقضي فترة تدريبه','وتقضي فترة تدريبها')} بالمستشفيات الجامعية ${G('كطبيب','كطبيبة')} امتياز خلال الفترة من ${nD(s.start)} إلى ${nD(s.end)}${rots.length?' بالأقسام الآتية:':'.'}`;
    return `<img class="lg" src="icon-512.png" alt="">`
     +E('c',G('تشهد المستشفيات الجامعية / جامعة المنوفية بأن السيد الطبيب','تشهد المستشفيات الجامعية / جامعة المنوفية بأن السيدة الطبيبة'))
     +E('nm',esc(s.name||''))
     +`<table><tr><td>${E('','تاريخ الميلاد / '+nD(c.birth))}</td><td>${E('',' جهة الميلاد / '+esc(c.place))}</td></tr></table>`
     +E('c',G('والحاصل','والحاصلة')+' على بكالوريوس الطب والجراحة من دولة '+esc(c.country)+' جامعة')
     +E('en',esc(c.uniEn))
     +E('par',eq+dec+tr)
     +(rots.length?`<table class="ct"><tr><th style="width:44px">م</th><th>القسم</th><th style="width:150px">من</th><th style="width:150px">إلى</th></tr>${rots.map((r,i)=>`<tr><td>${ARD(i+1)}</td><td contenteditable="true">${esc(r.name)}</td><td class="d" contenteditable="true">${cdate(r.start)}</td><td class="d" contenteditable="true">${cdate(r.end)}</td></tr>`).join('')}</table>`:'')
     +E('par',G('وقد أعطي له هذه الشهادة بناء على طلبه وذلك لتقديمها إلى من يهمه الأمر','وقد أعطيت لها هذه الشهادة بناء على طلبها وذلك لتقديمها إلى من يهمه الأمر'))
     +`<table><tr><td>${E('','قسيمة السداد '+nN(c.vNo))}</td><td>${E('','بتاريخ '+nD(c.vDate))}</td></tr></table>`
     +E('c','وهذه شهادة منا بذلك')
     +`<table class="sg" style="margin-top:10px"><tr>${SG.map(x=>`<td><div class="sgT" contenteditable="true">${esc(x.t)}</div></td>`).join('')}</tr><tr>${SG.map(x=>`<td><div class="sgN" contenteditable="true" style="margin-top:34px">${esc(x.n)}</div></td>`).join('')}</tr></table>`;
  };
  $('certov')?.remove();
  if(!document.getElementById('certcss')){const st=document.createElement('style');st.id='certcss';st.textContent=CERT_CSS;document.head.appendChild(st)}
  const lsGet=(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:v}catch(e){return d}},lsSet=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
  const F=(k,l,type,x)=>`<label>${l}<input id="cf_${k}" type="${type||'text'}" value="${esc(c[k]||'')}" ${x||''}></label>`;
  const ov=document.createElement('div');ov.id='certov';
  ov.innerHTML=`<div class="bar"><button id="certp">طباعة</button><button class="x" id="certx">إغلاق</button>
<span class="tl"><label><input type="checkbox" id="cfr"> الشعار والإطار</label></span><span class="tl">مسافة أعلى الصفحة (سم) <input type="number" id="ctop" min="0" max="12" step="0.5"></span>
<details class="pn" open><summary>بيانات الشهادة (بتتحفظ للطبيب)</summary><div class="g">
<label>النوع<select id="cf_gender"><option value="m">ذكر</option><option value="f">أنثى</option></select></label>
${F('birth','تاريخ الميلاد','date')}${F('place','جهة الميلاد')}${F('country','الدولة','text','list="cfco"')}<datalist id="cfco"><option value="روسيا"><option value="أوكرانيا"><option value="قيرغيزستان"><option value="جورجيا"></datalist>
${F('uniEn','اسم الجامعة بالإنجليزي مع الدولة','text','dir="ltr" placeholder="Tyumen State Medical University – Russian Federation"')}
${F('eqDate','تاريخ جلسة لجنة المعادلات','date')}${F('decNo','رقم قرار المجلس الأعلى')}${F('decDate','تاريخ القرار','date')}${F('vNo','رقم قسيمة السداد')}${F('vDate','تاريخ القسيمة','date')}
</div><button id="csv">حفظ بيانات الشهادة</button><button class="x" id="csg">حفظ أسماء التوقيعات كإعداد دائم</button></details>
<div>كل سطر في الشهادة قابل للتعديل: دوس عليه واكتب. عدّل البيانات من اللوحة الأول، وبعدين عدّل الكلام. ومن نافذة الطباعة تقدر تحفظها PDF.</div></div>
<div id="certwrap"><div id="certsheet"><div id="certin"></div></div></div>`;
  document.body.appendChild(ov);
  const wrap=$('certwrap'),sheet=$('certsheet'),inn=$('certin');
  const fit=()=>{const k=Math.min(1,(innerWidth-20)/794);sheet.style.transform='scale('+k+')';wrap.style.width=794*k+'px';wrap.style.height=sheet.offsetHeight*k+'px'};
  const draw=()=>{inn.innerHTML=body();fit()},rd=()=>{Object.keys(c).forEach(k=>{const e=$('cf_'+k);if(e)c[k]=e.value})};
  $('cf_gender').value=c.gender;$('cfr').checked=lsGet('certFr','0')==='1';$('ctop').value=lsGet('certTop','3');
  const look=()=>{sheet.classList.toggle('fr',$('cfr').checked);sheet.style.paddingTop=(+$('ctop').value||0)+'cm';lsSet('certFr',$('cfr').checked?'1':'0');lsSet('certTop',$('ctop').value);fit()};
  $('cfr').onchange=$('ctop').oninput=look;look();draw();
  const pn=ov.querySelector('.pn');pn.oninput=pn.onchange=e=>{if(e.target.id&&e.target.id.startsWith('cf_')){rd();draw()}};
  window.onresize=fit;
  $('certp').onclick=()=>print();
  $('certx').onclick=()=>{ov.remove();window.onresize=null};
  $('csv').onclick=async()=>{rd();s.cert={...c};await db.collection('students').doc(s.id).update({cert:s.cert});
    await db.collection('meta').doc('certLast').set({eqDate:c.eqDate,decNo:c.decNo,decDate:c.decDate});alert('اتحفظت بيانات الشهادة ✓')};
  $('csg').onclick=async()=>{const t=[...ov.querySelectorAll('.sgT')],n=[...ov.querySelectorAll('.sgN')];
    await db.collection('meta').doc('certSign').set({list:t.map((x,i)=>({t:x.textContent.trim(),n:n[i].textContent.trim()}))});alert('اتحفظت أسماء التوقيعات ✓')};
}
const curRotName=s=>{const t=today(),r=(s.rotations||[]).find(r=>r.start&&r.end&&r.start<=t&&t<=r.end);return r?r.name:'—'};
// real .xlsx: serial, name, university, current rotation, start, end, status — for exactly the students shown (status / university / search filters apply)
async function exportStudents(list,ev){
  if(!list.length)return alert('مفيش أطباء في القايمة دي.');
  const X=await loadXLSX(),head=['م','اسم الطبيب','رقم البصمة','الرقم القومي','الجامعة','جامعة البكالوريوس (خارج الجمهورية)','الروتيشن الحالي','بداية الامتياز','نهاية الامتياز','حالة الطبيب'];
  const ws=X.utils.aoa_to_sheet([head,...list.map((s,i)=>[i+1,s.name||'',String(s.fp||''),s.nid||'',s.uni||'',s.uniName||'',curRotName(s),dmy(s.start),dmy(s.end),stName(s)])]);
  ws['!cols']=[{wch:6},{wch:32},{wch:14},{wch:18},{wch:34},{wch:34},{wch:22},{wch:16},{wch:16},{wch:14}];
  const wb=X.utils.book_new();wb.Workbook={Views:[{RTL:true}]};X.utils.book_append_sheet(wb,ws,'أطباء الامتياز');
  X.writeFile(wb,'students-'+(ev||'current')+'-'+today()+'.xlsx');
}
// ---- formatted "export everything" workbook (ExcelJS: colours, borders, frozen headers, links) ----
let exlP=null;
const loadExcelJS=()=>window.ExcelJS?Promise.resolve(window.ExcelJS):(exlP=exlP||new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';s.onload=()=>res(window.ExcelJS);s.onerror=()=>{exlP=null;rej(new Error('تعذر تحميل مكتبة الإكسيل، اتأكد من الإنترنت.'))};document.head.appendChild(s)}));
const XC={dark:'FF0B7285',mid:'FF3B9DB0',light:'FFE3F2F5',zebra:'FFF6F9FA',line:'FFB8C4C8',white:'FFFFFFFF',link:'FF1864AB'};
const XST={active:['FFD3F9D8','FF2B8A3E'],seconded:['FFD0EBFF','FF1971C2'],dropped:['FFFFE3E3','FFC92A2A'],evacuated:['FFE9ECEF','FF495057']};
function buildAllDetails(E,list,A,D,N){
  const wb=new E.Workbook();wb.creator='برنامج أطباء الامتياز';
  const F=(o={})=>({name:'Arial',size:11,...o});
  const bd={top:{style:'thin',color:{argb:XC.line}},left:{style:'thin',color:{argb:XC.line}},bottom:{style:'thin',color:{argb:XC.line}},right:{style:'thin',color:{argb:XC.line}}};
  const fill=argb=>({type:'pattern',pattern:'solid',fgColor:{argb}});
  const used=new Set(['كل أطباء الامتياز']);
  const names=list.map((s,i)=>{const base=((i+1)+' '+(s.name||'طبيب')).replace(/[\[\]:*?\/\\']/g,' ').replace(/\s+/g,' ').slice(0,31).trim();let n=base;for(let k=2;used.has(n);k++)n=base.slice(0,26)+' '+k;used.add(n);return n});
  const page=(ws,land)=>{ws.pageSetup={paperSize:9,orientation:land?'landscape':'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,margins:{left:.4,right:.4,top:.5,bottom:.5,header:.3,footer:.3}}};
  // ----- sheet 1: every student -----
  const cnt={};list.forEach(s=>{const k=stOf(s);cnt[k]=(cnt[k]||0)+1});
  const ix=wb.addWorksheet('كل أطباء الامتياز',{views:[{rightToLeft:true,state:'frozen',ySplit:4}]});
  const head=['م','اسم الطبيب (اضغط لفتح صفحته)','رقم البصمة','الجامعة','الموبايل','الروتيشن الحالي','بداية الامتياز','نهاية الامتياز','حالة الطبيب'];
  [6,34,13,34,16,22,15,15,14].forEach((w,i)=>ix.getColumn(i+1).width=w);
  ix.mergeCells('A1:I1');const t1=ix.getCell('A1');t1.value='كشف أطباء الامتياز';t1.font=F({size:18,bold:true,color:{argb:XC.white}});t1.fill=fill(XC.dark);t1.alignment={horizontal:'center',vertical:'middle'};ix.getRow(1).height=34;
  ix.mergeCells('A2:I2');const t2=ix.getCell('A2');
  t2.value='تاريخ التصدير: '+dmy(today())+'   |   العدد (النشط): '+(cnt.active||0)+STATUS.filter(x=>x[0]!=='active'&&cnt[x[0]]).map(x=>'   |   '+x[1]+': '+cnt[x[0]]).join('');
  t2.font=F({bold:true,color:{argb:'FF14262B'}});t2.fill=fill(XC.light);t2.alignment={horizontal:'center',vertical:'middle'};ix.getRow(2).height=24;
  ix.getRow(3).height=6;
  const hr=ix.getRow(4);hr.values=head;hr.height=26;
  hr.eachCell(c=>{c.font=F({bold:true,color:{argb:XC.white}});c.fill=fill(XC.mid);c.alignment={horizontal:'center',vertical:'middle',wrapText:true};c.border=bd});
  list.forEach((s,i)=>{
    const r=ix.getRow(5+i);r.values=[i+1,s.name||'—',s.fp||'',s.uni||'',s.phone||'',curRotName(s),dmy(s.start),dmy(s.end),stName(s)];r.height=22;
    r.eachCell({includeEmpty:true},(c,n)=>{if(n>9)return;c.font=F();c.border=bd;c.alignment={horizontal:n===2||n===4?'right':'center',vertical:'middle',wrapText:true};if(i%2)c.fill=fill(XC.zebra)});
    [3,5].forEach(n=>{r.getCell(n).numFmt='@'});
    const nm=r.getCell(2);nm.value={text:s.name||'—',hyperlink:"#'"+names[i]+"'!A1"};nm.font=F({color:{argb:XC.link},underline:true});
    const st=XST[stOf(s)]||XST.active,sc=r.getCell(9);sc.fill=fill(st[0]);sc.font=F({bold:true,color:{argb:st[1]}});
  });
  ix.autoFilter={from:{row:4,column:1},to:{row:4+list.length,column:9}};page(ix,true);
  ix.properties.tabColor={argb:XC.dark};
  // ----- one sheet per student -----
  list.forEach((s,i)=>{
    const ws=wb.addWorksheet(names[i],{views:[{rightToLeft:true}]});
    [26,30,24,30].forEach((w,k)=>ws.getColumn(k+1).width=w);
    ws.properties.tabColor={argb:(XST[stOf(s)]||XST.active)[1]};
    const back=ws.getCell('A1');back.value={text:'← رجوع لكشف الأسماء',hyperlink:"#'كل أطباء الامتياز'!A1"};back.font=F({color:{argb:XC.link},underline:true,bold:true});
    let n=2;
    ws.mergeCells('A2:D2');const tt=ws.getCell('A2');tt.value=s.name||'طبيب';tt.font=F({size:16,bold:true,color:{argb:XC.white}});tt.fill=fill(XC.dark);tt.alignment={horizontal:'center',vertical:'middle'};ws.getRow(2).height=32;
    const st=XST[stOf(s)]||XST.active;
    ws.mergeCells('A3:D3');const sb=ws.getCell('A3');sb.value='الحالة: '+stName(s);sb.font=F({bold:true,color:{argb:st[1]}});sb.fill=fill(st[0]);sb.alignment={horizontal:'center',vertical:'middle'};ws.getRow(3).height=22;
    n=4;
    const bar=title=>{n+=1;ws.mergeCells(n,1,n,4);const c=ws.getCell(n,1);c.value=title;c.font=F({size:12,bold:true,color:{argb:XC.white}});c.fill=fill(XC.mid);c.alignment={horizontal:'right',vertical:'middle',indent:1};ws.getRow(n).height=24};
    const kv=(k,v,fmt)=>{n+=1;const a=ws.getCell(n,1),b=ws.getCell(n,2);a.value=k;a.font=F({bold:true});a.fill=fill(XC.light);a.border=bd;a.alignment={horizontal:'right',vertical:'middle',indent:1};
      ws.mergeCells(n,2,n,4);b.value=v;b.font=F();b.alignment={horizontal:'right',vertical:'middle',wrapText:true,indent:1};if(fmt)b.numFmt=fmt;
      for(let c=2;c<=4;c++)ws.getCell(n,c).border=bd;
      const len=String(v??'').length;ws.getRow(n).height=len>70?Math.min(150,20*Math.ceil(len/70)):21};
    const th=cols=>{n+=1;cols.forEach((h,k)=>{const c=ws.getCell(n,k+1);c.value=h;c.font=F({bold:true,color:{argb:XC.white}});c.fill=fill(XC.dark);c.border=bd;c.alignment={horizontal:'center',vertical:'middle',wrapText:true}});ws.getRow(n).height=22};
    const tr=(vals,k,fmts)=>{n+=1;vals.forEach((v,j)=>{const c=ws.getCell(n,j+1);c.value=v;c.font=F();c.border=bd;c.alignment={horizontal:'center',vertical:'middle',wrapText:true};if(k%2)c.fill=fill(XC.zebra);if(fmts&&fmts[j])c.numFmt=fmts[j]})};
    const none=()=>{n+=1;ws.mergeCells(n,1,n,4);const c=ws.getCell(n,1);c.value='لا يوجد';c.font=F({italic:true,color:{argb:'FF868E96'}});c.alignment={horizontal:'center'}};
    const sec=(title,cols,rows,fmts)=>{n+=1;bar(title);if(!rows.length)return none();th(cols);rows.forEach((r,k)=>tr(r,k,fmts))};
    bar('بيانات الطبيب');
    kv('الاسم',s.name||'');kv('رقم البصمة',s.fp||'','@');kv('الموبايل',s.phone||'','@');kv('موبايلات إضافية',(s.extraPhones||[]).join(' - '),'@');kv('الإيميل',s.mail||'');kv('العنوان',s.address||'');kv('الجامعة',s.uni||'');
    kv('النظام',s.system==='new'?'جديد — السنة '+(s.year||1):'قديم');kv('مدة التدريب',durOf(s)+' شهر');kv('بداية التدريب',dmy(s.start));kv('نهاية التدريب',dmy(s.end));
    if(s.fee)kv('المبلغ الشهري',+s.fee||0,'#,##0');
    kv('ملحوظات',N[s.id]||'');
    sec('الروتيشنات',['الروتيشن','من','إلى'],(s.rotations||[]).map(r=>[r.name||'',dmy(r.start),dmy(r.end)]));
    const pays=Object.entries(s.pays||{}).sort();
    sec('المدفوعات',['الشهر','رقم الوصل','التاريخ','المبلغ'],pays.map(([m,p])=>[m,String(p.receipt||''),dmy(p.date),+p.amount||0]),[null,'@',null,'#,##0.##']);
    if(pays.length){n+=1;const tot=Math.round(pays.reduce((t,[,p])=>t+(+p.amount||0),0)*100)/100;ws.mergeCells(n,1,n,3);const a=ws.getCell(n,1);a.value='الإجمالي';a.font=F({bold:true});a.fill=fill(XC.light);a.alignment={horizontal:'center'};
      const b=ws.getCell(n,4);b.value=tot;b.numFmt='#,##0.##';b.font=F({bold:true});b.fill=fill(XC.light);b.alignment={horizontal:'center'};for(let c=1;c<=4;c++)ws.getCell(n,c).border=bd}
    const ab=A[s.id]||[];
    sec('الغياب الشهري',['الشهر','غياب صباحي','غياب نبطشيات'],ab.filter(x=>x.monthly).sort((a,b)=>a.month.localeCompare(b.month)).map(x=>[x.month,+x.am||0,+x.duty||0]));
    sec('أيام الغياب',['التاريخ','النوع'],ab.filter(x=>!x.monthly&&x.date).sort((a,b)=>a.date.localeCompare(b.date)).map(x=>[dmy(x.date),x.kind==='duty'?'نبطشية':'صباحي']));
    sec('النبطشيات',['التاريخ','النوع','الروتيشن','مجموعة الصباحي'],(D[s.id]||[]).flatMap(d=>(d.duties||[]).filter(x=>x.date).map(x=>({...x,g:d.group}))).sort((a,b)=>a.date.localeCompare(b.date)).map(x=>[dmy(x.date),x.type==='mid'?'ميد':'مبيت',rotAt(s.rotations,x.date),x.g==='tue'?'الثلاثاء والأربعاء والخميس':'السبت والأحد والاثنين']));
    page(ws,false);
  });
  return wb;
}
// one workbook: first sheet = every student (all statuses), then one formatted sheet of full details per student
async function exportAllDetails(cat){
  const who=cat?S.filter(s=>catKey(s)===cat):S;
  if(!who.length)return alert('مفيش أطباء.');
  try{
    const[E,abs,dut,nts]=await Promise.all([loadExcelJS(),all(db.collection('absences')),all(db.collection('duties')),all(db.collection('notes'))]);
    const N=Object.fromEntries(nts.map(x=>[x.id,x.text||'']));
    const A={},D={};abs.forEach(x=>(A[x.sid]=A[x.sid]||[]).push(x));dut.forEach(x=>(D[x.sid]=D[x.sid]||[]).push(x));
    const rank=s=>STATUS.findIndex(x=>x[0]===stOf(s));
    const list=who.slice().sort((a,b)=>rank(a)-rank(b)||(a.name||'').localeCompare(b.name||'','ar'));
    const buf=await buildAllDetails(E,list,A,D,N).xlsx.writeBuffer();
    const url=URL.createObjectURL(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a=document.createElement('a');a.href=url;a.download='all-students-'+(cat?cat+'-':'')+today()+'.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  }catch(x){console.error(x);alert('الملف متعملش: '+(x.message||x))}
}
function students(mode,pre){
  track('st:'+(mode||''),()=>students(mode,{restore:true}));
  let NST={};
  const cat=mode?.startsWith('c_')?mode.slice(2):'';
  page(cat?mode:'st',()=>card(cat?catLabel(cat):mode==='ended'?'انتهى تدريبهم':'أطباء الامتياز',`<div class="row noprint"><input id="q" placeholder="اسم أو بصمة أو موبايل"><label><select id="ev">${opts([['','النشطين'],['all','الكل'],...STATUS],'')}</select></label><label style="${cat?'display:none':''}"><select id="ct">${opts([['','كل أنواع الجامعات'],...UCATS],'')}</select></label><label><select id="su">${uniOpts('',cat)}</select></label><label><select id="mi">${opts([['','كل أطباء الامتياز'],['nofp','بدون رقم بصمة'],['nomail','بدون إيميل']],'')}</select></label>${btn('＋ طبيب جديد',()=>cat&&cat!=='other'?edit(null,{_cat:cat}):newDoctor(),'p')}${cat==='gov'&&ROLE==='admin'?btn('📥 استيراد الجامعات الحكومية',()=>govImport()):''}${cat?btn('📊 تقارير الفئة',()=>{RCAT=cat;RLOCK=true;return report()}):'' }${btn('تصدير أطباء الامتياز (Excel)',()=>exportStudents(getList(),cat||$('ev').value))}${btn('تصدير جميع البيانات',()=>exportAllDetails(cat),'p')}${btn('🔔 فحص الإشعارات',()=>checkPush())}</div><div id="lst"></div>`));
  // the students matching the current filters (status / university / search); the Excel export uses the same list
  const getList=()=>{const q=$('q').value.trim(),ev=$('ev').value,u=$('su').value,mi=$('mi').value;
    return(mode==='ended'?ended():S.filter(s=>ev==='all'||(ev===''?stOf(s)==='active':stOf(s)===ev))).filter(s=>!u||s.uni===u).filter(s=>cat?catKey(s)===cat:!$('ct').value||catOf(s.uni)===$('ct').value).filter(s=>!mi||(mi==='nofp'?noFp(s):!isMail(s.mail))).filter(s=>!q||(s.name+' '+s.fp+' '+(s.nid||'')+' '+s.phone+' '+(s.extraPhones||[]).join(' ')).includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'ar'))};
  // only 10 rows are shown at a time (previous / next); the Excel export above still exports the whole filtered list
  const PER=10;let pg=0;
  const checkPush=async()=>{const l=getList();if(!l.length)return alert('اختار أطباء الامتياز الأول (بحث أو فلتر).');const m=await notifyStatus(l.map(s=>s.id));if(!m)return alert('الفحص ماشتغلش.\nالسبب: '+lastRelayErr+'\n'+NST_NEEDS);NST=m;show()};
  const show=()=>{const q=$('q').value.trim(),ev=$('ev').value,u=$('su').value,mi=$('mi').value;
    const ct=$('ct').value;STV={mode,q,ev,u,mi,pg,ct};
    if(mode!=='ended'&&!cat&&!q&&!ev&&!u&&!mi&&!ct){$('lst').innerHTML='<p>اكتب اسم أو رقم بصمة أو موبايل، أو اختار جامعة أو حالة عشان تظهر الأسماء.</p>';return}
    const list=getList(),pages=Math.max(1,Math.ceil(list.length/PER)),noMail=list.filter(x=>!isMail(x.mail)).length,noFpN=list.filter(noFp).length;pg=Math.min(pg,pages-1);
    const part=list.slice(pg*PER,pg*PER+PER),info=list.length?`${list.length} طبيب — المعروض ${pg*PER+1} إلى ${pg*PER+part.length}`+(noFpN?` — <span class="warn">بدون بصمة: ${noFpN}</span>`:'')+(noMail?` — <span class="warn">بدون إيميل: ${noMail}</span>`:'')+(Object.keys(NST).length?` — الإشعارات مفعلة: ${list.filter(s=>NST[s.id]&&NST[s.id].on>0).length} من ${list.length}`:''):'مفيش أطباء بالفلتر ده';
    const pager=pages>1?`<div class="row noprint">${btn('السابق',()=>{pg--;show()})}<span>صفحة ${pg+1} من ${pages}</span>${btn('التالي',()=>{pg++;show()})}</div>`:'';
    $('lst').innerHTML=`<p>${info}</p>`+table(['الاسم','البصمة','الرقم القومي','الإيميل',(cat||$('ct').value)==='out'?'الدولة':'الجامعة',...((cat||$('ct').value)==='out'?['جامعة البكالوريوس']:[]),'بداية الامتياز','نهاية الامتياز','الروتيشن الحالي','الحالة','الإشعارات',''],part.map(s=>[esc(s.name)+(s.suspended?' <span class="warn">(موقوف)</span>':''),noFp(s)?'<span class="warn">ناقص</span>':esc(s.fp),esc(s.nid||''),isMail(s.mail)?esc(s.mail):'<span class="warn">ناقص</span>',esc(s.uni),...((cat||$('ct').value)==='out'?[s.uniName?esc(s.uniName):'<span class="warn">ناقص</span>']:[]),dmy(s.start),dmy(s.end),curRot(s),stName(s),nstText(NST[s.id]),btn('فتح',()=>edit(s))]))+pager;
    const bs=[...$('lst').querySelectorAll('.row button')];if(pg===0&&bs[0])bs[0].disabled=true;if(pg>=pages-1&&bs[1])bs[1].disabled=true};
  const draw=()=>{pg=0;show()};
  $('q').oninput=draw;$('ev').onchange=$('su').onchange=$('mi').onchange=$('ct').onchange=draw;
  if(pre&&pre.mi)$('mi').value=pre.mi;
  if(pre&&pre.ct)$('ct').value=pre.ct;
  if(pre&&pre.restore&&STV&&STV.mode===mode){$('q').value=STV.q;$('ev').value=STV.ev;$('su').value=STV.u;$('mi').value=STV.mi;$('ct').value=STV.ct||'';pg=STV.pg;show()}else draw();
}
// formatting for the student page (scoped to #m.stp, so no other page is affected)
if(!document.getElementById('stpcss')){const st=document.createElement('style');st.id='stpcss';st.textContent=`.stp .c{background:#fff;border:1px solid #d5e0e3;border-radius:14px;padding:14px;margin:0 0 16px;box-shadow:0 1px 4px #0b728514;overflow:hidden}
.stp .c>h2{margin:-14px -14px 14px;padding:11px 16px;background:linear-gradient(90deg,#0b7285,#3b9db0);color:#fff;font-size:17px;border-radius:0}
.stp .fgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px 16px;align-items:end;margin-bottom:12px}
.stp label{display:flex;flex-direction:column;gap:5px;font-weight:bold;font-size:13px;color:#2f5560}
.stp label input,.stp label select,.stp label textarea{width:100%;box-sizing:border-box}
.stp input,.stp select,.stp textarea{padding:8px 10px;border:1px solid #b8c4c8;border-radius:8px;font-size:14px;background:#fff;font-family:inherit}
.stp input:focus,.stp select:focus,.stp textarea:focus{outline:2px solid #3b9db0;border-color:#3b9db0}
.stp textarea{min-height:80px;resize:vertical}
.stp .row{display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center;margin:8px 0}
.stp .fgrid.row{display:grid}
.stp .fgrid>button{justify-self:start;min-width:44px}
.stp button{border-radius:8px;padding:8px 16px;font-weight:bold;cursor:pointer}
.stp .tw{overflow-x:auto;border:1px solid #d5e0e3;border-radius:10px;margin:8px 0}
.stp table{width:100%;border-collapse:collapse}
.stp th{background:#0b7285;color:#fff;padding:9px 8px;font-size:13px;white-space:nowrap;border:1px solid #0b7285}
.stp td{padding:6px 8px;border:1px solid #e1e8ea;text-align:center;vertical-align:middle}
.stp tbody tr:nth-child(even){background:#f6f9fa}
.stp td input{text-align:center}
.stp .bdg{display:inline-block;margin-right:8px;padding:2px 12px;border-radius:12px;font-size:13px;font-weight:bold;background:#fff;vertical-align:middle}
.stp .st-active{color:#2b8a3e}.stp .st-seconded{color:#1971c2}.stp .st-dropped{color:#c92a2a}.stp .st-evacuated{color:#495057}
@media(max-width:600px){.stp .fgrid{grid-template-columns:1fr 1fr}.stp .c{padding:10px}.stp .c>h2{margin:-10px -10px 12px}}`;document.head.appendChild(st)}
// student page layout (scoped to #m.sp): profile card, tabs, sticky save bar. Tabs only hide cards, so every input stays readable on save
if(!document.getElementById('spcss')){const st=document.createElement('style');st.id='spcss';st.textContent=`
.sp .prof{background:#fff;border:1px solid #d5e0e3;border-radius:16px;overflow:hidden;text-align:center;margin-bottom:12px;color:#14262b}
.sp .prof .band{height:56px;background:#0b7285}
.sp .av{width:64px;height:64px;margin:-32px auto 6px;border-radius:50%;border:3px solid #fff;background:#e1f5ee;color:#085041;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:bold}
.sp .pb{padding:0 14px 14px}.sp .chip{display:inline-block;margin:6px 3px;padding:2px 12px;border-radius:12px;background:#e3f2f5;color:#0b7285;font-size:13px}
.sp .ends{display:flex;justify-content:space-between;font-size:12px;color:#5c747b}
.sp .bar2{height:8px;border-radius:4px;background:#e3f2f5;overflow:hidden}.sp .bar2 i{display:block;height:8px;background:#0b7285}
.sp .duo{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;font-size:13px;color:#5c747b}.sp .duo b{display:block;font-size:16px;color:#14262b}
.sp .tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.sp .tabs button{flex:1 1 40%;padding:10px;border-radius:10px;border:1px solid #b8c4c8;background:#fff;color:#14262b;font-weight:bold;cursor:pointer}
.sp .tabs button.on{background:#0b7285;border-color:#0b7285;color:#fff}
.sp[data-t="0"]>:is(.c,.row):not([data-t="0"]),.sp[data-t="2"]>:is(.c,.row):not([data-t="2"]),.sp[data-t="3"]>:is(.c,.row):not([data-t="3"]){display:none}
.sp[data-t="1"]>:is(.c,.row)[data-t]:not([data-t="1"]){display:none}
.sp .savebar{position:sticky;bottom:0;z-index:40;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px;background:#fff;border-top:1px solid #d5e0e3}
.sp .savebar button{padding:10px 20px;border-radius:10px;font-weight:bold}.sp .savebar span{color:#b35c00;font-size:13px}
.sp details{margin:10px 0}.sp summary{cursor:pointer;font-weight:bold}
@media print{.sp .tabs,.sp .savebar,.sp details{display:none}}`;document.head.appendChild(st)}
async function edit(student,pre,regId){
  const sec=pre?._cat||(CURTAB.startsWith('c_')?CURTAB.slice(2):'');
  let openedId=student?student.id:null;
  const back=()=>{CURTAB=sec?'c_'+sec:'st';const x=S.find(v=>v.id===openedId);if(x)return edit(x);if(!openedId)return edit(null,pre,regId);NAV.pop();return NAV.length?NAV[NAV.length-1].redo():home()};
  track('edit:'+(openedId||'new'),back);
  if(student){const fresh=await one('students',student.id);if(fresh){Object.assign(student,fresh)}}
  const s=student?JSON.parse(JSON.stringify(student)):{id:'n'+Date.now(),name:'',fp:'',phone:'',address:'',uni:'',system:'old',year:1,months:12,start:'',end:'',fee:0,rotations:[],pays:{},evacuated:false,status:'active',...(pre||{})};
  delete s._cat;const cat=sec==='other'?'':sec;
  if(!student&&cat==='menoufia'&&!s.uni)s.uni='جامعة المنوفية';
  if(!student&&cat==='gov'&&!s.periods)s.periods=[{start:'',end:''}];
  if(student)s.months=durOf(s);
  const pickF=x=>JSON.stringify({name:x.name,fp:x.fp,phone:x.phone,ex:x.extraPhones||[],address:x.address,uni:x.uni,nid:x.nid||'',uniName:x.uniName||'',system:x.system,year:x.year,months:x.months,start:x.start,end:x.end,fee:x.fee,status:x.status,rotations:x.rotations||[],periods:x.periods||[],pays:x.pays||{},suspended:!!x.suspended});
  const orig0=student?pickF(s):'';
  // the document as it was on the server when this page was opened (cert is saved on its own, so it is not compared)
  const stable=o=>{if(!o)return'';const{cert,...d}=o;return JSON.stringify(d,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort()):x)};
  let base=student?stable(await one('students',s.id)):null;
  const rebase=async()=>{base=stable(await one('students',s.id))};
  const stale=async()=>{if(base===null)return false;const cur=await one('students',s.id);
    if(stable(cur)===base){if(cur.cert)s.cert=cur.cert;return false}
    alert('بيانات الطبيب اتغيرت من مكان تاني بعد ما فتحت الصفحة، فمحفظتش حاجة عشان متتمسحش.\nافتح الطبيب من جديد وعيد تعديلك.');return true};
  const month=nextMonth();
  const note=student?await one('notes',s.id):null;
  const mab={},abAll=student?await all(db.collection('absences').where('sid','==',s.id)):[],mdays={};abAll.filter(x=>x.monthly).forEach(x=>mab[x.month]={am:x.am,duty:x.duty});
  const F=[['name','الاسم'],['fp','رقم البصمة'],['phone','الموبايل'],['extra','موبايلات إضافية'],['mail','الإيميل (اختياري)','email'],['address','العنوان'],['start','بداية التدريب','date'],['end','نهاية التدريب','date'],['fee','المبلغ الشهري','number']];
  // the payments table is editable: fold its inputs (data-k = the month a row was drawn with) back into s.pays
  let payConflict='';
  const readPays=()=>{
    payConflict='';
    const els=[...document.querySelectorAll('.pe[data-f="month"]')];if(!els.length)return;
    const old=s.pays||{},v=(k,f)=>document.querySelector('.pe[data-k="'+k+'"][data-f="'+f+'"]')?.value,rx=/^\d{4}-(0[1-9]|1[0-2])$/;
    const rows=els.filter(e=>old[e.dataset.k]).map(e=>{const k=e.dataset.k,o=old[k],mm=digits(e.value);return{k,o,month:rx.test(mm)?mm:k,receipt:digits(v(k,'receipt')??o.receipt),date:v(k,'date')??(o.date||''),amount:+(v(k,'amount')||0)}});
    // one receipt can cover several months: changing its number or date on one row changes it on the others too
    rows.forEach(r=>{if(!r.o.part)return;['receipt','date'].forEach(f=>{if(r[f]===(r.o[f]||''))return;rows.forEach(q=>{if(q!==r&&q.o.part&&norm(q.o.receipt)===norm(r.o.receipt)&&q[f]===(q.o[f]||''))q[f]=r[f]})})});
    const seen=new Set();let dup='';rows.forEach(r=>{if(seen.has(r.month))dup=r.month;seen.add(r.month)});
    if(dup){payConflict=dup;alert('الشهر '+dup+' مكرر في المدفوعات. راجع الشهور (تم تجاهل تعديلات المدفوعات الأخيرة).');return}
    const np={};rows.forEach(r=>{np[r.month]={...r.o,receipt:r.receipt,date:r.date,amount:r.amount}});s.pays=np};
  // all calendar months of the training period (a payment order covers all of them)
  const orderMonths=()=>{if(!s.start)return[];const a=s.start.slice(0,7),b=s.end?s.end.slice(0,7):addMonth(a,durOf(s)-1),r=[];for(let m=a;m<=b&&r.length<60;m=addMonth(m,1))r.push(m);return r};
  const orderPick=()=>{
    const on=!!$('ak').value;$('ar').disabled=on;$('an').disabled=on;
    if(!on){$('hint').textContent='';return}
    read();const ms=orderMonths(),f=+s.fee||0;
    if(!ms.length){$('ak').value='';$('ar').disabled=false;$('an').disabled=false;return alert('حدد بداية التدريب الأول (واحفظ الطبيب لو جديد).')}
    $('am').value=ms[0];if(f)$('aa').value=f*ms.length;
    $('hint').textContent='أمر الدفع بيغطي فترة التدريب كلها: '+ms.length+' شهر من '+ms[0]+' إلى '+ms[ms.length-1]+(f?' · المبلغ '+money(f*ms.length):' · اكتب المبلغ الإجمالي')};
  const read=()=>{F.forEach(([k,,t])=>s[k]=t==='number'?+$('f_'+k).value:t==='date'?$('f_'+k).value:t==='email'?$('f_'+k).value.trim().toLowerCase():digits($('f_'+k).value));s.extraPhones=s.extra.split(/[-،,\s]+/).filter(Boolean);delete s.extra;s.uni=$('f_uni').value;s.nid=digits($('f_nid').value);s.uniName=$('f_uniName').value.trim();s.system=$('f_sys').value;s.year=+$('f_year').value;s.months=+$('f_dur').value||12;s.status=$('f_status').value;s.evacuated=s.status==='evacuated';
    s.rotations=s.rotations.map((r,i)=>({name:$('rn'+i).value,start:$('rs'+i).value,end:$('re'+i).value}));
    if($('pf0')){s.periods=(s.periods||[]).map((p,i)=>({start:$('pf'+i).value,end:$('pt'+i).value}));applyPeriods(s)}
    document.querySelectorAll('.ma').forEach(i=>{const m=i.dataset.m;(mab[m]=mab[m]||{})[i.dataset.k]=i.value});readPays()};
  const openTwin=async x=>{if(!openedId)NAV.pop();await edit(x)};
  const save=async()=>{
    read();if(payConflict)return;if(!s.name)return alert('اكتب الاسم.');
    if(s.mail&&!isMail(s.mail))return alert('الإيميل مكتوب بشكل غلط. صححه أو سيبه فاضي.');
    if(!isGov(s))delete s.periods;
    else{const l=[...(s.periods||[])].sort((a,b)=>a.start.localeCompare(b.start));
      if(l.some(p=>!p.start||!p.end||p.end<p.start))return alert('كل فترة تدريب لازم يكون ليها «من» و«إلى» صح.');
      if(l.some((p,i)=>i&&p.start<=l[i-1].end))return alert('فيه فترتين تدريب متداخلين.');
      s.periods=l}
    if(s.nid&&!/^\d{14}$/.test(s.nid)&&!confirm('الرقم القومي المفروض 14 رقم. تحفظه كده؟'))return;
    if(await twinStop(findTwin(S,s,student?S.find(x=>x.id===s.id):null),openTwin))return;
    for(const[m,p] of Object.entries(s.pays||{})){const d=dupReceipt(p.receipt,{sid:s.id,pays:s.pays,month:m,allowPart:true});if(d)return alert('رقم الوصل '+p.receipt+' (شهر '+m+') متسجل قبل كده عند '+d+'. مينفعش يتكرر، عدلي أو احذفي الإيصال.')}
    if(await stale())return;
    await syncSuspend(s);
    await Promise.all([saveStudent(s),db.collection('notes').doc(s.id).set({text:$('f_note').value})]);
    const i=S.findIndex(x=>x.id===s.id);if(i<0)S.push(s);else S[i]=s;
    let msg='تم الحفظ ✓';openedId=s.id;DIRTY=false;
    if(s.fp&&s.loginFp!==s.fp){try{const np=await makeAccount(s);if(np)msg+='\nتم عمل حساب للطبيب. اكتب البيانات دي وابعتها له:\nاليوزر: '+s.fp+'\nكلمة السر: '+np}catch(x){msg+='\nلكن الحساب متعملش ('+(x.code||x.message)+'). احفظ الطبيب تاني عشان يتعمل.'}}
    if(regId&&!student){try{await db.collection('registrations').doc(regId).delete();REGN=Math.max(0,REGN-1)}catch(x){console.error(x)}}
    if(student&&orig0!==pickF(s)){const o=JSON.parse(orig0),n=JSON.parse(pickF(s)),w=[];
      if(JSON.stringify(o.pays)!==JSON.stringify(n.pays))w.push('الإيصالات');if(JSON.stringify(o.rotations)!==JSON.stringify(n.rotations))w.push('الروتيشنات');
      if(o.start!==n.start||o.end!==n.end||o.months!==n.months)w.push('مواعيد التدريب');if(o.status!==n.status)w.push('حالتك');
      msg+=notifyMsg(await notify(s.id,'تحديث في بياناتك','قام المسئول بتحديث '+(w.length?w.join(' و'):'بياناتك')+'. افتح البرنامج للتفاصيل.'))}
    await rebase();alert(msg);return true};
  const saveAbs=async()=>{
    read();const b=db.batch(),n=v=>v===''||v==null?null:+v,added=[],removed=[];
    // edited days become dated absence records: new days are added, erased days are deleted
    for(const key in mdays){const[mo,k]=key.split('_'),want=parseDays(mdays[key]),last=new Date(+mo.slice(0,4),+mo.slice(5),0).getDate();
      if(want.some(d=>+d<1||+d>last))return alert('فيه يوم مش موجود في شهر '+mo+'.');
      const old=abAll.filter(x=>x.date&&x.date.startsWith(mo)&&(x.kind==='duty')===(k==='duty'));
      old.filter(x=>!want.includes(x.date.slice(8))).forEach(x=>{b.delete(db.collection('absences').doc(x.id));removed.push(x)});
      want.filter(d=>!old.some(x=>x.date.slice(8)===d)).forEach(d=>{const date=mo+'-'+d,id=s.id+'_'+date+'_'+k,rec={sid:s.id,date,kind:k};b.set(db.collection('absences').doc(id),rec);added.push({id,...rec})})}
    for(const m of monthsSoFar(s)){const v=mab[m]||{},am=n(v.am),duty=n(v.duty);
      if([am,duty].some(x=>x!==null&&(!Number.isInteger(x)||x<0)))return alert('الغياب لازم يكون رقم صحيح من صفر فأكثر (شهر '+m+').');
      const ref=db.collection('absences').doc(s.id+'_m_'+m);
      if(am===null&&duty===null)b.delete(ref);else b.set(ref,{sid:s.id,month:m,monthly:true,am:am||0,duty:duty||0})}
    await b.commit();removed.forEach(x=>abAll.splice(abAll.indexOf(x),1));abAll.push(...added);Object.keys(mdays).forEach(k=>delete mdays[k]);absNow();alert('تم حفظ الغياب الشهري ✓'+notifyMsg(await notify(s.id,'تحديث في بياناتك','قام المسئول بتحديث الغياب الشهري. افتح البرنامج للتفاصيل.')))};
  const toggleSusp=async()=>{
    if(await stale())return;
    const v=!s.suspended;if(v&&!confirm('إيقاف حساب '+s.name+'؟ مش هيقدر يدخل لحد ما تشغليه.'))return;
    const ls=await all(db.collection('logins').where('sid','==',s.id));
    await Promise.all(ls.map(l=>db.collection('logins').doc(l.id).update({suspended:v})));
    await db.collection('students').doc(s.id).update({suspended:v,autoSusp:firebase.firestore.FieldValue.delete()});
    read();s.suspended=v;delete s.autoSusp;await rebase();const i=S.findIndex(x=>x.id===s.id);if(i>=0)S[i].suspended=v;
    alert(v?'تم إيقاف الحساب ✓':'تم تشغيل الحساب ✓');draw()};
  let dmon=thisMonth(),firstRot='';
  // add a university / rotation name on the spot (saved to the shared lists)
  const addUni=async()=>{const v=(prompt('اسم الجامعة الجديدة:')||'').trim();if(!v)return;read();if(!L.unis.includes(v))L.unis=[...L.unis,v];await saveLists();
    if(cat&&uniCat(v)!==cat){const list=[...UMAP.filter(x=>x.u!==v),{u:v,c:cat}];try{await db.collection('meta').doc('unicats').set({list});UMAP=list}catch(x){console.error(x)}}
    s.uni=v;draw()};
  const addRot=i=>async()=>{const v=(prompt('اسم الروتيشن الجديد:')||'').trim();if(!v)return;read();if(!L.rots.includes(v))L.rots=[...L.rots,v];await saveLists();s.rotations[i].name=v;draw()};
  const dutyMonths=()=>[...new Set([...monthsOf(s),addMonth(thisMonth(),-1),thisMonth(),month])].filter(x=>x<=month).sort().reverse();
  const loadDuty=async m=>{if(!$('dutybox'))return;$('dutybox').innerHTML='<p>جاري التحميل…</p>';const d=await one('duties',s.id+'_'+m);if(dmon!==m||!$('dutybox'))return;adminDutyForm(s.id,m,d,s.rotations)};
  // change the number of months a receipt covers (months of one receipt = consecutive months with the same receipt number)
  const grp=k=>{const rc=norm(s.pays[k].receipt),same=m=>s.pays[m]?.part&&norm(s.pays[m].receipt)===rc;let a=k;while(same(addMonth(a,-1)))a=addMonth(a,-1);const ms=[a];while(same(addMonth(ms[ms.length-1],1)))ms.push(addMonth(ms[ms.length-1],1));return ms.includes(k)?ms:[k]};
  const editSpan=k=>()=>{read();const ms=grp(k),first=ms[0],p0=s.pays[first],cur=ms.length,v=prompt('الوصل '+p0.receipt+' بيغطي كام شهر؟ (1 إلى 12) — الحالي: '+cur,cur);if(v===null)return;
    const n=Math.floor(+digits(v));if(!(n>=1&&n<=12))return alert('اكتب رقم من 1 لـ12.');
    const st0=prompt('الوصل يبدأ من أي شهر؟ (مثال 2026-12) — الحالي: '+first,first);if(st0===null)return;const st=digits(st0);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(st))return alert('اكتب الشهر بالشكل 2026-12.');
    if(n===cur&&st===first)return;
    const total=ms.reduce((t,m)=>t+(+s.pays[m].amount||0),0),per=+s.fee||total/cur,nm=Array.from({length:n},(_,i)=>addMonth(st,i)),busy=nm.find(x=>s.pays[x]&&!ms.includes(x));
    if(busy)return alert('الشهر '+busy+' عليه إيصال تاني، مينفعش الوصل يغطيه.');
    ms.forEach(m=>delete s.pays[m]);nm.forEach(m=>{s.pays[m]=n>1?{receipt:p0.receipt,date:p0.date,amount:per,part:n}:{receipt:p0.receipt,date:p0.date,amount:per}});draw()};
  let spTab=0,drawn=false;
  const decorate=()=>{
    const m=$('m');m.classList.add('sp');
    m.querySelectorAll('.md').forEach(i=>i.addEventListener('input',()=>{mdays[i.dataset.m+'_'+i.dataset.k]=i.value;
      const c=m.querySelector(`.ma[data-m="${i.dataset.m}"][data-k="${i.dataset.k}"]`);c.value=parseDays(i.value).length;c.dispatchEvent(new Event('input',{bubbles:true}))}));
    const cards=[...m.querySelectorAll(':scope>.c')];if(!cards.length)return;
    cards.forEach((c,i)=>{const h=c.querySelector('h2')?.textContent||'';c.dataset.t=!i?0:/المدفوعات/.test(h)?2:/الغياب|النبطشيات/.test(h)?3:1});
    const actions=[...m.querySelectorAll(':scope>.row')],bar=document.createElement('div');bar.className='savebar noprint';
    const row=actions.find(r=>!r.querySelector('button')?.textContent.includes('Excel')&&!r.querySelector('button')?.textContent.includes('طباعة'));
    actions.filter(r=>r!==row).forEach(r=>r.dataset.t=2);
    if(row){bar.append(row.firstElementChild);
      if(row.children.length){const d=document.createElement('details');d.innerHTML='<summary>إجراءات الحساب</summary>';row.replaceWith(d);d.append(row)}else row.remove()}
    const fb=$('backBtn');if(fb){bar.insertAdjacentHTML('beforeend',btn('→ رجوع',goBack));fb.remove()}
    const warn=document.createElement('span');warn.textContent='فيه تعديلات لسه متحفظتش';warn.hidden=!DIRTY;bar.append(warn);
    m.append(bar);m.oninput=()=>{warn.hidden=false};
    bar.firstElementChild?.addEventListener('click',()=>setTimeout(()=>{warn.hidden=!DIRTY},1500));
    const total=s.start&&s.end?new Date(s.end)-new Date(s.start):0,pct=total>0?Math.round(Math.min(100,Math.max(0,(new Date(today())-new Date(s.start))/total*100))):0;
    const words=String(s.name||'').replace(/^د\s*[\/.]\s*/,'').trim().split(/\s+/),paid=Object.keys(s.pays||{}).sort().pop();
    const names=['البيانات','التدريب','المدفوعات','الغياب والنبطشيات'];
    m.insertAdjacentHTML('afterbegin',`<div class="prof"><div class="band"></div><div class="pb"><div class="av">${esc(words.slice(0,2).map(w=>w[0]||'').join(' '))}</div>
<b style="font-size:18px">${esc(s.name||'طبيب جديد')}</b><div>${esc(s.uni||'')}${s.fp?'، بصمة '+esc(s.fp):''}</div>
<span class="chip">${stName(s)}</span>${isGov(s)?'':`<span class="chip">النظام ${s.system==='new'?'الجديد':'القديم'}</span>`}${s.suspended?'<span class="chip">الحساب موقوف</span>':''}
<div class="ends"><span>${dmy(s.start)}</span><span>${total>0?pct+'% من المدة':''}</span><span>${dmy(s.end)}</span></div><div class="bar2"><i style="width:${pct}%"></i></div>
<div class="duo"><div>الروتيشن الحالي<b>${curRot(s)}</b></div><div>آخر شهر مدفوع<b>${esc(paid||'—')}</b></div></div></div></div>
<div class="tabs noprint">${names.map((n,i)=>cards.some(c=>c.dataset.t==i)?`<button data-tab="${i}">${n}</button>`:'').join('')}</div>`);
    const tabs=[...m.querySelectorAll('.tabs button')],show=i=>{spTab=i;m.dataset.t=i;tabs.forEach(b=>b.classList.toggle('on',+b.dataset.tab===i))};
    tabs.forEach(b=>b.onclick=()=>show(+b.dataset.tab));show(spTab);
  };
  const draw=()=>{
    if(drawn)DIRTY=true;drawn=true;
    const gov=isGov(s),hide=gov?' style="display:none"':'';
    if(gov&&!s.periods?.length)s.periods=[{start:s.start||'',end:s.end||''}];
    page(sec?'c_'+sec:'st',()=>card(esc(s.name||'طبيب جديد')+(student?' <span class="bdg st-'+stOf(s)+'">'+stName(s)+'</span>':'')+(s.suspended?' <span class="warn" style="background:#fff;border-radius:10px;padding:1px 8px">(الحساب موقوف)</span>':''),`<div class="row fgrid">${F.map(([k,l,t])=>`<label${k==='start'||k==='end'?hide:''}>${l}<input id="f_${k}" type="${t||'text'}" value="${esc(k==='extra'?(s.extraPhones||[]).join(' - '):s[k]||'')}"></label>`).join('')}
      <label><span id="l_uni">${(s.uni?catOf(s.uni):cat)==='out'?'الدولة':'الجامعة'}</span><select id="f_uni">${opts(['',...new Set([...(cat?catUnis(cat,[...L.unis,...UNIS]):L.unis),s.uni].filter(Boolean))],s.uni)}</select></label>${btn('＋',addUni)}
      <label id="w_uniName" style="${(s.uni?catOf(s.uni):cat)==='out'?'':'display:none'}">اسم جامعة البكالوريوس<input id="f_uniName" value="${esc(s.uniName||'')}"></label>
      <label>الرقم القومي<input id="f_nid" inputmode="numeric" maxlength="14" value="${esc(s.nid||'')}"></label>
      <label${hide}>النظام<select id="f_sys">${opts([['old','قديم'],['new','جديد']],s.system)}</select></label>
      <label${hide}>مدة التدريب<select id="f_dur">${opts(Array.from({length:24},(_,i)=>[String(i+1),(i+1)+' شهر']),String(s.months||12))}</select></label>
      <label${hide}>السنة (للجديد)<select id="f_year">${opts([['1','1'],['2','2']],String(s.year))}</select></label>
      <label>الحالة<select id="f_status">${opts(STATUS,stOf(s))}</select></label></div>
      <label>ملحوظات (إنت بس اللي تشوفها)<textarea id="f_note">${esc(note?.text||'')}</textarea></label>`)
    +(gov?card('فترات التدريب',s.periods.map((p,i)=>`<div class="row"><label>من<input type="date" id="pf${i}" value="${esc(p.start)}"></label><label>إلى<input type="date" id="pt${i}" value="${esc(p.end)}"></label>${s.periods.length>1?btn('✕',()=>{read();s.periods.splice(i,1);applyPeriods(s);draw()},'d'):''}</div>`).join('')
      +`<div class="row">${btn('＋ فترة تدريب',()=>{read();s.periods.push({start:'',end:''});draw()})}</div>`):'')
    +card('الروتيشنات',s.rotations.map((r,i)=>`<div class="row"><select id="rn${i}">${opts([...new Set([...L.rots,r.name])],r.name)}</select>${btn('＋',addRot(i))}<input type="date" id="rs${i}" value="${r.start}"><input type="date" id="re${i}" value="${r.end}">${btn('✕',()=>{read();s.rotations.splice(i,1);draw()},'d')}</div>`).join('')
      +`<div class="row">${btn('＋ دورة',()=>{read();s.rotations.push({name:L.rots[0],start:'',end:''});draw()})}${btn('＋ روتيشن جديد',async()=>{const v=(prompt('اسم الروتيشن الجديد:')||'').trim();if(!v)return;read();if(!L.rots.includes(v))L.rots=[...L.rots,v];await saveLists();s.rotations.push({name:v,start:'',end:''});draw()})}<span${hide}><label>أول روتيشن<select id="first">${opts(s.system==='old'?OLD:s.year===2?Y2:Y1,firstRot)}</select></label>${btn('توزيع تلقائي من تاريخ البداية',()=>{firstRot=$('first').value;read();if(!s.start)return alert('حدد بداية التدريب.');if(s.rotations.length&&!confirm('الروتيشنات الحالية هتتبدل بتوزيع جديد. تكمل؟'))return;generate(s,firstRot);draw()})}</span></div>`)
    +card('المدفوعات',tableNS(['الشهر','الوصل','التاريخ','المبلغ',''],Object.entries(s.pays).sort().map(([k,p])=>[`<input class="pe" type="month" data-k="${esc(k)}" data-f="month" value="${esc(k)}" style="width:140px">`,`<input class="pe" data-k="${esc(k)}" data-f="receipt" value="${esc(p.receipt)}" style="width:130px">`,`<input class="pe" type="date" data-k="${esc(k)}" data-f="date" value="${esc(p.date||'')}" style="width:150px">`,`<input class="pe" type="number" min="0" step="any" data-k="${esc(k)}" data-f="amount" value="${esc(p.amount)}" style="width:110px">`,btn('حذف',()=>{if(!confirm('حذف إيصال '+k+'؟'))return;
        const cur=document.querySelector('.pe[data-k="'+k+'"][data-f="month"]')?.value||k;read();if(payConflict)return;const kk=s.pays[cur]?cur:k;
        const later=[];for(let m=addMonth(kk,1);s.pays[m];m=addMonth(m,1))later.push(m);delete s.pays[kk];
        if(later.length){let prev=kk;for(const m of later){s.pays[prev]=s.pays[m];prev=m}delete s.pays[prev]}
        draw()},'d')]))
      +`<div class="row"><label>الشهر<input type="month" id="am" value="${nextPayMonth(s,R.filter(r=>r.sid===s.id&&r.status!=='no'))}"></label><label>رقم الوصل<input id="ar"></label><label>التاريخ<input type="date" id="ad" value="${today()}"></label><label>المبلغ<input type="number" id="aa" data-fee="${s.fee||0}" value="${s.fee||''}"></label><label><select id="ak"><option value="">وصل</option><option value="1">أمر دفع</option></select></label><label>عدد الشهور<select id="an">${opts([['','تلقائي حسب المبلغ'],...Array.from({length:12},(_,i)=>String(i+1))],'')}</select></label>
      ${btn('إضافة',()=>{const m=$('am').value,receipt=$('ak').value?'أمر دفع':digits($('ar').value),amount=+$('aa').value,date=$('ad').value;read();if(payConflict)return;if(!m||!receipt||!(amount>0))return alert('املا الشهر ورقم الوصل والمبلغ.');
        const om=$('ak').value?orderMonths():null;if($('ak').value&&!om.length)return alert('حدد بداية التدريب الأول (واحفظ الطبيب لو جديد).');
        const f=+s.fee||0,sel=+$('an').value,n=om?om.length:(sel||(f&&amount>f&&amount%f===0?Math.min(amount/f,12):1)),ms=om||Array.from({length:n},(_,i)=>addMonth(m,i)),busy=ms.find(x=>s.pays[x]);
        if(busy)return alert('الشهر '+busy+' متسجل.'+(om?' احذف إيصالاته الأول عشان أمر الدفع يغطي المدة كلها.':''));
        if(n===1&&f&&amount!==f&&!confirm('المبلغ مختلف عن مبلغ الطبيب. تكمل؟'))return;
        if(n>1&&!confirm('الإيصال بمبلغ '+money(amount)+' يغطي '+n+' شهور من '+ms[0]+' إلى '+ms[n-1]+' ('+money(amount/n)+' لكل شهر).'+(f&&amount/n!==f?'\nتنبيه: مبلغ الطبيب الشهري '+money(f):'')+'\nتسجيله؟'))return;
        {const d=dupReceipt(receipt,{sid:s.id,pays:s.pays});if(d)return alert('رقم الوصل '+receipt+' متسجل قبل كده عند '+d+'. مينفعش يتكرر.')}
        s.fee=s.fee||amount/n;
        ms.forEach(x=>{s.pays[x]=n>1?{receipt,date,amount:amount/n,part:n}:{receipt,date,amount}});draw()})}</div><p id="hint"><b></b></p><p>تقدر تعدل الشهر ورقم الوصل والتاريخ والمبلغ مباشرة في الجدول. لو الوصل بيغطي أكتر من شهر، تغيير رقمه أو تاريخه في شهر بيتغير في باقي شهوره. لو مبلغ الإيصال مضاعف لمبلغ الطبيب الشهري بيتسجل تلقائيًا على شهور متتالية. ولو اخترت "أمر دفع" بيتسجل على فترة التدريب كلها بمبلغها كامل. اضغط "حفظ الطبيب" تحت بعد أي تعديل.</p>`)
    +(student&&gov&&abAll.some(x=>x.date)?card('أيام الغياب',tableNS(['الشهر','غياب صباحي','غياب نبطشيات'],[...new Set(abAll.filter(x=>x.date).map(x=>x.date.slice(0,7)))].sort().map(mm=>[mm,...['am','duty'].map(k=>absOf(abAll,mm,k).length+daysLine(absOf(abAll,mm,k)))]))):'')
    +(student&&!gov?card('الغياب الشهري',(monthsSoFar(s).length?tableNS(['الشهر','غياب صباحي','غياب نبطشيات'],monthsSoFar(s).map(m=>['<b>'+m+'</b>',`<input class="ma" type="number" min="0" step="1" data-m="${m}" data-k="am" value="${esc(mab[m]?.am??(absOf(abAll,m,'am').length||''))}"><input class="md" inputmode="numeric" placeholder="أيام الغياب، مثال: 6 ، 21" data-m="${m}" data-k="am" value="${esc(mdays[m+'_am']??absOf(abAll,m,'am').join(' ، '))}">`,`<input class="ma" type="number" min="0" step="1" data-m="${m}" data-k="duty" value="${esc(mab[m]?.duty??(absOf(abAll,m,'duty').length||''))}"><input class="md" inputmode="numeric" placeholder="أيام الغياب، مثال: 6 ، 21" data-m="${m}" data-k="duty" value="${esc(mdays[m+'_duty']??absOf(abAll,m,'duty').join(' ، '))}">`]))+btn('حفظ الغياب',saveAbs,'p')+'<p>الطبيب بيشوف الجدول ده في خانة الغياب عنده، وإنت بس اللي تعدل فيه. سيب الخانتين فاضيين لو الشهر لسه متسجلش.</p>':'<p>حدد بداية التدريب واحفظ الطبيب الأول عشان الشهور تظهر.</p>')):'')
    +(student?card('النبطشيات (عرض وتعديل)',`<label>الشهر<input type="month" id="dutym" value="${dmon}"></label><p>اختاري أي شهر (سابق أو حالي أو الجاي) وعدلي، وبعدين اضغطي "حفظ النبطشيات" اللي جوه الكارت ده.</p><div id="dutybox"></div>`):'')
    +`<div class="row">${btn('حفظ الطبيب',save,'p')}${student?btn('✉️ مراسلة الطبيب',()=>window.openChat(s.id)):''}${student?btn('🔔 فحص الإشعارات',async()=>{const m=await notifyStatus([s.id]);if(!m)return alert('الفحص ماشتغلش.\nالسبب: '+lastRelayErr+'\n'+NST_NEEDS);const x=m[s.id]||{on:0,total:0};alert(x.on>0?'الإشعارات مفعلة على '+x.on+' جهاز ✓':x.total>0?'الطبيب فعّل الإشعارات قبل كده، بس جهازه دلوقتي موقوف. لازم يدوس 🔔 تاني ويسمح من إعدادات المتصفح.':'الطبيب لسه مفعلش الإشعارات على أي جهاز.')}):''}${student?btn(s.suspended?'تشغيل الحساب':'إيقاف الحساب',toggleSusp,s.suspended?'p':'d'):''}${student?btn('إعادة ضبط كلمة السر',async()=>{if(await stale())return;const p=await makeAccount(s);if(p){await rebase();alert('كلمة السر المؤقتة للطبيب '+s.name+': '+p)}}):''}${student?btn('حذف الطبيب',async()=>{if(!confirm('حذف '+s.name+' نهائيًا؟'))return;await removeLogin(s);await db.collection('students').doc(s.id).delete();audit('حذف طبيب',s,'بصمة '+(s.fp||''));S=S.filter(x=>x.id!==s.id);students()},'d'):''}</div>`);$('m').classList.add('stp');
    // start date / duration -> end date automatically; for a NEW student the rotations are laid out automatically too (editable afterwards)
    [['f_start',1],['f_dur',1],['f_sys',0],['f_year',0],['first',0]].forEach(([id,syncEnd])=>{const el=$(id);if(el)el.onchange=()=>{
      if($('first'))firstRot=$('first').value;if(id==='f_sys'||id==='f_year')firstRot='';
      read();if(syncEnd&&s.start)s.end=endOf(s.start,s.months);
      if(!student&&s.start)generate(s,firstRot);draw()}});
    $('ak').onchange=orderPick;
    $('f_uni').onchange=()=>{if(isGov({...s,uni:$('f_uni').value})!==gov){read();return draw()}const out=catOf($('f_uni').value)==='out';$('w_uniName').style.display=out?'':'none';$('l_uni').textContent=out?'الدولة':'الجامعة'};
    if(!student)for(const k of['name','nid','fp','phone']){const el=$('f_'+k);if(el)el.onchange=async()=>{read();const t=findTwin(S,s,null);if(t)await twinStop(t,openTwin)}}
    if(student)showPassed(s);
    if(student){$('dutym').onchange=e=>{if(!e.target.value)return;dmon=e.target.value;loadDuty(dmon)};loadDuty(dmon)}
    decorate();
  };
  draw();
}
// training length in months: saved value, else derived from start/end, else 12
const durOf=s=>s.months||(s.start&&s.end?Math.max(1,Math.min(24,Math.round((new Date(s.end)-new Date(s.start))/2629800000))):12);
const addMon=(start,k)=>{const[y,m,d]=start.split('-').map(Number),last=new Date(y,m+k,0).getDate();return new Date(y,m-1+k,Math.min(d,last))};
const isoD=x=>x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate());
// end date = start + duration - 1 day
const endOf=(start,n)=>{const e=addMon(start,n);e.setDate(e.getDate()-1);return isoD(e)};
function generate(s,first){
  const dur=s.months||12,list=s.system==='old'?OLD:s.year===2?Y2:Y1;
  let i=Math.max(0,list.indexOf(first)),used=0;s.rotations=[];
  while(used<dur){const name=list[i++%list.length],len=Math.min(dur-used,s.system==='old'?2:s.year===2?(name==='الخاصات'?4:2):3);const e=addMon(s.start,used+len);e.setDate(e.getDate()-1);s.rotations.push({name,start:isoD(addMon(s.start,used)),end:isoD(e)});used+=len}
  s.end=s.rotations[s.rotations.length-1].end;
}
// the decision reaches the student as a chat message plus a push notification; returns the line shown to the admin
async function tellStudent(sid,title,text){
  let sent=true;
  try{await db.collection('messages').add({sid,text:text.slice(0,1000),from:'admin',seen:false,created:firebase.firestore.FieldValue.serverTimestamp()})}catch(e){console.error('tell',e);sent=false}
  return(sent?'\nاتبعتت رسالة للطبيب ✓':'\n(الرسالة متبعتتش للطبيب)')+notifyMsg(await notify(sid,title,text.slice(0,200)));
}
function requests(){
  track('req',requests);
  const done=async(r,ok)=>{
    let reason='';
    const s=S.find(x=>x.id===r.sid);
    if(ok){if(!s)return alert('الطبيب غير موجود.');Object.assign(s,await one('students',s.id));const n=r.n||1,ms=Array.from({length:n},(_,i)=>addMonth(r.month,i)),busy=ms.find(x=>s.pays?.[x]);if(busy)return alert('الشهر '+busy+' متسجل له إيصال بالفعل. ارفض الطلب.');
      {const d=dupReceipt(r.receipt,{reqId:r.id,noPending:true});if(d)return alert('رقم الوصل '+r.receipt+' متسجل قبل كده عند '+d+'. مينفعش يتأكد، ارفضي الطلب.')}
      s.pays=s.pays||{};ms.forEach(x=>{s.pays[x]=n>1?{receipt:r.receipt,date:r.date,amount:r.amount/n,part:n}:{receipt:r.receipt,date:r.date,amount:r.amount}});s.fee=s.fee||r.amount/n;await saveStudent(s);await db.collection('requests').doc(r.id).delete()}
    else{reason=prompt('سبب الرفض:');if(!reason)return;await db.collection('requests').doc(r.id).update({status:'no',reason});audit('رفض إيصال',s||{id:r.sid,name:r.name},'وصل '+r.receipt+' - '+reason)}
    R=R.filter(x=>x.id!==r.id);requests();
    const what='إيصالك رقم '+r.receipt+' عن '+monthLabel(r);
    alert((ok?'تم التأكيد ✓':'تم الرفض ✓')+await tellStudent(r.sid,'رد على الإيصال',ok?'تمت الموافقة على '+what+'.':'تم رفض '+what+'. السبب: '+reason))};
  const editReq=async r=>{const st0=prompt('الوصل يبدأ من شهر (مثال 2026-12):',r.month);if(st0===null)return;const st=digits(st0);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(st))return alert('اكتب الشهر بالشكل 2026-12.');
    const v=prompt('عدد الشهور (1 إلى 12):',r.n||1);if(v===null)return;const n=Math.floor(+digits(v));if(!(n>=1&&n<=12))return alert('اكتب رقم من 1 لـ12.');
    const f=+S.find(x=>x.id===r.sid)?.fee||0,d={month:st,n};if(f)d.amount=f*n;await db.collection('requests').doc(r.id).update(d);Object.assign(r,d);requests()};
  page('req',()=>card('إيصالات محتاجة تأكيد',table(['الطبيب','الشهر','الوصل','التاريخ','المبلغ','القرار'],R.map(r=>{const s=S.find(x=>x.id===r.sid);return[esc(s?.name||r.name),esc(monthLabel(r)),esc(r.receipt)+(dupReceipt(r.receipt,{reqId:r.id})?' <span class="warn">(رقم مكرر: '+esc(dupReceipt(r.receipt,{reqId:r.id}))+')</span>':''),dmy(r.date),money(r.amount)+(s?.fee&&s.fee*(r.n||1)!==r.amount?' <span class="warn">(المطلوب '+money(s.fee*(r.n||1))+')</span>':''),btn('تعديل المدة',()=>editReq(r))+' '+btn('تأكيد',()=>done(r,true),'p')+' '+btn('رفض',()=>done(r,false),'d')]}))));
}
// a saved monthly total replaces the dated days in letters and reports, so a manual add or cancel has to move it too
async function bumpMonth(sid,date,kind,d,coll='absences'){
  const month=date.slice(0,7),ref=db.collection(coll).doc(sid+'_m_'+month),g=await ref.get();if(!g.exists)return;
  const x=g.data(),k=kind==='duty'?'duty':'am';
  await ref.set({sid,month,monthly:true,am:+x.am||0,duty:+x.duty||0,[k]:Math.max(0,(+x[k]||0)+d)});
}
async function absEditsView(){
  track('absedits',absEditsView);
  const l=(await db.collection('absEdits').orderBy('at','desc').limit(200).get()).docs.map(d=>({id:d.id,...d.data()})),fresh=l.filter(x=>!x.seen);
  page('home',()=>card('تعديلات مسئول البصمة على الغياب',(fresh.length?btn('✓ تمت المشاهدة',async()=>{for(const x of fresh)await db.collection('absEdits').doc(x.id).update({seen:true});ABSN=0;await absEditsView()},'p'):'')
    +table(['','الوقت','مين عدّل','الطبيب','النوع','الشهر','التعديل'],l.map(x=>[x.seen?'':'<b class="warn">جديد</b>',x.at?.toDate?x.at.toDate().toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):'',esc(x.who),esc(x.name),x.group==='fellow'?'زمالة':'امتياز',esc(x.month),esc(x.detail)]))));
}
async function absences(month=thisMonth()){
  track('abs',()=>absences(month));
  const a=await all(db.collection('absences').where('date','>=',month+'-01').where('date','<=',month+'-31'));
  page('abs',()=>card('تسجيل غياب',`<div class="row"><label>بحث بالاسم أو البصمة<input id="asq" placeholder="اسم أو بصمة"></label><label>الطبيب<select id="as">${opts(active().map(s=>[s.id,s.name+' - '+s.fp]),'')}</select></label><label>التاريخ<input type="date" id="ad" value="${today()}"></label><label><select id="ak"><option value="am">صباحي</option><option value="duty">نبطشية</option></select></label>${btn('تسجيل',async()=>{const s=S.find(x=>x.id===$('as').value),date=$('ad').value,kind=$('ak').value;if(!s||!date)return;const ref=db.collection('absences').doc(s.id+'_'+date+'_'+kind),had=(await ref.get()).exists;await ref.set({sid:s.id,date,kind});if(!had)await bumpMonth(s.id,date,kind,1);absNow();await absences(date.slice(0,7))},'p')}</div>`)
  +card('حساب الغياب من تقرير البصمة (Excel)','<p>ارفعي تقرير البصمة (xlsx أو xls أو csv) والبرنامج يحسب الغياب الصباحي والنبطشيات من جدول كل طبيب. هتشوفي النتيجة وتراجعيها قبل الحفظ.</p><input type="file" id="fpf" multiple accept=".xlsx,.xls,.csv"><p>تقدر تختار ملف الصباحي وملف النبطشيات مع بعض.</p><div id="fpbox"></div>')
  +card('تقرير الغياب',`<label class="noprint">الشهر<input type="month" id="mo" value="${month}"></label><label class="noprint">بحث بالاسم أو رقم البصمة<input id="aq" placeholder="اسم أو بصمة"></label><div id="abtbl">`+table(['الطبيب','التاريخ','النوع','ملاحظة',''],a.sort((x,y)=>x.date.localeCompare(y.date)).map(x=>[esc(S.find(s=>s.id===x.sid)?.name),dmy(x.date),x.kind==='duty'?'نبطشية':'صباحي',esc(x.note||''),btn('إلغاء',async()=>{await db.collection('absences').doc(x.id).delete();await bumpMonth(x.sid,x.date,x.kind,-1);await absences(month)},'d')]))+'</div>'+exportBar()));
  $('mo').onchange=e=>absences(e.target.value);
  // search by name or fingerprint: filters the absence report rows, and the student list in the register form
  const keys=a.map(x=>{const s=S.find(s=>s.id===x.sid);return((s?.name||'')+' '+(s?.fp||'')).toLowerCase()});
  $('aq').oninput=()=>{const q=digits($('aq').value).toLowerCase();let n=0;document.querySelectorAll('#abtbl tbody tr').forEach((tr,i)=>{const show=!q||(keys[i]||'').includes(q);tr.style.display=show?'':'none';const c=tr.querySelector('td.sn');if(c&&show)c.textContent=++n})};
  $('asq').oninput=()=>{const q=digits($('asq').value).toLowerCase();$('as').innerHTML=opts(active().filter(s=>!q||(s.name+' '+s.fp).toLowerCase().includes(q)).map(s=>[s.id,s.name+' - '+s.fp]),'')};
  $('fpf').onchange=e=>{const f=[...e.target.files];if(f.length)fpStart(f)};
}
/* ---------- fingerprint report -> absences ---------- */
// rules that turn punches into absences (minutes from midnight); change here if the timings change
const FP={amLatest:14*60,midFrom:10*60,midTo:19*60,nightFrom:16*60,nightNextTo:10*60};
const AM_DAYS={sat:[6,0,1],tue:[2,3,4]};
const addDay=(s,k)=>{const d=new Date(s+'T12:00:00');d.setDate(d.getDate()+k);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const fpKey=v=>digits(v).replace(/\D/g,'').replace(/^0+/,'');
let xlsxP=null;
const loadXLSX=()=>window.XLSX?Promise.resolve(window.XLSX):(xlsxP=xlsxP||new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';s.onload=()=>res(window.XLSX);s.onerror=()=>{xlsxP=null;rej(new Error('تعذر تحميل مكتبة الإكسيل، اتأكدي من الإنترنت.'))};document.head.appendChild(s)}));
// reads dates like 2026-12-01 or 01/12/2026 (day first), times like 08:03 / 8:03 PM / 8:03 م, and excel serial numbers
const parseDT=v=>{
  const t=digits(v);if(!t)return null;let date=null,mins=null,m;
  if(/^0?\.\d+$/.test(t))return{date:null,mins:Math.round(+t*1440)%1440};
  if(/^\d{5}(\.\d+)?$/.test(t)){const n=+t,d=new Date(Math.round((n-25569)*86400000));return{date:d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate()),mins:n%1?Math.round((n%1)*1440)%1440:null}}
  if(m=t.match(/(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))date=m[1]+'-'+pad(+m[2])+'-'+pad(+m[3]);
  else if(m=t.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/))date=m[3]+'-'+pad(+m[2])+'-'+pad(+m[1]);
  else if(m=t.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2})(?!\d)/)){const[d,mo]=+m[2]>12?[m[2],m[1]]:[m[1],m[2]];date='20'+m[3]+'-'+pad(+mo)+'-'+pad(+d)}
  if(date&&+date.slice(0,4)<1950)date=null; // time-only cells come out as 1899-12-30
  if(m=t.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm|ص|م)?/i)){let h=+m[1];const ap=(m[3]||'').toLowerCase();if((ap==='pm'||ap==='م')&&h<12)h+=12;if((ap==='am'||ap==='ص')&&h===12)h=0;mins=h*60+ +m[2]}
  return date||mins!=null?{date,mins}:null};
// intern shift windows (minutes from midnight): [check-in], [check-out]; the night check-out is on the next day
const SHIFT={am:{in:[450,600],out:[840,990]},mid:{in:[750,855],out:[1080,1170]},night:{in:[1080,1170],out:[450,540]}};
const SAME_PUNCH=15;   // punches this close together (minutes) count as one punch
const hm=x=>pad(Math.floor(x/60))+':'+pad(x%60);
// null = present. A single punch is an absence (single=true). review=true: two or more punches but out of time.
// o.from / o.until keep the morning and night shifts of the same day apart; o.last = last date found in the file
function shiftCheck(kind,d,pun,o={}){
  const t=pun[d]||[],nx=pun[addDay(d,1)]||[],night=kind==='night';
  if(t.includes(null))return null;
  const has=(a,[lo,hi])=>a.some(x=>x!=null&&x>=lo&&x<=hi);
  if(has(t,SHIFT[kind].in)&&has(night?nx:t,SHIFT[kind].out))return null;
  const day=t.filter(x=>night?x>=(o.from||960):kind==='mid'?x>=600&&x<=1260:x<(o.until||1440)),next=night?nx.filter(x=>x!=null&&x<=600):[];
  const all_=[...day,...next.map(x=>x+1440)].sort((x,y)=>x-y),count=all_.filter((x,i)=>!i||x-all_[i-1]>SAME_PUNCH).length;
  // the file stops before the morning the night shift ends: the check-out cannot be judged
  const cut=night&&!!o.last&&addDay(d,1)>o.last,single=count===1&&!cut;
  const list=a=>[...new Set(a)].sort((x,y)=>x-y).map(hm).join(' ، ');
  return{review:cut&&count>0,single,note:[single?'بصمة واحدة':'',list(day),next.length?'تاني يوم: '+list(next):'',cut&&count?'الملف مفيهوش تاني يوم':''].filter(Boolean).join(' | ')};
}
// several reports (morning + duties) become one list of rows; later files are re-ordered by their column titles
async function fpRows(files){
  const X=await loadXLSX(),head=r=>r.findIndex(x=>x.filter(c=>String(c).trim()).length>=2),clean=c=>String(c).trim();
  let all_=[],first=null;
  for(const file of files){
    const wb=X.read(await file.arrayBuffer(),{type:'array',cellNF:true,raw:true});let rows=[];
    wb.SheetNames.forEach(n=>Object.values(wb.Sheets[n]).forEach(c=>{if(c&&c.t==='n'&&c.z&&X.SSF.is_date(c.z))c.w=X.SSF.format(c.v<1?'hh:mm:ss':c.v%1?'yyyy-mm-dd hh:mm:ss':'yyyy-mm-dd',c.v)}));
    wb.SheetNames.forEach(n=>{rows=rows.concat(X.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:false,defval:'',dateNF:'yyyy-mm-dd hh:mm:ss'}))});
    const h=head(rows);if(h<0)continue;
    const names=rows[h].map(clean);
    if(!first){first=names;all_=rows;continue}
    const map=first.map(n=>n?names.indexOf(n):-1);
    if(first.some((n,i)=>n&&map[i]<0))throw new Error('عناوين الأعمدة في «'+file.name+'» مختلفة عن الملف الأول. خلي العناوين متطابقة في الملفين.');
    all_=all_.concat(rows.slice(h+1).filter(r=>r.map(clean).join()!==names.join()).map(r=>map.map(i=>i<0?'':r[i])));
  }
  return all_;
}
// same person? compares the program name with the (often shortened) name stored on the fingerprint machine
const nameWords=n=>String(n||'').replace(/[\u064B-\u0652\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/^\s*(د|دكتور|دكتوره)\s*[\/.]\s*/,'').replace(/(^|\s)(عبد|ابو)\s+/g,'$1$2').toLowerCase().split(/\s+/).filter(Boolean);
function sameName(a,b){
  // the machine often drops a middle (or first) name: enough if its words appear, in order, in the program name
  const p=nameWords(a),q=nameWords(b),[u,v]=p.length<=q.length?[p,q]:[q,p];
  let at=0,hit=0;for(const w of u){const k=v.findIndex((z,i)=>i>=at&&(z.startsWith(w)||w.startsWith(z))&&Math.min(w.length,z.length)>1);if(k>=0){hit++;at=k+1}}
  if(hit>=2&&hit>=u.length-1)return true;

  const x=nameWords(a).join(''),y=nameWords(b).join('');if(!x||!y)return true;
  const[s,l]=x.length<=y.length?[x,y]:[y,x];
  // smallest edit distance between the short name and any beginning of the long one
  let row=Array.from({length:l.length+1},(_,i)=>i);
  for(let i=1;i<=s.length;i++){const next=[i];for(let k=1;k<=l.length;k++)next[k]=Math.min(row[k]+1,next[k-1]+1,row[k-1]+(s[i-1]===l[k-1]?0:1));row=next}
  return Math.min(...row)<=(s.length<4?0:s.length<10?1:2);
}
async function fpStart(files){
  const box=$('fpbox');box.innerHTML='<p>جاري قراءة الملف…</p>';
  let rows=[];
  try{rows=await fpRows(files);
  }catch(x){console.error(x);box.innerHTML='<p class="warn">تعذر قراءة الملف: '+esc(x.message||x)+'</p>';return}
  rows=rows.filter(r=>r.some(c=>String(c).trim()));
  const ncol=rows.reduce((a,r)=>Math.max(a,r.length),0);
  if(!rows.length||!ncol){box.innerHTML='<p class="warn">الملف فاضي.</p>';return}
  const cols=Array.from({length:ncol},(_,i)=>i),gs=v=>v===undefined?'':String(v);
  const head=rows.find(r=>r.filter(c=>String(c).trim()).length>=2)||[];
  const sample=i=>{const r=rows.find(r=>r!==head&&String(r[i]??'').trim());return r?String(r[i]).trim().slice(0,24):''};
  const label=i=>'عمود '+(i+1)+(String(head[i]??'').trim()?' — '+String(head[i]).trim().slice(0,24):'')+(sample(i)?' (مثال: '+sample(i)+')':'');
  const o=[['','—'],...cols.map(i=>[String(i),label(i)])];
  const dtGuess=cols.find(i=>parseDT(sample(i))?.date);
  const idGuess=cols.find(i=>i!==dtGuess&&/بصم|رقم|\bid\b|كود|code/i.test(String(head[i]??'')))??cols.find(i=>i!==dtGuess&&/^\d{1,8}$/.test(digits(sample(i))));
  const ex=[];
  const exBox=()=>{$('fpex').innerHTML=ex.length?'<p>أيام مستبعدة: '+ex.map(d=>dmy(d)+' '+btn('✕',()=>{ex.splice(ex.indexOf(d),1);exBox()},'d')).join(' ')+'</p>':''};
  const nmGuess=cols.find(i=>i!==dtGuess&&i!==idGuess&&/اسم|name/i.test(String(head[i]??'')));
  // compare the file with the program: who is in the program but missing from the file, and who is in the file but unknown to the program
  const inGrp=s=>{const g=$('fc_grp').value;return g==='men'?catKey(s)==='menoufia':g==='others'?catKey(s)!=='menoufia':false};
  const match=()=>{
    if(!$('fc_grp').value)return alert('اختار المجموعة الأول.');
    if($('fc_grp').value==='fel')return alert('المطابقة دي لأطباء الامتياز بس. في الزمالة دوس حساب الغياب على طول.');
    const idc=$('fc_id').value,nmc=$('fc_nm').value;
    if(idc==='')return alert('اختاري عمود رقم البصمة.');
    const inFile=new Map();
    for(const r of rows){const id=fpKey(r[idc]);if(!id)continue;const nm=nmc===''?'':String(r[nmc]??'').trim();if(!inFile.has(id)||(nm&&!inFile.get(id)))inFile.set(id,nm)}
    if(!inFile.size)return alert('مفيش أرقام بصمة في العمود ده. راجعي العمود.');
    const byFp=new Map();S.forEach(s=>{const k=fpKey(s.fp);if(k)byFp.set(k,s)});
    const act=S.filter(s=>stOf(s)==='active'&&inGrp(s)),noFp=act.filter(s=>!fpKey(s.fp)),missing=act.filter(s=>fpKey(s.fp)&&!inFile.has(fpKey(s.fp)));
    const unknown=[...inFile].filter(([k])=>!byFp.has(k)),other=[...inFile].filter(([k])=>byFp.has(k)&&stOf(byFp.get(k))!=='active');
    const by=(a,b)=>a.name.localeCompare(b.name,'ar');
    $('fpmatch').innerHTML=`<p>أرقام بصمة في الملف: ${inFile.size} · أطباء نشطين في البرنامج: ${act.length}</p>`
      +`<h3>في البرنامج وغير موجودين في الملف (${missing.length})</h3>`+(missing.length?table(['الاسم','البصمة','الجامعة','الموبايل'],missing.sort(by).map(s=>[esc(s.name),esc(s.fp),esc(s.uni),esc(s.phone)])):'<p>كل أطباء الامتياز النشطين موجودين في الملف ✓</p>')
      +`<h3>في الملف وغير موجودين في البرنامج (${unknown.length})</h3>`+(unknown.length?table(['رقم البصمة','الاسم في الملف'],unknown.map(([k,n])=>[esc(k),esc(n||'—')])):'<p>كل الأرقام في الملف ليها طبيب في البرنامج ✓</p>')
      +(other.length?`<h3>في الملف وفي البرنامج لكن حالتهم مش نشط (${other.length})</h3>`+table(['الاسم','البصمة','الحالة'],other.map(([k])=>byFp.get(k)).sort(by).map(s=>[esc(s.name),esc(s.fp),stName(s)])):'')
      +(noFp.length?`<h3>أطباء نشطين من غير رقم بصمة (${noFp.length})</h3>`+table(['الاسم','الجامعة'],noFp.sort(by).map(s=>[esc(s.name),esc(s.uni)])):'')};
  const compute=async()=>{
    const grp=$('fc_grp').value;if(!grp)return alert('اختار المجموعة الأول.');
    const idc=$('fc_id').value,dtc=$('fc_dt').value;
    if(idc===''||dtc==='')return alert('اختاري عمود رقم البصمة وعمود التاريخ.');
    const tc=[$('fc_t1').value,$('fc_t2').value].filter(x=>x!=='');
    if(!tc.length&&!rows.some(r=>parseDT(r[dtc])?.mins!=null))return alert('اختار عمود وقت الحضور وعمود وقت الانصراف الأول.');
    const outs={}; // morning check-outs (Clock Out column), the only proof that a night shift was finished
    const punches={},names={},nmc=$('fc_nm').value;let dmin='',dmax='',bad=0,n=0;
    for(const r of rows){const id=fpKey(r[idc]),v=nmc===''?'':String(r[nmc]??'').trim();if(id&&v)(names[id]=names[id]||new Set()).add(v)}
    for(const r of rows){const id=fpKey(r[idc]);if(!id)continue;const a=parseDT(r[dtc]);if(!a||!a.date){bad++;continue}
      if(!dmin||a.date<dmin)dmin=a.date;if(!dmax||a.date>dmax)dmax=a.date;
      let times=tc.map(i=>parseDT(r[i])?.mins).filter(x=>x!=null);
      const out=tc.length===2?parseDT(r[tc[1]])?.mins:null;
      if(out!=null&&out<=600){const day=times.length===2&&times[0]>=16*60&&out<times[0]?addDay(a.date,1):a.date,q=(outs[id]=outs[id]||{});(q[day]=q[day]||[]).push(out)}
      // a night shift is written on one row (in 18:29, out 08:28): the check-out belongs to the next day
      if(tc.length===2&&times.length===2&&times[0]>=16*60&&times[1]<times[0]){const nd=addDay(a.date,1),q=(punches[id]=punches[id]||{});(q[nd]=q[nd]||[]).push(times[1]);times=[times[0]];n++}
      if(!tc.length&&a.mins!=null)times.push(a.mins);
      if(!tc.length&&a.mins==null)times.push(null); // date-only report: any row on the day counts as present
      if(!times.length)continue;
      const pp=(punches[id]=punches[id]||{});(pp[a.date]=pp[a.date]||[]).push(...times);n+=times.length}
    let from=$('fc_from').value||dmin,to=$('fc_to').value||dmax;const yest=addDay(today(),-1);if(to>yest)to=yest;
    if(!from||!to||from>to){$('fpout').innerHTML='<p class="warn">مفيش فترة صالحة للحساب. راجعي أعمدة التاريخ.</p>';return}
    const months=[];for(let m=from.slice(0,7);m<=to.slice(0,7);m=addMonth(m,1))months.push(m);
    const dd={};for(const m of months)(await all(db.collection('duties').where('month','==',m))).forEach(d=>dd[d.sid+'_'+m]=d);
    const mine=active().filter(inGrp),base=mine.filter(s=>stOf(s)==='active'),skipped=mine.length-base.length;
    const result=[],sids=new Set(),computed=new Set(),noFp=[],noPunch=[],noDuty=new Set();
    const doFel=grp==='fel'&&(canEdit('fel')||!!PERMS.fp),fel=doFel?await all(db.collection('fellows')):[];
    const felRes=[],felIds=new Set(),felNone=[],felNoDuty=new Set(),fdd={};
    if(doFel)for(const m of months)(await all(db.collection('fellowDuties').where('month','==',m))).forEach(d=>fdd[d.sid+'_'+m]=d);
    for(const f of fel){const key=fpKey(f.fp),lo=f.start&&f.start>from?f.start:from,hi=f.end&&f.end<to?f.end:to;if(lo>hi)continue;
      const pun=punches[key];
      // a trainee with no punch at all is only listed: the file may simply not include the fellowship
      if(!key||!pun){felNone.push(f.name);continue}
      felIds.add(f.id);
      for(const mo of months){const du=fdd[f.id+'_'+mo];if(!du){felNoDuty.add(f.name+' ('+mo+')');continue}
        for(const x of du.duties||[]){if(x.date<lo||x.date>hi||ex.includes(x.date))continue;
          const ts=pun[x.date]||[],nx=pun[addDay(x.date,1)]||[];
          const ok=x.type==='day'?ts.some(t=>t==null||t<FP.amLatest):x.type==='mid'?ts.some(t=>t==null||(t>=FP.midFrom&&t<=FP.midTo)):ts.some(t=>t==null||t>=FP.nightFrom)||nx.some(t=>t!=null&&t<=FP.nightNextTo);
          if(!ok)felRes.push({sid:f.id,name:f.name,date:x.date,kind:x.type==='day'?'am':'duty'})}}}
    felRes.sort((a,b)=>a.name.localeCompare(b.name,'ar')||a.date.localeCompare(b.date));
    for(const s of base){const key=fpKey(s.fp);if(!key){noFp.push(s.name);continue}
      const pun=punches[key]||{};if(!punches[key])noPunch.push(s.name);
      const lo=s.start&&s.start>from?s.start:from,hi=s.end&&s.end<to?s.end:to;if(lo>hi)continue;
      sids.add(s.id);
      for(let d=lo;d<=hi;d=addDay(d,1)){const m=d.slice(0,7),du=dd[s.id+'_'+m];
        if(!inPeriod(s,d))continue;
        if(!du){noDuty.add(s.name+' ('+m+')');continue}
        computed.add(s.id+'|'+m);
        if(ex.includes(d))continue;
        const w=new Date(d+'T12:00:00').getDay();
        const nightToday=(du.duties||[]).some(x=>x.date===d&&x.type!=='mid');
        const c=(AM_DAYS[du.group]||[]).includes(w)&&shiftCheck('am',d,pun,{until:nightToday?18*60:0});if(c)result.push({sid:s.id,name:s.name,date:d,kind:'am',...c})}
      for(const mo of months){const du=dd[s.id+'_'+mo];if(!du)continue;
        for(const x of du.duties||[]){if(x.date<lo||x.date>hi||ex.includes(x.date)||!inPeriod(s,x.date))continue;
          const amToday=(AM_DAYS[du.group]||[]).includes(new Date(x.date+'T12:00:00').getDay());
          const c=shiftCheck(x.type==='mid'?'mid':'night',x.date,pun,{from:amToday?17*60:0,last:dmax,outs:tc.length===2?outs[key]||{}:null});if(c)result.push({sid:s.id,name:s.name,date:x.date,kind:'duty',...c})}}}
    result.sort((a,b)=>a.name.localeCompare(b.name,'ar')||a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind));
    const diff=new Map();
    for(const s of [...base.filter(x=>sids.has(x.id)),...fel.filter(x=>felIds.has(x.id))]){const key=fpKey(s.fp),other=[...(names[key]||[])].find(v=>!sameName(s.name,v));if(other)diff.set(s.id,[key,s.name,other])}
    const fileName=sid=>{const s=base.find(x=>x.id===sid);return[...(names[fpKey(s?.fp)]||[])].join(' ، ')||'—'};
    result.forEach(r=>{const s=base.find(x=>x.id===r.sid);if(diff.has(r.sid)||!punches[fpKey(s?.fp)])r.review=true});felRes.forEach(r=>{if(diff.has(r.sid))r.review=true});
    const known=new Set([...S,...fel].map(s=>fpKey(s.fp)).filter(Boolean)),unk=Object.keys(punches).filter(k=>!known.has(k));
    const short=a=>esc(a.slice(0,12).join('، '))+(a.length>12?' …':'');
    const warns=(nmc===''?'<p class="warn">مفيش عمود اسم مختار، فمقارنة الأسماء ماتعملتش.</p>':'')
      +(diff.size?`<h3>رقم البصمة واحد والاسم مختلف (${diff.size})</h3><p class="warn">راجع الأرقام دي. غيابهم مش متعلم عليه.</p>`+table(['البصمة','الاسم في البرنامج','الاسم في الملف'],[...diff.values()].map(x=>x.map(esc))):'')
      +(()=>{const late=base.filter(s=>sids.has(s.id)&&s.start>from),no=base.filter(s=>sids.has(s.id)&&!s.start);
        return(late.length?'<p>استلموا خلال الفترة، وغيابهم محسوب من تاريخ استلامهم: '+late.map(s=>esc(s.name)+' ('+dmy(s.start)+')').join('، ')+'</p>':'')
          +(no.length?'<p class="warn">مالهمش تاريخ استلام، فاتحسبوا من أول الفترة: '+no.map(s=>esc(s.name)).join('، ')+'</p>':'')})()
      +(bad?`<p class="warn">${bad} صف تاريخه مش مفهوم وتم تجاهله.</p>`:'')
      +(unk.length?`<p class="warn">${unk.length} رقم بصمة في الملف مش مربوط بأي طبيب: ${short(unk)}</p>`:'')
      +(noFp.length?`<p class="warn">أطباء من غير رقم بصمة (متحسبوش): ${short(noFp)}</p>`:'')
      +(noPunch.length?`<p class="warn">أطباء مفيش لهم أي بصمة في الملف (غيابهم في "للمراجعة" ومش متعلم عليه): ${short(noPunch)}</p>`:'')
      +(noDuty.size?`<p class="warn">مفيش نبطشيات مسجلة فمتحسبوش: ${short([...noDuty])}</p>`:'')
      +(skipped?`<p>${skipped} طبيب حالتهم مش "نشط" (منتدب/منقطع) فمتحسبوش.</p>`:'');
    const save=async()=>{
      const picked=[...document.querySelectorAll('.fck')].filter(c=>c.checked).map(c=>result[+c.dataset.i]);
      const fpicked=[...document.querySelectorAll('.ffk')].filter(c=>c.checked).map(c=>felRes[+c.dataset.i]);
      if(!confirm((bad?'⚠️ فيه '+bad+' صف ماتقراش من الملف، والغياب ممكن يكون غلط.\n':'')+'حفظ '+picked.length+' يوم غياب امتياز و'+fpicked.length+' يوم غياب زمالة؟'))return;
      if(felIds.size){
        const old=await all(db.collection('fellowAbsences').where('date','>=',from).where('date','<=',to)),ids=new Set(fpicked.map(p=>p.sid+'_'+p.date+'_'+p.kind)),fops=[];
        const manual=new Set(old.filter(x=>x.src!=='fp').map(x=>x.id));
        for(const p of fpicked){const id=p.sid+'_'+p.date+'_'+p.kind;if(!manual.has(id))fops.push({ref:db.collection('fellowAbsences').doc(id),data:{sid:p.sid,date:p.date,kind:p.kind,src:'fp'}})}
        old.forEach(x=>{if(x.src==='fp'&&felIds.has(x.sid)&&!ids.has(x.id))fops.push({ref:db.collection('fellowAbsences').doc(x.id),del:true})});
        if($('fc_sync').checked)for(const m of months)(await all(db.collection('fellowAbsences').where('month','==',m))).forEach(t=>{if(felIds.has(t.sid))fops.push({ref:db.collection('fellowAbsences').doc(t.id),del:true})});
        for(let i=0;i<fops.length;i+=400){const b=db.batch();fops.slice(i,i+400).forEach(o=>o.del?b.delete(o.ref):b.set(o.ref,o.data));await b.commit()}
      }
      const ex0=await all(db.collection('absences').where('date','>=',months[0]+'-01').where('date','<=',months[months.length-1]+'-31'));
      const keep=new Map(ex0.map(x=>[x.id,x])),ops=[],newIds=new Set();
      picked.forEach(p=>{const id=p.sid+'_'+p.date+'_'+p.kind;newIds.add(id);keep.set(id,{id,sid:p.sid,date:p.date,kind:p.kind});ops.push({ref:db.collection('absences').doc(id),data:{sid:p.sid,date:p.date,kind:p.kind,src:'fp',...(p.single?{note:'بصمة واحدة'}:{})}})});
      // records written by an earlier fingerprint import that no longer apply are removed; manual ones stay
      ex0.forEach(x=>{if(x.src==='fp'&&sids.has(x.sid)&&x.date>=from&&x.date<=to&&!newIds.has(x.id)){keep.delete(x.id);ops.push({ref:db.collection('absences').doc(x.id),del:true})}});
      if($('fc_sync').checked){const cnt={};[...keep.values()].forEach(x=>{const k=x.sid+'|'+x.date.slice(0,7);(cnt[k]=cnt[k]||{am:0,duty:0})[x.kind==='duty'?'duty':'am']++});
        computed.forEach(k=>{const[sid,m]=k.split('|'),c=cnt[k]||{am:0,duty:0};ops.push({ref:db.collection('absences').doc(sid+'_m_'+m),data:{sid,month:m,monthly:true,am:c.am,duty:c.duty}})})}
      for(let i=0;i<ops.length;i+=400){const b=db.batch();ops.slice(i,i+400).forEach(o=>o.del?b.delete(o.ref):b.set(o.ref,o.data));await b.commit()}
      absNow();
      alert('تم الحفظ ✓');await(PERMS.fp?fpPage():absences(months[months.length-1]))};
    const sum={};const sure=result.filter(r=>!r.review),doubt=result.filter(r=>r.review);
    sure.forEach(r=>{(sum[r.sid]=sum[r.sid]||{name:r.name,am:0,duty:0})[r.kind==='duty'?'duty':'am']++});
    $('fpout').innerHTML=`<p>الفترة: ${dmy(from)} ← ${dmy(to)} · بصمات مقروءة: ${n} · محسوبين: ${sids.size+felIds.size}</p>`+warns
      +(grp==='fel'?'':(sure.length?'<h3>ملخص</h3>'+table(['الطبيب','غياب صباحي','غياب نبطشيات'],Object.values(sum).sort((a,b)=>a.name.localeCompare(b.name,'ar')).map(x=>[esc(x.name),x.am,x.duty])):'<p>مفيش غياب مؤكد في الفترة دي ✓</p>')
      +[[sure.filter(r=>!r.single),'الغياب: مفيش بصمة (شيل العلامة من أي يوم مش غياب)'],[sure.filter(r=>r.single),'بصمة واحدة: محسوبة غياب (شيل العلامة لو مش غياب)'],[doubt,'للمراجعة: بصمة برة الميعاد أو محتاجة مراجعة (علّم على اللي تعتبره غياب)']].map(([l,h])=>l.length?'<h3>'+h+' ('+l.length+')</h3>'+table(['✓','البصمة','الاسم في البرنامج','الاسم في الملف','التاريخ','النوع','البصمات'],l.map(r=>[`<input type="checkbox" class="fck" data-i="${result.indexOf(r)}" ${r.review?'':'checked'}>`,esc(base.find(x=>x.id===r.sid)?.fp||'—'),esc(r.name),esc(fileName(r.sid)),dmy(r.date),r.kind==='duty'?'نبطشية':'صباحي',esc(r.note||'—')])):'').join(''))
      +(doFel&&fel.length?`<h3>الزمالة (${felIds.size} متدرب محسوب)</h3>`
        +(felNone.length?`<p class="warn">مفيش لهم أي بصمة في الملف فمتحسبوش، راجعهم: ${short(felNone)}</p>`:'')
        +(felNoDuty.size?`<p class="warn">مفيش جدول مسجل فمتحسبوش: ${short([...felNoDuty])}</p>`:'')
        +(felRes.length?table(['✓','المتدرب','التاريخ','النوع'],felRes.map((r,i)=>[`<input type="checkbox" class="ffk" data-i="${i}" ${r.review?'':'checked'}>`,esc(r.name),dmy(r.date),r.kind==='duty'?'نبطشية':'صباحي'])):'<p>مفيش غياب زمالة في الفترة دي ✓</p>'):'')
      +(sids.size||felIds.size?`<label><input type="checkbox" id="fc_sync" checked> حدّثي جدول الغياب الشهري بالنتيجة (بيستبدل أرقام الشهور دي للأطباء المحسوبين)</label>`+btn('حفظ الغياب',save,'p'):'')};
  const inGuess=cols.find(i=>/^\s*(clock[ _-]?in|check[ _-]?in|وقت الحضور|الحضور|حضور)\s*$/i.test(String(head[i]??''))),
    outGuess=cols.find(i=>/^\s*(clock[ _-]?out|check[ _-]?out|وقت الانصراف|الانصراف|انصراف)\s*$/i.test(String(head[i]??'')));
  box.innerHTML=`<label><b>غياب مين؟</b><select id="fc_grp"><option value="">اختار المجموعة</option><option value="men">جامعة المنوفية</option><option value="others">الحكومية والخاصة وخارج الجمهورية</option>${canEdit('fel')||PERMS.fp?'<option value="fel">الزمالة</option>':''}</select></label><p>الملف فيه ${rows.length} صف. اختاري الأعمدة (اخترتها تلقائي لو قدرت):</p>
    <div class="row"><label>رقم البصمة<select id="fc_id">${opts(o,gs(idGuess))}</select></label><label>الاسم (لو موجود في الملف)<select id="fc_nm">${opts(o,gs(nmGuess))}</select></label><label>التاريخ (أو التاريخ والوقت)<select id="fc_dt">${opts(o,gs(dtGuess))}</select></label><label>وقت (لو منفصل)<select id="fc_t1">${opts(o,gs(inGuess))}</select></label><label>وقت تاني (مثلًا الانصراف)<select id="fc_t2">${opts(o,gs(outGuess))}</select></label></div>
    <div class="row"><label>من تاريخ (اختياري)<input type="date" id="fc_from"></label><label>إلى تاريخ (اختياري)<input type="date" id="fc_to"></label><label>استبعاد يوم (إجازة رسمية)<input type="date" id="fc_ex"></label>${btn('استبعاد',()=>{const v=$('fc_ex').value;if(v&&!ex.includes(v)){ex.push(v);exBox()}})}</div>
    <div id="fpex"></div><div class="row">${btn('مطابقة الأسماء مع البرنامج',match)}${btn('احسب الغياب',compute,'p')}</div><div id="fpmatch"></div><div id="fpout"></div>`;
}
// export every table on the page to a real .xlsx file: one sheet per table, every field in its own column
const xlNum=v=>/^(0|-?[1-9]\d{0,14})$/.test(v)||/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(v)||/^-?(0|[1-9]\d{0,14})\.\d+$/.test(v)?+v.replace(/,/g,''):v;
// every page export: a titled, coloured, fully ruled sheet that prints one page wide (ExcelJS)
async function exportXlsx(){
  try{
    const E=await loadExcelJS(),wb=new E.Workbook(),used=new Set();
    const cell=c=>{const i=c.querySelector('input,select,textarea'),extra=c.querySelector('small')?.textContent.trim();
      const v=(i?i.value+(extra?' '+extra:''):c.textContent).replace(/\s+/g,' ').trim();return xlNum(v)};
    const line={style:'thin',color:{argb:'FF555555'}},bd={top:line,left:line,bottom:line,right:line};
    const fill=argb=>({type:'pattern',pattern:'solid',fgColor:{argb}}),F=(o={})=>({name:'Arial',size:11,...o});
    [...document.querySelectorAll('#m table')].forEach(t=>{
      const trs=[...t.rows].filter(tr=>tr.style.display!=='none'),skip=new Set();
      trs.forEach(tr=>[...tr.cells].forEach((c,i)=>{if(c.querySelector('button'))skip.add(i)}));
      const rows=trs.map(tr=>[...tr.cells].filter((c,i)=>!skip.has(i)).map(cell));
      if(!rows.length||!rows[0].length)return;
      const n=rows[0].length,box=t.closest('.c'),title=box?.querySelector('h2')?.textContent.trim()||'تقرير';
      const sub=box?.querySelector('.ftitle')?.textContent.trim()||'';
      const base=title.replace(/[\[\]:*?\/\\]/g,' ').trim().slice(0,26)||'Sheet';
      let nm=base;for(let k=2;used.has(nm.toLowerCase());k++)nm=base+' '+k;used.add(nm.toLowerCase());
      const ws=wb.addWorksheet(nm,{views:[{rightToLeft:true,state:'frozen',ySplit:3}]});
      const band=(row,value,font,bg,height)=>{if(n>1)ws.mergeCells(row,1,row,n);const c=ws.getCell(row,1);c.value=value;c.font=F(font);c.fill=fill(bg);c.alignment={horizontal:'center',vertical:'middle'};c.border=bd;ws.getRow(row).height=height};
      band(1,title,{size:16,bold:true,color:{argb:'FFFFFFFF'}},'FF5B21B6',32);
      band(2,(sub?sub+'   |   ':'')+'تاريخ التصدير: '+dmy(today()),{bold:true},'FFEDE9FE',22);
      rows.forEach((r,i)=>{const row=ws.getRow(3+i);
        r.forEach((v,j)=>{const c=row.getCell(j+1),isName=rows[0][j]==='الاسم'||rows[0][j]==='الطبيب';
          c.value=v;c.border=bd;c.alignment={horizontal:i&&isName?'right':'center',vertical:'middle',wrapText:true};
          if(!i){c.font=F({bold:true,color:{argb:'FFFFFFFF'}});c.fill=fill('FF6D28D9')}
          else{c.font=F({bold:isName});if(!(i%2))c.fill=fill('FFF5F3FF')}})});
      rows[0].forEach((h,j)=>{ws.getColumn(j+1).width=h==='م'?6:Math.min(36,Math.max(12,...rows.map(r=>String(r[j]??'').length+3)))});
      ws.pageSetup={paperSize:9,orientation:n>5?'landscape':'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,horizontalCentered:true,printTitlesRow:'3:3',margins:{left:.3,right:.3,top:.5,bottom:.5,header:.2,footer:.2}};
    });
    if(!wb.worksheets.length)return alert('مفيش جدول يتصدّر في الصفحة دي.');
    const buf=await wb.xlsx.writeBuffer();
    const url=URL.createObjectURL(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a=document.createElement('a');a.href=url;a.download='export-'+today()+'.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  }catch(x){console.error(x);alert('الملف متعملش: '+(x.message||x))}
}
function exportBar(){return`<div class="row noprint">${btn('طباعة',()=>print())}${btn('تصدير Excel',exportXlsx)}</div>`}
// absence limit per rotation: 2 days a month, so a 2-month rotation allows 4 days and a 3-month rotation 6. Count = morning + duty absences.
const ABS_PER_MONTH=2;
// monthly = the monthly absence docs {sid,month,am,duty}; daily = the dated absence docs {sid,date,kind}
// the days of one month's dated absences of one kind ('am' or 'duty')
const absOf=(list,month,k)=>list.filter(x=>x.date&&x.date.startsWith(month)&&(x.kind==='duty')===(k==='duty')).map(x=>x.date.slice(8)).sort();
const parseDays=v=>[...new Set((digits(v).match(/\d+/g)||[]).map(Number))].sort((a,b)=>a-b).map(x=>String(x).padStart(2,'0'));
const daysLine=d=>d.length?'<div style="font-size:13px;margin-top:4px">أيام: '+d.join(' ، ')+'</div>':'';
function absRot(students,month,monthly,daily){
  const M={},D={},lastDay=m=>{const[y,x]=m.split('-').map(Number);return m+'-'+pad(new Date(y,x,0).getDate())};
  monthly.forEach(x=>{(M[x.sid]=M[x.sid]||{})[x.month]=x});daily.forEach(x=>{if(x.date)(D[x.sid]=D[x.sid]||[]).push(x)});
  const cnt=a=>({am:a.filter(x=>x.kind!=='duty').length,duty:a.filter(x=>x.kind==='duty').length}),num=x=>({am:+x.am||0,duty:+x.duty||0});
  const mFirst=month+'-01',mLast=lastDay(month),out=[];
  const days=(a,b)=>Math.round((new Date(b+'T12:00:00')-new Date(a+'T12:00:00'))/864e5)+1;
  for(const s of students){const dm=D[s.id]||[],mm=M[s.id]||{},rots=(s.rotations||[]).filter(r=>r.start&&r.end);
    // the rotation that holds most of a month (used when only a monthly figure exists and the month is split between two rotations)
    const dominant=m=>{let best=null,bd=0;for(const r of rots){const a=r.start>m+'-01'?r.start:m+'-01',b=r.end<lastDay(m)?r.end:lastDay(m),d=a<=b?days(a,b):0;if(d>bd){bd=d;best=r}}return best};
    // rotations that overlap the selected month, counted from their start up to the end of that month
    for(const r of rots.filter(r=>r.start<=mLast&&r.end>=mFirst)){
      const end=r.end<mLast?r.end:mLast;let am=0,duty=0;
      for(let m=r.start.slice(0,7);m<=end.slice(0,7);m=addMonth(m,1)){
        const full=m+'-01'>=r.start&&lastDay(m)<=end,anyD=dm.some(x=>x.date.slice(0,7)===m);
        const c=mm[m]&&full?num(mm[m]):mm[m]&&!anyD?(dominant(m)===r?num(mm[m]):{am:0,duty:0}):cnt(dm.filter(x=>x.date.slice(0,7)===m&&x.date>=r.start&&x.date<=end));
        am+=c.am;duty+=c.duty}
      const n=Math.max(1,Math.round(days(r.start,r.end)/30.44)),limit=ABS_PER_MONTH*n;
      out.push({s,type:'روتيشن',label:r.name+' ('+dmy(r.start)+' ← '+dmy(r.end)+')',rname:r.name,am,duty,limit,n,over:am+duty>limit,excess:Math.max(0,am+duty-limit)})}}
  return out}
const absOver=(students,month,monthly,daily)=>absRot(students,month,monthly,daily).filter(o=>o.over);
/* ---------- paid / unpaid receipts report: its own layout, print style and Excel file ---------- */
// the rotation(s) the student is in during that month
const monthRot=(s,m)=>[...new Set((s.rotations||[]).filter(r=>r.name&&r.start&&r.end&&r.start<=m+'-31'&&r.end>=m+'-01').sort((a,b)=>a.start.localeCompare(b.start)).map(r=>r.name))].join(' ← ')||'بدون روتيشن';
const monthName=m=>new Date(m+'-15T12:00:00').toLocaleDateString('ar-EG',{month:'long',year:'numeric'});
const PAY_CSS=`#payrep{--a:#0b7285}
#payrep .hd{background:linear-gradient(135deg,#0b7285,#3b9db0);color:#fff;border-radius:14px;padding:14px 16px;text-align:center}
#payrep.un .hd{background:linear-gradient(135deg,#a61e4d,#d6336c)}#payrep.un{--a:#a61e4d}
#payrep .hd h3{margin:0;font-size:20px}#payrep .hd div{font-size:13px;opacity:.92;margin-top:4px}
#payrep .kp{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin:10px 0}
#payrep .kp>div{border:1px solid #d5e0e3;border-top:4px solid var(--a);border-radius:10px;padding:8px;text-align:center;background:#fff;color:#14262b}
#payrep .kp b{display:block;font-size:22px;color:var(--a)}#payrep .kp span{font-size:12px}
#payrep .chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
#payrep .chips span{background:#e3f2f5;color:#14262b;border-radius:20px;padding:4px 12px;font-size:13px}
#payrep .tw{overflow-x:auto}#payrep table{width:100%;border-collapse:collapse;background:#fff;color:#14262b;font-size:13px}
#payrep th{background:var(--a);color:#fff;padding:8px 6px;border:1px solid var(--a);white-space:nowrap}
#payrep td{padding:6px;border:1px solid #cfdadd;text-align:center}
#payrep td:nth-child(2){text-align:right;font-weight:700}
#payrep tbody tr:nth-child(even){background:#f4f8f9}
#payrep .rt{display:inline-block;background:#e3f2f5;border-radius:8px;padding:2px 8px;font-weight:700}
#payrep .wait{display:inline-block;background:#fef3c7;color:#92400e;border-radius:8px;padding:2px 8px}
#payrep tr.tot td{font-weight:800;background:#e3f2f5}
#payrep table{border:2px solid #222!important}
#payrep th,#payrep td{border:1px solid #444!important}
#payrep tr.nu td{border-top:3px solid #222!important}
@media print{@page{size:A4 portrait;margin:8mm}
body:has(#payrep)>*:not(#app),body:has(#payrep) header,body:has(#payrep) nav,body:has(#payrep) .noprint{display:none!important}
body:has(#payrep){background:#fff!important;margin:0!important}
body:has(#payrep) .wrap,body:has(#payrep) main,body:has(#payrep) .c{display:block!important;margin:0!important;padding:0!important;border:0!important;box-shadow:none!important;max-width:none!important;width:100%!important}
body:has(#payrep) .c>h2{display:none!important}
#payrep,#payrep *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
#payrep .tw{overflow:visible!important;border:0!important}#payrep table{font-size:10.5px;border-collapse:collapse!important}#payrep th,#payrep td{padding:4px 3px!important;white-space:normal!important}#payrep .rt{background:none;padding:0}#payrep tr{break-inside:avoid}#payrep thead{display:table-header-group}}`;
function payData(kind,month,uni){
  const inUni=s=>(!uni||s.uni===uni)&&inCat(s);
  const paid=S.filter(s=>inUni(s)&&s.pays?.[month]),not=unpaid(month).filter(inUni);
  const list=(kind==='paid'?paid:not).map(s=>({s,rot:monthRot(s,month),p:s.pays?.[month],
    wait:R.some(r=>r.sid===s.id&&Array.from({length:r.n||1},(_,i)=>addMonth(r.month,i)).includes(month))}))
    .sort((a,b)=>(a.s.uni||'').localeCompare(b.s.uni||'','ar')||a.rot.localeCompare(b.rot,'ar')||(a.s.name||'').localeCompare(b.s.name||'','ar'));
  const rots={};list.forEach(x=>rots[x.rot]=(rots[x.rot]||0)+1);
  const total=paid.reduce((a,s)=>a+(+s.pays[month].amount||0),0),all_=paid.length+not.length;
  return{kind,month,uni,cat:RCAT,list,rots,total,paid:paid.length,not:not.length,pct:all_?Math.round(paid.length/all_*100):0,
    title:kind==='paid'?'تقرير المسددين':'تقرير غير المسددين',
    sub:'إيصالات شهر '+monthName(month)+' · '+(uni||catLabel(RCAT)||'كل الجامعات')+' · بتاريخ '+dmy(today())};
}
function payHtml(d){
  if(!document.getElementById('paycss')){const st=document.createElement('style');st.id='paycss';st.textContent=PAY_CSS;document.head.appendChild(st)}
  const paid=d.kind==='paid';
  const head=['م','اسم الطبيب','رقم البصمة','الجامعة','الروتيشن',...(paid?['رقم الوصل','المبلغ']:['الموبايل','ملاحظة'])];
  const rows=d.list.map(({s,rot,p,wait},i)=>{
    const c=[i+1,esc(s.name),esc(s.fp||'—'),esc(s.uni||'—'),'<span class="rt">'+esc(rot)+'</span>',
      ...(paid?[esc(p.receipt),money(p.amount)]:[esc(s.phone||'—'),wait?'<span class="wait">مستني التأكيد</span>':''])];
    const wa=paid?'':'<td class="noprint">'+btn('واتساب',()=>{let n=String(s.phone||'').replace(/\D/g,'');if(!n)return alert('لا يوجد رقم.');if(n[0]==='0')n='2'+n;window.open('https://wa.me/'+n+'?text='+encodeURIComponent('السلام عليكم د/ '+s.name+'، نرجو التكرم بسداد إيصال شهر '+d.month+'. شكرًا.'),'_blank')})+'</td>';
    return'<tr'+(i&&(d.list[i-1].s.uni||'')!==(s.uni||'')?' class="nu"':'')+'>'+c.map(x=>'<td>'+x+'</td>').join('')+wa+'</tr>'}).join('');
  const kp=(v,l)=>'<div><b>'+v+'</b><span>'+l+'</span></div>';
  return`<div id="payrep" class="${paid?'':'un'}"><div class="hd"><h3>${d.title}</h3><div>برنامج أطباء الامتياز — المستشفيات الجامعية بالمنوفية</div><div>${esc(d.sub)}</div></div>
  <div class="kp">${kp(d.paid,'المسددين')}${kp(d.not,'غير المسددين')}${kp(d.pct+'%','نسبة السداد')}${kp(money(d.total),'إجمالي المحصل')}</div>
  ${d.list.length?`<div class="chips">${Object.entries(d.rots).map(([r,n])=>'<span>'+esc(r)+': <b>'+n+'</b></span>').join('')}</div>
  <div class="tw"><table><thead><tr>${head.map(h=>'<th>'+h+'</th>').join('')}${paid?'':'<th class="noprint">تنبيه</th>'}</tr></thead><tbody>${rows}${paid?'<tr class="tot"><td colspan="6">الإجمالي</td><td>'+money(d.total)+'</td></tr>':''}</tbody></table></div>`:'<p>لا توجد بيانات.</p>'}</div>
  <div class="row noprint">${btn('طباعة',()=>print())}${btn('تصدير Excel',()=>payExcel(d))}</div>`;
}
async function buildPayBook(E,d){
  const paid=d.kind==='paid',wb=new E.Workbook(),main=paid?'FF0B7285':'FFA61E4D';
  const fill=argb=>({type:'pattern',pattern:'solid',fgColor:{argb}}),line={style:'thin',color:{argb:'FF444444'}},bd={top:line,left:line,bottom:line,right:line};
  const mid={horizontal:'center',vertical:'middle',wrapText:true};
  const sheet=(name,title,head,widths,rows,totalRow)=>{
    const ws=wb.addWorksheet(name,{views:[{rightToLeft:true,state:'frozen',ySplit:4}]}),n=head.length;
    widths.forEach((w,i)=>ws.getColumn(i+1).width=w);
    const band=(r,text,size,bg,fg,h)=>{ws.mergeCells(r,1,r,n);const c=ws.getCell(r,1);c.value=text;c.font={name:'Arial',size,bold:true,color:{argb:fg}};c.fill=fill(bg);c.alignment=mid;ws.getRow(r).height=h};
    band(1,title,18,main,'FFFFFFFF',34);band(2,d.sub,11,'FFE3F2F5','FF14262B',22);
    band(3,'المسددين: '+d.paid+'   |   غير المسددين: '+d.not+'   |   نسبة السداد: '+d.pct+'%   |   إجمالي المحصل: '+money(d.total),11,'FFF6F9FA','FF14262B',22);
    const put=(r,vals,style)=>vals.forEach((v,i)=>{const c=ws.getCell(r,i+1);c.value=v;c.border=bd;c.alignment=mid;c.font={name:'Arial',size:11};style(c,i)});
    put(4,head,c=>{c.font={name:'Arial',size:11,bold:true,color:{argb:'FFFFFFFF'}};c.fill=fill(main)});ws.getRow(4).height=24;
    rows.forEach((v,k)=>{put(5+k,v,(c,i)=>{if(k%2)c.fill=fill('FFF4F8F9');if(typeof v[i]==='number'&&head[i]==='المبلغ')c.numFmt='#,##0'});ws.getRow(5+k).height=21});
    if(totalRow)put(5+rows.length,totalRow,(c,i)=>{c.font={name:'Arial',size:12,bold:true};c.fill=fill('FFE3F2F5');if(head[i]==='المبلغ')c.numFmt='#,##0'});
    ws.autoFilter={from:{row:4,column:1},to:{row:4+rows.length,column:n}};
    ws.pageSetup={paperSize:9,orientation:'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'4:4',margins:{left:.4,right:.4,top:.5,bottom:.5,header:.3,footer:.3}};
  };
  sheet(paid?'المسددين':'غير المسددين',d.title,
    ['م','اسم الطبيب','رقم البصمة','الجامعة','الروتيشن',...(paid?['رقم الوصل','المبلغ']:['الموبايل','ملاحظة'])],
    [6,34,13,32,24,...(paid?[16,14]:[16,18])],
    d.list.map(({s,rot,p,wait},i)=>[i+1,s.name||'',String(s.fp||''),s.uni||'',rot,...(paid?[String(p.receipt||''),+p.amount||0]:[String(s.phone||''),wait?'مستني التأكيد':''])]),
    paid?['','الإجمالي','','','','',d.total]:null);
  sheet('ملخص الروتيشنات','ملخص حسب الروتيشن',['م','الروتيشن','عدد أطباء الامتياز'],[8,44,18],Object.entries(d.rots).map(([r,n],i)=>[i+1,r,n]),['','الإجمالي',d.list.length]);
  return wb;
}
async function payExcel(d){
  if(!d.list.length)return alert('مفيش أطباء في التقرير.');
  const buf=await(await buildPayBook(await loadExcelJS(),d)).xlsx.writeBuffer();
  const url=URL.createObjectURL(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a');a.href=url;a.download=d.kind+(d.cat?'-'+d.cat:'')+'-'+d.month+'.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
async function report(kind='unpaid',month=thisMonth(),uni='',status='',exc=''){
  track('rep',()=>report(kind,month,uni,status,exc));
  const inUni=s=>(!uni||s?.uni===uni)&&inCat(s);
  const duties=(kind==='duty'||kind==='dutyst'||kind==='noduty')?await all(db.collection('duties').where('month','==',month)):[];
  let head=[],rows=[],foot='',remind=null;const by=(a,b)=>(a.uni||'').localeCompare(b.uni||'','ar')||a.name.localeCompare(b.name,'ar');
  const list=activeOnly().filter(inUni).sort(by);
  if(kind==='never'){
    // active interns whose training has started and who have no receipt recorded for any month
    head=['الاسم','رقم البصمة','الجامعة','الموبايل','بداية التدريب','ملاحظة','تنبيه'];
    rows=list.filter(s=>s.start&&s.start<=today()&&!Object.keys(s.pays||{}).length).map(s=>[esc(s.name),esc(s.fp),esc(s.uni),esc(s.phone),dmy(s.start),R.some(r=>r.sid===s.id)?'بعت إيصال ومستني التأكيد':'',btn('واتساب',()=>{let n=String(s.phone||'').replace(/\D/g,'');if(!n)return alert('لا يوجد رقم.');if(n[0]==='0')n='2'+n;window.open('https://wa.me/'+n+'?text='+encodeURIComponent('السلام عليكم د/ '+s.name+'، لم يتم تسجيل أي إيصال سداد لك منذ بداية التدريب. نرجو التكرم بالسداد. شكرًا.'),'_blank')})])}
  if(kind==='nopw'){
    // active interns who still use the temporary password (must:true), or have no account at all
    const lg=await all(db.collection('logins')),has=new Set(lg.map(l=>l.sid)),temp=new Set(lg.filter(l=>l.must).map(l=>l.sid));
    head=['الاسم','رقم البصمة','الجامعة','الموبايل','الحالة','تنبيه'];
    rows=list.filter(s=>temp.has(s.id)||!has.has(s.id)).map(s=>[esc(s.name),esc(s.fp),esc(s.uni),esc(s.phone),has.has(s.id)?'لسه معملش كلمة سر':'ملوش حساب',btn('واتساب',()=>{let n=String(s.phone||'').replace(/\D/g,'');if(!n)return alert('لا يوجد رقم.');if(n[0]==='0')n='2'+n;window.open('https://wa.me/'+n+'?text='+encodeURIComponent('السلام عليكم د/ '+s.name+'، نرجو الدخول على برنامج أطباء الامتياز وعمل كلمة سر جديدة. شكرًا.'),'_blank')})])}
  if(kind==='ending'){head=['الاسم','رقم البصمة','الجامعة','الموبايل','النهاية','شهور بدون إيصال',''];
    rows=endingSoon().filter(inUni).map(s=>[esc(s.name),esc(s.fp||'—'),esc(s.uni),esc(s.phone),dmy(s.end),missingMonths(s).join('، ')||'✔ مسدد',btn('فتح',()=>edit(s))])}
  if(kind==='uni'){head=['الجامعة','العدد'];const al=activeOnly().filter(inUni),c={};al.forEach(s=>c[s.uni||'—']=(c[s.uni||'—']||0)+1);rows=Object.entries(c).map(([u,n])=>[esc(u),n]);foot=`<b>الإجمالي (النشطين فقط): ${al.length}</b>`}
  // interns from outside the country, filtered by old / new system (the filter arrives in `status`)
  if(kind==='outsys'){head=['الاسم','رقم البصمة','الدولة','الجامعة','النظام','تاريخ الاستلام','تاريخ الانتهاء','الروتيشن الحالي'];
    const out=activeOnly().filter(s=>catKey(s)==='out'&&(!uni||s.uni===uni)).sort(by),isNew=s=>s.system==='new';
    rows=out.filter(s=>status==='new'?isNew(s):status==='old'?!isNew(s):true).map(s=>[esc(s.name),esc(s.fp||'—'),esc(s.uni),esc(s.uniName||'—'),isNew(s)?'جديد':'قديم',dmy(s.start),dmy(s.end),curRot(s)]);
    foot='<b>إجمالي خارج الجمهورية (النشطين): '+out.length+' · جديد: '+out.filter(isNew).length+' · قديم: '+out.filter(s=>!isNew(s)).length+'</b>'}
  if(kind==='all'){head=['الاسم','رقم البصمة','الجامعة','البداية','النهاية'];rows=list.map(s=>[esc(s.name),esc(s.fp||'—'),esc(s.uni),dmy(s.start),dmy(s.end)])}
  let rotNames=[],rotSel='';
  if(kind==='rot'){head=['الروتيشن','الاسم','رقم البصمة','الموبايل','الجامعة','بداية الروتيشن','نهاية الروتيشن','الاجتياز'];
    const done=new Set((await all(db.collection('passed')).catch(()=>[])).map(x=>x.id));
    const all_=list.flatMap(s=>(s.rotations||[]).filter(r=>r.start&&r.end&&r.start.slice(0,7)<=month&&r.end.slice(0,7)>=month).map(r=>({s,r})));
    rotNames=[...new Set([...ROTS,...all_.map(x=>x.r.name)])];rotSel=rotNames.includes(exc)?exc:'';
    rows=all_.filter(x=>!rotSel||x.r.name===rotSel).sort((a,b)=>a.r.name.localeCompare(b.r.name,'ar')||a.s.name.localeCompare(b.s.name,'ar')).map(({s,r})=>[esc(r.name),esc(s.name),esc(s.fp),esc(s.phone),esc(s.uni),dmy(r.start),dmy(r.end),done.has(passId(s.id,r.start))?'✔ اجتاز':'✘ لم يسجل'])
    if(status==='yes'||status==='no')rows=rows.filter(x=>x[7].startsWith(status==='yes'?'✔':'✘'))}
  if(kind==='status'){head=['الاسم','رقم البصمة','الجامعة','الموبايل','الحالة'];const base=S.filter(inUni);rows=base.filter(s=>!status||stOf(s)===status).sort(by).map(s=>[esc(s.name),esc(s.fp||'—'),esc(s.uni),esc(s.phone),stName(s)]);foot='<b>'+STATUS.map(([k,l])=>l+': '+base.filter(s=>stOf(s)===k).length).join(' · ')+'</b>'}
  if(kind==='dups'){head=['رقم الوصل','الطبيب','رقم البصمة','الجامعة','الشهر','التاريخ','المبلغ',''];const g=dupList().map(a=>a.filter(x=>inUni(x.s))).filter(a=>a.length);
    rows=g.flatMap(a=>a.map(x=>[esc(x.p.receipt),esc(x.s.name),esc(x.s.fp||'—'),esc(x.s.uni),x.mo,dmy(x.p.date),money(x.p.amount),btn('فتح',()=>edit(x.s))]));foot='<b>عدد الأرقام المكررة: '+g.length+'</b>'}
  if(kind==='abslimit'){head=['الطبيب','رقم البصمة','الجامعة','الموبايل','الحالة','الروتيشن','صباحي','نبطشيات','الإجمالي','الحد','الزيادة',''];
    const sts=activeOnly().filter(inUni).sort(by),lo=sts.flatMap(s=>(s.rotations||[]).filter(r=>r.start&&r.end&&r.start<=month+'-31'&&r.end>=month+'-01').map(r=>r.start)).concat(month+'-01').sort()[0];
    const[mon,day]=await Promise.all([all(db.collection('absences').where('month','>=',lo.slice(0,7)).where('month','<=',month)),all(db.collection('absences').where('date','>=',lo).where('date','<=',month+'-31'))]);
    const allOver=absOver(sts,month,mon,day).sort((a,b)=>b.excess-a.excess),out=allOver.filter(o=>exc==='1'?o.excess===1:exc==='2'?o.excess===2:exc==='3'?o.excess>=3:true),cn=f=>allOver.filter(f).length;
    rows=out.map(o=>[esc(o.s.name),esc(o.s.fp||'—'),esc(o.s.uni),esc(o.s.phone),stName(o.s),esc(o.label),o.am,o.duty,'<b class="warn">'+(o.am+o.duty)+'</b>',o.limit+(o.n?' ('+o.n+' شهور)':''),'<b class="warn">+'+o.excess+'</b>',btn('فتح',()=>edit(o.s))]);
    foot='<b>إجمالي المتجاوزين: '+allOver.length+' · تجاوز يوم: '+cn(o=>o.excess===1)+' · تجاوز يومين: '+cn(o=>o.excess===2)+' · تجاوز 3 أيام فأكثر: '+cn(o=>o.excess>=3)+'</b><p>الحد المسموح: 4 أيام في روتيشن الشهرين و6 أيام في روتيشن الـ3 شهور (يومان في الشهر). العدد = غياب صباحي + نبطشيات. الشهري لو اتكتب بيتاخد، وإلا بيتحسب من الغياب اليومي. الروتيشن محسوب من أوله لحد آخر الشهر المختار.</p>'}
  if(kind==='duty'){head=['التاريخ','النوع','الاسم','رقم البصمة','الروتيشن'];rows=duties.filter(d=>S.some(s=>s.id===d.sid)&&inUni(S.find(s=>s.id===d.sid))).flatMap(d=>d.duties.map(x=>{const st=S.find(s=>s.id===d.sid);return[x.date,x.type==='mid'?'ميد':'مبيت',st?.name||'',rotAt(st?.rotations,x.date),st?.fp||'']})).sort().map(([a,b,c,r,f])=>[dmy(a),b,esc(c),esc(f),esc(r)])}
  // per-student duty sheet: serial (auto, first column) / student / morning group / duty dates of the chosen month
  if(kind==='dutyst'){const GN={sat:'السبت والأحد والاثنين',tue:'الثلاثاء والأربعاء والخميس'};
    const recs=duties.filter(d=>S.some(s=>s.id===d.sid)&&inUni(S.find(s=>s.id===d.sid))&&(d.duties||[]).length).map(d=>({st:S.find(s=>s.id===d.sid),d})).sort((a,b)=>(a.st?.name||'').localeCompare(b.st?.name||'','ar'));
    const nm=Math.max(1,...recs.map(r=>r.d.duties.length));   // one column per duty (normally 4)
    head=['اسم الطبيب','رقم البصمة','مجموعة الصباحي',...Array.from({length:nm},(_,i)=>'نبطشية '+(i+1))];
    rows=recs.map(({st,d})=>{const ds=d.duties.slice().sort((a,b)=>a.date.localeCompare(b.date));
      return[esc(st?.name||''),esc(st?.fp||''),GN[d.group]||'—',...Array.from({length:nm},(_,i)=>ds[i]?dmy(ds[i].date)+' ('+(ds[i].type==='mid'?'ميد':'مبيت')+')':'')]})}
  if(kind==='dutyst'&&ROLE==='admin')foot=btn('مين اللي نبطشياتهم من غير اسم؟',()=>whoAreOrphans(month));
  if(kind==='noduty'){
    // active interns whose training covers the month and who have no duties saved for it
    const has=new Set(duties.filter(d=>(d.duties||[]).length).map(d=>d.sid));
    const elig=list.filter(s=>!s.start||inTraining(s,month)),miss=elig.filter(s=>!has.has(s.id));remind=[miss,'سجل نبطشيات شهر '+month+' على البرنامج.'];
    head=['الاسم','رقم البصمة','الجامعة','الموبايل','الروتيشن في الشهر','تنبيه'];
    rows=miss.map(s=>[esc(s.name),esc(s.fp),esc(s.uni),esc(s.phone),esc(rotAt(s.rotations,month+'-15')),btn('واتساب',()=>{let n=String(s.phone||'').replace(/\D/g,'');if(!n)return alert('لا يوجد رقم.');if(n[0]==='0')n='2'+n;window.open('https://wa.me/'+n+'?text='+encodeURIComponent('السلام عليكم د/ '+s.name+'، نرجو التكرم بتسجيل نبطشيات شهر '+month+' على البرنامج. شكرًا.'),'_blank')})]);
    foot=`<b>لم يسجلوا: ${miss.length} من ${elig.length} طبيب نشط في الشهر ده · سجلوا: ${elig.length-miss.length}</b>`}
  if(kind==='unpaid')remind=[unpaid(month).filter(inUni),'نرجو سداد إيصال شهر '+month+'.'];
  if(kind==='never')remind=[list.filter(s=>s.start&&s.start<=today()&&!Object.keys(s.pays||{}).length),'لم يتم تسجيل أي إيصال لك منذ بداية التدريب. نرجو السداد.'];
  if(remind&&remind[0].length){const[to,text]=remind;foot+='<div class="row noprint">'+btn('🔔 إرسال إشعار للكل ('+to.length+')',async()=>{
    if(!confirm('هيتبعت إشعار لـ '+to.length+' طبيب:\n'+text))return;
    const ids=to.map(s=>s.id);let failed=0;
    for(let i=0;i<ids.length;i+=100){const part=ids.slice(i,i+100);if(await notify(part,'تذكير من الإدارة',text)==='fail')failed+=part.length}
    alert(failed?'متبعتش لـ '+failed+' طبيب.':'اتبعت ✓\nبيوصل بس للي مفعلين الإشعارات.')},'p')+'</div>'}
  const pay=kind==='paid'||kind==='unpaid';
  page(RLOCK?'c_'+RCAT:'rep',()=>card(RLOCK?'تقارير '+catLabel(RCAT):'التقارير',`<div class="row noprint"><select id="rk">${opts([['unpaid','غير المسددين'],['paid','المسددين'],['uni','الجامعات والأعداد'],['all','كشف جميع أطباء الامتياز'],...(!RCAT||RCAT==='out'?[['outsys','خارج الجمهورية (النظام الجديد والقديم)']]:[]),['abslimit','تجاوز حد الغياب'],['duty','كشف النبطشيات'],['dutyst','نبطشيات أطباء الامتياز (المجموعة والتواريخ)'],...(kind==='ending'?[['ending','تدريبهم هيخلص خلال 30 يوم']]:[])],kind)}</select><input type="month" id="rmo" value="${month}"><select id="rc" style="${RLOCK||kind==='outsys'?'display:none':''}">${opts([['','كل الفئات'],['rest','غير الحكومية'],...FCATS],RCAT)}</select><select id="ru">${uniOpts(uni,kind==='outsys'?'out':RCAT)}</select>${kind==='outsys'?`<select id="rs">${opts([['','النظامين'],['new','النظام الجديد'],['old','النظام القديم']],status)}</select>`:''}${kind==='rot'?`<select id="rx">${opts([['','كل الروتيشنات'],...rotNames],rotSel)}</select>`:''}${kind==='rot'?`<select id="rs">${opts([['','اجتاز ولا لأ'],['yes','اللي اجتاز بس'],['no','اللي متسجلش له اجتياز']],status)}</select>`:''}${kind==='status'?`<select id="rs">${opts([['','كل الحالات'],...STATUS],status)}</select>`:''}${kind==='abslimit'?`<select id="rx">${opts([['','كل التجاوزات'],['1','تجاوز يوم واحد'],['2','تجاوز يومين'],['3','تجاوز 3 أيام فأكثر']],exc)}</select>`:''}</div>`+(pay?payHtml(payData(kind,month,uni))+foot:`<p>${kind==='never'||kind==='nopw'||kind==='ending'?'حتى '+dmy(today()):month}${uni?' · '+esc(uni):''}${rotSel?' · '+esc(rotSel):''} · العدد: ${rows.length}</p>`+table(head,rows)+foot+exportBar())));
  {const go=()=>report($('rk').value,$('rmo').value,$('ru').value,$('rs')?.value||'',$('rx')?.value||'');$('rk').onchange=$('rmo').onchange=$('ru').onchange=go;$('rc').onchange=()=>{RCAT=$('rc').value;$('ru').value='';go()};if($('rs'))$('rs').onchange=go;if($('rx'))$('rx').onchange=go}
}
/* ---------- accounts and import ---------- */
async function removeLogin(s){
  for(const l of await all(db.collection('logins').where('sid','==',s.id)))await db.collection('logins').doc(l.id).delete();
  if(s.loginFp)await db.collection('fpmap').doc(s.loginFp).delete();
}
const DEFAULT_PW='1234567800';   // old shared password: only used to find accounts that still have it
const PWKEY='internsNewPws';
const pwList=()=>{try{return JSON.parse(localStorage.getItem(PWKEY)||'[]')}catch(e){return[]}};
async function exportPws(){
  const l=pwList();if(!l.length)return alert('مفيش كلمات سر جديدة محفوظة على الجهاز ده.');
  const X=await loadXLSX();
  const ws=X.utils.aoa_to_sheet([['م','الاسم','الموبايل','رقم البصمة (اليوزر)','كلمة السر المؤقتة','واتساب'],...l.map((x,i)=>[i+1,x.name,x.phone,x.fp,x.pw,x.phone?'ابعت':''])]);
  l.forEach((x,i)=>{let n=String(x.phone||'').replace(/\D/g,''),c=ws['F'+(i+2)];if(!n||!c)return;if(n[0]==='0')n='2'+n;
    c.l={Target:'https://wa.me/'+n+'?text='+encodeURIComponent('السلام عليكم د/ '+x.name+'\nالدخول لبرنامج أطباء الامتياز:\nرقم البصمة: '+x.fp+'\nكلمة السر المؤقتة: '+x.pw)}});
  ws['!cols']=[6,34,16,18,18,10].map(wch=>({wch}));
  const wb=X.utils.book_new();wb.Workbook={Views:[{RTL:true}]};X.utils.book_append_sheet(wb,ws,'كلمات السر');
  X.writeFile(wb,'passwords-'+today()+'.xlsx');
  if(confirm('اتأكد إن ملف كلمات السر نزل وافتحه. تمسح كلمات السر من المتصفح دلوقتي؟\nلو لسه مش متأكد دوس إلغاء.'))localStorage.removeItem(PWKEY);
}
// gives a random password to every account that still has the shared one; accounts whose owner changed it are never touched
async function securePasswords(){
  if(!confirm('كل طبيب لسه مغيرش كلمة السر هتتغير كلمة سره، ومش هيعرف يدخل لحد ما تبعتله الجديدة.\nمتقفلش الصفحة لحد ما يخلص. تكمل؟'))return;
  try{localStorage.setItem(PWKEY+'_t','1');localStorage.removeItem(PWKEY+'_t')}catch(e){return alert('المتصفح مانع الحفظ. افتح من كروم عادي (مش تصفح خفي).')}
  await loadXLSX();
  const ls=await all(db.collection('logins').where('must','==',true));
  await auth2.setPersistence(firebase.auth.Auth.Persistence.NONE);
  let ok=0,skip=0,stop='';
  for(const l of ls){
    const s=S.find(x=>x.id===l.sid);if(!s||!s.loginFp){skip++;continue}
    try{
      const m=await one('fpmap',s.loginFp);if(!m){skip++;continue}
      const c=await auth2.signInWithEmailAndPassword(m.email,DEFAULT_PW);
      if(c.user.uid!==l.id){skip++;continue}
      const pw=rand(8),rest=pwList().filter(x=>x.fp!==s.loginFp);
      // saved BEFORE the change, so a password can never be lost half way
      localStorage.setItem(PWKEY,JSON.stringify([...rest,{name:s.name,phone:s.phone||'',fp:s.loginFp,pw}]));
      await c.user.updatePassword(pw);ok++;
    }catch(x){console.error(s.name,x);
      if(x.code==='auth/too-many-requests'||x.code==='auth/network-request-failed'){stop=x.code;break}
      skip++}
    finally{await auth2.signOut()}
  }
  alert('اتغيرت كلمة السر لـ '+ok+' طبيب.\nمتغيرش: '+skip+(stop?'\nوقف قبل ما يخلص ('+stop+'). استنى ربع ساعة ودوس الزرار تاني.':''));
  if(pwList().length)await exportPws();
}
// a student who is not "active" (seconded / dropped / evacuated) is locked out automatically.
// when he goes back to active, only an account we closed ourselves (autoSusp) is reopened; a manual suspension stays.
async function syncSuspend(s){
  const na=stOf(s)!=='active';
  if(na&&!s.suspended){s.suspended=true;s.autoSusp=true}
  else if(!na&&s.suspended&&s.autoSusp){s.suspended=false;delete s.autoSusp}
  else return false;
  for(const l of await all(db.collection('logins').where('sid','==',s.id)))await db.collection('logins').doc(l.id).update({suspended:s.suspended});
  return true}
async function makeAccount(s){
  if(!canEdit('st')){alert(DENIED);return}
  if(stOf(s)!=='active'&&!s.suspended){s.suspended=true;s.autoSusp=true}
  const fp=String(s.fp||'').replace(/\//g,'');
  if(!fp){alert('الطبيب ملوش رقم بصمة. اكتبه واحفظ الأول.');return}
  const email='s'+rand(14)+'@interns.app',pw=rand(8);
  const cred=await auth2.createUserWithEmailAndPassword(email,pw);await auth2.signOut();
  if(s.loginFp)await removeLogin(s);
  s.loginFp=fp;
  await Promise.all([db.collection('logins').doc(cred.user.uid).set({sid:s.id,must:true,suspended:!!s.suspended}),db.collection('fpmap').doc(fp).set({email}),saveStudent(s)]);
  return pw;
}
const iso=v=>{const m=String(v||'').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?m[3]+'-'+pad(+m[2])+'-'+pad(+m[1]):''};
// university names exactly as the admin listed them; each old spelling is recognised by a keyword
const UNIS=['الجامعة الحديثه للتكنولوجيا والمعلومات','اوكرانيا','جامعة 6 اكتوبر','روسيا','قيرغستان','السودان','جامعة الدلتا للعلوم والتكنولوجيا','جامعة الملك سلمان الدولية الاهلية','جامعة حورس','جامعة مصر للعلوم والتكنولوجيا'];
const UKEY=['الحديث','وكرانيا','6 اكتوبر','روسيا','قيرغ','السودان','الدلتا','سلمان','حورس','مصر للعلوم'];
/* ---------- government universities: import the month's sheet (names, rotation, morning days, night shifts) ---------- */
const GOV_COLS={mail:/ايميل|بريد/,fp:/بصم/,name:/^الاسم|اسم الطبيب/,phone:/موبايل|تليفون/,address:/عنوان/,uni:/جامع/,rot:/رو[تط]/,days:/ايام الحضور/,mid1:/ميد ?1/,mid2:/ميد ?2/,night1:/مبيت ?1/,night2:/مبيت ?2/};
const GOV_ROT=[[/نسا|توليد/,'النساء والتوليد'],[/طفال/,'الاطفال'],[/جراح/,'الجراحة العامة'],[/باطن/,'الباطنة العامة'],[/نفس/,'النفسية والعصبية'],[/اسر/,'طب الاسرة'],[/طوار/,'الطوارئ'],[/رمد/,'الرمد'],[/اشع/,'الاشعه'],[/تخدير|عنايه/,'العناية والتخدير'],[/صدر/,'الصدر'],[/قلب/,'القلب والصدر'],[/مسالك/,'المسالك البولية']];
const govUni=u=>{const t=normAr(u).replace(/جامعه/g,'').trim();if(!t||/غير/.test(t))return'';
  const known=[[/قاهر/,'القاهرة'],[/عين شمس/,'عين شمس'],[/اسكندر/,'الاسكندرية'],[/ازهر/,'الازهر'],[/بنها/,'بنها'],[/سويس/,'السويس'],[/فيوم/,'الفيوم'],[/طنطا/,'طنطا'],[/منصور/,'المنصورة'],[/زقازيق/,'الزقازيق']].find(([re])=>re.test(t));
  return'جامعة '+(known?known[1]:String(u).replace(/جامع[ةه]/g,'').trim())};
const lastOfMonth=m=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7),0)).toISOString().slice(0,10);
// turns the sheet rows into entries; anything doubtful is listed in notes, never guessed
function govParse(rows,month){
  const hi=rows.findIndex(r=>r.some(c=>GOV_COLS.fp.test(normAr(c)))&&r.some(c=>/اسم/.test(normAr(c))));
  if(hi<0)throw new Error('مش لاقي صف العناوين (الاسم ورقم البصمة).');
  const head=rows[hi].map(c=>normAr(c).trim()),col={};
  for(const[k,re] of Object.entries(GOV_COLS))col[k]=head.findIndex(h=>re.test(h));
  const miss=['name','fp','days'].filter(k=>col[k]<0);if(miss.length)throw new Error('الملف ناقصه أعمدة الاسم أو رقم البصمة أو أيام الحضور.');
  return rows.slice(hi+1).map(r=>{const g=k=>col[k]<0?'':String(r[col[k]]??'').trim(),notes=[],name=g('name').replace(/\s+/g,' ');
    if(!name)return null;
    const phones=g('phone').split(/[\/,،-]+/).map(x=>digits(x).replace(/\D/g,'')).filter(Boolean).map(x=>x.length===10&&x[0]==='1'?'0'+x:x);
    const fp=/\d/.test(digits(g('fp')))?fpKey(g('fp')):'';if(!fp)notes.push('من غير رقم بصمة');
    const uni=govUni(g('uni'));if(!uni)notes.push('الجامعة مش محددة');
    const t=normAr(g('days')),group=/سبت/.test(t)?'sat':/ثلاثا/.test(t)?'tue':'';if(!group)notes.push('أيام الحضور مش مفهومة');
    const rn=normAr(g('rot')),rot=(GOV_ROT.find(([re])=>re.test(rn))||[])[1]||'';if(!rot)notes.push('الروتيشن مش معروف: '+g('rot'));
    const duties=[];
    for(const[k,type,label] of [['mid1','mid','ميد 1'],['mid2','mid','ميد 2'],['night1','overnight','مبيت 1'],['night2','overnight','مبيت 2']]){
      const raw=g(k);if(!raw)continue;const d=parseDT(raw)?.date;
      if(!d||d.slice(0,7)!==month)notes.push(label+' تاريخه بره الشهر ('+(d?dmy(d):raw)+')');
      else if(duties.some(x=>x.date===d))notes.push(label+' متكرر');else duties.push({date:d,type})}
    return{name,fp,phone:phones[0]||'',extraPhones:phones.slice(1),mail:isMail(g('mail').toLowerCase())?g('mail').toLowerCase():'',address:g('address'),uni,group,rot,duties,notes}}).filter(Boolean);
}
// which saved intern a row belongs to; a half match is left for the admin instead of guessing
function govMatch(e){
  const byFp=e.fp&&S.find(s=>fpKey(s.fp)===e.fp),byName=S.find(s=>nameKey(s.name)===nameKey(e.name));
  if(byFp&&byName&&byFp.id===byName.id)return{s:byFp};
  if(byFp&&nameKey(byFp.name).slice(0,6)===nameKey(e.name).slice(0,6))return{s:byFp};
  if(byFp)return{skip:'رقم البصمة متسجل باسم تاني: '+byFp.name};
  if(byName)return byName.fp&&e.fp?{skip:'الاسم متسجل ببصمة تانية: '+byName.fp}:{s:byName};
  return{};
}
async function govSave(e,month,n){
  const found=govMatch(e);if(found.skip)return{skipped:found.skip};
  const old=found.s?await one('students',found.s.id):null,first=month+'-01',last=lastOfMonth(month);
  const s=old?{...old,id:found.s.id}:{id:'n'+Date.now()+n,name:e.name,fp:e.fp,phone:e.phone,extraPhones:e.extraPhones,mail:e.mail,address:e.address,uni:e.uni,system:'old',year:1,months:1,start:'',end:'',fee:0,rotations:[],pays:{},evacuated:false,status:'active'};
  // an existing intern keeps everything written for him; only empty fields are filled
  for(const k of['fp','phone','mail','address','uni'])if(!s[k]&&e[k])s[k]=e[k];
  if(old&&s.uni&&catOf(s.uni)!=='gov')return{skipped:'متسجل بجامعة غير حكومية: '+s.uni};
  s.periods=s.periods?.length?[...s.periods]:s.start&&s.end?[{start:s.start,end:s.end}]:[];
  if(!s.periods.some(p=>p.start<=last&&p.end>=first))s.periods.push({start:first,end:last});
  s.periods.sort((a,b)=>a.start.localeCompare(b.start));applyPeriods(s);
  s.rotations=[...(s.rotations||[])];
  if(e.rot&&!s.rotations.some(r=>r.start<=last&&r.end>=first))s.rotations.push({name:e.rot,start:first,end:last});
  await saveStudent(s);
  if(e.group)await db.collection('duties').doc(s.id+'_'+month).set({sid:s.id,month,group:e.group,duties:e.duties});
  const i=S.findIndex(x=>x.id===s.id);if(i<0)S.push(s);else S[i]=s;
  let pw='';
  if(s.fp&&!s.loginFp){try{pw=await makeAccount(s)||''}catch(x){console.error(x);pw='الحساب متعملش'}}
  return{s,isNew:!old,pw};
}
async function govImport(month=nextMonth()){
  track('govimport',()=>govImport(month));
  let list=[];
  page('st',()=>card('استيراد الجامعات الحكومية',`<p>اختار الشهر وملف Excel. هيظهرلك اللي هيتسجل الأول، ومفيش حاجة بتتحفظ قبل ما توافق.</p><div class="row"><label>شهر التدريب<input type="month" id="gm" value="${month}"></label><label>ملف Excel<input type="file" id="gf" accept=".xlsx,.xls"></label></div><div id="gout"></div>`));
  const read=async()=>{
    const file=$('gf').files?.[0]||window.govFile;if(!file||!$('gm').value)return;month=$('gm').value;
    try{const X=await loadXLSX(),wb=X.read(await file.arrayBuffer(),{type:'array'});   // dates arrive as Excel serial numbers
      list=govParse(X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,defval:''}),month)}
    catch(x){console.error(x);$('gout').innerHTML='<p class="warn">'+esc(x.message||x)+'</p>';return}
    const found=list.map(govMatch);
    $('gout').innerHTML=`<p><b>${list.length} طبيب</b> · جديد: ${found.filter(f=>!f.s&&!f.skip).length} · متسجل قبل كده: ${found.filter(f=>f.s).length} · مش هيتسجل: ${found.filter(f=>f.skip).length}</p>`
      +table(['الاسم','البصمة','الجامعة','الروتيشن','أيام الصباحي','النبطشيات','الحالة','ملاحظات'],list.map((e,i)=>[esc(e.name),esc(e.fp),esc(e.uni),`<select class="grot" data-i="${i}">${opts([['','— اختار —'],...new Set([...L.rots,e.rot].filter(Boolean))],e.rot)}</select>`,e.group==='sat'?'سبت، أحد، اثنين':e.group==='tue'?'ثلاثاء، أربعاء، خميس':'—',e.duties.map(d=>+d.date.slice(8)+(d.type==='mid'?' (ميد)':' (مبيت)')).join('، ')||'—',found[i].skip?'<span class="warn">'+esc(found[i].skip)+'</span>':found[i].s?'متسجل':'جديد',e.notes.length?'<span class="warn">'+esc(e.notes.join(' · '))+'</span>':'✓']))
      +`<div class="row">${btn('حفظ في البرنامج',save,'p')}</div>`;
  };
  const save=async()=>{
    document.querySelectorAll('.grot').forEach(x=>list[+x.dataset.i].rot=x.value);
    if(!confirm('تسجيل '+list.length+' طبيب لشهر '+month+'؟'))return;
    const done=[];let n=0;
    for(const e of list){$('gout').innerHTML='<p>جاري الحفظ… '+(++n)+' من '+list.length+'</p>';
      try{done.push({e,...await govSave(e,month,n)})}catch(x){console.error(x);done.push({e,skipped:'حصلت مشكلة: '+(x.code||x.message||x)})}}
    const unis=[...new Set(done.filter(d=>d.s?.uni).map(d=>d.s.uni))].filter(u=>!L.unis.includes(u));
    if(unis.length){L.unis=[...L.unis,...unis];await saveLists()}
    $('gout').innerHTML=`<p><b>تم ✓ اتسجل ${done.filter(d=>d.s).length} من ${list.length}.</b> صدّر الجدول ده Excel دلوقتي، كلمات السر المؤقتة مش هتظهر تاني.</p>`
      +table(['الاسم','اليوزر (البصمة)','كلمة السر المؤقتة','النتيجة'],done.map(d=>[esc(d.e.name),esc(d.e.fp),esc(d.pw||'—'),d.s?(d.isNew?'اتسجل جديد':'اتحدث'):'<span class="warn">'+esc(d.skipped)+'</span>']))+exportBar();
  };
  $('gf').onchange=read;$('gm').onchange=read;
}
const fixUni=u=>{const t=String(u||'').replace(/\s+/g,' ').trim(),i=UKEY.findIndex(k=>t.includes(k));return i<0?t:UNIS[i]};
function convert(o){
  const pays={},rotations=[],extra=[];let fee=0;
  (o.rotations||[]).forEach(r=>{let prev=null;
    r.months.forEach(x=>{const own=iso(x.start).slice(0,7),month=own||(prev?addMonth(prev,1):iso(x.date).slice(0,7));prev=month||prev;
      if(x.receipt||x.amount){const amount=parseFloat(String(x.amount).replace(/,/g,''))||0;fee=fee||amount;
        const p={receipt:String(x.receipt||''),date:iso(x.date),amount};
        if(month&&!pays[month])pays[month]=p;else extra.push('إيصال غير محدد الشهر: '+[x.receipt,x.date,x.amount].join(' '))}
      if(x.absM||x.absN)extra.push('غياب قديم '+(month||'')+' صباحي: '+(x.absM||0)+' نبطشيات: '+(x.absN||0))});
    const st=r.months.map(x=>iso(x.start)).filter(Boolean),en=r.months.map(x=>iso(x.end)).filter(Boolean);
    rotations.push({name:fixRot(r.name),start:st[0]||'',end:en[en.length-1]||''})});
  const evacuated=typeof o.evacuated==='boolean'?o.evacuated:/تم الاخلاء|تم الإخلاء/.test(o.note||'');
  return{student:{id:'o'+o.id,name:o.name||'',fp:digits(o.fp),phone:o.phone||'',address:o.address||'',uni:fixUni(o.uni),system:/^(5\+2|2\+5|جديد)/.test(o.system)?'new':'old',year:/الثانية/.test(o.system)?2:1,start:iso(o.start),end:iso(o.end),fee,rotations,pays,evacuated,status:evacuated?'evacuated':'active'},note:[o.note,...extra].filter(Boolean).join('\n')};
}

/* ---------- sticky bar at the top for the message / instruction buttons ---------- */
// ruled lines around every cell of the on-screen (and printed) tables
(()=>{const s=document.createElement('style');s.textContent='.tw table th,.tw table td{border:1px solid #8b82b5!important}@media print{.tw table th,.tw table td{border:1px solid #333!important}}';document.head.appendChild(s)})();
(()=>{const s=document.createElement('style');s.textContent='#topbar:empty{display:none}@media print{#topbar{display:none!important}}';document.head.appendChild(s)})();
function topBar(){let b=document.getElementById('topbar');if(!b){b=document.createElement('div');b.id='topbar';
  b.style.cssText='position:sticky;top:0;z-index:9999;display:flex;gap:8px;justify-content:center;flex-wrap:wrap;padding:6px 8px;background:#eef3f4;border-bottom:1px solid #d5e0e3';
  const f=document.body.firstElementChild;f?f.after(b):document.body.prepend(b)}return b}
/* ---------- messages: private chat admin <-> each intern ---------- */
(()=>{
  let off=null,btnEl=null,box=null,list=[],sid=null,isAdmin=false,gen=0,cur=null,body=null,refresh=null;
  const col=()=>db.collection('messages');
  const ms=m=>m.created?.toMillis?.()||0;
  const when=m=>m.created?.toDate?m.created.toDate().toLocaleString('ar-EG',{timeZone:'Africa/Cairo',dateStyle:'short',timeStyle:'short'}):'';
  const el=(tag,css,text)=>{const e=document.createElement(tag);e.style.cssText=css||'';if(text!=null)e.textContent=text;return e};
  const B='padding:9px 14px;border-radius:10px;border:0;color:#fff;font-weight:bold;cursor:pointer;';
  const students=()=>typeof S!=='undefined'?S:[];
  const nameOf=id=>{const s=students().find(x=>x.id===id);return s?s.name+(s.fp?' - بصمة '+s.fp:''):'طبيب'};
  // old messages kept the admin answer in m.reply; new admin messages have from:'admin'
  const unread=m=>isAdmin?m.from!=='admin'&&!m.reply&&!m.readByAdmin:(m.from==='admin'||!!m.reply)&&!m.seen;
  function label(){
    const n=list.filter(unread).length;
    btnEl.textContent=(isAdmin?'✉️ رسائل أطباء الامتياز':'✉️ محادثة الإدارة')+(n?' ('+n+')':'');
    btnEl.style.background=n?'#c92a2a':'#0b7285';
  }
  function markRead(){
    if(!box||(isAdmin&&!cur))return;
    list.filter(m=>unread(m)&&(!isAdmin||m.sid===cur)).forEach(m=>col().doc(m.id).update(isAdmin?{readByAdmin:true}:{seen:true}).catch(e=>console.error('read',e)));
  }
  function bubble(text,mine,info,id){
    const d=el('div','max-width:82%;margin-top:8px;padding:8px 10px;border-radius:12px;align-self:'+(mine?'flex-start':'flex-end')+';background:'+(mine?'#d3f9d8':'#f1f3f5'));
    d.appendChild(el('div','white-space:pre-wrap;overflow-wrap:anywhere',text));
    const f=el('small','display:block;color:#777;margin-top:2px',info);
    if(isAdmin&&id){const x=el('span','color:#c92a2a;cursor:pointer;margin-inline-start:10px','حذف');
      x.onclick=async()=>{if(confirm('حذف الرسالة؟'))try{await col().doc(id).delete()}catch(e){alert('متحذفتش: '+(e.code||e.message))}};f.appendChild(x)}
    d.appendChild(f);return d;
  }
  function drawChat(L,id){
    L.textContent='';
    const msgs=list.filter(m=>m.sid===id).sort((a,b)=>ms(a)-ms(b));
    if(!msgs.length)L.appendChild(el('p','text-align:center;color:#777','مفيش رسائل لسه.'));
    msgs.forEach(m=>{
      const fromAdmin=m.from==='admin';
      L.appendChild(bubble(m.text,fromAdmin===isAdmin,when(m)+(isAdmin&&fromAdmin&&m.seen?' ✓✓ اتقرت':''),m.id));
      if(m.reply)L.appendChild(bubble(m.reply,isAdmin,'رد الإدارة'));
    });
    L.scrollTop=L.scrollHeight;
  }
  function chatView(id){
    const L=el('div','display:flex;flex-direction:column;overflow:auto;height:48vh');
    const t=el('textarea','width:100%;box-sizing:border-box;min-height:60px;margin-top:8px');t.placeholder='اكتب رسالتك';t.maxLength=1000;
    const s=el('button',B+'background:#2b8a3e;margin-top:6px','إرسال');
    s.onclick=async()=>{const v=t.value.trim();if(!v)return;s.disabled=true;
      const msg={sid:id,text:v,created:firebase.firestore.FieldValue.serverTimestamp()};
      if(isAdmin)Object.assign(msg,{from:'admin',seen:false});
      try{await col().add(msg);t.value='';
        if(isAdmin)notify(id,'رسالة من الإدارة','وصلتك رسالة جديدة. افتح البرنامج لقراءتها.');else pingAdmin();
      }catch(e){alert('متبعتتش: '+(e.code||e.message))}
      s.disabled=false};
    body.append(L,t,s);refresh=()=>drawChat(L,id);refresh();
  }
  function inbox(){
    const q=el('input','width:100%;box-sizing:border-box;padding:8px');q.placeholder='ابحث باسم الطبيب أو البصمة لبدء محادثة';
    const L=el('div','overflow:auto;max-height:60vh');
    refresh=()=>{
      L.textContent='';
      const last={};list.forEach(m=>{if(!last[m.sid]||ms(m)>ms(last[m.sid]))last[m.sid]=m});
      const v=q.value.trim();
      const ids=v?students().filter(s=>(s.name+' '+(s.fp||'')).includes(v)).map(s=>s.id).slice(0,30):Object.keys(last).sort((a,b)=>ms(last[b])-ms(last[a]));
      if(!ids.length)L.appendChild(el('p','',v?'مفيش طبيب بالاسم ده.':'مفيش محادثات لسه.'));
      ids.forEach(id=>{
        const n=list.filter(m=>m.sid===id&&unread(m)).length,m=last[id];
        const d=el('div','border:1px solid #ddd;border-radius:10px;padding:10px;margin-top:8px;cursor:pointer'+(n?';background:#fff5f5':''));
        d.appendChild(el('b','display:block',nameOf(id)+(n?' ('+n+')':'')));
        if(m)d.appendChild(el('small','color:#777;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis',m.reply||m.text));
        d.onclick=()=>{cur=id;show()};L.appendChild(d);
      });
    };
    q.oninput=()=>refresh();body.append(q,L);refresh();
  }
  function show(){
    body.textContent='';
    if(!isAdmin)return chatView(sid),markRead();
    if(!cur)return inbox();
    const back=el('button',B+'background:#0b7285','رجوع');back.onclick=()=>{cur=null;show()};
    const st=students().find(x=>x.id===cur);
    const go=el('button',B+'background:#e67700;margin-inline-start:8px','فتح صفحة الطبيب');
    go.onclick=()=>{box.remove();box=null;edit(st)};
    body.append(back,...(st?[go]:[]),el('b','display:block;margin-top:8px',nameOf(cur)));
    chatView(cur);markRead();
  }
  function open_(){
    box=el('div','position:fixed;inset:0;z-index:10000;background:#0007;display:flex;align-items:center;justify-content:center;padding:12px');
    const c=el('div','background:#fff;color:#14262b;border-radius:14px;padding:14px;width:100%;max-width:520px;max-height:88vh;overflow:auto;direction:rtl');
    const x=el('button',B+'background:#868e96;float:left','إغلاق');x.onclick=()=>{box.remove();box=null};
    body=el('div','clear:both');cur=null;
    c.append(x,el('h3','margin:6px 0 10px',isAdmin?'رسائل أطباء الامتياز':'محادثة الإدارة'),body);
    box.appendChild(c);document.body.appendChild(box);show();
  }
  window.unreadChats=()=>list.filter(unread).length;
  window.openInbox=()=>{if(!btnEl)return;box?.remove();open_()};
  // opened from the student's page
  window.openChat=id=>{if(!btnEl||!isAdmin)return;box?.remove();open_();cur=id;show()};
  auth.onAuthStateChanged(async user=>{
    const g=++gen;
    if(off)off();off=null;btnEl?.remove();box?.remove();btnEl=box=null;list=[];sid=cur=null;
    if(!user)return;
    await ensureAdmin(user.uid);if(g!==gen)return;
    isAdmin=isAdminUid(user.uid);let q=col();
    if(!isAdmin){const l=await one('logins',user.uid).catch(()=>null);if(g!==gen||!l||l.must||l.suspended||isFellow(l.sid))return;sid=l.sid;q=q.where('sid','==',sid)}
    btnEl=el('button',B+'border-radius:24px;box-shadow:0 1px 4px #0003;order:1');
    btnEl.onclick=open_;label();topBar().appendChild(btnEl);
    off=q.onSnapshot(sn=>{
      list=sn.docs.map(d=>({id:d.id,...d.data({serverTimestamps:'estimate'})}));
      label();if(box){refresh();markRead()}
    },e=>console.error('messages',e));
  });
})();

/* ---------- announcements: admin -> all interns ---------- */
(()=>{
  let off=null,btnEl=null,box=null,list=[],isAdmin=false,gen=0,key='';
  const col=()=>db.collection('announcements');
  const ms=m=>m.created?.toMillis?.()||0;
  const el=(tag,css,text)=>{const e=document.createElement(tag);e.style.cssText=css||'';if(text!=null)e.textContent=text;return e};
  const B='padding:9px 14px;border-radius:10px;border:0;color:#fff;font-weight:bold;cursor:pointer;';
  const seen=()=>{try{return+localStorage.getItem(key)||0}catch(e){return 0}};
  function label(){
    const n=isAdmin?0:list.filter(m=>ms(m)>seen()).length;
    btnEl.textContent=(isAdmin?'📢 تعليمات لأطباء الامتياز':'📢 التعليمات')+(n?' ('+n+')':'');
    btnEl.style.background=n?'#c92a2a':'#e67700';
  }
  function draw(){
    const L=box.querySelector('#annList');L.textContent='';
    if(!list.length)L.appendChild(el('p','','مفيش تعليمات.'));
    list.forEach(m=>{
      const d=el('div','border:1px solid #ddd;border-radius:10px;padding:10px;margin-top:10px');
      d.appendChild(el('small','color:#777',m.created?.toDate?m.created.toDate().toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):''));
      d.appendChild(el('div','white-space:pre-wrap;margin-top:4px',m.text));
      if(isAdmin){const x=el('button',B+'background:#c92a2a;margin-top:6px','حذف');
        x.onclick=async()=>{if(confirm('حذف التعليمات دي من عند كل أطباء الامتياز؟'))try{await col().doc(m.id).delete()}catch(e){alert('متحذفتش: '+(e.code||e.message))}};d.appendChild(x)}
      L.appendChild(d);
    });
  }
  function markSeen(){if(isAdmin||!list.length)return;try{localStorage.setItem(key,String(Math.max(...list.map(ms))))}catch(e){}label()}
  function open_(){
    box=el('div','position:fixed;inset:0;z-index:10000;background:#0007;display:flex;align-items:center;justify-content:center;padding:12px');
    const c=el('div','background:#fff;color:#14262b;border-radius:14px;padding:14px;width:100%;max-width:520px;max-height:88vh;overflow:auto;direction:rtl');
    const x=el('button',B+'background:#868e96;float:left','إغلاق');x.onclick=()=>{box.remove();box=null};
    c.append(x,el('h3','margin:6px 0 10px',isAdmin?'تعليمات لكل أطباء الامتياز':'التعليمات'));
    if(isAdmin){
      const t=el('textarea','width:100%;box-sizing:border-box;min-height:110px');t.placeholder='اكتب التعليمات هنا';
      const s=el('button',B+'background:#2b8a3e;margin-top:8px','إرسال لكل أطباء الامتياز');
      s.onclick=async()=>{const v=t.value.trim();if(!v)return alert('اكتب التعليمات الأول.');if(!confirm('هتظهر لكل أطباء الامتياز. ترسل؟'))return;s.disabled=true;
        try{await col().add({text:v,created:firebase.firestore.FieldValue.serverTimestamp()});t.value='';const r=await notify('all','تعليمات من الإدارة',v);alert('اتبعتت ✓'+(r==='sent'?'\nوصل إشعار للأطباء اللي مفعلين الإشعارات ✓':r==='nodevice'?'\n(مفيش طبيب مفعل الإشعارات لسه)':'\n(الإشعار متبعتش على الموبايلات، بس التعليمات ظاهرة جوه البرنامج)'))}catch(e){alert('متبعتتش: '+(e.code||e.message))}
        s.disabled=false};
      c.append(t,s);
    }
    const L=el('div');L.id='annList';c.appendChild(L);box.appendChild(c);document.body.appendChild(box);draw();markSeen();
  }
  auth.onAuthStateChanged(async user=>{
    const g=++gen;
    if(off)off();off=null;btnEl?.remove();box?.remove();btnEl=box=null;list=[];
    if(!user)return;
    await ensureAdmin(user.uid);if(g!==gen)return;
    isAdmin=isAdminUid(user.uid);key='annSeen_'+user.uid;
    if(!isAdmin){const l=await one('logins',user.uid).catch(()=>null);if(g!==gen||!l||l.must||l.suspended||isFellow(l.sid))return}
    btnEl=el('button',B+'border-radius:24px;box-shadow:0 1px 4px #0003;order:2');
    btnEl.onclick=open_;label();topBar().appendChild(btnEl);
    off=col().onSnapshot(sn=>{
      list=sn.docs.map(d=>({id:d.id,...d.data({serverTimestamps:'estimate'})})).sort((a,b)=>ms(b)-ms(a));
      label();if(box){draw();markSeen()}
    },e=>console.error('announcements',e));
  });
})();

// stop the live admin listeners when the admin signs out
auth.onAuthStateChanged(u=>{if(!u){liveOff.forEach(f=>{try{f()}catch(x){}});liveOff=[]}});

/* ---------- duty change requests: intern asks, admin approves ---------- */
(()=>{
  let off=null,btnEl=null,box=null,list=[],sid=null,isAdmin=false,gen=0,body=null,mine=[];
  const col=()=>db.collection('swaps');
  const el=(tag,css,text)=>{const e=document.createElement(tag);e.style.cssText=css||'';if(text!=null)e.textContent=text;return e};
  const B='padding:9px 14px;border-radius:10px;border:0;color:#fff;font-weight:bold;cursor:pointer;';
  const F='width:100%;box-sizing:border-box;margin-top:8px;padding:8px';
  const ST={pending:'⏳ مستني الرد',yes:'✔ اتوافق عليه',no:'✖ اترفض'};
  // the new list of duties after the change; throws an Arabic reason if it is not allowed
  function moved(d,from,to){
    if(!d.duties.some(x=>x.date===from))throw new Error('النبطشية القديمة مش موجودة.');
    if(from<today())throw new Error('النبطشية دي تاريخها فات.');
    if(to<today())throw new Error('اليوم الجديد فات.');
    const n=d.duties.map(x=>x.date===from?{...x,date:to}:x),err=checkDuties(d.group,n,d.month,to);
    if(err)throw new Error(err);return n;
  }
  async function approve(r){
    if(list.filter(x=>x.sid===r.sid&&x.month===r.month&&x.status==='yes').length>=2)throw new Error('الطبيب ده عدّل نبطشيتين في الشهر ده بالفعل.');
    const ref=db.collection('duties').doc(r.sid+'_'+r.month);
    await db.runTransaction(async t=>{
      const d=await t.get(ref);if(!d.exists)throw new Error('مفيش نبطشيات للشهر ده.');
      t.update(ref,{duties:moved(d.data(),r.from,r.to)});t.update(col().doc(r.id),{status:'yes'});
    });
  }
  function item(r){
    const d=el('div','border:1px solid #ddd;border-radius:10px;padding:10px;margin-top:10px');
    const s=isAdmin?S.find(x=>x.id===r.sid):null;
    if(isAdmin)d.appendChild(el('b','display:block',s?s.name+(s.fp?' - بصمة '+s.fp:''):'طبيب'));
    d.appendChild(el('div','','من '+dmy(r.from)+' إلى '+dmy(r.to)));
    d.appendChild(el('div','white-space:pre-wrap;color:#555','السبب: '+r.why));
    d.appendChild(el('small','color:#777',ST[r.status]+(r.note?' - '+r.note:'')));
    if(isAdmin&&r.status==='pending'){
      const act=async(yes,b)=>{
        let note='';if(!yes){note=prompt('سبب الرفض:');if(!note)return}
        b.disabled=true;
        try{yes?await approve(r):await col().doc(r.id).update({status:'no',note})}catch(e){b.disabled=false;return alert('متنفذش: '+(e.code||e.message))}
        audit(yes?'موافقة تبديل نبطشية':'رفض تبديل نبطشية',s||{id:r.sid},r.from+' ← '+r.to);
        const what='طلب تبديل النبطشية من '+dmy(r.from)+' إلى '+dmy(r.to);
        alert('تم ✓'+await tellStudent(r.sid,'رد على طلب التبديل',yes?'تمت الموافقة على '+what+'.':'تم رفض '+what+'. السبب: '+note));
      };
      const y=el('button',B+'background:#2b8a3e;margin-top:6px','موافقة'),n=el('button',B+'background:#c92a2a;margin:6px 6px 0','رفض');
      y.onclick=()=>act(true,y);n.onclick=()=>act(false,n);d.append(y,n);
    }
    return d;
  }
  function draw(){
    body.textContent='';
    if(!list.length)body.appendChild(el('p','','مفيش طلبات.'));
    [...list].sort((a,b)=>(b.status==='pending')-(a.status==='pending')||(b.created?.toMillis?.()||0)-(a.created?.toMillis?.()||0)).forEach(r=>body.appendChild(item(r)));
  }
  async function form(c){
    mine=(await all(db.collection('duties').where('sid','==',sid))).flatMap(d=>d.duties.map(x=>({...x,doc:d}))).filter(x=>x.date>=today()).sort((a,b)=>a.date.localeCompare(b.date));
    if(!mine.length){c.appendChild(el('p','','مفيش نبطشيات جاية تقدر تبدلها.'));return}
    const sel=el('select',F);mine.forEach(x=>{const o=el('option','',dmy(x.date)+(x.type==='mid'?' (ميد)':' (مبيت)'));o.value=x.date;sel.appendChild(o)});
    const to=el('input',F);to.type='date';to.min=today();
    const why=el('input',F);why.placeholder='سبب التبديل';why.maxLength=300;
    const send=el('button',B+'background:#0b7285;margin-top:8px','إرسال الطلب');
    send.onclick=async()=>{
      const x=mine.find(m=>m.date===sel.value),reason=why.value.trim();
      if(!to.value||!reason)return alert('اختار اليوم الجديد واكتب السبب.');
      if(list.some(r=>r.status==='pending'&&r.from===x.date))return alert('فيه طلب مستني الرد للنبطشية دي.');
      if(list.filter(r=>r.month===x.doc.month&&r.status!=='no').length>=2)return alert('مسموح بتعديل نبطشيتين بس في الشهر.');
      send.disabled=true;
      try{moved(x.doc,x.date,to.value);
        // two fixed slots per month (the server rules allow no others); a rejected slot can be used again
        const slot=[1,2].map(i=>sid+'_'+x.doc.month+'_'+i).find(id=>!list.some(r=>r.id===id&&r.status!=='no'));
        if(!slot)throw new Error('مسموح بتعديل نبطشيتين بس في الشهر.');
        await col().doc(slot).set({sid,month:x.doc.month,from:x.date,to:to.value,why:reason,status:'pending',created:firebase.firestore.FieldValue.serverTimestamp()});
        why.value=to.value='';pingAdmin();alert('طلبك اتبعت ✓')}catch(e){alert('متبعتش: '+(e.code||e.message))}
      send.disabled=false};
    c.append(el('label','display:block','النبطشية'),sel,el('label','display:block;margin-top:8px','اليوم الجديد'),to,why,send);
  }
  function label(){
    const n=isAdmin?list.filter(r=>r.status==='pending').length:0;
    btnEl.textContent=isAdmin?'🔁 طلبات التبديل'+(n?' ('+n+')':''):'🔁 تبديل نبطشية';
    btnEl.style.background=n?'#c92a2a':'#5f3dc4';
  }
  function open_(){
    box=el('div','position:fixed;inset:0;z-index:10000;background:#0007;display:flex;align-items:center;justify-content:center;padding:12px');
    const c=el('div','background:#fff;color:#14262b;border-radius:14px;padding:14px;width:100%;max-width:520px;max-height:88vh;overflow:auto;direction:rtl');
    const x=el('button',B+'background:#868e96;float:left','إغلاق');x.onclick=()=>{box.remove();box=null};
    const f=el('div','clear:both');body=el('div');
    c.append(x,el('h3','margin:6px 0 10px',isAdmin?'طلبات تبديل النبطشيات':'تبديل نبطشية'),f,body);
    box.appendChild(c);document.body.appendChild(box);draw();
    if(!isAdmin)form(f).catch(e=>alert('حصل خطأ: '+(e.code||e.message)));
  }
  auth.onAuthStateChanged(async user=>{
    const g=++gen;
    if(off)off();off=null;btnEl?.remove();box?.remove();btnEl=box=null;list=[];sid=null;
    if(!user)return;
    await ensureAdmin(user.uid);if(g!==gen)return;
    isAdmin=isAdminUid(user.uid);let q=col();
    if(!isAdmin){const l=await one('logins',user.uid).catch(()=>null);if(g!==gen||!l||l.must||l.suspended||isFellow(l.sid))return;sid=l.sid;q=q.where('sid','==',sid)}
    btnEl=el('button',B+'border-radius:24px;order:4');btnEl.onclick=open_;label();topBar().appendChild(btnEl);
    off=q.onSnapshot(sn=>{list=sn.docs.map(d=>({id:d.id,...d.data({serverTimestamps:'estimate'})}));label();if(box)draw()},e=>console.error('swaps',e));
  });
})();

/* ---------- automatic messages: sent when an admin opens the program, once each (remembered in meta) ---------- */
// marks the keys as sent and returns only the ones nobody has sent yet (safe with two admins at once)
async function claim(doc,items){
  const ref=db.collection('meta').doc(doc);
  return db.runTransaction(async t=>{
    const d=await t.get(ref),have=new Set(d.exists?d.data().k||[]:[]),fresh=items.filter(x=>!have.has(x.key));
    if(fresh.length)t.set(ref,{k:[...have,...fresh.map(x=>x.key)]});
    return fresh;
  });
}
async function sendAuto(doc,title,items){
  if(!items.length)return 0;
  const fresh=await claim(doc,items),push={};let n=0;
  for(const x of fresh){
    try{await db.collection('messages').add({sid:x.sid,text:x.text,from:'admin',seen:false,created:firebase.firestore.FieldValue.serverTimestamp()});n++;(push[x.text]=push[x.text]||[]).push(x.sid)}
    catch(e){console.error('auto',e);await db.collection('meta').doc(doc).update({k:firebase.firestore.FieldValue.arrayRemove(x.key)}).catch(()=>{})}
  }
  for(const[text,ids]of Object.entries(push))for(let i=0;i<ids.length;i+=100)await notify(ids.slice(i,i+100),title,text.slice(0,200));
  return n;
}
// once per rotation, and again only if the excess grows
async function absCheck(month){
  const active=activeOnly(),lo=active.flatMap(s=>(s.rotations||[]).filter(r=>r.start&&r.end&&r.start<=month+'-31'&&r.end>=month+'-01').map(r=>r.start)).concat(month+'-01').sort()[0];
  const[mon,daily]=await Promise.all([all(db.collection('absences').where('month','>=',lo.slice(0,7)).where('month','<=',month)),all(db.collection('absences').where('date','>=',lo).where('date','<=',month+'-31'))]);
  return sendAuto('auto_abs','تنبيه غياب',absOver(active,month,mon,daily).map(o=>({key:o.s.id+'_'+o.label+'_'+o.excess,sid:o.s.id,text:'تنبيه: غيابك في '+o.label+' وصل '+(o.am+o.duty)+' أيام، والحد المسموح '+o.limit+'. برجاء مراجعة الإدارة.'})));
}
// right after the admin saves any absence (does not delay the save)
function absNow(){
  setTimeout(async()=>{try{let n=0;for(const m of[addMonth(thisMonth(),-1),thisMonth()])n+=await absCheck(m);if(n)alert('اتبعت تنبيه غياب لـ '+n+' ✓')}catch(e){console.error('abs',e)}},500);
}
async function autoMessages(){
  await syncTime(auth.currentUser.uid).catch(()=>{});
  const day=today(),month=thisMonth(),active=activeOnly();let n=0;
  // 1) unpaid: first week of the month; students waiting for a receipt approval are skipped
  if(+day.slice(8)<=7){const waiting=new Set(R.map(r=>r.sid));
    n+=await sendAuto('auto_pay_'+month,'تذكير بالسداد',unpaid(month).filter(s=>!waiting.has(s.id)).map(s=>({key:s.id,sid:s.id,text:'تذكير: لم يتم تسجيل إيصال شهر '+month+'. نرجو السداد وإرسال الإيصال من البرنامج.'})))}
  // 2) a rotation that started during the last 7 days
  const from=new Date(Date.parse(day)-6*864e5).toISOString().slice(0,10);
  n+=await sendAuto('auto_rot','روتيشن جديد',active.flatMap(s=>(s.rotations||[]).filter(r=>r.start>=from&&r.start<=day).map(r=>({key:s.id+'_'+r.start,sid:s.id,text:'بدأ روتيشن '+r.name+' من '+dmy(r.start)+' إلى '+dmy(r.end)+'. بالتوفيق.'}))));
  // 3) absence over the limit
  n+=await absCheck(month);
  if(n)alert('اتبعتت '+n+' رسالة تلقائية لأطباء الامتياز ✓');
}

/* ---------- restore from a backup file: never deletes anything ---------- */
function restoreBackup(){
  const inp=document.createElement('input');inp.type='file';inp.accept='.json';
  inp.onchange=async()=>{
    try{
      const data=JSON.parse(await inp.files[0].text());
      if(!Array.isArray(data.students))throw new Error('ده مش ملف نسخة احتياطية.');
      const fp=prompt('لاسترجاع طبيب واحد اكتب رقم بصمته. ولاسترجاع كل المحذوف سيبها فاضية:','');if(fp===null)return;
      let only=null;
      if(fp.trim()){const s=data.students.find(x=>digits(x.fp)===digits(fp));if(!s)throw new Error('البصمة دي مش في النسخة.');only=s.id}
      const revive=v=>Array.isArray(v)?v.map(revive):v&&typeof v==='object'?('seconds'in v&&'nanoseconds'in v?new firebase.firestore.Timestamp(v.seconds,v.nanoseconds):Object.fromEntries(Object.entries(v).map(([k,x])=>[k,revive(x)]))):v;
      const ops=[],count={},linked=new Set((await all(db.collection('logins'))).map(l=>l.sid));
      for(const c of['students','notes','duties','absences','fellows','fellowDuties','fellowAbsences','fellowNotes','passed','logins','fpmap','meta']){
        const have=new Set((await all(db.collection(c))).map(d=>d.id));
        for(const{id,...d}of data[c]||[]){
          if(have.has(id))continue;
          if(only){const owner=c==='students'||c==='notes'?id:c==='fpmap'?null:d.sid;
            if(c==='fpmap'){if(id!==data.students.find(s=>s.id===only).loginFp)continue}else if(owner!==only)continue}
          // never bring back an old account for a student who already has a newer one
          if(c==='logins'&&linked.has(d.sid))continue;
          ops.push([db.collection(c).doc(id),revive(d)]);count[c]=(count[c]||0)+1;
        }
      }
      // the rest of the backup; written separately so a refusal here never stops the main restore
      const extra={};
      const paid=r=>{const s=S.find(x=>x.id===r.sid)||data.students.find(x=>x.id===r.sid);return Array.from({length:r.n||1},(_,i)=>addMonth(r.month,i)).every(m=>s?.pays?.[m])};
      const phones=new Set(S.flatMap(s=>[s.phone,...(s.extraPhones||[])]));
      for(const c of['requests','registrations','messages','announcements','swaps']){
        const have=new Set((await all(db.collection(c))).map(d=>d.id));
        for(const{id,...d}of data[c]||[]){
          if(have.has(id)||(only&&d.sid!==only))continue;
          // handled requests are deleted on purpose: do not bring them back
          if(c==='requests'&&d.status==='pending'&&paid(d))continue;
          if(c==='registrations'&&phones.has(d.phone))continue;
          (extra[c]=extra[c]||[]).push([db.collection(c).doc(id),revive(d)]);count[c]=(count[c]||0)+1;
        }
      }
      if(!ops.length&&!Object.keys(extra).length)return alert('مفيش حاجة محذوفة تسترجع.');
      const AR={students:'أطباء',notes:'ملاحظات',duties:'نبطشيات',absences:'غياب',logins:'حسابات',fpmap:'يوزرات',meta:'إعدادات',requests:'طلبات إيصالات',registrations:'طلبات تسجيل',messages:'رسائل',announcements:'تعليمات',audit:'سجل التعديلات',swaps:'طلبات تبديل',fellows:'متدربي الزمالة',fellowDuties:'جداول الزمالة',fellowAbsences:'غياب الزمالة',fellowNotes:'ملاحظات الزمالة',passed:'اجتياز الروتيشنات'};
      if(!confirm('هيرجع:\n'+Object.entries(count).map(([c,n])=>AR[c]+': '+n).join('\n')+'\n\nأي حاجة مسحتها بعد تاريخ النسخة (غياب، نبطشية، رسالة، طلب) ممكن ترجع. تكمل؟'))return;
      for(let i=0;i<ops.length;i+=400){const b=db.batch();ops.slice(i,i+400).forEach(([r,d])=>b.set(r,d));await b.commit()}
      const failed=[];
      for(const[c,list]of Object.entries(extra))try{for(let i=0;i<list.length;i+=400){const b=db.batch();list.slice(i,i+400).forEach(([r,d])=>b.set(r,d));await b.commit()}}catch(x){console.error(c,x);failed.push(AR[c])}
      alert('تم الاسترجاع ✓'+(failed.length?'\nمرجعش (السيرفر رفض): '+failed.join('، '):''));location.reload();
    }catch(x){console.error(x);alert('الاسترجاع وقف: '+(x.code||x.message))}
  };
  inp.click();
}

/* ---------- Egyptian Fellowship: separate collections, intern data is never touched ---------- */
// ids start with f_ ; the user name is z + fingerprint so it can never collide with an intern's
const isFellow=sid=>String(sid||'').startsWith('f_');
const FDT=[['day','يوم عمل'],['mid','ميد 1م–7م'],['overnight','مبيت 7م–8ص']];
const fdName=t=>(FDT.find(x=>x[0]===t)||[,''])[1];
const fEnd=(start,n)=>start&&n>0?endOf(start,n):'';
const byDate=(a,b)=>a.date.localeCompare(b.date);
// totals per month: a saved monthly number replaces that month's dated records
const absTotals=a=>{const m={};a.filter(x=>x.date).forEach(x=>{const k=x.date.slice(0,7);(m[k]=m[k]||{am:0,duty:0})[x.kind==='duty'?'duty':'am']++});
  a.filter(x=>x.monthly).forEach(x=>m[x.month]={am:+x.am||0,duty:+x.duty||0});const t=k=>Object.values(m).reduce((n,v)=>n+v[k],0);
  return'<p><b>الإجمالي: صباحي '+t('am')+' · نبطشيات '+t('duty')+'</b></p>'};

/* ---------- nobody is registered twice ---------- */
const nameKey=v=>normAr(v).replace(/\s+/g,'').toLowerCase();
// returns the record that is already registered as the same person, and what matched
function findTwin(list,me,old){
  const others=list.filter(x=>x.id!==me.id);
  for(const[k,l] of[['nid','الرقم القومي'],['fno','رقم الزمالة'],['fp','رقم البصمة']]){const x=me[k]&&others.find(x=>x[k]===me[k]);if(x)return{x,why:l,hard:true}}
  // names and mobiles are compared only for a new record or a changed value, so old entries stay editable
  if(me.name&&(!old||nameKey(old.name)!==nameKey(me.name))){const x=others.find(x=>nameKey(x.name)===nameKey(me.name));if(x)return{x,why:'الاسم',hard:!(me.nid&&x.nid&&me.nid!==x.nid)}}
  if(me.phone&&(!old||old.phone!==me.phone)){const x=others.find(x=>[x.phone,...(x.extraPhones||[])].includes(me.phone));if(x)return{x,why:'الموبايل',hard:false}}
  return null;
}
// true = stop here (the existing page was opened, or the entry may not be saved)
async function twinStop(t,open){
  if(!t)return false;
  if(confirm('⚠️ الطبيب ده متسجل قبل كده\n'+t.x.name+'\nنفس '+t.why+'.\n\nموافق = افتح صفحته')){DIRTY=false;await open(t.x);return true}
  if(t.hard){alert('مينفعش يتسجل مرتين.');return true}
  return !confirm('لو ده طبيب تاني فعلًا، تحفظه؟');
}
async function fellowsPage(){
  track('fel',fellowsPage);
  const F=(await all(db.collection('fellows'))).sort((a,b)=>(a.dept||'').localeCompare(b.dept||'','ar')||(a.name||'').localeCompare(b.name||'','ar'));
  const depts=[...new Set(F.map(f=>f.dept).filter(Boolean))];
  page('fel',()=>card('متدربي الزمالة المصرية',`<div class="row noprint">${btn('＋ متدرب زمالة جديد',()=>fellowEdit(null),'p')}<input id="fq" placeholder="اسم أو بصمة أو موبايل أو رقم زمالة"><select id="fdp">${opts([['','كل الأقسام'],...depts],'')}</select></div><div id="flst"></div>`));
  const show=()=>{const q=digits($('fq').value),d=$('fdp').value;
    const l=F.filter(f=>(!d||f.dept===d)&&(!q||(f.name+' '+f.fp+' '+f.phone+' '+(f.fno||'')+' '+(f.nid||'')).includes(q)));
    $('flst').innerHTML='<p>العدد: '+l.length+'</p>'+table(['الاسم','رقم الزمالة','البصمة','القسم','المدرب','البداية','النهاية',''],l.map(f=>[esc(f.name)+(f.suspended?' <span class="warn">(موقوف)</span>':''),esc(f.fno||''),esc(f.fp),esc(f.dept),esc(f.trainer),dmy(f.start),dmy(f.end),btn('فتح',()=>fellowEdit(f.id))]))};
  $('fq').oninput=show;$('fdp').onchange=show;show();
}

async function makeFellowAccount(f){
  if(!canEdit('fel')){alert(DENIED);return}
  const fp=String(f.fp||'').replace(/\//g,'');
  if(!fp){alert('اكتب رقم البصمة واحفظ الأول.');return}
  const email='f'+rand(14)+'@interns.app',pw=rand(8),user='z'+fp;
  const cred=await auth2.createUserWithEmailAndPassword(email,pw);await auth2.signOut();
  if(f.loginFp)await removeLogin(f);
  f.loginFp=user;
  const{id,...d}=f;
  await Promise.all([db.collection('logins').doc(cred.user.uid).set({sid:id,must:true,suspended:!!f.suspended}),db.collection('fpmap').doc(user).set({email}),db.collection('fellows').doc(id).set(d)]);
  return'اليوزر: '+user+'\nكلمة السر المؤقتة: '+pw;
}

async function fellowEdit(id){
  const f=(id&&await one('fellows',id))||{id:'f_'+Date.now(),name:'',fno:'',nid:'',fp:'',phone:'',dept:'',trainer:'',start:'',months:12,end:'',suspended:false};
  const isNew=!id,redo=()=>fellowEdit(f.id);
  track('editf:'+f.id,isNew?()=>fellowEdit(null):redo);
  let notes='',abs=[];
  if(!isNew){notes=(await one('fellowNotes',f.id))?.text||'';abs=await all(db.collection('fellowAbsences').where('sid','==',f.id))}
  const before=isNew?null:{name:f.name,phone:f.phone};
  const read=()=>{f.fno=digits($('e_fno').value);f.nid=digits($('e_nid').value);f.name=$('e_name').value.trim();f.fp=digits($('e_fp').value);f.phone=digits($('e_phone').value);f.dept=$('e_dept').value.trim();f.trainer=$('e_trainer').value.trim();f.start=$('e_start').value;f.months=+$('e_months').value||0;f.end=fEnd(f.start,f.months)};
  const checkTwin=async()=>twinStop(findTwin(await all(db.collection('fellows')),f,before),async x=>{if(isNew)NAV.pop();await fellowEdit(x.id)});
  const save=async()=>{
    read();
    if(!f.name)return alert('اكتب الاسم.');
    if(!f.dept)return alert('اكتب القسم.');
    if(!Number.isInteger(f.months)||f.months<1||f.months>60)return alert('المدة بالشهور من 1 إلى 60.');
    if(f.nid&&!/^\d{14}$/.test(f.nid)&&!confirm('الرقم القومي المفروض 14 رقم. تحفظه كده؟'))return;
    if(await checkTwin())return;
    const{id:fid,...d}=f;
    await db.collection('fellows').doc(fid).set(d);
    audit(isNew?'إضافة متدرب زمالة':'تعديل متدرب زمالة',f,f.dept);
    DIRTY=false;alert('تم الحفظ ✓');
    if(isNew){NAV.pop();await fellowEdit(fid)}else await redo();
  };
  const remove=async()=>{
    if(!confirm('حذف '+f.name+' من الزمالة نهائيًا؟'))return;
    await removeLogin(f);
    for(const c of['fellowDuties','fellowAbsences'])for(const x of await all(db.collection(c).where('sid','==',f.id)))await db.collection(c).doc(x.id).delete();
    await db.collection('fellowNotes').doc(f.id).delete();
    await db.collection('fellows').doc(f.id).delete();
    audit('حذف متدرب زمالة',f,f.dept);NAV.pop();await fellowsPage();
  };
  const suspend=async()=>{
    const v=!f.suspended;
    for(const l of await all(db.collection('logins').where('sid','==',f.id)))await db.collection('logins').doc(l.id).update({suspended:v});
    await db.collection('fellows').doc(f.id).update({suspended:v});
    alert(v?'تم إيقاف الحساب ✓':'تم تشغيل الحساب ✓');await redo();
  };
  const account=async()=>{const r=await makeFellowAccount(f);if(r){alert('ابعت البيانات دي للمتدرب:\n'+r);await redo()}};
  const inp=(k,l,v,x='')=>`<label>${l}<input id="e_${k}" value="${esc(v)}" ${x}></label>`;
  page('fel',()=>card(esc(f.name||'متدرب زمالة جديد'),`<div class="row fgrid">${inp('name','الاسم',f.name)}${inp('fno','رقم الزمالة',f.fno||'')}${inp('nid','الرقم القومي',f.nid||'','inputmode="numeric" maxlength="14"')}${inp('fp','رقم البصمة',f.fp)}${inp('phone','الموبايل',f.phone,'type="tel"')}
    ${inp('dept','القسم',f.dept,'list="depts"')}<datalist id="depts">${ROTS.map(n=>`<option value="${esc(n)}">`).join('')}</datalist>${inp('trainer','المدرب',f.trainer)}
    ${inp('start','بداية التدريب',f.start,'type="date"')}${inp('months','المدة (بالشهور)',f.months,'type="number" min="1" max="60"')}</div>
    <p>نهاية التدريب: ${dmy(f.end)||'بتتحسب بعد الحفظ'}</p>
    <div class="row">${btn('حفظ البيانات',save,'p')}${isNew?'':btn(f.loginFp?'إعادة ضبط كلمة السر':'عمل حساب للمتدرب',account)+(f.loginFp?btn(f.suspended?'تشغيل الحساب':'إيقاف الحساب',suspend,f.suspended?'p':'d'):'')+btn('حذف المتدرب',remove,'d')}</div>
    ${f.loginFp?'<p>اليوزر: <b dir="ltr">'+esc(f.loginFp)+'</b></p>':''}`)
    +(isNew?'<p>احفظ البيانات الأول، وبعدها يظهر الجدول والغياب والملاحظات.</p>':
    card('جدول التشغيل',`<label>الشهر<input type="month" id="fm" value="${thisMonth()}"></label><div id="fdbox"></div>`)
    +card('الغياب',`<div class="row noprint"><label>التاريخ<input type="date" id="fad" value="${today()}"></label><select id="fak"><option value="am">صباحي</option><option value="duty">نبطشية</option></select>${btn('تسجيل غياب',async()=>{const date=$('fad').value,kind=$('fak').value;if(!date)return;const ref=db.collection('fellowAbsences').doc(f.id+'_'+date+'_'+kind),had=(await ref.get()).exists;await ref.set({sid:f.id,date,kind});if(!had)await bumpMonth(f.id,date,kind,1,'fellowAbsences');await redo()},'p')}</div>`
      +absTotals(abs)+table(['التاريخ','النوع',''],abs.filter(x=>x.date).sort(byDate).map(x=>[dmy(x.date),x.kind==='duty'?'نبطشية':'صباحي',btn('إلغاء',async()=>{await db.collection('fellowAbsences').doc(x.id).delete();await bumpMonth(f.id,x.date,x.kind,-1,'fellowAbsences');await redo()},'d')])))
    +card('ملاحظات (للأدمن بس)',`<textarea id="fn" rows="4" style="width:100%">${esc(notes)}</textarea>${btn('حفظ الملاحظات',async()=>{await db.collection('fellowNotes').doc(f.id).set({text:$('fn').value});DIRTY=false;alert('تم الحفظ ✓')},'p')}`)));
  $('m').classList.add('stp');
  if(isNew)for(const k of['name','nid','fno','fp','phone'])$('e_'+k).onchange=async()=>{read();const t=findTwin(await all(db.collection('fellows')),f,null);if(t)await twinStop(t,async x=>{NAV.pop();await fellowEdit(x.id)})};
  if(!isNew){$('fm').onchange=()=>{if($('fm').value)fellowSchedule(f.id,$('fm').value)};await fellowSchedule(f.id,thisMonth())}
}

// monthly schedule of one trainee: any number of rows (date + type)
async function fellowSchedule(sid,month){
  const doc=await one('fellowDuties',sid+'_'+month),box=$('fdbox');
  if(!box||$('fm').value!==month)return;
  let rows=(doc?.duties||[]).map(x=>({...x}));
  const read=()=>{rows=rows.map((r,i)=>({date:$('fd'+i).value,type:$('ft'+i).value}))};
  const draw=()=>{
    box.innerHTML=rows.map((r,i)=>`<div class="row"><input type="date" id="fd${i}" value="${esc(r.date)}" min="${month}-01" max="${month}-31"><select id="ft${i}">${opts(FDT,r.type)}</select>${btn('✕',()=>{read();rows.splice(i,1);draw()},'d')}</div>`).join('')
      +`<div class="row">${btn('＋ إضافة يوم',()=>{read();rows.push({date:'',type:'day'});draw()})}${btn('حفظ الجدول',async()=>{
        read();
        if(rows.some(x=>!x.date||x.date.slice(0,7)!==month))return alert('كل التواريخ لازم تكون داخل شهر '+month+'.');
        if(new Set(rows.map(x=>x.date+x.type)).size!==rows.length)return alert('فيه يوم متكرر بنفس النوع.');
        rows.sort(byDate);const ref=db.collection('fellowDuties').doc(sid+'_'+month);
        if(rows.length)await ref.set({sid,month,duties:rows});else await ref.delete();
        DIRTY=false;alert('تم الحفظ ✓');draw()},'p')}</div>`};
  draw();
}

/* ---------- fellow's own view (read only) ---------- */
async function fellowStart(sid,skip){
  const f=await one('fellows',sid);
  if(!f)return loginView('لا توجد بيانات لهذا الحساب.');
  const need=skip?[]:['phone','nid','fno'].filter(k=>!f[k]);
  if(need.length)return dataGate(need,async d=>{await db.collection('fellows').doc(sid).update(d);await fellowStart(sid)},()=>fellowStart(sid,true));
  const go=async tab=>{
    track('tab:'+tab,()=>go(tab));
    shell(f.name,[['home','بياناتي'],['duty','الجدول'],['abs','الغياب']].map(([k,l])=>[k,l,()=>go(k)]),tab);
    const m=$('m');
    if(tab==='home')m.innerHTML=card('الزمالة المصرية',tableNS(['البيان','التفاصيل'],[['الاسم',f.name],['رقم الزمالة',f.fno||''],['الرقم القومي',f.nid||''],['رقم البصمة',f.fp],['القسم',f.dept],['المدرب',f.trainer],['المدة',f.months+' شهر'],['بداية التدريب',dmy(f.start)],['نهاية التدريب',dmy(f.end)]].map(([a,b])=>[a,esc(b)])));
    if(tab==='duty'){
      m.innerHTML=card('جدول التشغيل',`<label>الشهر<input type="month" id="vm" value="${thisMonth()}"></label><div id="vbox"></div>`);
      const load=async()=>{const mo=$('vm').value;if(!mo)return;const d=await one('fellowDuties',sid+'_'+mo);if($('vbox'))$('vbox').innerHTML=table(['التاريخ','النوع'],(d?.duties||[]).map(x=>[dmy(x.date),fdName(x.type)]))};
      $('vm').onchange=load;await load();
    }
    if(tab==='abs'){const a=await all(db.collection('fellowAbsences').where('sid','==',sid));
      m.innerHTML=card('الغياب',absTotals(a)+table(['التاريخ','النوع'],a.filter(x=>x.date).sort(byDate).map(x=>[dmy(x.date),x.kind==='duty'?'نبطشية':'صباحي'])))}
  };
  NAV=[];await go('home');
}

/* ---------- staff users: managed by the two main admins only ---------- */
const PRESETS={viewer:{st:'v',req:'v',abs:'v',rep:'v',reg:'v',fel:'v'},fellow:{fel:'e'}};
const LEVELS=[['','مخفي'],['v','يشوف بس'],['e','يشوف ويعدل']];
const permsText=p=>SECTIONS.filter(([k])=>p?.[k]).map(([k,l])=>l+(p[k]==='e'?' ✏️':' 👁')).join('، ')||'مفيش';
const userOk=u=>/^[^@\/\s]{3,30}$/.test(u)&&/\p{L}/u.test(u)&&!/^z/i.test(u);
async function newStaffLogin(name,data,pw){
  const email='u'+rand(14)+'@interns.app';
  const cred=await auth2.createUserWithEmailAndPassword(email,pw);await auth2.signOut();
  await db.collection('staff').doc(cred.user.uid).set({name,...data});
  await db.collection('fpmap').doc(name).set({email});
}
// users page layout: one "new user" button, type filters, the users table drawn as cards (still a table, so print / Excel keep working)
if(!document.getElementById('upcss')){const st=document.createElement('style');st.id='upcss';st.textContent=`
.up .chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.up .chips button,.up .add{padding:8px 16px;border-radius:10px;border:1px solid #b8c4c8;background:#fff;color:#14262b;font-weight:bold;cursor:pointer}
.up .chips button.on,.up .add{background:#0b7285;border-color:#0b7285;color:#fff}.up .add{width:100%}.up #uq{width:100%;box-sizing:border-box;padding:10px;margin-top:8px;border:1px solid #b8c4c8;border-radius:10px}
.up .ul>.tw>table,.up .ul>.tw>table>tbody{display:block;width:100%}.up .ul>.tw>table>thead{display:none}
.up .ul>.tw>table>tbody>tr{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;border:1px solid #d5e0e3;border-radius:12px;padding:10px;margin-bottom:8px;background:#fff;color:#14262b}
.up .ul>.tw>table>tbody>tr>td{border:0;padding:0;text-align:right}.up .ul>.tw>table>tbody>tr>td.sn{display:none}
.up .ul>.tw>table>tbody>tr>td:nth-child(2){flex:1;font-weight:bold;font-size:16px}
.up .ul>.tw>table>tbody>tr::before{content:attr(data-type);order:0;margin-left:4px;padding:1px 10px;border-radius:12px;background:#e3f2f5;color:#0b7285;font-size:12px}
.up .ul>.tw>table>tbody>tr>td:nth-child(3),.up .ul>.tw>table>tbody>tr>td:nth-child(4){flex-basis:100%}
.up .ul>.tw>table>tbody>tr>td:nth-child(4)>button{margin:4px 0 0 6px}.up .ul>.tw>table>tbody>tr>td:nth-child(4)>button.d{float:left}
@media print{.up .chips,.up .add,.up #uq{display:none}}`;document.head.appendChild(st)}
function decorateUsers(U){
  const m=$('m');m.classList.add('up');
  const [coord,fp,user,list]=m.querySelectorAll(':scope>.c');if(!list)return;
  const forms=[coord,fp,user],chips=(items,pick)=>{const d=document.createElement('div');d.className='chips noprint';
    items.forEach(([label,val])=>{const b=document.createElement('button');b.textContent=label;b.onclick=()=>{[...d.children].forEach(x=>x.classList.toggle('on',x===b));pick(val)};d.append(b)});return d};
  forms.forEach(c=>c.style.display='none');
  const types=chips([['صلاحيات أقسام','perms'],['أدمن كامل','full'],['منسق روتيشن','coord'],['مسئول البصمة','fp']],v=>{
    forms.forEach(c=>c.style.display='none');(v==='coord'?coord:v==='fp'?fp:user).style.display='';
    if($('ufull'))$('ufull').checked=v==='full'});
  types.hidden=true;types.style.display='none';
  const add=document.createElement('button');add.className='add noprint';add.textContent='＋ مستخدم جديد';
  add.onclick=()=>{const open=types.style.display==='none';types.style.display=open?'':'none';if(!open){forms.forEach(c=>c.style.display='none');[...types.children].forEach(x=>x.classList.remove('on'))}};
  list.classList.add('ul');
  const rows=[...list.querySelectorAll(':scope>.tw>table>tbody>tr')],kind=u=>u.full?'أدمن':u.fp?'بصمة':u.rots?'منسق':'أقسام';
  rows.forEach((r,i)=>r.dataset.type=kind(U[i]));
  let type='';const q=document.createElement('input');q.id='uq';q.placeholder='بحث بالاسم';q.className='noprint';
  const filter=()=>rows.forEach((r,i)=>r.style.display=(!type||r.dataset.type===type)&&U[i].name.includes(q.value.trim())?'':'none');
  q.oninput=filter;
  const bar=chips([['','الكل'],['أدمن','أدمن'],['منسق','منسقين'],['بصمة','بصمة'],['أقسام','أقسام']].map(([v,l],i)=>i?[l+' '+U.filter(u=>kind(u)===v).length,v]:['الكل '+U.length,'']),v=>{type=v;filter()});
  bar.firstChild.classList.add('on');
  // the permissions editor opens inside the card of the user being edited
  rows.forEach(r=>r.addEventListener('click',e=>{if(e.target.textContent.trim()==='تعديل الصلاحيات')r.lastElementChild.append($('pedit'))},true));
  m.prepend(add,types,coord,fp,user,q,bar,list);
}
async function usersPage(){
  track('users',usersPage);
  const U=(await all(db.collection('staff'))).sort((a,b)=>a.name.localeCompare(b.name,'ar'));
  const badPw=p=>p.length<6&&(alert('كلمة السر 6 حروف أو أرقام على الأقل.'),true);
  const selects=(pre,p)=>table(['القسم','الصلاحية'],SECTIONS.map(([k,l])=>[l,`<select id="${pre}_${k}">${opts(LEVELS,p[k]||'')}</select>`]));
  const readPerms=pre=>Object.fromEntries(SECTIONS.map(([k])=>[k,$(pre+'_'+k).value]).filter(x=>x[1]));
  const fill=p=>SECTIONS.forEach(([k])=>$('new_'+k).value=p[k]||'');
  // any user can be moved to any type, keeping the same name and password
  const editPerms=u=>{
    const type=u.full?'full':u.rots?'coord':u.fp?'fp':'perms',rl=[...new Set([...RN,...(u.rots||[])])];
    $('pedit').innerHTML=card('صلاحيات '+esc(u.name),`<label>نوع الحساب<select id="et">${opts([['perms','صلاحيات أقسام'],['full','أدمن كامل (تحكم في كل شئ)'],['fp','مسئول البصمة'],['coord','منسق روتيشن']],type)}</select></label><div id="e_perms">${selects('old',u.perms||{})}</div><div id="e_coord"><div class="row">${rl.map((n,i)=>`<label><input type="checkbox" id="er${i}"${(u.rots||[]).includes(n)?' checked':''}> ${esc(n)}</label>`).join('')}</div><p><label><input type="checkbox" id="epass"${u.pass?' checked':''}> <b>يقدر يسجل اجتياز الروتيشن</b></label></p></div>`+btn('حفظ الصلاحيات',async()=>{
      const t=$('et').value,perms=readPerms('old'),rots=rl.filter((n,i)=>$('er'+i).checked);let data;
      if(t==='full'){if(type!=='full'&&!confirm('الأدمن الكامل يقدر يعمل أي حاجة، ويشوف الرسايل، ويضيف ويحذف مستخدمين. تكمل؟'))return;data={full:true}}
      else if(t==='fp')data={fp:true,perms:{abs:'e',fel:'v'}};
      else if(t==='coord'){if(!rots.length)return alert('اختار روتيشن واحد على الأقل.');data={rots,pass:$('epass').checked,must:!!u.rots&&u.must!==false}}
      else{if(!Object.keys(perms).length)return alert('اختار صلاحية لقسم واحد على الأقل.');data={perms}}
      if(u.id===auth.currentUser.uid&&t!=='full'&&!confirm('ده حسابك انت، هتفقد التحكم الكامل. تكمل؟'))return;
      await db.collection('staff').doc(u.id).set({name:u.name,...data});if(t==='coord')await syncRoster(true);DIRTY=false;alert('تم الحفظ ✓\nبتشتغل لما يعمل تحديث للصفحة.');await usersPage()},'p'));
    const show=()=>{$('e_perms').style.display=$('et').value==='perms'?'':'none';$('e_coord').style.display=$('et').value==='coord'?'':'none'};
    $('et').onchange=show;show();$('pedit').scrollIntoView?.()};
  const RN=[...new Set([...ROTS,...S.flatMap(x=>(x.rotations||[]).map(r=>r.name))].filter(n=>n&&!n.includes('/')))];
  page('users',()=>card('منسق روتيشن جديد',`<p>المنسق يشوف أسماء أطباء روتيشنه وموبايلاتهم وبداية ونهاية الروتيشن بس.</p><div class="row"><label>اسم المستخدم<input id="cn"></label><label>كلمة السر<input id="cp"></label></div><div class="row">${RN.map((n,i)=>`<label><input type="checkbox" id="cr${i}"> ${esc(n)}</label>`).join('')}</div><p><label><input type="checkbox" id="cpass"> <b>يقدر يسجل اجتياز الروتيشن</b></label></p>${btn('إضافة المنسق',async()=>{
      const name=digits($('cn').value),pw=$('cp').value,rots=RN.filter((n,i)=>$('cr'+i).checked);
      if(!userOk(name))return alert('الاسم من 3 لـ30 حرف، فيه حرف واحد على الأقل، من غير مسافات أو @ أو /، وميبدأش بحرف z.');
      if(badPw(pw))return;
      if(!rots.length)return alert('اختار روتيشن واحد على الأقل.');
      if(await one('fpmap',name))return alert('الاسم ده مستخدم قبل كده.');
      await newStaffLogin(name,{rots,pass:$('cpass').checked,must:true},pw);await syncRoster(true);alert('اتعمل المنسق ✓\nالاسم: '+name+'\nكلمة السر: '+pw);await usersPage()},'p')}`)+card('مسئول البصمة جديد',`<p>يرفع تقرير البصمة، ويطلع تقارير الصباحي والنبطشيات للامتياز والزمالة.</p><div class="row"><label>اسم المستخدم<input id="pn"></label><label>كلمة السر<input id="pp"></label>${btn('إضافة مسئول البصمة',async()=>{
      const name=digits($('pn').value),pw=$('pp').value;
      if(!userOk(name))return alert('الاسم من 3 لـ30 حرف، فيه حرف واحد على الأقل، من غير مسافات أو @ أو /، وميبدأش بحرف z.');
      if(badPw(pw))return;
      if(await one('fpmap',name))return alert('الاسم ده مستخدم قبل كده.');
      await newStaffLogin(name,{fp:true,perms:{abs:'e',fel:'v'}},pw);alert('اتعمل مسئول البصمة ✓\nالاسم: '+name+'\nكلمة السر: '+pw);await usersPage()},'p')}</div>`)+card('مستخدم جديد',`<div class="row"><label>اسم المستخدم<input id="un"></label><label>كلمة السر<input id="up"></label></div><div class="row">${btn('اختيار: يشوف كل حاجة',()=>fill(PRESETS.viewer))}${btn('اختيار: مسئول الزمالة',()=>fill(PRESETS.fellow))}</div><p><label><input type="checkbox" id="ufull"> <b>أدمن كامل (تحكم في كل حاجة زيي)</b></label></p>${selects('new',{})}${btn('إضافة المستخدم',async()=>{
      const name=digits($('un').value),pw=$('up').value,perms=readPerms('new'),full=$('ufull').checked;
      if(!userOk(name))return alert('الاسم من 3 لـ30 حرف، فيه حرف واحد على الأقل، من غير مسافات أو @ أو /، وميبدأش بحرف z.');
      if(badPw(pw))return;
      if(full&&!confirm('الأدمن الكامل يقدر يعمل أي حاجة، ويشوف الرسايل، ويضيف ويحذف مستخدمين. تكمل؟'))return;
      if(!full&&!Object.keys(perms).length)return alert('اختار صلاحية لقسم واحد على الأقل.');
      if(await one('fpmap',name))return alert('الاسم ده مستخدم قبل كده.');
      await newStaffLogin(name,full?{full:true}:{perms},pw);alert('اتعمل المستخدم ✓\nالاسم: '+name+'\nكلمة السر: '+pw);await usersPage()},'p')}`)
    +card('المستخدمين',table(['الاسم','الصلاحيات',''],U.map(u=>[esc(u.name),u.full?'<b>أدمن كامل</b>':u.fp?'<b>مسئول البصمة</b>':u.rots?'منسق: '+esc(u.rots.join('، '))+(u.pass?' · <b>يسجل اجتياز</b>':''):permsText(u.perms),(u.rots?btn(u.pass?'منع تسجيل الاجتياز':'السماح بتسجيل الاجتياز',async()=>{await db.collection('staff').doc(u.id).update({pass:!u.pass});await usersPage()}):'')+btn('تعديل الصلاحيات',()=>editPerms(u))+btn('تغيير كلمة السر',async()=>{
        const pw=prompt('كلمة السر الجديدة لـ '+u.name+':');if(pw===null||badPw(pw))return;
        await newStaffLogin(u.name,u.full?{full:true}:u.rots?{rots:u.rots,pass:!!u.pass,must:true}:u.fp?{fp:true,perms:u.perms}:{perms:u.perms||{}},pw);await db.collection('staff').doc(u.id).delete();alert('اتغيرت ✓\nكلمة السر: '+pw);await usersPage()})
      +btn('حذف',async()=>{if(!confirm('حذف المستخدم '+u.name+'؟'))return;await db.collection('staff').doc(u.id).delete();await db.collection('fpmap').doc(u.name).delete();await usersPage()},'d')])))+'<div id="pedit"></div>');
  decorateUsers(U);
}
async function fellowStaffStart(){
  NAV=[];STV=null;
  L=await one('meta','lists').catch(()=>null)||{unis:[...UNIS],rots:[...ROTS]};
  await fellowsPage();
}

async function showPassed(s){
  const at=$('m');
  const done=new Set((await all(db.collection('passed').where('sid','==',s.id)).catch(()=>[])).map(x=>x.id));
  if(!at||at!==$('m'))return;
  const state=r=>done.has(passId(s.id,r.start))?'<b>✔ اجتاز</b>':!r.end||r.end>=today()?'لسه مخلصش':'<span class="warn">✘ متسجلش اجتياز</span>';
  at.insertAdjacentHTML('beforeend',card('اجتياز الروتيشنات',table(['الروتيشن','من','إلى','الاجتياز'],(s.rotations||[]).filter(r=>r.start).map(r=>[esc(r.name),dmy(r.start),dmy(r.end),state(r)]))));const sb=at.querySelector(':scope>.savebar');if(sb)at.append(sb);
}

// added departments can be removed; the official ones are fixed. One still used by interns is moved to another first.
async function deptsPage(){
  track('depts',deptsPage);
  const used=n=>S.filter(x=>(x.rotations||[]).some(r=>r.name===n));
  const extra=[...new Set([...(L.rots||[]),...S.flatMap(x=>(x.rotations||[]).map(r=>r.name))])].filter(n=>n&&!ROTS.includes(n));
  const del=(n,i)=>async()=>{
    const who=used(n),to=who.length?$('mv'+i).value:'';
    if(who.length&&!to)return alert('القسم ده عليه '+who.length+' طبيب. اختار القسم اللي يتنقلوا له الأول.');
    if(!confirm(who.length?'هيتغير اسم القسم من "'+n+'" إلى "'+to+'" عند '+who.length+' طبيب، ويتشال من القايمة. تكمل؟':'حذف قسم "'+n+'" من القايمة؟'))return;
    for(const x of who){const c={...x,rotations:x.rotations.map(r=>r.name===n?{...r,name:to}:r)};await saveStudent(c);x.rotations=c.rotations}
    L.rots=L.rots.filter(v=>v!==n);await saveLists();
    if(!n.includes('/'))await db.collection('roster').doc(n).delete().catch(e=>console.error(e));
    RCACHE=null;alert('تم ✓');await deptsPage()};
  page('home',()=>card('أقسام المستشفى',extra.length?'<p>دي الأقسام المضافة على القايمة الأساسية.</p>'+table(['القسم','عدد الأطباء','نقلهم إلى',''],extra.map((n,i)=>[esc(n),used(n).length,used(n).length?`<select id="mv${i}">${opts([['','اختار'],...ROTS],'')}</select>`:'—',btn('حذف',del(n,i),'d')])):'<p>مفيش أقسام مضافة.</p>'));
}

/* ---------- attendance letter (إفادة) for interns of private and ahlia universities ---------- */
const AFF_SIGN=[{t:'شئون الأطباء',n:'أ/ محمود بدوى'},{t:'مدير الإدارة',n:'أ/ سماح قدري'},{t:'مدير عام الخدمات الطبية',n:'أ.د/ فؤاد زناتي'},{t:'المدير التنفيذي',n:'ا.د/ محمد صبرى'},{t:'عميد الكلية',n:'ا.د/ محمد النعمانى'}];
async function affidavit(s){
  const SG=(await one('meta','affSign').catch(()=>null))?.list||AFF_SIGN;
  // finished rotations plus the one he is in now (can be unticked before printing)
  const running=(s.rotations||[]).filter(r=>r.name&&r.start&&r.end&&r.start<=today()&&r.end>today());
  const rows=[...doneRots(s),...running].sort((a,b)=>a.start.localeCompare(b.start)).map(r=>({...r}));
  if(!rows.length)return alert('الطبيب لسه مبدأش أي روتيشن.');
  const d=v=>ARD(v.split('-').map(Number).join('/'));
  const uni=/^(ال)?جامع/.test(s.uni||'')?s.uni:'جامعة '+(s.uni||'');
  let female=s.cert?.gender==='f';
  $('certov')?.remove();
  if(!document.getElementById('certcss')){const st=document.createElement('style');st.id='certcss';st.textContent=CERT_CSS;document.head.appendChild(st)}
  const ov=document.createElement('div');ov.id='certov';
  ov.innerHTML=`<div class="bar"><button id="affp">طباعة</button><button class="x" id="affx">إغلاق</button>
<span class="tl"><select id="affg"><option value="m">طبيب</option><option value="f">طبيبة</option></select></span><span class="tl">مسافة أعلى الصفحة (سم) <input type="number" id="afft" min="0" max="12" step="0.5" value="3"></span>
<button class="x" id="affs">حفظ أسماء التوقيعات</button>
<div class="pn"><b>الأقسام اللي هتظهر (شيل العلامة من اللي مش عاوزه):</b><div class="g">${rows.map((r,i)=>`<span><input type="checkbox" id="affr${i}" checked> ${esc(r.name)}${r.end>today()?' <span class="warn">(شغال فيه حاليًا، لسه مخلصش)</span>':''}</span>`).join('')}</div></div>
<div>أي سطر في الإفادة تقدر تدوس عليه وتعدله قبل الطباعة.</div></div>
<div id="certwrap"><div id="certsheet"><div id="certin"></div></div></div>`;
  document.body.appendChild(ov);
  const wrap=$('certwrap'),sheet=$('certsheet'),inn=$('certin');
  const fit=()=>{const k=Math.min(1,(innerWidth-20)/794);sheet.style.transform='scale('+k+')';wrap.style.width=794*k+'px';wrap.style.height=sheet.offsetHeight*k+'px'};
  const ed=(x,style='',cls='')=>`<div class="${cls}" style="${style}" contenteditable="true">${x}</div>`;
  const draw=()=>{const l=rows.filter((r,i)=>$('affr'+i).checked),f=female;
    const from=l.length?l[0].start:'',to=l.length?l.map(r=>r.end).sort().pop():'';
    inn.innerHTML=ed('السيد الأستاذ الدكتور / عميد '+esc(uni),'font-size:26px','c')+ed('تحية طيبـــــــــــة – وبعـــــــــــــد','margin-bottom:20px','c')
      +ed(`نحيط سيادتكم علما بأن ${f?'السيدة الطبيبة':'السيد الطبيب'}/ ${esc(s.name)} – ${f?'طبيبة':'طبيب'} امتياز طرفكم و${f?'المنتدبة':'المنتدب'} خلال الفترة من ${from?d(from):''} حتى ${to?d(to):''} من ${esc(uni)} بالمستشفيات الجامعية - جامعة المنوفية و تم ${f?'تدريبها':'تدريبه'} بالأقسام الاتية :`,'','par')
      +`<table class="ct"><tr><th>م</th><th>القسم</th><th>من</th><th>الى</th></tr>${l.map((r,i)=>`<tr><td>${ARD(i+1)}</td><td contenteditable="true">${esc(r.name)}</td><td contenteditable="true">${d(r.start)}</td><td contenteditable="true">${d(r.end)}</td></tr>`).join('')}</table>`
      +ed(`- برجاء التكرم باتخاذ اللازم نحو ${f?'السيدة الطبيبة':'السيد الطبيب'}.`,'margin-top:20px')+ed('" و تفضلوا بقبول وافر التحية "','margin:10px 0 40px','c')
      +`<table class="sg"><tr>${SG.map(x=>`<td><div class="sgT" contenteditable="true">${esc(x.t)}</div></td>`).join('')}</tr><tr>${SG.map(x=>`<td><div class="sgN" contenteditable="true" style="margin-top:34px">${esc(x.n)}</div></td>`).join('')}</tr></table>`;
    fit()};
  const look=()=>{sheet.style.paddingTop=(+$('afft').value||0)+'cm';fit()};
  $('affg').value=female?'f':'m';$('affg').onchange=()=>{female=$('affg').value==='f';draw()};
  rows.forEach((r,i)=>$('affr'+i).onchange=draw);$('afft').oninput=look;draw();look();
  window.onresize=fit;
  $('affp').onclick=()=>print();
  $('affx').onclick=()=>{ov.remove();window.onresize=null};
  $('affs').onclick=async()=>{const t=[...ov.querySelectorAll('.sgT')],n=[...ov.querySelectorAll('.sgN')];
    await db.collection('meta').doc('affSign').set({list:t.map((x,i)=>({t:x.textContent.trim(),n:n[i].textContent.trim()}))});alert('اتحفظت أسماء التوقيعات ✓')};
}

async function papersPage(q0=''){
  track('papers',()=>papersPage($('pq')?.value||q0));
  page('home',()=>card('شهادات وإفادات',`<div class="row noprint"><label>ابحث عن الطبيب<input id="pq" placeholder="اسم أو رقم بصمة أو موبايل" value="${esc(q0)}"></label></div><div id="plst"></div>`));
  const show=()=>{const q=digits($('pq').value);
    if(q.length<2){$('plst').innerHTML='<p>اكتب حرفين أو أكتر من الاسم أو رقم البصمة.</p>';return}
    const l=S.filter(s=>(s.name+' '+s.fp+' '+s.phone).includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'ar'));
    $('plst').innerHTML='<p>النتايج: '+l.length+(l.length>20?' (المعروض أول 20، اكتب أكتر)':'')+'</p>'+table(['الاسم','البصمة','الجامعة','نهاية الامتياز','الروتيشنات اللي خلصها',''],l.slice(0,20).map(s=>{
      const letter=['private','ahlia'].includes(catOf(s.uni));
      return[esc(s.name),esc(s.fp),esc(s.uni),dmy(s.end),doneRots(s).map(r=>esc(r.name)).join('، ')||'—',
        (certUni(s)?btn('شهادة',()=>certificate(s),'p'):'')+(letter?btn('إفادة',()=>affidavit(s),'p'):'')+(catOf(s.uni)==='gov'?btn('إفادة انتظام شهرية',()=>regularity(s),'p'):'')||'مفيش نموذج لجامعته']}))};
  $('pq').oninput=show;show();
}

/* ---------- monthly regularity letter for government universities: every absence day counts as a day and a half, the fraction is dropped ---------- */
const ABS_FACTOR=1.5;
const daysText=v=>{const n=Math.floor(v),h=v-n?' ونصف':'';return n===0?(h?'نصف يوم':'0 يوم'):n===1?(h?'يوم ونصف':'يوم واحد'):n===2?(h?'يومين ونصف':'يومين'):ARD(n)+(n<=10?' أيام':' يوم')+h};
async function regularity(s){
  const sg=(await one('meta','affSign').catch(()=>null))?.list||AFF_SIGN;
  const SG=sg.filter(x=>!/عميد/.test(x.t));
  const ab=await all(db.collection('absences').where('sid','==',s.id));
  const d=v=>ARD(v.split('-').map(Number).join('/'));
  const uni=/^(ال)?جامع/.test(s.uni||'')?s.uni:'جامعة '+(s.uni||'');
  const prev=(()=>{const[y,m]=thisMonth().split('-').map(Number);return new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7)})();
  $('certov')?.remove();
  if(!document.getElementById('certcss')){const st=document.createElement('style');st.id='certcss';st.textContent=CERT_CSS;document.head.appendChild(st)}
  const ov=document.createElement('div');ov.id='certov';
  ov.innerHTML=`<div class="bar"><button id="rgp">طباعة</button><button class="x" id="rgx">إغلاق</button>
<span class="tl">الشهر <input type="month" id="rgm" value="${prev}"></span><span class="tl"><select id="rgg"><option value="m">طبيب</option><option value="f">طبيبة</option></select></span><span class="tl">أيام الغياب المسجلة <input type="number" id="rga" min="0" max="31" step="1"></span><span class="tl">مسافة أعلى الصفحة (سم) <input type="number" id="rgt" min="0" max="12" step="0.5" value="3"></span>
<div class="pn" id="rgi"></div><div>أي سطر في الإفادة تقدر تدوس عليه وتعدله قبل الطباعة.</div></div>
<div id="certwrap"><div id="certsheet"><div id="certin"></div></div></div>`;
  document.body.appendChild(ov);
  const wrap=$('certwrap'),sheet=$('certsheet'),inn=$('certin');
  const fit=()=>{const k=Math.min(1,(innerWidth-20)/794);sheet.style.transform='scale('+k+')';wrap.style.width=794*k+'px';wrap.style.height=sheet.offsetHeight*k+'px'};
  const ed=(x,style='',cls='')=>`<div class="${cls}" style="${style}" contenteditable="true">${x}</div>`;
  const range=()=>{const m=$('rgm').value;if(!m)return null;let a=m+'-01',b=new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7),0)).toISOString().slice(0,10);if(s.start&&s.start>a)a=s.start;if(s.end&&s.end<b)b=s.end;return a<=b?{m,a,b}:null};
  // a monthly total, when one was entered, replaces the daily records
  const recorded=r=>{const mt=ab.find(x=>x.monthly&&x.month===r.m);return mt?(+mt.am||0)+(+mt.duty||0):ab.filter(x=>!x.monthly&&x.date>=r.a&&x.date<=r.b).length};
  const draw=()=>{const r=range(),f=$('rgg').value==='f';
    if(!r){inn.innerHTML='';$('rgi').innerHTML='<span class="warn">الشهر ده بره فترة تدريب الطبيب.</span>';return fit()}
    const rots=[...new Set((s.rotations||[]).filter(x=>x.start&&x.end&&x.start<=r.b&&x.end>=r.a).sort((a,b)=>a.start.localeCompare(b.start)).map(x=>x.name))];
    const n=Math.max(0,+$('rga').value||0),v=Math.floor(n*ABS_FACTOR);   // the half day is dropped from the total
    $('rgi').innerHTML=`المسجل: ${n} يوم · المحسوب في الإفادة (اليوم بيوم ونصف، والكسر بيتشال): <b>${v}</b>`+(r.b>today()?' · <span class="warn">الشهر لسه مخلصش</span>':'')+(rots.length?'':' · <span class="warn">مفيش روتيشن مسجل للشهر ده</span>');
    const abs=n?`${f?'وتغيبت':'وتغيب'} ${daysText(v)} فقط خلال فترة التدريب .`:`${f?'ولم تتغيب':'ولم يتغيب'} خلال فترة التدريب .`;
    inn.innerHTML=ed('السيد الأستاذ الدكتور / المدير التنفيذي بمستشفيات '+esc(uni),'font-size:25px','c')+ed('تحية طيبـــــــة - وبعـــــــــــد ...','margin-bottom:24px','c')
      +ed(`نتشرف بأن نحيط سيادتكم علما بأن ${f?'الطبيبة':'الطبيب'} / ${esc(s.name)} ${f?'طبيبة بشرية':'طبيب بشرى'} امتياز من طرفكم ${f?'منتظمة':'منتظم'} بالعمل خلال الفترة من ${d(r.a)} وحتى ${d(r.b)} بدورة (${esc(rots.join(' و '))}) ${abs}`,'','par')
      +ed('- برجاء التكرم نحو اتخاذ اللازم.','margin-top:24px')+ed('" و تفضلوا بقبول وافر التحية "','margin:14px 0 40px','c')
      +`<table class="sg"><tr>${SG.map(x=>`<td><div contenteditable="true">${esc(x.t)}</div></td>`).join('')}</tr><tr>${SG.map(x=>`<td><div contenteditable="true" style="margin-top:34px">${esc(x.n)}</div></td>`).join('')}</tr></table>`;
    fit()};
  const month=()=>{const r=range();$('rga').value=r?recorded(r):0;draw()};
  const look=()=>{sheet.style.paddingTop=(+$('rgt').value||0)+'cm';fit()};
  $('rgg').value=s.cert?.gender==='f'?'f':'m';$('rgg').onchange=draw;$('rgm').onchange=month;$('rga').oninput=draw;$('rgt').oninput=look;month();look();
  window.onresize=fit;
  $('rgp').onclick=()=>{if(!range())return alert('اختار شهر داخل فترة التدريب.');print()};
  $('rgx').onclick=()=>{ov.remove();window.onresize=null};
}

async function uniCatsPage(){
  track('unicats',uniCatsPage);
  const U=[...new Set([...UNIS,...(L.unis||[]),...S.map(x=>x.uni)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  page('home',()=>card('تصنيف الجامعات','<p>اختار المجموعة لكل جامعة، وبعدين دوس حفظ.</p>'+table(['الجامعة','عدد الأطباء','المجموعة'],U.map((u,i)=>[esc(u),S.filter(x=>x.uni===u).length,`<select id="uc${i}">${opts(UCATS,catOf(u))}</select>`]))
    +`<div class="row noprint">${btn('حفظ التصنيف',async()=>{const list=U.map((u,i)=>({u,c:$('uc'+i).value}));await db.collection('meta').doc('unicats').set({list});UMAP=list;DIRTY=false;alert('تم الحفظ ✓');home()},'p')}</div>`));
}

/* ---------- rotation coordinators: they read only a small list per rotation (name, mobile, dates), never the students data ---------- */
// rotation passing: id = intern + rotation start; the coordinator may set it in the last 15 days of the rotation only
const passId=(sid,start)=>sid+'_'+start;
const passFrom=end=>{const t=new Date(end+'T12:00:00Z');t.setUTCDate(t.getUTCDate()-14);return t.toISOString().slice(0,10)};
let RCACHE=null,RTIMER=0,RLAST=0;
// duty months copied into the roster: previous, current and next
const rosterMonths=()=>{const[y,m]=thisMonth().split('-').map(Number);return[-1,0,1].map(d=>{const t=new Date(Date.UTC(y,m-1+d,1));return t.toISOString().slice(0,7)})};
const dutyInfo=docs=>{const o={g:{},mid:[],ov:[]};for(const d of docs){o.g[d.month]=d.group||'';for(const x of d.duties||[])(x.type==='mid'?o.mid:o.ov).push(x.date)}o.mid.sort();o.ov.sort();return o};
const rosterRows=()=>{const out={};for(const n of[...ROTS,...S.flatMap(x=>(x.rotations||[]).map(r=>r.name))])if(n&&!n.includes('/'))out[n]=[];
  for(const x of activeOnly())for(const r of x.rotations||[])if(out[r.name]&&r.start&&r.end)out[r.name].push({sid:x.id,name:x.name||'',phone:x.phone||'',uni:x.uni||'',start:r.start,end:r.end});
  for(const l of Object.values(out))l.sort((a,b)=>a.name.localeCompare(b.name,'ar')||a.start.localeCompare(b.start));return out};
const rowsKey=l=>JSON.stringify(l.map(x=>[x.name,x.phone,x.uni||'',x.start,x.end,x.sid||'']));
async function syncRoster(force){
  if(!canEdit('st')||!S.length||(!force&&Date.now()-RLAST<120000))return;
  RLAST=Date.now();
  if(!RCACHE)RCACHE=Object.fromEntries((await all(db.collection('roster'))).map(d=>[d.id,d.ends?rowsKey(d.list||[]):'']));
  for(const[n,list] of Object.entries(rosterRows())){const k=rowsKey(list);if(RCACHE[n]===k)continue;await db.collection('roster').doc(n).set({list,ends:Object.fromEntries(list.map(x=>[passId(x.sid,x.start),x.end]))});RCACHE[n]=k}
}
// manual rebuild: rewrites every list and says what is in them (errors reach the screen)
async function refreshRoster(){
  if(!S.length)return alert('مفيش أطباء محملين.');
  RCACHE={};await syncRoster(true);
  const act=activeOnly(),lines=['اتحدثت قوايم المنسقين ✓','الأطباء النشطين: '+act.length,'من غير اسم جامعة: '+act.filter(x=>!x.uni).length];
  for(const mo of rosterMonths()){const have=new Set((await all(db.collection('duties').where('month','==',mo))).map(d=>d.sid));lines.push('ليهم جدول شهر '+mo+': '+act.filter(x=>have.has(x.id)).length)}
  alert(lines.join('\n'));
}
// also while the program is left open (picks up changes made by interns or other users)
setInterval(()=>{if(auth.currentUser&&ROLE!=='coord'&&isAdminUid(auth.currentUser.uid))syncRoster().catch(e=>console.error('roster',e))},300000);
function queueRoster(){clearTimeout(RTIMER);RTIMER=setTimeout(()=>syncRoster().catch(e=>console.error('roster',e)),3000)}
async function coordStart(st){
  NAV=[];
  await syncTime(auth.currentUser.uid);
  shell('منسق الروتيشن',[],'');
  $('m').innerHTML=card('أطباء الروتيشن',`<div class="row noprint"><label>الروتيشن<select id="co_r">${opts(st.rots,st.rots[0])}</select></label><label>التقرير عن<select id="co_k">${opts([['month','شهر'],['day','يوم معين'],['range','فترة معينة']],'month')}</select></label>
    <label id="co_wm">الشهر<input type="month" id="co_m" value="${thisMonth()}"></label><label id="co_wa">من يوم<input type="date" id="co_a" value="${today()}"></label><label id="co_wb">إلى يوم<input type="date" id="co_b" value="${today()}"></label><label id="co_ws">النوبة<select id="co_s">${opts([['','كل اللي في الروتيشن'],['am','صباحي'],['mid','ميد 1م–7م'],['ov','مبيت 7م–8ص']],'')}</select></label></div><div id="co_l"></div>`)+exportBar();
  let seq=0;
  const load=async()=>{const r=$('co_r').value,k=$('co_k').value,my=++seq;
    $('co_wm').style.display=k==='month'?'':'none';$('co_wa').style.display=k==='month'?'none':'';$('co_wb').style.display=k==='range'?'':'none';
    $('co_ws').style.display=k==='day'?'':'none';
    $('co_wa').firstChild.textContent=k==='day'?'اليوم':'من يوم';
    const m=$('co_m').value,a=k==='month'?m&&m+'-01':$('co_a').value,b=k==='month'?m&&m+'-31':k==='day'?a:$('co_b').value;
    if(!a||!b||a>b){$('co_l').innerHTML='<p class="warn">اختار تاريخ صحيح.</p>';return}
    const[d,passed,duty]=await Promise.all([one('roster',r),all(db.collection('passed').where('rot','==',r)),k==='day'?all(db.collection('duties').where('month','==',a.slice(0,7))):[]]);if(my!==seq||!$('co_l'))return;
    const bySid={};for(const x of duty)bySid[x.sid]=dutyInfo([x]);
    let l=(d?.list||[]).map(x=>({...x,...(bySid[x.sid]||{g:{},mid:[],ov:[]})})).filter(x=>x.start<=b&&x.end>=a),when=k==='month'?'شهر '+m:k==='day'?'يوم '+dmy(a):'من '+dmy(a)+' إلى '+dmy(b),note='';
    const sh=k==='day'?$('co_s').value:'';
    // morning groups: sat = Saturday, Sunday, Monday; tue = Tuesday, Wednesday, Thursday
    const wd=new Date(a+'T12:00:00').getDay(),grp=[6,0,1].includes(wd)?'sat':[2,3,4].includes(wd)?'tue':'';
    const isOn={am:x=>grp&&x.g?.[a.slice(0,7)]===grp,mid:x=>(x.mid||[]).includes(a),ov:x=>(x.ov||[]).includes(a)};
    const shifts=x=>[['am','صباحي'],['mid','ميد'],['ov','مبيت']].filter(([t])=>isOn[t](x)).map(t=>t[1]).join(' + ')||(x.g?.[a.slice(0,7)]?'—':'مفيش جدول');
    if(sh){
      const none=l.filter(x=>!x.g?.[a.slice(0,7)]);l=l.filter(isOn[sh]);when+=' · '+{am:'صباحي',mid:'ميد',ov:'مبيت'}[sh];
      if(none.length)note='<p class="warn">فيه '+none.length+' ملهمش جدول مسجل للشهر ده، ومش داخلين في التقرير: '+none.map(x=>esc(x.name)).join('، ')+'</p>';
    }
    const day=k==='day',done=new Set(passed.map(x=>x.id)),now=today();
    const passCell=x=>{const id=passId(x.sid,x.start),open=now>=passFrom(x.end)&&now<=x.end,can=!!st.pass,ref=db.collection('passed').doc(id);
      if(done.has(id))return'<b>✔ اجتاز</b>'+(can&&open?' '+btn('إلغاء',async()=>{if(!confirm('إلغاء اجتياز '+x.name+'؟'))return;await ref.delete();await load()},'d'):'');
      if(!can)return'—';
      if(open)return btn('تسجيل اجتياز',async()=>{if(!confirm('تأكيد إن '+x.name+' اجتاز الروتيشن؟'))return;await ref.set({sid:x.sid,rot:r,start:x.start,end:x.end});await load()},'p');
      return now<passFrom(x.end)?'يفتح يوم '+dmy(passFrom(x.end)):'انتهت مدة التسجيل'};
    $('co_l').innerHTML='<p><b>'+esc(r)+' · '+when+' · العدد: '+l.length+'</b></p>'+note+table(['الاسم','الموبايل','الجامعة',...(day?['النوبة']:[]),'بداية الروتيشن','نهاية الروتيشن','الاجتياز'],l.map(x=>[esc(x.name),esc(x.phone),esc(x.uni||''),...(day?[shifts(x)]:[]),dmy(x.start),dmy(x.end),passCell(x)]))};
  ['co_r','co_k','co_m','co_a','co_b','co_s'].forEach(x=>$(x).onchange=load);await load();
}

/* ---------- fingerprint officer: upload the report, and print who is scheduled (morning / night shifts) ---------- */
async function fpPage(){
  track('fpup',fpPage);
  page('abs',()=>card('رفع تقرير البصمة',`<div class="fsteps noprint"><div><b>1</b><br>اختار ملف Excel</div><div><b>2</b><br>حدد الفترة واحسب الغياب</div><div><b>3</b><br>راجع النتيجة واحفظ</div></div><label class="fdrop"><span>📄</span>دوس هنا واختار تقرير البصمة (Excel)<input type="file" id="fpf" accept=".xlsx,.xls"></label><p>البرنامج بيحسب غياب أطباء الامتياز والزمالة من جدول كل واحد.</p><div id="fpbox"></div>`));
  $('fpf').onchange=e=>{const f=e.target.files[0];if(!f)return;if(!/\.xlsx?$/i.test(f.name))return alert('ارفع ملف Excel بس (xlsx أو xls).');fpStart(f)};
}
// the fingerprint officer's list of interns by status: names, fingerprint numbers and training dates
async function fpInterns(st='active'){
  track('fpint',()=>fpInterns(st));
  S=await all(db.collection('students'));
  const list=S.filter(x=>st==='all'||stOf(x)===st).sort((a,b)=>(a.name||'').localeCompare(b.name||'','ar'));
  const label=st==='all'?'كل الأطباء':STATUS.find(x=>x[0]===st)[1];
  const many=k=>S.filter(x=>k==='all'||stOf(x)===k).length;
  page('rep',()=>card('تقارير الأطباء',`<div class="fchips noprint">${[['active','النشطين'],['dropped','المنقطعين'],['evacuated','الإخلاءات'],['seconded','المنتدبين'],['all','الكل']].map(([k,l])=>btn(l+' ('+many(k)+')',()=>fpInterns(k),k===st?'p':'')).join('')}</div><div class="fbar noprint"><label>بحث بالاسم أو البصمة<input id="fq2" placeholder="اكتب اسم أو رقم"></label></div><p class="ftitle"><b>${label} · العدد: ${list.length}</b></p><div id="fitbl" class="cards">`
    +table(['الاسم','رقم البصمة','الحالة','بداية التدريب','نهاية التدريب'],list.map(x=>[esc(x.name),esc(x.fp),stName(x),dmy(x.start),dmy(x.end)]))+'</div>'+exportBar()));
  labelCells($('fitbl'));
  $('fq2').oninput=()=>{const q=digits($('fq2').value);document.querySelectorAll('#fitbl tbody tr').forEach(tr=>tr.style.display=!q||tr.textContent.includes(q)?'':'none')};
}
/* ---------- fingerprint officer screens ---------- */
const FP_CSS=`
body.fpo .wrap{max-width:1150px}
body.adm.fpo nav button:nth-child(1)::before{content:"📤"}
body.adm.fpo nav button:nth-child(2)::before{content:"📋"}
body.adm.fpo nav button:nth-child(3)::before{content:"👥"}
body.fpo .c{box-shadow:0 2px 10px #6d28d912}
body.fpo .c h2{font-size:19px;border-bottom:2px solid var(--tint);padding-bottom:8px}
.fbar{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;background:var(--zebra);border:1px solid var(--line);border-radius:14px;padding:4px 12px 12px}
.fstats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:12px 0}
.fstats>div{border-radius:14px;padding:8px 12px;background:#ede9fe;color:#4c1d95;font-size:13px}
.fstats b{display:block;font-size:24px;line-height:1.3}
.fstats>div:nth-child(2){background:#fef3c7;color:#78350f}
.fstats>div:nth-child(3){background:#fee2e2;color:#991b1b}
.fstats>div:nth-child(4){background:#dbeafe;color:#1e3a8a}
.fchips{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 12px}
.fchips button{border-radius:20px}
.ftitle{font-size:15px;margin:4px 0 8px}
body.fpo th{background:var(--pri);color:#fff}
body.fpo th,body.fpo td{text-align:center}
body.fpo td.nm,body.fpo th.nm{text-align:right;font-weight:700}
body.fpo .ae{text-align:center;font-weight:700;font-size:16px;padding:6px}
body.fpo .ae.has{background:#fee2e2;border-color:#fca5a5;color:#991b1b}
.fsave{position:sticky;bottom:10px;z-index:5;background:#fff;border:1px solid var(--line);border-radius:14px;padding:8px;margin:10px 0;box-shadow:0 3px 14px #0002;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;color:var(--mut)}
.fdrop{display:block;text-align:center;border:2px dashed var(--pri);border-radius:18px;background:var(--zebra);padding:26px 14px;margin:12px 0;cursor:pointer;color:var(--pri);font-size:16px;font-weight:700}
.fdrop span{display:block;font-size:40px}
.fdrop input{display:block;margin:12px auto 0;font-weight:400}
.fsteps{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:10px 0}
.fsteps>div{background:var(--tint);border-radius:14px;padding:10px;text-align:center;font-size:14px}
.fsteps b{display:inline-block;width:28px;height:28px;line-height:28px;border-radius:50%;background:var(--pri);color:#fff;margin-bottom:4px}
@media (max-width:700px){
  body.fpo #backBtn{bottom:88px!important}
  body.fpo .fsave{bottom:88px;background:none;border:0;box-shadow:none;padding:0;justify-content:flex-start;pointer-events:none}
  body.fpo .fsave span{display:none}
  body.fpo .fsave button{pointer-events:auto;box-shadow:0 3px 12px #0004}
  body.fpo .cards .tw{border:0;overflow:visible}
  body.fpo .cards table,body.fpo .cards tbody,body.fpo .cards tr,body.fpo .cards td{display:block;width:auto!important}
  body.fpo .cards table{background:none}
  body.fpo .cards tr:first-child:has(th){display:none}
  body.fpo .cards tr{border:1px solid var(--line);border-radius:14px;margin-bottom:10px;overflow:hidden;background:#fff}
  body.fpo .cards td{display:flex;justify-content:space-between;align-items:center;gap:10px;text-align:left;border-top:1px solid var(--line);background:#fff!important;padding:7px 12px}
  body.fpo .cards td::before{content:attr(data-l);color:var(--mut);font-size:12px;text-align:right;white-space:nowrap}
  body.fpo .cards td.sn{display:none!important}
  body.fpo .cards td.nm{background:var(--tint)!important;border-top:0;justify-content:flex-start;font-size:16px}
  body.fpo .cards td.nm::before{content:none}
}
@media print{
  body.fpo th{background:#eee!important;color:#000}
  body.fpo .ae{border:0;background:none!important;color:#000;width:auto!important}
  .fstats,.fsteps,.fchips{display:none}
}`;
function officerLook(){
  if(!document.getElementById('fpcss')){const st=document.createElement('style');st.id='fpcss';st.textContent=FP_CSS;document.head.appendChild(st)}
  document.body.classList.add('fpo');
  const h=document.querySelector('header b');if(h)h.textContent='مسئول البصمة';
}
// column names on every cell (the phone layout shows each row as a card) and the name column highlighted
function labelCells(box){
  const t=box&&box.querySelector('table');if(!t)return;
  const heads=[...t.rows[0].cells].map(c=>c.textContent.trim()),name=heads.indexOf('الاسم');
  [...t.rows].forEach(tr=>[...tr.cells].forEach((c,i)=>{c.dataset.l=heads[i];if(i===name)c.classList.add('nm')}));
}
let ABSN=0;   // officer edits the admin has not looked at yet
async function fpReport(kind='intern',month=thisMonth()){
  track('fprep',()=>fpReport(kind,month));
  const[y,m]=month.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate();
  const dates=Array.from({length:last},(_,i)=>month+'-'+pad(i+1));
  const dayList=a=>a.length?a.map(d=>+d.slice(8)).join('، '):'—';
  const coll=kind==='intern'?'absences':'fellowAbsences',absent={},typed={};
  for(const t of await all(db.collection(coll).where('month','==',month)))if(t.monthly)typed[t.sid]=t;
  for(const a of await all(db.collection(kind==='intern'?'absences':'fellowAbsences').where('date','>=',dates[0]).where('date','<=',dates[last-1])))(absent[a.sid]=absent[a.sid]||{am:new Set(),duty:new Set()})[a.kind==='duty'?'duty':'am'].add(a.date);
  const count=set=>set&&set.size?set.size+' ('+dayList([...set].sort())+')':'0';
  const WDN=['أحد','اثنين','ثلاثاء','أربعاء','خميس','جمعة','سبت'];
  const wdays=nums=>[...new Set(nums)].sort((a,b)=>(a+1)%7-(b+1)%7).map(n=>WDN[n]).join('، ')||'—';
  const typing=!!PERMS.fp&&ROLE==='staff',who={};
  // a saved monthly number wins over the dated records
  const num=(sid,k)=>typed[sid]?+typed[sid][k]||0:absent[sid]?.[k].size||0;
  const field=(sid,k)=>{const n=num(sid,k),set=absent[sid]?.[k],days=set?.size===n&&n?' ('+dayList([...set].sort())+')':'';
    return typing?`<input class="ae" type="number" min="0" max="${last}" step="1" inputmode="numeric" data-sid="${esc(sid)}" data-k="${k}" value="${n}" style="width:80px"><br><small class="noprint">${days}</small>`:n+days};
  const split=(sid,days,group)=>[wdays(group?AM_DAYS[group]||[]:days.map(d=>new Date(d+'T12:00:00').getDay())),field(sid,'am')];
  const gone=sid=>field(sid,'duty');
  const HEAD=['أيام الصباحي','غياب صباحي','النوبتجيات بالجدول','غياب النوبتجيات'],NONE='<span class="warn">مفيش جدول</span>';
  const nights=d=>(d?.duties||[]).filter(x=>x.type==='mid'||x.type==='overnight').sort((a,b)=>a.date.localeCompare(b.date)).map(x=>dmy(x.date)+' ('+(x.type==='mid'?'ميد':'مبيت')+')');
  let head,rows,slots=4;
  const cells=d=>{const l=nights(d);return Array.from({length:slots},(_,i)=>l[i]||(!i&&!d?NONE:'—'))};
  const setSlots=D=>{slots=Math.max(4,...D.map(d=>nights(d).length));return[...HEAD.slice(0,2),...Array.from({length:slots},(_,i)=>'نبطشية '+(i+1)),HEAD[3]]};
  if(kind==='intern'){
    const duty={};for(const d of await all(db.collection('duties').where('month','==',month)))duty[d.sid]=d;
    head=['الاسم','رقم البصمة','الروتيشن',...setSlots(Object.values(duty))];
    rows=activeOnly().filter(x=>(!x.start||x.start<=dates[last-1])&&(!x.end||x.end>=dates[0])&&(!x.periods?.length||inTraining(x,month))).sort((a,b)=>a.name.localeCompare(b.name,'ar')).map(x=>{
      const d=duty[x.id],rots=(x.rotations||[]).filter(r=>r.start&&r.end&&r.start<=dates[last-1]&&r.end>=dates[0]).map(r=>r.name).join(' ثم ');
      who[x.id]=x.name;
      return[esc(x.name),esc(x.fp),esc(rots||'—'),...(d?split(x.id,[],d.group):[NONE,'—']),...cells(d),gone(x.id)]});
  }else{
    const[F,D]=await Promise.all([all(db.collection('fellows')),all(db.collection('fellowDuties').where('month','==',month))]);
    const duty={};for(const d of D)duty[d.sid]=d;
    head=['الاسم','رقم البصمة','القسم',...setSlots(D)];
    rows=F.filter(x=>(!x.start||x.start<=dates[last-1])&&(!x.end||x.end>=dates[0])).sort((a,b)=>(a.name||'').localeCompare(b.name||'','ar')).map(x=>{
      const d=duty[x.id];
      who[x.id]=x.name;
      return[esc(x.name),esc(x.fp),esc(x.dept),...(d?split(x.id,(d.duties||[]).filter(v=>v.type==='day').map(v=>v.date).sort()):[NONE,'—']),...cells(d),gone(x.id)]});
  }
  async function saveTyped(){
    const changes={};
    for(const i of document.querySelectorAll('.ae')){
      const sid=i.dataset.sid,k=i.dataset.k,v=digits(i.value).trim(),n=v===''?0:+v;
      if(!Number.isInteger(n)||n<0||n>last)return alert(who[sid]+': اكتب عدد أيام من 0 لـ'+last+'.');
      if(n!==num(sid,k))(changes[sid]=changes[sid]||{})[k]=n}
    const ids=Object.keys(changes);
    if(!ids.length)return alert('مفيش تعديل جديد.');
    if(!confirm('حفظ تعديل غياب '+ids.length+' طبيب؟'))return;
    const me=(await one('staff',auth.currentUser.uid).catch(()=>null))?.name||'مسئول البصمة';
    for(const sid of ids){
      const c=changes[sid],b=db.batch(),text=['am','duty'].filter(k=>k in c).map(k=>'غياب '+(k==='am'?'صباحي':'نبطشيات')+': من '+num(sid,k)+' إلى '+c[k]);
      b.set(db.collection(coll).doc(sid+'_m_'+month),{sid,month,monthly:true,am:c.am??num(sid,'am'),duty:c.duty??num(sid,'duty')});
      // the admin's notice goes in the same batch, so an edit is never saved without it
      b.set(db.collection('absEdits').doc(Date.now()+'_'+sid),{at:firebase.firestore.FieldValue.serverTimestamp(),by:auth.currentUser.uid,who:me,sid,name:who[sid],group:kind,month,detail:text.join(' · '),seen:false});
      await b.commit();
    }
    DIRTY=false;alert('تم الحفظ ✓');await fpReport(kind,month);
  }
  if(!$('app'))return;
  page('fel',()=>card('تقارير الحضور',`<div class="fbar noprint"><label>التقرير<select id="fk">${opts([['intern','أطباء الامتياز'],['fellow','أطباء الزمالة']],kind)}</select></label><label>الشهر<input type="month" id="fmo" value="${month}"></label><label>بحث بالاسم أو البصمة<input id="fs" placeholder="اكتب اسم أو رقم"></label></div>`+`<div class="fstats"><div>العدد<b>${rows.length}</b></div><div>عليهم غياب<b>${Object.keys(who).filter(id=>num(id,'am')+num(id,'duty')>0).length}</b></div><div>أيام غياب صباحي<b>${Object.keys(who).reduce((t,id)=>t+num(id,'am'),0)}</b></div><div>غياب نوبتجيات<b>${Object.keys(who).reduce((t,id)=>t+num(id,'duty'),0)}</b></div></div><p class="ftitle"><b>${kind==='intern'?'أطباء الامتياز':'أطباء الزمالة'} · شهر ${month}</b></p><div id="ftbl" class="cards">`+table(head,rows)+'</div>'+(typing?`<div class="fsave noprint"><span>اكتب عدد أيام الغياب وبعدها احفظ</span>${btn('💾 حفظ الغياب',saveTyped,'p')}</div>`:'')+exportBar()));
  labelCells($('ftbl'));
  document.querySelectorAll('.ae').forEach(i=>{const mark=()=>i.classList.toggle('has',+digits(i.value)>0);i.addEventListener('input',mark);mark()});
  $('fk').onchange=$('fmo').onchange=()=>{if($('fmo').value)fpReport($('fk').value,$('fmo').value)};
  $('fs').oninput=()=>{const q=digits($('fs').value);document.querySelectorAll('#ftbl tbody tr').forEach(tr=>tr.style.display=!q||tr.textContent.includes(q)?'':'none')};
}
