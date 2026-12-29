// Sticker studio server. Settings come from environment variables (see README.md).
const express=require('express'),multer=require('multer'),sharp=require('sharp'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {PACKAGES,EXTRAS,slotsFor,showField,safeChanges,styleOf,otherStyles,pending,PROMPTS,promptKey,piecesFor,ideaFor}=require('./public/packages.js');
for(const k of['RESEND_API_KEY','ALERT_EMAIL','OPENAI_API_KEY','ETSY_KEYSTRING','ETSY_SHARED_SECRET','ETSY_SHOP_ID'])if(process.env[k])process.env[k]=process.env[k].replace(/\s+/g,''); // stray spaces or line breaks from pasting
const E=process.env,DATA=E.DATA_DIR||path.join(__dirname,'data'),LIVE=!!E.OPENAI_API_KEY;
const MODEL=E.IMAGE_MODEL||'gpt-image-2.5-sunburst',QUALITY=E.IMAGE_QUALITY||'high',BG=E.SHEET_BACKGROUND||'transparent',SW=1050,SH=2025;
const TRIES=+(E.MAX_VERSIONS||3),KEEP_DAYS=+(E.KEEP_DAYS||60),ORN=+(E.ORNAMENT_INCHES||3),DAILY=+(E.MAX_IMAGES_PER_DAY||60),SITE=(E.SITE_URL||'http://localhost:3000').replace(/\/$/,'');
if(!E.ADMIN_PASSWORD||E.ADMIN_PASSWORD.length<10){console.error('Set ADMIN_PASSWORD (10+ characters) before starting.');process.exit(1)}
for(const d of['jobs','files','prompts'])fs.mkdirSync(path.join(DATA,d),{recursive:true});
const app=express();app.set('trust proxy',1);app.disable('x-powered-by');app.use(express.json({limit:'100kb'}));
app.use((q,r,n)=>{r.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});n()});
const fail=(s,m)=>Object.assign(new Error(m),{status:s}),wrap=f=>(q,r,n)=>Promise.resolve(f(q,r,n)).catch(n);

// ---- storage: one small file per order item
const ID=/^[a-f0-9]{32}$/,jf=id=>path.join(DATA,'jobs',id+'.json'),dir=id=>path.join(DATA,'files',id);
const load=id=>{if(!ID.test(id||'')||!fs.existsSync(jf(id)))throw fail(404,'We could not find that order.');return JSON.parse(fs.readFileSync(jf(id)))};
const save=j=>{fs.writeFileSync(jf(j.id)+'.tmp',JSON.stringify(j,null,1));fs.renameSync(jf(j.id)+'.tmp',jf(j.id));return j};
const all=()=>fs.readdirSync(path.join(DATA,'jobs')).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(path.join(DATA,'jobs',f)))).sort((a,b)=>b.created-a.created);
const pkgOf=j=>PACKAGES.find(p=>p.id===j.pkg);
const pub=j=>({token:j.id,pkg:j.pkg,variation:j.variation,qty:j.qty,status:j.status,error:j.error,approved:j.approved,minor:j.minor,parent:j.parent,kind:j.kind,style:styleOf(j),addons:j.addons||{},done:j.done||{},prefill:j.prefill,hasPhotos:!!j.photos,
  versions:j.versions.map(v=>({n:v.n,url:`/api/jobs/${j.id}/preview/${v.n}`})),triesLeft:Math.max(0,j.maxTries-j.versions.length)});
for(const j of all())if(j.status==='working'){j.status=j.versions.length?'review':'new';j.error='That one was interrupted. Please try again.';save(j)}

// ---- limits
const hits=new Map();const limit=(name,max,mins)=>(q,r,n)=>{const k=name+q.ip,t=Date.now(),a=(hits.get(k)||[]).filter(x=>t-x<mins*6e4);
  if(a.length>=max)return n(fail(429,'Too many tries. Please wait a few minutes.'));a.push(t);hits.set(k,a);n()};
setInterval(()=>hits.clear(),864e5).unref();
let day='',made=0;const countImage=(k=1)=>{const d=new Date().toDateString();if(d!==day){day=d;made=0}if(made>=DAILY)throw fail(503,'We have hit today’s limit. Please come back tomorrow.');made+=k};

// ---- email alerts to the shop owner (Resend). No customer details go in the email.
const mailOn=()=>!!(E.RESEND_API_KEY&&E.ALERT_EMAIL);
async function mail(subject,text){if(!mailOn())throw fail(400,'Add RESEND_API_KEY and ALERT_EMAIL on Render first.');
  const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+E.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:E.ALERT_FROM||'Sticker site <onboarding@resend.dev>',to:[E.ALERT_EMAIL],subject,text:`${text}\n\n${SITE}/admin.html`}),signal:AbortSignal.timeout(2e4)});
  if(!r.ok){const m=(await r.text()).slice(0,300);console.error('Email',r.status,m);throw fail(502,`The email did not send. Resend said: ${r.status} ${m}`)}}
const alertOwner=(s,t)=>{if(mailOn())mail(s,t).catch(e=>console.error('Alert not sent:',e.message))};
let lastTrouble=0;const trouble=t=>{if(Date.now()-lastTrouble>36e5){lastTrouble=Date.now();alertOwner('Your sticker site needs attention',`A customer tried to make a sheet and it failed.\n\n${t}`)}}; // at most one an hour
// Sends once, when the sheet, its extra sheets and the ornament are all settled.
function checkReady(id){let m=load(id);if(m.parent)m=load(m.parent);if(m.alerted||m.status!=='approved'||pending(m).length)return;const kids=all().filter(x=>x.parent===m.id);if(kids.some(k=>!k.approved))return;
  m.alerted=true;save(m);const x=[m.qty>1&&`${m.qty} copies`,m.done?.sheet?.copy&&'a second copy of the sheet',...kids.map(k=>`${EXTRAS[k.kind].label.toLowerCase()} (${styleOf(k)})`),m.done?.ornament&&'an ornament'].filter(Boolean);
  alertOwner(`Ready to print: ${pkgOf(m).name}`,`A customer approved their ${pkgOf(m).name.toLowerCase()}.${x.length?`\n\nIt also includes: ${x.join(', ')}.`:''}\n\nLook over every sticker before you print.`)}

// ---- Etsy
const ef=path.join(DATA,'etsy.json'),etsyReady=()=>!!(E.ETSY_KEYSTRING&&E.ETSY_SHARED_SECRET&&E.ETSY_SHOP_ID&&fs.existsSync(ef));
async function etsyToken(params){const r=await fetch('https://api.etsy.com/v3/public/oauth/token',{method:'POST',body:new URLSearchParams({client_id:E.ETSY_KEYSTRING,...params})});
  const t=await r.json();if(!r.ok)throw fail(502,'Etsy connection expired. Reconnect it on the admin page.');
  const o={access:t.access_token,refresh:t.refresh_token,until:Date.now()+(t.expires_in-120)*1e3};fs.writeFileSync(ef,JSON.stringify(o),{mode:0o600});return o}
let refreshing=null;
async function etsyGet(p){let t=JSON.parse(fs.readFileSync(ef));
  if(Date.now()>t.until){refreshing??=etsyToken({grant_type:'refresh_token',refresh_token:t.refresh}).finally(()=>refreshing=null);t=await refreshing}
  const r=await fetch('https://api.etsy.com/v3/application'+p,{headers:{'x-api-key':`${E.ETSY_KEYSTRING}:${E.ETSY_SHARED_SECRET}`,Authorization:'Bearer '+t.access}});
  if(r.status===404)return null;if(!r.ok){console.error('Etsy',r.status,(await r.text()).slice(0,300));throw fail(502,'Etsy is not answering right now. Please try again soon.')}return r.json()}
const zipKey=z=>{z=String(z||'').toUpperCase().replace(/[^A-Z0-9]/g,'');return /^\d{9}$/.test(z)?z.slice(0,5):z};
const newJob=o=>save({id:crypto.randomBytes(16).toString('hex'),created:Date.now(),status:'new',versions:[],maxTries:TRIES,qty:1,...o});
const NOTFOUND='We could not match that order number and ZIP code. Check your Etsy receipt and try again.';
async function findOrder(order,zip){
  if(!/^\d{4,15}$/.test(order)||!zipKey(zip))throw fail(400,'Enter your Etsy order number and shipping ZIP code.');
  const mine=all().filter(j=>j.order===order).sort((a,b)=>a.created-b.created);
  if(!etsyReady()){const ok=mine.filter(j=>j.zip===zipKey(zip));if(!ok.length)throw fail(404,NOTFOUND);return ok}
  const byHand=mine.filter(j=>!j.tx&&j.zip===zipKey(zip));
  const r=await etsyGet(`/shops/${E.ETSY_SHOP_ID}/receipts/${order}`);
  if(!r){if(byHand.length)return byHand;throw fail(404,NOTFOUND)}
  if(zipKey(r.zip)!==zipKey(zip)){if(byHand.length)return byHand;throw fail(404,NOTFOUND)}
  if(!r.is_paid||/cancel|refund/i.test(r.status||''))throw fail(409,'This order is not showing as paid. Please message Migas Gifts on Etsy.');
  const shipped=r.is_shipped===true||/^completed$/i.test(r.status||'');let skipped=false; // shipped orders can be viewed, not started
  const out=[...byHand];
  for(const t of r.transactions||[]){const p=PACKAGES.find(p=>p.listing===String(t.listing_id));if(!p)continue;
    const old=mine.find(j=>j.tx===String(t.transaction_id));if(old){out.push(old);continue}
    if(shipped){skipped=true;continue}
    const variation={};for(const v of t.variations||[])if(p.variations[v.formatted_name])variation[v.formatted_name]=v.formatted_value;
    const addons={},prefill={},etsyNotes=[];for(const v of t.variations||[]){const name=String(v.formatted_name||''),val=String(v.formatted_value||'').trim();if(p.variations[name]||!val)continue;
      etsyNotes.push(`${name}: ${val}`.slice(0,400));const x=p.extras.find(k=>EXTRAS[k].match.test(name));if(x&&!/^(no|none|n\/?a|no thanks?)\W*$/i.test(val))addons[x]=true;
      const f=p.fields.find(f=>f.etsy===name&&(!f.options||f.options.includes(val)));if(f)prefill[f.id]=val.slice(0,f.options?200:80)}
    out.push(newJob({addons,prefill,etsyNotes,order,zip:zipKey(zip),tx:String(t.transaction_id),pkg:p.id,variation:clean(p,variation),qty:t.quantity||1}))}
  out.sort((a,b)=>a.created-b.created);if(!out.length&&skipped)throw fail(409,'This order has already shipped, so it is closed here. Need something? Message Migas Gifts on Etsy.');if(!out.length)throw fail(404,'That order has no custom stickers in it.');return out}
const clean=(p,v)=>Object.fromEntries(Object.entries(p.variations).map(([k,o])=>{const n=s=>String(s||'').toLowerCase().replace(/&amp;/g,'&').replace(/[^a-z0-9&]/g,'');
  const m=o.find(x=>n(x)===n(v?.[k]));if(!m)throw fail(409,`We do not recognize the choice "${k}" on this order. Please message Migas Gifts on Etsy.`);return[k,m]}));

// ---- making a sheet
const promptText=id=>{const c=path.join(DATA,'prompts',id+'.txt');return fs.readFileSync(fs.existsSync(c)?c:path.join(__dirname,'prompts',id+'.txt'),'utf8')};
const slotsOf=j=>j.kind==='position'?2:slotsFor(pkgOf(j),j.variation);
function buildPrompt(j){const p=pkgOf(j),f={...j.fields,style:styleOf(j),slots:slotsOf(j),idea:ideaFor(j)};
  let s=promptText(promptKey(j)).replace(/\{(\w+)\}/g,(_,k)=>f[k]||'');
  if(j.kind==='position')s+=`\nThis sheet has exactly 2 large stickers, one above the other. Both show the ${f.position} position in action.`;
  if(j.kind==='sheet'&&!j.change)s+=`\nThe last reference image is a finished sheet. Keep its poses, outfits and scenes, and redraw all of it in a ${f.style} look.`;
  if(f.notes)s+=`\nCustomer notes about how the subject looks: "${f.notes}"`;
  if(j.change)s+=`\nChange requested to the previous version, shown in the last reference image: "${j.change}"`+(/^New pose for the /.test(j.change)?`. Replace only that sticker with a completely different pose${p.id==='sports'?` that is a real, recognizable ${f.scene.toLowerCase()} action with the correct equipment${/belt|No set/.test(f.position)?'':` for ${f.position.toLowerCase()}`}`:''}. Keep every other sticker the same.`:'');
  s+='\nNothing runs off the edge of the sheet.';
  const like={pet:'Match the pet in the reference photo exactly: coat color, markings, ears and eyes.',person:'Keep the person in the reference photo recognizable: face shape, hair, skin tone and glasses.',car:'Match the vehicle in the reference photo exactly.'}[p.subject];
  if(like)s+='\n'+(p.id==='buddies'?'Every sticker shows BOTH pets from the reference photos together. Match each one exactly: coat color, markings, ears, eyes and relative size.':like);
  // Always added, whatever the prompt above says.
  s+='\nFamily-friendly. No brand logos or copyrighted characters.';
  if(p.subject==='person')s+=' Everyone is fully clothed in everyday, event or team clothing with a natural, loose fit, in wholesome scenes. Every pose faces the front or side, never from behind. Show the jersey number on the chest. Show the whole body including both feet, or a clean head-and-shoulders portrait, never cut off at the legs.';
  if(j.minor)s+=' The person is a child or teen: draw them only as a friendly 3D cartoon, never photorealistic, age-appropriate in every way.';
  return s}
// Plain-English reason for the admin page. Customers never see it.
const why=(s,c,m)=>{const t=`${c} ${m}`;return(/verif/i.test(t)?'OpenAI wants your organization verified first. Do that in your OpenAI settings, then try again.'
  :/quota|billing|credit|spend/i.test(t)?'Your OpenAI account is out of credit or over its limit. Add credit under Billing.'
  :s===401?'OpenAI did not accept the key. Make a new one and put it in OPENAI_API_KEY on Render.'
  :s===403?'This OpenAI key is not allowed to make images. Check the key permissions and project.'
  :s===429?'Too many requests at once. Wait a minute and try again.'
  :/moderation|safety/i.test(t)?'OpenAI declined this photo or wording.':'OpenAI could not make the sheet.')+` (OpenAI said: ${s} ${String(m||c||'no details').replace(/sk-[\w*.-]+/g,'[key]').slice(0,300)})`};
// One-sticker prompts keep their {{names}}; what the customer chose is listed underneath.
function piecePrompt(j,x,i,n){const p=pkgOf(j),f=j.fields,blank='(blank)',cart=styleOf(j)==='3D Cartoon';
  const V={customer_notes:[f.notes,j.pkg==='chibi'&&f.hat&&`Hat: ${f.hat}`].filter(Boolean).join('. '),custom_text:x.text,vehicle:p.id==='car'&&f.name,memorial_style:x.design,pet_name:/^Yes/.test(f.words||'')&&f.name,memorial_dates:f.dates,customization_type:p.id==='chibi'&&'Recolor',color_choices:f.colors};
  const used=k=>promptText(x.key).includes(`{{${k}}}`)||k==='vehicle'&&V.vehicle;
  let s=promptText(x.key).replace(/\{\{(\w+)\}\}/g,'[$1]')+'\nDetails for this order:\n'+Object.keys(V).filter(used).map(k=>`[${k}]: ${V[k]?`"${V[k]}"`:blank}`).join('\n');
  if(p.id==='memorial')s+=`\nLook: ${styleOf(j)}.${cart?' Clearly a cartoon, like a character in a 3D animated movie: big expressive eyes and smooth stylized fur. Not photorealistic.':''} The pet has its natural number of legs, ears and tail.`;
  if(p.id==='chibi')s+='\nKeep the lettering in the reference exactly as written unless custom_text is given. Leave out every sports team and brand logo shown in the reference: make caps, shoes and clothing plain, or put a small heart or crown there instead.';
  if(j.kind==='sheet'&&!j.change)s+=`\nThe last reference image is an earlier version. Keep its pose and design, and redraw it in a ${styleOf(j)} look.`;
  if(j.change)s+=`\nThe last reference image is the previous version. The customer asked for this change: "${j.change}".${n>1?` This is the ${['top',n>2?'middle':'bottom','bottom'][i]} sticker of ${n}. If the request is only about a different one, keep this one the same.`:''}`;
  return s+'\nKeep decorative elements attached to the main sticker, with nothing floating separately. Family-friendly. No brand logos or copyrighted characters, apart from the real badges of a vehicle in the photo.'}
// Makes each sticker, then sets them on the sheet with even space around every one.
async function makePieces(j,refs,n){const P=piecesFor(j),chibi=j.pkg==='chibi',d=dir(j.id),m=j.kind==='sheet'&&load(j.parent),mP=m&&piecesFor(m);
  const raws=await Promise.all(P.map(async(x,i)=>{const R=[...refs];let old=j.change&&path.join(d,`s${j.from}_${i}.png`);
    if(m&&!j.change)old=path.join(dir(m.id),`s${m.approved}_${j.pkg==='car'&&mP.length>1?(styleOf(j)==='3D Cartoon'?2:1):Math.min(i,mP.length-1)}.png`);
    if(old&&fs.existsSync(old))R.push(fs.readFileSync(old));
    const a=await sharp(refs[0]).metadata(),size=j.pkg==='car'||chibi&&a.width/a.height>1.3?'1536x1024':'1024x1024';
    const b=await openai(j,R,BG,{prompt:piecePrompt(j,x,i,P.length),size});fs.writeFileSync(path.join(d,`s${n}_${i}.png`),b);return b}));
  if(chibi)return sharp(await sharp(raws[0]).trim().toBuffer().catch(()=>raws[0])).resize(876,876,{fit:'inside'}).extend({top:12,bottom:12,left:12,right:12,background:{r:255,g:255,b:255,alpha:0}}).png().toBuffer();
  const list=P[0].repeat?Array(P[0].repeat).fill(raws[0]):raws,gap=60,h=Math.floor((SH-gap*(list.length+1))/list.length),w=SW-2*gap;
  const put=await Promise.all(list.map(async(b,i)=>{const o=await sharp(await sharp(b).trim().toBuffer().catch(()=>b)).resize(w,h,{fit:'inside'}).png().toBuffer({resolveWithObject:true});
    return{input:o.data,left:Math.round((SW-o.info.width)/2),top:gap+i*(h+gap)+Math.round((h-o.info.height)/2)}}));
  return sharp({create:{width:SW,height:SH,channels:4,background:{r:255,g:255,b:255,alpha:BG==='transparent'?0:1}}}).composite(put).png().toBuffer()}
async function openai(j,refs,bg=BG,one){const fd=new FormData();
  fd.set('model',MODEL);fd.set('prompt',one?one.prompt:buildPrompt(j));fd.set('size',one?one.size:'1120x2160');fd.set('quality',QUALITY);fd.set('background',bg);fd.set('output_format','png');fd.set('moderation','auto');
  for(const b of refs)fd.append('image[]',new Blob([b],{type:'image/png'}),'ref.png');
  const r=await fetch('https://api.openai.com/v1/images/edits',{method:'POST',headers:{Authorization:'Bearer '+E.OPENAI_API_KEY},body:fd,signal:AbortSignal.timeout(3e5)});
  const d=await r.json();
  if(!r.ok&&bg==='transparent'&&/background|transparen/i.test(d.error?.message+d.error?.param)){console.error('This image model will not make transparent backgrounds. Using white.');return openai(j,refs,'opaque',one)}
  if(!r.ok){console.error('OpenAI',r.status,d.error?.code,d.error?.message);
    throw Object.assign(fail(502,/moderation|safety/i.test(d.error?.code+d.error?.message)?'The image service would not make that one. Try a different photo or wording.':'The sheet could not be made just now. Please try again.'),{why:why(r.status,d.error?.code,d.error?.message)})}
  return Buffer.from(d.data[0].b64_json,'base64')}
async function testSheet(j,refs){ // no OpenAI key: repeats the photo so the whole flow can be tried for free
  const chibi=j.pkg==='chibi',W=chibi?1024:1120,H=chibi?1024:2160,n=chibi?1:slotsOf(j),c=n>=9?3:n>=6?2:1,R=Math.ceil(n/c),w=Math.floor(W/c)-60,h=Math.floor((H-120)/R)-60;
  const one=await sharp(refs[0]).resize(w,h,{fit:'cover'}).png().toBuffer();
  const txt=Buffer.from(`<svg width="${W}" height="90"><text x="50%" y="60" text-anchor="middle" font-size="44" font-family="sans-serif">Test sheet, version ${j.versions.length+1}</text></svg>`);
  return sharp({create:{width:W,height:H,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).composite([...Array.from({length:n},(_,i)=>({input:one,left:30+(i%c)*(w+60),top:120+Math.floor(i/c)*(h+60)})),{input:txt,left:0,top:15}]).png().toBuffer()}
async function make(id){let j=load(id);try{
  let refs;if(j.pkg==='chibi'){const f=path.join(__dirname,'assets/characters',j.variation['Sticker Sheet'].replace(/[^A-Za-z0-9]+/g,'-').toLowerCase()+'.png');
    if(fs.existsSync(f))refs=[fs.readFileSync(f)];else if(LIVE)throw fail(500,'This character is not set up yet. Please message Migas Gifts on Etsy.');
    else refs=[await sharp({create:{width:800,height:800,channels:3,background:'#ffb81c'}}).png().toBuffer()]}
  else refs=j.photos.map(p=>fs.readFileSync(path.join(dir(id),p)));
  const n=j.versions.length+1,single=LIVE&&piecesFor(j);
  if(!single&&j.change&&j.versions.length)refs.push(fs.readFileSync(path.join(dir(id),`v${j.from}.png`)));
  if(!single&&j.kind==='sheet'&&!j.change){const m=load(j.parent);refs.push(fs.readFileSync(path.join(dir(m.id),`v${m.approved}.png`)))}
  const raw=await(single?makePieces(j,refs,n):LIVE?openai(j,refs):testSheet(j,refs)),chibi=j.pkg==='chibi',[W,H]=chibi?[900,900]:[SW,SH];
  // print file: 3.5 x 6.75 in (or 3 x 3 in) at 300 dpi
  await sharp(raw).resize(W,H,{fit:'contain',background:{r:255,g:255,b:255,alpha:BG==='transparent'?0:1}}).withMetadata({density:300}).png().toFile(path.join(dir(id),`v${n}.png`));
  const mark=Buffer.from(`<svg width="600" height="${chibi?600:1157}"><defs><pattern id="p" width="300" height="190" patternUnits="userSpaceOnUse" patternTransform="rotate(-25)"><text x="10" y="90" font-size="38" font-weight="700" font-family="sans-serif" fill="#fff" fill-opacity=".42" stroke="#000" stroke-opacity=".16">MIGAS PROOF</text></pattern></defs><rect width="100%" height="100%" fill="url(#p)"/></svg>`);
  await sharp(path.join(dir(id),`v${n}.png`)).flatten({background:'#fff'}).resize(600).composite([{input:mark}]).jpeg({quality:84}).toFile(path.join(dir(id),`p${n}.jpg`));
  j=load(id);j.versions.push({n,at:Date.now(),change:j.change});j.status='review';j.error=null;j.why=null;save(j)
 }catch(e){console.error(id,e.message);j=load(id);j.status=j.versions.length?'review':'new';j.error=e.status?e.message:'The sheet could not be made just now. Please try again.';j.why=e.why||(e.code==='ENOENT'&&/prompts/.test(e.message)?'The prompts folder is missing on GitHub. Upload it again.':e.name==='TimeoutError'?'OpenAI took too long to answer. Try again.':e.message);save(j);if(!/declined this photo/.test(j.why))trouble(j.why)}}

// ---- customer routes
const up=multer({storage:multer.memoryStorage(),limits:{fileSize:15e6,files:2}});
app.post('/api/lookup',limit('look',12,15),wrap(async(q,r)=>r.json({jobs:(await findOrder(String(q.body.order||'').replace(/\D/g,''),q.body.zip)).map(pub)})));
app.get('/api/jobs/:id',(q,r)=>r.json(pub(load(q.params.id))));
app.get('/api/jobs/:id/preview/:n',(q,r)=>{const j=load(q.params.id);if(!j.versions.some(v=>v.n==q.params.n))throw fail(404,'Not found');r.set('Cache-Control','private');r.sendFile(path.resolve(dir(j.id),`p${+q.params.n}.jpg`))});
app.post('/api/jobs/:id/make',limit('make',20,60),up.array('photos',2),wrap(async(q,r)=>{let j=load(q.params.id);const p=pkgOf(j);
  if(!['new','review'].includes(j.status))throw fail(409,'This order is already approved or being made.');
  if(j.versions.length>=j.maxTries)throw fail(409,'You have used all your versions. Pick one, or message Migas Gifts on Etsy.');
  const b=JSON.parse(q.body.data||'{}'),patch={};
  if(!j.versions.length&&j.parent){/* extras reuse the main sheet's photo and details */}
  else if(!j.versions.length){
    if(!b.consent)throw fail(400,'Please confirm you have permission to use the photos.');
    if(p.subject==='person'){if(!['adult','minor'].includes(b.age))throw fail(400,'Tell us if the person is 18 or older.');patch.minor=b.age==='minor'}
    const F={};for(const f of p.fields){if(!showField(f,j.variation,p.subject!=='person'||!patch.minor))continue;
      let v=String(b.fields?.[f.id]??'').replace(/[\r\n"]+/g,' ').trim().slice(0,f.long?300:80);
      if(f.options&&!f.options.includes(v))throw fail(400,`Choose an option for "${f.label}".`);
      if(f.id==='position'&&j.addons?.position&&v==='No set position')throw fail(400,'Choose a main position for your position stickers.');
      if(f.digits)v=v.replace(/\D/g,'').slice(0,3);if(f.required&&!v)throw fail(400,`Please fill in "${f.label}".`);F[f.id]=v}
    patch.fields=F;const files=q.files||[];
    if(files.length<p.photos[0]&&p.photos[0])throw fail(400,p.photos[0]>1?'Add one photo of each pet.':'Add a photo first.');
    // decode, straighten, shrink and strip location data
    patch.bufs=[];for(const f of files.slice(0,p.photos[1])){try{patch.bufs.push(await sharp(f.buffer,{limitInputPixels:6e7}).rotate().resize(1536,1536,{fit:'inside',withoutEnlargement:true}).png().toBuffer())}catch{throw fail(400,'We could not read that photo. Please use a JPG or PNG.')}}
  }else{const c=String(b.change||'').replace(/[\r\n"]+/g,' ').trim().slice(0,300);if(!c)throw fail(400,'Tell us what to change.');
    if(j.minor&&!safeChanges(j).includes(c))throw fail(400,'Choose a change from the list.');patch.change=c;patch.from=j.versions.some(v=>v.n===b.from)?b.from:j.versions.at(-1).n}
  j=load(j.id);if(!['new','review'].includes(j.status))throw fail(409,'This one is already being made.');countImage(piecesFor({...j,...patch})?.length);
  if(patch.bufs){fs.mkdirSync(dir(j.id),{recursive:true});j.photos=patch.bufs.map((x,i)=>{fs.writeFileSync(path.join(dir(j.id),`photo${i+1}.png`),x);return`photo${i+1}.png`});delete patch.bufs;j.consentAt=Date.now()}
  Object.assign(j,patch,{status:'working',error:null});save(j);make(j.id);r.json(pub(j))}));
app.post('/api/jobs/:id/approve',(q,r)=>{const j=load(q.params.id),n=+q.body.version;if(j.status!=='review')throw fail(409,'This order cannot be approved right now.');
  if(!j.versions.some(v=>v.n===n)||q.body.agree!==true)throw fail(400,'Pick a version and check the box first.');j.status='approved';j.approved=n;j.approvedAt=Date.now();save(j);checkReady(j.id);r.json(pub(j))});

// ---- extras: second sheet, position stickers, ornament
const ready=j=>{if(j.parent||!['approved','printed'].includes(j.status))throw fail(409,'Approve your main sheet first.');return j};
app.post('/api/jobs/:id/extra',limit('make',20,60),(q,r)=>{const j=ready(load(q.params.id)),k=q.body.kind,c=q.body.choice;
  if(!['sheet','position'].includes(k)||!pending(j).includes(k))throw fail(409,'That extra is already chosen, or is not on this order.');
  j.done={...j.done};if(k==='sheet'&&c==='copy'){j.done.sheet={copy:true};save(j);checkReady(j.id);return r.json({job:pub(j)})}
  if(k==='sheet'&&!otherStyles(j).includes(c))throw fail(400,'Choose a style for your second sheet.');
  countImage(k==='sheet'?piecesFor({...j,style:c})?.length:1);const kid=newJob({parent:j.id,kind:k,order:j.order,zip:j.zip,pkg:j.pkg,variation:j.variation,fields:j.fields,minor:j.minor,style:k==='sheet'?c:j.style,qty:j.qty,photos:j.photos,status:'working'});
  fs.mkdirSync(dir(kid.id),{recursive:true});for(const f of j.photos)fs.copyFileSync(path.join(dir(j.id),f),path.join(dir(kid.id),f));
  j.done[k]={job:kid.id,style:styleOf(kid)};save(j);make(kid.id);r.json({job:pub(j),child:pub(kid)})});
// Finds each sticker on a finished sheet: shapes separated by plain background. Boxes are fractions of the sheet.
async function findStickers(j){if(j.boxes?.v===j.approved)return j.boxes.list;const W=300,H=579;
  const d=await sharp(path.join(dir(j.id),`v${j.approved}.png`)).resize(W,H,{fit:'fill'}).ensureAlpha().raw().toBuffer();let clear=0;for(let i=3;i<d.length;i+=4)if(d[i]<12)clear++;const cut=clear>W*H*.02;
  const on=new Uint8Array(W*H);for(let i=0;i<W*H;i++)on[i]=(cut?d[i*4+3]>40:Math.min(d[i*4],d[i*4+1],d[i*4+2])<232)?1:0;
  const m=new Uint8Array(W*H),g=2;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(on[y*W+x])for(let b=-g;b<=g;b++)for(let a=-g;a<=g;a++)if(x+a>=0&&x+a<W&&y+b>=0&&y+b<H)m[(y+b)*W+x+a]=1;
  let L=[];for(let s=0;s<W*H;s++)if(m[s]===1){let a=W,b=H,c=0,e=0,st=[s];m[s]=2;while(st.length){const i=st.pop(),x=i%W,y=(i/W)|0;a=Math.min(a,x);c=Math.max(c,x);b=Math.min(b,y);e=Math.max(e,y);
    for(const n of[x>0?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(n>=0&&n<W*H&&m[n]===1){m[n]=2;st.push(n)}}if((c-a)>W*.14&&(e-b)>H*.07)L.push([a,b,c+1,e+1])}
  L=L.filter((p,i)=>!L.some((o,k)=>k!==i&&o[0]<=p[0]&&o[1]<=p[1]&&o[2]>=p[2]&&o[3]>=p[3]));
  const n=slotsOf(j);if(L.length!==n){const c=n>=9?3:n>=6?2:1,R=Math.ceil(n/c);L=Array.from({length:n},(_,i)=>[(i%c)*W/c,Math.floor(i/c)*H/R,(i%c+1)*W/c,(Math.floor(i/c)+1)*H/R])} // stickers touch: fall back to an even grid
  L.sort((a,b)=>Math.abs((a[1]+a[3])-(b[1]+b[3]))/2>H*.07?(a[1]+a[3])-(b[1]+b[3]):a[0]-b[0]);
  const list=L.map(b=>[b[0]/W,b[1]/H,b[2]/W,b[3]/H].map(z=>+z.toFixed(4)));const k=load(j.id);k.boxes={v:k.approved,list};save(k);return list}
app.get('/api/jobs/:id/stickers',wrap(async(q,r)=>{const j=load(q.params.id);if(!j.approved)throw fail(409,'Approve this sheet first.');r.json({boxes:await findStickers(j)})}));
app.post('/api/jobs/:id/ornament',wrap(async(q,r)=>{let j=ready(load(q.params.id));if(!pending(j).includes('ornament'))throw fail(409,'Your ornament is already chosen, or is not on this order.');
  const picks=Array.isArray(q.body.picks)?q.body.picks:[];if(!picks.length||picks.length>(pkgOf(j).sides||1))throw fail(400,'Tap the picture you want on your ornament.');
  const px=Math.round(ORN*300),out=[];for(const[i,p]of picks.entries()){const s=load(p.job);if(s.id!==j.id&&s.parent!==j.id||!s.approved)throw fail(400,'Pick a picture from an approved sheet.');
    const b=(await findStickers(s))[p.i];if(!b)throw fail(400,'Pick a picture from the sheet.');const P=8,l=Math.max(0,Math.floor(b[0]*SW)-P),t=Math.max(0,Math.floor(b[1]*SH)-P);
    await sharp(path.join(dir(s.id),`v${s.approved}.png`)).extract({left:l,top:t,width:Math.min(SW,Math.ceil(b[2]*SW)+P)-l,height:Math.min(SH,Math.ceil(b[3]*SH)+P)-t}).resize(px,px,{fit:'contain',background:{r:255,g:255,b:255,alpha:0},kernel:'lanczos3'}).withMetadata({density:300}).png().toFile(path.join(dir(j.id),`o${i+1}.png`));out.push({job:s.id,i:p.i})}
  j=load(j.id);j.done={...j.done,ornament:{picks:out}};save(j);checkReady(j.id);r.json(pub(j))}));

// ---- admin
const sign=x=>crypto.createHmac('sha256',E.ADMIN_PASSWORD).update(x).digest('hex'),same=(a,b)=>crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(),crypto.createHash('sha256').update(b).digest());
const admin=(q,r,n)=>{const[t,s]=(/(?:^|;\s*)adm=([^;]+)/.exec(q.headers.cookie||'')?.[1]||'').split('.');n(s&&+t>Date.now()&&same(s,sign(t))?undefined:fail(401,'Please sign in.'))};
app.post('/admin/login',limit('login',8,15),(q,r)=>{if(!same(String(q.body.password||''),E.ADMIN_PASSWORD))throw fail(401,'That password is not right.');
  const t=String(Date.now()+7*864e5);r.cookie('adm',t+'.'+sign(t),{httpOnly:true,sameSite:'lax',secure:SITE.startsWith('https'),maxAge:7*864e5});r.json({ok:1})});
app.post('/admin/test-email',admin,limit('mail',5,15),wrap(async(q,r)=>{await mail('Test from your sticker site','Your email alerts are working.');r.json({ok:1})}));
app.get('/admin/data',admin,(q,r)=>r.json({mail:mailOn(),live:LIVE,etsy:etsyReady(),etsyKeys:!!E.ETSY_KEYSTRING,made,daily:DAILY,jobs:all(),prompts:Object.fromEntries(Object.keys(PROMPTS).map(k=>[k,promptText(k)]))}));
app.post('/admin/jobs',admin,(q,r)=>{const b=q.body,p=PACKAGES.find(p=>p.id===b.pkg),order=String(b.order||'').replace(/\D/g,'');if(!p||order.length<4||!zipKey(b.zip))throw fail(400,'Fill in the order number (4+ digits), ZIP and package.');
  r.json(newJob({addons:Object.fromEntries(p.extras.filter(k=>b.addons?.[k]).map(k=>[k,true])),order,zip:zipKey(b.zip),pkg:p.id,variation:clean(p,b.variation),qty:Math.max(1,+b.qty||1)}))});
// Removes everything held for an order: photos, art, details, and any extra sheets made from it.
app.post('/admin/jobs/:id/delete',admin,(q,r)=>{const j=load(q.params.id),set=all().filter(x=>x.id===j.id||x.parent===j.id);
  if(j.parent)throw fail(400,'Delete the main sheet. Its extras go with it.');if(set.some(x=>x.status==='working'))throw fail(409,'A sheet is being made right now. Try again in a few minutes.');
  for(const x of set){fs.rmSync(dir(x.id),{recursive:true,force:true});fs.rmSync(jf(x.id),{force:true})}r.json({ok:1,removed:set.length})});
app.post('/admin/jobs/:id/:do',admin,(q,r)=>{const j=load(q.params.id),a=q.params.do;
  if(a==='printed'&&j.status==='approved')j.status='printed';else if(a==='reopen'&&['approved','printed'].includes(j.status)){
    if(!j.parent&&(j.done?.sheet?.job||j.done?.position?.job))throw fail(409,'Extra sheets were already made from this one. Send those back instead.');
    j.status='review';j.approved=null;if(!j.parent){j.done={};j.alerted=false}else{const m=load(j.parent);m.alerted=false;save(m);if(m.done?.ornament?.picks.some(p=>p.job===j.id)){delete m.done.ornament;save(m)}}}
  else if(EXTRAS[a]&&pkgOf(j).extras.includes(a)&&!j.parent&&!j.done?.[a])j.addons={...j.addons,[a]:!j.addons?.[a]};else if(a==='extra')j.maxTries++;else throw fail(400,'That cannot be done now.');r.json(save(j))});
app.put('/admin/prompts/:id',admin,(q,r)=>{if(!Object.hasOwn(PROMPTS,q.params.id)||!String(q.body.text||'').trim())throw fail(400,'The prompt is empty.');fs.writeFileSync(path.join(DATA,'prompts',q.params.id+'.txt'),String(q.body.text).slice(0,8000));r.json({ok:1})});
app.get('/admin/file/:id/:name',admin,(q,r)=>{const j=load(q.params.id);if(!/^(photo\d|v\d+|p\d+|o\d)\.(png|jpg)$/.test(q.params.name))throw fail(404,'Not found');const f=path.resolve(dir(j.id),q.params.name);
  q.query.dl?r.download(f,`${j.order}-${j.pkg}-${q.params.name[0]==='o'?'ornament'+q.params.name[1]:(j.kind?j.kind+'-':'')+j.id.slice(0,4)}-x${j.qty*(j.done?.sheet?.copy&&q.params.name[0]==='v'?2:1)}.png`):r.sendFile(f)});
let oauth=null;
app.get('/admin/etsy',admin,(q,r)=>{const verifier=crypto.randomBytes(32).toString('base64url');oauth={verifier,state:crypto.randomBytes(12).toString('hex')};
  r.redirect('https://www.etsy.com/oauth/connect?'+new URLSearchParams({response_type:'code',client_id:E.ETSY_KEYSTRING,redirect_uri:SITE+'/admin/etsy/done',scope:'transactions_r',state:oauth.state,code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}))});
app.get('/admin/etsy/done',admin,wrap(async(q,r)=>{if(!oauth||q.query.state!==oauth.state||!q.query.code)throw fail(400,'Etsy sign-in did not finish. Try again.');
  await etsyToken({grant_type:'authorization_code',redirect_uri:SITE+'/admin/etsy/done',code:q.query.code,code_verifier:oauth.verifier});oauth=null;r.redirect('/admin.html')}));

app.use(express.static(path.join(__dirname,'public')));
app.use((q,r)=>r.status(404).json({error:'Not found'}));
app.use((e,q,r,n)=>{const s=e.status||(e.code==='LIMIT_FILE_SIZE'?413:500);if(s===500)console.error(e);r.status(s).json({error:e.code==='LIMIT_FILE_SIZE'?'That photo is too big (15 MB limit).':s===500?'Something went wrong. Please try again.':e.message})});
// customer photos and art are deleted after KEEP_DAYS
const sweep=()=>{for(const j of all())if(Date.now()-j.created>KEEP_DAYS*864e5){fs.rmSync(dir(j.id),{recursive:true,force:true});fs.rmSync(jf(j.id),{force:true})}};sweep();setInterval(sweep,36e5).unref();
app.listen(E.PORT||3000,()=>console.log(`Sticker studio on ${SITE} (${LIVE?'live':'test mode, no OpenAI key'})`));
