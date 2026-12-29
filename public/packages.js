// The 7 packages. Names, choices and listing numbers match the MigasGifts Etsy listings (Dec 2026).
// If you rename a variation on Etsy, change it here too. "subject: person" switches on the under-18 rules.
const HOLIDAYS=['Christmas','Thanksgiving','Halloween',"Valentine's Day",'Easter','Cozy winter','Birthday'];
const EVENTS=['Birthday','Quinceañera','Graduation','Christmas','Halloween','Thanksgiving','Wedding','Vacation'];
const COLORS=['Black','White','Gray','Red','Maroon','Orange','Gold','Yellow','Green','Teal','Light blue','Royal blue','Navy','Purple','Pink'];
const STYLE=['3D Cartoon','3D Realistic'];
const PACKAGES=[
{id:'pet',extras:['sheet','ornament'],listing:'4580849075',name:'Pet sticker sheet',subject:'pet',photos:[1,2],slots:9,
 variations:{'Choose Sheet':['9 Pose Personality','6 Pose Holiday','Holiday – Other'],'Choose Style':STYLE},
 fields:[{id:'name',label:"Pet's name",required:true},
  {id:'mood',label:'Personality',options:['A mix of everything','Dramatic and silly','Sassy','Sleepy','Sweet','Moody'],when:['Choose Sheet','9 Pose Personality']},
  {id:'theme',label:'Holiday',options:HOLIDAYS,when:['Choose Sheet','6 Pose Holiday']},
  {id:'theme2',label:'Which holiday or event?',required:true,when:['Choose Sheet','Holiday – Other']},
  {id:'notes',label:'Anything we should not miss?',hint:'Markings, eye color, a short tail',long:true}]},
{id:'buddies',extras:['sheet','ornament'],listing:'4583518264',name:'Pet buddies sheet',subject:'pet',photos:[2,2],slots:6,
 variations:{'Choose Style':['3D Realistic','3D Cartoon']},
 fields:[{id:'name',label:'Both pet names',required:true},{id:'theme',label:'Theme',options:['Everyday best friends',...HOLIDAYS]},
  {id:'notes',label:'Anything we should not miss?',hint:'Which one is bigger, markings, collars',long:true}]},
{id:'memorial',extras:['sheet','ornament'],listing:'4583504774',name:'Pet memorial set',subject:'pet',photos:[1,2],slots:2,variations:{},
 fields:[{id:'style',label:'Style',options:['3D Realistic','3D Cartoon'],etsy:'Style of Sticker'},{id:'name',label:"Pet's name",required:true},{id:'words',label:'Put the name on the stickers?',options:['No, pictures only','Yes, add the name']},{id:'dates',label:'Dates to add',hint:'Optional. Example: 2012 to 2026'},{id:'notes',label:'Special details to preserve',hint:'Markings, a favorite toy, a halo or wings if you would like them',long:true}]},
{id:'character',extras:['sheet'],listing:'4578199815',name:'Photo character sheet',subject:'person',photos:[1,2],slots:9,
 variations:{'Choose Sticker Style':['PERSONALITY','HOLIDAY/Other Event'],'Choose Style Look':STYLE},
 fields:[{id:'scene',label:'Scenes',options:['A bit of everything','Coffee and cozy days','Music and dancing','Sports and outdoors','Books and school','Baking and food','Travel'],when:['Choose Sticker Style','PERSONALITY']},
  {id:'theme',label:'Event',options:EVENTS,when:['Choose Sticker Style','HOLIDAY/Other Event']},
  {id:'color1',label:'Favorite color',options:COLORS},
  {id:'notes',label:'Tell us about them',hint:'Hobbies, outfit, wording and date for an event',long:true,adult:true}]},
{id:'sports',extras:['position','ornament'],sides:2,listing:'4589474197',name:'Sports sticker sheet',photoTip:'Use a photo in uniform. A full body shot is best.',subject:'person',photos:[1,2],slots:6,
 variations:{'Choose Style':STYLE},
 fields:[{id:'scene',label:'Sport',options:['Softball','Baseball','Volleyball','Football','Flag football','Basketball','Soccer','Cheer','Dance','Martial arts']},
  {id:'position',label:'Main position or belt',options:['No set position','Pitcher','Catcher','Shortstop','First base','Second base','Third base','Outfield','Setter','Middle','Outside hitter','Opposite','Libero','Quarterback','Receiver','Lineman','Guard','Forward','Center','Goalkeeper','Midfielder','Defender','White belt','Yellow belt','Orange belt','Green belt','Blue belt','Purple belt','Brown belt','Red belt','Black belt']},
  {id:'number',label:'Jersey number',digits:true},
  {id:'color1',label:'Main uniform color',options:COLORS},{id:'color2',label:'Second color',options:COLORS},
  {id:'notes',label:'Signature details',hint:'Hair, visor, bow, socks, glove',long:true,adult:true}]},
{id:'car',extras:['sheet'],listing:'4637801633',name:'Car sticker sheet',subject:'car',photos:[1,2],slots:3,
 variations:{'Sticker Package':['3D Realistic','3D Cartoon','3 Different Looks']},
 fields:[{id:'name',label:'Year, make and model',required:true},{id:'notes',label:'Details that matter most',hint:'Paint, wheels, stance',long:true},
  {id:'wording',label:'Wording and lettering style',hint:'Example: 707, Old English',when:['Sticker Package','3 Different Looks']}]},
{id:'chibi',extras:[],listing:'4620864584',name:'Custom Chibi Chicano',subject:'character',photos:[0,0],slots:1,
 variations:{'Sticker Sheet':['Chola Vibes Only','Con Dios','Coffee & Chisme','Real Recognize Real','Dream Big','Good Vibes Only','Lil Cholo Big Dreams','Lowrider Girl','Por Vida','Puro Pinche Chicano','Stay Humble','Friends Forever 4','Little Cholo Dreams']},
 fields:[{id:'colors',label:'Colors',required:true,etsy:'Personalization',hint:'Example: pink bandana, gold hoops'},{id:'hat',label:'Hat',hint:'Example: plain black cap. No team or brand logos.'},{id:'notes',label:'Anything else to change?',long:true}]}
];
const slotsFor=(p,v)=>Object.values(v).some(x=>/holiday/i.test(x))?6:p.slots;
const showField=(f,v,adult)=>(!f.when||v[f.when[0]]===f.when[1])&&(!f.adult||adult);
// Paid extras. A buyer who types in one of these boxes on Etsy has bought it. Matched on the box's title.
const EXTRAS={sheet:{label:'Second sheet',match:/additional sheet|second sheet|extra sheet/i},position:{label:'Position stickers',match:/position add/i},ornament:{label:'Ornament',match:/ornament/i}};
const styleOf=j=>j.minor?'3D Cartoon':j.style||j.fields?.style||Object.values(j.variation).find(v=>/^3/.test(v))||'3D Realistic';
const otherStyles=j=>j.minor?[]:['3D Cartoon','3D Realistic'].filter(s=>s!==styleOf(j));
// What the customer still has to choose after approving the main sheet.
const pending=j=>j.parent||!j.approved?[]:Object.keys(EXTRAS).filter(k=>j.addons?.[k]&&!j.done?.[k]);
// Which of Robin's prompts an order uses, and the central idea that goes in the quotes.
const PROMPTS={'standard-cartoon':'Standard, 3D Cartoon','standard-realistic':'Standard, 3D Realistic','sports-cartoon':'Sports, 3D Cartoon','sports-realistic':'Sports, 3D Realistic','holiday-cartoon':'Holiday, 3D Cartoon','holiday-realistic':'Holiday, 3D Realistic','car-realistic':'Car, 3D Realistic','car-cartoon':'Car, 3D Cartoon','car-scene':'Car, park scene (3 Different Looks)','memorial-single':'Pet memorial','chibi-single':'Chibi Chicano'};
const isHoliday=j=>Object.values(j.variation).some(v=>/holiday/i.test(v))||j.pkg==='buddies'&&j.fields.theme!=='Everyday best friends';
// Packages whose prompt draws one sticker at a time. The server lays them out on the sheet, top to bottom.
function piecesFor(j){const cart=styleOf(j)==='3D Cartoon',f=j.fields||{};
 if(j.pkg==='chibi')return[{key:'chibi-single'}];
 if(j.pkg==='memorial')return[{key:'memorial-single',design:'In the Clouds'},{key:'memorial-single',design:'Rainbow Bridge'}];
 if(j.pkg==='car')return!j.style&&j.variation['Sticker Package']==='3 Different Looks'?[{key:'car-scene'},{key:'car-realistic'},{key:'car-cartoon',text:f.wording}]:[{key:cart?'car-cartoon':'car-realistic',repeat:3}];
 return null}
const promptKey=j=>(j.pkg==='sports'?'sports':isHoliday(j)?'holiday':'standard')+(styleOf(j)==='3D Realistic'?'-realistic':'-cartoon');
function ideaFor(j){const f=j.fields||{},who=f.name||'The person in the photo',is=j.pkg==='buddies'?'are':'is',low=s=>s[0].toLowerCase()+s.slice(1);
 if(j.pkg==='memorial')return`Remembering ${who}`;if(j.pkg==='car')return f.name;if(j.pkg==='chibi')return'';
 if(j.pkg==='sports'){const p=f.position||'',s=['Dance','Cheer','Martial arts'].includes(f.scene)?'doing '+low(f.scene):'playing '+low(f.scene);
  return`The athlete in the photo ${s}${/belt/.test(p)?`, wearing a ${low(p)}`:p&&p!=='No set position'?`, primary position is ${low(p)}`:''}${f.number?`, jersey number is ${f.number}`:''}, uniform colors are ${low(f.color1)} and ${low(f.color2)}`}
 const c=f.color1?`, favorite color is ${low(f.color1)}`:'';
 if(isHoliday(j)){const t=f.theme2||f.theme;return(t==='Graduation'?`${who} is graduating in a ${low(f.color1)} cap and gown`:t==='Halloween'?`${who} ${is} in Halloween costumes`:t==='Birthday'?`${who} ${is} celebrating a birthday`:/^(Wedding|Quinceañera|Vacation)$/.test(t)?`${who} is celebrating a ${low(t)}`:`${who} ${is} ready for ${t} and loves all the decorations`)+(t==='Graduation'?'':c)}
 if(j.pkg==='buddies')return`${who} being best friends: cuddling, playing, matching poses, sharing a blanket, getting into mischief`;
 if(j.pkg==='pet')return f.mood==='A mix of everything'?`${who} being dramatic, silly, sassy, sleepy, excited and sweet`:`${who} being ${low(f.mood)}`;
 return(f.scene==='A bit of everything'?`${who} showing off their personality: happy, dramatic, silly, confident, cozy`:`${who} enjoying ${low(f.scene)}`)+c}
// Changes a customer may ask for when the person pictured is under 18 (picked from a list, never typed).
const SAFE_CHANGES=['Fix the arms, legs or fingers','Fix the uniform or number','Replace any back view or cut-off pose with a front-facing one','Look more like the photo','Use different poses','Brighter colors','Softer colors','Bigger smile','Simpler backgrounds'];
// One-sticker fixes, named by where the sticker sits on the sheet.
const spotsFor=j=>{const n=j.kind==='position'?2:slotsFor(PACKAGES.find(p=>p.id===j.pkg),j.variation);return n>=9?['top left','top center','top right','middle left','center','middle right','bottom left','bottom center','bottom right']:n>=6?['top left','top right','middle left','middle right','bottom left','bottom right']:['top','bottom']};
const safeChanges=j=>[...spotsFor(j).map(s=>`New pose for the ${s} sticker`),...SAFE_CHANGES,'Match the hair in the photo exactly'];
if(typeof module!=='undefined')module.exports={PACKAGES,EXTRAS,slotsFor,showField,SAFE_CHANGES,safeChanges,styleOf,otherStyles,pending,PROMPTS,promptKey,piecesFor,ideaFor};
