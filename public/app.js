{
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt()};`);
const call=async(u,o={})=>{const r=await fetch(u,o),d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Something went wrong. Please try again.');return d};
const post=(u,b)=>call(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
const api=window.DEMO||{lookup:(order,zip)=>post('/api/lookup',{order,zip}),get:t=>call('/api/jobs/'+t),
  make:(t,data,photos)=>{const f=new FormData();f.set('data',JSON.stringify(data));photos.forEach(p=>f.append('photos',p));return call(`/api/jobs/${t}/make`,{method:'POST',body:f})},
  extra:(t,kind,choice)=>post(`/api/jobs/${t}/extra`,{kind,choice}),stickers:t=>call(`/api/jobs/${t}/stickers`),ornament:(t,picks)=>post(`/api/jobs/${t}/ornament`,{picks}),
  approve:(t,version)=>post(`/api/jobs/${t}/approve`,{version,agree:true})};
let jobs=[],job,photos=[],age='',keep={},pick,busy=false;
const P=()=>PACKAGES.find(p=>p.id===job.pkg),err=m=>{$('#err').textContent=m||'';if(m)$('#err').scrollIntoView({block:'nearest'})};
const run=async f=>{if(busy)return;busy=true;err();document.querySelectorAll('#view button[type=submit]').forEach(b=>b.disabled=true);try{await f()}catch(e){err(e.message);document.querySelectorAll('#view button[type=submit]').forEach(b=>b.disabled=false)}busy=false};
const step=(n,t)=>{if(document.body.dataset.step!==String(n)){document.body.dataset.step=n;scrollTo(0,0)}$('#title').textContent=t;document.querySelectorAll('#steps li').forEach((l,i)=>{l.className=i<=n?'on':'';i===n?l.setAttribute('aria-current','step'):l.removeAttribute('aria-current')})};

// the drawn sheet shown before there is a proof
const DOG=(x,y,s,i)=>{const e=i%4,hat=['','<path d="M-34-46Q0-92 34-46Z" fill="#c9126b"/><circle cy="-74" r="8" fill="#ffc02e"/>','<path d="M-22-50 0-100 22-50Z" fill="#ffc02e"/><path d="M-14-68 10-78" stroke="#c9126b" stroke-width="6"/>','<path d="M-30 50 0 60 30 50 26 74 0 62-26 74Z" fill="#00a0b0"/>',''][i%5];
 return`<g transform="translate(${x} ${y}) scale(${s}) rotate(${[-6,4,-3,7][i%4]})"><path d="M-44-36Q-82-30-70 28-52 40-40 6Z" fill="#7a4120"/><path d="M44-36Q82-30 70 28 52 40 40 6Z" fill="#7a4120"/><ellipse rx="50" ry="54" fill="#d98f4e"/><path d="M-8-52Q8-56 14-46 8 0 30 22 0 66-30 22-10 0-8-52Z" fill="#fff3e2"/>
 ${e==1?'<path d="M-30-8q9-10 18 0M12-8q9-10 18 0" fill="none" stroke="#2b0b23" stroke-width="5" stroke-linecap="round"/>':e==3?'<circle cx="-21" cy="-8" r="7" fill="#2b0b23"/><path d="M12-8h18" stroke="#2b0b23" stroke-width="5" stroke-linecap="round"/>':'<circle cx="-21" cy="-8" r="8" fill="#2b0b23"/><circle cx="21" cy="-8" r="8" fill="#2b0b23"/><circle cx="-18" cy="-11" r="2.5" fill="#fff"/><circle cx="24" cy="-11" r="2.5" fill="#fff"/>'}
 <ellipse cy="12" rx="10" ry="7" fill="#2b0b23"/><path d="M-14 24q7 9 14 0 7 9 14 0" fill="none" stroke="#2b0b23" stroke-width="4" stroke-linecap="round"/>${e%2?'':'<path d="M-6 30h12v9a6 6 0 0 1-12 0Z" fill="#ff7f9f"/>'}${hat}</g>`};
const grid=n=>{const c=n>=9?3:n>=6?2:1,r=Math.ceil(n/c);return Array.from({length:n},(_,i)=>[(i%c+.5)*400/c,(Math.floor(i/c)+.5)*700/r,Math.min(400/c,700/r)])};
function drawn(n,blank){const s=$('#sheet');s.classList.toggle('sq',n===1);s.classList.remove('flat');const vb=n===1?'0 150 400 400':'0 0 400 700';
 s.innerHTML=`<svg viewBox="${vb}" role="img" aria-label="${blank?'Layout with room for '+n+' stickers':'Example sticker sheet with nine cartoon dogs'}">${grid(n).map(([x,y,k],i)=>blank?`<rect x="${x-k*.42}" y="${y-k*.42}" width="${k*.84}" height="${k*.84}" rx="${k*.16}" fill="#fff1cf" stroke="#c9126b" stroke-width="2" stroke-dasharray="7 6"/>`:DOG(x,y,k/182,i)).join('')}</svg>`}
const proof=(url,n)=>{const s=$('#sheet');s.classList.toggle('sq',job.pkg==='chibi');s.classList.add('flat');s.innerHTML=`<img alt="Proof version ${n} of your sticker sheet">`;s.firstChild.src=url};
const summary=()=>`<div class="order"><h3>${esc(P().name)}</h3><p>${job.kind?`${EXTRAS[job.kind].label}, ${esc(job.style)}`:Object.values(job.variation).map(esc).join(', ')||'2 large designs'}${job.qty>1?`, ${job.qty} copies`:''}</p></div>`;

function start(){step(0,'Finish your custom stickers');drawn(9);$('#cap').textContent=window.DEMO?'Example sheet':'';
 $('#view').innerHTML=window.DEMO?window.DEMO.startForm:`<form id="f"><p>Paid on Etsy? Enter your order to add your photo and see the design before we print it.</p><div class="two"><label for="order">Etsy order number<input id="order" inputmode="numeric" required autocomplete="off"></label><label for="zip">Shipping ZIP code<input id="zip" required autocomplete="postal-code"></label></div><div class="row"><button type="submit">Find my order</button></div></form>`;
 if(window.DEMO)window.DEMO.wire();
 $('#f').onsubmit=e=>{e.preventDefault();run(async()=>{({jobs}=await api.lookup($('#order').value,$('#zip')?.value));jobs.length===1?open(jobs[0]):list()})}}
function list(){step(0,'Which one first?');$('#view').innerHTML=jobs.map((j,i)=>{job=j;return`<div>${summary()}<button data-i="${i}" style="margin-top:10px">${j.status==='approved'||j.status==='printed'?'See it':'Work on this one'}</button></div>`}).join('');$('#view').onclick=e=>{const b=e.target.closest('[data-i]');if(b){$('#view').onclick=null;open(jobs[b.dataset.i])}}}
function put(j){const i=jobs.findIndex(x=>x.token===j.token);i<0?jobs.push(j):jobs[i]=j;return j}
function open(j){job=j;photos=[];age='';keep={...j.prefill};pick=j.approved||j.versions.at(-1)?.n;show()}
function show(){({new:job.parent?retry:details,working:waiting,review,approved:done,printed:done})[job.status]();if(job.error)err(job.error)}

function retry(){step(2,'Let’s try that again');drawn(9,true);$('#cap').textContent='';$('#view').innerHTML=summary()+'<form id="f"><div class="row"><button type="submit">Make this sheet</button></div></form>';$('#f').onsubmit=e=>{e.preventDefault();run(async()=>{job=await api.make(job.token,{},[]);show()})}}
function details(){const p=P(),n=slotsFor(p,job.variation),person=p.subject==='person',minor=person&&age==='minor',real=Object.values(job.variation).includes('3D Realistic');
 step(1,p.photos[1]?'Add your photo':'Make it yours');drawn(n,true);$('#cap').textContent=n===1?'One 3 inch sticker':`${n} stickers on a 4 x 7 inch sheet`;
 const fields=p.fields.filter(f=>showField(f,job.variation,!person||age==='adult')).map(f=>`<label for="f-${f.id}">${esc(f.label)}${f.options?`<select id="f-${f.id}">${f.options.filter(o=>!(f.id==='position'&&job.addons.position&&o==='No set position')).map(o=>`<option${keep[f.id]===o?' selected':''}>${esc(o)}</option>`).join('')}</select>`:f.long?`<textarea id="f-${f.id}" rows="3" maxlength="300">${esc(keep[f.id])}</textarea>`:`<input id="f-${f.id}" maxlength="${f.digits?3:80}"${f.digits?' inputmode="numeric"':''}${f.required?' required':''} value="${esc(keep[f.id])}">`}${f.hint?`<small>${esc(f.hint)}</small>`:''}</label>`).join('');
 const ph=Array.from({length:p.photos[1]},(_,i)=>`<label class="drop" for="ph${i}"><span>${p.id==='buddies'?(i?'Second pet':'First pet'):i?'Second photo <small>(optional)</small>':'Choose a photo'}</span><input type="file" id="ph${i}" accept="image/jpeg,image/png,image/webp">${photos[i]?`<img alt="Your photo ${i+1}" src="${URL.createObjectURL(photos[i])}">`:''}</label>`).join('');
 $('#view').innerHTML=summary()+`<form id="f">${ph?`<div class="photos">${ph}</div><small>${p.photoTip||'A clear, well-lit photo works best.'} JPG or PNG, up to 15 MB.</small>`:''}
 ${person?`<fieldset><legend>Is the person in the photo 18 or older?</legend><label class="tick"><input type="radio" name="age" value="adult" ${age==='adult'?'checked':''}>Yes, 18 or older</label><label class="tick"><input type="radio" name="age" value="minor" ${minor?'checked':''}>No, under 18</label></fieldset>`:''}
 ${minor&&real?'<p class="order">We make 3D Realistic for adults only. This sheet will be 3D Cartoon. If you would rather not, message us on Etsy before you continue.</p>':''}
 ${!person||age?`<div class="two">${fields}</div><label class="tick" for="ok"><input type="checkbox" id="ok" required>${p.photos[1]?(person?`I have permission to use ${minor?'this photo from the child’s parent or guardian':'this photo'}, and I agree to it being sent to OpenAI to create the art.`:'I have permission to use these photos, and I agree to them being sent to OpenAI to create the art.'):'I understand AI helps create the art.'}</label><div class="row"><button type="submit">Make my sheet</button>${window.DEMO&&p.photos[1]?'<button type="button" class="plain" id="sample">Use sample photos</button>':''}</div>`:''}</form>`;
 const stash=()=>{for(const f of p.fields){const e=$('#f-'+f.id);if(e)keep[f.id]=e.value}};
 document.querySelectorAll('[name=age]').forEach(r=>r.onchange=()=>{stash();age=r.value;details()});
 for(let i=0;i<p.photos[1];i++){const z=$('#ph'+i),d=z.parentElement,set=f=>{if(!f)return;if(!/^image\/(jpeg|png|webp)$/.test(f.type))return err('Please use a JPG or PNG photo.');err();photos[i]=f;stash();const ok=$('#ok')?.checked;details();if(ok&&$('#ok'))$('#ok').checked=true};
  z.onchange=()=>set(z.files[0]);d.ondragover=e=>{e.preventDefault();d.classList.add('over')};d.ondragleave=()=>d.classList.remove('over');d.ondrop=e=>{e.preventDefault();d.classList.remove('over');set(e.dataTransfer.files[0])}}
 if($('#sample'))$('#sample').onclick=async()=>{stash();photos=await window.DEMO.samples(p);details()};
 $('#f').onsubmit=e=>{e.preventDefault();stash();const got=photos.filter(Boolean);if(got.length<p.photos[0])return err(p.photos[0]>1?'Add one photo of each pet.':'Add a photo first.');
  run(async()=>{job=await api.make(job.token,{fields:keep,age,consent:true},got);show()})}}

function waiting(){step(2,'Making your sheet');$('#view').innerHTML=summary()+'<p>This usually takes a minute or two. You can close this page and come back with your order number.</p>';$('#cap').textContent='Working on it';$('#sheet').classList.add('wait');
 const t=job.token;setTimeout(async function tick(){if(job.token!==t)return;try{const j=await api.get(t);if(j.status!=='working'){$('#sheet').classList.remove('wait');job=j;pick=j.versions.at(-1)?.n;err();return show()}}catch(e){err('Still trying to connect.')}setTimeout(tick,2500)},window.DEMO?900:2500)}

// What to look for on a proof. AI art can add or drop a leg or a finger.
const LOOK={pet:['Legs, paws, ears and tails: the right number in every picture','Markings and eye color match your pet'],person:['Arms, legs and fingers: the right number in every picture','Face, hair, uniform and any numbers are correct'],car:['Wheels, doors, lights and mirrors look right in every picture','Paint color and any lettering are correct'],memorial:['Markings, ears, legs and tail match your pet','Any name or dates are spelled correctly'],character:['Arms, hands and fingers look right','Colors, hat and lettering are correct']};
const SLIP={pet:'adds an extra leg or changes a marking',person:'adds an extra finger or changes a number',car:'changes a wheel, a light or some lettering',memorial:'changes a marking or misspells a word',character:'changes a color or some lettering'};
function review(){step(2,'Check your proof');const v=()=>job.versions.find(x=>x.n===pick)||job.versions.at(-1);
 const paint=()=>{proof(v().url,v().n);$('#cap').textContent=`Version ${v().n}`;document.querySelectorAll('.thumbs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.n==v().n))};
 $('#view').innerHTML=summary()+`<div class="thumbs">${job.versions.map(x=>`<button data-n="${x.n}"><img alt="" src="${esc(x.url)}">Version ${x.n}</button>`).join('')}</div>
 <form id="ap"><h2>Love it?</h2><div class="order"><p><b>Please look closely at every sticker first.</b> AI helps draw these, and it sometimes ${SLIP[P().id]||SLIP[P().subject]}.</p><ul style="margin:8px 0 0;padding-left:20px">${(LOOK[P().id]||LOOK[P().subject]).map(x=>`<li>${x}</li>`).join('')}</ul><p style="margin-top:8px">${job.triesLeft?'See a mistake? Tell us below and we will make a new version.':'See a mistake? Message us on Etsy before you approve and we will fix it.'}</p></div><label class="tick" for="agree"><input type="checkbox" id="agree" required>I looked at every sticker and it is all correct. Print this version as shown.</label><div class="row"><button type="submit">Approve for printing</button></div></form>
 ${job.triesLeft?`<form id="ch"><h2>Want a change?</h2><label for="change">What should be different?${job.minor?`<select id="change">${safeChanges(job).map(c=>`<option>${c}</option>`).join('')}</select>`:'<textarea id="change" rows="2" maxlength="300" required></textarea>'}<small>${job.triesLeft} ${job.triesLeft===1?'change':'changes'} left with this order. You keep every version.</small></label><div class="row"><button type="submit" class="plain">Make a new version</button></div></form>`:'<p>You have used all your changes. Pick your favorite above, or message us on Etsy for help.</p>'}`;
 paint();document.querySelectorAll('.thumbs button').forEach(b=>b.onclick=()=>{pick=+b.dataset.n;paint()});
 $('#ap').onsubmit=e=>{e.preventDefault();run(async()=>{job=await api.approve(job.token,v().n);show()})};
 if($('#ch'))$('#ch').onsubmit=e=>{e.preventDefault();run(async()=>{job=await api.make(job.token,{change:$('#change').value,from:v().n},[]);show()})}}

// ---- extras the customer paid for, chosen after the main sheet is approved
const main=()=>job.parent?jobs.find(j=>j.token===job.parent):job;
function done(){put(job);const m=main();if(m?.approved&&pending(m).length&&!(job.parent&&m.status==='printed')){job=m;return extras()}finished()}
async function kids(m){for(const k of['sheet','position']){const t=m.done[k]?.job;if(t)put(await api.get(t))}}
async function extras(){const m=job,todo=pending(m),v=m.versions.find(x=>x.n===m.approved);
 if(todo[0]==='sheet'){step(3,'Now your second sheet');proof(v.url,v.n);$('#cap').textContent='Your approved sheet';
  $('#view').innerHTML=summary()+`<form id="f"><fieldset><legend>What style should it be?</legend><label class="tick"><input type="radio" name="s" value="copy" checked>Same style, an exact copy of this sheet</label>${otherStyles(m).map(s=>`<label class="tick"><input type="radio" name="s" value="${s}">${s}, same design in a new look</label>`).join('')}</fieldset><div class="row"><button type="submit">Choose this</button></div></form>`;
  $('#f').onsubmit=e=>{e.preventDefault();const c=$('[name=s]:checked').value;run(async()=>next(await api.extra(m.token,'sheet',c)))};return}
 if(todo[0]==='position'){step(3,'Now your position stickers');proof(v.url,v.n);$('#cap').textContent='Your approved sheet';
  $('#view').innerHTML=summary()+'<form id="f"><p>Your order includes 2 larger stickers of their main position. We will use the same photo and details.</p><div class="row"><button type="submit">Make my position stickers</button></div></form>';
  $('#f').onsubmit=e=>{e.preventDefault();run(async()=>next(await api.extra(m.token,'position')))};return}
 try{await kids(m)}catch(e){return err(e.message)}
 const open2=jobs.find(j=>j.parent===m.token&&!j.approved);if(open2){job=open2;return show()}
 ornament(m)}
function next(r){put(r.job);if(r.child){job=put(r.child);pick=null}else job=r.job;show()}
async function ornament(m){const sides=P().sides||1,sheets=[m,...jobs.filter(j=>j.parent===m.token&&j.approved)];let cur=sheets[0],picks=[],one=sides===1;
 step(3,'Pick your ornament picture');
 $('#view').innerHTML=summary()+`<form id="f">${sides>1?`<fieldset><legend>One side or two?</legend><label class="tick"><input type="radio" name="sd" value="2" checked>Two sides, pick 2 pictures</label><label class="tick"><input type="radio" name="sd" value="1">One side, pick 1 picture</label></fieldset>`:''}<p id="how"></p>${sheets.length>1?`<div class="thumbs">${sheets.map((s,i)=>`<button type="button" data-s="${i}"><img alt="" src="${esc(s.versions.find(x=>x.n===s.approved).url)}">${esc(s.kind==='position'?'Position':s.style.slice(3))}</button>`).join('')}</div>`:''}<div class="row"><button type="submit" id="go">Use on my ornament</button></div></form>`;
 const need=()=>one?1:sides,say=()=>{$('#how').textContent=picks.length>=need()?(need()>1?'Both pictures are picked.':'Nice pick. Tap another one to switch.'):`Tap ${need()>1?`${need()-picks.length} more ${need()-picks.length>1?'pictures':'picture'}`:'the picture you want'} on the sheet.`;$('#go').disabled=picks.length<need();$('#cap').textContent=`${picks.length} of ${need()} picked`;
  document.querySelectorAll('.pick').forEach(b=>{const k=picks.findIndex(p=>p.job===cur.token&&p.i==b.dataset.i);b.setAttribute('aria-pressed',k>=0);b.textContent=k>=0?(need()>1?k+1:'✓'):''});document.querySelectorAll('[data-s]').forEach(b=>b.setAttribute('aria-pressed',sheets[b.dataset.s]===cur))};
 const paint=async()=>{const s=cur,{boxes}=await api.stickers(s.token);if(s!==cur||!$('#go'))return;const v=s.versions.find(x=>x.n===s.approved);proof(v.url,v.n);
  $('#sheet').insertAdjacentHTML('beforeend',boxes.map((b,i)=>`<button type="button" class="pick" data-i="${i}" aria-label="Picture ${i+1}" style="left:${b[0]*100}%;top:${b[1]*100}%;width:${(b[2]-b[0])*100}%;height:${(b[3]-b[1])*100}%"></button>`).join(''));
  document.querySelectorAll('.pick').forEach(b=>b.onclick=()=>{const i=+b.dataset.i,k=picks.findIndex(p=>p.job===s.token&&p.i===i);if(k>=0)picks.splice(k,1);else{if(picks.length>=need())picks.pop();picks.push({job:s.token,i})}say()});say()};
 document.querySelectorAll('[name=sd]').forEach(x=>x.onchange=()=>{one=x.value==='1';picks=picks.slice(0,need());say()});
 document.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{cur=sheets[b.dataset.s];paint().catch(e=>err(e.message))});
 $('#f').onsubmit=e=>{e.preventDefault();run(async()=>{job=put(await api.ornament(m.token,picks));show()})};
 paint().catch(e=>err(e.message))}
function finished(){step(3,job.status==='printed'?'Printed and on its way out':'Approved, thank you!');const v=job.versions.find(x=>x.n===job.approved);proof(v.url,v.n);$('#cap').textContent=`Version ${v.n}, approved`;
 $('#view').innerHTML=summary()+`<p>${esc(['Your design is locked in',job.done.sheet?.copy?'with a second copy of the sheet':'',job.done.ornament?(job.done.ornament.picks.length>1?'and your 2 ornament pictures are saved':'and your ornament picture is saved'):''].filter(Boolean).join(', '))}. It is heading to the printer. Shipping updates come through Etsy.</p><div class="row">${jobs.length>1?'<button id="more">Back to my other stickers</button>':''}<button class="plain" id="again">${window.DEMO?'Try another package':'Look up another order'}</button></div>`;
 if($('#more'))$('#more').onclick=list;$('#again').onclick=start}
start();
}
