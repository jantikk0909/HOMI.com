export class SignalActivity{
  constructor(){this.points=[];this.active=false;this.high=0;this.low=0;}
  reset(){this.points=[];this.active=false;this.high=this.low=0;}
  update(at,value,baseline=null,calibrating=false){
    if(value===null||!Number.isFinite(value)){this.reset();return this.result("no_signal");}
    if(this.points.length&&at-this.points.at(-1).at>2.5)this.reset();
    this.points.push({at,value});this.points=this.points.slice(-9);
    if(calibrating){this.active=false;this.high=this.low=0;return this.result("calibrating");}
    if(!baseline){this.active=false;this.high=this.low=0;return this.result("uncalibrated");}
    const threshold=Math.max(1.5,(baseline.step_mean||0)*2.5);
    if(this.points.length<7)return this.result("warming_up",null,threshold);
    const diff=this.points.slice(1).map((p,i)=>Math.abs(p.value-this.points[i].value));const feature=diff.reduce((a,b)=>a+b,0)/diff.length;
    this.high=feature>threshold?this.high+1:0;this.low=feature<threshold*.65?this.low+1:0;
    if(!this.active&&this.high>=3)this.active=true;if(this.active&&this.low>=3)this.active=false;
    return this.result(this.active?"active":"quiet",feature,threshold);
  }
  result(state,feature=null,threshold=null){return {state,feature_db:feature===null?null:+feature.toFixed(3),threshold_db:threshold===null?null:+threshold.toFixed(3),level:feature!==null&&threshold?Math.min(1,feature/(threshold*2)):0,window_samples:this.points.length,experimental:true};}
}
export function parseCSV(text){
  const records=[];let row=[],field="",quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(c===","&&!quoted){row.push(field);field="";}else if((c==="\n"||c==="\r")&&!quoted){if(c==="\r"&&text[i+1]==="\n")i++;row.push(field);if(row.some(x=>x!==""))records.push(row);row=[];field="";}else field+=c;}
  if(quoted)throw Error("Незакрытая кавычка в CSV.");if(field||row.length){row.push(field);records.push(row);}
  if(records.length<2)throw Error("В CSV нет измерений.");if(records.length>10001)throw Error("Для просмотра выбери запись до 10 000 отсчётов.");
  const header=records.shift().map(x=>x.replace(/^\uFEFF/,"")),index=name=>header.indexOf(name);
  for(const key of ["timestamp_utc","rssi_dbm","valid","manual_label"])if(index(key)<0)throw Error("Это не CSV HOMMI: нет поля "+key);
  let previous=-Infinity;
  const rows=records.map(r=>{const at=Date.parse(r[index("timestamp_utc")])/1000;if(!Number.isFinite(at)||at<=previous)throw Error("Время отсчётов должно идти по возрастанию.");previous=at;const raw=r[index("rssi_dbm")],value=raw?.trim()?Number(raw):NaN,valid=r[index("valid")]==="1"&&Number.isFinite(value)&&value>=-127&&value<0;return {at,rssi_dbm:valid?value:null,valid,label:r[index("manual_label")]||"none",adapter:r[index("adapter")]||"Импорт CSV",adapter_key:"csv"};});
  return rows;
}
export function annotateReplay(rows){
  const indicator=new SignalActivity();let base=[],baseline=null;let previousLabel="";
  return rows.map(row=>{
    if(!baseline){if(row.label==="still"&&row.valid){if(previousLabel!=="still")base=[];base.push(row.rssi_dbm);}else base=[];if(base.length===30){baseline={mean:base.reduce((a,b)=>a+b,0)/30,step_mean:base.slice(1).reduce((a,v,i)=>a+Math.abs(v-base[i]),0)/29};indicator.reset();}}
    previousLabel=row.label;
    const activity=indicator.update(row.at,row.rssi_dbm,baseline,false);
    return {...row,activity,baseline};
  });
}
