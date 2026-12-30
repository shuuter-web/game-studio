const $=id=>document.getElementById(id);
const ja={guide:"縦向きのまま画面を開いてください。Canvas → Pixi → Pixi → Canvas の順に各120枚を計測します。結果は自動送信されません。",start:"計測開始",download:"JSONを保存",copy:"結果をコピー",done:"完了",hidden:"画面が非表示になりました。再計測してください。",mismatch:"ゲーム状態が一致しません",ready:"準備中",bad:"計測失敗"};
const en={guide:"Keep this tab visible in portrait. 120 frames each, Canvas → Pixi → Pixi → Canvas. No automatic upload.",start:"Start",download:"Save JSON",copy:"Copy",done:"Done",hidden:"Tab hidden. Retry.",mismatch:"Game states differ",ready:"Loading",bad:"Failed"};
const t=navigator.language.startsWith("ja")?ja:en;
for(const id of ["guide","start","download","copy"])$(id).textContent=t[id];
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
let interrupted=false;
document.addEventListener("visibilitychange",()=>{if(document.hidden)interrupted=true});
const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now())));
const check=()=>{if(interrupted)throw Error(t.hidden)};
const stats=values=>{
  const sorted=values.slice().sort((a,b)=>a-b);
  return {mean:values.reduce((a,b)=>a+b,0)/values.length,p95:sorted[Math.ceil(values.length*.95)-1]};
};
async function run(mode,at,index){
  const status=text=>$("progress").textContent=(index+1)+"/4 · "+mode+" · "+text;
  status(t.ready);
  const view=document.createElement("iframe");
  view.width=390;view.height=844;
  const scale=Math.min(1,$("stage").clientWidth/390,(innerHeight*.55)/844);
  $("stage").style.height=844*scale+"px";
  view.style.transform="scale("+scale+")";
  view.src="game/index.html?seed=3";
  $("stage").replaceChildren(view);
  const game=view.contentWindow;
  const deadline=performance.now()+120000;
  while(!game.__dtTicks?.length){
    check();
    if(performance.now()>deadline)throw Error("load timeout");
    await new Promise(resolve=>setTimeout(resolve,80));
  }
  const info=game.eval("({version:GAME_VERSION,width:canvas.width,height:canvas.height,dpr,seed:fixedSeedParam})");
  if(info.seed!=="3"||info.width!==390*info.dpr||info.height!==844*info.dpr)throw Error(JSON.stringify(info));
  const render=game.render,minimap=game.drawMinimap;
  game.render=game.drawMinimap=()=>{};
  game.startAutoplay("fire");game.beginRun("fire");
  const elapsed=game.eval("()=>performance.now()-runStartTime");
  while(elapsed()<at){
    check();
    game.__dtStepMany(16,63);
    status(Math.floor(elapsed()/at*100)+"%");
    await pause();
  }
  info.start=elapsed();
  const counts={tiles:0,uploads:0};
  let lost=()=>false;
  if(mode==="pixi"){
    await new Promise((resolve,reject)=>{
      const script=game.document.createElement("script");
      script.onload=resolve;script.onerror=()=>reject(Error("PixiJS"));
      script.src="../pixi.min.js";game.document.head.append(script);
    });
    lost=await game.installTiles(info,counts);
  }
  const state=game.eval("()=>[gameState,runStageNumber,gfxLevel,countFlockNow(),movers.length,cam.x,cam.y,groundTiledLayer.res,buildingTiledLayer.res]");
  game.render=render;game.drawMinimap=minimap;
  const rows=[];
  status("120 frames");
  let previous=await frame();
  for(let i=0;i<120;i++){
    check();
    const start=performance.now();
    game.__dtStep(16);
    const submit=performance.now()-start;
    const snapshot=state();
    const now=await frame();
    rows.push({interval:now-previous,submit,state:snapshot});
    previous=now;
  }
  check();
  if(lost()||!rows.every(row=>row.state[0]==="playing")||(mode==="pixi"&&!counts.tiles))throw Error("Invalid run");
  view.remove();
  return {mode,info,counts,rows,interval:stats(rows.map(r=>r.interval)),step:stats(rows.map(r=>r.submit))};
}
$("copy").onclick=async()=>{
  $("data").select();
  try{await navigator.clipboard.writeText($("data").value)}catch{document.execCommand("copy")}
};
$("start").onclick=async()=>{
  interrupted=false;
  $("results").hidden=true;
  $("start").disabled=$("time").disabled=true;
  const data={at:Number($("time").value),userAgent:navigator.userAgent,dpr:devicePixelRatio,runs:[]};
  try{
    for(const mode of ["canvas","pixi","pixi","canvas"])data.runs.push(await run(mode,data.at,data.runs.length));
    const states=r=>JSON.stringify(r.rows.map(row=>row.state));
    data.match=data.runs.every(r=>states(r)===states(data.runs[0]));
    $("progress").textContent=(data.match?t.done:t.mismatch)+" · rAF mean / p95 (ms)\n"+data.runs.map(r=>r.mode+"  "+r.interval.mean.toFixed(2)+" / "+r.interval.p95.toFixed(2)).join("\n");
  }catch(error){data.error=String(error);$("progress").textContent=t.bad+" "+error}
  finally{
    $("stage").replaceChildren();$("stage").style.height="0";
    $("start").disabled=$("time").disabled=false;
    $("data").value=JSON.stringify(data);
    $("download").href=URL.createObjectURL(new Blob([$("data").value],{type:"application/json"}));
    $("download").download="dt-gpu-"+data.at+".json";
    $("results").hidden=false;
  }
};
