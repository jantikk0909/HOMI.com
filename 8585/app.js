import {createSenseScene} from "./scene.js";
import {parseCSV,annotateReplay} from "./signal.js";
import {sound} from "./sound.js";

const $=id=>document.getElementById(id),esc=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const icon=name=>`<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const text=(id,value)=>{const el=$(id);if(el&&el.textContent!==String(value))el.textContent=value;};
const labels={none:"Без метки",still:"Покой",moving:"Движение",empty:"Зона пуста"};
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
const token=(()=>{const incoming=location.hash.slice(1);try{if(/^[A-Za-z0-9_-]{32}$/.test(incoming)){sessionStorage.setItem("hommi-session-token",incoming);return incoming;}return sessionStorage.getItem("hommi-session-token")||"";}catch{return /^[A-Za-z0-9_-]{32}$/.test(incoming)?incoming:"";}})();
let mode="live",state=null,liveState=null,polling=false,toastTimer,scene=null,animationsPaused=false,slow=false,chartRange=180,lastZoneSignature="",lastEventsSignature="",lastIndicator="",graph=null,assistantOpen=false;
let replay={rows:[],index:0,elapsed:0,playing:false,speed:1,last:performance.now(),name:""};
let zones=loadZones(),wizard={step:0,name:"",type:"living",existing:null};
function loadZones(){try{const parsed=JSON.parse(localStorage.getItem("hommi-sense-zones"));if(Array.isArray(parsed)&&parsed.length&&parsed.length<=12){const filtered=parsed.filter(z=>typeof z.name==="string"&&typeof z.id==="string"&&["living","bedroom","office"].includes(z.type)).map(z=>({...z,name:z.name.slice(0,28),bound:!!z.bound}));if(filtered.length)return filtered;}}catch{}return [{id:"room-01",name:"Моя комната",type:"living",bound:true}];}
function saveZones(){try{localStorage.setItem("hommi-sense-zones",JSON.stringify(zones));}catch{}lastZoneSignature="";renderZones();}
function currentZone(){return zones.find(z=>z.bound)||zones[0];}
function toast(message){text("toast",message);$("toast").hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").hidden=true,4700);}
const timeLabel=at=>new Date(at*1000).toLocaleTimeString("ru-RU",{hour12:false});
const duration=s=>`${String(Math.floor(s/60)).padStart(2,"0")}:${String(Math.floor(s%60)).padStart(2,"0")}`;
async function api(path,data){const response=await fetch(path,{method:data?"POST":"GET",headers:{"X-Hommi-Token":token,...(data?{"Content-Type":"application/json"}:{})},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(5000)});if(!response.ok){let message="Не удалось выполнить запрос.";try{message=(await response.json()).error||message;}catch{}throw Error(message);}return response;}
function noSignal(message){return {now:Date.now()/1000,latest:{ok:false,message,adapters:[]},samples:[],events:[],activity:{state:"no_signal",feature_db:null,threshold_db:null,level:0},baseline:null,calibration:null,calibration_note:"Сначала дождись живого сигнала Wi-Fi.",recording:false,record_count:0,label:"none",phone_online:false,phone_urls:[]};}
async function action(data){if(mode!=="live"){toast("Управление записью доступно в живом режиме. Демо и CSV не смешиваются с измерениями.");return;}try{await(await api("/api/action",data)).json();sound.play(data.action==="record_start"?"connect":data.action==="record_stop"?"stop":"tap");await poll();}catch(error){toast(error.message);}}
async function poll(){if(polling||!token||location.protocol==="file:")return;polling=true;try{liveState=await(await api("/api/state")).json();if(mode==="live")render(liveState);}catch(error){liveState=noSignal(error.name==="TimeoutError"?"Сборщик не отвечает. Проверь окно START_PHONE.cmd.":error.message==="Failed to fetch"?"Связь со сборщиком потеряна. Проверь окно запуска на ноутбуке.":error.message);if(mode==="live")render(liveState);}finally{polling=false;}}
function indicatorInfo(s){const key=s.activity?.state||"no_signal";return {
  no_signal:["Нет сигнала","Ждём свежие измерения Wi-Fi","Ожидание сигнала"],
  uncalibrated:["Нужна калибровка","Собери 30 спокойных отсчётов","Настроим фон связи"],
  calibrating:["Запоминаю фон","Сохраняй положение устройств","Собираем базовую линию"],
  warming_up:["Наблюдаю","Нужно несколько свежих отсчётов","Оцениваем колебания"],
  quiet:["Сигнал спокоен","Низкая активность радиоканала","Спокойный сигнал"],
  active:["Вероятное движение","Повышенная активность радиоканала","Изменения сигнала"]
}[key]||["Наблюдаю","Экспериментальная оценка","Ожидание"] ;}
function render(s){state=s;const a=s.activity||{},info=indicatorInfo(s),live=mode==="live",available=!!s.latest.ok,active=a.state==="active";
  text("rssi",available?s.latest.rssi_dbm:"—");text("stepFeature",a.feature_db===null||a.feature_db===undefined?"—":a.feature_db.toFixed(2));text("activityTitle",info[0]);text("activitySubtitle",info[1]);text("floatingStatus",info[2]);text("signalQuality",available?(mode==="demo"?"Синтетические значения":mode==="csv"?"Из сохранённой записи":"Измерение адаптера ноутбука"):"Измерение недоступно");
  $("stageStatus").classList.toggle("active",active);$("stageFloating").classList.toggle("active",active);$("activityTitle").closest(".metric").classList.toggle("active",active);$("stageStatus").querySelector("span").textContent=available?info[2]:"Ожидание сигнала";
  text("sourceMode",mode==="demo"?"Демонстрация":mode==="csv"?"Воспроизведение CSV":"Живой источник");
  text("sourceMessage",mode==="demo"?"Синтетический сценарий. Данные не получены от оборудования.":mode==="csv"?`${replay.name} · калибровка по первым 30 отсчётам с меткой «Покой», если они есть.`:s.latest.message);
  $("sourceStrip").classList.toggle("demo",!live);$("sourceStrip").querySelector(".source-indicator").classList.toggle("on",available);$("liveReturn").hidden=live;
  text("demoButtonText",mode==="demo"?"Вернуться к измерениям":"Посмотреть демо");text("senseDemoText",mode==="demo"?"Вернуться к измерениям":"Включить демо");text("chartSource",mode==="demo"?"ДЕМОНСТРАЦИЯ / RSSI":mode==="csv"?"АРХИВ CSV / RSSI":"WINDOWS / RSSI");text("liveStatus",mode==="demo"?"Синтетический сценарий":mode==="csv"?"Воспроизведение сохранённого опыта":available?"Опрос Wi-Fi примерно раз в секунду":"Свежие измерения недоступны");$("liveDot").classList.toggle("on",available);
  const canAct=live&&available;$("calibrate").disabled=!canAct||!!s.calibration;$("calibrationProgress").hidden=!s.calibration;$("calibrationProgress").value=s.calibration?.count||0;$("calibrate").closest("article").classList.toggle("calibrating",!!s.calibration);
  text("calibrationCount",s.calibration?String(s.calibration.count).padStart(2,"0"):s.baseline?"OK":"30");text("baselineBadge",s.calibration?"СОБИРАЕМ":s.baseline?"ГОТОВА":"НЕ СОБРАНА");$("baselineBadge").classList.toggle("ready",!!s.baseline);
  text("calibrationNote",mode!=="live"?"Для новой калибровки вернись к живому источнику.":s.calibration?`${s.calibration.count} из 30 отсчётов. Останься неподвижно.`:s.baseline?"Базовая линия готова. Можно начинать опыт.":available?"Примерно 30 секунд. Посиди спокойно, сохраняя положение устройств.":"Сначала подключи ноутбук к Wi-Fi и запусти сборщик.");
  text("recordCount",String(s.record_count||0).padStart(3,"0"));text("recordStatus",s.recording?"ЗАПИСЬ ИДЁТ":"ГОТОВ К ЗАПИСИ");$("recordStatus").classList.toggle("recording",!!s.recording);$("record").classList.toggle("recording",!!s.recording);$("record").querySelector("span:last-child").textContent=s.recording?"Остановить запись":"Начать запись";$("record").disabled=!live||(!s.recording&&(!available||s.record_count>0));$("export").disabled=!live||!s.record_count;$("newSession").hidden=!live||s.recording||!s.record_count;
  document.querySelectorAll("[data-label]").forEach(button=>{button.disabled=!live||!available;button.classList.toggle("selected",button.dataset.label===s.label);});text("currentLabel",(labels[s.label]||labels.none).toUpperCase());
  text("phoneStatus",!live?"Пульт работает в живом режиме":s.phone_online?"Пульт на связи с ноутбуком":"Пульт пока не подключён");$("phoneDot").classList.toggle("on",live&&s.phone_online);$("adapterDot").classList.toggle("on",live&&available);text("adapterShort",live&&available?s.latest.adapter:"Ноутбук Windows");
  updatePhone(s);renderZones();renderEvents(s.events||[]);drawChart(s);$("replayControls").hidden=live;
  if(!live){const total=replay.rows.length?replay.rows.at(-1).at-replay.rows[0].at:0;$("replaySeek").max=Math.max(0,replay.rows.length-1);$("replaySeek").value=replay.index;text("replayTime",`${duration(Math.max(0,replay.rows[replay.index]?.at-(replay.rows[0]?.at||0)))} / ${duration(total)}`);$("replayPlay").innerHTML=icon(replay.playing?"pause":"play");$("replayPlay").setAttribute("aria-label",replay.playing?"Приостановить воспроизведение":"Продолжить воспроизведение");}
  scene?.setActivity(a.level||0,available&&["active","quiet"].includes(a.state)&&!!currentZone().bound);
  if(lastIndicator!==a.state){if(lastIndicator&&["active","quiet"].includes(a.state)){sound.play(a.state);if(assistantOpen&&$("assistantPanel").dataset.context==="auto")updateAssistant("activity");}lastIndicator=a.state;}
}
function updatePhone(s){const urls=mode==="live"?s.phone_urls||[]:[],select=$("phoneAddress"),previous=select.value,signature=JSON.stringify(urls);if(select.dataset.urls!==signature){select.replaceChildren();urls.forEach((url,i)=>{const option=document.createElement("option");option.value=url;try{option.textContent=`${i+1}. ${new URL(url).host}`;}catch{option.textContent="Локальный адрес";}select.append(option);});if(urls.includes(previous))select.value=previous;select.dataset.urls=signature;}select.hidden=!urls.length;$("copyPhone").hidden=!urls.length;text("phoneHelp",mode!=="live"?"Подключение пульта доступно в живом режиме.":urls.length?"Выбери адрес своей домашней сети и открой полную ссылку на телефоне.":"Запусти START_PHONE.cmd, чтобы открыть доступ для телефона. Оба устройства должны быть в одной сети.");}
function renderZones(){const current=currentZone(),signature=JSON.stringify([zones,!!state?.latest.ok,mode]);if(signature===lastZoneSignature)return;lastZoneSignature=signature;text("zoneCount",String(zones.length).padStart(2,"0"));text("activeZoneName",current.name);text("zoneNumber",String(zones.indexOf(current)+1).padStart(2,"0"));$("zoneList").innerHTML=zones.map(zone=>`<button class="zone-item ${zone.id===current.id?"active":""}" data-zone="${esc(zone.id)}" ${zone.id===current.id?'aria-current="true"':""}>${icon(zone.type==="bedroom"?"home":zone.type==="office"?"grid":"home")}<div><strong>${esc(zone.name)}</strong><small>${zone.bound?(state?.latest.ok?(mode==="live"?"Источник на связи":"Сценарий просмотра"):"Ждём Wi-Fi"):"Зона в плане"}</small></div><span class="zone-dot"></span></button>`).join("");scene?.setRoom(current.type);}
$("zoneList").addEventListener("click",event=>{const button=event.target.closest("[data-zone]");if(!button)return;const zone=zones.find(z=>z.id===button.dataset.zone);if(!zone)return;if(zone.bound){scene?.rotate();sound.play("tap");}else openWizard(zone);});
function renderEvents(events){const signature=JSON.stringify(events);if(signature===lastEventsSignature)return;lastEventsSignature=signature;const list=$("events");if(!events.length){list.innerHTML=`<div class="event-placeholder">${icon("history")}<span>Здесь появятся калибровки, ручные метки и изменения активности сигнала.</span></div>`;return;}list.innerHTML=events.slice(0,16).map(event=>`<div class="event-row"><time>${esc(timeLabel(event.at))}</time><span class="event-icon">${icon(event.source==="Индикатор"?"wave":event.source==="Телефон"?"phone":"history")}</span><span>${esc(event.text)}</span><small>${esc(event.source)}</small></div>`).join("");}

function drawChart(s){const svg=$("chart"),width=$("chartContainer").clientWidth,height=$("chartContainer").clientHeight;if(!width||!height)return;const NS="http://www.w3.org/2000/svg",left=47,right=width-12,top=22,bottom=height-36,now=s.now;
  const rows=(s.samples||[]).filter(p=>p.at>=now-chartRange&&p.at<=now+.01),valid=rows.filter(p=>p.valid&&Number.isFinite(p.rssi_dbm)),values=valid.map(p=>p.rssi_dbm);if(s.baseline)values.push(s.baseline.mean);
  let lo=values.length?Math.min(...values)-3:-65,hi=values.length?Math.max(...values)+3:-35;if(hi-lo<12){const middle=(lo+hi)/2;lo=middle-6;hi=middle+6;}lo=Math.max(-130,Math.floor(lo/5)*5);hi=Math.min(0,Math.ceil(hi/5)*5);
  const x=at=>left+(at-now+chartRange)/chartRange*(right-left),y=value=>bottom-(value-lo)/(hi-lo)*(bottom-top);
  svg.setAttribute("viewBox",`0 0 ${width} ${height}`);svg.replaceChildren();const add=(tag,attrs,content)=>{const element=document.createElementNS(NS,tag);for(const [key,value]of Object.entries(attrs))element.setAttribute(key,value);if(content!==undefined)element.textContent=content;svg.append(element);return element;};
  const defs=add("defs",{});defs.innerHTML=`<linearGradient id="signalFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#71d3ff" stop-opacity=".16"/><stop offset="1" stop-color="#71d3ff" stop-opacity="0"/></linearGradient><clipPath id="plotClip"><rect x="${left}" y="${top}" width="${right-left}" height="${bottom-top}"/></clipPath>`;
  const plot=add("g",{"clip-path":"url(#plotClip)"});
  for(let i=0;i<rows.length;i++){const p=rows[i];if(p.label==="moving"){const rect=document.createElementNS(NS,"rect");const next=rows[i+1]?.at||p.at+1;Object.entries({x:Math.max(left,x(p.at)),y:top,width:Math.max(0,Math.min(right,x(next))-Math.max(left,x(p.at))),height:bottom-top,fill:"#4c91e5","fill-opacity":".06"}).forEach(([k,v])=>rect.setAttribute(k,v));plot.append(rect);}}
  const tickCount=width<450?3:4;for(let i=0;i<=tickCount;i++){const value=lo+(hi-lo)*i/tickCount,py=y(value);add("line",{x1:left,x2:right,y1:py,y2:py,stroke:"#91bce31a","stroke-width":".7","stroke-dasharray":"2 6"});add("text",{x:left-10,y:py+3,fill:"#728daf","font-size":"10","text-anchor":"end","font-family":"JetBrains Mono"},Math.round(value));}
  add("text",{x:1,y:10,fill:"#6789ad","font-size":"9","font-family":"JetBrains Mono"},"dBm");
  const xTicks=width<450?2:4;for(let i=0;i<=xTicks;i++){const at=now-chartRange+chartRange*i/xTicks;add("text",{x:x(at),y:height-13,fill:"#6682a5","font-size":width<450?"9":"10","text-anchor":i===0?"start":i===xTicks?"end":"middle","font-family":"JetBrains Mono"},timeLabel(at));}
  if(s.baseline){add("line",{x1:left,x2:right,y1:y(s.baseline.mean),y2:y(s.baseline.mean),stroke:"#627f9f","stroke-width":".8","stroke-dasharray":"5 6"});}
  let parts=[],part=[];for(const row of rows){if(!row.valid||row.rssi_dbm===null){if(part.length)parts.push(part);part=[];continue;}if(part.length&&(row.at-part.at(-1).at>2.5||row.adapter_key!==part.at(-1).adapter_key)){parts.push(part);part=[];}part.push(row);}if(part.length)parts.push(part);
  for(const segment of parts){const d=segment.map((p,i)=>(i?"L":"M")+x(p.at).toFixed(2)+","+y(p.rssi_dbm).toFixed(2)).join(" ");if(segment.length>1)add("path",{d:d+` L${x(segment.at(-1).at)},${bottom} L${x(segment[0].at)},${bottom} Z`,fill:"url(#signalFill)","clip-path":"url(#plotClip)"});add("path",{d,fill:"none",stroke:"#81dfff","stroke-width":"1.7","stroke-linejoin":"round","stroke-linecap":"round","clip-path":"url(#plotClip)"});}
  if(valid.length){const last=valid.at(-1);add("circle",{cx:x(last.at),cy:y(last.rssi_dbm),r:3,fill:"#b0ecff"});}
  add("line",{id:"hoverLine",x1:0,x2:0,y1:top,y2:bottom,stroke:"#74baff66","stroke-width":"1",visibility:"hidden"});add("circle",{id:"hoverDot",cx:0,cy:0,r:4,fill:"#c2eeff",visibility:"hidden"});
  if(valid.length){const rssiVals=valid.map(p=>p.rssi_dbm),minVal=Math.min(...rssiVals),maxVal=Math.max(...rssiVals),avgVal=rssiVals.reduce((a,b)=>a+b,0)/rssiVals.length,stdVal=Math.sqrt(rssiVals.reduce((a,v)=>a+(v-avgVal)**2,0)/rssiVals.length);text("statMinRssi",`${minVal} dBm`);text("statAvgRssi",`${avgVal.toFixed(1)} dBm`);text("statMaxRssi",`${maxVal} dBm`);text("statSpreadRssi",`${stdVal.toFixed(2)} dB`);}else{text("statMinRssi","—");text("statAvgRssi","—");text("statMaxRssi","—");text("statSpreadRssi","—");}
  $("chartEmpty").hidden=!!valid.length;graph={valid,x,y,width,height,left,right};svg.setAttribute("aria-label",`Уровень Wi-Fi-сигнала в dBm за ${chartRange} секунд. ${valid.length} допустимых отсчётов. ${mode==="demo"?"Все значения синтетические.":""}`);
}
$("chartContainer").addEventListener("pointermove",event=>{if(!graph?.valid.length)return;const r=$("chartContainer").getBoundingClientRect(),px=event.clientX-r.left;let closest=graph.valid[0];for(const p of graph.valid)if(Math.abs(graph.x(p.at)-px)<Math.abs(graph.x(closest.at)-px))closest=p;const gx=graph.x(closest.at),gy=graph.y(closest.rssi_dbm),line=$("hoverLine"),dot=$("hoverDot");if(!line||!dot)return;line.setAttribute("x1",gx);line.setAttribute("x2",gx);line.setAttribute("visibility","visible");dot.setAttribute("cx",gx);dot.setAttribute("cy",gy);dot.setAttribute("visibility","visible");const tip=$("chartTooltip");tip.innerHTML=`${esc(timeLabel(closest.at))} &nbsp; <strong>${closest.rssi_dbm} dBm</strong><br>Метка: ${esc(labels[closest.label]||labels.none)}`;tip.hidden=false;tip.style.left=Math.max(12,Math.min(graph.width-190,gx+18))+"px";tip.style.top=Math.max(55,gy)+"px";});
$("chartContainer").addEventListener("pointerleave",()=>{$("chartTooltip").hidden=true;$("hoverLine")?.setAttribute("visibility","hidden");$("hoverDot")?.setAttribute("visibility","hidden");});
document.querySelectorAll("[data-range]").forEach(button=>button.addEventListener("click",()=>{chartRange=Number(button.dataset.range);document.querySelectorAll("[data-range]").forEach(b=>b.classList.toggle("active",b===button));if(state)drawChart(state);sound.play();}));

function makeDemo(){const start=Date.now()/1000-55,rows=[];for(let i=0;i<210;i++){const cycle=i%150,moving=(cycle>=32&&cycle<62)||(cycle>=93&&cycle<124),quietValue=-44+Math.round(Math.sin(i*.7)*.5),value=moving?Math.round(-46+4.1*Math.sin(i*2.31)+1.8*Math.cos(i*.73)):quietValue;rows.push({at:start+i,rssi_dbm:value,valid:true,label:moving?"moving":"still",adapter:"Синтетический источник",adapter_key:"demo"});}return annotateReplay(rows);}
function replayState(){const all=replay.rows,at=all[replay.index];if(!at)return noSignal("В записи нет отсчётов.");const history=all.slice(0,replay.index+1),events=[];for(let i=0;i<history.length;i++){if(i===0||history[i].label!==history[i-1].label)events.unshift({at:history[i].at,text:`${mode==="demo"?"Сценарная":"Ручная"} метка: ${labels[history[i].label]||"Без метки"}`,source:mode==="demo"?"Демо":"CSV"});}
  return {now:at.at,latest:{ok:at.valid,rssi_dbm:at.rssi_dbm,adapter:at.adapter,adapters:[],message:"Просмотр записи"},samples:history.filter(p=>p.at>=at.at-180),activity:at.activity,baseline:at.baseline,calibration:null,calibration_note:"",recording:false,record_count:0,label:at.label,phone_online:false,phone_urls:[],events};}
function switchLive(){mode="live";replay.playing=false;lastZoneSignature="";render(liveState||noSignal("Запусти START_PHONE.cmd на ноутбуке. Ссылка из окна запуска содержит код подключения."));poll();sound.play("whoosh");}
function startReplay(rows,name,nextMode="csv",initialIndex=0){mode=nextMode;replay={rows,index:Math.max(0,Math.min(rows.length-1,initialIndex)),elapsed:rows[initialIndex].at-rows[0].at,playing:true,speed:1,last:performance.now(),name};lastZoneSignature="";render(replayState());sound.play("connect");}
function canLeaveLive(){if(mode==="live"&&state?.recording){toast("Сначала останови запись. Так она не потеряется из виду при смене режима.");return false;}return true;}
const toggleDemo=()=>{if(mode==="demo"){switchLive();return;}if(!canLeaveLive())return;startReplay(makeDemo(),"Демонстрационный сценарий","demo",55);scene?.connect();};$("demoToggle").addEventListener("click",toggleDemo);$("senseDemo").addEventListener("click",toggleDemo);$("liveReturn").addEventListener("click",switchLive);
$("importButton").addEventListener("click",()=>{if(canLeaveLive())$("csvInput").click();});
$("csvInput").addEventListener("change",async event=>{const file=event.target.files[0];if(!file)return;try{if(file.size>3_000_000)throw Error("Выбери CSV размером до 3 МБ.");const rows=annotateReplay(parseCSV(await file.text()));startReplay(rows,file.name,"csv");toast("CSV открыт локально. Файл не отправляется в облако.");}catch(error){toast(error.message);}finally{event.target.value="";}});
$("replayPlay").addEventListener("click",()=>{if(replay.index===replay.rows.length-1){replay.elapsed=0;replay.index=0;}replay.playing=!replay.playing;replay.last=performance.now();if(mode!=="live")render(replayState());});
$("replaySeek").addEventListener("input",event=>{replay.index=Number(event.target.value);replay.elapsed=replay.rows[replay.index].at-replay.rows[0].at;replay.last=performance.now();render(replayState());});
$("replaySpeed").addEventListener("click",()=>{replay.speed=replay.speed===1?2:replay.speed===2?4:1;text("replaySpeed",replay.speed+"×");sound.play();});
setInterval(()=>{const now=performance.now(),dt=Math.min(1,(now-replay.last)/1000);replay.last=now;if(mode==="live"||!replay.playing||document.hidden||!replay.rows.length)return;replay.elapsed+=dt*replay.speed;const target=replay.rows[0].at+replay.elapsed;let index=replay.index;while(index+1<replay.rows.length&&replay.rows[index+1].at<=target)index++;if(index!==replay.index){replay.index=index;render(replayState());}if(index===replay.rows.length-1){replay.playing=false;render(replayState());}},180);

async function copy(value){try{await navigator.clipboard.writeText(value);toast("Скопировано.");}catch{const area=document.createElement("textarea");area.value=value;area.style.position="fixed";area.style.opacity="0";document.body.append(area);area.select();const ok=document.execCommand("copy");area.remove();toast(ok?"Скопировано.":"Браузер не смог скопировать ссылку. Используй адрес из окна запуска.");}}
$("copyPhone").addEventListener("click",()=>{copy($("phoneAddress").value);sound.play("connect");});
$("calibrate").addEventListener("click",()=>action({action:"calibrate"}));$("record").addEventListener("click",()=>action({action:state?.recording?"record_stop":"record_start"}));document.querySelectorAll("[data-label]").forEach(button=>button.addEventListener("click",()=>action({action:"label",label:button.dataset.label})));
$("export").addEventListener("click",async()=>{try{const response=await api("/api/export"),blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=`hommi-sense-${new Date().toISOString().replace(/[:.]/g,"-")}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);toast("CSV сохранён. Пропуски измерений остаются пустыми.");sound.play("connect");}catch(error){toast(error.message);}});
$("newSession").addEventListener("click",()=>$("confirmDialog").showModal());$("cancelConfirm").addEventListener("click",()=>$("confirmDialog").close());$("acceptConfirm").addEventListener("click",()=>{$("confirmDialog").close();action({action:"new_session"});});

function openWizard(existing=null){if(!existing&&zones.length>=12){toast("В этой версии можно сохранить до 12 зон планирования.");return;}wizard={step:existing?1:0,name:existing?.name||"",type:existing?.type||"living",existing:existing?.id||null};renderWizard();$("zoneDialog").showModal();sound.play("whoosh");}
function renderWizard(){text("wizardStepNumber",String(wizard.step+1).padStart(2,"0"));$("wizardBack").hidden=wizard.step!==1||!!wizard.existing;document.querySelectorAll(".wizard-track i").forEach((dot,i)=>dot.classList.toggle("active",i<=wizard.step));const body=$("wizardBody");
  if(wizard.step===0){body.innerHTML=`<h2>Дай пространству<br>своё имя.</h2><p>Выбери схему комнаты. Она поможет представить зону — геометрия не измеряется Wi-Fi.</p><label for="zoneNameInput">НАЗВАНИЕ ЗОНЫ</label><input id="zoneNameInput" maxlength="28" autocomplete="off" placeholder="Например, гостиная" value="${esc(wizard.name)}"><label>УСЛОВНАЯ СХЕМА</label><div class="room-type-grid">${[["living","home","Гостиная"],["bedroom","home","Спальня"],["office","grid","Кабинет"]].map(([key,i,name])=>`<button class="room-type ${wizard.type===key?"active":""}" data-type="${key}" aria-pressed="${wizard.type===key}">${icon(i)}${name}</button>`).join("")}</div>`;$("wizardNext").querySelector("span").textContent="Продолжить";body.querySelectorAll("[data-type]").forEach(button=>button.addEventListener("click",()=>{wizard.name=$("zoneNameInput").value;wizard.type=button.dataset.type;renderWizard();sound.play();}));}
  else if(wizard.step===1){const canBind=!!state?.latest.ok;body.innerHTML=`<h2>Соединим<br>зону с сигналом.</h2><p>«${esc(wizard.name)}» будет использовать текущий канал ноутбука. Другие зоны сохранятся как план.</p><div class="wizard-preview"><img id="zonePreview" src="assets/hommi-avatar.png" width="512" height="330" alt="Условная трёхмерная иллюстрация выбранной зоны"><span class="mono">УСЛОВНАЯ 3D-СХЕМА</span></div><div class="wizard-source">${icon("wifi")}<div><strong>${canBind?mode==="live"?"Wi-Fi ноутбука":"Источник просмотра":"Сборщик пока не подключён"}</strong><span>${esc(canBind?state.latest.adapter:"Запусти START_PHONE.cmd и подключи ноутбук к Wi-Fi.")}</span></div><small>${canBind?"ДОСТУПЕН":"ОЖИДАНИЕ"}</small></div><p>Один канал нельзя считать независимыми датчиками нескольких комнат. Положение человека не определяется.</p>`;$("wizardNext").querySelector("span").textContent=canBind?"Привязать источник":"Сохранить как план";requestAnimationFrame(()=>{try{if($("zonePreview")&&scene)$("zonePreview").src=scene.captureRoom(wizard.type);}catch{}});}
  else{body.innerHTML=`<div class="wizard-success"><img src="assets/hommi-avatar.png" width="155" height="155" alt="Робот HOMMI"><h2>${esc(wizard.name)}<br><span class="gradient-text">на твоей карте.</span></h2><p>${state?.latest.ok?"Источник назначен этой зоне. Теперь можно собрать спокойную базовую линию.":"Зона сохранена как план. Подключи сборщик, чтобы назначить ей Wi-Fi-источник."}</p></div>`;$("wizardNext").querySelector("span").textContent="Открыть пространство";}
}
$("addZone").addEventListener("click",()=>openWizard());$("closeZone").addEventListener("click",()=>$("zoneDialog").close());$("wizardBack").addEventListener("click",()=>{wizard.step=0;renderWizard();});
$("wizardNext").addEventListener("click",()=>{if(wizard.step===0){wizard.name=$("zoneNameInput").value.trim();if(!wizard.name){$("zoneNameInput").focus();toast("Дай зоне короткое имя.");return;}wizard.step=1;renderWizard();sound.play("tap");}else if(wizard.step===1){const bound=!!state?.latest.ok;if(bound)zones.forEach(z=>z.bound=false);let zone=zones.find(z=>z.id===wizard.existing);if(zone){zone.bound=bound;}else{zone={id:crypto.randomUUID?.()||"zone-"+Date.now(),name:wizard.name,type:wizard.type,bound};zones.push(zone);}saveZones();wizard.step=2;renderWizard();sound.play("connect");}else{$("zoneDialog").close();transition("ПРОСТРАНСТВО НА СВЯЗИ");scrollToSection($("space"));setTimeout(()=>scene?.connect(),reduced?0:700);}});
function transition(message){const el=$("transitionOverlay");text("transitionText",message);if(reduced||!window.gsap)return;gsap.killTweensOf(el);gsap.timeline().set(el,{visibility:"visible",opacity:0}).to(el,{opacity:1,duration:.25,ease:"power2.out"}).fromTo(el.querySelector("img"),{y:18,scale:.95},{y:0,scale:1,duration:.5,ease:"expo.out"},0).to(el,{opacity:0,duration:.4,delay:.25,ease:"power2.in"}).set(el,{visibility:"hidden"});sound.play("whoosh");}
function report(){return ["HOMMI Sense 0.2","Телефон: Infinix Zero 30","Источник: Windows Native WLAN RSSI",...(liveState?.latest.adapters||[]).map(a=>`Адаптер: ${a.name}; подключён: ${a.connected?"да":"нет"}`),`Состояние: ${liveState?.latest.message||"Нет данных сборщика"}`,"CSI: не собирается; совместимость не подтверждена","SSID, MAC, код подключения и пароли исключены."].join("\n");}
function showDetails(title,paragraphs,copyable=false){text("detailTitle",title);$("detailBody").replaceChildren();for(const content of paragraphs){const p=document.createElement("p");p.textContent=content;$("detailBody").append(p);}$("copyReport").hidden=!copyable;$("detail").showModal();sound.play("tap");}
$("diagnostics").addEventListener("click",()=>showDetails("Диагностика",report().split("\n"),true));$("closeDetail").addEventListener("click",()=>$("detail").close());$("copyReport").addEventListener("click",()=>copy(report()));
$("methodology").addEventListener("click",()=>showDetails("Что именно измеряет HOMMI",["RSSI — общий уровень принимаемого Wi-Fi-сигнала на ноутбуке. Он зависит от условий радиоканала; система не выделяет отражение от конкретного человека.","Экспериментальный индикатор оценивает среднее абсолютное изменение RSSI в окне до 9 отсчётов. Порог — максимум из 1,5 dB и 2,5 среднего изменения при калибровке. Для смены статуса нужны несколько последовательных окон; ручные метки на индикатор не влияют.","«Вероятное движение» означает повышенную активность радиоканала. Это может быть движение человека, устройства или помеха. Указанная величина не является вероятностью, медицинским показателем или точностью алгоритма.","Трёхмерная комната — иллюстрация выбранной зоны. Местоположение и поза человека не измеряются. Визуальная анимация отражает состояние индикатора.","CSI, пульс, дыхание, падения и медицинские события в этой версии не определяются. Тревоги родственникам и вызовы помощи не выполняются.","При воспроизведении CSV индикатор калибруется по первым 30 последовательным корректным отсчётам с ручной меткой «Покой». Если их нет, график доступен без оценки движения. Файл читается в браузере и не отправляется в облако.","Звук включается вручную. Пауза и slow motion меняют только оформление; сбор Wi-Fi и запись продолжаются с обычной скоростью."]));
$("zoneHelp").addEventListener("click",()=>showDetails("Твои зоны",["Зона — название и условная 3D-схема места эксперимента. Доступный Wi-Fi-канал ноутбука назначается одной активной зоне.","Дополнительные комнаты можно сохранить как план. Для независимого мониторинга нескольких комнат понадобятся отдельные подтверждённые источники данных.","Нажми на зону в плане, чтобы назначить ей текущий источник. Планы хранятся только в этом браузере. При перестановке устройств заново собери базовую линию."]));
function updateAssistant(topic){$("assistantPanel").dataset.context=topic==="activity"?"auto":topic;const answers={start:"Начнём с трёх шагов.\n1. Запусти START_PHONE.cmd на ноутбуке.\n2. Собери 30 спокойных отсчётов.\n3. Начни запись и чередуй покой с движением.\nУстройства всё это время остаются на месте.",baseline:"Базовая линия — 30 отсчётов Wi-Fi, пока ты сидишь спокойно. Нажми кнопку в блоке «Поймать спокойствие». Когда появится «Готова», начинай опыт. После перестановки устройств собери её заново.",activity:`Сейчас: ${indicatorInfo(state||noSignal(""))[0]}.\n\nЯ оцениваю колебания Wi-Fi, а не положение человека. Повышенная активность может быть вызвана движением или помехами. Это экспериментальный индикатор.`,phone:"Подключи телефон и ноутбук к одной сети. Запусти START_PHONE.cmd, скопируй полную ссылку в блоке «Устройства» и открой её на телефоне. Часть после # — код текущей сессии. Не закрывай окно сборщика.",sense:"Sense Lab — исследовательский стенд: живой Wi-Fi-канал ноутбука, зоны дома, график и записи CSV. Всё считается локально, без камер и облака. Здесь работает демо-режим, полный — через START_PHONE.cmd на ноутбуке."};text("assistantMessage",answers[topic]||"Привет. Я HOMMI. Помогу провести первый опыт и разобраться в сигнале. Выбери вопрос ниже.");sound.play("hello");}
function toggleAssistant(value){assistantOpen=value;$("assistantPanel").hidden=!value;$("assistantToggle").setAttribute("aria-expanded",String(value));if(value){updateAssistant("intro");if(window.gsap&&!reduced)gsap.fromTo($("assistantPanel"),{y:14,opacity:0},{y:0,opacity:1,duration:.4,ease:"expo.out"});}}
$("assistantToggle").addEventListener("click",()=>toggleAssistant(!assistantOpen));$("assistantClose").addEventListener("click",()=>toggleAssistant(false));document.querySelectorAll("[data-help]").forEach(button=>button.addEventListener("click",()=>updateAssistant(button.dataset.help)));document.addEventListener("keydown",event=>{if(event.key==="Escape"&&assistantOpen)toggleAssistant(false);});
$("rotateView").addEventListener("click",()=>{scene?.rotate();sound.play("whoosh");});

const PARTS={
  health:{num:"01",code:"УЗЕЛ / 01 · RADAR 60 GHZ",tag:"RADAR 60 GHZ",title:"Здоровье под присмотром",location:"Лобный модуль визора",meta:"ГОЛОВА · 60 ГГЦ · БЕЗ КАМЕР",text:"Бесконтактный mmWave-радар 60 ГГц измеряет дыхание и пульс на расстоянии, распознаёт падения за секунды и сразу уведомляет близких.",metrics:[["ЧАСТОТА","60.0 ГГц"],["ПАДЕНИЯ","99.2%"],["ПРИВАТНОСТЬ","Без видео"]],fallbackPos:{x:.50,y:.18}},
  understands:{num:"02",code:"УЗЕЛ / 02 · VOICE AI",tag:"VOICE AI",title:"Живое общение",location:"Боковые кольца и визор",meta:"УШИ И ЭКРАН · 6 МИКРОФОНОВ · ON-DEVICE",text:"Массив из 6 микрофонов с шумоподавлением и локальный голосовой ИИ: узнаёт домочадцев по голосу, напоминает о лекарствах и поддерживает беседу.",metrics:[["МИКРОФОНЫ","6 кан."],["ЭКРАН","8″ · 500 нит"],["ОБРАБОТКА","On-device"]],fallbackPos:{x:.69,y:.27}},
  controls:{num:"03",code:"УЗЕЛ / 03 · ENV SENSORS",tag:"ENV SENSORS",title:"Безопасный дом",location:"Сенсорные решётки корпуса",meta:"КОРПУС · ДЫМ / ГАЗ / ТЕМПЕРАТУРА",text:"Круглосуточный мониторинг воздуха: датчики дыма, бытового газа и температуры замечают опасность на ранней стадии и сразу включают оповещение.",metrics:[["СЕНСОРЫ","Дым · Газ · t°"],["РЕЖИМ","24/7"],["ОПОВЕЩЕНИЕ","Дом + Семья"]],fallbackPos:{x:.42,y:.64}},
  sos:{num:"04",code:"УЗЕЛ / 04 · SOS CORE",tag:"SOS CORE",title:"Кнопка SOS",location:"Грудной модуль вызова",meta:"ГРУДЬ · РЕАКЦИЯ 0.4 С · РЕЗЕРВНЫЙ LTE",text:"Мгновенная связь с родными и экстренными службами одним нажатием. Если радар зафиксировал падение и человек не отвечает — HOMI вызывает помощь сам.",metrics:[["ОТКЛИК","0.4 с"],["КАНАЛ","Wi-Fi + LTE"],["АВТОВЫЗОВ","При падении"]],fallbackPos:{x:.55,y:.48}},
  helps:{num:"05",code:"УЗЕЛ / 05 · MOBILE BASE",tag:"MOBILE BASE",title:"Сам передвигается",location:"Приводная платформа с LiDAR",meta:"БАЗА · LIDAR 360° · ПОРОГИ ДО 15 ММ",text:"Колёсная база с LiDAR и ИК-сенсорами препятствий от 5 см: строит карту квартиры, объезжает домашних животных и сама возвращается на док-станцию.",metrics:[["СКОРОСТЬ","до 0.7 м/с"],["ПОРОГИ","до 15 мм"],["АВТОНОМНОСТЬ","до 14 ч"]],fallbackPos:{x:.61,y:.82}}
};
let activePart=null,heroCardOpen=false;
function buildHotspotLayer(container,prefix){
  if(!container)return;
  container.innerHTML=Object.entries(PARTS).map(([key,info])=>`<button type="button" class="hotspot-pin" data-hotspot="${key}" data-scope="${prefix}" style="--hx:${(info.fallbackPos.x*100).toFixed(1)}%;--hy:${(info.fallbackPos.y*100).toFixed(1)}%" aria-label="${info.num}: ${info.title} (${info.tag})" aria-pressed="false"><span class="hotspot-pulse" aria-hidden="true"></span><span class="hotspot-core">${info.num}</span><span class="hotspot-tag mono">${info.tag}</span></button>`).join("");
}
buildHotspotLayer($("heroHotspots"),"hero");
buildHotspotLayer($("anatomyHotspots"),"anatomy");
function updateHotspotPositions({hero,anatomy}={}){
  const apply=(container,coords)=>{
    if(!container||!coords)return;
    container.querySelectorAll(".hotspot-pin").forEach(pin=>{
      const pt=coords[pin.dataset.hotspot];
      if(!pt||!Number.isFinite(pt.x)||!Number.isFinite(pt.y))return;
      const cx=Math.max(10,Math.min(90,pt.x*100)),cy=Math.max(10,Math.min(88,pt.y*100));
      pin.style.setProperty("--hx",`${cx.toFixed(2)}%`);
      pin.style.setProperty("--hy",`${cy.toFixed(2)}%`);
    });
  };
  apply($("heroHotspots"),hero);
  apply($("anatomyHotspots"),anatomy);
}
function selectPart(part,{showHeroCard=false,silent=false}={}){
  const validPart=part&&PARTS[part]?part:null;
  activePart=validPart;
  scene?.setHighlight(validPart);
  document.querySelectorAll(".hotspot-pin").forEach(pin=>{
    const isAct=pin.dataset.hotspot===validPart;
    pin.classList.toggle("active",isAct);
    pin.setAttribute("aria-pressed",String(isAct));
  });
  document.querySelectorAll(".feature-row[data-part]").forEach(row=>{
    const isAct=row.dataset.part===validPart;
    row.classList.toggle("active",isAct);
    row.setAttribute("aria-pressed",String(isAct));
  });
  const info=validPart?PARTS[validPart]:null;
  text("anatomyCode",info?info.code:"ОБЗОР / 05 УЗЛОВ");
  text("anatomyTitle",info?info.title:"Архитектура заботы HOMI");
  text("anatomyHudTag",info?`H·01 / ${info.tag}`:"H·01 / ALL SYSTEMS");
  text("anatomyHudLocation",info?info.location:"Все модули активны");
  text("anatomyHudDesc",info?info.text:"Выбери любой из пяти модулей слева или на 3D-корпусе робота, чтобы рассмотреть сенсоры и телеметрию узла.");
  const metricsEl=$("anatomyMetrics");
  if(metricsEl){
    const list=info?info.metrics:[["РАДАР","60 ГГц"],["МИКРОФОНЫ","6 кан."],["РЕАКЦИЯ SOS","0.4 с"]];
    metricsEl.innerHTML=list.map(([k,v])=>`<div><span class="mono">${esc(k)}</span><strong>${esc(v)}</strong></div>`).join("");
  }
  if($("anatomyReset"))$("anatomyReset").hidden=!validPart;
  if($("anatomyStage"))$("anatomyStage").classList.toggle("is-focused",!!validPart);
  if(showHeroCard&&info){
    heroCardOpen=true;
    text("heroHotspotTag",info.tag);
    text("heroHotspotTitle",info.title);
    text("heroHotspotText",info.text);
    text("heroHotspotMeta",info.meta);
    const card=$("heroHotspotCard");
    if(card){
      card.hidden=false;
      if(window.gsap&&!reduced&&!animationsPaused)gsap.fromTo(card,{y:10,opacity:0,scale:.97},{y:0,opacity:1,scale:1,duration:.35,ease:"expo.out"});
    }
  }else if(!validPart||!showHeroCard){
    if(!validPart&&$("heroHotspotCard")){heroCardOpen=false;$("heroHotspotCard").hidden=true;}
  }
  if(window.gsap&&!reduced&&!animationsPaused&&$("anatomyHud")){
    gsap.fromTo($("anatomyHud"),{y:6,opacity:.65},{y:0,opacity:1,duration:.35,ease:"power2.out"});
  }
  if(!silent)sound.play(validPart?"scan":"tap");
}
$("heroHotspots")?.addEventListener("click",event=>{
  const pin=event.target.closest(".hotspot-pin");
  if(!pin)return;
  const key=pin.dataset.hotspot;
  if(activePart===key&&heroCardOpen){selectPart(null);}
  else{selectPart(key,{showHeroCard:true});}
});
$("heroHotspotClose")?.addEventListener("click",()=>{heroCardOpen=false;if($("heroHotspotCard"))$("heroHotspotCard").hidden=true;selectPart(null);});
$("heroHotspotMore")?.addEventListener("click",event=>{
  event.preventDefault();
  if($("heroHotspotCard"))$("heroHotspotCard").hidden=true;
  heroCardOpen=false;
  scrollToSection($("features"));
  sound.play("tap");
});
$("anatomyHotspots")?.addEventListener("click",event=>{
  const pin=event.target.closest(".hotspot-pin");
  if(!pin)return;
  const key=pin.dataset.hotspot;
  selectPart(activePart===key?null:key);
});
document.querySelectorAll(".feature-row[data-part]").forEach(row=>{
  row.addEventListener("click",()=>{
    const key=row.dataset.part;
    selectPart(activePart===key?null:key);
  });
  row.addEventListener("keydown",event=>{
    if(event.key==="Enter"||event.key===" "){
      event.preventDefault();
      const key=row.dataset.part;
      selectPart(activePart===key?null:key);
    }
  });
});
$("anatomyReset")?.addEventListener("click",()=>selectPart(null));
$("rotateAnatomy")?.addEventListener("click",()=>{scene?.rotateAnatomy();sound.play("whoosh");});

$("soundToggle").addEventListener("click",async()=>{try{const on=await sound.toggle();$("soundToggle").innerHTML=icon(on?"sound":"mute");$("soundToggle").setAttribute("aria-pressed",String(on));$("soundToggle").setAttribute("aria-label",on?"Выключить звуковые эффекты":"Включить звуковые эффекты");toast(on?"Тихие звуковые эффекты включены.":"Звуковые эффекты выключены.");}catch{toast("Браузер не разрешил воспроизведение звука.");}});
$("motionToggle").addEventListener("click",()=>{animationsPaused=!animationsPaused;document.documentElement.classList.toggle("paused-visuals",animationsPaused);scene?.pause(animationsPaused);$("motionToggle").innerHTML=icon(animationsPaused?"play":"pause");$("motionToggle").setAttribute("aria-pressed",String(animationsPaused));$("motionToggle").setAttribute("aria-label",animationsPaused?"Продолжить анимацию":"Приостановить анимацию");toast(animationsPaused?"Анимация на паузе. Измерения продолжаются.":"Анимация продолжается.");});
$("slowMotion").addEventListener("click",()=>{slow=!slow;scene?.slow(slow);document.documentElement.classList.toggle("slow-visuals",slow);$("slowMotion").setAttribute("aria-pressed",String(slow));toast(slow?"Slow motion · только оформление":"Обычная скорость анимации");});

let lenis=null;function scrollToSection(target){if(!target)return;if(lenis)lenis.scrollTo(target,{offset:-90});else target.scrollIntoView({behavior:reduced?"instant":"smooth",block:"start"});}
document.querySelectorAll('a[href^="#"]').forEach(link=>link.addEventListener("click",event=>{const target=document.querySelector(link.getAttribute("href"));if(target){event.preventDefault();scrollToSection(target);sound.play("tap");}}));
function makeFractal(container){let points=[[0,0],[1,0]],depth=5;for(let d=0;d<depth;d++){const next=[];for(let i=0;i<points.length-1;i++){const a=points[i],b=points[i+1],dx=(b[0]-a[0])/3,dy=(b[1]-a[1])/3;next.push(a,[a[0]+dx,a[1]+dy],[a[0]+1.5*dx-Math.sqrt(3)*dy/2,a[1]+1.5*dy+Math.sqrt(3)*dx/2],[a[0]+2*dx,a[1]+2*dy]);}next.push(points.at(-1));points=next;}const path=points.map((p,i)=>`${i?"L":"M"}${(p[0]*460+20).toFixed(1)},${(250-p[1]*460).toFixed(1)}`).join(" ");container.innerHTML=`<svg viewBox="0 0 500 500" fill="none"><g transform="translate(250 250)">${[0,60,120,180,240,300].map((angle,i)=>`<path d="${path}" transform="rotate(${angle}) translate(-250 -250)" stroke="${i%2?"#79cfff":"#3a76dd"}" opacity="${.7-i*.05}"/>`).join("")}</g></svg>`;}
document.querySelectorAll("[data-fractal]").forEach(makeFractal);
document.querySelectorAll(".hero h1>span,.section-heading h2,.sense-intro h2,.closing h2").forEach(el=>{if(el.querySelector(".mask-line"))return;const line=document.createElement("span");line.className="mask-line";while(el.firstChild)line.append(el.firstChild);el.append(line);});
async function initMotion(){await document.fonts.ready;if(!window.gsap||reduced){$("loadLine").style.opacity=0;return;}gsap.registerPlugin(ScrollTrigger);if(window.Lenis){lenis=new Lenis({lerp:.09,smoothWheel:true,autoRaf:false});lenis.on("scroll",ScrollTrigger.update);gsap.ticker.add(t=>lenis.raf(t*1000));gsap.ticker.lagSmoothing(0);}
  gsap.fromTo($("loadLine"),{scaleX:0},{scaleX:1,duration:1.1,ease:"power2.inOut",onComplete:()=>gsap.to($("loadLine"),{opacity:0,duration:.5})});
  const intro=gsap.timeline({defaults:{ease:"expo.out"}});
  intro.from(".hero-copy .eyebrow",{y:18,opacity:0,duration:.7})
    .from(".hero h1 .mask-line",{yPercent:112,rotate:1.5,duration:1.15,stagger:.13},"<.06")
    .from(".hero-copy>p",{y:18,opacity:0,filter:"blur(7px)",duration:.9,clearProps:"filter"},"<.3")
    .from(".hero-actions>*",{y:16,opacity:0,duration:.7,stagger:.09},"<.18")
    .from(".hero-proof>div",{y:14,opacity:0,duration:.7,stagger:.1},"<.12")
    .from(".hero-art",{opacity:0,scale:.94,y:26,duration:1.5,clearProps:"transform,opacity"},"<.1")
    .from(".hero-bottom",{opacity:0,duration:.8},"<.5");
  addEventListener("pointerdown",()=>intro.progress(1),{once:true});
  gsap.utils.toArray(".section-heading,.metric,.lab-grid,.connection-copy,.connection-art,.bridge-card,.why-card,.feature-row,.anatomy-stage,.stat,.chip-row,.privacy-block,.spec-group,.step-card,.faq-item,.contact-card,.sense-intro-copy").forEach(element=>gsap.from(element,{scrollTrigger:{trigger:element,start:"top 95%",once:true},y:26,opacity:0,duration:.9,ease:"expo.out",clearProps:"transform,opacity"}));
  gsap.utils.toArray(".section-heading h2 .mask-line,.sense-intro h2 .mask-line,.closing h2 .mask-line").forEach(line=>gsap.from(line,{yPercent:112,rotate:1.2,duration:1.05,ease:"expo.out",scrollTrigger:{trigger:line.parentNode,start:"top 88%",once:true}}));
  gsap.utils.toArray(".lead").forEach(el=>gsap.from(el,{opacity:0,y:16,filter:"blur(6px)",duration:.9,ease:"power3.out",clearProps:"filter",scrollTrigger:{trigger:el,start:"top 92%",once:true}}));
  gsap.to(".hero-art",{scrollTrigger:{trigger:".hero",start:"top top",end:"bottom top",scrub:1},y:55,ease:"none"});
  document.querySelectorAll(".main-nav a[href^='#']").forEach(link=>{const section=document.querySelector(link.getAttribute("href"));if(!section)return;ScrollTrigger.create({trigger:section,start:"top 45%",end:"bottom 45%",onToggle:self=>{if(self.isActive){document.querySelectorAll(".main-nav a").forEach(item=>item.classList.remove("nav-active"));link.classList.add("nav-active");}else link.classList.remove("nav-active");}});});
  document.querySelectorAll(".stat strong[data-count]").forEach(el=>{const target=parseFloat(el.dataset.count),decimals=Number(el.dataset.decimals||0),counter={v:0};gsap.to(counter,{v:target,duration:1.5,ease:"power2.out",scrollTrigger:{trigger:el,start:"top 92%",once:true},onUpdate:()=>{el.textContent=counter.v.toFixed(decimals);}});});
  const headerBar=document.querySelector(".header");let lastScroll=0;
  ScrollTrigger.create({start:0,end:"max",onUpdate:self=>{const y=self.scroll();headerBar.classList.toggle("scrolled",y>24);if(y<160)headerBar.classList.remove("is-hidden");else if(y>lastScroll+4)headerBar.classList.add("is-hidden");else if(y<lastScroll-4)headerBar.classList.remove("is-hidden");lastScroll=y;}});
  gsap.to(".scroll-progress",{scaleX:1,ease:"none",scrollTrigger:{start:0,end:"max",scrub:.25}});
  const marqueeSkew=document.querySelector(".marquee-skew");if(marqueeSkew){const skewTo=gsap.quickTo(marqueeSkew,"skewX",{duration:.5,ease:"power3"});ScrollTrigger.create({onUpdate:self=>skewTo(gsap.utils.clamp(-6,6,self.getVelocity()/-350))});}
  document.querySelectorAll(".faq-item").forEach(details=>{
    const summary=details.querySelector("summary"),answer=details.querySelector("p");
    if(!summary||!answer)return;
    summary.addEventListener("click",()=>{
      sound.play("tap");
      if(reduced||animationsPaused||!window.gsap)return;
      if(!details.open){
        requestAnimationFrame(()=>gsap.fromTo(answer,{opacity:0,y:-6},{opacity:1,y:0,duration:.32,ease:"power2.out"}));
      }
    });
  });
  ScrollTrigger.refresh();
  if(matchMedia("(hover:hover) and (pointer:fine)").matches){
    const cursor=$("cursorLight"),xTo=gsap.quickTo(cursor,"x",{duration:.35,ease:"power3"}),yTo=gsap.quickTo(cursor,"y",{duration:.35,ease:"power3"});
    addEventListener("pointermove",event=>{cursor.style.opacity="1";xTo(event.clientX-6);yTo(event.clientY-6);});
    document.querySelectorAll("button,a,[role='button'],summary").forEach(el=>{el.addEventListener("pointerenter",()=>cursor.classList.add("is-hovering"));el.addEventListener("pointerleave",()=>cursor.classList.remove("is-hovering"));});
    document.querySelectorAll(".magnetic").forEach(el=>{el.addEventListener("pointermove",event=>{const r=el.getBoundingClientRect();gsap.to(el,{x:(event.clientX-r.left-r.width/2)*.12,y:(event.clientY-r.top-r.height/2)*.12,duration:.4});});el.addEventListener("pointerleave",()=>gsap.to(el,{x:0,y:0,duration:.8,ease:"elastic.out(1,.4)"}));});
    document.querySelectorAll(".why-card,.bridge-card,.stat,.spec-group,.step-card,.metric,.contact-card,.feature-row,.calibration-card,.record-card").forEach(card=>{
      const tiltable=card.matches(".why-card,.stat,.step-card,.bridge-card");
      card.classList.add("spotlight-card");
      card.addEventListener("pointermove",event=>{
        const r=card.getBoundingClientRect(),px=event.clientX-r.left,py=event.clientY-r.top;
        card.style.setProperty("--mx",`${px.toFixed(1)}px`);
        card.style.setProperty("--my",`${py.toFixed(1)}px`);
        if(tiltable&&!reduced&&!animationsPaused){
          const rx=((py/r.height)-.5)*-4.5,ry=((px/r.width)-.5)*4.5;
          card.style.setProperty("--rx",`${rx.toFixed(2)}deg`);
          card.style.setProperty("--ry",`${ry.toFixed(2)}deg`);
        }
      });
      card.addEventListener("pointerleave",()=>{
        if(tiltable){card.style.setProperty("--rx","0deg");card.style.setProperty("--ry","0deg");}
      });
    });
  }}
function refreshClock(){text("localClock",new Intl.DateTimeFormat("ru-RU",{timeZone:"Asia/Qyzylorda",hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false}).format(new Date())+" / QYZYLORDA");}refreshClock();setInterval(refreshClock,1000);text("copyright","© 2026 HOMI ROBOTICS");
function showFallback(){$("roomFallback").hidden=false;$("heroFallback").hidden=false;if($("anatomyFallback"))$("anatomyFallback").hidden=false;document.documentElement.classList.add("no-webgl");const canvas=document.querySelector(".scene-canvas");if(canvas)canvas.style.display="none";}
try{scene=createSenseScene({hero:$("heroBotView"),anatomy:$("anatomyView"),room:$("roomView"),onHotspotProject:updateHotspotPositions,onError:showFallback});}catch{showFallback();}
render(noSignal(location.protocol==="file:"?"Для 3D и измерений запусти START_PHONE.cmd. Страница открывается через локальный сервер.":token?"Подключаемся к локальному сборщику…":"Запусти START_PHONE.cmd и открой ссылку из окна запуска. Или посмотри демонстрацию."));poll();setInterval(poll,1000);initMotion();new ResizeObserver(()=>{if(state)drawChart(state);}).observe($("chartContainer"));
window.__HOMMI={getView:()=>({mode,activity:state?.activity?.state,latestValid:state?.latest?.ok,recording:state?.recording,zoneCount:zones.length,zoneName:currentZone().name,activePart,scene:scene?.getInfo()||{webgl:false},sound:sound.enabled,replayIndex:replay.index}),setDemo:()=>{if(canLeaveLive())startReplay(makeDemo(),"Демонстрационный сценарий","demo",55);},selectPart};
