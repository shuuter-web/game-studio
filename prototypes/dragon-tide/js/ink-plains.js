const inkPreview = new URLSearchParams(location.search).get("ink") === "1";
function inkPlains() {
  return gameState !== 'title' && !titleBgRun && runStageNumber === 1 && runStageIndex === 0 &&
    worldShape === SHAPE_CONTINENT && flockSpecies === "fire";
}

// 絵の粒は描画順やタイルの焼き直しで変えない。ゲームの乱数列とは独立。
let inkPaper;
function printPaper() {
  if (!inkPaper) {
    const sheet = document.createElement("canvas");
    sheet.width = sheet.height = 512;
    const pen = sheet.getContext("2d"), rng = makeVisualRng(91245);
    pen.fillStyle = "#ffe9c9";
    pen.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 52000; i++) {
      const x = rng()*512, y = rng()*512, length = 1 + rng()**4 * 8;
      pen.strokeStyle = i%3 ? "#9356210e" : "#fff8e955";
      pen.lineWidth = 0.25 + rng()*0.65;
      pen.beginPath();
      pen.moveTo(x,y);
      pen.quadraticCurveTo(x+length*.55,y+rng()*4-2,x+length,y+rng()*4-2);
      pen.stroke();
    }
    inkPaper = ctx.createPattern(sheet,"repeat");
  }
  ctx.save();
  ctx.resetTransform();
  ctx.fillStyle = inkPaper;
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.restore();
}

// 元の地形と街道を薄く刷り、林と草の筆跡を重ねる。
function paintInkGround(c, bounds) {
  c.save();
  drawRiverOnLayer(c,bounds);
  drawInterTownRoadsOnLayer(c);
  drawCountrysideOnLayer(c,bounds);
  drawBridgesOnLayer(c);
  drawTerrainOnLayer(c,bounds);

  c.globalCompositeOperation = "destination-in";
  c.fillStyle = "rgba(0,0,0,.29)";
  c.fillRect(bounds.x0,bounds.y0,bounds.x1-bounds.x0,bounds.y1-bounds.y0);
  c.restore();
  drawRoadsOnLayer(c,bounds);
  const inView = (x,y,r) => layerBoundsHitCircle(bounds,x,y,r);
  c.save();
  for (const patch of groundDetailPatches) {
    if (!inView(patch.x,patch.y,340)) continue;
    c.save();
    c.translate(patch.x,patch.y);
    c.scale(patch.rx,patch.ry);
    const wash = c.createRadialGradient(0,0,0,0,0,1);
    wash.addColorStop(0,patch.light ? "#fffaf15c" : "#91634026");
    wash.addColorStop(1,"#c1966100");
    c.fillStyle=wash;
    c.fillRect(-1,-1,2,2);
    c.restore();
    const rng = makeVisualRng(terrainPartsSeed(patch.x,patch.y,324));
    for (let i=0;i<18;i++) {
      const x = patch.x + rng()*250-125, y = patch.y + rng()*90-45;
      c.fillStyle = "#63534238";
      for (let j=0;j<5;j++) {
        c.beginPath();
        c.moveTo(x,y);
        c.lineTo(x+j*3-5,y-2-rng()*10);
        c.lineTo(x+2,y);
        c.fill();
      }
    }
  }
  for (const grove of forestClusters) {
    if (inView(grove.wx,grove.wy,grove.radius*2+150)) forestTreeParts(grove).forEach(tree => inkPine(c,tree));
  }
  for (const grove of countryWoods) {
    if (inView(grove.x,grove.y,grove.r+100)) countryWoodTreeParts(grove).forEach(tree => inkPine(c,tree));
  }
  for (const tree of backdropGroves) if (inView(tree.x,tree.y,tree.r*3)) inkPine(c,tree);
  c.restore();
}

function inkPine(c,{x,y,r,rot}) {
  c.save();
  c.translate(x,y);
  c.scale(r,r*1.24);
  c.globalAlpha = .60 + .16*Math.sin(rot);
  c.fillStyle = "#514d43";
  c.beginPath();
  c.ellipse(.08,.58,.83,.12,0,0,Math.PI*2);
  c.fill();
  c.fillRect(-.05,-1,.09,1.6);
  const rng = makeVisualRng(terrainPartsSeed(x,y,743));
  for (let i=0;i<11;i++) {
    const side = i%2 ? 1 : -1, h = i*.125-1.14;
    const wide = side*(.19+i*.056+rng()*.22);
    c.fillStyle = i%2 ? "#283136" : "#635b4d";
    c.beginPath();
    c.moveTo(0,h-.3);
    for (let k=10;k>=0;k--) c.lineTo(wide*k*.1,h+rng()*.16+k*.012);
    c.fill();
  }
  c.restore();
}

function inkShape(c,path,fill,edge,width) {
  c.fillStyle = fill;
  c.fill(path);
  if (edge) { c.strokeStyle = edge; c.lineWidth = width; c.stroke(path); }
}

const hutWall = new Path2D("M-8 -1L8 -1L7 6Q0 10 -8 6Z");
const hutRoof = new Path2D("M-11 1Q-4 -4 -1 -10L-2 -14L0 -11L2 -14L1 -10Q5 -4 11 1Q0 5 -11 1");
const storeRoof = new Path2D("M-12 0L-6 -9L5 -10L12 1L5 0L-9 2Z");
function isInkHut(s) {
  return inkPlains() && !s.isBoss && !s._townRole && !s._emplacement &&
    !s._landmark && !s._stone && !s._isWall;
}
function inkHut(c,s, burning = false) {
  c.save();
  if (!burning) c.translate(s.wx,s.wy);
  c.scale(s.radius/10,s.radius/10);
  const rng = makeVisualRng(terrainPartsSeed(s.wx,s.wy,33));
  // 地面に散った墨と屋根の影。隣の家とは異なる筆跡にする。
  for (let i=0; i<16; i++) {
    c.fillStyle = i%3 ? "#47342638" : "#47342665";
    c.fillRect(rng()*27-14,rng()*10+1,rng()*3+.4,rng()*1.7+.5);
  }
  c.fillStyle = "#47342638";
  c.beginPath(); c.ellipse(1,6,12,3,0,0,Math.PI*2); c.fill();
  if (s.fallen && !burning) {
    c.fillStyle = "#4d382c69";
    for (let i=0;i<13;i++) c.fillRect(rng()*16-8,rng()*10-4,rng()*4,-rng()*5);
  } else {
    if (s._houseVariant === "yard") {
      c.strokeStyle="#473d31";
      c.setLineDash([2,1]);
      c.strokeRect(-10,-6,20,16);
      c.setLineDash([]);
      c.scale(.8,.8);
    }
    if (s._houseVariant === "row") c.scale(1.32,.82);
    const shed = s._houseVariant === "row" || s._houseVariant === "store";
    inkShape(c,hutWall,"#c7ab83","#302927",1.2);
    c.fillStyle = "#2b2624"; c.fillRect(-2,1,4,7);
    c.scale(rng()>.5 ? 1 : -1,.88+rng()*.26);
    inkShape(c,shed ? storeRoof : hutRoof,rng()>.5?"#494039":"#64564c","#2a2622",1.1);
    for (let k=-9;k<10;k+=1.5) {
      c.strokeStyle = k<0 ? "#ffedc890" : "#1d1918aa";
      c.lineWidth = .4+rng()*.7;
      c.beginPath(); c.moveTo(k*(shed ? .66 : .2),-8+rng()*4);
      c.lineTo(k,1+rng()*2); c.stroke();
    }
  }
  c.restore();
}

// 翼の後縁は指骨ごとにえぐり、首だけを炎の向きに振る。
const inkWing = new Path2D("M3 1 Q4 -7 7 -11 L9 -15 L6 -13 Q-3 -23 -18 -22 Q-10 -19 -14 -15 Q-7 -15 -11 -10 Q-5 -11 -7 -6 Q-2 -7 -4 1Z");
const wingBones = new Path2D("M4 -12 Q-6 -20 -17 -22 Q-4 -21 6 -13 L-13 -15 Q-4 -16 5 -13 L-10 -10 Q-4 -13 5 -13 L-6 -6Z");
const inkBody = new Path2D("M-12 1Q-7 1 -9 4L-12 6L-7 5L-5 3Q0 5 4 2L1 6L4 5L7 2L7 -2L4 -5L1 -6L4 -2Q0 -5 -5 -3L-8 -5L-12 -6L-9 -4Q-7 -1 -12 -1Z");
const inkHead = new Path2D("M-4 -2 Q0 -1 3 -3L-2 -6L4 -3L2 -5L7 -2L10 -1L11 .7L7 .4L10 1.8L6 1.6L3 3L4 1.9Q0 1 -4 2Z");
function drawInkDragon(i,phase) {
  const red = ["#e92517","#b80e13","#fa351c","#d31716"][i%4];
  const outline = "#fff0cdcd";
  // 尾の先は頭の旋回を遅れて追い、直進中も緩やかに波打つ。
  const turn = boidAngleHistory[(i+1)*TAIL_SEGS-1] - Math.atan2(vy[i],vx[i]);
  const wave = Math.sin(phase*.42+i);
  const tip = 14*Math.sin(turn)+6*wave;
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.moveTo(-6,-2.3);
  ctx.bezierCurveTo(-19,-2-6*wave,-25,tip+5,-38,tip);
  ctx.bezierCurveTo(-28,tip+6,-18,2-6*wave,-6,2.3);
  ctx.fill();
  for (const side of [-1,1]) {
    ctx.save();
    ctx.scale(.84,side*(.57+.28*Math.sin(phase)));
    ctx.transform(1,0,.16*Math.cos(phase),1,0,0);
    inkShape(ctx,inkWing,red,outline,.54);
    inkShape(ctx,wingBones,"#79051966");
    ctx.restore();
  }
  inkShape(ctx,inkBody,"#a70610");
  ctx.translate(4.8,0);
  ctx.rotate(neckAngle[i]);
  inkShape(ctx,inkHead,red);
  ctx.fillStyle="#fff2bf"; ctx.fillRect(5.5,-1.6,1.6,.85);
}

function inkFlame(x,y,dx,dy,index,stage) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(Math.atan2(dy,dx));
  const length = Math.hypot(dx,dy), curl = Math.sin(breathTime*17+index)*4;
  const width = 2.3 + stage*.7;
  for (const side of [-1,1]) {
    ctx.fillStyle = side<0 ? "#c42315cf" : "#ff5a22df";
    ctx.beginPath(); ctx.moveTo(0,0);
    ctx.quadraticCurveTo(length*.4,curl+side*width,length,0);
    ctx.lineTo(length*.88,side*width*2);
    ctx.bezierCurveTo(length*.7,curl-side*width,length*.42,curl+side*width*3,0,0);
    ctx.fill();
  }
  ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(length*.5,curl,length,0);
  ctx.strokeStyle="#ffe297"; ctx.lineWidth=1.1; ctx.stroke();
  for (let i=0;i<7;i++) {
    const a=index+i*2.4+breathTime*6;
    ctx.fillStyle=i%2?"#b91c0d":"#ff7927";
    ctx.fillRect(length+Math.cos(a)*7,Math.sin(a)*7,2+i%3,1.5);
  }
  ctx.restore();
}
function inkBurst(x,y,r,t,alpha,seed) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(seed*2.4);
  ctx.globalAlpha=alpha*(1-t);
  for(let i=0;i<12;i++) {
    ctx.rotate(Math.PI/6);
    ctx.fillStyle=i%2?"#bc1e0d":"#f85515";
    const d=r*(.78+.3*Math.sin(i*51));
    ctx.beginPath();
    ctx.moveTo(0,0); ctx.lineTo(d,-r*.09); ctx.lineTo(d*.6,r*.15); ctx.fill();
    ctx.fillRect(d*1.24,0,2,2);
  }
  ctx.restore();
}
