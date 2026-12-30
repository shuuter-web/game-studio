window.installTiles=async function(info,row){
const {width,height}=canvas;
let renderer, gl, stage;
const pixel=new Uint8Array(4);
const cache=new Map(),dirty=new WeakSet();
{
  renderer=new PIXI.WebGLRenderer();
  await renderer.init({width,height,resolution:1,backgroundAlpha:0,antialias:false,preserveDrawingBuffer:true});
  stage=new PIXI.Container();
  gl=renderer.gl;
  info.pixi=PIXI.VERSION;
  info.gl=gl.getParameter(gl.VERSION);
  info.device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL || gl.RENDERER);
  const overlap=window.forEachLayerTileOverlapping;
  window.forEachLayerTileOverlapping=(layer,x,y,right,bottom,visit)=>
    overlap(layer,x,y,right,bottom,tile=>{dirty.add(tile);visit(tile)});
  const repaint=window.repaintTiledLayer;
  window.repaintTiledLayer=layer=>{
    for(const grid of [layer,layer?.pending]) if(grid) for(const tile of grid.tiles.values()) dirty.add(tile);
    return repaint(layer);
  };
}
function pixi(target,layer){
  stage.removeChildren();
  for(const [tile,sprite] of cache) if(!tile.canvas.width){
    sprite.destroy({texture:true,textureSource:true});
    cache.delete(tile);
  }
  const matrix=target.getTransform(),view=viewWorldRect(0);
  for(const tile of layer.tiles.values()){
    const {x,y,w}=tile;
    if(x+w<view.x0||x>view.x1||y+w<view.y0||y>view.y1) continue;
    let sprite=cache.get(tile);
    if(!sprite){
      sprite=new PIXI.Sprite(PIXI.Texture.from(tile.canvas,true));
      sprite.texture.source.scaleMode=target.imageSmoothingEnabled?"linear":"nearest";
      cache.set(tile,sprite);
      row.uploads++;
    }else if(dirty.has(tile)){
      sprite.texture.source.update();
      row.uploads++;
    }
    dirty.delete(tile);
    sprite.x=Math.round(matrix.a*x+matrix.e);
    sprite.y=Math.round(matrix.d*y+matrix.f);
    sprite.width=Math.round(matrix.a*(x+w)+matrix.e)-sprite.x;
    sprite.height=Math.round(matrix.d*(y+w)+matrix.f)-sprite.y;
    stage.addChild(sprite);
    row.tiles++;
  }
  renderer.render({container:stage,clear:true});
}
function copy(target){
  target.save();
  target.resetTransform();
  target.drawImage(renderer.canvas,0,0);
  target.restore();
}
window.drawTiledLayer=(target,layer)=>{if(layer){pixi(target,layer);copy(target)}};return ()=>gl.isContextLost();
};
