'use strict';
const $ = selector => document.querySelector(selector);
const apiUrl = window.SAKINAH_API;
const demo = !apiUrl;
const demoStorageKey = 'sakinah-demo-v1';
const owner = {name:'Keluarga Sakinah',email:'demo@example.test',role:'owner'};
let actor = demo ? owner : null;
let token = '';
let backendVersion = '';
let state = Finance.empty();
let page = 'dashboard';
let scope = 'home';
let form = null;
let syncing = null;
let writing = false;
let revision = 0;
let noticeTimer;
let filters = {};
const month = () => Finance.today().slice(0,7);
const money = n => 'Rp '+(n || 0).toLocaleString('id-ID');
const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iconPaths = {
 dashboard:'<rect x="3" y="3" width="7" height="8" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="3" y="15" width="7" height="6" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/>',
 wallet:'<rect x="3" y="5" width="17" height="15" rx="2"/><path d="M3 8h17m0 3h-6a2 2 0 0 0 0 5h6m-5-2.5h.01"/>',
 income:'<path d="m3 17 6-6 4 4 7-8m-6 0h6v6"/>',
 expense:'<path d="m3 7 6 6 4-4 7 8m-6 0h6v-6"/>',
 transfer:'<path d="M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4"/>',
 accounts:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h4"/>',
 bills:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18m-13 5h4"/>',
 goals:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
 simulation:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8m-8 5h2m4 0h2m-8 4h2m4 0h2"/>',
 reports:'<path d="M4 20h17M7 16v-5m5 5V6m5 10V9"/>',
 history:'<path d="M4 5v5h5M5 10a8 8 0 1 1 1 8m6-11v5l3 2"/>',
 settings:'<path d="M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-5 2v4"/>',
 search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
 bell:'<path d="M6 9a6 6 0 0 1 12 0c0 6 3 7 3 7H3s3-1 3-7m4 10h4"/>',
 refresh:'<path d="M20 5v5h-5M4 19v-5h5M5 10a7 7 0 0 1 12-4l3 4M4 14l3 4a7 7 0 0 0 12-4"/>',
 bolt:'<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>'
};
const icon = key => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(iconPaths[key] || iconPaths.wallet)+'</svg>';
const menus = [
 ['dashboard','Dashboard','dashboard'],['income','Pemasukan','income'],['budget','Kantong Budget','wallet'],['expense','Pengeluaran','expense'],
 ['transfers','Transfer & Mutasi','transfer'],['accounts','Rekening & Dompet','accounts'],['bills','Tagihan & Utang','bills'],['goals','Tabungan & Target','goals'],
 ['simulation','Simulasi Pembagian','simulation'],['reports','Laporan Tahunan','reports'],['history','Riwayat','history'],['settings','Pengaturan','settings']
];
const labels = {income:'Pemasukan',expense:'Pengeluaran',allocate:'Alokasi',accountTransfer:'Transfer rekening',pocketTransfer:'Mutasi kantong',
 account:'Rekening baru',source:'Sumber pemasukan',category:'Kategori anggaran',budget:'Simpan kantong',bill:'Tagihan baru',payBill:'Bayar tagihan',
 goal:'Target tabungan',requestTransfer:'Ajukan mutasi',requestBudget:'Ajukan kantong',review:'Tinjau pengajuan',reviseTx:'Revisi transaksi',user:'Akses keluarga'};
const byId = (key,id) => state[key].find(x=>x.id===id);
const display = (key,id) => byId(key,id)?.name || '—';
const scoped = key => state[key].filter(x => x.scope===scope);
function supportsRevision(version) {
  const [major,minor] = String(version).split('.').map(Number);
  return major > 1 || (major === 1 && minor >= 1);
}
const can = command => actor && Finance.allowed(actor,command) &&
  (command !== 'reviseTx' || demo || supportsRevision(backendVersion));
const title = key => menus.find(item=>item[0]===key)?.[1] || key;
const button = (label,command,{id='',style='primary',glyph=''}={}) =>
  '<button class="'+style+'" data-form="'+command+'" data-id="'+esc(id)+'">'+(glyph?icon(glyph):'')+esc(label)+'</button>';
const link = (label,target) => '<button class="link" data-page="'+target+'">'+esc(label)+'</button>';
const empty = message => '<p class="empty">'+esc(message)+'</p>';
const card = (label,content,extra='',cls='') => '<section class="card '+cls+'"><div class="card-head"><h2>'+esc(label)+'</h2>'+extra+'</div>'+content+'</section>';
const row = (label, detail, value, glyph) => '<div class="row"><div class="item">'+(glyph?'<span class="item-icon">'+icon(glyph)+'</span>':'')+'<div>'+esc(label)+(detail?'<small>'+esc(detail)+'</small>':'')+'</div></div>'+value+'</div>';
const line = (label,value,cls='') => '<div class="line"><span>'+esc(label)+'</span><strong class="'+cls+'">'+esc(value)+'</strong></div>';
const ratio = (n,d) => d ? Math.round(n/d*100) : 0;
const bar = (n,cls='') => '<div class="bar" role="progressbar" aria-label="Kemajuan" aria-valuenow="'+Math.min(100,Math.max(0,n))+'"><span class="'+cls+'" style="width:'+Math.min(100,Math.max(0,n))+'%"></span></div>';
const pageHead = (label,desc,actions='') => '<div class="page-head"><div><div class="title-row"><h1>'+esc(label)+'</h1>'+(page==='dashboard'?'<span class="pill">'+(actor.role==='owner'?'Owner':'Keluarga')+'</span>':'')+(demo?'<span class="pill demo">Data demo</span>':'')+'</div><p>'+esc(desc)+'</p></div><div class="actions">'+actions+'</div></div>';
const scopeOptions = [['home','Rumah tangga'],['business','Usaha']];
const opts = (rows,value) => rows.map(([id,label])=>'<option value="'+esc(id)+'" '+(id===value?'selected':'')+'>'+esc(label)+'</option>').join('');
const optionsFrom = rows => rows.map(x=>[x.id,x.name]);
const scopePick = () => '<label class="filters"><span class="muted">Lingkup</span><select id="scope">'+opts(scopeOptions,scope)+'</select></label>';
const dateLabel = d => new Date(d+'T12:00:00+07:00').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Jakarta'});
const addDays = (d,n) => new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const sum = (rows,fn = x=>x.amount) => rows.reduce((n,x)=>n+fn(x),0);
const transactionRows = () => scoped('tx').filter(t=>
  (!filters.start || t.date>=filters.start) && (!filters.end || t.date<=filters.end) &&
  (!filters.type || filters.type===t.type) && (!filters.account || filters.account===t.account || (t.type==='accountTransfer' && filters.account===t.to)) &&
  (!filters.pocket || filters.pocket===t.pocket || (t.type==='pocketTransfer' && filters.pocket===t.to))
).sort((a,b)=>b.date.localeCompare(a.date));
function seedDemo() {
  let data = Finance.empty(), i = 0;
  const add = (action,input) => {
    const id = 'demo-'+(++i);
    data = Finance.apply(data,{id,action,actor:owner,day:Finance.today(),data:input});
    return id;
  };
  const bank=add('account',{name:'BCA',kind:'bank',opening:9800000});
  const savings=add('account',{name:'Bank Syariah Indonesia',kind:'bank',opening:16800000});
  add('account',{name:'Tunai',kind:'cash',opening:1250000});
  add('account',{name:'GoPay',kind:'wallet',opening:760000});
  const salary=add('source',{name:'Gaji Tetap',kind:'Tetap'});
  const bonus=add('source',{name:'Pendapatan Tambahan',kind:'Tidak tetap'});
  const other=add('source',{name:'Lainnya',kind:'Lainnya'});
  const category=add('category',{name:'Kebutuhan pokok'});
  const budgets=[
    ['Belanja Dapur',6000000,4200000],['Tagihan & Listrik',2500000,2150000],['Cicilan Rumah',3000000,3000000],
    ['Transportasi',1700000,1100000],['Pendidikan Anak',1400000,1000000],['Kesehatan & Obat',1000000,0]
  ].map(([name,target,spent],k)=>({id:add('budget',{name,target,category,priority:k+1}),target,spent}));
  const emergency=add('budget',{name:'Dana Darurat',target:10000000,cycle:'accumulated',priority:7});
  add('income',{account:bank,source:salary,amount:14000000});
  add('income',{account:bank,source:bonus,amount:3200000});
  add('income',{account:bank,source:other,amount:1300000});
  for (const p of budgets) {
    add('allocate',{pocket:p.id,amount:p.target});
    if (p.spent) add('expense',{account:bank,pocket:p.id,amount:p.spent});
  }
  add('allocate',{pocket:emergency,amount:2600000});
  add('accountTransfer',{account:bank,to:savings,amount:1700000,note:'Pindah ke rekening tabungan'});
  add('goal',{name:'Dana Darurat',pocket:emergency,target:10000000,due:addDays(Finance.today(),180),emergency:'yes'});
  add('bill',{name:'Listrik PLN Pascabayar',amount:650000,due:addDays(Finance.today(),1)});
  add('bill',{name:'Internet Rumah',amount:385000,due:addDays(Finance.today(),3)});
  add('bill',{name:'Iuran Keamanan & Kebersihan',amount:150000,due:addDays(Finance.today(),5)});
  return data;
}
function budgetProgress(p,b) {
  const capacity = b.balance+b.spent;
  const percent = ratio(b.spent,capacity);
  return '<div><div class="budget-label"><strong>'+esc(p.name)+'</strong><span class="muted">'+money(b.spent)+' / '+money(capacity)+'</span></div>'+
    bar(percent,percent===100?'ok':percent>=80?'warn':'')+'</div>';
}
function billList(rows, pay=false) {
  return '<div class="list">'+(rows.length?rows.map(b=>row(b.name,(b.remaining?'Jatuh tempo '+dateLabel(b.due):'Lunas')+(b.installments>1?' · '+b.remaining+'/'+b.installments+' cicilan':''),'<strong>'+money(b.amount)+'</strong>'+(pay&&b.remaining&&can('payBill')?button('Bayar','payBill',{id:b.id,style:'link'}):''),'bills')).join(''):empty('Belum ada tagihan pada periode ini.'))+'</div>';
}
function group(rows,key,table) {
  const map = new Map();
  rows.forEach(t=>{const label=display(table,t[key]);map.set(label,(map.get(label)||0)+t.amount);});
  return [...map].sort((a,b)=>b[1]-a[1]);
}
function accountList(rows,b) {
  return '<div class="list">'+(rows.map(a=>row(a.name,'','<strong>'+money(b.accounts[a.id])+'</strong>','accounts')).join('')||empty('Belum ada rekening.'))+'</div>';
}
function dashboard(b) {
  const year = month().slice(0,4);
  const annual = scoped('tx').filter(t=>t.date.startsWith(year));
  const incomes=annual.filter(t=>t.type==='income'), expenses=annual.filter(t=>t.type==='expense');
  const income=sum(incomes), expense=sum(expenses), surplus=income-expense;
  const goals=scoped('goals'), savings=sum(goals,g=>b.pockets[g.pocket]?.balance || 0);
  const firstGoal=goals.find(g=>g.emergency)||goals[0], progress=firstGoal?ratio(b.pockets[firstGoal.pocket].balance,firstGoal.target):0;
  const metric=(label,n,cls,body,period='Tahun '+year)=>card(label,'<div class="number '+cls+'">'+money(n)+'</div>'+body,'<small>'+period+'</small>','stat');
  const breakdown=items=>'<div class="lines">'+(items.slice(0,5).map(([k,v])=>line(k,money(v))).join('')||empty('Belum ada transaksi.'))+'</div>';
  const monthIncome=sum(incomes.filter(t=>t.date.startsWith(month()))), monthExpense=sum(expenses.filter(t=>t.date.startsWith(month())));
  const bills=scoped('bills').filter(x=>x.remaining&&x.due<=addDays(Finance.today(),7)).sort((a,b)=>a.due.localeCompare(b.due));
  const transfers=[...scoped('tx')].reverse().filter(t=>['accountTransfer','pocketTransfer','allocate'].includes(t.type)).slice(0,3);
  return pageHead('Dashboard Keuangan Keluarga','Pantau arus kas, kantong anggaran, dan target tabungan keluarga.',scopePick()+ (can('income')?button('Tambah Pemasukan','income',{glyph:'plus'}):''))+
   '<div class="stats">'+metric('Pemasukan',income,'green',breakdown(group(incomes,'source','sources')))+metric('Pengeluaran',expense,'red',breakdown(group(expenses,'pocket','pockets')))+
   metric('Saldo Bersih',surplus,'',line('Rasio surplus',ratio(surplus,income)+'%','blue')+bar(ratio(surplus,income)))+
   metric('Tabungan & Target',savings,'blue',line(firstGoal?.name||'Target tabungan',progress+'%','blue')+bar(progress,progress>=100?'ok':''),'Saldo saat ini')+'</div>'+
   '<div class="dashboard-columns"><div class="stack">'+
   card('Kantong Anggaran','<div class="budget-grid">'+(scoped('pockets').filter(p=>p.cycle==='monthly').slice(0,6).map(p=>budgetProgress(p,b.pockets[p.id])).join('')||empty('Buat kantong untuk mulai membagi dana.'))+'</div>',link('Kelola Kantong','budget'))+
   card('Tagihan Minggu Ini',billList(bills.slice(0,4)),link('Lihat Tagihan','bills'))+
   card('Transfer Terbaru','<div class="list">'+(transfers.map(t=>row(t.note||labels[t.type],dateLabel(t.date),'<strong>'+money(t.amount)+'</strong>','transfer')).join('')||empty('Belum ada transfer.'))+'</div>',link('Lihat Semua','transfers'))+
   '</div><div class="stack">'+card('Ringkasan Bulan Ini',line('Pemasukan',money(monthIncome),'green')+line('Pengeluaran',money(monthExpense),'red')+
    '<div class="lines">'+line('Saldo bulan berjalan',money(monthIncome-monthExpense))+line('Dana belum terbagi',money(b.pool[scope]),'blue')+'</div>')+
    card('Rekening & Dompet',accountList(scoped('accounts'),b),link('Detail','accounts'))+'</div></div>';
}
function transactionTable(rows) {
  const editable=can('reviseTx');
  return rows.length?'<div class="table-wrap"><table><thead><tr><th>Tanggal</th><th>Tipe</th><th>Rekening</th><th>Kantong</th><th>Catatan</th><th>Bukti</th><th>Nominal</th>'+(editable?'<th>Aksi</th>':'')+'</tr></thead><tbody>'+
   rows.map(t=>'<tr><td>'+dateLabel(t.date)+'</td><td>'+esc(labels[t.type])+'</td><td>'+esc(display('accounts',t.account)+(t.type==='accountTransfer'?' → '+display('accounts',t.to):''))+'</td><td>'+esc(display('pockets',t.pocket)+(t.type==='pocketTransfer'?' → '+display('pockets',t.to):''))+'</td><td>'+esc(t.note||display('sources',t.source))+'</td><td>'+
   (t.attachment&&/^[\w-]+$/.test(t.attachment)?'<button class="link" data-attachment="'+t.attachment+'">Unduh</button>':'—')+'</td><td><strong>'+money(t.amount)+'</strong></td>'+(editable?'<td>'+button('Revisi','reviseTx',{id:t.id,style:'link'})+'</td>':'')+'</tr>').join('')+
   '</tbody></table></div>':empty('Belum ada transaksi yang cocok.');
}
function filterBar() {
  const select=(key,txt,rows)=>'<select data-filter="'+key+'" aria-label="'+txt+'"><option value="">'+txt+'</option>'+opts(rows,filters[key])+'</select>';
  return '<div class="toolbar filters"><input type="date" data-filter="start" aria-label="Tanggal awal" value="'+esc(filters.start)+'"><input type="date" data-filter="end" aria-label="Tanggal akhir" value="'+esc(filters.end)+'">'+
    select('account','Semua rekening',optionsFrom(scoped('accounts')))+select('pocket','Semua kantong',optionsFrom(scoped('pockets')))+
    select('type','Semua tipe',Object.entries(labels).filter(([k])=>['income','expense','allocate','accountTransfer','pocketTransfer'].includes(k)))+'</div>';
}
function reportCharts() {
  const year=filters.year || month().slice(0,4), rows=scoped('tx').filter(t=>t.date.startsWith(year));
  const periods=Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0'));
  const series=periods.map(m=>['income','expense'].map(k=>sum(rows.filter(t=>t.date.startsWith(m)&&t.type===k))));
  let running=sum(scoped('accounts'),a=>a.opening)+sum(scoped('tx').filter(t=>t.date.slice(0,4)<year),t=>t.type==='income'?t.amount:t.type==='expense'?-t.amount:0);
  const balances=series.map(([a,b])=>running+=a-b);
  const max=Math.max(1,...series.flat()), high=Math.max(1,...balances), low=Math.min(0,...balances);
  const x=i=>15+i*23, y=n=>105-(n-low)/(high-low)*90;
  const months='J F M A M J J A S O N D'.split(' ').map((m,i)=>'<text x="'+x(i)+'" y="125" text-anchor="middle">'+m+'</text>').join('');
  const axis='<path d="M3 109h280" stroke="#dfe8f2"/><g font-size="9" fill="#657790">'+months+'</g>';
  const bars=series.map(([a,b],i)=>[a,b].map((v,j)=>'<rect x="'+(x(i)+(j?1:-7))+'" y="'+(107-v/max*92)+'" width="7" height="'+(v/max*92)+'" rx="2" fill="'+(j?'#f06a72':'#1763e6')+'"/>').join('')).join('');
  const trend='<polyline points="'+balances.map((v,i)=>x(i)+','+y(v)).join(' ')+'" fill="none" stroke="#0754db" stroke-width="3"/>'+balances.map((v,i)=>'<circle cx="'+x(i)+'" cy="'+y(v)+'" r="3" fill="#0754db"><title>'+money(v)+'</title></circle>').join('');
  const chart=(content,label)=>'<svg viewBox="0 0 286 131" role="img" aria-label="'+label+'">'+axis+content+'</svg>';
  const spend = new Map();
  rows.filter(t=>t.type==='expense').forEach(t=>{
    const pocket=byId('pockets',t.pocket), category=byId('categories',pocket?.category);
    const k=category?.parent?display('categories',category.parent):category?.name||pocket?.name||'Lainnya';
    spend.set(k,(spend.get(k)||0)+t.amount);
  });
  const categories=[...spend].sort((a,b)=>b[1]-a[1]), total=sum(categories,x=>x[1]), colors=['#0754db','#36a399','#fca54d','#8e7bf1','#ef6b84','#80a9e3'];
  let cursor=0;
  const segments=categories.map(([label,v],i)=>{
    const start=cursor;cursor+=100*v/total;
    return {label,color:colors[i%colors.length],range:start+'% '+cursor+'%',v};
  });
  const pie=segments.length?'<div class="pie" role="img" aria-label="Komposisi pengeluaran" style="background:conic-gradient('+segments.map(s=>s.color+' '+s.range).join(',')+')"></div><div class="legend">'+segments.map(s=>'<span style="--color:'+s.color+'" title="'+money(s.v)+'">'+esc(s.label)+'</span>').join('')+'</div>':empty('Belum ada pengeluaran pada tahun ini.');
  return '<div class="chart-grid">'+card('Pemasukan vs Pengeluaran',chart(bars,'Pemasukan dan pengeluaran per bulan')+'<div class="legend"><span style="--color:#1763e6">Pemasukan</span><span style="--color:#f06a72">Pengeluaran</span></div>','','chart')+
    card('Tren Saldo Rekening',chart(trend,'Tren saldo rekening per bulan')+line('Saldo akhir',money(balances.at(-1))),'','chart')+card('Pengeluaran per Kategori',pie,'','chart')+'</div>';
}
function render() {
  document.querySelectorAll('[data-icon]').forEach(e=>{if(!e.firstChild)e.innerHTML=icon(e.dataset.icon);});
  $('#profile').textContent=actor?.name||'Sakinah Finance';
  $('#role').textContent=actor?(actor.role==='owner'?'Owner':'Anggota keluarga'):'';
  $('#nav').innerHTML=actor?menus.map(([key,label,glyph])=>'<button class="nav-item '+(key===page?'active':'')+'" data-page="'+key+'" '+(key===page?'aria-current="page"':'')+'>'+icon(glyph)+esc(label)+'</button>').join(''):'';
  $('#mobileNav').innerHTML=actor?[
    ['dashboard','Beranda','dashboard'],['budget','Budget','wallet'],['quick','Input Cepat','bolt'],['reports','Laporan','reports'],['menu','Menu','menu']
  ].map(([k,l,i])=>'<button '+(k==='quick'?'data-form="expense" class="mobile-quick"':k==='menu'?'data-menu':'data-page="'+k+'" class="'+(k===page?'active':'')+'"')+'><span>'+icon(i)+'</span>'+l+'</button>').join(''):'';
  document.querySelector('.quick').hidden=!actor;
  if (!actor) return;
  const b=Finance.summary(state), rows=transactionRows(), common=scopePick();
  const show=(desc,actions,body)=>pageHead(title(page),desc,common+actions)+body;
  const grid=(items,fn)=>'<div class="panel-grid">'+(items.map(fn).join('')||card('Belum ada data',empty('Tambahkan data untuk mulai.')))+'</div>';
  const txPage=(command,label)=>show(command==='income'?'Catat dana masuk ke rekening dan bagi ke kantong.':'Catat belanja dari rekening dan kantong anggaran.',can(command)?button(label,command,{glyph:'plus'}):'',card(title(page),filterBar()+transactionTable(rows.filter(t=>t.type===command))));
  let html;
  switch(page) {
    case 'dashboard': html=dashboard(b); break;
    case 'income': html=txPage('income','Tambah Pemasukan'); break;
    case 'expense': html=txPage('expense','Catat Pengeluaran'); break;
    case 'budget': {
      const cmd=can('budget')?'budget':'requestBudget';
      html=show('Kelola anggaran bulanan dan saldo akumulatif.',(can('allocate')?button('Alokasikan Dana','allocate',{style:'secondary'}):'')+button('Tambah Kantong',cmd,{glyph:'plus'}),
        '<div class="stats">'+card('Dana Belum Terbagi','<div class="number blue">'+money(b.pool[scope])+'</div>')+card('Target Penghasilan Minimal','<div class="number">'+money(sum(scoped('pockets').filter(p=>p.cycle==='monthly'),p=>p.target))+'</div><small>Total target kantong bulanan</small>')+'</div>'+
        grid(scoped('pockets'),p=>card(p.name,'<span class="pill">'+(p.cycle==='monthly'?'Bulanan':'Akumulatif')+'</span><div class="number">'+money(b.pockets[p.id].balance)+'</div>'+budgetProgress(p,b.pockets[p.id])+line('Target anggaran',money(p.target))+line('Prioritas',String(p.priority))+button(can('budget')?'Ubah':'Ajukan perubahan',cmd,{id:p.id,style:'link'}))));
      break;
    }
    case 'transfers': {
      const cmd=can('pocketTransfer')?'pocketTransfer':'requestTransfer';
      const pending=state.requests.filter(r=>actor.role==='owner'||actor.email===r.by).slice().reverse();
      const requests='<div class="list">'+(pending.map(r=>row(r.reason,labels[r.action]+' · '+r.by+' · '+({pending:'Menunggu',approved:'Disetujui',rejected:'Ditolak'}[r.status]),
          r.status==='pending'&&can('review')?button('Tinjau','review',{id:r.id,style:'secondary'}):'','transfer')).join('')||empty('Belum ada pengajuan.'))+'</div>';
      html=show('Pindahkan saldo dan tinjau permintaan anggota keluarga.',(can('accountTransfer')?button('Antarrekening','accountTransfer',{style:'secondary'}):'')+button(can('pocketTransfer')?'Antarkantong':'Ajukan Mutasi',cmd),
         '<div class="stack">'+card('Pengajuan Keluarga',requests)+card('Riwayat Transfer & Alokasi',transactionTable(rows.filter(t=>['accountTransfer','pocketTransfer','allocate'].includes(t.type))))+'</div>');
      break;
    }
    case 'accounts':
      html=show('Pantau rekening bank, tunai, dan dompet digital.',can('account')?button('Tambah Rekening','account',{glyph:'plus'}):'',
        grid(scoped('accounts'),a=>card(a.name,'<small>'+({bank:'Bank',cash:'Tunai',wallet:'Dompet digital'}[a.kind])+'</small><div class="number">'+money(b.accounts[a.id])+'</div>'+line('Saldo awal',money(a.opening))+(can('account')?button('Ubah Rekening','account',{id:a.id,style:'link'}):''),icon('accounts')))); break;
    case 'bills': {
      const windowSize=filters.billWindow || 'month';
      const day=Finance.today(), due=scoped('bills').filter(x=>windowSize==='all'||(x.remaining&&(windowSize==='week'?x.due<=addDays(day,7):x.due.slice(0,7)<=month()))).sort((a,b)=>a.due.localeCompare(b.due));
      html=show('Pantau jatuh tempo, cicilan, dan pembayaran.',can('bill')?button('Tambah Tagihan','bill',{glyph:'plus'}):'',
       card('Kalender Jatuh Tempo','<div class="toolbar filters"><select data-filter="billWindow" aria-label="Rentang tagihan">'+opts([['week','7 hari ke depan'],['month','Bulan ini'],['all','Semua tagihan']],windowSize)+'</select></div>'+billList(due,true)));
      break;
    }
    case 'goals':
      html=show('Lacak tabungan berdasarkan saldo kantong akumulatif.',can('goal')?button('Tambah Target','goal',{glyph:'plus'}):'',
       grid(scoped('goals'),g=>{
         const n=b.pockets[g.pocket].balance, percent=ratio(n,g.target);
         return card(g.name,'<small>'+esc(g.emergency?'Dana darurat':display('pockets',g.pocket))+'</small><div class="number blue">'+money(n)+'</div>'+bar(percent,percent>=100?'ok':'')+line('Target • '+dateLabel(g.due),money(g.target))+line('Tercapai',percent+'%'));
       })); break;
    case 'simulation':
      html=show('Coba nominal pemasukan dan cek kebutuhan yang belum tercukupi.','',
        card('Simulasi Alokasi','<form id="simulate" class="filters"><label for="scenario">Pemasukan</label><input id="scenario" name="scenario" type="number" min="0" max="1000000000000" required placeholder="Contoh 5000000"><button class="primary">Hitung</button></form><div id="simulationResult" class="list"></div>')); break;
    case 'reports': {
      const years=[...new Set([month().slice(0,4),...scoped('tx').map(t=>t.date.slice(0,4))])].sort().reverse().map(v=>[v,v]);
      html=show('Tinjau grafik tahunan dan ekspor transaksi yang dipilih.','<button class="secondary" data-export>Unduh Excel</button><button class="secondary" data-print>Cetak PDF</button>',
        '<div class="toolbar filters"><label for="reportYear">Tahun grafik</label><select id="reportYear" data-filter="year">'+opts(years,filters.year||month().slice(0,4))+'</select></div>'+reportCharts()+
        card('Transaksi',filterBar()+transactionTable(rows))); break;
    }
    case 'history':
      html=show('Telusuri perubahan anggaran, akses, dan transaksi.','',card('Riwayat Perubahan','<div class="list">'+([...state.audit].reverse().slice(0,100).map(a=>row(labels[a.action],a.by+' · '+dateLabel(a.date)+(a.revision?' · '+a.revision.transaction+' · '+money(a.revision.before.amount)+' → '+money(a.revision.after.amount)+' · Alasan: '+a.revision.reason:''),a.revision?'<div><small>Catatan lama: '+esc(a.revision.before.note || '—')+'</small><small>Catatan baru: '+esc(a.revision.after.note || '—')+'</small></div>':'','history')).join('')||empty('Belum ada perubahan.'))+'</div>')); break;
    case 'settings':
      html=pageHead('Pengaturan','Kelola profil keluarga dan data referensi.',demo?'':'<button class="secondary" data-logout>Keluar</button>')+
        '<div class="stack">'+card('Profil',line(actor.name,actor.role==='owner'?'Owner':'Anggota keluarga')+line('Akun',actor.email)+line('Penyimpanan',demo?'Demo · Browser ini':'Google Sheets · Backend '+backendVersion))+
        (demo?demoSettings():'')+
        (actor.role==='owner'?card('Akses Keluarga','<div class="list">'+(state.users.map(u=>row(u.name,u.email+' · '+(u.active?'Aktif':'Nonaktif'),button('Ubah','user',{id:u.id,style:'link'}))).join('')||empty('Belum ada akun keluarga.'))+'</div>',button('Tambah Anggota','user',{style:'secondary'}))+
        card('Sumber Pemasukan','<div class="list">'+(state.sources.map(s=>row(s.name,s.kind,'')).join('')||empty('Belum ada sumber.'))+'</div>',button('Tambah Sumber','source',{style:'secondary'}))+
        card('Kategori & Subkategori','<div class="list">'+(state.categories.map(c=>row(c.name,c.parent?display('categories',c.parent):'Kategori induk','')).join('')||empty('Belum ada kategori.'))+'</div>',button('Tambah Kategori','category',{style:'secondary'})):'')+'</div>'; break;
  }
  $('#main').innerHTML=html;
}
const input = (key,label,value='',type='text',attrs='')=>'<label>'+esc(label)+'<input name="'+key+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>';
const select = (key,label,rows,value='',optional=false)=>'<label>'+esc(label)+'<select name="'+key+'" '+(optional?'':'required')+'><option value="">'+(optional?'Tidak dipilih':'Pilih…')+'</option>'+opts(rows,value)+'</select></label>';
const number = (key,label,value='',min=1)=>input(key,label,value,'number','required min="'+min+'" max="1000000000000" step="1"');
const textField = (key,label,value='',required=true)=>input(key,label,value,'text','maxlength="160" '+(required?'required':''));
function showForm(command,id) {
  if (!can(command)) return notify('Aksi ini memerlukan hak akses Owner.');
  const account=optionsFrom(scoped('accounts')), pocket=optionsFrom(scoped('pockets'));
  const when=input('date','Tanggal transaksi',Finance.today(),'date','required min="'+month()+'-01" max="'+Finance.today()+'"');
  const note=textField('note','Catatan','',false);
  const requiredNote=textField('note','Alasan');
  const scopeField=value=>select('scope','Lingkup',scopeOptions,value||scope);
  const yesNo=[['no','Tidak'],['yes','Ya']];
  const file='<label class="wide">Bukti opsional · JPG, PNG atau PDF, maks. 1 MB<input name="file" type="file" accept="image/jpeg,image/png,application/pdf"></label>';
  const transaction=byId('tx',id);
  if(command==='reviseTx'&&!transaction)return notify('Transaksi sudah tidak tersedia.');
  const a=byId('accounts',id), p=byId('pockets',id) || {}, u=byId('users',id) || {}, bill=byId('bills',id), request=byId('requests',id);
  const hidden=(key,value)=>'<input type="hidden" name="'+key+'" value="'+esc(value)+'">';
  const budget=hidden('pocket',p.id)+textField('name','Nama kantong',p.name)+number('target','Target anggaran',p.target)+
    scopeField(p.scope)+select('cycle','Periode',[['monthly','Bulanan'],['accumulated','Akumulatif']],p.cycle||'monthly')+
    number('priority','Urutan prioritas',p.priority||1)+select('category','Kategori',state.categories.map(c=>[c.id,(c.parent?display('categories',c.parent)+' / ':'')+c.name]),p.category,true)+
    select('rule','Aturan alokasi',[['priority','Isi kekurangan target'],['percent','Persentase pemasukan'],['fixed','Nominal tetap']],p.rule||'priority')+number('value','Nilai aturan (%) / Rp',p.value||0,0);
  const fields = {
    income:when+number('amount','Nominal (Rp)')+select('account','Rekening masuk',account)+select('source','Sumber pemasukan',optionsFrom(state.sources))+
      select('auto','Alokasikan otomatis',yesNo,'no')+note,
    expense:when+number('amount','Nominal (Rp)')+select('account','Rekening sumber',account)+select('pocket','Kantong budget',pocket)+note+(demo?'':file),
    payBill:hidden('bill',id)+'<p class="wide">'+esc(bill?.name)+' · <strong>'+money(bill?.amount)+'</strong></p>'+when+select('account','Rekening sumber',account)+select('pocket','Kantong budget',pocket)+note+(demo?'':file),
    allocate:number('amount','Nominal (Rp)')+select('pocket','Kantong tujuan',pocket)+note,
    pocketTransfer:select('pocket','Kantong asal',pocket)+select('to','Kantong tujuan',pocket)+number('amount','Nominal (Rp)')+requiredNote,
    requestTransfer:select('pocket','Kantong asal',pocket)+select('to','Kantong tujuan',pocket)+number('amount','Nominal (Rp)')+requiredNote,
    accountTransfer:select('account','Rekening asal',account)+select('to','Rekening tujuan',account)+number('amount','Nominal (Rp)')+note,
    account:hidden('account',a?.id)+textField('name','Nama rekening',a?.name)+select('kind','Jenis rekening',[['bank','Bank'],['cash','Tunai'],['wallet','E-wallet']],a?.kind||'bank')+
      (a?'':scopeField()+number('opening','Saldo awal (Rp)',0,0)),
    source:textField('name','Nama sumber')+select('kind','Jenis sumber',[['Tetap','Tetap'],['Tidak tetap','Tidak tetap'],['Usaha','Usaha'],['Lainnya','Lainnya']],'Tetap'),
    category:textField('name','Nama kategori')+select('parent','Kategori induk',optionsFrom(state.categories.filter(c=>!c.parent)),'',true),
    bill:textField('name','Nama tagihan atau utang')+number('amount','Nominal per pembayaran (Rp)')+input('due','Jatuh tempo',Finance.today(),'date','required')+
      number('installments','Jumlah pembayaran',1)+scopeField(),
    goal:textField('name','Nama target')+number('target','Target (Rp)')+select('pocket','Kantong akumulatif',optionsFrom(scoped('pockets').filter(x=>x.cycle==='accumulated')))+
      input('due','Tenggat',Finance.today(),'date','required')+select('emergency','Dana darurat',yesNo,'no'),
    budget,requestBudget:budget+requiredNote,
    reviseTx:transaction?hidden('transaction',id)+hidden('expected',transaction.revision)+
      '<p class="wide">'+esc(labels[transaction.type])+' · '+dateLabel(transaction.date)+(transaction.bill?' · Revisi catatan saja':'')+'</p>'+
      (transaction.bill?hidden('amount',transaction.amount):number('amount','Nominal baru (Rp)',transaction.amount))+
      textField('note','Catatan',transaction.note,false)+textField('reason','Alasan revisi'):'',
    review:hidden('request',id)+'<div class="wide"><p>'+esc(request?.reason)+'</p><small>'+esc(request?.action==='requestTransfer'?
      display('pockets',request.data.pocket)+' → '+display('pockets',request.data.to)+' · '+money(Number(request.data.amount)):
      request?.data.name+' · '+money(Number(request?.data.target)))+'</small></div>'+select('decision','Keputusan',[['approve','Setujui'],['reject','Tolak']]),
    user:textField('name','Nama anggota',u.name)+input('email','Email Google',u.email,'email','required '+(u.email?'readonly':''))+
      select('active','Akses aktif',yesNo,u.active===false?'no':'yes')+
      ['income','allocate','accountTransfer','pocketTransfer','budget','bill','goal'].map(k=>select('perm_'+k,labels[k],yesNo,u.permissions?.includes(k)?'yes':'no')).join('')
  };
  $('#dialogTitle').textContent=command==='account'&&a?'Ubah rekening':labels[command];
  const quickTabs = ['income','expense'].includes(command)
    ? '<div class="wide actions">'+['expense','income'].filter(k=>can(k)).map(k=>'<button type="button" class="'+(k===command?'primary':'secondary')+'" data-form="'+k+'">'+labels[k]+'</button>').join('')+'</div>' : '';
  $('#fields').innerHTML=quickTabs+fields[command];
  $('#formError').textContent='';
  form={command,id:crypto.randomUUID()};
  if(!$('#dialog').open)$('#dialog').showModal();
}
function notify(message) {
  const n=$('#notice');
  n.textContent=message;n.hidden=false;
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.hidden=true,4200);
}
async function api(body) {
  const response=await fetch(apiUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body),signal:AbortSignal.timeout(22000)});
  if (!response.ok) throw new Error('Koneksi backend gagal ('+response.status+').');
  const result=await response.json();
  if (!result.ok) {const error=new Error(result.message);error.confirmed=true;throw error;}
  return result;
}
function replaceState(next) { state=next; revision++; render(); }
async function sync(manual=false) {
  if(demo) { if(manual)notify('Data demo tersimpan di perangkat ini.');return; }
  if(!token||writing||syncing)return syncing;
  const rev=revision, current=token;
  syncing=api({action:'bootstrap',token:current}).then(result=>{
    if(current===token&&revision===rev&&!writing){
      const changed=JSON.stringify(actor)!==JSON.stringify(result.actor)||state.audit.at(-1)?.id!==result.data.audit.at(-1)?.id;
      actor=result.actor;
      if(changed)replaceState(result.data);
      if(manual)notify('Data tersinkron.');
    }
  }).catch(e=>{
    if(current!==token)return;
    if(/^(Sesi|Akun)/.test(e.message))signIn(e.message);
    else if(manual)notify(e.message);
  }).finally(()=>{syncing=null;});
  return syncing;
}
async function signIn(message='') {
  actor=null;token='';state=Finance.empty();revision++;
  render();
  $('#main').innerHTML=card('Masuk ke Sakinah Finance','<p>Gunakan akun Google yang terdaftar untuk membuka anggaran keluarga.</p><div id="googleLogin"></div><p id="loginStatus" role="status">'+esc(message||'Memuat login Google…')+'</p>','','signin');
  try {
    const [config]=await Promise.all([fetch(apiUrl,{signal:AbortSignal.timeout(15000)}).then(r=>r.json()),new Promise((resolve,reject)=>{
      if(window.google?.accounts?.id)return resolve();
      const existing=$('script[data-identity]');
      const script=existing||document.createElement('script');
      script.addEventListener('load',resolve,{once:true});script.addEventListener('error',reject,{once:true});
      if(!existing){script.dataset.identity='1';script.src='https://accounts.google.com/gsi/client';document.head.append(script);}
    })]);
    backendVersion = String(config.version || '');
    if(!config.clientId)throw new Error('Google Client ID belum diatur.');
    google.accounts.id.initialize({client_id:config.clientId,callback:async ({credential})=>{
      const status=$('#loginStatus');
      status.textContent='Memverifikasi akun…';
      try {
        const result=await api({action:'login',credential});
        actor=result.actor;token=result.token;page='dashboard';replaceState(result.data);
      } catch(e){status.textContent=e.message;}
    }});
    google.accounts.id.renderButton($('#googleLogin'),{theme:'outline',size:'large',locale:'id'});
    $('#loginStatus').textContent=message;
  } catch(e){$('#loginStatus').textContent=e.message||'Login Google gagal dimuat.';}
}
function demoSettings() {
  return card('Kelola Data Demo',
    '<p class="muted">Pilihan reset berlaku untuk data demo di browser ini. Simpan transaksi yang diperlukan melalui Laporan Tahunan.</p>'+
    '<div class="list">'+line('Transaksi',String(state.tx.length))+line('Rekening',String(state.accounts.length))+line('Kantong',String(state.pockets.length))+'</div>'+
    '<div class="actions"><button class="secondary" data-demo-reset="sample">Kembalikan Data Contoh</button>'+
    '<button class="secondary red" data-demo-reset="empty">Mulai dari Kosong</button>'+link('Buka Laporan','reports')+'</div>');
}
function resetDemo(mode) {
  if (!demo || writing || !['sample','empty'].includes(mode)) return;
  const sample = mode === 'sample';
  const message = sample
    ? 'Kembalikan data contoh? Semua perubahan demo di browser ini akan dihapus.'
    : 'Mulai dari kosong? Semua transaksi, pengaturan, dan data contoh di browser ini akan dihapus.';
  if (!window.confirm(message)) return;
  try {
    const next = sample ? seedDemo() : Finance.empty();
    localStorage.setItem(demoStorageKey,JSON.stringify(next));
    scope='home';
    filters={};
    state=next;
    revision++;
    navigate('dashboard');
    notify(sample?'Data contoh berhasil dikembalikan.':'Demo kosong siap digunakan.');
  } catch (_) {
    notify('Data demo gagal direset. Periksa izin penyimpanan browser.');
  }
}
function navigate(next) {
  if(!actor||!menus.some(([k])=>k===next))return;
  page=next;filters={};
  $('#sidebar').classList.remove('open');
  $('#searchResults').hidden=true;
  $('#search').value='';
  render();window.scrollTo(0,0);
}
$('#search').addEventListener('input',e=>{
  const q=e.target.value.trim().toLowerCase();
  const results=$('#searchResults');
  if(!actor||!q){results.hidden=true;return;}
  const matches=[
    ...scoped('pockets').filter(p=>p.name.toLowerCase().includes(q)).map(p=>[p.name,'budget']),
    ...[...scoped('tx')].reverse().filter(t=>[t.note,labels[t.type],display('accounts',t.account),display('pockets',t.pocket)].join(' ').toLowerCase().includes(q))
      .map(t=>[(t.note||labels[t.type])+' · '+money(t.amount),'reports'])
  ].slice(0,7);
  results.innerHTML=matches.length?matches.map(([l,key])=>'<button data-page="'+key+'">'+esc(l)+'</button>').join(''):empty('Tidak ada hasil.');
  results.hidden=false;
});
document.addEventListener('click',e=>{
  const button=e.target.closest('button');
  if(!e.target.closest('.search'))$('#searchResults').hidden=true;
  if(!button)return;
  const d=button.dataset;
  if(d.page)navigate(d.page);
  if(d.menu!==undefined&&actor)$('#sidebar').classList.toggle('open');
  if(d.form&&actor&&!writing){$('#sidebar').classList.remove('open');showForm(d.form,d.id);}
  if(d.close!==undefined&&!writing)$('#dialog').close();
  if(d.sync!==undefined)sync(true);
  if(d.logout!==undefined)signIn('Anda sudah keluar.');
  if(d.demoReset)resetDemo(d.demoReset);
  if(d.print!==undefined)window.print();
  if(d.export!==undefined)exportXlsx(transactionRows());
  if(d.attachment) {
    button.disabled=true;
    api({action:'attachment',token,id:d.attachment}).then(file=>{
      const bytes=Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0));
      const url=URL.createObjectURL(new Blob([bytes],{type:file.type}));
      const a=document.createElement('a');
      a.href=url;a.download='bukti-transaksi.'+({'image/jpeg':'jpg','image/png':'png','application/pdf':'pdf'}[file.type]||'bin');a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }).catch(err=>notify(err.message)).finally(()=>button.disabled=false);
  }
});
document.addEventListener('change',e=>{
  if(e.target.id==='scope'){scope=e.target.value;filters={};render();}
  if(e.target.dataset.filter){const key=e.target.dataset.filter;filters[key]=e.target.value;render();document.querySelector('[data-filter="'+key+'"]')?.focus();}
});
document.addEventListener('submit',e=>{
  if(e.target.id!=='simulate')return;
  e.preventDefault();
  const n=Number(new FormData(e.target).get('scenario'));
  const plan=Finance.plan(state,n,scope);
  $('#simulationResult').innerHTML=plan.length?plan.map(p=>row(p.name,p.short?'Kurang '+money(p.short):'Target tercukupi','<strong>'+money(p.allocated)+'</strong>','wallet')).join('')+
    line('Dana belum terbagi',money(n-sum(plan,p=>p.allocated))):empty('Buat kantong untuk menjalankan simulasi.');
});
$('#dialog').addEventListener('cancel',e=>{if(writing)e.preventDefault();});
$('#entry').addEventListener('submit',async e=>{
  e.preventDefault();
  if(writing||!form)return;
  const save=e.target.querySelector('[type=submit]');
  writing=true;save.disabled=true;save.textContent='Menyimpan…';$('#formError').textContent='';
  const data=Object.fromEntries(new FormData(e.target));
  const picked=data.file;delete data.file;
  try {
    const {id,command}=form;
    if(demo) {
      const next=Finance.apply(state,{id,action:command,actor,day:Finance.today(),data});
      localStorage.setItem(demoStorageKey,JSON.stringify(next));
      replaceState(next);
    } else {
      let file;
      if(picked?.size) {
        if(picked.size>1048576)throw new Error('Ukuran lampiran maksimal 1 MB.');
        const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(picked);});
        file={type:picked.type,base64:dataUrl.split(',')[1]};
      }
      const payload=JSON.stringify({command,data,file});
      if(form.pending && form.pending!==payload)throw new Error('Untuk memastikan status pengiriman sebelumnya, ulangi simpan dengan isi yang sama atau tutup dan sinkronkan data.');
      form.pending=payload;
      const result=await api({action:'write',token,id,command,data,file}).catch(err=>{
        if(err.confirmed)form.pending=null;
        throw err;
      });
      replaceState(result.data);
    }
    $('#dialog').close();notify('Berhasil disimpan.');
  } catch(err){$('#formError').textContent=err.message||'Gagal menyimpan. Coba lagi.';}
  finally{writing=false;save.disabled=false;save.textContent='Simpan';}
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
setInterval(()=>{if(!document.hidden&&actor&&!$('#dialog').open)sync();},60000);

function exportXlsx(rows) {
  const xml = v => String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  const entries=[
    ['Tanggal','Tipe','Rekening','Kantong','Catatan','Nominal (Rp)'],
    ...rows.map(t=>[t.date,labels[t.type],display('accounts',t.account),display('pockets',t.pocket),t.note,t.amount])
  ];
  const sheets=entries.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>typeof v==='number'?'<c r="'+String.fromCharCode(65+j)+(i+1)+'"><v>'+v+'</v></c>':
    '<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>').join('')+'</row>').join('');
  const files={
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Transaksi" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml':'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+sheets+'</sheetData></worksheet>'
  };
  const bytes=new TextEncoder(), local=[], central=[];
  let offset=0;
  function header(size,signature){const data=new Uint8Array(size), v=new DataView(data.buffer);v.setUint32(0,signature,true);return [data,v];}
  for(const [path,content] of Object.entries(files)) {
    const name=bytes.encode(path), data=bytes.encode(content);
    let crc=0xffffffff;
    for(const b of data){crc^=b;for(let j=0;j<8;j++)crc=(crc>>>1)^(crc&1?0xedb88320:0);}
    crc=(crc^0xffffffff)>>>0;
    const [a,av]=header(30,0x04034b50);
    av.setUint16(4,20,true);av.setUint32(14,crc,true);av.setUint32(18,data.length,true);av.setUint32(22,data.length,true);av.setUint16(26,name.length,true);
    const [c,cv]=header(46,0x02014b50);
    cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);
    local.push(a,name,data);central.push(c,name);offset+=a.length+name.length+data.length;
  }
  const [end,ev]=header(22,0x06054b50), count=Object.keys(files).length;
  ev.setUint16(8,count,true);ev.setUint16(10,count,true);ev.setUint32(12,sum(central,x=>x.length),true);ev.setUint32(16,offset,true);
  const url=URL.createObjectURL(new Blob([...local,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='Sakinah-Transaksi-'+Finance.today()+'.xlsx';anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
if(demo) {
  try {state=JSON.parse(localStorage.getItem(demoStorageKey))||seedDemo();} catch (_) {state=seedDemo();}
  render();
} else signIn();
