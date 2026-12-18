import {add, button, clearContent, listen} from './dom.ts';
import {defaults, type Preferences} from './network.ts';
export type Change = 'filter' | 'color' | 'display' | 'forces';
type Check = 'hierarchy' | 'references' | 'tags' | 'attachments' | 'existing' | 'orphans' | 'folders' | 'arrows' | 'labels' | 'clickOpen';
type Slider = 'depth' | 'opacity' | 'threshold' | 'font' | 'size' | 'width' | 'center' | 'repel' | 'pull' | 'distance';
interface Actions {
  change(kind: Change, delay?: number): void;
  close(): void;
  release(): void;
  restart(): void;
  refresh(): void;
}
const swatches = ['#d06340','#2c9b8e','#9471cb','#4581d4','#ca5685','#b78b26','#769e50'];
const tabs = ['筛选','配色','显示','力场'];
const help = '空格表示同时满足。支持 path:、file:、tag: 和减号排除。含空格的词可加双引号。';
export class Settings {
  private container: HTMLElement;
  private prefs: Preferences;
  private actions: Actions;
  private clickOpen: boolean;
  constructor(container: HTMLElement, prefs: Preferences, clickOpen: boolean, actions: Actions) {
    this.container = container;
    this.prefs = prefs;
    this.actions = actions;
    this.clickOpen = clickOpen;
  }
  private toggle(body: HTMLElement, key: Check, label: string, kind: Change) {
    const row = add(body,'label','setting');
    add(row,'span','setting-label',label);
    const input = add(row,'input','switch');
    input.type = 'checkbox';
    input.dataset.option = key;
    input.checked = this.prefs[key];
    listen(input,'change',() => {
      this.prefs[key] = input.checked;
      this.actions.change(kind);
    });
  }
  private range(body: HTMLElement,key: Slider,label: string,min: number,max: number,step: number,
                change: Change, unit = '') {
    // Native range supplies keyboard and assistive actions. The separate hit
    // surface keeps Chromium's range default action out of the touch stream.
    const row = add(body,'div','setting-range');
    const text = add(row,'span','setting-label',label);
    const value = add(text,'span','value');
    const bar = add(row,'div','adjust');
    const less = button(bar,'减小'+label,'decrease-'+key,() => set(input.valueAsNumber-step),'minus',true);
    const surface = add(bar,'div','slider');
    const input = add(surface,'input','range');
    input.type = 'range';
    input.setAttribute('aria-label',label);
    input.dataset.option = key;
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(this.prefs[key]);
    const track = add(surface,'span','track');
    track.setAttribute('aria-hidden','true');
    add(track,'span','thumb');
    const more = button(bar,'增大'+label,'increase-'+key,() => set(input.valueAsNumber+step),'plus',true);
    const render = () => {
      const n = input.valueAsNumber;
      track.style.setProperty('--bf-at',100*(n-min)/(max-min)+'%');
      value.textContent = n+unit;
      input.setAttribute('aria-valuetext',n+unit);
      less.disabled = n <= min;
      more.disabled = n >= max;
    };
    const set = (n: number) => {
      input.valueAsNumber = Math.min(max,Math.max(min,min+Math.round((n-min)/step)*step));
      if (input.valueAsNumber === this.prefs[key]) return;
      this.prefs[key] = input.valueAsNumber;
      render();
      this.actions.change(change,change === 'filter' ? 120 : 0);
    };
    render();
    listen(input,'input',() => set(input.valueAsNumber));
    let pointer: number | undefined, x = 0, y = 0, start = 0, span = 1, locked = false;
    const cancel = () => { pointer = undefined; locked = false; };
    listen(surface,'pointerdown',e => {
      if (pointer !== undefined || !e.isPrimary || e.button !== 0) { cancel(); return; }
      pointer=e.pointerId; x=e.clientX; y=e.clientY; start=input.valueAsNumber;
      span = Math.max(1,track.getBoundingClientRect().width);
      try { surface.setPointerCapture(pointer); } catch { cancel(); }
    });
    listen(surface,'pointermove',e => {
      if (pointer !== e.pointerId) return;
      const dx=e.clientX-x, dy=e.clientY-y;
      if (!locked) {
        const slop=e.pointerType==='mouse' ? 3 : 8;
        if (Math.max(Math.abs(dx),Math.abs(dy)) < slop) return;
        if (Math.abs(dx) < Math.abs(dy)*1.6) { cancel(); return; }
        locked=true;
        input.focus({preventScroll:true});
      }
      // Relative movement avoids jumping to a distant track contact.
      set(start + dx*(max-min)/span);
    });
    listen(surface,'pointercancel',e=>{
      if(pointer!==e.pointerId) return;
      if (locked) set(start);
      cancel();
    });
    for (const type of ['pointerup','lostpointercapture'] as const)
      listen(surface,type,e => { if (pointer===e.pointerId) cancel(); });
  }
  private filters(body: HTMLElement) {
    const row = add(body,'label','setting-stack');
    add(row,'span','setting-label','筛选文件');
    const input = add(row,'input','field');
    input.type = 'search';
    input.dataset.option = 'query';
    input.value = this.prefs.query;
    input.placeholder = '例如 tag:#海岸 -path:存档';
    input.autocomplete = 'off';
    listen(input,'input',() => {
      this.prefs.query = input.value;
      this.actions.change('filter',180);
    });
    listen(input,'keydown',e => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { this.actions.change('filter'); input.blur(); }
    });
    add(body,'p','hint',help);
    this.toggle(body,'references','显示双链','display');
    this.toggle(body,'tags','标签','filter');
    this.toggle(body,'attachments','附件','filter');
    this.toggle(body,'existing','只显示已创建笔记','filter');
    this.toggle(body,'orphans','孤立文件','filter');
    add(body,'p','hint','关闭“只显示已创建笔记”可见未解析的空心节点。孤立文件按筛选后的引用、已启用的标签和未解析关系判断。层级线与双链显隐不影响判断。');
    add(body,'div','setting-heading','文件夹');
    this.toggle(body,'hierarchy','文件夹层级线','filter');
    this.toggle(body,'folders','按文件夹聚类','forces');
    this.range(body,'depth','分组深度',1,6,1,'filter',' 层');
    add(body,'p','hint','按路径前几层轻柔聚拢、着色。文件夹不会产生双链。');
  }
  private colors(body: HTMLElement) {
    add(body,'p','hint','颜色组优先于文件夹配色。按顺序匹配，第一个符合的组生效。'+help);
    const rules = this.prefs.rules;
    const list = add(body,'div','color-list');
    const update = () => {
      this.actions.change('color');
      this.show(1);
    };
    rules.forEach((rule,index) => {
      const wrap = add(list,'div','color-rule');
      const row = add(wrap,'div','color-row');
      const pick = add(row,'input','color');
      pick.type = 'color';
      pick.dataset.option = 'color';
      pick.setAttribute('aria-label','组 '+(index+1)+' 颜色');
      pick.value = rule.color;
      listen(pick,'input',() => {
        rule.color = pick.value;
        this.actions.change('color',80);
      });
      const input = add(row,'input','field');
      input.type = 'text';
      input.placeholder = 'path:观察 或 #海岸';
      input.dataset.option = 'rule';
      input.setAttribute('aria-label','组 '+(index+1)+' 条件');
      input.value = rule.query;
      listen(input,'input',() => {
        rule.query = input.value;
        this.actions.change('color',160);
      });
      const bar = add(wrap,'div','color-row');
      button(bar,'换色','cycle-color',() => {
        rule.color = pick.value = swatches[(swatches.indexOf(rule.color)+1)%swatches.length];
        this.actions.change('color');
      });
      button(bar,'上移','raise-rule',() => {
        [rules[index-1],rules[index]] = [rules[index],rules[index-1]];
        update();
      },'up').disabled = index === 0;
      button(bar,'删除','remove-rule',() => { rules.splice(index,1); update(); },'close');
    });
    button(body,'新建颜色组','add-rule',() => {
      rules.push({query:'',color:swatches[rules.length%swatches.length]});
      this.show(1);
      const inputs = this.container.querySelectorAll<HTMLInputElement>('[data-option=rule]');
      const input=inputs[inputs.length-1];
      input.focus({preventScroll:true});
      const panel=this.container.querySelector<HTMLElement>('.bf-panel-body')!;
      panel.scrollTop+=input.getBoundingClientRect().top-panel.getBoundingClientRect().top-10;
    },'plus').classList.add('bf-primary');
  }
  private display(body: HTMLElement) {
    this.toggle(body,'arrows','箭头','display');
    this.toggle(body,'labels','显示文字','display');
    this.range(body,'threshold','文字稀疏阈值',0,160,5,'display','%');
    this.range(body,'opacity','文字不透明度',0,100,1,'display','%');
    this.range(body,'font','基准字号',8,18,1,'display',' px');
    this.range(body,'size','节点大小',40,240,5,'display','%');
    this.range(body,'width','线宽',0.25,4,0.25,'display',' px');
    this.toggle(body,'clickOpen','单击打开笔记','display');
    add(body,'p','hint','阈值越高，缩小时越早隐藏次要名称。基准字号对应 100% 缩放。已显示的名称统一使用所选不透明度。按住 Shift 点击可只查看详情。');
  }
  private forces(body: HTMLElement) {
    this.range(body,'center','向心力',0,100,1,'forces');
    this.range(body,'repel','排斥力',0,150,1,'forces');
    this.range(body,'pull','连接吸引力',0,100,1,'forces');
    this.range(body,'distance','连线长度',20,300,2,'forces');
    add(body,'p','hint','连线长度是弹簧的目标长度。拖动可固定节点。自动布局稳定后休眠，拖动放手或更改力场会唤醒。点“自动”可暂停唤醒，点“运行”恢复。');
    const row = add(body,'div','row');
    button(row,'释放全部','unpin-all',this.actions.release,'pin');
    button(row,'重新布局','restart-layout',this.actions.restart,'refresh');
  }
  show(expand = -1) {
    const side = this.container;
    clearContent(side);
    const head = add(side,'div','panel-header');
    add(head,'strong','name','图谱设置');
    button(head,'恢复默认设置','reset-settings',() => {
      Object.assign(this.prefs,defaults(this.clickOpen));
      this.actions.change('filter');
      this.show();
    },'refresh',true);
    button(head,'关闭设置','close-side',this.actions.close,'close',true);
    const body = add(side,'div','panel-body');
    const sections = [this.filters,this.colors,this.display,this.forces];
    let current: {toggle:HTMLButtonElement; content:HTMLElement} | undefined;
    const controls = tabs.map((title,i) => {
      const section = add(body,'div','section');
      const toggle = button(section,title,'tab-'+i,() => {
        const close = current?.toggle === toggle;
        if (current) {
          current.toggle.setAttribute('aria-expanded','false');
          clearContent(current.content);
          current.content.hidden = true;
          current = undefined;
        }
        if (!close) {
          toggle.setAttribute('aria-expanded','true');
          content.hidden = false;
          sections[i].call(this,content);
          current = {toggle,content};
        }
        // Only scroll the panel. scrollIntoView can move the host workspace.
        body.scrollTop += toggle.getBoundingClientRect().top-body.getBoundingClientRect().top-6;
      },'right');
      toggle.setAttribute('aria-expanded','false');
      const content = add(section,'div','controls');
      content.hidden = true;
      return toggle;
    });
    add(body,'p','hint','设置与固定位置仅在当前图谱标签页保留。');
    button(body,'刷新图谱','refresh',this.actions.refresh,'refresh');
    body.scrollTop = 0;
    controls[expand]?.click();
  }
}
