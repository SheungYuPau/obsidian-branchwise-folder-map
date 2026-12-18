import type {Point} from './layout.ts';
import {add,button,listen} from './dom.ts';

export function measureHostGap(el:HTMLElement) {
  const win=el.ownerDocument.defaultView!, vv=win.visualViewport;
  const gap=(vv ? vv.height+vv.offsetTop : win.innerHeight)-el.getBoundingClientRect().bottom;
  const next=Math.floor(gap)+'px';
  if (el.style.getPropertyValue('--bf-host-gap')!==next) el.style.setProperty('--bf-host-gap',next);
}

/** A map-local position. The grip owns capture so a drag never becomes a
 * graph gesture or a click on the neighbouring zoom controls. */
export class ZoomDock {
  readonly label: HTMLButtonElement;
  private root: HTMLElement;
  private dock = {x:8, y:8};
  constructor(private stage:HTMLElement, zoom:(factor:number)=>void, scale:()=>number,
              private boundary:()=>number=()=>Infinity) {
    const root=this.root=add(stage,'div','zoom');
    root.setAttribute('role','group');
    root.setAttribute('aria-label','缩放控件');
    this.bindDock(root);
    button(root,'放大','plus',()=>zoom(1.4),'plus',true);
    this.label=button(root,'原始大小','actual',()=>zoom(1/scale()),undefined,true);
    this.label.textContent='100%';
    button(root,'缩小','minus',()=>zoom(1/1.4),'minus',true);
  }
  bounds() {
    const {x,y}=this.dock;
    return {left:x,top:y,right:x+this.root.offsetWidth,bottom:y+this.root.offsetHeight};
  }
  private bindDock(root: HTMLElement) {
    const handle = button(root,'拖动缩放控件，方向键移动，点按复位','move-zoom',() => {
      if (!dragged) this.place(8,8);
      dragged = false;
    },'grip',true);
    let drag: {id:number; x:number; y:number; start:Point} | undefined;
    let dragged = false;
    listen(handle,'pointerdown',e => {
      if (e.button !== 0 || !e.isPrimary) return;
      dragged = false;
      drag = {id:e.pointerId,x:e.clientX,y:e.clientY,start:this.dock};
      try { handle.setPointerCapture(e.pointerId); } catch { drag=undefined; }
    });
    listen(handle,'pointermove',e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
      if (!dragged && Math.hypot(dx,dy)<4) return;
      dragged=true;
      this.place(drag.start.x+dx,drag.start.y+dy);
    });
    for (const type of ['pointercancel','pointerup','lostpointercapture'] as const)
      listen(handle,type,e => { if (e.pointerId===drag?.id) drag=undefined; });
    listen(handle,'keydown',e => {
      dragged=false;
      const d=e.shiftKey ? 40 : 12;
      const {x,y}=this.dock;
      switch (e.key) {
        case 'ArrowLeft': this.place(x-d,y); break;
        case 'ArrowRight': this.place(x+d,y); break;
        case 'ArrowUp': this.place(x,y-d); break;
        case 'ArrowDown': this.place(x,y+d); break;
        case 'Home': this.place(8,8); break;
        default: return;
      }
      e.preventDefault(); e.stopPropagation();
    });
  }
  place(x=this.dock.x,y=this.dock.y) {
    const stage=this.stage.getBoundingClientRect(), zoom=this.root;
    if (stage.width<2 || stage.height<2) return;
    const edge=Math.min(stage.right,this.boundary());
    zoom.classList.toggle('bf-compact',stage.height<182);
    const compact=Math.max(24,Math.min(32,Math.floor((stage.height-12)/4)));
    zoom.style.setProperty('--bf-compact-height',compact+'px');
    const clamp=(n:number,space:number) => Math.max(4,Math.min(Math.round(n),Math.floor(space)-4));
    this.dock={x:clamp(x,edge-stage.left-zoom.offsetWidth),y:clamp(y,stage.height-zoom.offsetHeight)};
    zoom.style.transform='translate('+this.dock.x+'px,'+this.dock.y+'px)';
  }
}
