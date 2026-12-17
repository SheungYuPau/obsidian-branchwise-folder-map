export const S = '观察/海岸/潮汐.md';
export const T = '原理/引力.md';
export const U = '图集/引力.md';
export const Z = '随记/孤岛.md';
export const simple = () => ({
  name: '近岸手册', files: [S, T, U, Z], folders: ['空目录'],
  // Explicit fixture, never inferred from note text.
  resolved: {[S]: {[T]: 2}, [T]: {[S]: 1}},
});

export function gallery() {
  const base = simple();
  base.folders = ['计划/待验证'];
  base.files = [S, T, U, '观察/海岸/风浪.md','观察/海岸/沙丘.md',
    '观察/礁石带/潮池.md','观察/礁石带/贝类.md','原理/月相.md','原理/波的传播.md',
    '图集/海岸线.md','图集/浮标分布.md','记录/清晨.md','记录/涨潮时刻.md',
    '记录/风向变化.md','计划/外出清单.md','计划/安全事项.md','资料/潮汐表.md',
    '资料/观测方法.md','资料/术语卡片.md'];
  base.resolved['记录/清晨.md'] = {[S]: 1, '图集/海岸线.md':1};
  base.resolved['计划/外出清单.md'] = {'资料/潮汐表.md': 1};
  base.resolved[S]['图集/海岸线.md'] = 1;
  base.resolved['观察/海岸/风浪.md'] = {'原理/波的传播.md': 2};
  return base;
}
export function complex() {
  const base = simple();
  base.files.push('观察/海岸/海风.md', '观察/潮线.md', '序.md', '资料.pdf', '说明.canvas');
  Object.assign(base.resolved[S], {[S]:1, [U]:3, '观察/海岸/海风.md':1,'观察/潮线.md':1, '资料.pdf':3, '未解析.md':8});
  base.resolved['观察/海岸/海风.md'] = {[T]:1};
  base.resolved['序.md'] = {[T]:1};
  base.resolved['资料.pdf'] = {[U]:25};
  return base;
}
export function many(count, flat = false) {
  const files = [], resolved = {};
  for (let i = 0; i < count; i++) {
    const branch = '分支' + (i % 24) + '/主题' + (Math.floor(i / 24) % 10) + '/';
    files.push((flat ? '' : branch) + '记录' + String(i).padStart(6, '0') + '.md');
  }
  for (let i = 0; i < count; i++) resolved[files[i]] = {[files[(i + 47) % count]]: 1, [files[(i + 5) % count]]: 2};
  return {name:'合成规模测试', files, folders:[], resolved};
}
export function source(data) {
  const root = {name:'',path:'/',children:[]};
  const seen = new Map([['',root]]);
  function folder(path) {
    if (!path) return root;
    let p = '', f = root;
    for (const name of path.split('/')) {
      p = p ? p + '/' + name : name;
      if (!seen.has(p)) {
        const child = {name,path:p,children:[]};
        f.children.push(child);
        seen.set(p,child);
      }
      f = seen.get(p);
    }
    return f;
  }
  for (const path of data.folders) folder(path);
  for (const path of data.files) {
    const index = path.lastIndexOf('/');
    const name = path.slice(index + 1);
    folder(index >= 0 ? path.slice(0, index) : '').children.push({path, name, extension:name.split('.').pop()});
  }
  return root;
}
